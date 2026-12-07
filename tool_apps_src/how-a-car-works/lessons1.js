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
