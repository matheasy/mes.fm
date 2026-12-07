/* MES How a Car Works: pure maths for the lessons (no DOM). window.MESHow in the page, module.exports in node.
   Angles are degrees unless a name ends in R (radians). SI units inside; the page converts for display.
   Numbers are typical values for a small family car, chosen to teach, not the data of any one model. */
(function (root) {
	"use strict";
	var H = {};
	var PI = Math.PI, D2R = PI / 180;
	function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
	function mod(a, n) { return ((a % n) + n) % n; }
	H.clamp = clamp; H.mod = mod;
	function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
	H.smooth = smooth;

	/* ---------- Four-stroke engine ----------
	   Cycle angle c in 0..720 crank degrees, 0 = top dead centre at the start of the intake stroke.
	   0-180 intake, 180-360 compression, 360-540 power (spark just before 360), 540-720 exhaust. */
	H.STROKES = ["Intake", "Compression", "Power", "Exhaust"];
	H.stroke = function (c) {
		c = mod(c, 720);
		var i = Math.floor(c / 180);
		return { i: i, name: H.STROKES[i], frac: (c - i * 180) / 180 };
	};
	/* Piston height above bottom dead centre (slider-crank), m. r = crank throw, l = rod length. Crank angle 0 = top. */
	H.piston = function (c, r, l) {
		var a = c * D2R, s = Math.sin(a);
		var x = r * Math.cos(a) + Math.sqrt(l * l - r * r * s * s); /* crank centre to piston pin */
		return x - (l - r); /* 0 at bottom dead centre, 2r at top */
	};
	/* Valve lift 0..1 with a little overlap round top dead centre (like real cam timing). */
	H.VALVES = { inOpen: -12, inClose: 220, exOpen: 500, exClose: 732 };
	function lift(c, open, close) {
		c = mod(c - open, 720);
		var len = close - open;
		if (c > len) return 0;
		return Math.pow(Math.sin(PI * c / len), 1.5);
	}
	H.valveLift = function (c, kind) {
		var V = H.VALVES;
		return kind === "in" ? lift(c, V.inOpen, V.inClose) : lift(c, V.exOpen, V.exClose);
	};
	/* Firing order 1-3-4-2: cylinder n's cycle angle for crank angle (of cylinder 1) theta. Fires every 180 degrees. */
	H.FIRING = [1, 3, 4, 2];
	H.cylAngle = function (n, theta) {
		var k = H.FIRING.indexOf(n);
		return mod(theta - k * 180, 720);
	};
	/* Which cylinder is on its power stroke at theta (exactly one for an inline four). */
	H.powerCyl = function (theta) {
		for (var n = 1; n <= 4; n++) if (H.stroke(H.cylAngle(n, theta)).i === 2) return n;
		return 0;
	};
	/* Cylinder pressure, bar (a teaching curve: compression by PV^1.3, burn just after top, expansion). */
	H.pressure = function (c, cr, load) {
		cr = cr || 10; load = load == null ? 1 : load;
		c = mod(c, 720);
		var vol = function (a) { var p = H.piston(a, 1, 3.4); return 1 / (cr - 1) + (2 - p) / 2; }; /* clearance + swept share */
		var v0 = 1 / (cr - 1) + 1;
		var pin = 0.3 + 0.7 * load; /* manifold pressure, bar */
		if (c < 180) return pin;
		if (c < 360) return pin * Math.pow(v0 / vol(c), 1.3);
		if (c < 540) {
			var pc = pin * Math.pow(v0 / vol(360), 1.3);
			var peak = pc * (1 + 2.6 * load);
			var burn = smooth(355, 375, c); /* burn finishes ~15 deg after top */
			var pTop = pc + (peak - pc) * burn;
			var vTop = vol(Math.max(c, 372));
			return c < 372 ? pTop : peak * Math.pow(vol(372) / vTop, 1.3);
		}
		return 1.05 + 0.6 * (1 - smooth(540, 600, c));
	};
	H.firesPerSecond = function (rpm, cyl) { return rpm / 60 / 2 * cyl; }; /* each cylinder fires every 2 turns */

	/* ---------- Ignition ----------
	   Coil primary: i = V/R (1 - e^(-t/tau)), tau = L/R. Energy = L i^2 / 2. Secondary peak ~ turns ratio x flyback. */
	H.COIL = { L: 0.006, R: 0.6, V: 13.5, turns: 100 }; /* coil-on-plug, typical */
	H.coilCurrent = function (tMs, C) { C = C || H.COIL; var tau = C.L / C.R * 1000; return C.V / C.R * (1 - Math.exp(-tMs / tau)); };
	H.coilEnergyMJ = function (tMs, C) { C = C || H.COIL; var i = H.coilCurrent(tMs, C); return 0.5 * C.L * i * i * 1000; };
	H.dwellNeeded = function (targetMJ, C) { /* ms of charging to store targetMJ (Infinity if it can't) */
		C = C || H.COIL; var iMax = C.V / C.R, i = Math.sqrt(2 * targetMJ / 1000 / C.L);
		if (i >= iMax) return Infinity;
		return -Math.log(1 - i / iMax) * C.L / C.R * 1000;
	};
	H.sparkKV = function (gapMm, barAtSpark) { /* Paschen-style rule of thumb: ~ 3 kV/mm in air at 1 bar, rises with pressure */
		return Math.round((1.5 + 3 * gapMm * Math.pow(Math.max(barAtSpark, 1), 0.75)) * 10) / 10;
	};
	/* Spark advance before top dead centre: more at high rpm (less time to burn), less at heavy load (fast burn, knock). */
	H.advance = function (rpm, load) {
		var a = 8 + 26 * smooth(800, 4200, rpm);
		return Math.round((a - 8 * clamp(load, 0, 1)) * 10) / 10;
	};
	/* Time the burn needs ~ 2 ms: crank degrees turned in that time. */
	H.degPerMs = function (rpm) { return rpm * 360 / 60000; };

	/* ---------- Fuel and air ---------- */
	H.AIR_RHO = 1.2; /* kg/m3 at ~20 C */
	H.AFR = 14.7;    /* stoichiometric petrol */
	/* Air mass per cylinder per cycle, mg. disp in litres (whole engine), map = manifold pressure bar, ve 0..1 */
	H.airPerCycleMg = function (dispL, cyl, mapBar, ve) {
		return dispL / 1000 / cyl * H.AIR_RHO * mapBar / 1.013 * ve * 1e6;
	};
	H.mapFromThrottle = function (thr) { return 0.3 + 0.7 * Math.pow(clamp(thr, 0, 1), 0.6); }; /* bar, idle vacuum to wide open */
	H.fuelMg = function (airMg, lambda) { return airMg / (H.AFR * (lambda || 1)); };
	/* Injector pulse width, ms: fuel / flow rate + opening delay. flow in g/min (petrol). */
	H.pulseMs = function (fuelMg, flowGmin, deadMs) {
		return fuelMg / 1000 / (flowGmin / 60000) + (deadMs == null ? 0.8 : deadMs);
	};
	H.injDuty = function (pulse, rpm) { return pulse / (120000 / rpm); }; /* one squirt every 2 turns */
	H.fuelLph = function (fuelMg, rpm, cyl) { return fuelMg * cyl * rpm / 2 * 60 / 1e6 / 0.745; }; /* litres per hour, petrol 0.745 kg/L */
	H.airflowGs = function (airMg, rpm, cyl) { return airMg * cyl * rpm / 2 / 60 / 1000; };

	/* ---------- Cooling ---------- */
	H.thermostat = function (T, open, full) { open = open || 88; full = full || 100; return clamp((T - open) / (full - open), 0, 1); };
	/* One step of a lumped engine model. s = {T}; o = {heatKW, amb, speedKmh, thermo (0 = stuck shut), fanOn}. Returns {T, fan, open, out}. */
	H.coolStep = function (s, o, dt) {
		var mass = 45; /* kJ/K: engine block + 6 L coolant */
		var open = o.thermo === 0 ? 0 : H.thermostat(s.T);
		var airflow = 0.1 + o.speedKmh / 60 + (s.fan ? 1.6 : 0); /* relative air through the radiator */
		var rad = open * 0.7 * Math.min(airflow, 3) * (s.T - o.amb);          /* kW out through the radiator */
		var loss = 0.06 * (s.T - o.amb);                                      /* block, heater, hoses */
		var T = s.T + (o.heatKW - rad - loss) / mass * dt;
		var fan = o.fanOn === false ? false : (s.fan ? T > 98 : T > 103);
		return { T: T, fan: fan, open: open, out: rad + loss };
	};
	H.coolEquilibrium = function (o, t0) {
		var s = { T: t0 == null ? 20 : t0, fan: false };
		for (var i = 0; i < 20000; i++) { var r = H.coolStep(s, o, 0.5); s = { T: r.T, fan: r.fan }; }
		return s.T;
	};

	/* ---------- Lubrication ----------
	   Oil viscosity falls ~ in half every 18 C; pump flow ~ rpm; pressure = flow x resistance, capped by the relief valve. */
	H.viscosity = function (T) { return Math.pow(0.5, (T - 100) / 18); }; /* 1 at 100 C */
	H.oilPressure = function (rpm, T, wear) {
		var p = 0.55 * rpm / 1000 * Math.pow(H.viscosity(T), 0.55) * (1 - 0.6 * clamp(wear || 0, 0, 1));
		return Math.min(p, 5.2); /* bar, relief valve opens at 5.2 */
	};
	H.reliefOpen = function (rpm, T, wear) { return H.oilPressure(rpm, T, wear) >= 5.2 - 1e-9; };

	/* ---------- Starting and charging ---------- */
	H.batteryOCV = function (soc) { return 11.9 + 0.8 * clamp(soc, 0, 1); }; /* 12.7 V full, 11.9 V flat (resting) */
	H.batteryR = function (tempC, ageYears) { /* internal resistance, ohm */
		return 0.006 * (1 + 0.025 * Math.max(0, 20 - tempC)) * (1 + 0.25 * (ageYears || 0));
	};
	H.crank = function (soc, tempC, ageYears, starterA) {
		starterA = starterA || 160 * (1 + 0.02 * Math.max(0, 20 - tempC)); /* thick cold oil = harder work */
		var R = H.batteryR(tempC, ageYears), V = H.batteryOCV(soc) - starterA * R;
		var rpm = V < 8.5 ? 0 : 120 + 150 * smooth(8.5, 11, V);
		return { V: Math.round(V * 100) / 100, A: Math.round(starterA), rpm: Math.round(rpm), ok: V >= 9.6 };
	};
	/* Alternator: nothing below ~600 engine rpm, about a quarter of its rating at idle, nearly all of it from ~2,500 rpm (pulley ~ x2.8). */
	H.altAmps = function (rpm, rated) { rated = rated || 120; return rpm <= 600 ? 0 : rated * (1 - Math.exp(-(rpm - 600) / 600)); };
	H.charging = function (rpm, loadA, soc, rated) {
		var avail = H.altAmps(rpm, rated);
		var acc = soc < 0.98 ? 25 * (1 - soc) + 2 : 0; /* what the battery will take */
		var need = loadA + acc;
		var batt = avail >= need ? acc : avail - loadA; /* + charging, - draining */
		var V = batt >= 0 ? (avail > need ? 14.3 : 13.2 + 1.1 * (avail / Math.max(need, 1))) : H.batteryOCV(soc) - 0.15 * Math.min(-batt / 10, 1);
		return { avail: avail, batt: batt, V: Math.round(V * 100) / 100 };
	};

	/* ---------- Gearbox, tyres, speed ---------- */
	H.GEARS = [3.58, 2.02, 1.32, 1.03, 0.82, 0.68]; /* 6-speed manual */
	H.FINAL = 4.06;
	H.REVERSE = 3.4;
	/* Tyre diameter, m, from a size like 205/55R16 */
	H.tyreDiameter = function (w, ar, rim) { return (rim * 25.4 + 2 * w * ar / 100) / 1000; };
	H.parseTyre = function (s) {
		var m = /(\d{3})\s*\/\s*(\d{2})\s*Z?R?\s*(\d{2})/i.exec(String(s || ""));
		return m ? { w: +m[1], ar: +m[2], rim: +m[3], d: H.tyreDiameter(+m[1], +m[2], +m[3]) } : null;
	};
	H.speedKmh = function (rpm, ratio, final, d) { return rpm / (ratio * final) * PI * d * 60 / 1000; };
	H.rpmAt = function (kmh, ratio, final, d) { return kmh * 1000 / 60 / (PI * d) * ratio * final; };
	H.wheelTorque = function (engNm, ratio, final, eff) { return engNm * ratio * final * (eff == null ? 0.92 : eff); };
	/* A simple petrol torque curve, N.m, peak ~ 4,000 rpm. */
	H.engineTorque = function (rpm, peak) {
		peak = peak || 200;
		var x = clamp(rpm, 800, 6800);
		return peak * (0.62 + 0.38 * Math.sin(PI * clamp((x - 800) / 6400, 0, 1) * 0.95 + 0.05));
	};
	H.powerKW = function (nm, rpm) { return nm * rpm * 2 * PI / 60 / 1000; };
	/* Clutch: torque it can pass = mu x clamp force x mean radius x faces. pedal 0 = up (engaged), 1 = floor. */
	H.clutchCapacity = function (pedal, clampN, mu, rMean) {
		clampN = clampN || 6500; mu = mu || 0.35; rMean = rMean || 0.095;
		var f = 1 - smooth(0.2, 0.75, pedal);
		return mu * clampN * f * rMean * 2;
	};

	/* ---------- Automatic: planetary gears, torque converter, CVT ----------
	   Willis: Zs ws + Zr wr = (Zs + Zr) wc. Lock any one member and the ratio follows. */
	H.planet = function (Zs, Zr, known) {
		var s = known.s, r = known.r, c = known.c;
		if (s == null) s = ((Zs + Zr) * c - Zr * r) / Zs;
		else if (r == null) r = ((Zs + Zr) * c - Zs * s) / Zr;
		else if (c == null) c = (Zs * s + Zr * r) / (Zs + Zr);
		return { s: s, r: r, c: c };
	};
	/* Torque converter: speed ratio sr = turbine/pump. Torque ratio ~2.2 at stall falling to 1 at the coupling point (~0.85). */
	H.tcTorqueRatio = function (sr) { return sr >= 0.85 ? 1 : 2.2 - 1.2 * sr / 0.85; };
	H.tcEfficiency = function (sr) { return H.tcTorqueRatio(sr) * sr; };
	/* CVT: belt length fixed, so the radii trade. x 0 = lowest ratio (small drive pulley), 1 = highest. */
	H.CVT = { rMin: 0.03, rMax: 0.075 };
	H.cvtRadii = function (x) {
		var C = H.CVT, sum = C.rMin + C.rMax;
		var rIn = C.rMin + (C.rMax - C.rMin) * clamp(x, 0, 1);
		return { rIn: rIn, rOut: sum - rIn, ratio: (sum - rIn) / rIn };
	};

	/* ---------- Differential ----------
	   Car turning on radius R (to the middle of the axle), track t: wheel speeds share the ring gear's average. */
	H.diffSpeeds = function (vKmh, R, track) {
		if (!isFinite(R) || R <= 0) return { inner: vKmh, outer: vKmh, ring: vKmh };
		var inner = vKmh * (R - track / 2) / R, outer = vKmh * (R + track / 2) / R;
		return { inner: inner, outer: outer, ring: (inner + outer) / 2 };
	};
	/* Open differential: equal torque both sides, so the wheel with less grip sets the limit. */
	H.openDiffForce = function (muL, muR, wheelLoadN) {
		var each = Math.min(muL, muR) * wheelLoadN;
		return { left: each, right: each, total: 2 * each };
	};
	H.lockedDiffForce = function (muL, muR, wheelLoadN) { return { left: muL * wheelLoadN, right: muR * wheelLoadN, total: (muL + muR) * wheelLoadN }; };

	/* ---------- Brakes ---------- */
	H.BRAKE = { pedalRatio: 4, boost: 3, masterD: 0.0222, pistonD: 0.045, padMu: 0.4, rEff: 0.115, wheelR: 0.31, mass: 1400 };
	H.area = function (d) { return PI * d * d / 4; };
	H.brakes = function (pedalN, B) {
		B = B || H.BRAKE;
		var push = pedalN * B.pedalRatio * B.boost;              /* N on the master cylinder */
		var p = push / H.area(B.masterD);                         /* Pa */
		var clampN = p * H.area(B.pistonD);                       /* per caliper */
		var torque = 2 * B.padMu * clampN * B.rEff;               /* two pads */
		var force = 4 * torque / B.wheelR;                        /* four wheels (front-biased in real cars) */
		return { bar: p / 1e5, clampN: clampN, torque: torque, force: force, decel: force / B.mass };
	};
	H.stopDistance = function (kmh, decel, reactionS) {
		var v = kmh / 3.6;
		var react = v * (reactionS == null ? 1.5 : reactionS);
		return { react: react, brake: v * v / (2 * decel), total: react + v * v / (2 * decel) };
	};
	/* Grip vs wheel slip (0 rolling .. 1 locked): rises to the peak near 12% slip, then falls to ~75% when locked. */
	H.slipGrip = function (slip, mu) {
		var s = clamp(slip, 0, 1), B = 10, C = 1.65, E = 0.6;
		var f = Math.sin(C * Math.atan(B * s - E * (B * s - Math.atan(B * s))));
		return mu * f;
	};

	/* ---------- Steering ---------- */
	H.rack = function (wheelDeg, pinionR, armM) { /* rack travel (m) and road-wheel angle for a steering wheel angle */
		pinionR = pinionR || 0.0075; armM = armM || 0.13;
		var x = wheelDeg * D2R * pinionR;
		var ang = Math.asin(clamp(x / armM, -0.95, 0.95)) / D2R;
		return { travel: x, angle: ang, ratio: Math.abs(wheelDeg / (ang || 1e-9)) };
	};
	H.ackermann = function (L, track, R) { /* R = turning radius to the middle of the rear axle */
		return { inner: Math.atan(L / (R - track / 2)) / D2R, outer: Math.atan(L / (R + track / 2)) / D2R };
	};
	H.turnRadius = function (L, track, innerDeg) { return L / Math.tan(innerDeg * D2R) + track / 2; };

	/* ---------- Suspension: quarter car ----------
	   Body (sprung) mass m on spring k and damper c over the wheel, which follows the road y(t). */
	H.quarterStep = function (s, p, y, yv, dt) {
		var a = (-p.k * (s.x - y) - p.c * (s.v - yv)) / p.m;
		var v = s.v + a * dt;
		return { x: s.x + v * dt, v: v, a: a };
	};
	H.naturalHz = function (k, m) { return Math.sqrt(k / m) / (2 * PI); };
	H.dampingRatio = function (c, k, m) { return c / (2 * Math.sqrt(k * m)); };
	/* Road bump: a smooth half-sine of height h and length lenM, driven over at v m/s, starting at t = 0. */
	H.bump = function (t, vMs, h, lenM, kind) {
		var x = t * vMs;
		if (kind === "step") return { y: x > 0 ? h : 0, yv: 0 };
		if (kind === "pothole") h = -h;
		if (x < 0 || x > lenM) return { y: 0, yv: 0 };
		var ph = PI * x / lenM;
		return { y: h * Math.sin(ph), yv: h * Math.cos(ph) * PI / lenM * vMs };
	};
	H.bumpResponse = function (p, vMs, h, lenM, kind, secs, dt) {
		dt = dt || 0.001; var s = { x: 0, v: 0 }, peak = 0, settle = 0, n = Math.round(secs / dt), last = 0;
		for (var i = 0; i < n; i++) {
			var t = i * dt, r = H.bump(t, vMs, h, lenM, kind);
			s = H.quarterStep(s, p, r.y, r.yv, dt);
			var dev = Math.abs(s.x - (kind === "step" ? h : 0));
			if (Math.abs(s.x) > Math.abs(peak)) peak = s.x;
			if (dev > Math.abs(h) * 0.05 + 1e-4) last = t;
		}
		settle = last;
		return { peak: peak, settle: settle };
	};

	/* ---------- Tyres and grip ---------- */
	H.SURFACES = { dry: 0.9, wet: 0.6, gravel: 0.5, snow: 0.25, ice: 0.08 };
	H.G = 9.81;
	H.cornerSpeed = function (mu, R) { return Math.sqrt(mu * H.G * R) * 3.6; }; /* km/h */
	H.frictionCircle = function (brakeG, cornerG, mu) { var u = Math.hypot(brakeG, cornerG) / mu; return { use: u, slide: u > 1 }; };
	H.contactPatchCm2 = function (loadN, pressureKPa) { return loadN / (pressureKPa * 1000) * 1e4; };

	/* ---------- Electric and hybrid ----------
	   Road load: rolling + air drag + climbing + accelerating, at the wheels. */
	H.EV = { mass: 1800, crr: 0.009, cda: 0.62, rho: 1.2, motorEff: 0.9, regenMax: 60, batKWh: 60 };
	H.roadPowerKW = function (kmh, accel, gradePct, E) {
		E = E || H.EV; var v = kmh / 3.6;
		var F = E.mass * H.G * E.crr + 0.5 * E.rho * E.cda * v * v + E.mass * H.G * (gradePct || 0) / 100 + E.mass * (accel || 0);
		return F * v / 1000;
	};
	/* Battery power for a wheel power: losses on the way out, a share back when braking (limited by regenMax kW). */
	H.batteryKW = function (wheelKW, E) {
		E = E || H.EV;
		if (wheelKW >= 0) return wheelKW / E.motorEff;
		var back = Math.max(wheelKW, -E.regenMax) * E.motorEff * 0.9;
		return back; /* negative = charging */
	};
	H.regenShare = function (wheelKW, E) { /* share of braking power that goes back into the battery (the rest = friction brakes) */
		if (wheelKW >= 0) return 0;
		E = E || H.EV; return Math.min(1, E.regenMax / -wheelKW);
	};
	H.rangeKm = function (kmh, E) { E = E || H.EV; var p = H.batteryKW(H.roadPowerKW(kmh, 0, 0, E), E) + 0.5; return E.batKWh / p * kmh; };

	/* ---------- Exhaust and catalytic converter ----------
	   Conversion rises past "light-off" (~half working at 260 C) and works best in a narrow window round lambda 1. */
	H.catEff = function (tempC, lambda, gas) {
		var warm = 1 / (1 + Math.exp(-(tempC - 260) / 22));
		var w;
		if (gas === "nox") w = lambda <= 1 ? 1 : Math.exp(-Math.pow((lambda - 1) / 0.012, 2)); /* NOx needs no spare oxygen */
		else w = lambda >= 1 ? 1 : Math.exp(-Math.pow((1 - lambda) / 0.03, 2));               /* CO and HC need oxygen */
		return Math.round(warm * w * 0.99 * 1000) / 1000;
	};
	/* Raw engine-out gas (ppm-ish, relative), by lambda: rich = more CO/HC, lean ~1.05 = most NOx. */
	H.rawGas = function (lambda, gas) {
		if (gas === "co") return 100 * Math.exp(-(lambda - 0.85) * 14) + 3;
		if (gas === "hc") return 30 + 60 * Math.max(0, 1 - lambda) * 6 + 20 * Math.max(0, lambda - 1.15) * 8;
		return 100 * Math.exp(-Math.pow((lambda - 1.05) / 0.12, 2)) + 5; /* nox */
	};
	H.tailpipe = function (tempC, lambda, gas) { return H.rawGas(lambda, gas) * (1 - H.catEff(tempC, lambda, gas)); };

	/* ---------- Lessons list (ids used in links ?l= and in saved progress) ---------- */
	H.LESSONS = [
		["overview", "The whole car"], ["engine", "Four-stroke engine"], ["ignition", "Ignition and spark"], ["fuel", "Fuel injection and air"],
		["cooling", "Cooling system"], ["oil", "Lubrication"], ["electric", "Starting and charging"], ["manual", "Clutch and manual gearbox"],
		["auto", "Automatic and CVT"], ["diff", "Differential"], ["brakes", "Brakes and ABS"], ["steering", "Steering"],
		["suspension", "Suspension"], ["tyres", "Tyres and grip"], ["ev", "Electric and hybrid"], ["exhaust", "Exhaust and catalytic converter"]
	];
	H.lessonIndex = function (id) { for (var i = 0; i < H.LESSONS.length; i++) if (H.LESSONS[i][0] === id) return i; return -1; };
	/* Saved progress: {cur, done: {id: time}} cleaned against the list. */
	H.cleanProgress = function (p) {
		var out = { cur: "overview", done: {} };
		if (!p || typeof p !== "object") return out;
		if (H.lessonIndex(p.cur) >= 0) out.cur = p.cur;
		if (p.done && typeof p.done === "object") for (var k in p.done) if (H.lessonIndex(k) >= 0 && +p.done[k] > 0) out.done[k] = +p.done[k];
		return out;
	};
	H.progressCount = function (p) { return Object.keys(H.cleanProgress(p).done).length; };

	if (typeof module === "object" && module.exports) module.exports = H; else root.MESHow = H;
})(typeof self !== "undefined" ? self : this);

/* MES How a Car Works, lessons 1-6: overview, engine, ignition, fuel, cooling, oil. */
(window.HCW_DEFS = window.HCW_DEFS || []).push(

/* ---------- 1. The whole car ---------- */
function (K) {
	var E = K.E, T = K.T;
	var PARTS = {
		petrol: [["radiator", "Radiator", "cooling", [40, 150, 26, 150]], ["engine", "Engine", "engine", [92, 140, 130, 120]], ["battery", "Battery", "electric", [240, 120, 60, 44]],
			["gearbox", "Gearbox + differential", "manual", [92, 268, 130, 46]], ["exhaust", "Catalytic converter", "exhaust", [330, 250, 70, 34]], ["muffler", "Silencer", "exhaust", [560, 250, 90, 40]],
			["tank", "Fuel tank", "fuel", [470, 160, 90, 70]], ["steer", "Steering rack", "steering", [150, 85, 110, 22]]],
		rwd: [["radiator", "Radiator", "cooling", [40, 150, 26, 150]], ["engine", "Engine", "engine", [92, 160, 130, 110]], ["battery", "Battery", "electric", [240, 120, 60, 44]],
			["gearbox", "Gearbox", "manual", [230, 190, 90, 50]], ["shaft", "Driveshaft", "manual", [320, 207, 270, 16]], ["rdiff", "Differential", "diff", [590, 190, 60, 50]],
			["exhaust", "Catalytic converter", "exhaust", [330, 270, 70, 30]], ["tank", "Fuel tank", "fuel", [470, 120, 80, 56]], ["steer", "Steering rack", "steering", [150, 85, 110, 22]]],
		ev: [["battery", "Big battery (under the floor)", "ev", [190, 150, 380, 150]], ["motor", "Motor + one gear", "ev", [600, 195, 90, 60]], ["inv", "Inverter", "ev", [520, 120, 70, 34]],
			["small", "12 V battery", "electric", [80, 120, 70, 40]], ["steer", "Steering rack", "steering", [150, 85, 110, 22]], ["cool", "Battery cooling", "cooling", [40, 190, 26, 70]]]
	};
	var g, wheels = [], spin = 0;
	function build(svg, s) {
		g = E("g", null, svg);
		T(400, 28, s.lay === "ev" ? "Electric car, seen from above" : s.lay === "rwd" ? "Rear-wheel drive petrol car, seen from above" : "Front-wheel drive petrol car, seen from above", "hk-txt", g, "middle");
		E("rect", { x: 30, y: 70, width: 720, height: 300, rx: 70, "class": "hk-card" }, g);
		E("rect", { x: 300, y: 92, width: 230, height: 256, rx: 30, "class": "hk-glass", opacity: 0.45 }, g);
		wheels = [];
		[[140, 62], [140, 378], [640, 62], [640, 378]].forEach(function (p, i) {
			var wg = E("g", { "class": "hk-part", tabindex: 0, role: "link", "aria-label": "Brakes and tyres" }, g);
			E("rect", { x: p[0] - 45, y: p[1] - 17, width: 90, height: 34, rx: 9, "class": "hk-rub" }, wg);
			var tread = E("g", null, wg); for (var k = 0; k < 6; k++) E("line", { x1: p[0] - 40 + k * 16, y1: p[1] - 15, x2: p[0] - 40 + k * 16, y2: p[1] + 15, "class": "hk-thin", stroke: "#666" }, tread);
			E("circle", { cx: p[0], cy: p[1] + (i % 2 ? -26 : 26), r: 9, "class": "hk-metal2" }, wg);
			wg.addEventListener("click", function () { K.goLesson(i < 2 ? "brakes" : "tyres"); });
			wheels.push({ tread: tread, x: p[0] });
		});
		var drive = s.lay === "rwd" ? [2, 3] : s.lay === "ev" ? [2, 3] : [0, 1];
		drive.forEach(function (i) { var p = [[140, 62], [140, 378], [640, 62], [640, 378]][i]; E("line", { x1: p[0], y1: p[1] + (i % 2 ? -20 : 20), x2: p[0], y2: 220, "class": "hk-line", "stroke-width": 6 }, g); });
		var list = PARTS[s.lay] || PARTS.petrol;
		if (s.lay !== "ev") E("polyline", { points: "190,265 360,267 600,268 735,270", "class": "hk-line", "stroke-width": 7 }, g);
		list.forEach(function (p) {
			var r = p[3], pg = E("g", { "class": "hk-part", tabindex: 0, role: "link", "aria-label": p[1] + ": open the lesson" }, g);
			E("rect", { x: r[0], y: r[1], width: r[2], height: r[3], rx: 8, "class": p[0] === "battery" || p[0] === "small" ? "hk-ink" : p[0] === "radiator" || p[0] === "cool" ? "hk-cool" : p[0] === "tank" ? "hk-fuel" : "hk-metal" }, pg);
			T(r[0] + r[2] / 2, r[1] + r[3] / 2 + 5, p[1], "hk-lbl", pg, "middle");
			var go = function () { K.goLesson(p[2]); };
			pg.addEventListener("click", go); pg.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
		});
		var sw = E("g", { "class": "hk-part", tabindex: 0, role: "link", "aria-label": "Steering" }, g);
		E("circle", { cx: 330, cy: 160, r: 24, "class": "hk-metal", fill: "none" }, sw); T(330, 200, "Steering wheel", "hk-sm", sw, "middle");
		sw.addEventListener("click", function () { K.goLesson("steering"); });
		[[140, 108], [140, 332], [640, 108], [640, 332]].forEach(function (p) {
			var sg = E("g", { "class": "hk-part", tabindex: 0, role: "link", "aria-label": "Suspension" }, g);
			E("circle", { cx: p[0] + 40, cy: p[1], r: 12, "class": "hk-oilbg", stroke: "#a16207" }, sg);
			sg.addEventListener("click", function () { K.goLesson("suspension"); });
		});
		T(400, 430, "Click any part to open its lesson. Yellow circles = springs (suspension).", "hk-sm", g, "middle");
	}
	return { id: "overview", title: "The whole car", tip: "Click a part to jump to its lesson.",
		ctl: [{ k: "lay", t: "seg", label: "Car type", v: "petrol", opts: [["petrol", "Front-wheel drive"], ["rwd", "Rear-wheel drive"], ["ev", "Electric"]] },
			{ k: "spd", t: "range", label: "Speed", min: 0, max: 120, step: 5, v: 40, fmt: function (v) { return v + " km/h"; } }],
		build: build, change: function (k, s) { if (k === "lay") { var svg = g.ownerSVGElement; g.remove(); build(svg, s); } },
		frame: function (dt, s) { spin += dt * s.spd / 3.6 / (Math.PI * 0.63) * 16 * 6; wheels.forEach(function (w) { K.set(w.tread, { transform: "translate(" + (-(spin % 16)).toFixed(1) + " 0)" }); }); },
		read: function (s) { var d = 0.632, rpm = s.spd / 3.6 / (Math.PI * d) * 60; return [["Wheel speed", K.f(rpm) + " rpm"], ["Engine (5th gear)", s.lay === "ev" ? "motor " + K.f(rpm * 9) + " rpm" : K.f(K.H.rpmAt(s.spd, K.H.GEARS[4], K.H.FINAL, d)) + " rpm"], ["Driven wheels", s.lay === "petrol" ? "front" : "rear"]]; },
		text: "<p>A car is a handful of systems working together. The <b>engine</b> (or, in an electric car, the <b>motor</b>) makes turning force. The <b>gearbox</b> matches the engine&rsquo;s speed to the road speed, and the <b>differential</b> shares the drive between two wheels. Around them, helper systems keep things going: <b>fuel and air</b> in, <b>ignition</b> to light it, <b>cooling</b> and <b>oil</b> so it doesn&rsquo;t overheat or wear out, the <b>battery</b> and <b>alternator</b> for electricity, and the <b>exhaust</b> to clean and quieten what comes out.</p><p>The rest is about control: <b>brakes</b> to stop, <b>steering</b> to turn, <b>suspension</b> to keep the tyres on the road over bumps, and the <b>tyres</b>, four patches of rubber about the size of your hand, which do all the actual gripping.</p><p>Front-wheel drive puts the engine, gearbox and differential together at the front, which saves space and weight. Rear-wheel drive sends power down a driveshaft to a differential at the back. An electric car carries a big battery in the floor and a motor near the driven wheels, with a single gear.</p>",
		tryit: ["Switch between the three car types and see what moves where.", "Click the radiator, the battery or the fuel tank to open their lessons."],
		quiz: { q: "In a front-wheel drive petrol car, where is the differential?", a: ["Inside the gearbox, at the front", "At the back, between the rear wheels", "There is none"], ok: 0, why: "Front-wheel drive cars build the differential into the gearbox case (together called a transaxle), right next to the engine." }
	};
},

/* ---------- 2. Four-stroke engine ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, ang = 0;
	var CX = 230, CY = 375, R = 42, LROD = 140, BORE = 120, TOPY = 95;
	function pistonY(c) { return CY - (H.piston(c, R, LROD) + (LROD - R)); } /* pin height in px */
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		if (s.mode === "four") return buildFour(g, s);
		/* cylinder walls and head */
		E("rect", { x: CX - BORE / 2 - 14, y: TOPY - 4, width: 14, height: 250, "class": "hk-metal" }, g);
		E("rect", { x: CX + BORE / 2, y: TOPY - 4, width: 14, height: 250, "class": "hk-metal" }, g);
		E("path", { d: "M" + (CX - 120) + " " + (TOPY - 4) + " H" + (CX - 74) + " L" + (CX - 60) + " " + (TOPY - 50) + " H" + (CX + 60) + " L" + (CX + 74) + " " + (TOPY - 4) + " H" + (CX + 120) + " V" + (TOPY - 70) + " H" + (CX - 120) + " Z", "class": "hk-metal" }, g);
		/* ports */
		o.inPort = E("path", { d: "M" + (CX - 120) + " " + (TOPY - 32) + " H" + (CX - 52) + " L" + (CX - 38) + " " + (TOPY - 6), "class": "hk-airs", "stroke-width": 16, opacity: 0.35 }, g);
		o.exPort = E("path", { d: "M" + (CX + 120) + " " + (TOPY - 32) + " H" + (CX + 52) + " L" + (CX + 38) + " " + (TOPY - 6), "class": "hk-line", "stroke-width": 16, opacity: 0.35 }, g);
		o.gas = E("rect", { x: CX - BORE / 2, y: TOPY, width: BORE, height: 50, "class": "hk-airbg" }, g);
		/* valves */
		o.vin = E("g", null, g); E("line", { x1: CX - 32, y1: TOPY - 90, x2: CX - 32, y2: TOPY - 6, "class": "hk-line", "stroke-width": 5 }, o.vin); E("rect", { x: CX - 50, y: TOPY - 8, width: 36, height: 7, rx: 2, "class": "hk-metal2" }, o.vin);
		o.vex = E("g", null, g); E("line", { x1: CX + 32, y1: TOPY - 90, x2: CX + 32, y2: TOPY - 6, "class": "hk-line", "stroke-width": 5 }, o.vex); E("rect", { x: CX + 14, y: TOPY - 8, width: 36, height: 7, rx: 2, "class": "hk-metal2" }, o.vex);
		/* spark plug */
		E("rect", { x: CX - 6, y: TOPY - 100, width: 12, height: 52, "class": "hk-ink" }, g); E("rect", { x: CX - 9, y: TOPY - 120, width: 18, height: 22, rx: 3, "class": "hk-card" }, g);
		o.spark = E("polygon", { points: K.pts([[CX, TOPY - 50], [CX - 14, TOPY - 30], [CX - 3, TOPY - 32], [CX - 10, TOPY - 12], [CX + 12, TOPY - 38], [CX + 2, TOPY - 36], [CX + 9, TOPY - 50]]), "class": "hk-spark", opacity: 0 }, g);
		/* piston, rod, crank */
		o.rod = E("line", { "class": "hk-line", "stroke-width": 14, "stroke-linecap": "round" }, g);
		o.piston = E("g", null, g); E("rect", { x: CX - BORE / 2 + 2, y: -28, width: BORE - 4, height: 56, rx: 4, "class": "hk-metal2" }, o.piston);
		[-20, -12].forEach(function (yy) { E("line", { x1: CX - BORE / 2 + 2, y1: yy, x2: CX + BORE / 2 - 2, y2: yy, "class": "hk-thin" }, o.piston); });
		E("circle", { cx: CX, cy: 8, r: 7, "class": "hk-ink" }, o.piston);
		E("circle", { cx: CX, cy: CY, r: R + 22, "class": "hk-metal", opacity: 0.6 }, g);
		o.crank = E("line", { "class": "hk-line", "stroke-width": 16, "stroke-linecap": "round" }, g);
		E("circle", { cx: CX, cy: CY, r: 9, "class": "hk-ink" }, g);
		o.pin = E("circle", { r: 8, "class": "hk-ink" }, g);
		T(CX - 120, TOPY - 78, "Intake", "hk-sm", g); T(CX + 120, TOPY - 78, "Exhaust", "hk-sm", g, "end");
		o.label = T(CX, 440, "", "hk-big", g, "middle");
		/* timeline: 720 degrees */
		var tx = 420, tw = 350, ty = 70;
		T(tx, ty - 16, "One full cycle = two turns of the crank (720°)", "hk-sm", g);
		var cls = ["hk-airbg", "hk-card", "hk-fire2", "hk-metal"];
		H.STROKES.forEach(function (n, i) { E("rect", { x: tx + i * tw / 4, y: ty, width: tw / 4, height: 30, "class": cls[i], stroke: "currentColor", "stroke-opacity": 0.25 }, g); T(tx + i * tw / 4 + tw / 8, ty + 20, n, i === 2 ? "hk-sm hk-dk" : i === 3 ? "hk-sm hk-on" : "hk-sm", g, "middle"); });
		o.mark = E("rect", { y: ty - 6, width: 4, height: 42, "class": "hk-acc" }, g);
		/* pressure chart */
		o.ch = K.chart(tx, 120, tw, 210, { x0: 0, x1: 720, y0: 0, y1: 60, xt: [0, 180, 360, 540, 720], yt: [0, 20, 40, 60], xl: "crank angle °", yl: "Pressure in the cylinder, bar" }, g);
		o.dot = E("circle", { r: 6, "class": "hk-bad" }, o.ch.top);
		drawCurve(s);
		/* valve lift bars */
		T(tx, 360, "Valves", "hk-sm", g);
		o.inBar = E("rect", { x: tx + 60, y: 350, height: 12, rx: 3, "class": "hk-air" }, g); T(tx + 60, 380, "intake", "hk-sm", g);
		o.exBar = E("rect", { x: tx + 200, y: 350, height: 12, rx: 3, "class": "hk-metal2" }, g); T(tx + 200, 380, "exhaust", "hk-sm", g);
		upd(s);
	}
	function drawCurve(s) { var p = []; for (var c = 0; c <= 720; c += 4) p.push([c, H.pressure(c, 10, s.thr / 100)]); o.ch.draw([{ pts: p, cls: "hk-accs" }]); }
	function buildFour(g, s) {
		o.cyl = [];
		T(400, 30, "Four cylinders on one crankshaft: firing order 1-3-4-2", "hk-txt", g, "middle");
		for (var n = 1; n <= 4; n++) {
			var x = 110 + (n - 1) * 175, c = {};
			E("rect", { x: x - 52, y: 60, width: 104, height: 210, rx: 6, "class": "hk-card" }, g);
			c.gas = E("rect", { x: x - 46, y: 66, width: 92, height: 40, "class": "hk-airbg" }, g);
			c.pis = E("rect", { x: x - 46, width: 92, height: 44, rx: 4, "class": "hk-metal2" }, g);
			c.rod = E("line", { "class": "hk-line", "stroke-width": 10, "stroke-linecap": "round" }, g);
			c.crank = E("line", { "class": "hk-line", "stroke-width": 12, "stroke-linecap": "round" }, g);
			E("circle", { cx: x, cy: 330, r: 6, "class": "hk-ink" }, g);
			T(x, 52, "Cylinder " + n, "hk-sm", g, "middle");
			c.name = T(x, 395, "", "hk-txt", g, "middle");
			c.flash = E("circle", { cx: x, cy: 78, r: 14, "class": "hk-spark", opacity: 0 }, g);
			c.x = x; o.cyl.push(c);
		}
		E("line", { x1: 40, y1: 330, x2: 760, y2: 330, "class": "hk-line", "stroke-width": 6 }, g);
		o.order = T(400, 435, "", "hk-big", g, "middle");
		upd(s);
	}
	function upd(s) {
		if (s.mode === "four") {
			var pc = H.powerCyl(ang);
			o.cyl.forEach(function (c, i) {
				var a = H.cylAngle(i + 1, ang), st = H.stroke(a), x = c.x;
				var py = 330 - (H.piston(a, 26, 90) + (90 - 26)) * 1.25; /* pin height */
				var cr = a * Math.PI / 180;
				var px = x + 26 * Math.sin(cr), pyc = 330 - 26 * Math.cos(cr);
				K.set(c.crank, { x1: x, y1: 330, x2: px, y2: pyc }); K.set(c.rod, { x1: px, y1: pyc, x2: x, y2: py });
				K.set(c.pis, { y: py - 22 }); K.set(c.gas, { height: Math.max(4, py - 22 - 66), "class": st.i === 2 ? (st.frac < 0.25 ? "hk-fire" : "hk-fire2") : st.i === 3 ? "hk-gas" : "hk-airbg" });
				K.txt(c.name, st.name); c.name.setAttribute("class", st.i === 2 ? "hk-txt hk-bad" : "hk-txt");
				K.set(c.flash, { opacity: (a > 352 && a < 372) ? 1 : 0 });
			});
			K.txt(o.order, "Power stroke now: cylinder " + pc);
			return;
		}
		var c = ang, st = H.stroke(c), py = pistonY(c), cr = c * Math.PI / 180;
		var px = CX + R * Math.sin(cr), pyc = CY - R * Math.cos(cr);
		K.set(o.crank, { x1: CX, y1: CY, x2: px, y2: pyc }); K.set(o.pin, { cx: px, cy: pyc });
		K.set(o.rod, { x1: px, y1: pyc, x2: CX, y2: py });
		K.set(o.piston, { transform: "translate(0 " + py.toFixed(1) + ")" });
		var top = py - 28;
		K.set(o.gas, { height: Math.max(2, top - TOPY), "class": st.i === 2 ? (st.frac < 0.2 ? "hk-fire" : "hk-fire2") : st.i === 3 ? "hk-gas" : "hk-airbg" });
		var li = H.valveLift(c, "in"), le = H.valveLift(c, "ex");
		K.set(o.vin, { transform: "translate(0 " + (li * 14).toFixed(1) + ")" }); K.set(o.vex, { transform: "translate(0 " + (le * 14).toFixed(1) + ")" });
		K.set(o.inPort, { opacity: 0.25 + 0.75 * li }); K.set(o.exPort, { opacity: 0.25 + 0.75 * le });
		K.set(o.spark, { opacity: (c > 360 - H.advance(s.rpm, s.thr / 100) - 6 && c < 362) ? 1 : 0 });
		K.txt(o.label, st.name + " stroke");
		K.set(o.mark, { x: 420 + c / 720 * 350 - 2 });
		K.set(o.dot, { cx: o.ch.X(c), cy: o.ch.Y(H.pressure(c, 10, s.thr / 100)) });
		K.set(o.inBar, { width: Math.max(1, li * 120) }); K.set(o.exBar, { width: Math.max(1, le * 120) });
	}
	return { id: "engine", title: "Four-stroke engine", tip: "Slow motion shows the strokes; slide the crank angle while paused to step through.",
		ctl: [{ k: "mode", t: "seg", label: "View", v: "one", opts: [["one", "One cylinder"], ["four", "Four cylinders"]] },
			{ k: "rpm", t: "range", label: "Engine speed", min: 800, max: 6500, step: 100, v: 1500, fmt: function (v) { return K.f(v) + " rpm"; } },
			{ k: "slow", t: "seg", label: "Slow motion", v: "50", opts: [["200", "1/200"], ["50", "1/50"], ["10", "1/10"], ["1", "Real"]] },
			{ k: "thr", t: "range", label: "Accelerator", min: 0, max: 100, step: 5, v: 60, fmt: function (v) { return v + "%"; } },
			{ k: "ca", t: "range", label: "Crank angle (move it)", min: 0, max: 719, step: 1, v: 0, temp: true, fmt: function (v) { return v + "°"; } }],
		build: build,
		change: function (k, s) { if (k === "mode") { var svg = o.label ? o.label.ownerSVGElement : document.getElementById("hc-svg"); svg.querySelectorAll(":scope > g").forEach(function (n) { n.remove(); }); build(svg, s); } else if (k === "ca") { ang = s.ca; upd(s); } else if (k === "thr" && o.ch) drawCurve(s); },
		reset: function (s) { ang = 0; s.ca = 0; K.syncCtl(); upd(s); },
		frame: function (dt, s) { ang = (ang + s.rpm / 60 * 360 / +s.slow * dt) % 720; s.ca = Math.floor(ang); upd(s); if (dt) { var inp = document.getElementById("hc-c-ca"); if (inp && document.activeElement !== inp) { inp.value = s.ca; var out = document.getElementById("hc-c-ca-o"); if (out) out.textContent = s.ca + "°"; } } },
		read: function (s) {
			var st = H.stroke(ang);
			return [["Stroke", st.name], ["Crank angle", K.f(ang) + "° of 720°"], ["Pressure", K.f(H.pressure(ang, 10, s.thr / 100), 1) + " bar"], ["Spark before top", K.f(H.advance(s.rpm, s.thr / 100), 1) + "°"],
				["Sparks per second (4 cyl)", K.f(H.firesPerSecond(s.rpm, 4))], ["One turn takes", K.f(60000 / s.rpm, 1) + " ms"]];
		},
		text: "<p>A petrol engine is a pump that gets paid in heat. Each cylinder repeats four strokes, two turns of the crankshaft in all:</p><ul><li><b>Intake:</b> the piston slides down with the intake valve open and pulls in air mixed with a mist of fuel.</li><li><b>Compression:</b> both valves shut and the piston comes back up, squeezing the mix to about a tenth of its volume. Squeezed gas burns faster and gives more push.</li><li><b>Power:</b> just before the top, the spark plug fires. The burning gas reaches 40&ndash;60 bar (40&ndash;60 times the air pressure around you) and shoves the piston down. This is the only stroke that makes work.</li><li><b>Exhaust:</b> the exhaust valve opens and the rising piston pushes the burnt gas out.</li></ul><p>The <b>connecting rod</b> and <b>crankshaft</b> turn the piston&rsquo;s up-and-down into turning, like your knee and the pedal of a bike. The valves are opened by a <b>camshaft</b> that turns at half the crank&rsquo;s speed, because each valve opens once every two turns. Notice both valves are slightly open together at the top of the exhaust stroke: this &ldquo;overlap&rdquo; lets the outgoing gas help pull the fresh charge in.</p><p>With four cylinders, the crank is built so one cylinder is always on its power stroke: a push every half turn. They fire in the order 1-3-4-2, which spreads the pushes along the crankshaft.</p>",
		tryit: ["Pause, then drag the crank angle slider slowly from 0 to 720 and watch the valves and the pressure.", "Switch to Four cylinders: exactly one cylinder is on its power stroke at any moment.", "Set Real speed at 6,500 rpm: each cylinder fires 54 times a second."],
		quiz: { q: "Which stroke actually pushes the car along?", a: ["Intake", "Compression", "Power", "Exhaust"], ok: 2, why: "Only the power stroke makes work; the other three are paid for by the crankshaft's momentum and the other cylinders.", hint: "Watch the pressure chart: when is the pressure high while the piston is going down?" }
	};
},

/* ---------- 3. Ignition ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, t = 0, phase = 0;
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		/* battery */
		E("rect", { x: 30, y: 150, width: 90, height: 70, rx: 6, "class": "hk-ink" }, g); E("rect", { x: 44, y: 140, width: 16, height: 10, "class": "hk-pos" }, g); E("rect", { x: 90, y: 140, width: 16, height: 10, "class": "hk-metal2" }, g);
		T(75, 245, "Battery 12 V", "hk-sm", g, "middle");
		/* coil: iron core with two windings */
		E("rect", { x: 230, y: 90, width: 30, height: 200, rx: 4, "class": "hk-metal2" }, g);
		for (var i = 0; i < 7; i++) E("ellipse", { cx: 245, cy: 120 + i * 22, rx: 34, ry: 8, "class": "hk-oils", "stroke-width": 5 }, g);
		for (var j = 0; j < 18; j++) E("ellipse", { cx: 245, cy: 105 + j * 10, rx: 22, ry: 4, "class": "hk-elecs", "stroke-width": 1.5 }, g);
		T(245, 76, "Ignition coil", "hk-txt", g, "middle"); T(245, 30, "orange: primary, a few hundred thick turns", "hk-sm", g, "middle"); T(245, 48, "purple: secondary, ~100 x more thin turns", "hk-sm", g, "middle");
		o.field = E("g", { opacity: 0 }, g); [70, 95, 120].forEach(function (rx) { E("ellipse", { cx: 245, cy: 190, rx: rx, ry: rx * 1.25, "class": "hk-thin", "stroke-dasharray": "5 5" }, o.field); });
		/* primary wires */
		E("polyline", { points: "52,140 52,110 211,110", "class": "hk-oils" }, g);
		E("polyline", { points: "211,270 160,270 160,360 98,360 98,150", "class": "hk-oils" }, g);
		o.sw = E("line", { x1: 160, y1: 320, x2: 160, y2: 355, "class": "hk-line", "stroke-width": 5 }, g);
		E("rect", { x: 100, y: 300, width: 120, height: 34, rx: 6, "class": "hk-card" }, g); T(160, 322, "ECU switch", "hk-sm", g, "middle");
		o.swState = T(160, 395, "", "hk-txt", g, "middle");
		/* secondary to plug */
		E("polyline", { points: "260,100 420,100 420,150", "class": "hk-elecs" }, g);
		/* plug */
		E("rect", { x: 405, y: 150, width: 30, height: 60, rx: 5, "class": "hk-card" }, g); E("rect", { x: 400, y: 210, width: 40, height: 26, "class": "hk-metal2" }, g);
		E("rect", { x: 416, y: 236, width: 8, height: 22, "class": "hk-ink" }, g);
		o.gapG = E("path", { "class": "hk-line", "stroke-width": 6 }, g);
		o.spark = E("polyline", { "class": "hk-sparks", opacity: 0, "stroke-width": 4 }, g);
		o.glow = E("circle", { cx: 420, cy: 270, r: 26, "class": "hk-spark", opacity: 0 }, g);
		T(420, 325, "Spark plug", "hk-sm", g, "middle"); o.gapT = T(420, 343, "", "hk-sm", g, "middle");
		/* current chart */
		o.ch = K.chart(500, 40, 280, 190, { x0: 0, x1: 8, y0: 0, y1: 25, xt: [0, 2, 4, 6, 8], yt: [0, 10, 20], xl: "ms of charging", yl: "Coil current, A" }, g);
		o.cdot = E("circle", { r: 6, "class": "hk-bad" }, o.ch.top);
		o.dwl = E("line", { "class": "hk-bads", "stroke-dasharray": "4 4" }, o.ch.top);
		var p = []; for (var x = 0; x <= 8; x += 0.1) p.push([x, H.coilCurrent(x)]); o.ch.draw([{ pts: p }]);
		/* advance dial */
		o.dial = E("g", null, g);
		E("circle", { cx: 640, cy: 345, r: 70, "class": "hk-card" }, o.dial); T(640, 265, "Top", "hk-sm", o.dial, "middle");
		E("line", { x1: 640, y1: 275, x2: 640, y2: 288, "class": "hk-line" }, o.dial);
		o.adv = E("path", { "class": "hk-fire2", opacity: 0.7 }, o.dial);
		o.crank = E("line", { x1: 640, y1: 345, "class": "hk-line", "stroke-width": 5 }, o.dial);
		o.advT = T(640, 426, "", "hk-sm", o.dial, "middle"); o.advT2 = T(640, 446, "", "hk-sm", o.dial, "middle");
		upd(s);
	}
	function upd(s) {
		var a = H.advance(s.rpm, s.load / 100), r = 66, rad = -a * Math.PI / 180;
		var x2 = 640 + r * Math.sin(rad), y2 = 345 - r * Math.cos(rad);
		K.set(o.crank, { x2: x2.toFixed(1), y2: y2.toFixed(1) });
		K.set(o.adv, { d: "M640 345 L640 " + (345 - r) + " A" + r + " " + r + " 0 0 0 " + x2.toFixed(1) + " " + y2.toFixed(1) + " Z" });
		K.txt(o.advT, "Spark " + K.f(a, 1) + "° before top"); K.txt(o.advT2, a > 20 ? "(early, for high rpm)" : "(late, for low rpm / heavy load)");
		K.set(o.dwl, { x1: o.ch.X(s.dwell), y1: o.ch.Y(0), x2: o.ch.X(s.dwell), y2: o.ch.Y(25) });
		var gp = s.gap * 14;
		K.set(o.gapG, { d: "M440 248 V" + (258 + gp) + " H420" });
		K.txt(o.gapT, "gap " + K.f(s.gap, 2) + " mm");
	}
	function sparkPath(gp) { return K.pts([[420, 258], [414, 258 + gp * 0.3], [426, 258 + gp * 0.55], [416, 258 + gp * 0.8], [420, 258 + gp]]); }
	return { id: "ignition", title: "Ignition and spark", tip: "The animation runs one spark about every two seconds; the numbers use the real timing.",
		ctl: [{ k: "dwell", t: "range", label: "Charging time (dwell)", min: 0.5, max: 6, step: 0.1, v: 3, fmt: function (v) { return K.f(v, 1) + " ms"; } },
			{ k: "gap", t: "range", label: "Plug gap", min: 0.5, max: 1.6, step: 0.05, v: 0.9, fmt: function (v) { return K.f(v, 2) + " mm"; } },
			{ k: "rpm", t: "range", label: "Engine speed", min: 800, max: 6500, step: 100, v: 2500, fmt: function (v) { return K.f(v) + " rpm"; } },
			{ k: "load", t: "range", label: "Load (accelerator)", min: 0, max: 100, step: 5, v: 40, fmt: function (v) { return v + "%"; } }],
		build: build, change: function (k, s) { upd(s); },
		frame: function (dt, s) {
			t += dt; var cyc = 2.2, ph = (t % cyc) / cyc, chargeEnd = 0.75; /* 0..0.75 charging, then spark */
			var charging = ph < chargeEnd, ms = charging ? ph / chargeEnd * s.dwell : s.dwell;
			var i = charging ? H.coilCurrent(ms) : 0;
			K.set(o.cdot, { cx: o.ch.X(Math.min(ms, 8)), cy: o.ch.Y(charging ? i : H.coilCurrent(s.dwell)) });
			K.set(o.field, { opacity: charging ? (i / 22.5).toFixed(2) : 0 });
			K.set(o.sw, { x2: charging ? 160 : 185, y2: charging ? 355 : 345 });
			K.txt(o.swState, charging ? "Switch closed: coil charging" : "Switch opens: field collapses, spark!");
			var e = H.coilEnergyMJ(s.dwell), need = 25 + s.gap * 45, fire = !charging && ph < chargeEnd + 0.08;
			var ok = e >= need;
			K.set(o.spark, { points: sparkPath(s.gap * 14), opacity: fire ? (ok ? 1 : 0.35) : 0 });
			K.set(o.glow, { opacity: fire && ok ? 0.35 : 0 });
		},
		read: function (s) {
			var e = H.coilEnergyMJ(s.dwell), need = 25 + s.gap * 45, kv = H.sparkKV(s.gap, 8 + s.load / 10);
			var period = 120000 / s.rpm, duty = s.dwell / period;
			return [["Stored energy", K.f(e) + " mJ", e < need ? "bad" : "ok"], ["Needed for this gap", "about " + K.f(need) + " mJ"], ["Spark voltage", "about " + K.f(kv, 0) + " kV"],
				["Time between sparks", K.f(period, 1) + " ms"], ["Coil on for", K.f(duty * 100) + "% of the time", duty > 0.7 ? "bad" : ""], ["Result", e < need ? "Weak spark: misfire" : duty > 0.7 ? "Coil runs hot" : "Good spark", e < need || duty > 0.7 ? "bad" : "ok"]];
		},
		text: "<p>Air and fuel squeezed in a cylinder won&rsquo;t light by themselves (in a petrol engine), so a spark plug makes a tiny bolt of lightning across a gap of about 1 mm. That takes 20,000 to 40,000 volts, but the car only has 12. The <b>ignition coil</b> makes the rest.</p><p>A coil is two windings round an iron core: a thick <b>primary</b> with a few hundred turns and a thin <b>secondary</b> with about a hundred times more. The engine computer (ECU) closes a switch and current builds up in the primary, storing energy in a magnetic field. This &ldquo;dwell&rdquo; takes a few milliseconds, because a coil resists sudden changes of current. At the exact moment the spark is wanted, the switch opens. The field collapses in a few millionths of a second, and that fast change makes a huge voltage in the many turns of the secondary. It jumps the plug gap as a spark.</p><p><b>Timing</b> matters as much as strength. The flame takes about 2 milliseconds to burn across the cylinder, so the spark comes <i>before</i> the piston reaches the top, more so at high rpm when the piston moves faster. Under heavy load the ECU fires a little later to avoid <b>knock</b>, where the last of the mix explodes instead of burning smoothly. Modern cars have one coil sitting right on top of each plug.</p>",
		tryit: ["Cut the charging time below 2 ms: the coil stores too little energy and the spark turns weak.", "Open the plug gap to 1.5 mm: a worn plug needs more voltage and more energy.", "Raise the engine speed and watch the spark move earlier on the dial."],
		quiz: { q: "When does the spark happen?", a: ["When the switch closes and current starts to flow", "When the switch opens and the magnetic field collapses", "All the time while the engine runs"], ok: 1, why: "The fast collapse of the field when the current is cut makes the high voltage in the secondary winding." }
	};
},

/* ---------- 4. Fuel injection and air ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, t = 0;
	function calc(s) {
		var map = H.mapFromThrottle(s.thr / 100), ve = 0.75 + 0.15 * Math.sin(Math.PI * Math.min(1, s.rpm / 6500));
		var air = H.airPerCycleMg(1.6, 4, map, ve), fuel = H.fuelMg(air, s.lam), pw = H.pulseMs(fuel, 250);
		return { map: map, air: air, fuel: fuel, pw: pw, duty: H.injDuty(pw, s.rpm), gs: H.airflowGs(air, s.rpm, 4), lph: H.fuelLph(fuel, s.rpm, 4) };
	}
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		/* air path */
		E("rect", { x: 20, y: 70, width: 90, height: 80, rx: 8, "class": "hk-card" }, g); T(65, 165, "Air filter", "hk-sm", g, "middle");
		for (var i = 0; i < 8; i++) E("line", { x1: 30 + i * 10, y1: 78, x2: 30 + i * 10, y2: 142, "class": "hk-thin" }, g);
		E("path", { d: "M110 95 H440 V125 H110 Z", "class": "hk-airbg" }, g);
		E("rect", { x: 160, y: 88, width: 40, height: 44, rx: 4, "class": "hk-metal" }, g); T(180, 165, "Air-flow sensor", "hk-sm", g, "middle");
		E("circle", { cx: 300, cy: 110, r: 26, "class": "hk-card" }, g);
		o.plate = E("line", { x1: 300, y1: 86, x2: 300, y2: 134, "class": "hk-line", "stroke-width": 5 }, g);
		T(300, 165, "Throttle", "hk-sm", g, "middle"); T(300, 76, "(the accelerator moves it)", "hk-sm", g, "middle");
		E("path", { d: "M440 95 Q520 95 520 170 V250 H490 V170 Q490 125 440 125 Z", "class": "hk-airbg" }, g);
		T(445, 80, "Intake manifold", "hk-sm", g);
		/* cylinder */
		E("rect", { x: 450, y: 260, width: 160, height: 170, rx: 6, "class": "hk-card" }, g);
		o.valve = E("g", null, g); E("line", { x1: 505, y1: 230, x2: 505, y2: 262, "class": "hk-line", "stroke-width": 4 }, o.valve); E("rect", { x: 488, y: 260, width: 34, height: 6, "class": "hk-metal2" }, o.valve);
		o.mix = E("rect", { x: 456, y: 270, width: 148, height: 60, "class": "hk-airbg" }, g);
		o.pis = E("rect", { x: 456, width: 148, height: 50, rx: 4, "class": "hk-metal2" }, g);
		T(530, 445, "Cylinder", "hk-sm", g, "middle");
		/* fuel path */
		E("rect", { x: 30, y: 330, width: 130, height: 80, rx: 10, "class": "hk-fuel", opacity: 0.85 }, g); T(95, 375, "Fuel tank", "hk-lbl", g, "middle");
		E("circle", { cx: 130, cy: 395, r: 10, "class": "hk-ink" }, g); T(130, 430, "pump", "hk-sm", g, "middle");
		E("polyline", { points: "130,385 130,300 350,300 350,210 420,210", "class": "hk-fuels", "stroke-width": 6 }, g);
		E("rect", { x: 330, y: 200, width: 100, height: 20, rx: 4, "class": "hk-metal" }, g); T(380, 240, "fuel rail (~3-4 bar)", "hk-sm", g, "middle");
		E("rect", { x: 418, y: 190, width: 16, height: 46, rx: 3, "class": "hk-ink", transform: "rotate(-40 426 213)" }, g); T(370, 186, "Injector", "hk-sm", g, "end");
		o.spray = E("path", { d: "M450 236 L478 254 L490 242 Z", "class": "hk-fuel", opacity: 0 }, g);
		o.fuelFlow = K.flow([[130, 385], [130, 300], [350, 300], [350, 210], [420, 210]], 10, 4, "hk-fuel", g);
		o.airFlow = K.flow([[25, 110], [440, 110], [505, 135], [505, 250]], 18, 4.5, "hk-air", g);
		/* computer box */
		E("rect", { x: 622, y: 60, width: 168, height: 170, rx: 8, "class": "hk-card" }, g); T(706, 84, "Engine computer", "hk-txt", g, "middle");
		o.ecu = [T(634, 112, "", "hk-sm", g), T(634, 134, "", "hk-sm", g), T(634, 156, "", "hk-sm", g), T(634, 178, "", "hk-sm", g), T(634, 200, "", "hk-sm", g)];
		E("polyline", { points: "200,88 200,40 700,40 700,60", "class": "hk-thin", "stroke-dasharray": "4 4" }, g);
		E("polyline", { points: "622,200 610,200 610,180 440,180 430,195", "class": "hk-thin", "stroke-dasharray": "4 4" }, g);
		/* exhaust lambda */
		E("polyline", { points: "610,300 790,300", "class": "hk-line", "stroke-width": 10, opacity: 0.4 }, g); T(785, 288, "exhaust", "hk-sm", g, "end");
		E("rect", { x: 690, y: 268, width: 20, height: 30, rx: 4, "class": "hk-ink" }, g); T(700, 330, "oxygen sensor", "hk-sm", g, "middle");
		o.lamT = T(700, 348, "", "hk-sm", g, "middle");
	}
	return { id: "fuel", title: "Fuel injection and air", tip: "Blue dots = air, orange dots = petrol. Speed of the dots follows the real flow.",
		ctl: [{ k: "thr", t: "range", label: "Accelerator (throttle)", min: 0, max: 100, step: 1, v: 30, fmt: function (v) { return v + "%"; } },
			{ k: "rpm", t: "range", label: "Engine speed", min: 800, max: 6500, step: 100, v: 2500, fmt: function (v) { return K.f(v) + " rpm"; } },
			{ k: "lam", t: "range", label: "Mixture (lambda)", min: 0.8, max: 1.2, step: 0.01, v: 1, fmt: function (v) { return K.f(v, 2) + (v < 0.98 ? " rich" : v > 1.02 ? " lean" : " just right"); } }],
		build: build,
		frame: function (dt, s) {
			var c = calc(s); t += dt;
			K.rot(o.plate, -90 * s.thr / 100, 300, 110);
			o.airFlow.step(15 + c.gs * 2.2, dt); o.fuelFlow.step(5 + c.lph * 2, dt);
			var ph = (t * s.rpm / 60 / 2 / 25) % 1; /* slowed engine cycle */
			var intake = ph < 0.25;
			K.set(o.spray, { opacity: intake && ph < 0.2 ? 0.85 : 0 });
			K.set(o.valve, { transform: "translate(0 " + (intake ? Math.sin(ph / 0.25 * Math.PI) * 12 : 0).toFixed(1) + ")" });
			var py = 300 + 60 * (ph < 0.5 ? (ph < 0.25 ? ph / 0.25 : 1 - (ph - 0.25) / 0.25) : (ph < 0.75 ? (ph - 0.5) / 0.25 : 1 - (ph - 0.75) / 0.25));
			K.set(o.pis, { y: py }); K.set(o.mix, { height: Math.max(4, py - 270), "class": s.lam < 0.95 ? "hk-fuel" : "hk-airbg" });
			K.txt(o.ecu[0], "Air: " + K.f(c.gs, 1) + " g/s"); K.txt(o.ecu[1], "Air/cylinder: " + K.f(c.air) + " mg"); K.txt(o.ecu[2], "Fuel shot: " + K.f(c.fuel, 1) + " mg");
			K.txt(o.ecu[3], "Injector: " + K.f(c.pw, 2) + " ms"); K.txt(o.ecu[4], "Ratio " + K.f(14.7 * s.lam, 1) + " : 1");
			K.txt(o.lamT, s.lam < 0.98 ? "reads: rich, cut fuel" : s.lam > 1.02 ? "reads: lean, add fuel" : "reads: just right");
		},
		read: function (s) {
			var c = calc(s);
			return [["Manifold pressure", K.f(c.map, 2) + " bar" + (c.map < 0.9 ? " (vacuum)" : "")], ["Air per cylinder", K.f(c.air) + " mg"], ["Petrol per cylinder", K.f(c.fuel, 1) + " mg"],
				["Injector open", K.f(c.pw, 2) + " ms"], ["Injector duty", K.f(c.duty * 100) + "%", c.duty > 0.85 ? "bad" : ""], ["Fuel use", K.f(c.lph, 1) + " L per hour"]];
		},
		text: "<p>The accelerator pedal doesn&rsquo;t control fuel directly. It opens the <b>throttle</b>, a round flap in the air intake. Open it and the engine can breathe in more air; nearly closed (at idle), the cylinders suck against it and the <b>intake manifold</b> sits at about a third of normal air pressure. That &ldquo;vacuum&rdquo; is also what powers the brake booster.</p><p>A sensor measures the air coming in (by mass, in grams per second), and the <b>engine computer</b> works out the petrol to match. For a clean burn petrol needs about <b>14.7 kg of air for every 1 kg of fuel</b>. Engineers call that ratio lambda = 1. A bit more fuel (&ldquo;rich&rdquo;) gives a little more power and keeps things cool; a bit less (&ldquo;lean&rdquo;) saves fuel but runs hot.</p><p>The <b>fuel pump</b> in the tank keeps the <b>fuel rail</b> at a few bar. Each <b>injector</b> is an electric valve: the computer holds it open for a few milliseconds per cylinder per cycle and it sprays a fine mist at the intake valve (or, in direct-injection engines, straight into the cylinder at up to 200 bar). An <b>oxygen sensor</b> in the exhaust checks the result and the computer trims the next squirt, hundreds of times a minute.</p>",
		tryit: ["Close the throttle to 0%: the manifold pressure drops to about 0.3 bar.", "Floor it at 6,500 rpm and watch the injector duty climb.", "Move the mixture slider: the oxygen sensor tells the computer which way to correct."],
		quiz: { q: "What does the accelerator pedal really control in a petrol engine?", a: ["How much fuel the pump sends", "How much air gets in, through the throttle", "The spark voltage"], ok: 1, why: "The pedal opens the throttle; the computer measures the air and adds the matching fuel." }
	};
},

/* ---------- 5. Cooling ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, st = { T: 20, fan: false }, simT = 0;
	var LOADS = { idle: 6, city: 12, road: 18, tow: 32 };
	function tempCls(T) { return T < 60 ? "hk-cools" : T < 95 ? "hk-oils" : "hk-hots"; }
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		/* engine */
		E("rect", { x: 330, y: 140, width: 200, height: 170, rx: 12, "class": "hk-metal" }, g); T(430, 330, "Engine (water jacket inside)", "hk-sm", g, "middle");
		o.jacket = E("rect", { x: 345, y: 155, width: 170, height: 140, rx: 8, "class": "hk-cool", opacity: 0.5 }, g);
		/* radiator */
		E("rect", { x: 40, y: 110, width: 90, height: 240, rx: 6, "class": "hk-card" }, g);
		for (var i = 0; i < 14; i++) E("line", { x1: 46, y1: 122 + i * 16, x2: 124, y2: 122 + i * 16, "class": "hk-thin" }, g);
		T(85, 370, "Radiator", "hk-sm", g, "middle");
		o.fan = K.wheel(85, 230, 46, g, "hk-card", 4); o.fan.g.setAttribute("opacity", "0.85"); T(85, 400, "Fan", "hk-sm", g, "middle");
		/* hoses */
		o.top = E("polyline", { points: "330,165 250,165 250,120 130,120", "class": "hk-hots" }, g);
		o.bot = E("polyline", { points: "130,340 250,340 250,290 330,290", "class": "hk-cools" }, g);
		o.byp = E("polyline", { points: "280,165 280,290", "class": "hk-oils", "stroke-dasharray": "6 6" }, g);
		/* thermostat */
		E("rect", { x: 230, y: 148, width: 40, height: 34, rx: 6, "class": "hk-card" }, g);
		o.th = E("rect", { x: 236, y: 154, width: 28, height: 22, rx: 3, "class": "hk-oil" }, g);
		T(250, 140, "Thermostat", "hk-sm", g, "middle");
		/* pump */
		o.pump = K.wheel(300, 290, 16, g, "hk-metal2", 4); T(300, 322, "Pump", "hk-sm", g, "middle");
		/* heater core */
		E("rect", { x: 570, y: 180, width: 70, height: 60, rx: 6, "class": "hk-card" }, g); T(605, 260, "Heater (cabin)", "hk-sm", g, "middle");
		E("polyline", { points: "530,200 570,200", "class": "hk-oils" }, g); E("polyline", { points: "570,225 530,225", "class": "hk-oils" }, g);
		/* flows */
		o.fRad = K.flow([[330, 165], [250, 165], [250, 120], [130, 120], [130, 340], [250, 340], [250, 290], [330, 290]], 20, 4, "hk-cool", g);
		o.fByp = K.flow([[330, 165], [280, 165], [280, 290], [330, 290], [330, 165]], 8, 4, "hk-cool", g);
		/* gauge */
		E("path", { d: "M640 400 A70 70 0 0 1 780 400", "class": "hk-line", "stroke-width": 10 }, g);
		E("path", { d: "M738 340 A70 70 0 0 1 780 400", "class": "hk-hots", "stroke-width": 10 }, g);
		T(640, 420, "C", "hk-txt", g, "middle"); T(780, 420, "H", "hk-txt", g, "middle");
		o.needle = E("line", { x1: 710, y1: 400, x2: 710, y2: 345, "class": "hk-line", "stroke-width": 4 }, g);
		o.tT = T(710, 440, "", "hk-big", g, "middle");
		o.msg = T(320, 425, "", "hk-txt", g, "middle");
		o.ch = K.chart(560, 40, 220, 120, { x0: 0, x1: 600, y0: 0, y1: 130, xt: [0, 300, 600], yt: [0, 60, 90, 120], xl: "s", yl: "°C" }, g);
		o.hist = [];
	}
	function reset(s) { st = { T: s.amb, fan: false }; simT = 0; o.hist = []; }
	return { id: "cooling", title: "Cooling system", tip: "Time runs 20 times faster than real life, so warming up takes about half a minute.",
		ctl: [{ k: "load", t: "seg", label: "Driving", v: "city", opts: [["idle", "Idling"], ["city", "City"], ["road", "Highway"], ["tow", "Towing uphill"]] },
			{ k: "spd", t: "range", label: "Car speed (air through radiator)", min: 0, max: 120, step: 5, v: 40, fmt: function (v) { return v + " km/h"; } },
			{ k: "amb", t: "range", label: "Outside temperature", min: -20, max: 45, step: 1, v: 20, fmt: function (v) { return v + " °C"; } },
			{ k: "stuck", t: "check", label: "Thermostat stuck shut", v: false }, { k: "nofan", t: "check", label: "Fan broken", v: false },
			{ k: "cold", t: "btn", label: "Start again from cold", act: function (s) { reset(s); } }],
		build: function (svg, s) { build(svg, s); reset(s); }, reset: reset,
		frame: function (dt, s) {
			var steps = Math.round(dt * 20 / 0.05) || 0;
			var opt = { heatKW: LOADS[s.load], amb: s.amb, speedKmh: s.spd, thermo: s.stuck ? 0 : 1, fanOn: !s.nofan }, r = { open: H.thermostat(st.T) };
			for (var i = 0; i < steps; i++) { r = H.coolStep(st, opt, 0.05); st = { T: Math.min(r.T, 135), fan: r.fan }; simT += 0.05; }
			if (steps) { o.hist.push([simT, st.T]); if (o.hist.length > 400) o.hist.shift(); var x0 = Math.max(0, simT - 600); o.ch.axes({ x0: x0, x1: x0 + 600, xt: [] }); o.ch.draw([{ pts: o.hist.filter(function (p) { return p[0] >= x0; }), cls: "hk-bads" }]); }
			var open = s.stuck ? 0 : H.thermostat(st.T);
			K.set(o.th, { height: Math.max(2, 22 * (1 - open)), y: 154 + 22 * open });
			o.fRad.show(open > 0.02); o.fRad.step(30 + 140 * open, dt);
			o.fByp.step(40 * (1 - open) + 10, dt);
			o.pump.turn(dt * 400); if (st.fan) o.fan.turn(dt * 900);
			K.set(o.top, { "class": tempCls(st.T) }); K.set(o.jacket, { "class": st.T > 95 ? "hk-hot" : st.T > 60 ? "hk-oil" : "hk-cool" });
			var a = -90 + 180 * Math.max(0, Math.min(1, (st.T - 40) / 90)), rad = a * Math.PI / 180;
			K.set(o.needle, { x2: 710 + 55 * Math.sin(rad), y2: 400 - 55 * Math.cos(rad) });
			K.txt(o.tT, K.f(st.T) + " °C");
			K.txt(o.msg, st.T >= 120 ? "Overheating! Coolant boiling, stop the engine." : st.T > 104 ? "Running hot" : open < 0.02 ? "Warming up: thermostat shut, coolant stays in the engine" : st.fan ? "Fan on: pulling extra air through the radiator" : "Warm: thermostat open, radiator working");
			o.msg.setAttribute("class", st.T > 104 ? "hk-txt hk-bad" : "hk-txt");
		},
		read: function (s) { var open = s.stuck ? 0 : H.thermostat(st.T); return [["Coolant", K.f(st.T, 1) + " °C", st.T > 104 ? "bad" : st.T > 85 ? "ok" : ""], ["Thermostat open", K.f(open * 100) + "%"], ["Fan", st.fan ? "on" : "off"], ["Heat from the engine", K.f(LOADS[s.load]) + " kW"], ["Time", K.f(simT / 60, 1) + " min"]]; },
		text: "<p>Only about a third of the energy in petrol ends up turning the wheels. Roughly a third leaves with the exhaust and the rest soaks into the engine itself, enough to melt it within minutes. A mix of water and antifreeze called <b>coolant</b> carries that heat away.</p><p>The <b>water pump</b>, turned by the engine, pushes coolant through passages round the cylinders (the <b>water jacket</b>). From there it can go two ways. While the engine is cold, the <b>thermostat</b> (a wax-filled valve) stays shut and the coolant just loops back through the engine, so it warms up fast. A cold engine wears faster and burns more fuel. Around 88&nbsp;&deg;C the wax melts and expands, opening the valve, and hot coolant flows to the <b>radiator</b> at the front, where air rushing through thin fins takes the heat away.</p><p>Standing still there&rsquo;s no rushing air, so an electric <b>fan</b> switches on when the coolant gets hot. The system is also pressurised (about 1 bar above outside air), which lifts the boiling point to about 120&nbsp;&deg;C. The cabin <b>heater</b> is simply a small radiator inside the dashboard, using the same hot coolant.</p>",
		tryit: ["Press Start again from cold and watch the thermostat open around 88 °C.", "Choose Idling, speed 0 km/h, 40 °C outside: the fan has to cycle on and off.", "Tick Thermostat stuck shut: the radiator gets nothing and the engine overheats."],
		quiz: { q: "Why does the thermostat stay shut when the engine is cold?", a: ["To save the pump", "So the engine warms up quickly", "Because the radiator is frozen"], ok: 1, why: "Keeping coolant out of the radiator lets the engine reach its working temperature fast, where it wears less and uses less fuel." }
	};
},

/* ---------- 6. Lubrication ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, t = 0;
	function pres(s) { var p = H.oilPressure(s.rpm, s.temp, s.wear / 100); if (s.low) p *= (0.5 + 0.5 * Math.sin(t * 7) > 0.6 ? 0.15 : 0.9); return p; }
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		/* engine block outline */
		E("path", { d: "M80 60 H520 V300 H80 Z", "class": "hk-card" }, g);
		E("rect", { x: 100, y: 330, width: 400, height: 90, rx: 10, "class": "hk-card" }, g);
		o.oilLvl = E("rect", { x: 104, y: 370, width: 392, height: 46, rx: 8, "class": "hk-oil", opacity: 0.7 }, g);
		T(300, 440, "Sump (oil pan)", "hk-sm", g, "middle");
		/* pump + pickup */
		E("polyline", { points: "200,400 200,320", "class": "hk-oils" }, g);
		o.pump = K.wheel(200, 310, 18, g, "hk-metal2", 5); T(160, 320, "Pump", "hk-sm", g, "end");
		/* filter */
		E("rect", { x: 230, y: 250, width: 40, height: 50, rx: 8, "class": "hk-acc", opacity: 0.85 }, g); T(250, 240, "Filter", "hk-sm", g, "middle");
		/* gallery */
		E("polyline", { points: "200,292 200,275 230,275", "class": "hk-oils" }, g);
		E("polyline", { points: "270,275 480,275 480,90 120,90", "class": "hk-oils" }, g);
		T(300, 268, "main oil gallery", "hk-sm", g);
		/* crank bearings */
		o.crank = [];
		[150, 300, 450].forEach(function (x) { E("polyline", { points: x + ",275 " + x + ",230", "class": "hk-oils" }, g); o.crank.push(K.wheel(x, 210, 24, g, "hk-metal2", 2)); });
		T(300, 180, "Crankshaft bearings", "hk-sm", g, "middle");
		/* cam */
		[180, 300, 420].forEach(function (x) { E("ellipse", { cx: x, cy: 110, rx: 18, ry: 13, "class": "hk-metal2" }, g); });
		T(300, 140, "Camshaft", "hk-sm", g, "middle");
		/* relief valve */
		E("rect", { x: 470, y: 290, width: 30, height: 20, rx: 3, "class": "hk-card" }, g); T(485, 376, "relief valve", "hk-sm", g, "middle");
		o.relief = E("path", { d: "M485 310 V355", "class": "hk-oils", opacity: 0 }, g);
		o.flow = K.flow([[200, 400], [200, 275], [480, 275], [480, 90], [120, 90]], 22, 4, "hk-oil", g);
		o.drip = K.flow([[150, 235], [150, 370]], 4, 3, "hk-oil", g); o.drip2 = K.flow([[450, 235], [450, 370]], 4, 3, "hk-oil", g);
		/* bearing close-up */
		E("circle", { cx: 660, cy: 150, r: 95, "class": "hk-card" }, g); T(660, 268, "Close-up: shaft floating on oil", "hk-sm", g, "middle");
		E("circle", { cx: 660, cy: 150, r: 80, "class": "hk-metal" }, g);
		o.film = E("circle", { cx: 660, cy: 150, r: 74, "class": "hk-oil" }, g);
		o.shaft = E("circle", { cx: 660, cy: 150, r: 64, "class": "hk-metal2" }, g);
		o.filmT = T(660, 290, "", "hk-sm", g, "middle");
		/* gauge */
		E("rect", { x: 580, y: 330, width: 200, height: 100, rx: 10, "class": "hk-card" }, g);
		T(680, 352, "Oil pressure", "hk-sm", g, "middle");
		E("rect", { x: 600, y: 368, width: 160, height: 18, rx: 9, "class": "hk-grid", fill: "none", stroke: "currentColor", "stroke-opacity": 0.3 }, g);
		o.bar = E("rect", { x: 600, y: 368, height: 18, rx: 9, "class": "hk-oil" }, g);
		o.pT = T(680, 415, "", "hk-big", g, "middle");
	}
	return { id: "oil", title: "Lubrication", tip: "Oil pressure follows engine speed and how thick (cold) the oil is.",
		ctl: [{ k: "rpm", t: "range", label: "Engine speed", min: 600, max: 6500, step: 100, v: 2000, fmt: function (v) { return K.f(v) + " rpm"; } },
			{ k: "temp", t: "range", label: "Oil temperature", min: -10, max: 130, step: 1, v: 95, fmt: function (v) { return v + " °C"; } },
			{ k: "wear", t: "range", label: "Bearing wear", min: 0, max: 100, step: 5, v: 0, fmt: function (v) { return v ? v + "%" : "new"; } },
			{ k: "low", t: "check", label: "Oil level too low", v: false }],
		build: build,
		frame: function (dt, s) {
			t += dt; var p = pres(s);
			o.pump.turn(dt * s.rpm / 10); o.crank.forEach(function (c) { c.turn(dt * s.rpm / 20); });
			o.flow.step(10 + p * 40, dt); o.drip.step(30 + p * 15, dt); o.drip2.step(30 + p * 15, dt);
			K.set(o.relief, { opacity: H.reliefOpen(s.rpm, s.temp, s.wear / 100) ? 1 : 0 });
			K.set(o.oilLvl, { y: s.low ? 400 : 370, height: s.low ? 16 : 46 });
			var gap = Math.max(1, Math.min(10, p * 2.2));
			K.set(o.shaft, { r: 74 - gap, cy: 150 + (10 - gap) * 0.9 });
			K.txt(o.filmT, p < 0.5 ? "Oil film too thin: metal can touch!" : "Oil film keeps the metal apart");
			o.filmT.setAttribute("class", p < 0.5 ? "hk-sm hk-bad" : "hk-sm");
			K.set(o.bar, { width: Math.max(2, p / 5.5 * 160) }); K.txt(o.pT, K.f(p, 1) + " bar");
		},
		read: function (s) { var p = pres(s); return [["Oil pressure", K.f(p, 1) + " bar (" + K.f(p * 14.5) + " psi)", p < 0.5 ? "bad" : "ok"], ["Oil thickness vs hot", K.f(H.viscosity(s.temp), 1) + " x"], ["Relief valve", H.reliefOpen(s.rpm, s.temp, s.wear / 100) ? "open (pressure capped)" : "shut"], ["Warning light", p < 0.5 ? "ON: stop the engine" : "off", p < 0.5 ? "bad" : ""]]; },
		text: "<p>Inside an engine, metal parts slide and spin against each other thousands of times a minute. Without oil they would heat up, weld together and seize within seconds. The trick is that the parts never really touch: the spinning crankshaft pulls a wedge of oil under itself and <b>floats</b> on a film thinner than a hair, as long as fresh oil keeps arriving under pressure.</p><p>A <b>pump</b>, driven by the engine, sucks oil from the <b>sump</b> at the bottom, pushes it through a <b>filter</b> that catches grit, and into the <b>main gallery</b>, a passage drilled along the block. From there it is fed to the crankshaft and camshaft bearings and squirted under the pistons to cool them, then drips back to the sump.</p><p>Pressure rises with engine speed, because the pump spins faster, and with cold oil, which is thick like honey. A <b>relief valve</b> lets extra oil back to the sump so cold starts don&rsquo;t burst the filter. Low pressure is serious: it usually means low oil or worn bearings, and that red oil-can light means &ldquo;stop the engine now&rdquo;, not &ldquo;top up when convenient&rdquo;. Oil also wears out, which is why it is changed every 10,000&ndash;15,000 km or so.</p>",
		tryit: ["Set the oil to −10 °C and 4,000 rpm: the relief valve has to open.", "Turn on Oil level too low: the pump sucks air and the pressure flickers.", "Set full wear and idle at 600 rpm with hot oil: the warning light comes on."],
		quiz: { q: "What really keeps the crankshaft from touching its bearings?", a: ["Ball bearings", "A thin film of oil under pressure", "Magnets"], ok: 1, why: "The shaft floats on a pressurised oil film; lose the pressure and metal touches metal." }
	};
}
);

/* MES How a Car Works, lessons 7-11: starting and charging, manual gearbox, automatic / CVT, differential, brakes. */
(window.HCW_DEFS = window.HCW_DEFS || []).push(

/* ---------- 7. Starting and charging ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, run = false, crankT = -1, soc = 0.8, eng = 0, msg = "";
	var LOADS = [["lights", "Headlights", 12], ["fan", "Heater fan on high", 15], ["wipers", "Wipers", 6], ["seats", "Heated seats", 10], ["rear", "Rear window heater", 14]];
	function loadA(s) { var a = 10; LOADS.forEach(function (l) { if (s[l[0]]) a += l[2]; }); return a; }
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		E("rect", { x: 40, y: 250, width: 130, height: 90, rx: 8, "class": "hk-ink" }, g);
		E("rect", { x: 58, y: 238, width: 20, height: 12, "class": "hk-pos" }, g); E("rect", { x: 132, y: 238, width: 20, height: 12, "class": "hk-metal2" }, g);
		T(105, 302, "12 V", "hk-inv", g, "middle"); o.socBar = E("rect", { x: 52, y: 325, height: 8, rx: 4, "class": "hk-clean" }, g);
		T(105, 360, "Battery", "hk-sm", g, "middle");
		/* engine + flywheel */
		E("rect", { x: 330, y: 150, width: 170, height: 150, rx: 12, "class": "hk-metal" }, g); T(415, 230, "Engine", "hk-txt", g, "middle");
		o.fly = K.wheel(520, 290, 62, g, "hk-metal2", 6); T(572, 378, "Flywheel (teeth round the edge)", "hk-sm", g, "end");
		/* starter */
		E("rect", { x: 580, y: 330, width: 110, height: 44, rx: 10, "class": "hk-elec", opacity: 0.85 }, g); T(635, 392, "Starter motor", "hk-sm", g, "middle");
		o.pin = E("rect", { x: 566, y: 342, width: 22, height: 20, rx: 3, "class": "hk-metal2" }, g);
		/* alternator + belt */
		o.alt = K.wheel(630, 140, 34, g, "hk-metal2", 5); T(630, 92, "Alternator", "hk-sm", g, "middle");
		o.pul = K.wheel(440, 110, 30, g, "hk-metal2", 4); T(440, 66, "Crank pulley", "hk-sm", g, "middle");
		E("polyline", { points: "440,80 630,106", "class": "hk-line", "stroke-width": 4 }, g); E("polyline", { points: "440,140 630,174", "class": "hk-line", "stroke-width": 4 }, g);
		/* wires */
		o.wS = E("polyline", { points: "68,238 68,200 280,200 280,420 635,420 635,374", "class": "hk-elecs", opacity: 0.25 }, g);
		o.wA = E("polyline", { points: "664,140 740,140 740,40 68,40 68,238", "class": "hk-elecs", opacity: 0.25 }, g);
		o.fS = K.flow([[68, 238], [68, 200], [280, 200], [280, 420], [635, 420], [635, 374]], 14, 4, "hk-elec", g);
		o.fA = K.flow([[664, 140], [740, 140], [740, 40], [68, 40], [68, 238]], 14, 4, "hk-elec", g);
		T(190, 32, "charging current", "hk-sm", g); T(290, 412, "starter current (very large!)", "hk-sm", g);
		/* volt meter */
		E("rect", { x: 30, y: 80, width: 150, height: 80, rx: 10, "class": "hk-card" }, g); T(105, 102, "Battery voltage", "hk-sm", g, "middle");
		o.vT = T(105, 140, "", "hk-big", g, "middle");
		o.msgT = T(560, 445, "", "hk-txt", g, "middle");
	}
	function reset(s) { run = false; crankT = -1; soc = s.soc / 100; eng = 0; msg = "Press Turn the key"; K.btnLabel("key", "🔑 Turn the key"); }
	return { id: "electric", title: "Starting and charging", tip: "Turn the key, then add electrical loads and change the engine speed.",
		ctl: [{ k: "key", t: "btn", label: "🔑 Turn the key", act: function (s) { if (run) { reset(s); return; } crankT = 0; soc = s.soc / 100; msg = "Cranking…"; } },
			{ k: "soc", t: "range", label: "Battery charge", min: 0, max: 100, step: 5, v: 80, fmt: function (v) { return v + "%"; } },
			{ k: "temp", t: "range", label: "Temperature", min: -30, max: 35, step: 1, v: 15, fmt: function (v) { return v + " °C"; } },
			{ k: "age", t: "range", label: "Battery age", min: 0, max: 8, step: 1, v: 2, fmt: function (v) { return v + " years"; } },
			{ k: "rpm", t: "range", label: "Engine speed (when running)", min: 700, max: 4000, step: 100, v: 800, fmt: function (v) { return K.f(v) + " rpm"; } }]
			.concat(LOADS.map(function (l) { return { k: l[0], t: "check", label: l[1] + " (" + l[2] + " A)", v: l[0] === "lights" }; })),
		build: function (svg, s) { build(svg, s); reset(s); }, reset: reset,
		change: function (k, s) { if (k === "soc" && !run) soc = s.soc / 100; },
		frame: function (dt, s) {
			var V, A = 0, altA = 0;
			if (crankT >= 0) {
				crankT += dt; var c = H.crank(soc, s.temp, s.age);
				V = c.V; A = c.A; eng = c.rpm; soc = Math.max(0, soc - dt * 0.004);
				o.fly.turn(dt * c.rpm * 0.6); o.fS.step(c.rpm ? 200 : 40, dt);
				K.set(o.pin, { x: 548 }); K.set(o.wS, { opacity: 1 });
				if (!c.ok && crankT > 0.5) msg = c.V < 8.5 ? "Click… click… not enough power to turn the engine" : "Cranking slowly…";
				if (crankT > 2.2) {
					crankT = -1; K.set(o.pin, { x: 566 }); K.set(o.wS, { opacity: 0.25 });
					if (c.ok) { run = true; msg = "Running! The alternator takes over"; K.btnLabel("key", "Switch the engine off"); }
					else { msg = c.V < 8.5 ? "Didn't start. Try a jump-start (see the link below)." : "Too slow to start. Charge or replace the battery."; }
				}
			} else if (run) {
				var ch = H.charging(s.rpm, loadA(s), soc); V = ch.V; altA = ch.avail; A = -ch.batt;
				soc = Math.max(0, Math.min(1, soc + ch.batt * dt / 3600 / 60 * 120)); /* time sped up 120x */
				o.fly.turn(dt * s.rpm * 0.3); o.pul.turn(dt * s.rpm * 0.3); o.alt.turn(dt * s.rpm * 0.75);
				o.fA.step(ch.batt > 0 ? 60 + ch.batt * 6 : -40, dt); K.set(o.wA, { opacity: 1 });
				msg = ch.batt >= 0 ? "Alternator powers the car and charges the battery" : "Alternator can't keep up: the battery is draining!";
			} else { V = H.batteryOCV(soc) - loadA(s) * 0.004 * (s.lights || s.fan ? 1 : 0); K.set(o.wA, { opacity: 0.25 }); }
			o.cur = { V: V, A: A, alt: altA };
			K.txt(o.vT, K.f(V, 1) + " V"); o.vT.setAttribute("class", V < 10 ? "hk-big hk-bad" : "hk-big");
			K.set(o.socBar, { width: Math.max(2, 106 * soc) });
			K.txt(o.msgT, msg); o.msgT.setAttribute("class", /n't|drain|slow|click/i.test(msg) ? "hk-txt hk-bad" : "hk-txt");
		},
		read: function (s) {
			var c = o.cur || { V: 12.6, A: 0, alt: 0 };
			return [["Voltage", K.f(c.V, 2) + " V", c.V < 10 ? "bad" : c.V > 13.5 ? "ok" : ""], ["Battery current", crankT >= 0 ? K.f(c.A) + " A out" : run ? (c.A > 0 ? K.f(c.A) + " A out" : K.f(-c.A, 1) + " A in") : "–"],
				["Alternator can give", K.f(H.altAmps(s.rpm)) + " A"], ["Electrical load", K.f(loadA(s)) + " A"], ["Battery charge", K.f(soc * 100) + "%"], ["Battery strength", K.f(H.batteryR(s.temp, s.age) * 1000, 1) + " mΩ inside"]];
		},
		text: "<p>A car battery stores electricity as chemistry: lead plates in acid, six cells of 2.1 V each, about 12.6 V when full. Its big job lasts only a few seconds: turning the engine over to start it. The <b>starter motor</b> pushes a small gear (the pinion) into the teeth round the <b>flywheel</b> and spins the engine at about 200 rpm, drawing 150&ndash;250 amps. That huge current makes the battery&rsquo;s voltage dip, because of its own internal resistance. Cold makes it worse twice over: the chemistry is slower and the oil is thicker, so the starter needs more current.</p><p>Once the engine runs, a belt from the crankshaft spins the <b>alternator</b>, a small generator. It supplies everything electrical (lights, fans, the engine computer, the fuel pump) and charges the battery back up at about 14.2 V. At idle it turns slowly and gives less current; with many heavy loads on at idle, the battery can still be draining.</p><p>A battery usually lasts 3&ndash;5 years. If it is too weak to crank, a jump from another car or a jump pack gets you going: <a href=\"/jump-start\">see how to jump-start a car safely</a>.</p>",
		tryit: ["Set the battery to 20%, −20 °C and 6 years old, then turn the key.", "Start the engine, switch on every load and leave it at idle: is the battery charging or draining?", "Raise the engine speed to 2,500 rpm and watch the alternator catch up."],
		quiz: { q: "Once the engine is running, what powers the lights and charges the battery?", a: ["The starter motor", "The alternator, turned by a belt from the engine", "The spark plugs"], ok: 1, why: "The alternator is a generator driven by the engine; the battery mainly starts the car." }
	};
},

/* ---------- 8. Clutch and manual gearbox ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, rpm = 800, v = 0, stalled = false, D = H.tyreDiameter(205, 55, 16);
	var Ie = 0.18, M = 1300, rw = D / 2;
	function ratio(s) { return s.gear === "N" ? 0 : s.gear === "R" ? -H.REVERSE : H.GEARS[+s.gear - 1]; }
	function step(s, dt) {
		var r = ratio(s), cap = r ? H.clutchCapacity(s.clutch / 100) : 0;
		var we = rpm, wEq = r ? (v / (Math.PI * D) * 60) * Math.abs(r) * H.FINAL * (r < 0 ? -1 : 1) : 0;
		var tEng = stalled ? 0 : H.engineTorque(rpm) * (s.thr / 100) - (14 + rpm * 0.004);
		if (!stalled && rpm < 820 && s.thr < 10) tEng += (820 - rpm) * 0.9; /* the computer holds idle */
		if (rpm > 6800) tEng = -40; /* rev limiter */
		var tc = r ? Math.max(-cap, Math.min(cap, (we - wEq) * 1.6)) : 0; /* clutch torque */
		rpm += (tEng - tc) / Ie * dt * 60 / (2 * Math.PI);
		if (stalled) rpm = Math.max(0, rpm - 3000 * dt);
		var dir = r < 0 ? -1 : 1;
		var Fw = r ? tc * Math.abs(r) * H.FINAL * 0.92 / rw * dir : 0;
		var drag = (v === 0 ? 0 : Math.sign(v) * (130 + 0.38 * v * v)) + (s.brake ? Math.sign(v) * 9000 : 0);
		var nv = v + (Fw - drag) / M * dt;
		if (v !== 0 && Math.sign(nv) !== Math.sign(v) && Math.abs(Fw) < 200 * 1.1) nv = 0;
		if (v === 0 && Math.abs(Fw) < 140) nv = 0;
		v = nv;
		if (!stalled && rpm < 380 && r && cap > 50) { stalled = true; }
		if (rpm < 0) rpm = 0;
	}
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		T(30, 30, "Engine", "hk-sm", g); T(165, 30, "Clutch", "hk-sm", g); T(255, 30, "Gearbox", "hk-sm", g);
		o.eng = K.wheel(70, 110, 46, g, "hk-metal", 4);
		E("rect", { x: 120, y: 60, width: 14, height: 100, "class": "hk-metal2" }, g);
		o.disc = E("rect", { x: 140, y: 64, width: 10, height: 92, rx: 3, "class": "hk-fuel" }, g);
		o.plate = E("rect", { x: 156, y: 62, width: 12, height: 96, "class": "hk-metal2" }, g);
		o.clT = T(150, 185, "", "hk-sm", g, "middle");
		/* gearbox: input shaft (top), output (bottom), 6 pairs */
		E("rect", { x: 215, y: 50, width: 270, height: 170, rx: 10, "class": "hk-card" }, g);
		E("line", { x1: 168, y1: 110, x2: 480, y2: 110, "class": "hk-line", "stroke-width": 5 }, g);
		E("line", { x1: 225, y1: 175, x2: 540, y2: 175, "class": "hk-line", "stroke-width": 5 }, g);
		o.pairs = [];
		H.GEARS.forEach(function (r, i) {
			var x = 240 + i * 38, ri = 46 / (1 + r) * 1.2, ro = 46 * r / (1 + r) * 1.2, tot = 64;
			ri = tot / (1 + r); ro = tot - ri;
			var a = E("rect", { x: x, y: 110 - ri + 4, width: 22, height: ri * 2 - 8, rx: 3, "class": "hk-metal" }, g);
			var b = E("rect", { x: x, y: 175 - ro + 4, width: 22, height: ro * 2 - 8, rx: 3, "class": "hk-metal" }, g);
			T(x + 11, 238, String(i + 1), "hk-sm", g, "middle");
			o.pairs.push([a, b]);
		});
		T(350, 258, "gear pairs (small top gear = low gear)", "hk-sm", g, "middle");
		o.wheel = K.wheel(590, 175, 44, g, "hk-rub", 5); T(590, 240, "Wheel", "hk-sm", g, "middle");
		o.speedT = T(700, 120, "", "hk-big", g, "middle"); o.rpmT = T(700, 150, "", "hk-txt", g, "middle");
		o.msg = T(700, 190, "", "hk-txt", g, "middle");
		/* rpm vs speed chart */
		o.ch = K.chart(30, 270, 740, 175, { x0: 0, x1: 220, y0: 0, y1: 7000, xt: [0, 50, 100, 150, 200], yt: [0, 2000, 4000, 6000], xl: "speed km/h", yl: "engine rpm" }, g);
		o.ch.draw(H.GEARS.map(function (r, i) { var top = Math.min(220, H.speedKmh(6800, r, H.FINAL, D)); return { pts: [[0, 0], [top, H.rpmAt(top, r, H.FINAL, D)]], cls: "hk-thin", label: String(i + 1) }; }));
		E("line", { x1: o.ch.X(0), y1: o.ch.Y(6800), x2: o.ch.X(220), y2: o.ch.Y(6800), "class": "hk-bads", "stroke-dasharray": "5 5", "stroke-width": 1.5 }, o.ch.top);
		o.dot = E("circle", { r: 7, "class": "hk-bad" }, o.ch.top);
	}
	function reset() { rpm = 800; v = 0; stalled = false; }
	return { id: "manual", title: "Clutch and manual gearbox", tip: "Drive it: clutch down, pick 1st, add some accelerator and let the clutch up slowly.",
		ctl: [{ k: "gear", t: "seg", label: "Gear", v: "N", temp: true, opts: [["R", "R"], ["N", "N"], ["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"]] },
			{ k: "clutch", t: "range", label: "Clutch pedal (100% = pressed)", min: 0, max: 100, step: 1, v: 100, temp: true, fmt: function (v) { return v + "%"; } },
			{ k: "thr", t: "range", label: "Accelerator", min: 0, max: 100, step: 1, v: 0, temp: true, fmt: function (v) { return v + "%"; } },
			{ k: "brake", t: "check", label: "Brake", v: false, temp: true },
			{ k: "restart", t: "btn", label: "Restart the engine", act: function () { reset(); } }],
		build: function (svg, s) { build(svg, s); }, reset: function (s) { reset(); s.gear = "N"; s.clutch = 100; s.thr = 0; s.brake = false; K.syncCtl(); },
		frame: function (dt, s) {
			var n = Math.ceil(dt / 0.001); for (var i = 0; i < n; i++) step(s, dt / n);
			var r = ratio(s), kmh = v * 3.6;
			o.eng.turn(dt * rpm * 0.2); o.wheel.turn(dt * (v / (Math.PI * D) * 60) * 0.2 * 6);
			var gap = 8 * Math.max(0, Math.min(1, (s.clutch / 100 - 0.2) / 0.55));
			K.set(o.disc, { x: 136 + gap * 0.3 }); K.set(o.plate, { x: 152 + gap });
			var slipTxt = !r ? "" : s.clutch > 75 ? "disengaged" : s.clutch > 20 ? "slipping (biting point)" : "fully engaged";
			K.txt(o.clT, slipTxt);
			o.pairs.forEach(function (p, i) { var on = String(i + 1) === s.gear; p[0].setAttribute("class", on ? "hk-acc" : "hk-metal"); p[1].setAttribute("class", on ? "hk-acc" : "hk-metal"); });
			K.txt(o.speedT, K.f(Math.abs(kmh)) + " km/h" + (kmh < -0.5 ? " backwards" : ""));
			K.txt(o.rpmT, K.f(rpm) + " rpm");
			K.txt(o.msg, stalled ? "Stalled! Clutch down, then Restart." : rpm > 6700 ? "Rev limiter: change up!" : r > 0 && rpm < 1100 && s.clutch < 20 ? "Labouring: change down" : "");
			o.msg.setAttribute("class", "hk-txt hk-bad");
			K.set(o.dot, { cx: o.ch.X(Math.min(220, Math.abs(kmh))), cy: o.ch.Y(Math.min(7000, rpm)) });
		},
		read: function (s) {
			var r = ratio(s);
			return [["Gear ratio", r ? K.f(Math.abs(r), 2) + " : 1" : "neutral"], ["Overall (with final drive " + H.FINAL + ")", r ? K.f(Math.abs(r) * H.FINAL, 1) + " : 1" : "–"],
				["Wheel torque", r ? K.f(H.wheelTorque(H.engineTorque(rpm) * s.thr / 100, Math.abs(r), H.FINAL)) + " N·m" : "0"], ["Engine power now", K.f(H.powerKW(Math.max(0, H.engineTorque(rpm) * s.thr / 100), rpm)) + " kW"],
				["Speed at 3,000 rpm", r > 0 ? K.f(H.speedKmh(3000, r, H.FINAL, D)) + " km/h" : "–"], ["Clutch can carry", r ? K.f(H.clutchCapacity(s.clutch / 100)) + " N·m" : "–"]];
		},
		text: "<p>A petrol engine needs to keep turning at least 700 rpm or so to run, and makes its best pull between about 2,000 and 6,000 rpm. The wheels, though, start at zero. The <b>gearbox</b> bridges the gap. In 1st gear a small gear on the engine side drives a big one on the wheel side, so the engine turns 3.6 times for every turn of the gearbox output (and then 4 more times through the final drive): the turning force is multiplied about 14 times, plenty to get moving, but top speed in 1st is low. Higher gears have pairs closer in size, then smaller than one to one, for relaxed cruising.</p><p>Every pair of gears is always meshed. Choosing a gear slides a <b>collar</b> (with a synchroniser that matches speeds first) to lock one pair&rsquo;s gear to its shaft. To do that without grinding, the drive has to be interrupted, which is the <b>clutch</b>&rsquo;s job.</p><p>The clutch is a friction disc squeezed between the engine&rsquo;s flywheel and a spring-loaded <b>pressure plate</b>. Pedal up: clamped, everything turns together. Pedal down: the plate pulls back and the engine spins free. In between is the <b>biting point</b>, where the disc slips and lets you start smoothly from a standstill. Let it up too fast at low engine speed and the car&rsquo;s weight drags the engine below idle: a stall.</p>",
		tryit: ["Pull away: clutch 100%, gear 1, accelerator 25%, then lower the clutch slowly to 0.", "Let the clutch up suddenly in 3rd from a standstill: stall.", "Watch the red dot on the chart climb a gear line, then drop to the next line when you change up."],
		quiz: { q: "Why do you need 1st gear to pull away?", a: ["It makes the engine turn the wheels with much more force", "It saves fuel at high speed", "It stops the engine overheating"], ok: 0, why: "A low gear multiplies the engine's torque many times, which is what's needed to get a heavy car moving." }
	};
},

/* ---------- 9. Automatic and CVT ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, a = { s: 0, r: 0, c: 0 }, cvx = 0.2, cvAng = [0, 0], tcAng = [0, 0];
	var Zs = 30, Zr = 72, CX = 250, CY = 230;
	function plan(s) {
		var inp = s.inrpm / 10, k = {};
		if (s.held === "ring") { k = H.planet(Zs, Zr, { s: inp, r: 0, c: null }); }
		else if (s.held === "sun") { k = H.planet(Zs, Zr, { s: 0, r: null, c: inp }); }
		else if (s.held === "carrier") { k = H.planet(Zs, Zr, { s: inp, r: null, c: 0 }); }
		else k = { s: inp, r: inp, c: inp };
		return k;
	}
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		if (s.mode === "planet") {
			var rs = 42, rp = (Zr - Zs) / Zs * rs / 2, rr = rs * Zr / Zs, rc = rs + rp;
			o.ring = E("g", null, g); E("circle", { cx: CX, cy: CY, r: rr + 18, "class": "hk-metal" }, o.ring); E("circle", { cx: CX, cy: CY, r: rr, "class": "hk-card" }, o.ring);
			for (var i = 0; i < 24; i++) { var aa = i * Math.PI / 12; E("line", { x1: CX + (rr) * Math.cos(aa), y1: CY + rr * Math.sin(aa), x2: CX + (rr + 18) * Math.cos(aa), y2: CY + (rr + 18) * Math.sin(aa), "class": "hk-thin" }, o.ring); }
			E("circle", { cx: CX + rr + 9, cy: CY, r: 5, "class": "hk-bad" }, o.ring);
			o.carrier = E("g", null, g);
			o.planets = [];
			for (var j = 0; j < 3; j++) { var pa = j * 2 * Math.PI / 3; E("line", { x1: CX, y1: CY, x2: CX + rc * Math.cos(pa), y2: CY + rc * Math.sin(pa), "class": "hk-accs", "stroke-width": 10, opacity: 0.6 }, o.carrier); }
			for (j = 0; j < 3; j++) { var pg = E("g", null, g); var w = K.wheel(0, 0, rp - 2, pg, "hk-metal2", 3); o.planets.push({ g: pg, w: w }); }
			o.sun = K.wheel(CX, CY, rs - 2, g, "hk-fuel", 4);
			o.rc = rc; o.rp = rp;
			T(CX, 40, "Planetary gear set seen end-on", "hk-txt", g, "middle");
			T(440, 110, "Sun (orange) = middle gear", "hk-sm", g); T(440, 130, "Planets (grey) on the carrier (blue arms)", "hk-sm", g); T(440, 150, "Ring = outer gear with teeth inside", "hk-sm", g);
			o.res = T(440, 200, "", "hk-big", g); o.res2 = T(440, 228, "", "hk-txt", g); o.res3 = T(440, 254, "", "hk-sm", g);
			T(440, 310, "Automatic gearboxes stack 2 or 3 of these.", "hk-sm", g); T(440, 330, "Clutches inside hold one part still", "hk-sm", g); T(440, 350, "for each gear: no gear lever needed.", "hk-sm", g);
		} else if (s.mode === "tc") {
			E("rect", { x: 140, y: 90, width: 300, height: 260, rx: 120, "class": "hk-card" }, g);
			o.pump = K.wheel(220, 220, 100, g, "hk-metal", 8); o.turb = K.wheel(360, 220, 100, g, "hk-metal2", 8);
			o.turb.g.setAttribute("opacity", "0.85");
			T(220, 75, "Pump (engine)", "hk-sm", g, "middle"); T(360, 75, "Turbine (gearbox)", "hk-sm", g, "middle");
			o.oil = K.flow([[220, 140], [360, 140], [360, 300], [220, 300], [220, 140]], 14, 5, "hk-oil", g);
			o.lock = E("rect", { x: 284, y: 120, width: 12, height: 200, rx: 3, "class": "hk-acc", opacity: 0 }, g);
			o.res = T(520, 160, "", "hk-big", g); o.res2 = T(520, 190, "", "hk-txt", g); o.res3 = T(520, 220, "", "hk-txt", g);
			o.ch = K.chart(500, 250, 280, 180, { x0: 0, x1: 1, y0: 0, y1: 2.4, xt: [0, 0.5, 1], yt: [0, 1, 2], xl: "turbine ÷ pump speed", yl: "torque multiplied" }, g);
			var p = [], q = []; for (var x = 0; x <= 1.0001; x += 0.02) { p.push([x, H.tcTorqueRatio(x)]); q.push([x, H.tcEfficiency(x) * 2]); }
			o.ch.draw([{ pts: p, label: "torque" }, { pts: q, cls: "hk-oks", label: "efficiency" }]);
			o.dot = E("circle", { r: 6, "class": "hk-bad" }, o.ch.top);
		} else {
			o.p1 = { x: 230, y: 220 }; o.p2 = { x: 560, y: 220 };
			o.belt = E("path", { "class": "hk-line", "stroke-width": 9 }, g);
			o.w1 = K.wheel(230, 220, 60, g, "hk-metal", 3); o.w2 = K.wheel(560, 220, 60, g, "hk-metal2", 3);
			o.c1 = E("circle", { cx: 230, cy: 220, "class": "hk-accs", fill: "none" }, g); o.c2 = E("circle", { cx: 560, cy: 220, "class": "hk-accs", fill: "none" }, g);
			T(230, 70, "Drive pulley (engine)", "hk-sm", g, "middle"); T(560, 70, "Driven pulley (wheels)", "hk-sm", g, "middle");
			o.res = T(400, 390, "", "hk-big", g, "middle"); o.res2 = T(400, 420, "", "hk-txt", g, "middle");
		}
	}
	function rebuild(s) { var svg = document.getElementById("hc-svg"); svg.querySelectorAll(":scope > g").forEach(function (n) { n.remove(); }); build(svg, s); }
	return { id: "auto", title: "Automatic and CVT", tip: "Pick a part of an automatic to explore.",
		ctl: [{ k: "mode", t: "seg", label: "Show", v: "planet", opts: [["planet", "Planetary gears"], ["tc", "Torque converter"], ["cvt", "CVT"]] },
			{ k: "held", t: "seg", label: "Hold still", v: "ring", show: function (s) { return s.mode === "planet"; }, opts: [["ring", "Ring"], ["sun", "Sun"], ["carrier", "Carrier"], ["lock", "Lock two together"]] },
			{ k: "inrpm", t: "range", label: "Input speed", min: 200, max: 3000, step: 100, v: 1000, show: function (s) { return s.mode === "planet"; }, fmt: function (v) { return K.f(v) + " rpm"; } },
			{ k: "sr", t: "range", label: "Car speed vs engine (speed ratio)", min: 0, max: 100, step: 1, v: 20, show: function (s) { return s.mode === "tc"; }, fmt: function (v) { return v + "%"; } },
			{ k: "lock", t: "check", label: "Lock-up clutch on", v: false, show: function (s) { return s.mode === "tc"; } },
			{ k: "cvt", t: "range", label: "Ratio (drive pulley size)", min: 0, max: 100, step: 1, v: 20, show: function (s) { return s.mode === "cvt"; }, fmt: function (v) { return K.f(H.cvtRadii(v / 100).ratio, 2) + " : 1"; } },
			{ k: "auto", t: "check", label: "Accelerate (CVT changes ratio by itself)", v: false, show: function (s) { return s.mode === "cvt"; } }],
		build: build, change: function (k, s) { if (k === "mode") rebuild(s); if (k === "cvt") cvx = s.cvt / 100; },
		frame: function (dt, s) {
			if (s.mode === "planet") {
				var k = plan(s);
				a.s += k.s * dt * 6; a.r += k.r * dt * 6; a.c += k.c * dt * 6;
				o.sun.set(a.s); K.rot(o.ring, a.r, CX, CY); K.rot(o.carrier, a.c, CX, CY);
				o.planets.forEach(function (p, j) {
					var pa = (a.c + j * 120) * Math.PI / 180, x = CX + o.rc * Math.cos(pa), y = CY + o.rc * Math.sin(pa);
					p.g.setAttribute("transform", "translate(" + x.toFixed(1) + " " + y.toFixed(1) + ")");
					p.w.set(a.c - (a.s - a.c) * Zs / ((Zr - Zs) / 2)); /* planet spin relative to the carrier */
				});
				var txt = s.held === "ring" ? [K.f(k.s / k.c, 2) + " : 1  low gear", "Sun in, carrier out"] : s.held === "sun" ? [K.f(k.c / k.r, 2) + " : 1  overdrive", "Carrier in, ring out (faster)"] : s.held === "carrier" ? [K.f(Math.abs(k.s / k.r), 2) + " : 1  reverse", "Sun in, ring out backwards"] : ["1 : 1  direct", "Everything turns together"];
				K.txt(o.res, txt[0]); K.txt(o.res2, txt[1]);
				K.txt(o.res3, "Sun " + K.f(k.s * 10) + " rpm · carrier " + K.f(k.c * 10) + " rpm · ring " + K.f(k.r * 10) + " rpm");
			} else if (s.mode === "tc") {
				var sr = s.lock ? 1 : s.sr / 100, eng = 1500;
				tcAng[0] += eng * dt * 0.3; tcAng[1] += eng * sr * dt * 0.3;
				o.pump.set(tcAng[0]); o.turb.set(tcAng[1]);
				o.oil.step(s.lock ? 0 : 40 + (1 - sr) * 200, dt);
				K.set(o.lock, { opacity: s.lock ? 0.9 : 0 });
				var tr = s.lock ? 1 : H.tcTorqueRatio(sr);
				K.txt(o.res, "Torque × " + K.f(tr, 2)); K.txt(o.res2, "Efficiency " + K.f((s.lock ? 0.99 : H.tcEfficiency(sr)) * 100) + "%");
				K.txt(o.res3, s.lock ? "Locked: no slip, best fuel use" : sr < 0.05 ? "Stopped in Drive: oil churns, engine keeps running" : sr < 0.85 ? "Slipping and multiplying torque" : "Coupling: turning almost together");
				K.set(o.dot, { cx: o.ch.X(sr), cy: o.ch.Y(tr) });
			} else {
				if (s.auto) { cvx = Math.min(1, cvx + dt * 0.08); if (cvx >= 1) cvx = 0; s.cvt = Math.round(cvx * 100); var inp = document.getElementById("hc-c-cvt"); if (inp) { inp.value = s.cvt; document.getElementById("hc-c-cvt-o").textContent = K.f(H.cvtRadii(cvx).ratio, 2) + " : 1"; } }
				var R = H.cvtRadii(cvx), sc = 1500, r1 = R.rIn * sc, r2 = R.rOut * sc;
				K.set(o.c1, { r: r1 }); K.set(o.c2, { r: r2 });
				var d = 330, ang = Math.asin((r2 - r1) / d);
				var x1t = 230 - r1 * Math.sin(ang), y1t = 220 - r1 * Math.cos(ang), x2t = 560 - r2 * Math.sin(ang), y2t = 220 - r2 * Math.cos(ang);
				var x1b = 230 - r1 * Math.sin(ang), y1b = 220 + r1 * Math.cos(ang), x2b = 560 - r2 * Math.sin(ang), y2b = 220 + r2 * Math.cos(ang);
				K.set(o.belt, { d: "M" + x1t.toFixed(1) + " " + y1t.toFixed(1) + " L" + x2t.toFixed(1) + " " + y2t.toFixed(1) + " A" + r2.toFixed(1) + " " + r2.toFixed(1) + " 0 1 1 " + x2b.toFixed(1) + " " + y2b.toFixed(1) + " L" + x1b.toFixed(1) + " " + y1b.toFixed(1) + " A" + r1.toFixed(1) + " " + r1.toFixed(1) + " 0 0 1 " + x1t.toFixed(1) + " " + y1t.toFixed(1) });
				var eng = s.auto ? 2800 : 2000; cvAng[0] += eng * dt * 0.25; cvAng[1] += eng / R.ratio * dt * 0.25; o.w1.set(cvAng[0]); o.w2.set(cvAng[1]);
				K.txt(o.res, "Ratio " + K.f(R.ratio, 2) + " : 1"); K.txt(o.res2, s.auto ? "Engine stays at about 2,800 rpm while the car speeds up" : "Any ratio between " + K.f(H.cvtRadii(0).ratio, 2) + " and " + K.f(H.cvtRadii(1).ratio, 2) + ", no steps");
			}
		},
		read: function (s) {
			if (s.mode === "planet") { var k = plan(s); return [["Sun", K.f(k.s * 10) + " rpm"], ["Carrier", K.f(k.c * 10) + " rpm"], ["Ring", K.f(k.r * 10) + " rpm"], ["Teeth", "sun " + Zs + ", ring " + Zr]]; }
			if (s.mode === "tc") return [["Speed ratio", s.lock ? "100%" : s.sr + "%"], ["Torque multiplied", "× " + K.f(s.lock ? 1 : H.tcTorqueRatio(s.sr / 100), 2)]];
			var R = H.cvtRadii(cvx); return [["Drive pulley radius", K.f(R.rIn * 1000) + " mm"], ["Driven pulley radius", K.f(R.rOut * 1000) + " mm"], ["Ratio", K.f(R.ratio, 2) + " : 1"]];
		},
		text: "<p>An automatic does the clutch and the gear changes for you, with three main tricks.</p><h3>Torque converter instead of a clutch</h3><p>Two fans face each other inside an oil-filled case. The <b>pump</b>, turned by the engine, flings oil at the <b>turbine</b>, which drives the gearbox. When the car is stopped in Drive the oil just churns, so the engine keeps running. A third part (the stator) redirects the oil so that, while the turbine is much slower than the pump, it gets up to about twice the engine&rsquo;s torque: extra pull from a standstill. At cruise a <b>lock-up clutch</b> joins the two so no energy is lost to slip.</p><h3>Planetary gears instead of gear pairs</h3><p>A sun gear, planet gears on a carrier and a ring gear all mesh at once. Hold one member still, drive another and take power from the third, and you get a reduction, an overdrive or reverse from the same set. Brakes and clutches inside, worked by oil pressure and controlled by a computer, choose what to hold. Stack two or three sets and you get 6 to 10 gears.</p><h3>CVT: no gears at all</h3><p>A continuously variable transmission uses a steel belt between two pulleys whose sides slide in and out, changing their working diameter. The belt length stays fixed, so as one pulley gets bigger, the other gets smaller. The ratio changes smoothly, so the engine can stay at its most efficient speed while the car speeds up. That&rsquo;s why a CVT sounds like a constant hum.</p>",
		tryit: ["Planetary: hold the ring, then the sun, then the carrier. One gear set, three different jobs.", "Torque converter: start at 0% and slide up to 90%, then tick the lock-up clutch.", "CVT: tick Accelerate and watch the pulleys trade size."],
		quiz: { q: "In a planetary set, what happens if you hold the carrier still and turn the sun?", a: ["The ring turns backwards (reverse)", "Nothing moves", "The ring turns faster the same way"], ok: 0, why: "With the carrier fixed the planets act as idler gears, so the ring turns the opposite way, slower: reverse." }
	};
},

/* ---------- 10. Differential ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, ang = { l: 0, r: 0, ring: 0, sp: 0 }, heading = 0, pos = 0;
	function speeds(s) {
		var R = s.rad >= 200 ? Infinity : s.rad, d = H.diffSpeeds(s.spd, R, 1.55);
		var l = d.inner, r = d.outer;
		if (s.ice) {
			if (s.type === "open") { l = s.spd > 0 ? s.spd * 2 : 0; r = 0; }
			else if (s.type === "lsd") { l = d.inner; r = d.outer; }
		}
		if (s.type === "locked" && !s.ice) { l = r = d.ring; }
		return { l: l, r: r, ring: (l + r) / 2, d: d };
	}
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		/* top view of rear axle */
		E("rect", { x: 40, y: 40, width: 420, height: 380, rx: 14, "class": "hk-card" }, g);
		T(250, 64, "Rear axle seen from above (turning left)", "hk-sm", g, "middle");
		o.wl = E("rect", { x: 70, y: 180, width: 40, height: 100, rx: 8, "class": "hk-rub" }, g);
		o.wr = E("rect", { x: 390, y: 180, width: 40, height: 100, rx: 8, "class": "hk-rub" }, g);
		o.tl = E("g", null, g); o.tr = E("g", null, g);
		for (var i = 0; i < 6; i++) { E("line", { x1: 72, y1: 0, x2: 108, y2: 0, "class": "hk-thin", stroke: "#888", "data-i": i }, o.tl); E("line", { x1: 392, y1: 0, x2: 428, y2: 0, "class": "hk-thin", stroke: "#888", "data-i": i }, o.tr); }
		E("line", { x1: 110, y1: 230, x2: 390, y2: 230, "class": "hk-line", "stroke-width": 8 }, g);
		E("line", { x1: 250, y1: 230, x2: 250, y2: 420, "class": "hk-line", "stroke-width": 8 }, g); T(258, 410, "driveshaft", "hk-sm", g);
		E("circle", { cx: 250, cy: 230, r: 58, "class": "hk-metal" }, g);
		o.ringG = K.wheel(250, 230, 50, g, "hk-metal2", 8);
		o.spider = E("g", null, g);
		E("rect", { x: 238, y: 196, width: 24, height: 68, rx: 4, "class": "hk-fuel" }, o.spider);
		E("line", { x1: 250, y1: 196, x2: 250, y2: 264, "class": "hk-line" }, o.spider);
		o.spMark = E("rect", { x: 240, width: 20, height: 5, "class": "hk-ink" }, o.spider);
		T(250, 312, "orange = spider gears", "hk-sm", g, "middle");
		o.iceR = E("rect", { x: 60, y: 160, width: 60, height: 140, rx: 10, "class": "hk-airbg", opacity: 0 }, g);
		o.lT = T(90, 320, "", "hk-txt", g, "middle"); o.rT = T(410, 320, "", "hk-txt", g, "middle");
		/* map of the corner */
		E("rect", { x: 490, y: 40, width: 290, height: 380, rx: 14, "class": "hk-grass" }, g);
		o.track = E("g", null, g); o.car = E("g", null, g);
		E("rect", { x: -0.9, y: -2.2, width: 1.8, height: 4.4, rx: 0.4, "class": "hk-body" }, o.car); E("rect", { x: -0.75, y: -1.3, width: 1.5, height: 0.9, rx: 0.2, "class": "hk-glass" }, o.car);
		o.msg = T(635, 440, "", "hk-txt", g, "middle");
		drawTrack(s);
	}
	function drawTrack(s) {
		o.track.textContent = "";
		var R = s.rad >= 200 ? Infinity : s.rad, sc = isFinite(R) ? Math.min(9, 150 / R) : 9;
		o.cx = 635 - (isFinite(R) ? R * sc : 0); o.R = R; o.sc = sc;
		if (isFinite(R)) {
			E("circle", { cx: o.cx, cy: 230, r: (R - 0.78) * sc, "class": "hk-bads", "stroke-width": 2, fill: "none", "stroke-dasharray": "6 5" }, o.track);
			E("circle", { cx: o.cx, cy: 230, r: (R + 0.78) * sc, "class": "hk-oks", "stroke-width": 2, fill: "none", "stroke-dasharray": "6 5" }, o.track);
		} else { E("line", { x1: 628, y1: 40, x2: 628, y2: 420, "class": "hk-bads", "stroke-dasharray": "6 5" }, o.track); E("line", { x1: 642, y1: 40, x2: 642, y2: 420, "class": "hk-oks", "stroke-dasharray": "6 5" }, o.track); }
	}
	return { id: "diff", title: "Differential", tip: "Red dashes = inner wheel's path, green = outer wheel's path.",
		ctl: [{ k: "rad", t: "range", label: "Corner radius", min: 4, max: 200, step: 1, v: 12, fmt: function (v) { return v >= 200 ? "straight" : v + " m"; } },
			{ k: "spd", t: "range", label: "Car speed", min: 0, max: 60, step: 1, v: 20, fmt: function (v) { return v + " km/h"; } },
			{ k: "type", t: "seg", label: "Differential", v: "open", opts: [["open", "Open"], ["lsd", "Limited slip"], ["locked", "Locked"]] },
			{ k: "ice", t: "check", label: "Left wheel on ice", v: false }],
		build: build, change: function (k, s) { if (k === "rad") drawTrack(s); },
		frame: function (dt, s) {
			var v = speeds(s), D = 0.63, f = 360 / (Math.PI * D) / 3.6 * dt * 0.25;
			ang.l += v.l * f * 3; ang.r += v.r * f * 3; ang.ring += v.ring * f;
			[[o.tl, ang.l, 180], [o.tr, ang.r, 180]].forEach(function (q) { [].forEach.call(q[0].children, function (ln, i) { var y = q[2] + ((i * 17 + q[1] * 0.5) % 100); K.set(ln, { y1: y, y2: y }); }); });
			o.ringG.set(ang.ring);
			var spin = (v.r - v.l); ang.sp += spin * f * 6;
			K.set(o.spMark, { y: 196 + ((ang.sp % 63) + 63) % 63 });
			K.set(o.iceR, { opacity: s.ice ? 0.75 : 0 });
			K.txt(o.lT, K.f(v.l, 1) + " km/h"); K.txt(o.rT, K.f(v.r, 1) + " km/h");
			/* car on the corner */
			var moving = s.spd > 0 && !(s.ice && s.type === "open");
			if (moving) pos += s.spd / 3.6 * dt;
			if (isFinite(o.R)) { var th = pos / o.R; var x = o.cx + o.R * o.sc * Math.cos(th), y = 230 - o.R * o.sc * Math.sin(th); o.car.setAttribute("transform", "translate(" + x.toFixed(1) + " " + y.toFixed(1) + ") rotate(" + (-th * 180 / Math.PI).toFixed(1) + ") scale(" + o.sc.toFixed(2) + ")"); }
			else { var yy = 400 - (pos * o.sc) % 360; o.car.setAttribute("transform", "translate(635 " + yy.toFixed(1) + ") scale(" + o.sc.toFixed(2) + ")"); }
			var m = "";
			if (s.ice && s.type === "open") m = "Icy wheel spins, the car doesn't move!";
			else if (s.type === "locked" && isFinite(o.R) && o.R < 40 && s.spd > 0) m = "Locked: tyres scrub and fight the corner";
			else if (s.ice && s.type === "lsd") m = "Limited slip sends the drive to the gripping wheel";
			K.txt(o.msg, m); o.msg.setAttribute("class", "hk-txt hk-bad");
		},
		read: function (s) {
			var v = speeds(s), F = s.ice ? (s.type === "open" ? H.openDiffForce(0.08, 0.9, 3500) : s.type === "lsd" ? { total: 0.08 * 3500 + Math.min(0.9 * 3500, 0.08 * 3500 * 4) } : H.lockedDiffForce(0.08, 0.9, 3500)) : { total: 2 * 0.9 * 3500 };
			return [["Inner (left) wheel", K.f(v.l, 1) + " km/h"], ["Outer (right) wheel", K.f(v.r, 1) + " km/h"], ["Ring gear (average)", K.f(v.ring, 1) + " km/h"],
				["Extra distance outside wheel", isFinite(v.d.inner) && s.rad < 200 ? K.f(1.55 / s.rad * 100, 1) + "%" : "0%"], ["Most pushing force", K.f(F.total) + " N", s.ice && s.type === "open" ? "bad" : ""]];
		},
		text: "<p>Round a corner the outside wheel travels a bigger circle than the inside one, so it has to turn faster. Lock the two driven wheels together on one axle and one of them would have to skid. The <b>differential</b> solves it.</p><p>The driveshaft turns a big <b>ring gear</b>. Bolted inside it is a small cage carrying <b>spider gears</b>, which mesh with a gear on each half-shaft. Going straight, the spider gears don&rsquo;t spin on their own pins: the whole cage turns and both wheels go the same speed. In a corner the spider gears start to spin, letting one wheel speed up exactly as much as the other slows down. The ring gear always turns at the <b>average</b> of the two.</p><p>The catch: an ordinary (open) differential always pushes both wheels with the same force. If one wheel is on ice and can only take a tiny push, the other one gets the same tiny push, and the icy wheel just spins. <b>Limited-slip</b> differentials use clutches or special gears to send more drive to the wheel that grips, and off-road vehicles can <b>lock</b> theirs, at the price of tyre scrub on dry corners. Modern cars often mimic a limited-slip diff by gently braking the spinning wheel.</p>",
		tryit: ["Tighten the corner to 4 m: the spider gears spin fast.", "Tick Left wheel on ice with an open differential: the car is stuck.", "Try Locked on a tight dry corner: the wheels are forced to the same speed."],
		quiz: { q: "Driving round a left-hand corner, which driven wheel turns faster?", a: ["The left (inside) wheel", "The right (outside) wheel", "They turn at the same speed"], ok: 1, why: "The outside wheel runs on the bigger circle, so it must cover more ground in the same time." }
	};
},

/* ---------- 11. Brakes and ABS ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, sim = null, wAng = 0, padT = 0;
	var Mq = 350, Iw = 1.2, rw = 0.31;
	function start(s) { var v = s.spd / 3.6; sim = { t: 0, v: v, w: v / rw, x: 0, p: 0, hist: [], absOn: false, done: false }; }
	function step(s, dt) {
		var q = sim; if (q.done) return;
		var mu = H.SURFACES[s.surf], want = H.brakes(s.pedal).torque * 1.0;
		if (s.abs) { var slip = q.v > 0.5 ? (q.v - q.w * rw) / q.v : 0; if (slip > 0.18) q.absOn = true; if (q.absOn) { if (slip > 0.16) q.p = Math.max(0, q.p - dt * 25); else if (slip < 0.08) q.p = Math.min(1, q.p + dt * 12); } else q.p = Math.min(1, q.p + dt * 12); }
		else q.p = Math.min(1, q.p + dt * 12);
		if (q.v < 1) { /* last metre per second: just stop at what brakes and tyres allow */
			var dec = Math.min(H.brakes(s.pedal).decel, mu * H.G);
			q.v -= dec * dt; q.w = Math.max(0, q.v) / rw; q.x += Math.max(0, q.v) * dt; q.t += dt;
			if (q.v <= 0) { q.v = 0; q.w = 0; q.done = true; }
			return;
		}
		var Tb = want * q.p;
		var sl = q.v > 0.3 ? Math.max(0, Math.min(1, (q.v - q.w * rw) / q.v)) : 0;
		var F = H.slipGrip(sl, mu) * Mq * H.G;
		if (q.v <= 0.3) F = Math.min(F, Mq * q.v / dt);
		q.w += (F * rw - Tb) / Iw * dt; if (q.w < 0) q.w = 0;
		q.v -= F / Mq * dt; if (q.v < 0.05) { q.v = 0; q.w = 0; q.done = true; }
		q.x += q.v * dt; q.t += dt;
	}
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		/* pedal + master cylinder + lines */
		E("line", { x1: 40, y1: 60, x2: 60, y2: 200, "class": "hk-line", "stroke-width": 7 }, g);
		o.pedal = E("rect", { x: 28, y: 196, width: 50, height: 16, rx: 4, "class": "hk-ink" }, g);
		T(50, 240, "Pedal", "hk-sm", g, "middle");
		E("circle", { cx: 150, cy: 100, r: 42, "class": "hk-metal" }, g); T(150, 160, "Booster", "hk-sm", g, "middle");
		E("rect", { x: 195, y: 85, width: 90, height: 30, rx: 5, "class": "hk-card" }, g); T(240, 75, "Master cylinder", "hk-sm", g, "middle");
		o.mp = E("rect", { x: 198, y: 88, width: 20, height: 24, "class": "hk-metal2" }, g);
		E("line", { x1: 60, y1: 100, x2: 108, y2: 100, "class": "hk-line", "stroke-width": 4 }, g);
		o.line = E("polyline", { points: "285,100 330,100 330,250 400,250", "class": "hk-fuels", "stroke-width": 6 }, g);
		/* disc + caliper */
		o.disc = K.wheel(500, 250, 85, g, "hk-metal", 10);
		E("circle", { cx: 500, cy: 250, r: 120, "class": "hk-rub", opacity: 0.25 }, g);
		E("rect", { x: 400, y: 200, width: 40, height: 100, rx: 8, "class": "hk-pos", opacity: 0.85 }, g); T(420, 320, "Caliper", "hk-sm", g, "middle");
		o.pad = E("rect", { x: 434, y: 215, width: 10, height: 70, rx: 2, "class": "hk-ink" }, g);
		o.glow = E("circle", { cx: 500, cy: 250, r: 85, "class": "hk-fire2", opacity: 0 }, g);
		T(500, 395, "Disc on the wheel", "hk-sm", g, "middle");
		/* stop chart */
		o.ch = K.chart(610, 40, 180, 200, { x0: 0, x1: 4, y0: 0, y1: 120, xt: [0, 2, 4], yt: [0, 60, 120], xl: "s", yl: "km/h" }, g);
		o.st = T(700, 270, "", "hk-txt", g, "middle"); o.st2 = T(700, 292, "", "hk-sm", g, "middle"); o.st3 = T(700, 312, "", "hk-sm", g, "middle");
		/* road strip */
		E("rect", { x: 30, y: 400, width: 740, height: 40, "class": "hk-road", opacity: 0.5 }, g);
		o.car = E("rect", { y: 404, width: 40, height: 22, rx: 6, "class": "hk-body" }, g);
		o.skid = E("line", { y1: 430, y2: 430, "class": "hk-line", "stroke-width": 4, opacity: 0 }, g);
	}
	return { id: "brakes", title: "Brakes and ABS", tip: "Press Brake! to do an emergency stop with these settings.",
		ctl: [{ k: "go", t: "btn", label: "🛑 Brake!", act: function (s) { start(s); } },
			{ k: "spd", t: "range", label: "Starting speed", min: 20, max: 130, step: 5, v: 80, fmt: function (v) { return v + " km/h"; } },
			{ k: "pedal", t: "range", label: "Foot force on the pedal", min: 20, max: 500, step: 10, v: 300, fmt: function (v) { return v + " N"; } },
			{ k: "surf", t: "seg", label: "Road", v: "dry", opts: [["dry", "Dry"], ["wet", "Wet"], ["snow", "Snow"], ["ice", "Ice"]] },
			{ k: "abs", t: "check", label: "ABS on", v: true }],
		build: build, reset: function (s) { sim = null; },
		frame: function (dt, s) {
			var b = H.brakes(s.pedal), press = sim && !sim.done ? sim.p : sim ? 1 : 0;
			if (sim && !sim.done) { var n = Math.ceil(dt / 0.0005); for (var i = 0; i < n; i++) step(s, dt / n); sim.hist.push([sim.t, sim.v * 3.6, sim.w * rw * 3.6]); }
			var v = sim ? sim.v : s.spd / 3.6, w = sim ? sim.w : v / rw;
			wAng += w * dt * 57.3 * 0.25; o.disc.set(wAng);
			K.set(o.pedal, { y: 196 + 18 * (sim && !sim.done ? 1 : 0) });
			K.set(o.mp, { x: 198 + 40 * press });
			K.set(o.pad, { x: 434 + 6 * press });
			padT = Math.max(0, padT + (sim && !sim.done ? v * 0.02 : -0.4) * dt);
			K.set(o.glow, { opacity: Math.min(0.5, padT) });
			K.set(o.line, { "stroke-width": 4 + 6 * press });
			if (sim) {
				var h = sim.hist, tmax = Math.max(4, sim.t);
				o.ch.axes({ x1: Math.ceil(tmax), xt: [0, Math.round(tmax / 2), Math.ceil(tmax)], y1: Math.max(120, s.spd) });
				o.ch.draw([{ pts: h.map(function (q) { return [q[0], q[1]]; }), cls: "hk-accs", label: "car" }, { pts: h.map(function (q) { return [q[0], q[2]]; }), cls: "hk-bads", label: "wheel" }]);
				var x = 40 + Math.min(700, sim.x * 700 / 160);
				K.set(o.car, { x: x - 20 });
				var locked = sim.v > 1 && sim.w * rw < sim.v * 0.3;
				if (locked) { if (o.skid.getAttribute("opacity") === "0") K.set(o.skid, { x1: x - 20, opacity: 0.9 }); K.set(o.skid, { x2: x - 20 }); }
				K.txt(o.st, sim.done ? "Stopped in " + K.f(sim.x, 1) + " m" : K.f(sim.v * 3.6) + " km/h");
				K.txt(o.st2, sim.done ? "in " + K.f(sim.t, 1) + " s of braking" : locked ? "Wheel locked: skidding, can't steer!" : sim.absOn ? "ABS pulsing" : "");
				K.txt(o.st3, "+ " + K.f(s.spd / 3.6 * 1.5) + " m while you react (1.5 s)");
			} else { K.set(o.car, { x: 20 }); K.set(o.skid, { opacity: 0 }); K.txt(o.st, ""); K.txt(o.st2, ""); K.txt(o.st3, ""); }
		},
		read: function (s) {
			var b = H.brakes(s.pedal), mu = H.SURFACES[s.surf], dec = Math.min(b.decel, mu * H.G * (s.abs ? 0.98 : 1));
			return [["Line pressure", K.f(b.bar) + " bar"], ["Pads squeeze each disc", K.f(b.clampN / 1000, 1) + " kN"], ["Brakes could give", K.f(b.decel / H.G, 2) + " g"],
				["Tyres allow", K.f(mu, 2) + " g", b.decel > mu * H.G ? "wa" : ""], ["Best braking distance", K.f(H.stopDistance(s.spd, dec, 0).brake, 1) + " m"], ["Plus reaction (1.5 s)", K.f(s.spd / 3.6 * 1.5, 1) + " m"]];
		},
		text: "<p>Brakes turn the car&rsquo;s movement into heat. Your foot pushes the pedal, which works as a lever (about 4 times), and a <b>booster</b> that uses engine vacuum multiplies the push again. The force reaches the <b>master cylinder</b>, which pushes brake fluid into thin pipes. Liquid can&rsquo;t be squashed, so the pressure (often 50&ndash;100 bar in a hard stop) arrives at every wheel at once. There, bigger pistons in the <b>caliper</b> squeeze two pads against a spinning steel <b>disc</b>. Bigger pistons mean more force, like a hydraulic jack.</p><p>Here is the surprise: the brakes on most cars are strong enough to stop the wheels completely. The limit is the <b>tyres</b>. A tyre grips best while it still rolls a little slower than the road, about 10&ndash;15% <b>slip</b>. Lock the wheel and it slides, gripping less, and a sliding front wheel can&rsquo;t steer.</p><p><b>ABS</b> (anti-lock braking) has a speed sensor at each wheel. When one wheel slows much faster than the car, the ABS unit lets off that brake for a few hundredths of a second, then squeezes again, up to about 15 times a second. You feel it as a buzzing pedal. Keep pressing hard: it&rsquo;s working. Stopping distance grows with the square of speed, so going from 50 to 100 km/h makes the braking part four times longer.</p>",
		tryit: ["Brake on ice with ABS off, then on: compare the red wheel-speed line.", "Double the starting speed and see the braking distance roughly quadruple.", "Lower the foot force to 100 N: now the brakes, not the tyres, are the limit."],
		quiz: { q: "Why does ABS let off the brake when a wheel starts to lock?", a: ["To save the brake pads", "A rolling tyre grips better than a sliding one, and you can still steer", "To make the pedal quieter"], ok: 1, why: "Peak grip happens at a little slip, not when locked, and only a rolling front wheel can steer the car." }
	};
}
);

/* MES How a Car Works, lessons 12-16: steering, suspension, tyres, electric / hybrid, exhaust. */
(window.HCW_DEFS = window.HCW_DEFS || []).push(

/* ---------- 12. Steering ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, L = 2.6, TR = 1.55, SC = 70;
	function geo(s) {
		var rk = H.rack(s.sw), avg = rk.angle;
		if (Math.abs(avg) < 0.05) return { rk: rk, l: 0, r: 0, R: Infinity };
		var R = L / Math.tan(Math.abs(avg) * Math.PI / 180), ak = H.ackermann(L, TR, R);
		var inner = s.ack ? ak.inner : Math.abs(avg), outer = s.ack ? ak.outer : Math.abs(avg);
		var left = avg > 0; /* positive = turning left */
		return { rk: rk, l: (left ? inner : outer) * Math.sign(avg), r: (left ? outer : inner) * Math.sign(avg), R: R, ak: ak, inner: inner, outer: outer };
	}
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		/* steering wheel (top left) */
		o.sw = E("g", null, g); E("circle", { cx: 80, cy: 85, r: 50, "class": "hk-line", "stroke-width": 11 }, o.sw);
		E("line", { x1: 30, y1: 85, x2: 130, y2: 85, "class": "hk-line", "stroke-width": 7 }, o.sw); E("line", { x1: 80, y1: 85, x2: 80, y2: 135, "class": "hk-line", "stroke-width": 7 }, o.sw);
		E("circle", { cx: 80, cy: 85, r: 12, "class": "hk-ink" }, o.sw); E("rect", { x: 75, y: 31, width: 10, height: 10, "class": "hk-acc" }, o.sw);
		T(80, 160, "Steering wheel", "hk-sm", g, "middle");
		o.rays = E("g", null, g); o.car = E("g", null, g);
		o.msg = T(400, 30, "", "hk-txt", g, "middle"); o.msg2 = T(400, 52, "", "hk-sm", g, "middle");
		o.scale = T(790, 30, "", "hk-sm", g, "end");
		/* rack and pinion close-up (bottom right) */
		E("rect", { x: 520, y: 345, width: 265, height: 95, rx: 10, "class": "hk-card" }, g); T(530, 364, "Close-up: rack and pinion", "hk-sm", g);
		E("rect", { x: 540, y: 395, width: 225, height: 22, rx: 4, "class": "hk-metal" }, g);
		o.rackZ = E("g", null, g);
		E("rect", { x: 520, y: 399, width: 265, height: 14, rx: 3, "class": "hk-metal2" }, o.rackZ);
		for (var i = 0; i < 26; i++) E("rect", { x: 522 + i * 10, y: 395, width: 5, height: 5, "class": "hk-ink" }, o.rackZ);
		o.pinZ = K.wheel(652, 378, 16, g, "hk-fuel", 6);
	}
	function frame(dt, s) {
		var q = geo(s), fy = 140;
		var SC = isFinite(q.R) ? Math.max(12, Math.min(60, 620 / (q.R + TR + 1.2))) : 60, ry = fy + L * SC, hw = TR * SC / 2;
		var cx = isFinite(q.R) ? 400 + (s.sw > 0 ? 1 : -1) * q.R * SC / 2 : 400;
		K.rot(o.sw, -s.sw, 80, 85);
		o.pinZ.set(-s.sw * 1.5);
		K.set(o.rackZ, { transform: "translate(" + (-q.rk.travel * 1000 * 0.9).toFixed(1) + " 0)" });
		var c = o.car; c.textContent = "";
		var ww = Math.max(7, 0.2 * SC), wl = Math.max(16, 0.62 * SC);
		E("rect", { x: cx - hw - 0.35 * SC, y: fy - 0.85 * SC, width: TR * SC + 0.7 * SC, height: L * SC + 1.7 * SC, rx: 0.5 * SC, "class": "hk-card" }, c);
		E("line", { x1: cx - hw, y1: ry, x2: cx + hw, y2: ry, "class": "hk-line", "stroke-width": 3 }, c);
		[[cx - hw, ry, 0], [cx + hw, ry, 0], [cx - hw, fy, q.l], [cx + hw, fy, q.r]].forEach(function (w) {
			E("rect", { x: w[0] - ww / 2, y: w[1] - wl / 2, width: ww, height: wl, rx: 3, "class": "hk-rub", transform: "rotate(" + (-w[2]).toFixed(2) + " " + w[0] + " " + w[1] + ")" }, c);
		});
		var sh = -q.rk.travel * 1000 * SC / 60;
		E("rect", { x: cx - hw * 0.7 + sh, y: fy + 0.25 * SC, width: hw * 1.4, height: 6, rx: 2, "class": "hk-metal2" }, c);
		E("line", { x1: cx - hw * 0.7 + sh, y1: fy + 0.25 * SC + 3, x2: cx - hw + 0.3 * SC * Math.cos(q.l * Math.PI / 180), y2: fy + 0.25 * SC + 3, "class": "hk-line", "stroke-width": 2.5 }, c);
		E("line", { x1: cx + hw * 0.7 + sh, y1: fy + 0.25 * SC + 3, x2: cx + hw - 0.3 * SC * Math.cos(q.r * Math.PI / 180), y2: fy + 0.25 * SC + 3, "class": "hk-line", "stroke-width": 2.5 }, c);
		o.rays.textContent = "";
		if (isFinite(q.R)) {
			var left = s.sw > 0, Rx = left ? cx - q.R * SC : cx + q.R * SC;
			E("line", { x1: 0, y1: ry, x2: 800, y2: ry, "class": "hk-thin", "stroke-dasharray": "2 6" }, o.rays);
			[[cx - hw, q.l], [cx + hw, q.r]].forEach(function (p) {
				var a = Math.abs(p[1]) * Math.PI / 180, len = (ry - fy) / Math.max(Math.sin(a), 1e-3);
				E("line", { x1: p[0], y1: fy, x2: p[0] + (left ? -1 : 1) * Math.cos(a) * len, y2: ry, "class": "hk-accs", "stroke-width": 1.5, "stroke-dasharray": "5 4" }, o.rays);
			});
			E("circle", { cx: Rx, cy: ry, r: q.R * SC, "class": "hk-thin", "stroke-dasharray": "3 7" }, o.rays);
			E("circle", { cx: Rx, cy: ry, r: 6, "class": "hk-bad" }, o.rays);
			T(Rx, ry + 22, "turning centre", "hk-lbl", o.rays, "middle");
		}
		K.txt(o.scale, "drawing: 1 m = " + K.f(SC) + " px");
		K.txt(o.msg, isFinite(q.R) ? "Inner wheel " + K.f(q.inner, 1) + "°, outer " + K.f(q.outer, 1) + "° · turning circle " + K.f(2 * (q.R + TR / 2 + 0.4), 1) + " m" : "Going straight");
		K.txt(o.msg2, !s.ack && isFinite(q.R) ? "Wheels parallel: the two dashed lines miss each other, so one tyre must scrub sideways" : "");
	}
	return { id: "steering", title: "Steering", tip: "Turn the steering wheel. The dashed lines from the front wheels should meet on the rear axle line.",
		ctl: [{ k: "sw", t: "range", label: "Steering wheel angle", min: -540, max: 540, step: 5, v: 180, fmt: function (v) { return (v > 0 ? "left " : v < 0 ? "right " : "") + Math.abs(v) + "°"; } },
			{ k: "ack", t: "check", label: "Ackermann geometry (inner wheel turns more)", v: true }],
		build: build, frame: frame,
		read: function (s) {
			var q = geo(s);
			return [["Rack moves", K.f(Math.abs(q.rk.travel) * 1000, 1) + " mm"], ["Steering ratio", isFinite(q.R) ? K.f(q.rk.ratio, 1) + " : 1" : "–"], ["Inner wheel", isFinite(q.R) ? K.f(q.inner, 1) + "°" : "0°"],
				["Outer wheel", isFinite(q.R) ? K.f(q.outer, 1) + "°" : "0°"], ["Turning radius (rear axle)", isFinite(q.R) ? K.f(q.R, 1) + " m" : "straight"], ["Wheelbase / track", L + " m / " + TR + " m"]];
		},
		text: "<p>Most cars steer with a <b>rack and pinion</b>. The steering column ends in a small gear (the pinion) that meshes with a toothed bar (the rack) running across the car. Turn the wheel and the pinion rolls along the rack, sliding it left or right; <b>tie rods</b> at each end push and pull <b>steering arms</b> on the front wheel hubs. One full turn of a typical steering wheel moves the rack about 5 cm and turns the road wheels about 25&deg;: a steering ratio of around 15 to 1. Power steering (once hydraulic, now usually an electric motor on the column or rack) adds force so you can park with one finger.</p><p>In a turn both front wheels must aim along circles around the same centre point, which lies on the line of the rear axle. The inside wheel runs on a tighter circle, so it must turn <b>more</b> than the outside wheel. The steering arms are angled slightly inward so the rack automatically gives the inside wheel the bigger angle: <b>Ackermann geometry</b>, worked out for horse carriages over 200 years ago. Without it, one tyre would have to scrub sideways in every tight turn.</p>",
		tryit: ["Turn full lock (540°) and read the turning circle.", "Untick Ackermann: the lines from the wheels no longer meet at one point.", "Small steering wheel moves barely turn the road wheels: that's what makes highway driving steady."],
		quiz: { q: "In a left turn, which front wheel turns to the larger angle?", a: ["The left (inside) wheel", "The right (outside) wheel", "Both the same"], ok: 0, why: "The inside wheel follows a smaller circle round the same centre, so it needs a bigger steering angle." }
	};
},

/* ---------- 13. Suspension ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, st = { x: 0, v: 0 }, t = -1, hist = [];
	var LEN = { bump: 0.6, pothole: 0.5, step: 0 };
	function P(s) { return { m: 350, k: s.k * 1000, c: s.c }; }
	function spring(x, y1, y2, w, n) { var p = [[x, y1]], seg = (y2 - y1) / (n * 2); for (var i = 1; i < n * 2; i++) p.push([x + (i % 2 ? w : -w), y1 + seg * i]); p.push([x, y2]); return K.pts(p); }
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		o.road = E("path", { "class": "hk-road" }, g);
		o.body = E("g", null, g);
		E("rect", { x: 120, y: -70, width: 220, height: 70, rx: 12, "class": "hk-body" }, o.body);
		E("circle", { cx: 230, cy: -96, r: 18, "class": "hk-oilbg", stroke: "#a16207" }, o.body); E("rect", { x: 214, y: -80, width: 32, height: 12, rx: 4, "class": "hk-oil" }, o.body);
		T(230, -30, "Car body (sprung mass)", "hk-lbl", o.body, "middle");
		o.spring = E("polyline", { "class": "hk-oils", "stroke-width": 4 }, g);
		o.dampT = E("rect", { x: 260, width: 18, rx: 3, "class": "hk-ink" }, g); o.dampR = E("rect", { x: 264, width: 10, "class": "hk-metal2" }, g);
		o.wheel = K.wheel(230, 0, 42, g, "hk-rub", 5);
		o.ch = K.chart(450, 40, 330, 240, { x0: 0, x1: 3, y0: -8, y1: 12, xt: [0, 1, 2, 3], yt: [-5, 0, 5, 10], xl: "seconds", yl: "height, cm" }, g);
		o.verd = T(615, 310, "", "hk-big", g, "middle"); o.verd2 = T(615, 335, "", "hk-sm", g, "middle");
		T(615, 380, "Yellow coil = spring, rod in a tube = damper", "hk-sm", g, "middle"); T(615, 400, "Wheel follows the road; the body should not", "hk-sm", g, "middle");
		place(0, 0);
	}
	function place(y, x) {
		var gy = 400, roadY = gy - y * 600, wy = roadY - 42, by = 250 - x * 600;
		var bx = 0;
		var d = "M0 450 L0 " + gy, xs = t >= 0 ? t * 0 : 0;
		K.set(o.road, { d: d + " L120 " + gy + " L" + (180) + " " + gy + " L230 " + roadY.toFixed(1) + " L280 " + gy + " L445 " + gy + " L445 450 Z" });
		o.wheel.g.setAttribute("transform", "translate(0 " + (wy).toFixed(1) + ")");
		o.body.setAttribute("transform", "translate(0 " + by.toFixed(1) + ")");
		K.set(o.spring, { points: spring(200, by, wy - 10, 14, 6) });
		var mid = (by + wy) / 2;
		K.set(o.dampT, { y: by, height: Math.max(10, mid - by + 10) }); K.set(o.dampR, { y: mid, height: Math.max(8, wy - 10 - mid) });
	}
	function go(s) { st = { x: 0, v: 0 }; t = 0; hist = []; o.ch.draw([]); }
	function verdict(s) { var z = H.dampingRatio(s.c, s.k * 1000, 350); return z < 0.15 ? ["Bouncy (like a boat)", "worn-out dampers"] : z < 0.25 ? ["Soft and floaty", ""] : z < 0.45 ? ["Comfortable and controlled", "typical road car"] : z < 0.7 ? ["Firm and sporty", ""] : ["Harsh", "every bump comes straight through"]; }
	return { id: "suspension", title: "Suspension", tip: "Press Drive over it, then change the damper and try again.",
		ctl: [{ k: "go", t: "btn", label: "▶ Drive over it", act: function (s) { go(s); } },
			{ k: "kind", t: "seg", label: "Road", v: "bump", opts: [["bump", "Speed bump"], ["pothole", "Pothole"], ["step", "Kerb (step up)"]] },
			{ k: "h", t: "range", label: "Height", min: 2, max: 10, step: 1, v: 6, fmt: function (v) { return v + " cm"; } },
			{ k: "spd", t: "range", label: "Speed", min: 5, max: 60, step: 5, v: 20, fmt: function (v) { return v + " km/h"; } },
			{ k: "k", t: "range", label: "Spring stiffness", min: 10, max: 60, step: 1, v: 25, fmt: function (v) { return v + " kN/m"; } },
			{ k: "c", t: "range", label: "Damper strength", min: 0, max: 6000, step: 100, v: 2000, fmt: function (v) { return v ? K.f(v) + " N·s/m" : "none (broken)"; } }],
		build: function (svg, s) { build(svg, s); go(s); },
		frame: function (dt, s) {
			if (t < 0) return;
			var p = P(s), v = s.spd / 3.6, h = s.h / 100, n = Math.ceil(dt / 0.001), r = { y: 0 };
			var t0 = 0.4; /* drive a bit before the bump */
			for (var i = 0; i < n; i++) { r = H.bump(t - t0, v, h, LEN[s.kind], s.kind); st = H.quarterStep(st, p, r.y, r.yv, dt / n); t += dt / n; }
			if (t < 3) hist.push([t, r.y * 100, st.x * 100]);
			o.ch.draw([{ pts: hist.map(function (q) { return [q[0], q[1]]; }), cls: "hk-thin", label: "road", ldy: 20 }, { pts: hist.map(function (q) { return [q[0], q[2]]; }), cls: "hk-accs", label: "body" }]);
			place(r.y, st.x);
			var vd = verdict(s); K.txt(o.verd, vd[0]); K.txt(o.verd2, vd[1]);
			if (t > 3.5) t = 3.5;
		},
		read: function (s) {
			var p = P(s), resp = H.bumpResponse(p, s.spd / 3.6, s.h / 100, LEN[s.kind], s.kind, 4);
			return [["Bounces per second", K.f(H.naturalHz(p.k, p.m), 2) + " Hz"], ["Damping ratio", K.f(H.dampingRatio(p.c, p.k, p.m), 2), H.dampingRatio(p.c, p.k, p.m) < 0.15 ? "bad" : ""],
				["Body moves at most", K.f(Math.abs(resp.peak) * 100, 1) + " cm"], ["Settles after", K.f(resp.settle, 1) + " s"]];
		},
		text: "<p>The <b>suspension</b> lets each wheel move up and down over bumps while the body stays fairly level. It has two parts that do very different jobs.</p><p>The <b>spring</b> (usually a steel coil) carries the car&rsquo;s weight and soaks up a bump by squashing. But a spring on its own gives the energy straight back: hit a bump and the car would keep bouncing up and down, about once or twice a second, like a boat on a wave. The <b>damper</b> (often called a shock absorber) stops that. It is an oil-filled tube with a piston that forces oil through small holes; it resists movement in proportion to how fast it moves, turning the bounce into a little heat.</p><p>Getting the balance right is the art. Soft springs and gentle damping feel comfy but float and lean in corners; stiff ones feel sporty but pass every crack through to your back. Engineers aim for a ride frequency around 1&ndash;1.5 bounces per second and a <b>damping ratio</b> of about 0.3 for road cars. Most of the remaining job is keeping the tyre pressed on the road, because a tyre in the air can&rsquo;t steer or brake. Worn dampers are dangerous for exactly that reason.</p>",
		tryit: ["Set the damper to none: the car keeps bouncing for seconds.", "Set the damper to 6,000: almost no bounce, but the bump hits hard.", "Hit a pothole at 60 km/h, then at 10 km/h."],
		quiz: { q: "What does the damper (shock absorber) do?", a: ["Holds the car up", "Stops the car bouncing up and down after a bump", "Makes the car lower"], ok: 1, why: "Springs hold the car up; dampers turn the spring's bounce into heat so it dies away quickly." }
	};
},

/* ---------- 14. Tyres and grip ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, carA = 0, slide = 0;
	function q(s) {
		var mu = H.SURFACES[s.surf], R = s.rad, v = s.spd / 3.6, lat = v * v / R / H.G, lon = s.brk;
		var fc = H.frictionCircle(lon, lat, mu);
		return { mu: mu, lat: lat, lon: lon, fc: fc, max: H.cornerSpeed(mu, R), patch: H.contactPatchCm2(3800, s.psi * 6.895) };
	}
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		/* friction circle */
		var cx = 160, cy = 200, R0 = 130; o.cx = cx; o.cy = cy; o.R0 = R0;
		E("circle", { cx: cx, cy: cy, r: R0, "class": "hk-card" }, g);
		o.circ = E("circle", { cx: cx, cy: cy, "class": "hk-oks", "stroke-width": 3, fill: "none" }, g);
		E("line", { x1: cx - R0, y1: cy, x2: cx + R0, y2: cy, "class": "hk-grid" }, g); E("line", { x1: cx, y1: cy - R0, x2: cx, y2: cy + R0, "class": "hk-grid" }, g);
		T(cx, cy - R0 - 12, "accelerate", "hk-sm", g, "middle"); T(cx, cy + R0 + 22, "brake", "hk-sm", g, "middle"); T(cx + R0 - 6, cy - 8, "corner", "hk-sm", g, "end");
		o.dot = E("circle", { r: 9, "class": "hk-bad" }, g);
		T(cx, 392, "Grip circle:", "hk-sm", g, "middle"); T(cx, 410, "the dot must stay inside", "hk-sm", g, "middle");
		/* corner map */
		E("rect", { x: 330, y: 30, width: 260, height: 260, rx: 12, "class": "hk-grass" }, g);
		o.roadArc = E("circle", { cx: 460, cy: 160, r: 90, fill: "none", "class": "hk-line", "stroke-width": 24, opacity: 0.6 }, g);
		o.car = E("rect", { x: -9, y: -15, width: 18, height: 30, rx: 5, "class": "hk-body" }, g);
		o.trail = E("polyline", { "class": "hk-bads", "stroke-width": 2, fill: "none" }, g);
		o.msg = T(460, 315, "", "hk-txt", g, "middle");
		/* slip curve */
		o.ch = K.chart(610, 30, 180, 200, { x0: 0, x1: 100, y0: 0, y1: 1, xt: [0, 50, 100], yt: [0, 0.5, 1], xl: "slip %", yl: "grip (g)" }, g);
		o.pk = E("circle", { r: 5, "class": "hk-ok" }, o.ch.top);
		/* tyre size decode */
		E("rect", { x: 330, y: 340, width: 460, height: 100, rx: 10, "class": "hk-card" }, g);
		o.sz = T(560, 372, "", "hk-big", g, "middle"); o.sz2 = T(560, 398, "", "hk-sm", g, "middle"); o.sz3 = T(560, 420, "", "hk-sm", g, "middle");
		curve(s); tyre(s);
	}
	function curve(s) { var mu = H.SURFACES[s.surf], p = []; for (var x = 0; x <= 100; x += 2) p.push([x, H.slipGrip(x / 100, mu)]); o.ch.draw([{ pts: p }]); }
	function tyre(s) {
		var t = H.parseTyre(s.size || "205/55R16");
		var sz = ["195/65R15", "205/55R16", "225/45R17", "245/40R18"][s.tyre];
		t = H.parseTyre(sz);
		K.txt(o.sz, sz); K.txt(o.sz2, t.w + " mm wide · sidewall " + K.f(t.w * t.ar / 100) + " mm (" + t.ar + "%) · " + t.rim + "-inch wheel");
		K.txt(o.sz3, "Whole tyre about " + K.f(t.d * 1000) + " mm across: " + K.f(1000 / (Math.PI * t.d)) + " turns per km");
	}
	return { id: "tyres", title: "Tyres and grip", tip: "Speed up in the corner until the dot leaves the circle.",
		ctl: [{ k: "surf", t: "seg", label: "Road", v: "dry", opts: [["dry", "Dry"], ["wet", "Wet"], ["gravel", "Gravel"], ["snow", "Snow"], ["ice", "Ice"]] },
			{ k: "spd", t: "range", label: "Speed in the corner", min: 10, max: 140, step: 1, v: 60, fmt: function (v) { return v + " km/h"; } },
			{ k: "rad", t: "range", label: "Corner radius", min: 15, max: 300, step: 5, v: 50, fmt: function (v) { return v + " m"; } },
			{ k: "brk", t: "range", label: "Braking at the same time", min: 0, max: 1, step: 0.05, v: 0, fmt: function (v) { return K.f(v, 2) + " g"; } },
			{ k: "psi", t: "range", label: "Tyre pressure", min: 20, max: 45, step: 1, v: 33, fmt: function (v) { return v + " psi (" + K.f(v * 0.06895, 1) + " bar)"; } },
			{ k: "tyre", t: "seg", label: "Tyre size", v: 1, opts: [[0, "195/65R15"], [1, "205/55R16"], [2, "225/45R17"], [3, "245/40R18"]] }],
		build: build, change: function (k, s) { if (k === "surf") curve(s); if (k === "tyre") { s.tyre = +s.tyre; tyre(s); } slide = 0; },
		frame: function (dt, s) {
			var c = q(s), sc = o.R0;
			K.set(o.circ, { r: sc * c.mu });
			var dx = Math.min(1.6, c.lat) * sc, dy = Math.min(1.6, c.lon) * sc;
			K.set(o.dot, { cx: o.cx + dx, cy: o.cy + dy, "class": c.fc.slide ? "hk-bad" : "hk-ok" });
			carA += s.spd / 3.6 / s.rad * dt;
			if (c.fc.slide) slide = Math.min(60, slide + dt * 40 * (c.fc.use - 1 + 0.3)); else slide = Math.max(0, slide - dt * 30);
			var r = 90 + slide, x = 460 + r * Math.cos(carA), y = 160 + r * Math.sin(carA);
			o.car.setAttribute("transform", "translate(" + x.toFixed(1) + " " + y.toFixed(1) + ") rotate(" + (carA * 57.3 + (c.fc.slide ? 25 : 0)).toFixed(1) + ")");
			if (slide > 50) { slide = 0; }
			K.txt(o.msg, c.fc.slide ? "Too fast: the tyres slide and the car runs wide" : "Grip used: " + K.f(c.fc.use * 100) + "%");
			o.msg.setAttribute("class", c.fc.slide ? "hk-txt hk-bad" : "hk-txt");
			var pk = 0, pv = 0; for (var i = 0; i <= 100; i++) { var gg = H.slipGrip(i / 100, c.mu); if (gg > pv) { pv = gg; pk = i; } }
			K.set(o.pk, { cx: o.ch.X(pk), cy: o.ch.Y(pv) });
		},
		read: function (s) {
			var c = q(s);
			return [["Grip available", K.f(c.mu, 2) + " g"], ["Cornering needs", K.f(c.lat, 2) + " g", c.fc.slide ? "bad" : ""], ["Fastest safe speed here", K.f(c.max) + " km/h"], ["Grip used", K.f(c.fc.use * 100) + "%", c.fc.slide ? "bad" : "ok"],
				["Contact patch per tyre", "about " + K.f(c.patch) + " cm²"]];
		},
		text: "<p>Every force that moves, stops or turns the car goes through four patches of rubber, each about the size of your hand. How much they can grip depends mostly on the road: on dry tarmac a good tyre can push sideways with about 0.9 times the car&rsquo;s weight (0.9 g), on wet roads about 0.6, on snow 0.25 and on ice under 0.1.</p><p>That grip is one budget shared between jobs. Think of a circle: braking or accelerating uses it front-to-back, cornering uses it side-to-side, and the combination can&rsquo;t leave the circle. Brake hard in the middle of a fast corner and you ask for more than the tyres have, so they slide. That&rsquo;s why you brake before a bend, not in it.</p><p>Corners ask for v&sup2; &divide; r: double the speed and you need four times the grip. The <b>tread</b> pattern doesn&rsquo;t add grip on a dry road (racing slicks have none); its grooves pump water out of the way so the rubber can touch the road. Too little tread and the tyre floats on water: aquaplaning. <b>Pressure</b> matters too: the patch size is roughly the load divided by the pressure, so an under-inflated tyre has a bigger, floppier patch that wastes fuel and overheats.</p>",
		tryit: ["Find the fastest speed for a 50 m corner on each surface.", "Corner at 50 km/h, then add 0.5 g of braking: the dot moves out of the circle.", "Lower the pressure to 20 psi and watch the contact patch grow."],
		quiz: { q: "You double your speed in the same corner. How much more grip do you need?", a: ["Twice as much", "Four times as much", "The same"], ok: 1, why: "Cornering force grows with speed squared: v² ÷ r." }
	};
},

/* ---------- 15. Electric and hybrid ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, v = 0, soc = 0.7, used = 0, back = 0, eng = false, cyc = 0;
	function pedal(s) {
		if (!s.cycle) return s.pedal / 100;
		var t = cyc % 40;
		return t < 8 ? 0.6 : t < 20 ? 0.12 : t < 26 ? -0.5 : t < 30 ? 0 : t < 36 ? 0.8 : -0.3;
	}
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		E("rect", { x: 40, y: 260, width: 360, height: 70, rx: 10, "class": "hk-ink" }, g);
		for (var i = 0; i < 9; i++) E("rect", { x: 52 + i * 38, y: 270, width: 32, height: 50, rx: 4, "class": "hk-metal2", opacity: 0.6 }, g);
		o.socBar = E("rect", { x: 52, y: 336, height: 10, rx: 5, "class": "hk-clean" }, g);
		T(220, 370, "Battery pack", "hk-sm", g, "middle"); o.socT = T(220, 395, "", "hk-txt", g, "middle");
		E("rect", { x: 450, y: 270, width: 90, height: 50, rx: 8, "class": "hk-card" }, g); T(495, 300, "Inverter", "hk-sm", g, "middle");
		o.motor = K.wheel(640, 295, 42, g, "hk-elec", 6); T(640, 360, "Motor / generator", "hk-sm", g, "middle");
		o.wheel = K.wheel(640, 150, 60, g, "hk-rub", 6); T(640, 70, "Wheel", "hk-sm", g, "middle");
		E("line", { x1: 640, y1: 253, x2: 640, y2: 210, "class": "hk-line", "stroke-width": 8 }, g);
		o.w1 = E("line", { x1: 400, y1: 295, x2: 450, y2: 295, "class": "hk-elecs" }, g); o.w2 = E("line", { x1: 540, y1: 295, x2: 598, y2: 295, "class": "hk-elecs" }, g);
		o.flow = K.flow([[400, 295], [450, 295]], 4, 5, "hk-elec", g); o.flow2 = K.flow([[540, 295], [598, 295]], 4, 5, "hk-elec", g);
		/* hybrid engine */
		o.engG = E("g", null, g);
		E("rect", { x: 450, y: 100, width: 110, height: 80, rx: 10, "class": "hk-metal" }, o.engG); T(505, 145, "Petrol engine", "hk-sm", o.engG, "middle");
		o.engOn = E("circle", { cx: 545, cy: 112, r: 7, "class": "hk-ink" }, o.engG);
		E("line", { x1: 560, y1: 140, x2: 580, y2: 140, "class": "hk-line", "stroke-width": 6 }, o.engG);
		o.engFlow = K.flow([[560, 140], [580, 140]], 2, 4, "hk-fuel", o.engG);
		o.big = T(220, 120, "", "hk-big", g, "middle"); o.big2 = T(220, 150, "", "hk-txt", g, "middle"); o.big3 = T(220, 176, "", "hk-sm", g, "middle");
		o.spd = T(220, 220, "", "hk-big", g, "middle");
		E("rect", { x: 40, y: 410, width: 740, height: 22, "class": "hk-road", opacity: 0.45 }, g);
		o.dash = E("line", { x1: 40, y1: 421, x2: 780, y2: 421, "class": "hk-line", "stroke-dasharray": "26 26", "stroke-width": 3 }, g); o.doff = 0;
	}
	function reset(s) { v = 0; soc = 0.7; used = 0; back = 0; cyc = 0; }
	return { id: "ev", title: "Electric and hybrid", tip: "Use the pedal (right = go, left = brake) or tick the automatic drive cycle.",
		ctl: [{ k: "mode", t: "seg", label: "Car", v: "ev", opts: [["ev", "Electric"], ["hyb", "Hybrid"]] },
			{ k: "pedal", t: "range", label: "Pedal: ← brake · accelerate →", min: -100, max: 100, step: 5, v: 30, temp: true, fmt: function (v) { return v < 0 ? "brake " + (-v) + "%" : v > 0 ? "go " + v + "%" : "coast"; } },
			{ k: "cycle", t: "check", label: "Drive the test loop by itself", v: true, temp: true },
			{ k: "grade", t: "range", label: "Hill", min: -8, max: 8, step: 1, v: 0, fmt: function (v) { return (v > 0 ? "up " : v < 0 ? "down " : "flat ") + Math.abs(v) + "%"; } },
			{ k: "zero", t: "btn", label: "Reset the energy counters", act: function (s) { reset(s); } }],
		build: function (svg, s) { build(svg, s); }, reset: reset,
		frame: function (dt, s) {
			cyc += dt;
			var p = pedal(s), Ev = H.EV, maxKW = 150;
			var wantKW = p > 0 ? p * maxKW : 0, brakeG = p < 0 ? -p * 0.6 : 0;
			var load = H.roadPowerKW(v * 3.6, 0, s.grade) * 1000 / Math.max(v, 1); /* N of resistance */
			var drive = v < 0.5 && wantKW > 0 ? p * 6000 : wantKW * 1000 / Math.max(v, 1.5);
			drive = Math.min(drive, 6500 * Math.max(p, 0));
			var a = (drive - load - brakeG * Ev.mass * H.G) / Ev.mass;
			if (v <= 0 && a < 0) a = 0;
			v = Math.max(0, Math.min(45, v + a * dt));
			var wheelKW = p > 0 ? drive * v / 1000 : -(brakeG * Ev.mass * H.G) * v / 1000 + (s.grade < 0 ? H.roadPowerKW(v * 3.6, 0, s.grade) * 0 : 0);
			if (p <= 0 && s.grade < 0) wheelKW += H.roadPowerKW(v * 3.6, 0, s.grade);
			var batt = H.batteryKW(wheelKW), share = H.regenShare(wheelKW);
			eng = false;
			if (s.mode === "hyb") { var hybCap = 30; if (batt > hybCap || soc < 0.35) { eng = true; } }
			var fromBatt = eng ? Math.min(batt, 0) - (soc < 0.35 ? 15 : 0) : batt;
			var cap = s.mode === "hyb" ? 1.5 : Ev.batKWh;
			soc = Math.max(0, Math.min(1, soc - fromBatt * dt / 3600 / cap * (s.mode === "hyb" ? 20 : 40)));
			if (fromBatt > 0) used += fromBatt * dt / 3.6; else back -= fromBatt * dt / 3.6;
			o.motor.turn(v * dt * 120); o.wheel.turn(v * dt * 30);
			o.doff = (o.doff + v * dt * 12) % 52; o.dash.setAttribute("stroke-dashoffset", o.doff.toFixed(1));
			var dir = fromBatt >= 0 ? 1 : -1, sp = Math.min(400, Math.abs(fromBatt) * 6);
			o.flow.step(dir * sp, dt); o.flow2.step((wheelKW >= 0 ? 1 : -1) * Math.min(400, Math.abs(wheelKW) * 6), dt);
			o.flow.show(Math.abs(fromBatt) > 0.3); o.flow2.show(Math.abs(wheelKW) > 0.3);
			o.engG.style.display = s.mode === "hyb" ? "" : "none"; K.set(o.engOn, { "class": eng ? "hk-ok" : "hk-ink" }); o.engFlow.show(eng); o.engFlow.step(80, dt);
			K.set(o.socBar, { width: Math.max(2, 336 * soc) }); K.txt(o.socT, K.f(soc * 100) + "% charged");
			K.txt(o.spd, K.f(v * 3.6) + " km/h");
			K.txt(o.big, wheelKW >= 0.3 ? "Driving: " + K.f(wheelKW) + " kW to the wheels" : wheelKW <= -0.3 ? "Regenerating: " + K.f(-batt) + " kW into the battery" : "Coasting");
			K.txt(o.big2, wheelKW < -0.3 ? K.f(share * 100) + "% of the braking by the motor" + (share < 1 ? ", the rest by friction brakes" : "") : eng ? "Engine running: helping / charging" : "");
			K.txt(o.big3, "Used " + K.f(used, 1) + " Wh · got back " + K.f(back, 1) + " Wh" + (used > 0 ? " (" + K.f(back / used * 100) + "%)" : ""));
			o.cur = { wheelKW: wheelKW, batt: batt };
		},
		read: function (s) {
			var c = o.cur || { wheelKW: 0, batt: 0 };
			return [["Wheel power", K.f(c.wheelKW, 1) + " kW"], ["Battery power", K.f(c.batt, 1) + " kW" + (c.batt < 0 ? " (charging)" : ""), c.batt < 0 ? "ok" : ""], ["Power to hold 100 km/h", K.f(H.roadPowerKW(100, 0, 0), 1) + " kW"],
				["Power to hold 130 km/h", K.f(H.roadPowerKW(130, 0, 0), 1) + " kW"], ["Range at 100 km/h (60 kWh)", "about " + K.f(H.rangeKm(100)) + " km"], ["Range at 130 km/h", "about " + K.f(H.rangeKm(130)) + " km"]];
		},
		text: "<p>An electric car is mechanically simple. A big <b>battery</b> of lithium-ion cells (often 400 V and 50&ndash;100 kWh) sits flat under the floor. An <b>inverter</b> turns its direct current into the alternating current the <b>motor</b> needs, and controls the motor&rsquo;s speed and pull by changing the frequency. The motor gives full pulling force from standstill and spins to 15,000 rpm or more, so one fixed gear is enough: no clutch, no gearbox, no oil changes.</p><p>Electric motors are about 90% efficient, against roughly 30% for a petrol engine, and they can run backwards as <b>generators</b>. Lift off the pedal or brake gently and the motor slows the car while feeding energy back into the battery: <b>regenerative braking</b>. Hard stops still need the normal brakes, because the battery can only take so much power at once.</p><p>Air drag grows with the square of speed (and its power with the cube), which is why an electric car&rsquo;s range drops a lot on the motorway. A <b>hybrid</b> pairs a petrol engine with a small battery and motor: the motor moves the car at low speed and recovers braking energy, and the engine joins in for hard acceleration or to recharge. A plug-in hybrid has a bigger battery for 50 km or so of electric driving.</p>",
		tryit: ["Watch the test loop: braking turns the arrows round and fills the battery a little.", "Tick off the loop, then hold the pedal at full brake from speed: part of the braking goes to friction brakes.", "Compare the range at 100 and 130 km/h."],
		quiz: { q: "What happens when an electric car brakes gently?", a: ["The motor works as a generator and charges the battery", "The battery is used to stop the wheels", "Nothing, only the brake pads work"], ok: 0, why: "Regenerative braking turns the motor into a generator, slowing the car while recharging the battery." }
	};
},

/* ---------- 16. Exhaust and catalytic converter ---------- */
function (K) {
	var E = K.E, T = K.T, H = K.H;
	var o = {}, temp = 20, gas = [];
	var GASES = [["co", "Carbon monoxide (CO)", "CO₂"], ["hc", "Unburnt fuel (HC)", "CO₂ + H₂O"], ["nox", "Nitrogen oxides (NOx)", "N₂"]];
	function build(svg, s) {
		o = {}; var g = E("g", null, svg);
		E("rect", { x: 20, y: 90, width: 100, height: 100, rx: 10, "class": "hk-metal" }, g); T(70, 210, "Engine", "hk-sm", g, "middle");
		E("polyline", { points: "120,140 230,140", "class": "hk-line", "stroke-width": 26 }, g);
		E("rect", { x: 230, y: 100, width: 150, height: 80, rx: 18, "class": "hk-metal2" }, g);
		for (var i = 0; i < 10; i++) E("line", { x1: 245 + i * 13, y1: 108, x2: 245 + i * 13, y2: 172, "class": "hk-thin" }, g);
		o.catGlow = E("rect", { x: 230, y: 100, width: 150, height: 80, rx: 18, "class": "hk-fire2", opacity: 0 }, g);
		T(305, 92, "Catalytic converter", "hk-txt", g, "middle");
		E("polyline", { points: "380,140 480,140", "class": "hk-line", "stroke-width": 22 }, g);
		E("rect", { x: 480, y: 108, width: 150, height: 64, rx: 30, "class": "hk-metal" }, g); T(555, 145, "Silencer", "hk-sm hk-on", g, "middle");
		E("polyline", { points: "630,140 770,140", "class": "hk-line", "stroke-width": 18 }, g); T(760, 120, "Tailpipe", "hk-sm", g, "end");
		E("rect", { x: 176, y: 106, width: 14, height: 22, rx: 3, "class": "hk-ink" }, g); E("rect", { x: 426, y: 108, width: 14, height: 22, rx: 3, "class": "hk-ink" }, g);
		T(183, 236, "O₂ sensor", "hk-sm", g, "middle"); T(433, 236, "O₂ sensor", "hk-sm", g, "middle");
		o.parts = E("g", null, g);
		gas = []; for (var j = 0; j < 36; j++) gas.push({ x: Math.random() * 650 + 120, y: 128 + Math.random() * 24, k: j % 4, el: E("circle", { r: 4.5 }, o.parts) });
		/* bars */
		o.bars = [];
		GASES.forEach(function (gs, i) {
			var y = 280 + i * 50;
			T(30, y + 14, gs[1], "hk-sm", g);
			E("rect", { x: 210, y: y, width: 220, height: 18, rx: 4, "class": "hk-grid", fill: "none", stroke: "currentColor", "stroke-opacity": 0.25 }, g);
			var a = E("rect", { x: 210, y: y, height: 18, rx: 4, "class": "hk-gas" }, g);
			var b = E("rect", { x: 210, y: y + 22, height: 10, rx: 3, "class": "hk-bad" }, g);
			o.bars.push([a, b, T(440, y + 14, "", "hk-sm", g)]);
		});
		T(210, 270, "grey = engine out, red = tailpipe out", "hk-sm", g);
		o.ch = K.chart(585, 250, 205, 190, { x0: 0, x1: 600, y0: 0, y1: 100, xt: [0, 300, 600], yt: [0, 50, 100], xl: "cat °C", yl: "% cleaned" }, g);
		o.dot = E("circle", { r: 6, "class": "hk-bad" }, o.ch.top);
		var p = []; for (var t = 0; t <= 600; t += 10) p.push([t, H.catEff(t, 1, "co") * 100]); o.ch.draw([{ pts: p }]);
	}
	return { id: "exhaust", title: "Exhaust and catalytic converter", tip: "Start from cold and watch the converter 'light off'.",
		ctl: [{ k: "warm", t: "check", label: "Engine running (warms the converter)", v: true, temp: true },
			{ k: "lam", t: "range", label: "Mixture (lambda)", min: 0.9, max: 1.1, step: 0.005, v: 1, fmt: function (v) { return K.f(v, 3) + (v < 0.995 ? " rich" : v > 1.005 ? " lean" : " ideal"); } },
			{ k: "cold", t: "btn", label: "Cold start", act: function () { temp = 20; } }],
		build: build, reset: function () { temp = 20; },
		frame: function (dt, s) {
			var target = s.warm ? 520 : 20; temp += (target - temp) * dt * (s.warm ? 0.06 : 0.04);
			K.set(o.catGlow, { opacity: Math.max(0, Math.min(0.45, (temp - 200) / 700)) });
			gas.forEach(function (q) {
				q.x += dt * (s.warm ? 140 : 0); if (q.x > 770) { q.x = 120; q.clean = false; }
				var gid = ["co", "hc", "nox"][q.k] || null;
				if (q.x > 300 && q.x < 310 && gid && Math.random() < H.catEff(temp, s.lam, gid)) q.clean = true;
				q.el.setAttribute("cx", q.x.toFixed(1)); q.el.setAttribute("cy", q.y.toFixed(1));
				q.el.setAttribute("class", q.k === 3 ? "hk-air" : q.clean ? "hk-clean" : q.x < 230 || !q.clean ? (q.k === 2 ? "hk-fuel" : q.k === 1 ? "hk-ink" : "hk-bad") : "hk-clean");
			});
			o.bars.forEach(function (b, i) {
				var id = GASES[i][0], raw = H.rawGas(s.lam, id), out = H.tailpipe(temp, s.lam, id), max = 140;
				K.set(b[0], { width: Math.min(220, raw / max * 220) }); K.set(b[1], { width: Math.max(1, Math.min(220, out / max * 220)) });
				K.txt(b[2], K.f(H.catEff(temp, s.lam, id) * 100) + "% → " + GASES[i][2]);
			});
			K.set(o.dot, { cx: o.ch.X(Math.min(600, temp)), cy: o.ch.Y(H.catEff(temp, 1, "co") * 100) });
		},
		read: function (s) {
			var e = ["co", "hc", "nox"].map(function (g) { return H.catEff(temp, s.lam, g); }), worst = Math.min.apply(null, e);
			return [["Converter temperature", K.f(temp) + " °C", temp < 250 ? "wa" : "ok"], ["CO cleaned", K.f(e[0] * 100) + "%"], ["Unburnt fuel cleaned", K.f(e[1] * 100) + "%"], ["NOx cleaned", K.f(e[2] * 100) + "%"],
				["All three at once", worst > 0.9 ? "yes" : "no", worst > 0.9 ? "ok" : "bad"]];
		},
		text: "<p>Burning petrol makes mostly carbon dioxide and water, but also small amounts of three harmful gases: poisonous <b>carbon monoxide</b> (CO), <b>unburnt fuel</b> (hydrocarbons, HC) and <b>nitrogen oxides</b> (NOx, a cause of smog). The <b>catalytic converter</b> cleans them up. Inside is a ceramic honeycomb with thousands of tiny channels, coated with a thin layer of platinum, palladium and rhodium. These metals help the gases react as they brush past, without being used up.</p><p>Two jobs go on at once. CO and HC need <b>oxygen</b> to turn into CO&#8322; and water. NOx needs to <b>lose</b> its oxygen to become plain nitrogen. Both only happen together if there is just the right amount of oxygen, which is why the engine computer holds the mixture at lambda 1 and uses an <b>oxygen sensor</b> before the converter to steer it (and one after to check the converter works). A three-way catalyst then removes over 95% of all three.</p><p>The catch: it does almost nothing until it is hot, around 250&ndash;300&nbsp;&deg;C (&ldquo;light-off&rdquo;). Most of a modern car&rsquo;s pollution comes out in the first minute after a cold start, so engines start with tricks to heat the converter fast. After it, the <b>silencer</b> (muffler) uses chambers and perforated tubes to cancel and absorb the loud pressure pulses from each exhaust stroke.</p>",
		tryit: ["Press Cold start and watch the cleaning climb as the converter heats past 260 °C.", "Move the mixture to 1.05 (lean): the NOx row stops being cleaned.", "Move it to 0.95 (rich): now CO and unburnt fuel get through."],
		quiz: { q: "Why must the mixture stay very close to lambda 1 for the catalytic converter?", a: ["To keep the exhaust quiet", "CO needs spare oxygen but NOx needs none: only at lambda 1 can both be cleaned", "So the converter doesn't get hot"], ok: 1, why: "A three-way catalyst only cleans CO, HC and NOx together in a narrow window around the chemically correct mixture." }
	};
}
);

/* MES How a Car Works: page core. Lessons are defined in lessons1/2/3.js (window.HCW_DEFS = [function (K) { return lesson }]);
   this file gives them the helpers K, runs one at a time and keeps progress.
   Lesson = {id, title, ctl: [{k, t: range|seg|check|btn, ...}], build(svg, s), frame(dt, s), read(s) -> [[label, value, cls]],
             change(k, s), reset(s), tip, text (html), tryit: [..], quiz: {q, a: [..], ok, why}}.
   Saved: localStorage "mes-how-a-car-works:v1" = {cur, done: {id: time}, v: {id: {k: value}}}. Link: ?l=<lesson id>. */
(function () {
	"use strict";
	var H = window.MESHow, root = document.getElementById("hc");
	if (!H || !root) return;
	var KEY = "mes-how-a-car-works:v1", NS = "http://www.w3.org/2000/svg";
	var $ = function (id) { return document.getElementById(id); };
	var store = {}; try { store = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
	var prog = H.cleanProgress(store); prog.v = (store.v && typeof store.v === "object") ? store.v : {};
	function save() { try { localStorage.setItem(KEY, JSON.stringify(prog)); } catch (e) {} }

	/* ---------- helpers for lessons ---------- */
	var K = { H: H, NS: NS };
	K.E = function (tag, a, parent) {
		var el = document.createElementNS(NS, tag);
		if (a) for (var k in a) if (a[k] != null) { if (k === "stroke-width") el.style.strokeWidth = a[k]; else el.setAttribute(k, a[k]); } /* inline: the .hk-* classes set a default width that would beat the attribute */
		if (parent) parent.appendChild(el);
		return el;
	};
	K.set = function (el, a) { for (var k in a) { if (k === "stroke-width") el.style.strokeWidth = a[k]; else el.setAttribute(k, a[k]); } return el; };
	K.T = function (x, y, txt, cls, parent, anchor) {
		var t = K.E("text", { x: x, y: y, "class": cls || "hk-txt", "text-anchor": anchor || "start" }, parent);
		t.textContent = txt; return t;
	};
	K.txt = function (el, s) { if (el.textContent !== s) el.textContent = s; };
	K.f = function (n, d) { return (n == null || !isFinite(n)) ? "–" : Number(n).toLocaleString("en-US", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); };
	K.rot = function (el, deg, cx, cy) { el.setAttribute("transform", "rotate(" + deg.toFixed(2) + " " + cx + " " + cy + ")"); };
	K.pts = function (arr) { return arr.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" "); };
	K.arrowHead = function (x1, y1, x2, y2, size, cls, parent) {
		var a = Math.atan2(y2 - y1, x2 - x1), s = size || 9;
		return K.E("polygon", { points: K.pts([[x2, y2], [x2 - s * Math.cos(a - 0.45), y2 - s * Math.sin(a - 0.45)], [x2 - s * Math.cos(a + 0.45), y2 - s * Math.sin(a + 0.45)]]), "class": cls }, parent);
	};
	K.arrow = function (x1, y1, x2, y2, cls, fillCls, parent, size) {
		var g = K.E("g", null, parent);
		K.E("line", { x1: x1, y1: y1, x2: x2, y2: y2, "class": cls }, g);
		K.arrowHead(x1, y1, x2, y2, size, fillCls, g);
		return g;
	};
	/* A wheel / pulley seen end-on with spokes; .set(deg) turns it. */
	K.wheel = function (cx, cy, r, parent, cls, spokes) {
		var g = K.E("g", null, parent);
		K.E("circle", { cx: cx, cy: cy, r: r, "class": cls || "hk-metal" }, g);
		var sp = K.E("g", null, g), n = spokes || 3;
		for (var i = 0; i < n; i++) { var a = i * 2 * Math.PI / n; K.E("line", { x1: cx, y1: cy, x2: cx + r * 0.85 * Math.cos(a), y2: cy + r * 0.85 * Math.sin(a), "class": "hk-line" }, sp); }
		K.E("circle", { cx: cx, cy: cy, r: Math.max(3, r * 0.15), "class": "hk-ink" }, g);
		var ang = 0;
		return { g: g, set: function (d) { ang = d; K.rot(sp, d, cx, cy); }, turn: function (dd) { ang = (ang + dd) % 360; K.rot(sp, ang, cx, cy); return ang; } };
	};
	/* Dots that flow along a polyline; .step(speed px/s, dt) moves them. */
	K.flow = function (points, n, r, cls, parent) {
		var g = K.E("g", null, parent), segs = [], total = 0;
		for (var i = 1; i < points.length; i++) { var L = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); segs.push(L); total += L; }
		var dots = [], off = 0;
		for (var j = 0; j < n; j++) dots.push(K.E("circle", { r: r || 4, "class": cls }, g));
		function at(d) {
			d = ((d % total) + total) % total;
			for (var i = 0; i < segs.length; i++) { if (d <= segs[i]) { var t = d / segs[i]; return [points[i][0] + (points[i + 1][0] - points[i][0]) * t, points[i][1] + (points[i + 1][1] - points[i][1]) * t]; } d -= segs[i]; }
			return points[points.length - 1];
		}
		function place() { for (var j = 0; j < n; j++) { var p = at(off + j * total / n); dots[j].setAttribute("cx", p[0].toFixed(1)); dots[j].setAttribute("cy", p[1].toFixed(1)); } }
		place();
		return { g: g, total: total, step: function (speed, dt) { off += speed * dt; place(); }, show: function (on) { g.style.display = on ? "" : "none"; } };
	};
	/* Simple line chart inside a box. .draw(series [{pts: [[x,y]..], cls}], marks) with data ranges. */
	K.chart = function (x, y, w, h, o, parent) {
		var g = K.E("g", null, parent);
		K.E("rect", { x: x, y: y, width: w, height: h, "class": "hk-card", rx: 6 }, g);
		var grid = K.E("g", null, g), lines = K.E("g", null, g), top = K.E("g", null, g);
		var C = { g: g, o: o, X: function (v) { return x + 36 + (v - o.x0) / (o.x1 - o.x0) * (w - 46); }, Y: function (v) { return y + h - 22 - (v - o.y0) / (o.y1 - o.y0) * (h - 34); } };
		function axes() {
			grid.textContent = "";
			(o.xt || []).forEach(function (v) { var X = C.X(v); K.E("line", { x1: X, y1: y + 10, x2: X, y2: y + h - 22, "class": "hk-grid" }, grid); K.T(X, y + h - 7, String(v), "hk-sm", grid, "middle"); });
			(o.yt || []).forEach(function (v) { var Y = C.Y(v); K.E("line", { x1: x + 36, y1: Y, x2: x + w - 10, y2: Y, "class": "hk-grid" }, grid); K.T(x + 32, Y + 4, String(v), "hk-sm", grid, "end"); });
			if (o.xl) K.T(x + w - 12, y + h - 26, o.xl, "hk-sm", grid, "end");
			if (o.yl) K.T(x + 40, y + 22, o.yl, "hk-sm", grid);
		}
		axes();
		C.axes = function (no) { for (var k in no) o[k] = no[k]; axes(); };
		C.draw = function (series) {
			lines.textContent = "";
			series.forEach(function (s) {
				var p = s.pts.map(function (q) { return [C.X(q[0]), C.Y(q[1])]; });
				var el = K.E("polyline", { points: K.pts(p), "class": s.cls || "hk-accs" }, lines);
				if (s.dash) el.setAttribute("stroke-dasharray", s.dash);
				if (s.label && p.length) K.T(p[p.length - 1][0] - 4, p[p.length - 1][1] - 6 + (s.ldy || 0), s.label, "hk-sm", lines, "end");
			});
		};
		C.top = top;
		C.clip = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
		return C;
	};
	K.goLesson = function (id) { show(H.lessonIndex(id)); scrollCard(); };

	var LESSONS = (window.HCW_DEFS || []).map(function (f) { return f(K); });
	var order = H.LESSONS.map(function (l) { return l[0]; });
	LESSONS.sort(function (a, b) { return order.indexOf(a.id) - order.indexOf(b.id); });

	/* ---------- page ---------- */
	var svg = $("hc-svg"), ctlBox = $("hc-ctl"), readBox = $("hc-read"), textBox = $("hc-text"), quizBox = $("hc-quiz");
	var cur = -1, L = null, S = null, playing = true, readT = 0, onScreen = true;

	function tiles() {
		var ol = $("hc-tiles"); ol.textContent = "";
		LESSONS.forEach(function (l, i) {
			var li = document.createElement("li"), b = document.createElement("button");
			b.type = "button"; b.className = prog.done[l.id] ? "is-done" : "";
			if (i === cur) b.setAttribute("aria-current", "true");
			b.innerHTML = '<span class="hc-tn">' + (prog.done[l.id] ? "✓" : (i + 1)) + "</span><span>" + l.title + "</span>";
			b.addEventListener("click", function () { show(i); scrollCard(); });
			li.appendChild(b); ol.appendChild(li);
		});
		var n = H.progressCount(prog);
		$("hc-progfill").style.width = (n / LESSONS.length * 100).toFixed(1) + "%";
		$("hc-progtxt").textContent = n + " of " + LESSONS.length + " done";
		var pk = $("hc-pick"); if (pk) { pk.innerHTML = LESSONS.map(function (l, j) { return '<option value="' + j + '">' + (j + 1) + ". " + l.title + (prog.done[l.id] ? " ✓" : "") + "</option>"; }).join(""); pk.value = String(cur); }
	}
	function scrollCard() {
		var c = $("hc-card"); if (c.classList.contains("mes-pfill")) return;
		var r = c.getBoundingClientRect();
		if (r.top < 0 || r.top > innerHeight * 0.5) window.scrollTo({ top: scrollY + r.top - 70, behavior: "smooth" });
	}

	function ctlRow(c) {
		var d = document.createElement("div"); d.className = "hc-c";
		if (c.t === "range") {
			var id = "hc-c-" + c.k;
			d.innerHTML = '<label for="' + id + '"><span>' + c.label + '</span><output id="' + id + '-o"></output></label><input type="range" id="' + id + '" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '">';
			var inp = d.querySelector("input"), out = d.querySelector("output");
			inp.value = S[c.k];
			var put = function () { out.textContent = c.fmt ? c.fmt(+inp.value, S) : inp.value; };
			put();
			inp.addEventListener("input", function () { S[c.k] = +inp.value; put(); keep(); if (L.change) L.change(c.k, S); });
			c._sync = function () { inp.value = S[c.k]; put(); };
		} else if (c.t === "seg") {
			d.innerHTML = '<span class="hc-cl">' + c.label + '</span><div class="hc-seg" role="group" aria-label="' + c.label + '"></div>';
			var box = d.querySelector(".hc-seg");
			c.opts.forEach(function (o) {
				var b = document.createElement("button"); b.type = "button"; b.textContent = o[1]; b.dataset.v = o[0];
				b.addEventListener("click", function () { S[c.k] = o[0]; sync(); keep(); if (L.change) L.change(c.k, S); });
				box.appendChild(b);
			});
			var sync = function () { [].forEach.call(box.children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.v === String(S[c.k]))); }); };
			sync(); c._sync = sync;
		} else if (c.t === "check") {
			d.innerHTML = '<label class="hc-chk"><input type="checkbox"> <span>' + c.label + "</span></label>";
			var cb = d.querySelector("input"); cb.checked = !!S[c.k];
			cb.addEventListener("change", function () { S[c.k] = cb.checked; keep(); if (L.change) L.change(c.k, S); });
			c._sync = function () { cb.checked = !!S[c.k]; };
		} else if (c.t === "btn") {
			d.innerHTML = '<button type="button" class="hc-act"></button>';
			var bt = d.querySelector("button"); bt.textContent = c.label;
			bt.addEventListener("click", function () { c.act(S); });
			c._btn = bt;
		}
		if (c.show) c._row = d;
		return d;
	}
	K.syncCtl = function () { (L.ctl || []).forEach(function (c) { if (c._sync) c._sync(); if (c._row) c._row.hidden = !c.show(S); }); };
	K.btnLabel = function (k, txt) { (L.ctl || []).forEach(function (c) { if (c.k === k && c._btn) c._btn.textContent = txt; }); };
	function keep() {
		var o = {}; (L.ctl || []).forEach(function (c) { if (c.k && c.t !== "btn" && !c.temp) o[c.k] = S[c.k]; });
		prog.v[L.id] = o; save();
		(L.ctl || []).forEach(function (c) { if (c._row) c._row.hidden = !c.show(S); });
	}

	function quiz() {
		var q = L.quiz; quizBox.textContent = ""; if (!q) return;
		var done = !!prog.done[L.id];
		quizBox.innerHTML = '<h3>Check yourself</h3><p class="q"></p><div class="hc-qa"></div><p class="hc-why" aria-live="polite"></p>';
		quizBox.querySelector(".q").textContent = q.q;
		var box = quizBox.querySelector(".hc-qa"), why = quizBox.querySelector(".hc-why");
		q.a.forEach(function (a, i) {
			var b = document.createElement("button"); b.type = "button"; b.textContent = a;
			if (done && i === q.ok) b.className = "right";
			b.addEventListener("click", function () {
				if (i === q.ok) {
					[].forEach.call(box.children, function (x) { x.className = ""; });
					b.className = "right"; why.className = "hc-why ok"; why.textContent = "Right! " + q.why;
					if (!prog.done[L.id]) { prog.done[L.id] = Date.now(); save(); tiles(); badge(); }
				} else { b.className = "wrong"; why.className = "hc-why bad"; why.textContent = "Not quite. " + (q.hint || "Look at the drawing again and try another answer."); }
			});
			box.appendChild(b);
		});
		if (done) { why.className = "hc-why ok"; why.textContent = q.why; }
	}
	function badge() { $("hc-donebadge").hidden = !prog.done[L.id]; }

	function show(i) {
		if (i < 0 || i >= LESSONS.length) i = 0;
		if (L && L.leave) L.leave(S);
		cur = i; L = LESSONS[i];
		S = {}; (L.ctl || []).forEach(function (c) { if (c.k) S[c.k] = c.v; });
		var sv = prog.v[L.id]; if (sv) (L.ctl || []).forEach(function (c) { if (c.k && sv[c.k] != null && !c.temp && c.t !== "btn") S[c.k] = sv[c.k]; });
		prog.cur = L.id; save();
		$("hc-title").textContent = L.title;
		$("hc-num").textContent = (i + 1) + " / " + LESSONS.length;
		$("hc-svgdesc").textContent = L.desc || ("Moving drawing: " + L.title);
		$("hc-tip").textContent = L.tip || "";
		$("hc-prev").disabled = $("hc-prev2").disabled = i === 0;
		$("hc-next").disabled = $("hc-next2").disabled = i === LESSONS.length - 1;
		$("hc-next2").textContent = i === LESSONS.length - 1 ? "Last lesson" : "Next: " + LESSONS[i + 1].title + " ›";
		badge();
		svg.querySelectorAll(":scope > :not(desc)").forEach(function (n) { n.remove(); });
		ctlBox.textContent = ""; (L.ctl || []).forEach(function (c) { ctlBox.appendChild(ctlRow(c)); });
		K.syncCtl();
		L.build(svg, S);
		var tx = L.text || "";
		if (L.tryit && L.tryit.length) tx += '<div class="hc-try"><b>Try this</b><ul><li>' + L.tryit.join("</li><li>") + "</li></ul></div>";
		textBox.innerHTML = tx;
		quiz(); tiles(); readT = 0; frame(0); updRead();
		try { var u = new URL(location.href); u.searchParams.set("l", L.id); history.replaceState(null, "", u.pathname + u.search + u.hash); } catch (e) {}
	}
	function updRead() {
		var rows = L.read ? L.read(S) : [];
		var html = rows.map(function (r) { return "<dt>" + r[0] + '</dt><dd class="' + (r[2] || "") + '">' + r[1] + "</dd>"; }).join("");
		if (readBox._h !== html) { readBox.innerHTML = html; readBox._h = html; }
	}
	function frame(dt) { if (L && L.frame) L.frame(dt, S); }

	var last = 0;
	function loop(t) {
		var dt = last ? Math.min(0.05, (t - last) / 1000) : 0; last = t;
		if (playing && onScreen && !document.hidden) frame(dt);
		readT += dt; if (readT > 0.12) { readT = 0; updRead(); }
		requestAnimationFrame(loop);
	}

	$("hc-pick").addEventListener("change", function () { show(+this.value); });
	$("hc-play").addEventListener("click", function () { playing = !playing; this.textContent = playing ? "⏸ Pause" : "▶ Play"; this.setAttribute("aria-label", playing ? "Pause" : "Play"); });
	$("hc-restart").addEventListener("click", function () { if (L.reset) L.reset(S); else show(cur); frame(0); updRead(); });
	["hc-prev", "hc-prev2"].forEach(function (id) { $(id).addEventListener("click", function () { show(cur - 1); if (id === "hc-prev2") scrollCard(); }); });
	["hc-next", "hc-next2"].forEach(function (id) { $(id).addEventListener("click", function () { show(cur + 1); if (id === "hc-next2") scrollCard(); }); });
	$("hc-reset").addEventListener("click", function () {
		if (!confirm("Clear your ticks and slider settings for all lessons?")) return;
		prog = { cur: "overview", done: {}, v: {} }; save(); show(0);
	});
	document.addEventListener("keydown", function (e) {
		var tg = e.target, tag = tg && tg.tagName;
		if (e.altKey || e.ctrlKey || e.metaKey || /INPUT|SELECT|TEXTAREA|BUTTON/.test(tag) || (tg && tg.isContentEditable)) return;
		var card = $("hc-card"), r = card.getBoundingClientRect();
		if (r.bottom < 0 || r.top > innerHeight) return;
		if (e.key === "ArrowRight") { show(cur + 1); e.preventDefault(); }
		else if (e.key === "ArrowLeft") { show(cur - 1); e.preventDefault(); }
		else if (e.key === "p" || e.key === "P") $("hc-play").click();
	});
	/* small drawing = bigger letters (see .hc-smallsvg in app.css); not on phones, where the media rule already does it */
	function sizeCls() { var w = svg.getBoundingClientRect().width; if (w) root.classList.toggle("hc-smallsvg", w < 700 && innerWidth > 640); }
	if ("ResizeObserver" in window) new ResizeObserver(sizeCls).observe(svg); else window.addEventListener("resize", sizeCls);
	sizeCls();
	if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { onScreen = es[es.length - 1].isIntersecting; }).observe($("hc-stage"));
	function panel() {
		if (window.MESPanel) window.MESPanel.add($("hc-card"), { bar: $("hc-head"), stage: $("hc-stage"), title: "How a Car Works" });
		else setTimeout(panel, 80);
	}
	panel();

	if (H.progressCount(prog) || prog.cur !== "overview") $("hc-map").open = false; /* returning visitors: lessons list folded */
	var start = 0;
	try { var q = new URLSearchParams(location.search).get("l"); if (q && H.lessonIndex(q) >= 0) start = H.lessonIndex(q); else start = Math.max(0, H.lessonIndex(prog.cur)); } catch (e) {}
	show(start);
	requestAnimationFrame(loop);

	/* testing in a hidden pane (no animation frames there): MESHowDebug.step(seconds) */
	window.MESHowDebug = { show: show, step: function (s) { for (var t = 0; t < s; t += 1 / 60) frame(1 / 60); updRead(); }, state: function () { return S; }, lesson: function () { return L; }, count: LESSONS.length };
})();
