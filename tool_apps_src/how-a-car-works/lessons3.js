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
