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
		o.fly = K.wheel(520, 290, 62, g, "hk-metal2", 6); T(520, 380, "Flywheel (teeth round the edge)", "hk-sm", g, "middle");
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
			T(440, 310, "An automatic gearbox stacks two or three of these.", "hk-sm", g); T(440, 330, "Clutches and brakes inside choose which member is", "hk-sm", g); T(440, 350, "held still for each gear: no gear lever needed.", "hk-sm", g);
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
