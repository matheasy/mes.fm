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
