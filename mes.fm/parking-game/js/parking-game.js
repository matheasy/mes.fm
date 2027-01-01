/* MESPark: the rules of mes.fm/parking-game. Pure: no page, no clock, no Math.random. Also part of mes.fm/avatar (the game "Park and pick up").
   400 levels from rules: odd = park, even = pick people up and drop them off. P.level(n, vehicle, how hard) -> L, P.start(L) -> G, P.step(G, inp) 60 times a second.
   inp = {s: steering -1..1, g: gas, b: brake, and reverse once the vehicle stands}. P.plan(G) finds a way into the parking place, P.Driver(G) drives any level by
   pressing the same buttons as a person: the tests prove with it that every level can be finished, the page shows it as "Show me".
   Metres; x = right, z = ahead, h = direction (0 = ahead, + = clockwise seen from above). A vehicle turns round its back axle: (x, z) is the middle of that axle. */
(function (root) {
	"use strict";
	var P = {}, TAU = Math.PI * 2, LEVELS = P.LEVELS = 400, DT = P.DT = 1 / 60, LOCK = P.LOCK = .62;
	function cl(v, a, b) { return v < a ? a : v > b ? b : v; } function mixn(a, b, t) { return a + (b - a) * t; }
	function ang(a) { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; }
	P.cl = cl; P.ang = ang;
	P.rng = function (seed) { var a = seed >>> 0; return function () { a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

	/* ---------- vehicles. len, wid, wb = between the axles, back = behind the back axle, seats, top = m/s on the road, price in coins. ids are saved: never rename ---------- */
	P.CARS = [
		{ id: "bus", name: "Sunny bus", len: 7.2, wid: 2.3, wb: 3.9, back: 1.9, seats: 20, top: 12, acc: 3.4, price: 0, col: "#ffc21a", say: "Everybody's first bus" },
		{ id: "bean", name: "Little bean", len: 3.3, wid: 1.65, wb: 2.1, back: .6, seats: 3, top: 14, acc: 4.6, price: 0, col: "#e5484d", say: "Tiny, turns on a coin" },
		{ id: "taxi", name: "City taxi", len: 4.6, wid: 1.85, wb: 2.75, back: .95, seats: 4, top: 15, acc: 4.8, price: 250, col: "#f2b705", say: "Quick and handy" },
		{ id: "van", name: "Family van", len: 5.1, wid: 2, wb: 3, back: 1.05, seats: 7, top: 14, acc: 4.2, price: 500, col: "#2f9e8f", say: "Room for seven" },
		{ id: "pickup", name: "Farm pickup", len: 5.4, wid: 2, wb: 3.25, back: 1.15, seats: 5, top: 15, acc: 5, price: 800, col: "#3b7dd8", say: "Strong and sturdy" },
		{ id: "ice", name: "Ice cream van", len: 5.6, wid: 2.1, wb: 3.1, back: 1.2, seats: 6, top: 12, acc: 3.6, price: 1200, col: "#ff9fc6", say: "Everyone is happy to see it" },
		{ id: "monster", name: "Mud monster", len: 5, wid: 2.5, wb: 3, back: 1, seats: 4, top: 15, acc: 5.6, price: 1800, col: "#7c4dea", say: "Wheels as tall as you" },
		{ id: "city", name: "City bus", len: 10.8, wid: 2.5, wb: 5.6, back: 2.9, seats: 36, top: 12, acc: 3, price: 2500, col: "#1f8ad1", say: "Long: take the bends wide" },
		{ id: "fire", name: "Fire engine", len: 8.2, wid: 2.5, wb: 4.5, back: 2.2, seats: 8, top: 15, acc: 4.4, price: 3200, col: "#d7263d", say: "With a ladder on top" },
		{ id: "limo", name: "Star limousine", len: 8.4, wid: 1.95, wb: 5.6, back: 1.3, seats: 10, top: 15, acc: 4.2, price: 4000, col: "#23252e", say: "Passengers pay double" },
		{ id: "double", name: "Double-decker", len: 10.2, wid: 2.5, wb: 5.2, back: 2.7, seats: 50, top: 12, acc: 2.9, price: 5500, col: "#c8102e", say: "Two floors, fifty seats" },
		{ id: "rocket", name: "Space bus", len: 7.6, wid: 2.4, wb: 4, back: 2, seats: 24, top: 17, acc: 6, price: 8000, col: "#dfe6f2", say: "The fastest bus in town" }
	];
	P.car = function (id) { return P.CARS.filter(function (c) { return c.id === id; })[0] || P.CARS[0]; };
	P.HARD = ["Easy", "Normal", "Hard"];

	/* ---------- shapes ---------- */
	/* a box on the ground: middle x, z, direction h, half length a, half width b */
	function box(x, z, h, len, wid, t, o) { return Object.assign({ x: x, z: z, h: h, a: len / 2, b: wid / 2, sn: Math.sin(h), cs: Math.cos(h), t: t }, o || {}); }
	P.box = box;
	function over(p, q, m) {      // do two boxes touch? m = extra room round them
		var dx = q.x - p.x, dz = q.z - p.z, r = p.a + p.b + q.a + q.b + m; if (dx * dx + dz * dz > r * r) return false;
		var c = Math.abs(p.sn * q.sn + p.cs * q.cs), s = Math.abs(p.sn * q.cs - p.cs * q.sn);
		return Math.abs(dx * p.sn + dz * p.cs) < p.a + m + q.a * c + q.b * s && Math.abs(dx * p.cs - dz * p.sn) < p.b + m + q.a * s + q.b * c && Math.abs(dx * q.sn + dz * q.cs) < q.a + m + p.a * c + p.b * s && Math.abs(dx * q.cs - dz * q.sn) < q.b + m + p.a * s + p.b * c;
	}
	P.over = over;
	/* the body of a vehicle whose back axle is at x, z */
	function body(V, x, z, h) { var o = V.len / 2 - V.back, s = Math.sin(h), c = Math.cos(h); return { x: x + s * o, z: z + c * o, a: V.len / 2, b: V.wid / 2, sn: s, cs: c, h: h }; }
	P.body = body;
	function corners(b) { return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(function (k) { return [b.x + b.sn * b.a * k[0] + b.cs * b.b * k[1], b.z + b.cs * b.a * k[0] - b.sn * b.b * k[1]]; }); }
	P.corners = corners;
	/* where the vehicle stands in a bay: along, across (+ = right) and the turn, seen from the bay */
	function inBay(b, y) { var dx = b.x - y.x, dz = b.z - y.z, h = ang(b.h - y.h); if (y.any && Math.abs(h) > Math.PI / 2) h = ang(h + Math.PI); return { u: dx * y.sn + dz * y.cs, w: dx * y.cs - dz * y.sn, h: h }; }
	function parked(b, y) { var k = inBay(b, y), s = Math.abs(Math.sin(k.h)), c = Math.cos(k.h); return Math.abs(k.h) < y.turn && Math.abs(k.u) + b.a * c + b.b * s < y.a + y.more && Math.abs(k.w) + b.b * c + b.a * s < y.b + y.more; }
	P.inBay = inBay; P.parked = parked;

	/* ---------- levels ---------- */
	P.kind = function (n) { return n % 2 ? "park" : "ride"; };
	P.CHAPTERS = ["Sunny town", "Market street", "Green hills", "Harbour", "Old town", "Snow valley", "Desert road", "Night city"];
	P.chapter = function (n) { return Math.floor((n - 1) / 50) % 8; };
	var PARK = { par: "Parallel parking", fwd: "Between two cars", ang: "Slanted bay", garage: "Into the garage", rev: "Backwards into the bay", dock: "Back to the gate", slalom: "Round the cones", corner: "Round the corner" };
	var ORDER = ["par", "fwd", "ang", "garage", "par", "rev", "slalom", "corner", "dock", "par"];      // one new thing at a time, parallel parking comes back most often
	P.PARK = PARK;
	/* 0 at the first level, 1 at the last: quick at first, slow at the end */
	P.rise = function (n) { var t = (n - 1) / (LEVELS - 1); return 1 - Math.pow(1 - t, 1.5); };

	P.level = function (n, car, hard) {
		n = cl(Math.round(n) || 1, 1, LEVELS); hard = hard == null ? 1 : hard; var V = typeof car === "string" || !car ? P.car(car) : car, r = P.rng(n * 7919 + 13), q = P.rise(n);
		var L = { n: n, kind: P.kind(n), V: V, hard: hard, q: q, ch: P.chapter(n), hearts: [5, 3, 2][hard], boxes: [], deco: [], seed: n * 31 + 7 };
		L.dark = L.ch === 7 || n > 20 && n % 11 === 0; L.wet = n > 50 && n % 17 === 0;
		return L.kind === "park" ? park(L, r) : ride(L, r);
	};

	/* ---- parking: the bay is at 0, 0 or near it, everything is built round it and then turned over (left / right) ---- */
	function park(L, r) {
		var V = L.V, n = L.n, j = (n - 1) / 2, k = j < ORDER.length ? ORDER[j] : ORDER[Math.floor(r() * ORDER.length)], e = cl(1.25 * (1 - L.q) + [.45, .1, 0][L.hard], 0, 1.4), R = V.wb / Math.tan(LOCK), W = V.wid, N = V.len, B = L.boxes, out = R + W / 2, flip = j > 4 && r() < .5 ? -1 : 1, y, st, x0, x1, z0, z1, i, a, g;
		if (!j) e = 1.5;
		function car(x, z, h, o) { o = o || {}; B.push(box(x, z, h, o.len || 4.4, o.wid || 1.85, "car", { look: Math.floor(r() * 6), col: Math.floor(r() * 9) })); }
		function wall(xa, za, xb, zb, t, o) { B.push(box((xa + xb) / 2, (za + zb) / 2, 0, Math.abs(zb - za) || .4, Math.abs(xb - xa) || .4, t || "wall", o)); }
		function bay(x, z, h, len, wid) { return box(x, z, h, len, wid, "bay", { more: .12, turn: .17, any: false }); }
		if (k === "par") {
			g = N + 1.9 + 2.6 * e + N * .1; y = bay(0, 0, 0, g - .5, W + .55 + .35 * e); x1 = y.b + .25; var sw = Math.max(W + 2.2, out * .62 + 1.1) + 1.9 * e; x0 = -y.b - sw;
			car(x1 - 1.25, g / 2 + 2.25, 0); car(x1 - 1.25, -g / 2 - 2.25, 0); if (e < 1.1) { car(x1 - 1.25, g / 2 + 7.2, 0); car(x1 - 1.25, -g / 2 - 7.2, 0); }
			z0 = -g / 2 - N * 1.15 - 10; z1 = g / 2 + N + 7; st = [-y.b - W / 2 - .55 - .3 * e, z0 + 1.5 + V.back, 0]; if (e < .75) for (i = 0; i < 3; i++) if (r() < .7) car(x0 - 1.1, -10 + i * 9 + r() * 2, Math.PI); L.street = 1;
		} else if (k === "fwd" || k === "rev" || k === "ang") {
			a = k === "ang" ? .95 : Math.PI / 2; var bw = W + .95 + 1.15 * e, deep = N + .7, s = Math.sin(a), c = Math.cos(a), step = bw / s, aisle = (k === "ang" ? out * .72 + W * .5 + 1.2 : out + W * .55 + .7) + 2.2 * e;
			y = bay(0, 0, k === "rev" ? a - Math.PI : a, deep, bw); var front = deep / 2 * s + bw / 2 * c;      // how far the bay reaches into the aisle
			for (i = -3; i <= 3; i++) if (i && (Math.abs(i) < 2 || r() < .8 - e * .2)) { var cl0 = Math.min(4.6, deep - .4), push = (deep - cl0) / 2 - .2; car(s * push, i * step + c * push, r() < .5 ? a : a - Math.PI, { len: cl0, wid: Math.min(1.9, bw - .7) }); }
			if (bw - 1.85 > 1.9) [-1, 1].forEach(function (q) { var o = bw / 2 + .22; B.push(box(q * o * c * -1 + 0, q * o * s, a, deep * .8, .25, "curb", { soft: 1 })); });
			x1 = deep / 2 * s + bw / 2 * c + .5; x0 = -front - aisle; z0 = -4 * step - N - 3; z1 = 3.6 * step + N * .6; z0 = Math.max(z0, -N * 1.9 - 12); z1 = Math.min(z1, N * 1.6 + 11); st = [-front - Math.min(aisle / 2, aisle - W / 2 - .5) * (k === "rev" ? .8 : 1.1), z0 + 1.2 + V.back, 0]; L.lines = { a: a, step: step, deep: deep, n: 3 };
		} else if (k === "garage" || k === "dock") {
			var gw = W + .75 + .9 * e, dz = N * 1.35 + out * .9 + 5 * (1 - e * .3) + 3, off = (L.q * .5 + .25) * Math.min(5, out * .7) * (r() < .5 ? 1 : -1), dir = k === "dock" ? Math.PI : 0; y = bay(0, 0, 0, N + .9, gw); wall(-gw / 2 - .5, -y.a - .3, -gw / 2 - .1, y.a + .5, "wall"); wall(gw / 2 + .1, -y.a - .3, gw / 2 + .5, y.a + .5, "wall"); wall(-gw / 2 - .5, y.a + .35, gw / 2 + .5, y.a + .8, "wall"); L.house = { w: gw + 1, len: y.a * 2 + 1 };
			x0 = -Math.max(5.2, out + 1.4) - 1.5 * e; x1 = -x0; z0 = -y.a - dz - 3; z1 = y.a + 1.2; st = [off, z0 + 2 + (dir ? N - V.back : V.back), dir]; y = bay(0, 0, dir, N + .9, gw);
			if (e < 1) { wall(x0, -y.a - .3, -gw / 2 - .6, -y.a + .1, "hedge"); wall(gw / 2 + .6, -y.a - .3, x1, -y.a + .1, "hedge"); } if (e < .7) [[-1, 1], [1, -1]].forEach(function (q) { B.push(box(q[0] * (gw / 2 + 1.9), -y.a - 3.2 - r() * 1.5, 0, 1.1, 1.1, "pot")); });
		} else if (k === "slalom") {
			var gap = out * 1.25 + N * .55 + 2.4 * e + 1.5, m = e > .8 ? 2 : 3, wv = W * .5 + .25 + (1 - e) * .5; x0 = -out - 3.4 - e; x1 = -x0; z0 = -(m + .55) * gap - N * .9; y = bay(0, 0, 0, N + 1.2, W + .9 + .8 * e); z1 = y.a + 1;
			for (i = 0; i < m; i++) { var zz = -(m - i) * gap + gap * .12 - N * .25, sd = i % 2 ? 1 : -1; for (a = 0; a < 5; a++) { x = sd * (wv * -.25 + .1 + a * 1.35); var x = x; if (Math.abs(x) < -x0 - .4) B.push(box(x, zz, 0, .5, .5, "cone")); } }
			[-1, 1].forEach(function (q) { for (a = 0; a < 3; a++) B.push(box(q * (y.b + .5), -y.a + .4 + a * (y.a - .4), 0, .5, .5, "cone")); }); st = [0, z0 + 1.2 + V.back, 0];
		} else {      // corner: up a lane, round the bend to the right, into the bay at its end
			var lw = out - R * .62 + W * .55 + 1.15 + N * .03 + 1.7 * e, leg = N * 1.15 + R + 3; y = bay(0, 0, Math.PI / 2, N + 1, Math.min(lw - .3, W + 1 + .9 * e)); x1 = y.a + .8; x0 = -y.a - leg * .55 - lw - 1; z1 = lw / 2; z0 = -lw / 2 - N * 1.25 - R * .8 - 4; B.push(box((x0 + lw + x1) / 2, (z0 - lw / 2) / 2, 0, -lw / 2 - z0, x1 - x0 - lw, "block")); st = [x0 + lw / 2, z0 + 1 + V.back, 0];
			[-1, 1].forEach(function (q) { var d = y.b + .3; if (lw / 2 - d > .5) B.push(box(.6, q * (d + .25), 0, .5, .5, "cone")); });
		}
		if (flip < 0) { B.forEach(function (b) { b.x = -b.x; b.h = -b.h; b.sn = -b.sn; }); y.x = -y.x; y.h = -y.h; y.sn = -y.sn; st[0] = -st[0]; st[2] = -st[2]; a = x0; x0 = -x1; x1 = -a; if (L.lines) L.lines.a = -L.lines.a; }
		L.area = { x0: x0, x1: x1, z0: z0, z1: z1 };
		[[x0 - .5, z0 - 1, x0, z1 + 1], [x1, z0 - 1, x1 + .5, z1 + 1], [x0 - .5, z0 - .5, x1 + .5, z0], [x0 - .5, z1, x1 + .5, z1 + .5]].forEach(function (w) { wall(w[0], w[1], w[2], w[3], "curb", { soft: 1, edge: 1 }); });
		L.what = k; L.name = PARK[k]; L.flip = flip; L.bay = y; L.from = { x: st[0], z: st[1], h: st[2] }; L.par = Math.round({ par: 52, fwd: 38, ang: 30, garage: 30, rev: 55, dock: 45, slalom: 55, corner: 40 }[k] + N * 1.6 + 16 * L.q); L.pay = 20 + Math.round(n / 5);
		L.how = k === "par" ? "Drive a little past the gap, then back into it." : k === "rev" ? "Drive past the bay, then back into it. The arrow shows which way to face." : k === "dock" ? "Hold REVERSE and back in straight." : k === "slalom" ? "Left and right round the cones, then stop in the bay." : k === "garage" ? "Line up early, then go in straight." : k === "corner" ? "Take the bend wide." : "Turn in, straighten up and stop inside the lines.";
		return L;
	}

	/* ---- a ride: a road with bends; places on it are given as s (metres along) and d (metres right of the middle line) ---- */
	var LANE = P.LANE = 3.5, KERB = P.KERB = 6.7;
	function Road(parts) { var x = 0, z = 0, h = 0, p = this.p = [[0, 0, 0]]; parts.forEach(function (q) { for (var i = 0; i < q[0]; i++) { h += q[1] / 2; x += Math.sin(h); z += Math.cos(h); h += q[1] / 2; p.push([x, z, h]); } }); this.len = p.length - 1; }
	Road.prototype.at = function (s, d) { var i = cl(Math.floor(s), 0, this.len - 1), f = s - i, a = this.p[i], b = this.p[i + 1], h = mixn(a[2], b[2], cl(f, 0, 1)), x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f; d = d || 0; return { x: x + Math.cos(h) * d, z: z - Math.sin(h) * d, h: h }; };
	Road.prototype.near = function (x, z, s) { var p = this.p, i = cl(Math.round(s), 0, this.len), best = 1e9, k, j = i, d; for (k = Math.max(0, i - 14); k <= Math.min(this.len, i + 14); k++) { d = (p[k][0] - x) * (p[k][0] - x) + (p[k][1] - z) * (p[k][1] - z); if (d < best) { best = d; j = k; } } var a = p[j], sn = Math.sin(a[2]), cs = Math.cos(a[2]), dx = x - a[0], dz = z - a[1]; return { s: j + dx * sn + dz * cs, d: dx * cs - dz * sn, h: a[2] }; };
	P.Road = Road;

	function ride(L, r) {
		var V = L.V, n = L.n, j = n / 2, q = L.q, hard = L.hard, parts = [[30, 0]], stops = [], i, s = 30, m = Math.min(9, 2 + Math.floor(j / 7) + (j > 3 ? Math.floor(r() * 2) : 0)), sharp = 1 / mixn(95, 34, q), free = V.seats, on = 0, seg, B = L.boxes, road, turn = 0; if (j < 3) m = 2; else if (j < 6) m = 3;
		L.cars = []; L.cross = []; L.lights = []; L.humps = []; L.works = []; L.coins = [];
		function go(len) { var left = len; while (left > 0) { seg = Math.min(left, 24 + Math.floor(r() * 26)); var c = j < 3 || r() < .35 ? 0 : (r() < .5 ? -1 : 1) * sharp * (.35 + .65 * r()); if (c && Math.abs(c) * seg > 1.1) c = Math.sign(c) * 1.1 / seg; if (Math.abs(turn + c * seg) > 1.15) c = -c; turn += c * seg;      /* never so far round that the road could meet itself */
			parts.push([seg, c]); left -= seg; s += seg; } }
		function flat(len) { parts.push([len, 0]); s += len; }
		for (i = 0; i < m; i++) {
			go(34 + Math.floor(r() * (20 + 45 * Math.min(1, j / 40)))); var room = Math.ceil(V.len * 2.2 + 22); flat(room); var blen = V.len + mixn(4.6, 2, q) + [1.5, .4, 0][hard], at = s - blen / 2 - 5; stops.push({ s: at, a: blen / 2, t: "stop", up: 0, down: 0, i: i }); flat(12);
		}
		flat(30); road = L.road = new Road(parts); L.end = road.len - 6;
		/* who gets on and off: everybody who gets on also gets off */
		stops.forEach(function (o, k) { var last = k === m - 1; o.down = last ? on : k ? Math.round(on * (.25 + r() * .6)) : 0; on -= o.down; if (!last) { var most = Math.min(free - on, Math.max(1, Math.round(free * .7))); o.up = Math.max(1, Math.min(most, 1 + Math.floor(r() * Math.min(most, 3 + j * .5)))); if (most < 1) o.up = 0; on += o.up; } if (!o.up && !o.down) { o.up = Math.min(1, free - on); on += o.up; } });
		if (on > 0) { stops[m - 1].down += on; on = 0; } L.total = stops.reduce(function (a, o) { return a + o.up; }, 0); var fixd = 0; stops.forEach(function (o) { fixd += o.up - o.down; }); stops[m - 1].down += fixd;
		/* the tank: always enough for one and a half times the way, longer rides have a petrol stop half way */
		L.tank = road.len * (1.9 - .3 * hard) + 60; if (j > 11 && m > 4 && r() < .6) { var fs = stops[Math.floor(m / 2)]; fs.fuel = 1; L.tank = Math.max(fs.s, road.len - fs.s) * (1.75 - .2 * hard) + 60; } if (!hard) L.tank *= 1.6;
		stops.forEach(function (o) { var c = road.at(o.s, KERB - 1.55); o.bay = box(c.x, c.z, c.h, o.a * 2, 3.1, "bay"); });
		function clear(at, room) { return at > 32 && at < road.len - 22 && stops.every(function (o) { return at < o.s - o.a - V.len * 1.5 - 15 - room || at > o.s + o.a + V.len + 7 + room; }); }
		function spot(room) { for (var k = 0; k < 24; k++) { var a = 36 + r() * (road.len - 60); if (clear(a, room) && L.lights.concat(L.cross, L.humps, L.works).every(function (w) { return Math.abs(w.s - a) > 30 + room; })) return a; } return -1; }
		var a; if (j > 9) for (i = 0; i < 1 + q * 2.2; i++) if (r() < .6 && (a = spot(6)) > 0) L.cross.push({ s: a, t: 4 + r() * 6, w: 0, side: r() < .5 ? 1 : -1 }); if (j > 13) for (i = 0; i < 1 + q * 2.4; i++) if (r() < .6 && (a = spot(8)) > 0) L.lights.push({ s: a, off: r() * 10, go: mixn(7, 5, q), stop: mixn(4, 6, q) });
		if (j > 17) for (i = 0; i < 1 + q * 2; i++) if (r() < .6 && (a = spot(3)) > 0) L.humps.push({ s: a }); if (j > 21) for (i = 0; i < 1 + q * 1.6; i++) if (r() < .55 && (a = spot(16)) > 62 && L.works.every(function (w) { return Math.abs(w.s - a) > 110; })) { L.works.push({ s: a, a: 7 }); for (var c = -7; c <= 7; c += 2) { var e = Math.abs(c) > 6 ? 3.4 : Math.abs(c) > 4 ? 2.4 : 1.75, u = road.at(a + c, e); B.push(box(u.x, u.z, u.h, .5, .5, "cone", { s: a + c })); } u = road.at(a, 4.4); B.push(box(u.x, u.z, u.h, 5, 2.2, "works", { s: a })); }
		/* parked cars at the kerb on both sides */
		if (j > 2) for (i = 24; i < road.len - 14; i += 7.5) { var busy = L.lights.concat(L.cross, L.works).some(function (w) { return Math.abs(w.s - i) < (w.a ? 28 : 13); }); if (!busy && clear(i, j < 12 ? 6 : -2) && r() < .12 + .4 * Math.min(1, j / 30)) { u = road.at(i, KERB - 1.15); B.push(box(u.x, u.z, u.h, 4.4, 1.85, "car", { look: Math.floor(r() * 6), col: Math.floor(r() * 9), s: i })); } if (!busy && r() < .25 + .25 * q) { u = road.at(i, -KERB + 1.15); B.push(box(u.x, u.z, u.h + Math.PI, 4.4, 1.85, "car", { look: Math.floor(r() * 6), col: Math.floor(r() * 9), s: i })); } }
		/* traffic: cars towards you, later also slow ones in your own lane */
		if (j > 3) { var every = mixn(95, 42, q); for (a = 60 + r() * 30; a < road.len * 1.6; a += every * (.7 + r() * .6)) L.cars.push({ s: a, d: -LANE / 2, v: 6 + r() * 2.5, way: -1, look: Math.floor(r() * 6), col: Math.floor(r() * 9) }); }
		if (j > 7) for (i = 0; i < Math.min(4, 1 + q * 3); i++) if (r() < .75) L.cars.push({ s: 55 + i * road.len / 4 + r() * 30, d: LANE / 2, v: 5 + r() * 2, way: 1, look: Math.floor(r() * 6), col: Math.floor(r() * 9) });
		for (i = 44; i < road.len - 20; i += 16 + r() * 22) { c = r() < .7 ? 1.75 : r() < .6 ? 4.6 : -.1; if (stops.some(function (o) { return Math.abs(o.s - i) < o.a + 3; })) continue; if (B.some(function (b) { return b.s != null && Math.abs(b.s - i) < 5; })) c = 1.2; if (!L.works.some(function (w) { return Math.abs(w.s - i) < 12; })) L.coins.push({ s: i, d: c }); }
		L.stops = stops; var st = road.at(8, LANE / 2); L.from = { x: st.x, z: st.z, h: st.h }; L.par = Math.round(road.len / 6.2 + m * 9 + L.lights.length * 6 + L.cross.length * 5 + V.len * m * .5 + 14); L.pay = 12 + Math.round(n / 6); L.name = m === 2 ? "One ride" : m + " stops"; L.what = "ride"; L.how = "Steer right into the orange bay and stop. People get on and off by themselves.";
		return L;
	}

	/* ---------- playing ---------- */
	P.start = function (L) {
		var f = L.from, G = { L: L, V: L.V, x: f.x, z: f.z, h: f.h, v: 0, st: 0, t: 0, hearts: L.hearts, hits: 0, safe: 1, still: 0, rev: 0, ev: [], coins: 0, money: 0, done: 0, lost: "", tipped: 0, doors: 0, trail: 0 };
		if (L.kind === "ride") { G.s = 8; G.d = LANE / 2; G.i = 0; G.fuel = 1; G.on = 0; G.out = 0; G.busy = 0; G.miss = 0; G.cars = L.cars.map(function (c) { return Object.assign({ now: c.v }, c); }); G.got = {}; G.walk = L.cross.map(function () { return { on: 0, x: 0, t: 0 }; }); place(G); }
		return G;
	};
	function put(L, c) { var u = L.road.at(cl(c.s, 0, L.road.len), c.d), b = c.b || (c.b = { a: 2.2, b: .92 }); b.x = u.x; b.z = u.z; b.h = u.h + (c.way < 0 ? Math.PI : 0); b.sn = Math.sin(b.h); b.cs = Math.cos(b.h); }
	function place(G) { G.cars.forEach(function (c) { put(G.L, c); c.off = c.s < 4 || c.s > G.L.road.len - 2; }); }
	P.red = function (w, t) { var c = (t + w.off) % (w.go + 1.6 + w.stop); return c < w.go ? 0 : c < w.go + 1.6 ? 1 : 2; };      // 0 green, 1 yellow, 2 red
	function say(G, t, o) { G.ev.push(Object.assign({ t: t }, o || {})); }
	function ouch(G, why) { if (G.safe > 0) return; G.safe = 1.6; G.hits++; G.hearts--; say(G, "hit", { why: why }); if (G.hearts <= 0) { G.lost = why; say(G, "lost"); } }
	P.mood = function (G, k) { var o = G.L.stops[k]; return cl(1.15 - Math.max(0, G.t - (o.s / 6.5 + k * 7 + 10)) / (55 - 15 * G.L.hard), .1, 1); };      // how happy the waiting people are, 1 to 0.1
	P.now = function (G) { return G.L.stops && G.L.stops[G.i]; };

	P.step = function (G, inp) {
		if (G.done || G.lost) return G; var L = G.L, V = G.V, ride1 = L.kind === "ride", s = cl(inp.s || 0, -1, 1), gas = inp.g ? 1 : 0, br = inp.b ? 1 : 0, v = G.v, dt = DT, grip = L.wet ? .72 : 1; G.t += dt; G.safe -= dt;
		if (G.busy > 0) { gas = 0; br = 0; v = 0; s = 0; }
		/* the brake becomes reverse once the vehicle stands and the pedal was let go (or held for a moment) */
		if (Math.abs(v) < .02 && br) { G.still += dt; if (G.fresh || G.still > .3) G.rev = 1; } else if (v > .02) { G.rev = 0; G.still = 0; } if (!br) { G.fresh = Math.abs(v) < .02; if (v >= 0) G.rev = 0; G.still = 0; } else if (!G.rev) G.fresh = 0;
		var top = ride1 ? V.top : 3.4, back = ride1 ? 3 : 2.2, acc = ride1 ? V.acc : 2.2, slow = ride1 ? 9.5 * grip : 5;
		if (G.fuel <= 0) gas = 0;
		if (gas && v >= 0) v += acc * (1 - v / top) * dt * (ride1 ? 1.5 : 1.6); else if (gas) v = Math.min(0, v + slow * dt); else if (br && v > 0) v = Math.max(0, v - slow * dt); else if (br && G.rev) v = Math.max(-back, v - 1.8 * dt); else v = v > 0 ? Math.max(0, v - (ride1 ? 1.1 : .9) * dt) : Math.min(0, v + 1.6 * dt);
		v = cl(v, -back, top); G.gas = gas; G.br = br && !G.rev;
		/* the steering wheel: quick to turn, comes back by itself. On the road the vehicle helps to stay along the road (Easy, Normal) */
		var want = s * LOCK, fast = ride1 ? 1 / (1 + Math.pow(Math.max(0, Math.abs(v) - 2.5) / 5.2, 2)) : 1, rate = (ride1 ? 2.1 : 1.9) * dt, side = ride1 ? road(G) : null; want *= fast;
		if (ride1 && !s && v > .5 && L.hard < 2 && !inp.raw) { var ah = L.road.at(G.s + 2 + v * .35, 0).h; want = cl(ang(ah - G.h) * 1.3, -.4, .4) * Math.min(1, v / 2); }
		G.st += cl(want - G.st, -rate, rate);
		var ox = G.x, oz = G.z, oh = G.h, b; G.v = v; G.h += v / V.wb * Math.tan(G.st) * dt; G.x += v * Math.sin(G.h) * dt; G.z += v * Math.cos(G.h) * dt; b = body(V, G.x, G.z, G.h); G.trail += Math.abs(v) * dt;
		if (ride1) { G.fuel -= (Math.abs(v) + .25) * dt / L.tank; if (G.fuel <= 0 && Math.abs(v) < .05 && !G.busy) { G.fuel = 0; G.lost = "The tank is empty"; say(G, "lost"); return G; } kerb(G, b); b = body(V, G.x, G.z, G.h); traffic(G, b); }
		/* bumps */
		var hit = null, i, B = L.boxes; for (i = 0; i < B.length; i++) if ((B[i].s == null || Math.abs(B[i].s - G.s) < 24) && over(b, B[i], 0)) { hit = B[i]; break; } if (!hit && ride1) for (i = 0; i < G.cars.length; i++) if (!G.cars[i].off && over(b, G.cars[i].b, 0)) { hit = G.cars[i].b; hit.t = "traffic"; break; }
		if (hit) { G.x = ox; G.z = oz; G.h = oh; b = body(V, ox, oz, oh); var hard1 = Math.abs(v); G.v = -v * .22; if (!hit.soft && hard1 > .25) ouch(G, hit.t); else if (hard1 > .6) say(G, "nudge"); if (Math.abs(G.v) < .12) G.v = 0; }
		G.b = b; if (ride1) people(G, b, side); else { var ok = parked(b, L.bay); G.ok = ok; if (ok && Math.abs(G.v) < .06 && !gas) { G.tipped += dt; if (G.tipped > .55) { G.done = 1; finish(G); } } else G.tipped = 0; }
		return G;
	};
	function road(G) { var k = G.L.road.near(G.x, G.z, G.s); G.s = k.s; G.d = k.d; return k; }
	/* the kerb: no damage, it only pushes the wheels back onto the road */
	function kerb(G, b) { var R = G.L.road, m = 0, c = corners(b); c.forEach(function (p) { var k = R.near(p[0], p[1], G.s + 4), o = k.d > KERB ? k.d - KERB : k.d < -KERB ? k.d + KERB : 0; if (Math.abs(o) > Math.abs(m)) m = o; }); if (m) { var k = R.at(G.s, 0); G.x -= Math.cos(k.h) * m; G.z += Math.sin(k.h) * m; G.h += cl(ang(k.h - G.h), -.03, .03); if (Math.abs(G.v) > 2 && !(G.rub > 0)) { say(G, "rub"); G.rub = .5; } G.v *= .985; } G.rub = (G.rub || 0) - DT; if (G.s < 5 && G.v < 0) G.v = 0; if (G.s > G.L.end && G.v > 0) G.v = 0; }
	function traffic(G, b) {
		var L = G.L, V = G.V, me = L.road.near(b.x, b.z, G.s + 3), i; G.me = me;
		G.cars.forEach(function (c) {
			if (c.off && c.way < 0 && c.s < 4) return; var w = c.v, gap = 1e9, half = b.a + 2.2;
			if (me.d + b.b > c.d - 1.3 && me.d - b.b < c.d + 1.3 || c.way > 0 && G.i && !G.busy && me.s > c.s + 2) {      /* in its way, or about to pull out in front of it */ var g = (me.s - c.s) * c.way; if (g > -1) gap = g - half; }
			G.cars.forEach(function (o) { if (o !== c && o.way === c.way && !o.off) { var g = (o.s - c.s) * c.way; if (g > 0) gap = Math.min(gap, g - 4.4); } });
			L.lights.forEach(function (l) { var g = (l.s - c.s) * c.way - 7; if (g > -2 && P.red(l, G.t)) gap = Math.min(gap, g + 3); }); L.cross.forEach(function (l, k) { var g = (l.s - c.s) * c.way - 6; if (g > -2 && G.walk[k].on) gap = Math.min(gap, g + 3); });
			if (c.way < 0) L.works.forEach(function (l) { var g = (c.s - l.s) - l.a - V.len - 12; if (g > -3 && me.s > l.s - 110 && me.s < l.s + l.a + half + 3) gap = Math.min(gap, g + 3); });
			/* they pull over at road works and when you come over the middle line */
			if (c.way < 0) { var wide = L.works.some(function (l) { return Math.abs(l.s - c.s) < 19; }) ? -3.9 : LANE / -2, d0 = c.d; if (wide > c.d && me.d - b.b < -.4 && c.s - me.s > -half - 3 && c.s - me.s < 45) wide = c.d; /* stays there until you are past */ c.d += cl(wide - c.d, -1.6 * DT, 1.6 * DT); if (c.d !== d0) { put(L, c); if (over(b, c.b, .1)) { c.d = d0; } } }
			w = Math.min(w, Math.max(0, (gap - 3) * .9)); c.now += cl(w - c.now, -11 * DT, 2.5 * DT); var was = c.s; c.s += c.now * c.way * DT; if (!c.off && Math.abs(c.s - me.s) < half + 3) { put(L, c); if (over(b, c.b, .05)) { c.s = was; c.now = 0; } } if (c.way < 0 && c.s < 4) c.off = 1;
		}); place(G);
		L.coins.forEach(function (c, k) { if (!G.got[k] && Math.abs(c.s - me.s) < b.a + .5 && Math.abs(c.d - me.d) < b.b + .6) { G.got[k] = 1; G.coins++; G.money += 2; say(G, "coin"); } });
		/* red light: counted when the nose goes over the line */
		var nose = me.s + b.a; L.lights.forEach(function (l, k) { var z = l.s - 5; if (G.nose < z && nose >= z && G.v > 0) { if (P.red(l, G.t) === 2) ouch(G, "red"); } });
		L.humps.forEach(function (l) { if (G.nose < l.s && nose >= l.s && G.v > 6.5) { say(G, "hump"); G.money = Math.max(0, G.money - 1); } }); G.nose = nose;
		/* the zebra: somebody waits until you are near, then walks over; nobody is ever run over, they jump back */
		L.cross.forEach(function (l, k) { var w = G.walk[k], g = l.s - nose; if (!w.on && !w.was && g < 30 && g > 11 + G.v * G.v / 12) { w.on = 1; w.x = -1; } if (w.on) { w.x += DT / 4.6; if (w.x >= 1) { w.on = 0; w.was = 1; } if (g < 1.2 && g > -b.a * 2 && G.v > .8 && w.on) { ouch(G, "zebra"); w.on = 0; w.was = 1; } } });
	}
	/* people get on and off while the vehicle stands in the bay */
	function people(G, b, side) {
		var L = G.L, o = L.stops[G.i], k; if (!o) return; var half = (b.a + .35), at = G.me.s - o.s, lat = KERB - (G.me.d + b.b); G.at = { u: at, room: o.a - half, lat: lat, turn: ang(b.h - side.h) }; var ok = Math.abs(at) < Math.max(.9, o.a - b.a + .55) && lat < 1.75 && Math.abs(G.at.turn) < .2; G.ok = ok;
		if (!G.busy) {
			if (ok && Math.abs(G.v) < .15 && !G.gas) { G.tipped += DT; if (G.tipped > .25) { var m = o.up + o.down; G.v = 0; G.busy = G.all = (o.fuel ? 1.6 : .7) + Math.min(5, m * .42); G.each = m ? Math.min(5, m * .42) / m : 1; G.todo = o.down; G.upleft = o.up; G.mood = P.mood(G, G.i); say(G, "open", { fuel: o.fuel }); } } else G.tipped = 0;
			if (at > o.a + b.a + 3 && !G.miss) { G.miss = 1; say(G, "miss"); } if (at < o.a) G.miss = 0; return;
		}
		G.busy -= DT; G.doors = Math.min(1, G.doors + DT * 4); if (o.fuel) G.fuel = Math.min(1, G.fuel + DT * .9);
		var gone = Math.floor((G.all - .5 - G.busy) / G.each + 1e-6), did = o.down - G.todo + o.up - G.upleft; while (did < gone && (G.todo || G.upleft)) { did++; if (G.todo) { G.todo--; G.on--; G.out++; k = Math.max(1, Math.round((3 + L.n / 60) * (G.V.id === "limo" ? 2 : 1))); G.money += k; say(G, "off", { k: k }); } else { G.upleft--; G.on++; say(G, "on"); } }
		if (G.busy <= 0) { while (G.todo) { G.todo--; G.on--; G.out++; G.money += 3; } while (G.upleft) { G.upleft--; G.on++; } G.busy = 0; G.doors = 0; G.tipped = 0; if (o.fuel) G.fuel = 1; if (o.up && G.mood > .7) { G.money += 3; say(G, "tip"); } G.i++; G.miss = 0; say(G, "close"); if (G.i >= L.stops.length) { G.done = 1; finish(G); } }
	}
	/* stars: 1 = done, 1 = no bump, 1 = in time */
	function finish(G) { var L = G.L; G.stars = 1 + (G.hits ? 0 : 1) + (G.t <= L.par ? 1 : 0); G.money += L.pay + G.stars * 5; say(G, "done", { stars: G.stars }); }
	/* back to the last stop when somebody got stuck */
	P.reset = function (G) { var L = G.L, u, s; if (L.kind === "park") { G.x = L.from.x; G.z = L.from.z; G.h = L.from.h; } else { s = G.i ? L.stops[G.i - 1].s : 8; u = L.road.at(s, G.i ? KERB - 1.6 : LANE / 2); G.s = s; G.x = u.x - Math.sin(u.h) * (G.V.len / 2 - G.V.back) * (G.i ? 1 : 0); G.z = u.z - Math.cos(u.h) * (G.V.len / 2 - G.V.back) * (G.i ? 1 : 0); G.h = u.h; G.nose = s + G.V.len / 2; } G.v = 0; G.st = 0; G.safe = 1.2; G.miss = 0; G.tipped = 0; };

	/* what to do now, in a few words: [text, side -1 / 0 / 1] */
	P.hint = function (G) {
		var L = G.L; if (G.done || G.lost) return ["", 0]; if (L.kind === "park") { if (G.ok) return [Math.abs(G.v) > .06 ? "Perfect, now stop!" : "Hold still…", 0]; return [G.t < 7 ? L.how : "", 0]; }
		var o = L.stops[G.i], k = G.at, i, w; if (G.busy) return [G.todo ? "People get off" : G.upleft ? "People get on" : "", 0]; if (!o || !k) return ["", 0]; var nose = G.nose || 0;
		for (i = 0; i < L.cross.length; i++) { w = L.cross[i].s - nose; if (G.walk[i].on && w > -1 && w < 32) return ["Let them cross", 0]; } for (i = 0; i < L.lights.length; i++) { w = L.lights[i].s - 5 - nose; if (w > 0 && w < 34 && P.red(L.lights[i], G.t)) return ["Red light: brake", 0]; }
		for (i = 0; i < L.works.length; i++) { w = L.works[i].s - G.me.s; if (w > 0 && w < 38) return ["Road works: keep left", -1]; }
		if (k.u > o.a - .6 && !G.ok) return ["Too far: hold REVERSE", 0]; if (k.u > -o.a - 24 - G.v * 1.6) { if (G.ok) return ["Brake!", 0]; if (k.u > -o.a && k.lat > 1.5) return [Math.abs(G.v) < .5 ? "Closer to the kerb" : "Steer right", 1]; return [o.fuel ? "Steer right to the petrol stop" : "Steer right to the stop", 1]; }
		return [G.fuel < .2 ? "The tank is nearly empty" : G.t < 4 ? "Hold GAS to go" : "", 0];
	};

	/* ---------- the planner: a way into the parking place that the vehicle can really drive (hybrid A star: places, directions and full left / straight / full right) ---------- */
	P.plan = function (G, o) {
		o = o || {}; var L = G.L, V = G.V, A = L.area, y = L.bay, B = L.boxes, CELL = .5, TURN = 40, mg = o.m == null ? .09 : o.m, step = o.step || Math.max(.9, V.len * .2), nx = Math.ceil((A.x1 - A.x0) / CELL) + 1, nz = Math.ceil((A.z1 - A.z0) / CELL) + 1, max = o.max || 120000;
		function free(x, z, h) { var b = body(V, x, z, h); for (var i = 0; i < B.length; i++) if (over(b, B[i], B[i].edge ? .02 : mg)) return false; return true; }
		/* how far it is for a small round thing: keeps the search from running into dead ends */
		var D = new Float32Array(nx * nz).fill(1e9), q = [], gx = y.x - y.sn * (V.len / 2 - V.back), gz = y.z - y.cs * (V.len / 2 - V.back), rad = V.wid * .42, i, k;
		function id(x, z) { return cl(Math.round((x - A.x0) / CELL), 0, nx - 1) + nx * cl(Math.round((z - A.z0) / CELL), 0, nz - 1); }
		var bad = new Uint8Array(nx * nz); for (i = 0; i < nx * nz; i++) { var px = A.x0 + i % nx * CELL, pz = A.z0 + Math.floor(i / nx) * CELL, dot = { x: px, z: pz, a: rad, b: rad, sn: 0, cs: 1 }; for (k = 0; k < B.length; k++) if (!B[k].edge && over(dot, B[k], 0)) { bad[i] = 1; break; } }
		q.push(id(gx, gz)); D[q[0]] = 0; for (var qi = 0; qi < q.length; qi++) { var c0 = q[qi], cx = c0 % nx, cz = Math.floor(c0 / nx); for (var ddx = -1; ddx < 2; ddx++) for (var ddz = -1; ddz < 2; ddz++) { var xx = cx + ddx, zz = cz + ddz; if (xx < 0 || zz < 0 || xx >= nx || zz >= nz) continue; var w1 = xx + zz * nx, dd = D[c0] + (ddx && ddz ? 1.414 : 1) * CELL; if (!bad[w1] && dd < D[w1] - .01) { D[w1] = dd; q.push(w1); } } }
		function H(x, z, h) { var d = D[id(x, z)]; if (d > 1e8) d = Math.hypot(x - gx, z - gz) + 8; var t = Math.abs(ang(h - y.h)); return Math.max(d, 0) + t * (V.wb / Math.tan(LOCK)) * .8 * (d < V.len * 1.6 ? 1 : .35); }
		/* a small binary heap */
		var heap = [], nodes = [], seen = new Map(); function push(n) { var i = heap.length; heap.push(n); while (i) { var p = i - 1 >> 1; if (heap[p].f <= n.f) break; heap[i] = heap[p]; i = p; } heap[i] = n; } function pop() { var t = heap[0], n = heap.pop(), i = 0, l = heap.length; if (l) { for (;;) { var c = i * 2 + 1; if (c >= l) break; if (c + 1 < l && heap[c + 1].f < heap[c].f) c++; if (heap[c].f >= n.f) break; heap[i] = heap[c]; i = c; } heap[i] = n; } return t; }
		function key(x, z, h) { return (Math.round((x - A.x0) / .4) * 4096 + Math.round((z - A.z0) / .4)) * 64 + (Math.round(ang(h) / TAU * TURN) + TURN) % TURN; }
		push({ x: G.x, z: G.z, h: G.h, g: 0, f: 0, s: 0, d: 0, p: null }); var n, cnt = 0, goal = { a: y.a, b: y.b, x: y.x, z: y.z, sn: y.sn, cs: y.cs, h: y.h, any: y.any, more: .04, turn: y.turn - .04 };
		while (heap.length && cnt < max) {
			n = pop(); var kk = key(n.x, n.z, n.h), was = seen.get(kk); if (was != null && was <= n.g) continue; seen.set(kk, n.g); cnt++; if (parked(body(V, n.x, n.z, n.h), goal)) { var way = []; while (n.p) { way.push([n.s, n.d, n.l, n.x, n.z]); n = n.p; } way.reverse(); var m = []; way.forEach(function (w) { var l = m[m.length - 1]; if (l && l[0] === w[0] && l[1] === w[1]) { l[2] += w[2]; l[3] = w[3]; l[4] = w[4]; } else m.push(w.slice()); }); m.tries = cnt; return m; }
			var near = D[id(n.x, n.z)] < V.len * 1.1, l1 = near ? step * .55 : step;
			for (var dr = 1; dr >= -1; dr -= 2) for (var ss = -1; ss < 2; ss++) {
				var x = n.x, z = n.z, h = n.h, kp = Math.tan(ss * LOCK) / V.wb, parts = Math.ceil(l1 / .14), dl = l1 / parts * dr, ok = true;
				for (i = 0; i < parts; i++) { var h1 = h + kp * dl / 2; x += Math.sin(h1) * dl; z += Math.cos(h1) * dl; h += kp * dl; if (!free(x, z, h)) { ok = false; break; } } if (!ok) continue;
				var g = n.g + l1 * (dr < 0 ? 1.15 : 1) + (n.d && n.d !== dr ? 2.4 : 0) + (ss !== n.s ? .35 : 0), k2 = key(x, z, h), w2 = seen.get(k2); if (w2 != null && w2 <= g) continue; push({ x: x, z: z, h: h, g: g, f: g + H(x, z, h) * 1.25, s: ss, d: dr, l: l1, p: n });
			}
		}
		return null;
	};

	/* ---------- a driver that presses the same buttons as a person ---------- */
	P.Driver = function (G) { return G.L.kind === "park" ? new Parker(G) : new Rider(G); };
	function Parker(G) { this.way = P.plan(G) || P.plan(G, { m: .05, step: Math.max(.6, G.V.len * .13), max: 400000 }); this.i = 0; this.left = null; this.again = 0; this.stuck = 0; this.ok = !!this.way; }
	Parker.prototype.keys = function (G) {
		var w = this.way && this.way[this.i], o = { s: 0, g: 0, b: 0 }; if (!w) { if (this.way && !G.ok && Math.abs(G.v) < .01 && this.again < 4) { this.again++; this.way = P.plan(G, { m: .05 }); this.i = 0; this.left = null; } else if (G.v < -.02) o.g = 1; else if (G.v > .02) o.b = 1; return o; }
		this.stuck = Math.abs(G.v) < .02 ? this.stuck + 1 : 0; if (this.stuck > 130 && this.again < 6) { this.stuck = 0; this.again++; var n = P.plan(G, { m: .05 }); if (n) { this.way = n; this.i = 0; this.left = null; return o; } }
		if (this.left == null) { this.left = w[2]; this.x = G.x; this.z = G.z; } var d = Math.hypot(G.x - this.x, G.z - this.z); this.x = G.x; this.z = G.z; this.left -= d; o.s = w[0]; var v = Math.abs(G.v), stop = v * v / 10 + v * DT;
		if (Math.abs(G.st - w[0] * LOCK) > .002 && v < .02) return o;      // turn the wheels first
		if (this.left <= stop + .004) { if (v < .03) { this.i++; this.left = null; o.s = w[0]; return o; } if (w[1] > 0) o.b = 1; else o.g = 1; return o; }
		if (v > 1.9) return o; if (w[1] > 0) o.g = 1; else o.b = 1; return o;
	};
	function Rider() { this.back = 0; this.stuck = 0; this.un = 0; this.ok = true; }
	Rider.prototype.keys = function (G) {
		var L = G.L, V = G.V, o = { s: 0, g: 0, b: 0 }; if (G.busy || !G.me) return o; var st = L.stops[G.i], me = G.me, half = V.len / 2, v = G.v, top = V.top * .8, d = LANE / 2, gap = 1e9, i, w, look = 3.2 + V.wb * .75 + Math.max(0, v) * .55, u = st ? st.s - me.s : 1e9;
		function stopAt(x) { top = Math.min(top, Math.sqrt(Math.max(0, 2 * 4.2 * (x - .3)))); }
		if (this.un > 0) { this.un--; o.b = this.un > 30 ? 1 : 0; o.s = G.d > LANE / 2 ? .4 : -.4; return o; }
		if (this.back) { if (u > st.a + half + V.len * .9 + 9 || me.s < 12) this.back = 0; else { o.b = 1; w = L.road.at(G.s - 4, LANE / 2); var e0 = ang(G.h - L.road.at(G.s, 0).h) + (G.d - LANE / 2) * .12; o.s = Math.abs(e0) > .05 ? cl(e0 * 3, -1, 1) : 0; return o; } }
		if (st && u < st.a + half + V.len * 1.1 + 9) { d = KERB - V.wid / 2 - .35; stopAt(u + .15); if (u < st.a + half + 2) top = Math.min(top, 3.6); else top = Math.min(top, 6.5); if (u < .6 && G.ok) top = 0; }
		if (st && u < -(st.a - half) - .7 && !G.ok && v < 1 || st && u < -1 && Math.abs(v) < .05 && !G.ok || st && Math.abs(u) < 1 && Math.abs(v) < .05 && !G.ok && G.t > 3) { this.back = 1; o.b = 1; return o; }
		L.works.forEach(function (l) { if (me.s > l.s - 30 - half && me.s < l.s + l.a + half - 1) { d = 1.75 - .5 - V.wid / 2 - .55; top = Math.min(top, 5); } });
		G.cars.forEach(function (c) { if (c.way > 0 && !c.off) { var g = c.s - me.s - half - 2.2; if (me.d > c.d + 1 && Math.abs(c.s - me.s) < half + 4.5 && c.s > me.s - half - 3 && v < 2 && u > 5 && c.now > .4) top = 0; if (g > -1 && g < 40 && me.d - V.wid / 2 < c.d + 1.2) { gap = Math.min(gap, g); top = Math.min(top, Math.max(0, c.now * .9 + (g - 6) * .6)); } } });
		L.lights.forEach(function (l) { var g = l.s - 5 - me.s - half, r = P.red(l, G.t); if (g > 0 && g < 60) { var c = (G.t + l.off) % (l.go + 1.6 + l.stop), left = l.go - c; if (r || left < g / Math.max(3, v) + .2 && g > v * v / 9) stopAt(g - 1); } }); L.cross.forEach(function (l, k) { var g = l.s - me.s - half; if (g > 0 && g < 34 && G.walk[k].on) stopAt(g - 3); else if (g > 0 && g < 34 && !G.walk[k].was) top = Math.min(top, 6); }); L.humps.forEach(function (l) { var g = l.s - me.s - half; if (g > -2 && g < 14) top = Math.min(top, 5.8); });
		for (i = 6; i < 34; i += 7) { w = Math.abs(ang(L.road.at(me.s + i + 5, 0).h - L.road.at(me.s + i, 0).h)) / 5; if (w > .004) top = Math.min(top, Math.sqrt(2.6 / w)); }
		/* aim at a point ahead on the line we want, and turn the wheel as a person taps the button */
		var pt = L.road.at(G.s + look, d), a = ang(Math.atan2(pt.x - G.x, pt.z - G.z) - G.h), want = Math.atan(2 * V.wb * Math.sin(a) / Math.hypot(pt.x - G.x, pt.z - G.z)), fast = 1 / (1 + Math.pow(Math.max(0, Math.abs(v) - 2.5) / 5.2, 2));
		o.raw = 1; o.s = cl(want / LOCK / fast, -1, 1); if (v > top + .3) o.b = 1; else if (v < top - .15 && top > .25) o.g = 1; else if (top <= .25) o.b = v > .02 ? 1 : 0; this.stuck = o.g && v < .1 ? this.stuck + 1 : 0; if (this.stuck > 90) { this.stuck = 0; this.un = 120; } return o;
	};

	if (typeof module !== "undefined" && module.exports) module.exports = P; else root.MESPark = P;
})(typeof window !== "undefined" ? window : this);

/* MESParkView: draws the game of lib.js (MESPark) in a plain 2D canvas: a small 3D painter, no library, no pictures to load. Used by mes.fm/parking-game and mes.fm/avatar.
   V = MESParkView.make(); V.draw(ctx, W, H, G, {dt, cam: 0 behind | 1 from above, col: colour of the vehicle, people: [canvas], calm, low: pixels taken by buttons at the bottom}).
   V.reset(G) after a new level; V.event(e) for every entry of G.ev; MESParkView.thumb(ctx, W, H, car, colour, turn) paints one vehicle for the shop.
   Everything flat is painted first (ground, road, bays, shadows), then the solid things from far to near. */
(function (root) {
	"use strict";
	var P = root.MESPark || (typeof require !== "undefined" ? require("./lib.js") : null), TAU = Math.PI * 2, KERB = P.KERB, LANE = P.LANE, cl = P.cl, ang = P.ang;

	/* ---------- colours ---------- */
	var MEM = {}; function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
	function tone(h, k) { var key = h + Math.round(k * 50), v = MEM[key]; if (v) return v; var c = rgb(h); c = c.map(function (q) { return Math.round(k < 1 ? q * k : q + (255 - q) * Math.min(1, k - 1)); }); return MEM[key] = "#" + c.map(function (q) { return (q < 16 ? "0" : "") + q.toString(16); }).join(""); }
	var CARC = ["#d64550", "#3f7fd1", "#f0f2f5", "#2e3440", "#4fa36c", "#e9a23b", "#8a94a6", "#8f5bd0", "#2aa7b8"];
	/* grass a / b, pavement, road, sky top / bottom, houses, leaves, kind of tree */
	var THEME = [
		["#8fd07a", "#84c66f", "#dcd6c8", "#59606c", "#63b8f2", "#dff2ff", ["#f6d7a7", "#f2b8a0", "#cfe0f2", "#f7efd9"], "#4fa34a", "round"], ["#a5cf86", "#9ac67b", "#e3d5c3", "#5d5f68", "#7cc4ee", "#fff2dc", ["#e9967a", "#f0c987", "#b9d3c2", "#d9b8d4"], "#5aa255", "round"],
		["#7fc46a", "#74ba60", "#cfd3c8", "#565e66", "#58aeea", "#e6f6e4", ["#fff3d6", "#d8b08c", "#c8dcc0"], "#3d8f4b", "pine"], ["#9fd0b0", "#94c7a6", "#d5dadf", "#545d69", "#4fb0e0", "#e2f5fb", ["#ffffff", "#8ec3dd", "#f3a27c", "#e7e0cf"], "#4b9d6b", "palm"],
		["#9fc77e", "#94be73", "#d2c4b2", "#66605f", "#8fbfe3", "#fbe8cf", ["#c98d6b", "#dcae85", "#b8826a", "#e8d3b0"], "#6b9a45", "round"], ["#eef4fa", "#e3ecf5", "#cdd6e0", "#67707d", "#8fb9dd", "#eff6fc", ["#b86a50", "#d9c3a5", "#8fa7bd"], "#4f8a72", "snow"],
		["#e9cf98", "#e2c68c", "#d9c2a0", "#6b655f", "#62b5e6", "#ffe9c4", ["#f4dcb4", "#e3a878", "#fff0d5"], "#5d9a58", "cactus"], ["#4f7a5d", "#487256", "#8d93a5", "#3f4552", "#232a55", "#5b5f9c", ["#7e86ad", "#9b7fa8", "#5f7fa6"], "#3d7a55", "round"]];

	/* ---------- the camera ---------- */
	function Eye() { this.x = 0; this.y = 10; this.z = -10; this.yaw = 0; this.pitch = .45; this.f = 400; this.cx = 200; this.cy = 300; }
	Eye.prototype.set = function () { this.sy = Math.sin(this.yaw); this.cyw = Math.cos(this.yaw); this.sp = Math.sin(this.pitch); this.cp = Math.cos(this.pitch); };
	Eye.prototype.to = function (x, y, z) { var dx = x - this.x, dz = z - this.z, dy = y - this.y, a = dx * this.cyw - dz * this.sy, b = dx * this.sy + dz * this.cyw; return [a, b * this.sp + dy * this.cp, b * this.cp - dy * this.sp]; };
	Eye.prototype.pt = function (x, y, z) { var q = this.to(x, y, z); return q[2] < .6 ? null : [this.cx + this.f * q[0] / q[2], this.cy - this.f * q[1] / q[2], this.f / q[2], q[2]]; };
	var NEAR = .6;
	/* a flat piece with corners in metres; gives back false when nothing of it is in front of the eye */
	function flat(c, e, pts) {
		var i, q = [], n = pts.length, a = [], o; for (i = 0; i < n; i++) a.push(e.to(pts[i][0], pts[i][1], pts[i][2]));
		for (i = 0; i < n; i++) { var p = a[i], r = a[(i + 1) % n]; if (p[2] >= NEAR) q.push(p); if ((p[2] >= NEAR) !== (r[2] >= NEAR)) { o = (NEAR - p[2]) / (r[2] - p[2]); q.push([p[0] + (r[0] - p[0]) * o, p[1] + (r[1] - p[1]) * o, NEAR]); } }
		if (q.length < 3) return false; c.beginPath(); for (i = 0; i < q.length; i++) { var x = e.cx + e.f * q[i][0] / q[i][2], y = e.cy - e.f * q[i][1] / q[i][2]; if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.closePath(); return true;
	}
	function area(p) { var s = 0, i, n = p.length; for (i = 0; i < n; i++) { var a = p[i], b = p[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s; }

	/* ---------- solid things: blocks with sloping sides in the frame m = {x, z, sn, cs, y} (x right, z ahead) ---------- */
	function at(m, x, y, z) { return [m.x + m.cs * x + m.sn * z, (m.y || 0) + y, m.z - m.sn * x + m.cs * z]; }
	var SUN = [.45, .8, -.4];
	/* b = [x0, x1, y0, y1, z0, z1]; o = {f, b, s: how far the top is pulled in at the front, back, sides; col; top: another colour for the top; on: {side: [[u0, v0, u1, v1, colour]]}} */
	function block(c, e, m, b, o) {
		var s = o.s || 0, f = o.f || 0, k = o.b || 0, A = [[b[0], b[2], b[4]], [b[1], b[2], b[4]], [b[1], b[2], b[5]], [b[0], b[2], b[5]]], T = [[b[0] + s, b[3], b[4] + k], [b[1] - s, b[3], b[4] + k], [b[1] - s, b[3], b[5] - f], [b[0] + s, b[3], b[5] - f]];
		function face(p, n, name) {
			var w = p.map(function (q) { return at(m, q[0], q[1], q[2]); }), sc = w.map(function (q) { return e.pt(q[0], q[1], q[2]); }); if (sc.some(function (q) { return !q; })) return; if (area(sc) >= 0) return;
			var nx = m.cs * n[0] + m.sn * n[2], nz = -m.sn * n[0] + m.cs * n[2], l = .7 + .42 * Math.max(-.25, nx * SUN[0] + n[1] * SUN[1] + nz * SUN[2]), col = name === "top" && o.top || o.col; c.fillStyle = tone(col, Math.min(1.25, l * (o.lit || 1))); c.beginPath(); sc.forEach(function (q, i) { if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath(); c.fill(); c.strokeStyle = c.fillStyle; c.lineWidth = .7; c.stroke();
			var on = o.on && (o.on[name] || (name === "left" || name === "right") && o.on.side); if (on) on.forEach(function (d) { var q = [[d[0], d[1]], [d[2], d[1]], [d[2], d[3]], [d[0], d[3]]].map(function (z) { var lo = [0, 1, 2].map(function (i) { return w[0][i] + (w[1][i] - w[0][i]) * z[0]; }), hi = [0, 1, 2].map(function (i) { return w[3][i] + (w[2][i] - w[3][i]) * z[0]; }); return e.pt(lo[0] + (hi[0] - lo[0]) * z[1], lo[1] + (hi[1] - lo[1]) * z[1], lo[2] + (hi[2] - lo[2]) * z[1]); }); if (q.some(function (z) { return !z; })) return; c.fillStyle = d[5] ? d[4] : tone(d[4], Math.min(1.2, .35 + l * .72)); c.beginPath(); q.forEach(function (z, i) { if (i) c.lineTo(z[0], z[1]); else c.moveTo(z[0], z[1]); }); c.fill(); });
		}
		/* corner order: bottom left, bottom right, top right, top left, seen from outside */
		face([A[1], A[2], T[2], T[1]], [1, s * .3, 0], "right"); face([A[3], A[0], T[0], T[3]], [-1, s * .3, 0], "left"); face([A[0], A[1], T[1], T[0]], [0, k * .4, -1], "back"); face([A[2], A[3], T[3], T[2]], [0, f * .4, 1], "front"); if (!o.open) face([T[0], T[1], T[2], T[3]], [0, 1, 0], "top");
	}
	/* a wheel: a round plate on the side of the vehicle, with a hub */
	function wheel(c, e, m, x, z, r) { var out = x > 0 ? 1 : -1, l, k; for (k = 0; k < 2; k++) { l = []; for (var i = 0; i < 12; i++) { var a = i / 12 * TAU, R = k ? r * .5 : r, w = at(m, x + out * .02 * (k + 1), r + Math.sin(a) * R, z + Math.cos(a) * R * out), q = e.pt(w[0], w[1], w[2]); if (!q) return; l.push(q); } if (area(l) >= 0) return; c.fillStyle = k ? "#c9ced8" : "#23262e"; c.beginPath(); l.forEach(function (q, i) { if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.fill(); } }
	var GL = "#3c5871", GLL = "#7fb2d6";
	/* windows in a row on a side: n panes between u0 and u1 */
	function panes(u0, u1, v0, v1, n, col, gap) { var l = [], i, w = (u1 - u0) / n; gap = gap == null ? .12 : gap; for (i = 0; i < n; i++) l.push([u0 + i * w + w * gap / 2, v0, u0 + (i + 1) * w - w * gap / 2, v1, col || GL]); return l; }

	/* ---------- vehicles. L, W = size; col; z runs from the back to the front of the body ---------- */
	function car(c, e, m, L, W, col, look, o) {      // everyday cars: 0 hatchback, 1 saloon, 2 family car, 3 pickup, 4 van, 5 sports car
		o = o || {}; var b = W / 2, h = look === 5 ? .72 : look === 2 || look === 3 ? .95 : look === 4 ? 1 : .82, r = look === 3 || look === 2 ? .38 : .33, z0 = -L / 2, z1 = L / 2, lamp = [[.04, .5, .24, .78, o.brake ? "#ff3b30" : "#b3202a", o.brake], [.76, .5, .96, .78, o.brake ? "#ff3b30" : "#b3202a", o.brake], [.36, .28, .64, .5, "#f2f2ee"]], front = [[.05, .45, .25, .78, "#fff6d2", 1], [.75, .45, .95, .78, "#fff6d2", 1], [.32, .2, .68, .5, "#2b2f38"]];
		block(c, e, m, [-b * .92, b * .92, .12, .4, z0 + .1, z1 - .1], { col: "#20232b" }); var wz = [z0 + L * .2, z1 - L * .19]; function wheels() { wz.forEach(function (z) { wheel(c, e, m, -b, z, r); wheel(c, e, m, b, z, r); }); }
		block(c, e, m, [-b, b, .3, h, z0, z1], { s: .05, f: .12, b: .06, col: col, on: { back: lamp, front: front, side: [[0, 0, 1, .16, tone(col, .6)]] } }); wheels();
		if (look === 4) block(c, e, m, [-b + .04, b - .04, h, 1.95, z0 + .06, z1 - L * .14], { s: .12, f: L * .13, b: .05, col: col, on: { side: panes(.06, .96, .2, .82, 3), back: [[.1, .25, .9, .85, GL]], front: [[.06, .1, .94, .9, GLL]] } });
		else if (look === 3) { block(c, e, m, [-b + .05, b - .05, h, 1.62, z0 + L * .42, z1 - L * .24], { s: .14, f: .45, b: .1, col: col, on: { side: panes(.05, .9, .15, .85, 2), back: [[.1, .15, .9, .85, GL]], front: [[.05, .08, .95, .92, GLL]] } }); block(c, e, m, [-b + .14, b - .14, h, h + .02, z0 + .12, z0 + L * .4], { col: "#3a3f49" }); }
		else { var q = look === 0 ? [.1, .2, .3, .45] : look === 1 ? [L * .17, L * .25, .5, .5] : look === 2 ? [.08, L * .22, .22, .5] : [L * .2, L * .36, .6, .6]; block(c, e, m, [-b + .06, b - .06, h, look === 5 ? 1.16 : look === 2 ? 1.7 : 1.46, z0 + q[0], z1 - q[1]], { s: .17, f: q[3], b: q[2], col: col, on: { side: panes(.07, .9, .12, .84, 2), back: [[.1, .12, .9, .86, GL]], front: [[.05, .08, .95, .9, GLL]] } }); if (look === 2) block(c, e, m, [-b + .35, b - .35, 1.7, 1.76, z0 + .5, z1 - L * .42], { col: "#454b57" }); }
	}
	function bus(c, e, m, L, W, col, o) {
		o = o || {}; var b = W / 2, z0 = -L / 2, z1 = L / 2, top = o.h || 2.75, n = Math.max(3, Math.round(L / 1.45)), side = panes(.04, .9, .5, .82, n), rim = tone(col, .62), dk = o.stripe || "#23262e"; side.push([0, .2, 1, .25, dk], [0, .34, 1, .38, dk], [.91, .1, .985, .84, GLL]); if (o.two) side = panes(.04, .86, .28, .46, n).concat(panes(.03, .97, .64, .86, n), [[0, .52, 1, .56, "#f6e3b0"], [.88, .05, .97, .47, GLL]]);
		block(c, e, m, [-b * .94, b * .94, .12, .42, z0 + .15, z1 - .15], { col: "#20232b" });
		var back = [[.16, .52, .84, .84, GL], [.03, .18, .14, .34, o.brake ? "#ff3b30" : "#b3202a", o.brake], [.86, .18, .97, .34, o.brake ? "#ff3b30" : "#b3202a", o.brake], [.03, .37, .1, .44, "#ffb020"], [.9, .37, .97, .44, "#ffb020"], [.38, .17, .62, .25, "#f4f4ee"], [0, .04, 1, .1, "#3a3f49"]]; if (o.two) back = [[.14, .64, .86, .88, GL], [.2, .28, .8, .46, GL], [.03, .1, .14, .2, o.brake ? "#ff3b30" : "#b3202a", o.brake], [.86, .1, .97, .2, o.brake ? "#ff3b30" : "#b3202a", o.brake], [.3, .51, .7, .59, "#1d2027"]];
		block(c, e, m, [-b, b, .34, top, z0, z1], { s: .07, f: .1, b: .05, col: col, top: o.roof || tone(col, 1.16), on: { side: side, back: back, front: o.two ? [[.06, .16, .94, .46, GLL], [.06, .62, .94, .88, GLL], [.25, .5, .75, .58, "#ffd34d", 1]] : [[.06, .38, .94, .8, GLL], [.05, .12, .2, .24, "#fff6d2", 1], [.8, .12, .95, .24, "#fff6d2", 1], [.22, .85, .78, .95, "#1d2027"]] } });
		[z0 + L * .24, z1 - L * .2].forEach(function (z) { wheel(c, e, m, -b, z, .46); wheel(c, e, m, b, z, .46); }); void rim;
		block(c, e, m, [-b * .5, b * .5, top, top + .16, z0 + L * .2, z0 + L * .42], { s: .08, f: .08, b: .08, col: o.hat || tone(col, .86) }); block(c, e, m, [-b * .5, b * .5, top, top + .16, z0 + L * .6, z0 + L * .82], { s: .08, f: .08, b: .08, col: o.hat || tone(col, .86) });
	}
	/* the player's vehicles */
	function mine(c, e, m, V, col, o) {
		o = o || {}; var L = V.len, W = V.wid, b = W / 2, z0 = -L / 2, z1 = L / 2, id = V.id, brk = o.brake, lampB = [[.03, .3, .16, .55, brk ? "#ff3b30" : "#b3202a", brk], [.84, .3, .97, .55, brk ? "#ff3b30" : "#b3202a", brk]];
		if (id === "bus") bus(c, e, m, L, W, col, { brake: brk }); else if (id === "city") bus(c, e, m, L, W, col, { brake: brk, h: 2.85, stripe: "#ffffff", roof: "#f4f7fb" }); else if (id === "double") bus(c, e, m, L, W, col, { brake: brk, h: 4.1, two: 1, roof: "#f3e9df" });
		else if (id === "rocket") { bus(c, e, m, L, W, col, { brake: brk, h: 2.6, stripe: "#ff5a36", roof: "#9fb4d6", hat: "#ff5a36" }); [-1, 1].forEach(function (q) { block(c, e, m, [q * b - .1, q * b + .1, 1.6, 3.4, z0 + .1, z0 + 1.5], { f: 1.1, col: "#ff5a36" }); block(c, e, m, [q * .55 - .3, q * .55 + .3, .7, 1.3, z0 - .5, z0], { col: "#4a5162", on: { back: [[.15, .15, .85, .85, o.gas ? "#ffd34d" : "#22252d", 1]] } }); }); }
		else if (id === "bean") { car(c, e, m, L, W, col, 0, { brake: brk }); block(c, e, m, [-.12, .12, .84, .87, z1 - .8, z1 - .14], { col: "#ffffff" }); }
		else if (id === "taxi") { car(c, e, m, L, W, col, 1, { brake: brk }); block(c, e, m, [-.34, .34, 1.46, 1.72, -.35, .05], { s: .05, col: "#1d2027", on: { back: [[.08, .2, .92, .8, "#ffe27a", 1]], front: [[.08, .2, .92, .8, "#ffe27a", 1]] } }); }
		else if (id === "van") { car(c, e, m, L, W, col, 4, { brake: brk }); [-1, 1].forEach(function (q) { block(c, e, m, [q * .62 - .04, q * .62 + .04, 1.95, 2.08, z0 + .5, z1 - 1.9], { col: "#e8ebf0" }); }); }
		else if (id === "pickup") { car(c, e, m, L, W, col, 3, { brake: brk }); block(c, e, m, [-b + .22, b - .22, .96, 1.42, z0 + .25, z0 + 1.3], { s: .08, f: .08, b: .08, col: "#d9a441" }); }
		else if (id === "ice") { block(c, e, m, [-b * .92, b * .92, .12, .42, z0 + .1, z1 - .1], { col: "#20232b" }); block(c, e, m, [-b, b, .32, 1, z0, z1], { f: .1, b: .04, s: .03, col: col, on: { back: lampB, front: [[.05, .4, .22, .75, "#fff6d2", 1], [.78, .4, .95, .75, "#fff6d2", 1]], side: [[0, .1, 1, .3, "#ffffff"]] } }); [z0 + L * .2, z1 - L * .18].forEach(function (z) { wheel(c, e, m, -b, z, .36); wheel(c, e, m, b, z, .36); }); block(c, e, m, [-b + .05, b - .05, 1, 2.45, z0 + .04, z1 - .95], { s: .08, f: .35, b: .04, col: "#fff7ee", top: col, on: { side: [[.12, .3, .62, .78, "#8fd3e8"], [.1, .78, .64, .9, col], [.78, .25, .97, .8, GLL]], back: [[.2, .35, .8, .8, GL]], front: [[.06, .1, .94, .8, GLL]] } }); [[.42, 2.45, 2.95, "#e3a765", .02], [.52, 2.95, 3.35, "#fff3e0", .12], [.34, 3.35, 3.65, "#ff8fb8", .18]].forEach(function (q) { block(c, e, m, [-q[0] + (q[4] === .02 ? .18 : 0), q[0] - (q[4] === .02 ? .18 : 0), q[1], q[2], -.2 - q[0], -.2 + q[0]], { s: q[4], f: q[4], b: q[4], col: q[3] }); }); }
		else if (id === "monster") { [z0 + L * .2, z1 - L * .2].forEach(function (z) { block(c, e, m, [-b, -b + .62, 0, 1.25, z - .62, z + .62], { f: .22, b: .22, col: "#23262e" }); block(c, e, m, [b - .62, b, 0, 1.25, z - .62, z + .62], { f: .22, b: .22, col: "#23262e" }); wheel(c, e, m, -b, z, .64); wheel(c, e, m, b, z, .64); }); var up = { x: m.x, z: m.z, sn: m.sn, cs: m.cs, y: .72 }; car(c, e, up, L * .94, W * .74, col, 2, { brake: brk }); block(c, e, up, [-b * .62, b * .62, 1.76, 1.94, .2, .5], { col: "#23262e", on: { front: panes(.04, .96, .15, .85, 4, "#fff2b8") } }); }
		else if (id === "fire") { block(c, e, m, [-b * .92, b * .92, .12, .45, z0 + .1, z1 - .1], { col: "#20232b" }); block(c, e, m, [-b, b, .4, 2.35, z0, z1 - 2.5], { s: .04, b: .03, col: col, on: { side: [[0, .22, 1, .34, "#ffffff"], [.06, .42, .46, .9, "#c9ced8"], [.52, .42, .94, .9, "#c9ced8"]], back: [[.16, .3, .84, .88, "#c9ced8"]].concat(lampB) } }); block(c, e, m, [-b, b, .4, 2.55, z1 - 2.45, z1], { s: .07, f: .22, b: .02, col: col, on: { side: [[.1, .5, .46, .88, GL], [.54, .5, .92, .88, GLL], [0, .2, 1, .3, "#ffffff"]], front: [[.06, .42, .94, .86, GLL], [.05, .1, .2, .24, "#fff6d2", 1], [.8, .1, .95, .24, "#fff6d2", 1]] } }); [z0 + L * .22, z1 - L * .15].forEach(function (z) { wheel(c, e, m, -b, z, .5); wheel(c, e, m, b, z, .5); }); [-1, 1].forEach(function (q) { block(c, e, m, [q * .38 - .05, q * .38 + .05, 2.45, 2.62, z0 + .1, z1 - 1], { col: "#eceff4" }); }); for (var i = 0; i < 8; i++) block(c, e, m, [-.38, .38, 2.5, 2.56, z0 + .4 + i * (L - 1.9) / 8, z0 + .5 + i * (L - 1.9) / 8], { col: "#eceff4" }); var bl = Math.sin((o.t || 0) * 9) > 0; block(c, e, m, [-.75, -.1, 2.55, 2.78, z1 - 1.2, z1 - .85], { col: bl ? "#4aa3ff" : "#2456a8" }); block(c, e, m, [.1, .75, 2.55, 2.78, z1 - 1.2, z1 - .85], { col: bl ? "#2456a8" : "#4aa3ff" }); }
		else if (id === "limo") { block(c, e, m, [-b * .92, b * .92, .12, .4, z0 + .1, z1 - .1], { col: "#15171c" }); block(c, e, m, [-b, b, .28, .86, z0, z1], { s: .05, f: .12, b: .08, col: col, on: { back: lampB, front: [[.05, .45, .25, .8, "#fff6d2", 1], [.75, .45, .95, .8, "#fff6d2", 1], [.32, .2, .68, .7, "#c9ced8"]], side: [[0, .5, 1, .56, "#e7c873"]] } }); [z0 + L * .15, z1 - L * .13].forEach(function (z) { wheel(c, e, m, -b, z, .34); wheel(c, e, m, b, z, .34); }); block(c, e, m, [-b + .06, b - .06, .86, 1.45, z0 + 1, z1 - 1.5], { s: .16, f: .55, b: .45, col: col, on: { side: panes(.03, .97, .14, .84, 6), back: [[.1, .12, .9, .88, GL]], front: [[.05, .08, .95, .9, GLL]] } }); block(c, e, m, [-.28, .28, 1.45, 1.5, -.9, -.1], { col: "#e7c873" }); }
		else car(c, e, m, L, W, col, 1, { brake: brk });
	}

	/* ---------- scenery ---------- */
	function ball(c, e, x, y, z, r, col) { var q = e.pt(x, y, z); if (!q) return; var R = r * q[2]; if (R < .6) return; var g = c.createRadialGradient(q[0] - R * .35, q[1] - R * .45, R * .1, q[0], q[1], R); g.addColorStop(0, tone(col, 1.28)); g.addColorStop(.55, col); g.addColorStop(1, tone(col, .68)); c.fillStyle = g; c.beginPath(); c.arc(q[0], q[1], R, 0, TAU); c.fill(); }
	function post(c, e, x, z, y0, y1, w, col) { var a = e.pt(x, y0, z), b = e.pt(x, y1, z); if (!a || !b) return; c.strokeStyle = col; c.lineWidth = Math.max(1, w * a[2]); c.lineCap = "butt"; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
	function cone3(c, e, x, z, y0, y1, r, col) { var a = e.pt(x, y0, z), b = e.pt(x, y1, z); if (!a || !b) return; var R = r * a[2], g = c.createLinearGradient(a[0] - R, 0, a[0] + R, 0); g.addColorStop(0, tone(col, 1.15)); g.addColorStop(.5, col); g.addColorStop(1, tone(col, .62)); c.fillStyle = g; c.beginPath(); c.moveTo(a[0] - R, a[1]); c.quadraticCurveTo(a[0], a[1] + R * .5 * e.sp, a[0] + R, a[1]); c.lineTo(b[0] + R * .06, b[1]); c.lineTo(b[0] - R * .06, b[1]); c.closePath(); c.fill(); }
	function tree(c, e, d, th) {
		var k = th[8], x = d.x, z = d.z, s = d.k, g = th[7]; if (k === "pine" || k === "snow") { post(c, e, x, z, 0, 1.2 * s, .32 * s, "#7a5539"); [[.9, 2.9, 1.5], [2, 4, 1.15], [3.1, 5.1, .8]].forEach(function (q, i) { cone3(c, e, x, z, q[0] * s, q[1] * s, q[2] * s, k === "snow" ? i === 2 ? "#f4f9ff" : i ? "#a9cabf" : g : g); }); }
		else if (k === "palm") { post(c, e, x, z, 0, 4 * s, .28 * s, "#a67c52"); var t = e.pt(x, 4 * s, z); if (t) { c.strokeStyle = g; c.lineCap = "round"; for (var i = 0; i < 7; i++) { var a = i / 7 * TAU + d.k, r = 1.7 * s * t[2]; c.lineWidth = Math.max(1, .3 * s * t[2]); c.beginPath(); c.moveTo(t[0], t[1]); c.quadraticCurveTo(t[0] + Math.cos(a) * r * .7, t[1] + Math.sin(a) * r * .28 - r * .45, t[0] + Math.cos(a) * r, t[1] + Math.sin(a) * r * .45 + r * .12); c.stroke(); } } }
		else if (k === "cactus") { post(c, e, x, z, 0, 2.6 * s, .6 * s, g); post(c, e, x - .7 * s * e.cyw, z + .7 * s * e.sy, 1.1 * s, 2 * s, .34 * s, g); post(c, e, x + .7 * s * e.cyw, z - .7 * s * e.sy, .8 * s, 1.7 * s, .34 * s, tone(g, .85)); ball(c, e, x, 2.6 * s, z, .3 * s, g); }
		else { post(c, e, x, z, 0, 1.6 * s, .34 * s, "#8a6242"); ball(c, e, x - .6 * s * e.cyw, 2.3 * s, z + .6 * s * e.sy, 1.05 * s, tone(g, .9)); ball(c, e, x + .6 * s * e.cyw, 2.4 * s, z - .6 * s * e.sy, 1.05 * s, g); ball(c, e, x, 3.2 * s, z, 1.15 * s, tone(g, 1.08)); }
	}
	function house(c, e, d, th, night) {
		var w = d.w / 2, l = d.l / 2, h = d.h, col = th[6][d.c % th[6].length], win = night ? "#ffd97a" : "#6d8fa8", n = Math.max(2, Math.round(d.l / 2.6)), on = [], i; for (i = 0; i < Math.max(1, Math.floor(h / 2.6)); i++) panes(.05, .95, (i * 2.6 + 1) / h, (i * 2.6 + 2.1) / h, n, win, .42).forEach(function (p) { p[5] = night; on.push(p); }); if (d.shop) on = on.filter(function (p) { return p[1] > 2.4 / h; }).concat([[.06, .1 / h, .94, 2 / h, night ? "#ffe9a8" : "#a8cfe0", night], [.03, 2.1 / h, .97, 2.7 / h, ["#d6455d", "#2f8f83", "#3f6fd1", "#e08a2e"][d.c % 4]]]);
		block(c, e, d, [-w, w, 0, h, -l, l], { col: col, on: { side: on, back: on.slice(0, 4), front: on.slice(0, 4) }, top: th[8] === "snow" ? "#f5f9fd" : tone(col, .75) }); if (!d.flat) { var rf = th[8] === "snow" ? "#eef4fa" : ["#a8503f", "#6f7c8f", "#8c5a3c"][d.c % 3]; block(c, e, d, [-w - .35, w + .35, h, h + 1.9, -l - .35, l + .35], { s: w * .92, f: .4, b: .4, col: rf }); }
	}
	function cone(c, e, x, z) { block(c, e, { x: x, z: z, sn: 0, cs: 1 }, [-.24, .24, 0, .06, -.24, .24], { col: "#d9480f" }); cone3(c, e, x, z, .05, .74, .2, "#ff7a1a"); var a = e.pt(x, .34, z); if (a) { c.fillStyle = "#fff"; c.beginPath(); c.ellipse(a[0], a[1], .125 * a[2], .07 * a[2], 0, 0, TAU); c.fill(); } }
	/* a small person for devices without avatars */
	function folk(c, x, y, s, k) { var cs = ["#e5484d", "#3b7dd8", "#2f9e8f", "#f2b705", "#8b5cf6", "#ff8c42"], sk = ["#f4c9a3", "#c98d5e", "#8a5a3b", "#ffdcc0"], h = ["#3b2a20", "#e0b050", "#7a3b1e", "#1d1d22"]; c.fillStyle = ["#33415c", "#5b4636", "#3f4552"][k % 3]; c.fillRect(x - s * .1, y - s * .36, s * .085, s * .36); c.fillRect(x + s * .015, y - s * .36, s * .085, s * .36); c.fillStyle = cs[k % 6]; c.beginPath(); c.ellipse(x, y - s * .5, s * .15, s * .21, 0, 0, TAU); c.fill(); c.fillStyle = h[(k * 3) % 4]; c.beginPath(); c.arc(x, y - s * .84, s * .15, 0, TAU); c.fill(); c.fillStyle = sk[(k * 7) % 4]; c.beginPath(); c.arc(x, y - s * .81, s * .125, 0, TAU); c.fill(); c.fillStyle = "#222"; c.beginPath(); c.arc(x - s * .045, y - s * .82, s * .016, 0, TAU); c.arc(x + s * .045, y - s * .82, s * .016, 0, TAU); c.fill(); }
	function face(c, x, y, r, m) { c.fillStyle = m > .7 ? "#ffd43b" : m > .4 ? "#ffb84d" : "#ff8a65"; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.strokeStyle = "rgba(90,50,0,.35)"; c.lineWidth = r * .1; c.stroke(); c.fillStyle = "#3b2a10"; c.beginPath(); c.arc(x - r * .34, y - r * .18, r * .12, 0, TAU); c.arc(x + r * .34, y - r * .18, r * .12, 0, TAU); c.fill(); c.strokeStyle = "#3b2a10"; c.lineWidth = r * .15; c.lineCap = "round"; c.beginPath(); var q = (m - .45) * .9 * r; c.moveTo(x - r * .42, y + r * .32 - q * .3); c.quadraticCurveTo(x, y + r * .32 + q, x + r * .42, y + r * .32 - q * .3); c.stroke(); }

	/* ---------- one level: where trees, houses and lamps stand ---------- */
	function decor(L) {
		var r = P.rng(L.seed * 97 + 5), l = [], i, k, u, s; function put(o) { o.sn = Math.sin(o.h || 0); o.cs = Math.cos(o.h || 0); l.push(o); }
		if (L.kind === "ride") { var R = L.road, town = [0, 1, 3, 4, 7].indexOf(L.ch) >= 0; for (s = -10; s < R.len + 30; s += 5) [-1, 1].forEach(function (q) { var nearStop = q > 0 && L.stops.some(function (o) { return Math.abs(o.s - s) < o.a + 3; }); u = R.at(s, q * (9.6 + r() * .8)); if (Math.round(s / 5) % 6 === (q > 0 ? 0 : 3)) { u = R.at(s, q * 7.5); put({ t: "lamp", x: u.x, z: u.z, h: u.h + (q > 0 ? Math.PI : 0), s: s }); } else if (!nearStop && r() < .3) put({ t: "tree", x: u.x, z: u.z, k: .8 + r() * .5, s: s }); else if (!nearStop && r() < .12) put({ t: "bush", x: u.x, z: u.z, k: .5 + r() * .3, s: s }); if (Math.round(s / 5) % 3 === 0 && r() < (town ? .85 : .3)) { var w = 7 + r() * 4, tall = town && r() < .5; u = R.at(s, q * (14 + w / 2 + r() * 2)); put({ t: "house", x: u.x, z: u.z, h: u.h, w: w, l: 9 + r() * 4, h1: 0, hh: tall ? 5.4 + Math.floor(r() * 3) * 2.6 : 3.4 + r() * 2, c: Math.floor(r() * 12), flat: tall, shop: tall || r() < .3, s: s }); } else if (r() < .4) { u = R.at(s, q * (17 + r() * 16)); put({ t: "tree", x: u.x, z: u.z, k: 1 + r() * .7, s: s }); } }); }
		else { var A = L.area; for (i = 0; i < 26; i++) { k = i % 4; var a = r(), d = 2.6 + r() * 4; u = k === 0 ? [A.x0 - d, A.z0 + a * (A.z1 - A.z0)] : k === 1 ? [A.x1 + d, A.z0 + a * (A.z1 - A.z0)] : k === 2 ? [A.x0 + a * (A.x1 - A.x0), A.z1 + d] : [A.x0 + a * (A.x1 - A.x0), A.z0 - d]; put({ t: r() < .7 ? "tree" : "bush", x: u[0], z: u[1], k: .75 + r() * .4 }); } for (i = 0; i < 6; i++) { k = i % 2 ? 1 : -1; var wl = 8 + r() * 4; put({ t: "house", x: k > 0 ? A.x1 + 14 : A.x0 - 14, z: A.z0 + (i + .5) / 6 * (A.z1 - A.z0) * 1.3, h: 0, w: 8, l: wl, hh: 3.4 + r() * 3, c: Math.floor(r() * 12), shop: r() < .5 }); } put({ t: "house", x: (A.x0 + A.x1) / 2, z: A.z1 + 15, h: Math.PI / 2, w: 8, l: 12, hh: 5, c: 3, shop: 1 }); }
		l.forEach(function (o) { if (o.t === "house") o.h = o.hh; }); return l;
	}

	function make() {
		var e = new Eye(), D = null, lastL = null, walkers = [], sparks = [], shake = 0, T = 0, mark = 0, trail = [];
		function reset(G) { lastL = G.L; D = decor(G.L); walkers = []; sparks = []; trail = []; shake = 0; e.ready = 0; }
		function event(v, G) {
			if (v.t === "hit") shake = .45; if (v.t === "on" || v.t === "off") walkers.push({ on: v.t === "on", t: 0, k: mark++ }); var b = G.b || { x: G.x, z: G.z }; function pop(s, col, y) { sparks.push({ x: b.x, y: y || 3, z: b.z, w: s, c: col, t: 0, dx: Math.random() - .5 }); }
			if (v.t === "off") pop("+" + v.k, "#2f9e44"); if (v.t === "coin") pop("+2", "#e09c00", 2); if (v.t === "tip") pop("Happy! +3", "#2f9e44", 3.4); if (v.t === "hump") pop("Ouch! Slower", "#d9480f"); if (v.t === "hit") pop({ red: "Red light!", zebra: "Let them cross!" }[v.why] || "Bump!", "#e03131"); if (v.t === "done") for (var i = 0; i < 34; i++) sparks.push({ x: b.x, y: 2, z: b.z, c: CARC[i % 9], t: 0, vx: (Math.random() - .5) * 9, vy: 5 + Math.random() * 6, vz: (Math.random() - .5) * 9 });
		}
		function camera(W, H, G, o, dt) {
			var V = G.V, b = G.b || P.body(V, G.x, G.z, G.h), ride = G.L.kind === "ride", tall = H > W, low = o.low || 0, yaw, pitch, dist, tx = b.x, tz = b.z, hh = H - low * (tall ? .62 : .12);
			e.f = tall ? Math.min(W * 1.18, H * .74) : Math.min(H * 1.02, W * .62); e.cx = W / 2 + (shake > 0 && !o.calm ? Math.sin(T * 70) * shake * 14 : 0); e.cy = hh * .54;
			if (ride) { yaw = G.h; if (G.L.road) { var a = G.L.road.at(G.s + 9, 0).h; yaw = G.h + cl(ang(a - G.h), -.5, .5) * .6; } pitch = o.cam ? 1.02 : tall ? .5 : .44; dist = (o.cam ? 20 : 11.5) + V.len * (o.cam ? 1.15 : .95); tx += Math.sin(yaw) * (o.cam ? 5 : 3.5); tz += Math.cos(yaw) * (o.cam ? 5 : 3.5); }
			else { var y = G.L.bay; yaw = o.cam ? 0 : G.h; pitch = o.cam ? 1.5 : .98; var d = Math.hypot(y.x - b.x, y.z - b.z), m = cl(.42 * 14 / Math.max(14, d), .15, .42); tx += (y.x - b.x) * m; tz += (y.z - b.z) * m; dist = (tall ? 16 : 14) + V.len * 1.35 + Math.min(10, d * .42) + (o.cam ? 4 : 0); if (!o.cam && Math.abs(ang(G.h - y.h)) > 2) yaw = G.h; }
			if (!e.ready || o.still) { e.yaw = yaw; e.pitch = pitch; e.d = dist; e.tx = tx; e.tz = tz; e.ready = 1; } var k = Math.min(1, dt * (ride ? 4.2 : 1.7)), q = Math.min(1, dt * 7); e.yaw += ang(yaw - e.yaw) * k; e.pitch += (pitch - e.pitch) * Math.min(1, dt * 4); e.d += (dist - e.d) * Math.min(1, dt * 2); e.tx += (tx - e.tx) * q; e.tz += (tz - e.tz) * q; e.ty = ride ? 1.2 : .6;
			e.x = e.tx - Math.sin(e.yaw) * Math.cos(e.pitch) * e.d; e.z = e.tz - Math.cos(e.yaw) * Math.cos(e.pitch) * e.d; e.y = e.ty + Math.sin(e.pitch) * e.d; e.set();
		}
		function draw(c, W, H, G, o) {
			o = o || {}; var L = G.L, th = THEME[L.ch], dt = o.dt || 0, ride = L.kind === "ride", night = L.dark, V = G.V, b = G.b || P.body(V, G.x, G.z, G.h), i; if (L !== lastL) reset(G); T += dt; shake = Math.max(0, shake - dt); camera(W, H, G, o, dt); c.save(); c.lineJoin = "round";
			function quad(pts, col) { if (flat(c, e, pts)) { c.fillStyle = col; c.fill(); } } function rect(y, du0, du1, dw0, dw1, col, h) { quad([[du0, dw0], [du1, dw0], [du1, dw1], [du0, dw1]].map(function (k) { return [y.x + y.sn * k[0] + y.cs * k[1], h || .02, y.z + y.cs * k[0] - y.sn * k[1]]; }), col); }
			/* sky and the land */
			var hz = e.cy - e.f * Math.tan(e.pitch), sky = [night && L.ch !== 7 ? "#20305e" : th[4], night && L.ch !== 7 ? "#6b6fae" : th[5]]; if (hz > 0) { var g = c.createLinearGradient(0, Math.min(0, hz - H * .3), 0, hz); g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]); c.fillStyle = g; c.fillRect(0, 0, W, hz + 1); hills(c, W, hz, th, e.yaw); } g = c.createLinearGradient(0, Math.max(0, hz), 0, H); g.addColorStop(0, tone(th[0], 1.12)); g.addColorStop(.35, th[0]); g.addColorStop(1, th[1]); c.fillStyle = g; c.fillRect(0, Math.max(0, hz), W, H);
			var solid = [], s0, s1; function add(x, z, fn, more) { var q = e.to(x, 0, z); if (q[2] > -8 && q[2] < 150) solid.push([q[2] + (more || 0), fn]); }
			function shadow(y, a, w) { c.globalAlpha = night ? .18 : .24; rect(y, -a - .1, a + .25, -w - .32, w + .12, "#10131c", .03); c.globalAlpha = 1; }
			if (ride) { s0 = Math.max(-16, G.s - 26); s1 = Math.min(L.road.len + 20, G.s + 135); road(c, G, L, th, s0, s1, quad); } else lot(c, G, L, th, quad, rect);
			/* the bays */
			function bay(y, ok, col, t) { var a = y.a, w = y.b, n = Math.max(3, Math.round(a * 2 / 1.5)), k; col = ok ? "#37b24d" : col; c.globalAlpha = .28; rect(y, -a, a, -w, w, col); c.globalAlpha = .75; for (k = 0; k < n; k++) { var z = -a + k * 2 * a / n, d = a / n; quad([[z, -w], [z + d, -w], [Math.min(a, z + d * 2), w], [Math.min(a, z + d), w]].map(function (q) { return [y.x + y.sn * q[0] + y.cs * q[1], .025, y.z + y.cs * q[0] - y.sn * q[1]]; }), col); } c.globalAlpha = 1; [[-a, a, -w, -w + .16], [-a, a, w - .16, w], [-a, -a + .16, -w, w], [a - .16, a, -w, w]].forEach(function (q) { rect(y, q[0], q[1], q[2], q[3], "#ffffff", .03); }); if (t) { var m = Math.min(w * .7, 1); c.globalAlpha = .95; quad([[a * .62, 0], [a * .62 - m, m], [a * .62 - m, m * .35], [-a * .5, m * .35], [-a * .5, -m * .35], [a * .62 - m, -m * .35], [a * .62 - m, -m]].map(function (q) { return [y.x + y.sn * q[0] + y.cs * q[1], .035, y.z + y.cs * q[0] - y.sn * q[1]]; }), "#ffffff"); c.globalAlpha = 1; } }
			if (ride) L.stops.forEach(function (q, k) { if (k >= G.i && q.s > s0 && q.s < s1) bay(q.bay, k === G.i && G.ok, q.fuel ? "#1c7ed6" : "#ff8a1f"); }); else bay(L.bay, G.ok, "#ff8a1f", 1);
			/* tyre marks of reversing and turning in a parking level, shadows */
			if (o.way) { c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = 3; c.setLineDash([9, 9]); c.beginPath(); var up = 1; o.way.forEach(function (q) { var p = e.pt(q[0], .04, q[1]); if (!p) { up = 1; return; } if (up) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); up = 0; }); c.stroke(); c.setLineDash([]); }
			L.boxes.forEach(function (q) { if (ride && (q.s < s0 || q.s > s1) || q.edge) return; if (q.t === "car") { shadow(q, q.a, q.b); add(q.x, q.z, function () { car(c, e, q, q.a * 2, q.b * 2, CARC[q.col], q.look); }); } else if (q.t === "cone") add(q.x, q.z, function () { cone(c, e, q.x, q.z); }); else if (q.t === "works") add(q.x, q.z, function () { block(c, e, q, [-q.b, q.b, 0, .12, -q.a, q.a], { col: "#7a5a3a" }); [-1, 1].forEach(function (k) { block(c, e, q, [-q.b, q.b, .45, .85, k * q.a - .06, k * q.a + .06], { col: "#ffffff", on: { back: panes(0, 1, 0, 1, 5, "#e03131", 1), front: panes(0, 1, 0, 1, 5, "#e03131", 1) } }); }); block(c, e, q, [-.7, .7, .12, 1, -1, 1], { s: .5, f: .6, b: .6, col: "#b98a55" }); }); else if (q.t === "wall") add(q.x, q.z, function () { block(c, e, q, [-q.b, q.b, 0, 1.15, -q.a, q.a], { col: "#e9e2d6", top: "#b5533c" }); }); else if (q.t === "hedge" || q.t === "block") add(q.x, q.z, function () { block(c, e, q, [-q.b, q.b, 0, q.t === "block" ? .5 : .95, -q.a, q.a], { s: .1, f: .1, b: .1, col: q.t === "block" ? th[0] : th[7], top: q.t === "block" ? tone(th[0], 1.06) : tone(th[7], 1.14) }); }, q.t === "block" ? 6 : 0); else if (q.t === "pot") add(q.x, q.z, function () { block(c, e, q, [-.5, .5, 0, .55, -.5, .5], { s: -.06, col: "#c0714f" }); ball(c, e, q.x, .95, q.z, .55, th[7]); }); else if (q.t === "curb") rect(q, -q.a, q.a, -q.b, q.b, "#e9ecef", .05); });
			/* trees, houses, lamps */
			D.forEach(function (d) { if (ride && (d.s < s0 || d.s > s1)) return; if (d.t === "house") add(d.x, d.z, function () { house(c, e, d, th, night); }, 3); else add(d.x, d.z, function () { if (d.t === "tree") tree(c, e, d, th); else if (d.t === "bush") ball(c, e, d.x, d.k * .7, d.z, d.k, tone(th[7], .95)); else { post(c, e, d.x, d.z, 0, 5, .14, "#5b6472"); var p = at(d, 1.3, 5, 0), q = e.pt(d.x, 5, d.z), z = e.pt(p[0], 5, p[2]); if (q && z) { c.strokeStyle = "#5b6472"; c.lineWidth = Math.max(1, .1 * q[2]); c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(z[0], z[1]); c.stroke(); c.fillStyle = night ? "#ffe9a0" : "#e9edf2"; c.beginPath(); c.ellipse(z[0], z[1], .3 * z[2], .12 * z[2], 0, 0, TAU); c.fill(); } } }); });
			if (ride) { G.cars.forEach(function (q) { if (q.off || q.s < s0 || q.s > s1) return; shadow(q.b, q.b.a, q.b.b); add(q.b.x, q.b.z, function () { car(c, e, q.b, 4.4, 1.84, CARC[q.col], q.look, { brake: q.now < q.v * .8 }); }); }); rides(c, G, L, o, s0, s1, add, night); }
			/* the vehicle */
			shadow(b, b.a, b.b); var ring = e.pt(b.x, .05, b.z); void ring; add(b.x, b.z, function () { if (G.safe > 0 && G.hits && Math.sin(T * 26) > .4) c.globalAlpha = .55; mine(c, e, { x: b.x, z: b.z, sn: b.sn, cs: b.cs, y: o.calm ? 0 : Math.abs(G.v) > .3 ? Math.sin(T * 19) * .012 : Math.sin(T * 30) * .005 }, V, o.col || V.col, { brake: G.br || Math.abs(G.v) < .05, gas: G.gas, t: T }); c.globalAlpha = 1; if (G.v < -.05) { /* reversing lamps */ [-1, 1].forEach(function (k) { var w = at(b, k * b.b * .55, .7, -b.a - .03), q = e.pt(w[0], w[1], w[2]); if (q) { c.fillStyle = "#fffbe6"; c.beginPath(); c.arc(q[0], q[1], .11 * q[2], 0, TAU); c.fill(); } }); } });
			solid.sort(function (p, q) { return q[0] - p[0]; }); solid.forEach(function (q) { q[1](); });
			/* weather and night */
			if (night) { c.globalCompositeOperation = "multiply"; c.fillStyle = "#6670a8"; c.fillRect(0, 0, W, H); c.globalCompositeOperation = "lighter"; beam(c, b, 17, 5); if (ride) { G.cars.forEach(function (q) { if (!q.off && q.s > s0 && q.s < s1) beam(c, q.b, 9, 2.6, .5); }); } D.forEach(function (d) { if (d.t !== "lamp" || d.s < s0 || d.s > s1) return; var p = at(d, 1.3, 0, 0), q = e.pt(p[0], .1, p[2]); if (!q || q[3] > 90) return; var R = 4.2 * q[2], g1 = c.createRadialGradient(q[0], q[1], 0, q[0], q[1], R); g1.addColorStop(0, "rgba(255,214,130,.34)"); g1.addColorStop(1, "rgba(255,214,130,0)"); c.save(); c.translate(0, q[1]); c.scale(1, .5); c.translate(0, -q[1]); c.fillStyle = g1; c.beginPath(); c.arc(q[0], q[1], R, 0, TAU); c.fill(); c.restore(); }); c.globalCompositeOperation = "source-over"; }
			if (!o.calm && (L.wet || L.ch === 5)) { var snow = L.ch === 5; c.strokeStyle = "rgba(220,235,255,.55)"; c.fillStyle = "rgba(255,255,255,.9)"; c.lineWidth = 1.4; for (i = 0; i < 70; i++) { var xx = (i * 97.3 + (snow ? Math.sin(T + i) * 18 : T * 60)) % W, yy = (i * 53.7 + T * (snow ? 70 : 900) * (1 + i % 5 * .12)) % H; c.beginPath(); if (snow) { c.arc(xx, yy, 1.2 + i % 3 * .8, 0, TAU); c.fill(); } else { c.moveTo(xx, yy); c.lineTo(xx - 3, yy + 15); c.stroke(); } } }
			over(c, G, L, o, W, H, b); float(c, dt, W); c.restore();
		}
		function hills(c, W, hz, th, yaw) { c.fillStyle = tone(th[7], 1.5); var i, k; for (k = 0; k < 2; k++) { c.fillStyle = tone(th[7], k ? 1.32 : 1.55); c.beginPath(); c.moveTo(0, hz + 1); for (i = 0; i <= 24; i++) { var a = yaw * 3 + i / 24 * 2.2 + k * 5; c.lineTo(i / 24 * W, hz - (Math.sin(a * 2.1) + Math.sin(a * 3.7 + 1) * .6 + 1.7) * (k ? 7 : 12) * Math.min(1, W / 600 + .4)); } c.lineTo(W, hz + 1); c.fill(); } }
		function road(c, G, L, th, s0, s1, quad) {
			var R = L.road, st = 5, a, x = Math.floor(s0 / st) * st; function strip(d0, d1, col, from, to, h) { var p = R.at(from, d0), q = R.at(from, d1), r = R.at(to, d1), z = R.at(to, d0); quad([[p.x, h || 0, p.z], [q.x, h || 0, q.z], [r.x, h || 0, r.z], [z.x, h || 0, z.z]], col); } function run(d0, d1, col, h, f) { for (a = x; a < s1; a += st) if (!f || f(a)) strip(d0, d1, typeof col === "string" ? col : col[Math.round(a / st) & 1], Math.max(a, -16), a + st + .06, h); }
			run(-46, -9.2, [th[0], th[1]]); run(9.2, 46, [th[0], th[1]]); run(-9.2, 9.2, [th[2], tone(th[2], .97)]); run(-KERB - .2, KERB + .2, "#eef0f2"); run(-KERB, KERB, th[3]); run(-KERB, -KERB + 2.9, tone(th[3], .94)); run(KERB - 2.9, KERB, tone(th[3], .94)); run(-3.58, -3.46, "rgba(255,255,255,.75)", 0, function (a) { return (a / st & 1) === 0; }); run(3.46, 3.58, "rgba(255,255,255,.75)", 0, function (a) { return (a / st & 1) === 0; }); run(-.09, .09, "#ffd43b");
			L.humps.forEach(function (h) { if (h.s > s0 && h.s < s1) { strip(-KERB, KERB, "#3c4049", h.s - .8, h.s + .8, .05); for (a = -6; a < 6.5; a += 2) strip(a, a + 1, "#ffd43b", h.s - .8, h.s + .8, .07); } }); L.cross.forEach(function (h) { if (h.s > s0 && h.s < s1) for (a = -KERB + .4; a < KERB - .5; a += 1.25) strip(a, a + .7, "#f4f6f8", h.s, h.s + 3.2, .02); });
			L.lights.forEach(function (h) { if (h.s < s0 || h.s > s1) return; var u = R.at(h.s, 0); quad([[-60, -4], [-60, 4], [60, 4], [60, -4]].map(function (q) { return [u.x + Math.cos(u.h) * q[0] + Math.sin(u.h) * q[1], .01, u.z - Math.sin(u.h) * q[0] + Math.cos(u.h) * q[1]]; }), th[3]); strip(.2, KERB, "#ffffff", h.s - 5.2, h.s - 4.75, .03); strip(-KERB, -.2, "#ffffff", h.s + 4.75, h.s + 5.2, .03); }); strip(-KERB, KERB, "#e9ecef", R.len - 1, R.len, .03);
			L.coins.forEach(function (q, k) { if (G.got[k] || q.s < s0 || q.s > s1) return; var u = R.at(q.s, q.d), p = e.pt(u.x, .55, u.z), z = e.pt(u.x, 0, u.z); if (!p || p[3] > 75) return; c.fillStyle = "rgba(0,0,0,.2)"; c.beginPath(); c.ellipse(z[0], z[1], .3 * z[2], .12 * z[2], 0, 0, TAU); c.fill(); var w = Math.abs(Math.cos(T * 3 + k)) * .75 + .25, r = .42 * p[2]; c.fillStyle = "#c98700"; c.beginPath(); c.ellipse(p[0] + r * .08, p[1] + r * .06, r * w, r, 0, 0, TAU); c.fill(); c.fillStyle = "#ffd02e"; c.beginPath(); c.ellipse(p[0], p[1], r * w, r, 0, 0, TAU); c.fill(); c.fillStyle = "#fff1a8"; c.beginPath(); c.ellipse(p[0] - r * w * .2, p[1] - r * .2, r * w * .35, r * .42, 0, 0, TAU); c.fill(); });
		}
		function lot(c, G, L, th, quad, rect) {
			var A = L.area, l = L.lines; function r(x0, z0, x1, z1, col, h) { quad([[x0, h || 0, z0], [x1, h || 0, z0], [x1, h || 0, z1], [x0, h || 0, z1]], col); }
			for (var z = Math.floor((A.z0 - 40) / 6) * 6; z < A.z1 + 40; z += 12) r(A.x0 - 50, z, A.x1 + 50, z + 6, th[1]); r(A.x0 - 2.4, A.z0 - 2.4, A.x1 + 2.4, A.z1 + 2.4, th[2]); r(A.x0 - .5, A.z0 - .5, A.x1 + .5, A.z1 + .5, "#eef0f2"); r(A.x0, A.z0, A.x1, A.z1, th[3]);
			if (L.street) { var m = L.flip > 0 ? L.bay.x - L.bay.b - .2 : L.bay.x + L.bay.b + .2; for (z = A.z0; z < A.z1; z += 4) r(m - .07, z, m + .07, Math.min(A.z1, z + 2), "rgba(255,255,255,.7)", .01); var mid = L.flip > 0 ? (A.x0 + m) / 2 : (A.x1 + m) / 2; void mid; }
			if (l) for (var i = -l.n; i <= l.n + 1; i++) { var s = Math.sin(l.a), cs = Math.cos(l.a), zz = (i - .5) * l.step; if (zz < A.z0 - 2 || zz > A.z1 + 2) continue; rect({ x: 0, z: zz, sn: s, cs: cs }, -l.deep / 2, l.deep / 2, -.06, .06, "rgba(255,255,255,.85)", .015); }
		}
		/* people, shelters, traffic lights, petrol pumps: what stands at the road of a ride */
		function rides(c, G, L, o, s0, s1, add, night) {
			var R = L.road, pics = o.people || []; function man(x, z, k, hop, a) { add(x, z, function () { var p = e.pt(x, 0, z); if (!p) return; var s = 1.95 * p[2], y = p[1] - (hop || 0) * p[2], im = pics.length && pics[k % pics.length]; c.globalAlpha = (a == null ? 1 : a) * .25; c.fillStyle = "#000"; c.beginPath(); c.ellipse(p[0], p[1], s * .2, s * .07, 0, 0, TAU); c.fill(); c.globalAlpha = a == null ? 1 : a; if (im) c.drawImage(im, p[0] - s / 2, y - s, s, s); else folk(c, p[0], y, s * .95, k); c.globalAlpha = 1; }); }
			L.stops.forEach(function (q, k) {
				if (q.s < s0 || q.s > s1) return; var u = R.at(q.s + q.a + .7, KERB + .7), m = { x: u.x, z: u.z, sn: Math.sin(u.h), cs: Math.cos(u.h) }; add(u.x, u.z, function () { post(c, e, u.x, u.z, 0, 2.9, .1, "#4b5563"); block(c, e, m, [-.42, .42, 2.1, 2.95, -.05, .05], { col: q.fuel ? "#1c7ed6" : "#ff8a1f", on: { back: [[.1, .1, .9, .9, "#ffffff"], [.22, .24, .78, .76, q.fuel ? "#1c7ed6" : "#ff8a1f"]], front: [[.1, .1, .9, .9, "#ffffff"]] } }); });
				var h = R.at(q.s + .6, KERB + 3.2), hm = { x: h.x, z: h.z, sn: Math.sin(h.h), cs: Math.cos(h.h) }; if (q.fuel) add(h.x, h.z, function () { [-1.3, 1.3].forEach(function (z) { block(c, e, hm, [-.4, .4, 0, 1.7, z - .4, z + .4], { s: .04, col: "#1c7ed6", on: { side: [[.15, .5, .85, .85, "#e7f5ff"]], back: [[.15, .5, .85, .85, "#e7f5ff"]] } }); }); block(c, e, hm, [-2.2, 2, 3.3, 3.7, -3, 3], { col: "#ffffff", top: "#4dabf7" }); }, .5);
				else add(h.x, h.z, function () { block(c, e, hm, [.55, .7, 0, 2.3, -1.9, 1.9], { col: "#9fd0ea" }); block(c, e, hm, [-.55, .75, 2.3, 2.45, -2.1, 2.1], { col: th(L)[7] }); block(c, e, hm, [.1, .5, .4, .5, -1.4, 1.4], { col: "#b07c4f" }); }, .5);
				if (k < G.i) return; var busy = k === G.i && G.busy > 0, n = Math.min(8, busy ? G.upleft : q.up); for (var i = 0; i < n; i++) { var p = R.at(q.s - q.a * .55 + (i % 4) * 1.15 + (i > 3 ? .5 : 0), KERB + 1 + Math.floor(i / 4) * .9); man(p.x, p.z, k * 5 + i, k === G.i && !o.calm ? Math.max(0, Math.sin(T * 5 + i * 1.7)) * .12 : 0); }
			});
			walkers = walkers.filter(function (w) { w.t += (o.dt || 0) * (w.on ? 2.2 : .7); if (w.t > 1) return false; var s = G.me.s + (w.on ? .8 : .8 + w.t * 3 * (w.k % 2 ? 1 : -1)), d = w.on ? KERB + 1 - w.t * 1.5 : KERB - .1 + w.t * 4.5, p = R.at(s, d); man(p.x, p.z, w.k, Math.abs(Math.sin(w.t * 12)) * .08, w.on ? 1 - w.t * .6 : Math.min(1, 2.4 - w.t * 2.4)); return true; });
			L.cross.forEach(function (q, k) { if (q.s < s0 || q.s > s1) return; var w = G.walk[k], x = q.side * (w.on ? cl(w.x, -1, 1) * 8.4 : w.was ? 8.6 : -8.6), p = R.at(q.s + 1.6, x), p2 = R.at(q.s + .8, x - q.side * .9); man(p.x, p.z, 30 + k * 2, w.on ? Math.abs(Math.sin(T * 9)) * .09 : 0); man(p2.x, p2.z, 31 + k * 2, w.on ? Math.abs(Math.cos(T * 9)) * .09 : 0); [-1, 1].forEach(function (z) { var u = R.at(q.s - .3, z * (KERB + .6)); add(u.x, u.z, function () { post(c, e, u.x, u.z, 0, 2.6, .12, "#343a46"); ball(c, e, u.x, 2.8, u.z, .28, "#ffb020"); }); }); });
			L.lights.forEach(function (q) { if (q.s < s0 || q.s > s1) return; var r = P.red(q, G.t); [[1, 4.2, 0], [-1, -4.2, Math.PI]].forEach(function (z) { var u = R.at(q.s + z[1] * -1 * -1, z[0] * (KERB + .7)), m = { x: u.x, z: u.z, sn: Math.sin(u.h + z[2]), cs: Math.cos(u.h + z[2]) }; add(u.x, u.z, function () { post(c, e, u.x, u.z, 0, 3.1, .14, "#343a46"); block(c, e, m, [-.3, .3, 2.7, 4.3, -.2, .2], { col: "#20242d" }); [["#ff4136", 4, 2], ["#ffc53d", 3.5, 1], ["#40c057", 3, 0]].forEach(function (l) { if (z[0] < 0) return; var w = at(m, 0, l[1], -.24), p = e.pt(w[0], w[1], w[2]); if (!p) return; c.fillStyle = r === l[2] ? l[0] : "#3a404c"; c.beginPath(); c.arc(p[0], p[1], .2 * p[2], 0, TAU); c.fill(); if (r === l[2]) { c.globalAlpha = .3; c.beginPath(); c.arc(p[0], p[1], .42 * p[2], 0, TAU); c.fill(); c.globalAlpha = 1; } }); }); }); }); void night;
		}
		function th(L) { return THEME[L.ch]; }
		function beam(c, b, len, w, k) { var p = e.pt(b.x + b.sn * b.a, .1, b.z + b.cs * b.a), q = e.pt(b.x + b.sn * (b.a + len), .1, b.z + b.cs * (b.a + len)); if (!p || !q) return; var g = c.createLinearGradient(p[0], p[1], q[0], q[1]); g.addColorStop(0, "rgba(255,240,190," + .5 * (k || 1) + ")"); g.addColorStop(1, "rgba(255,240,190,0)"); if (flat(c, e, [[-b.b * .8, b.a], [b.b * .8, b.a], [w, b.a + len], [-w, b.a + len]].map(function (z) { return [b.x + b.cs * z[0] + b.sn * z[1], .06, b.z - b.sn * z[0] + b.cs * z[1]]; }))) { c.fillStyle = g; c.fill(); } }
		/* drawn over everything: the mood of the people, the arrow over the bay */
		function over(c, G, L, o, W, H, b) {
			if (G.done) return; var y, p, r, m; if (L.kind === "park") { if (Math.hypot(L.bay.x - b.x, L.bay.z - b.z) > 3.5) arrow(c, L.bay.x, 2.4, L.bay.z); return; } var k = G.i, q = L.stops[k]; if (!q || G.busy) return; y = L.road.at(q.s - q.a * .2, KERB + 1.2); p = e.pt(y.x, 2.7, y.z);
			if (p && p[3] < 80) { r = Math.max(11, Math.min(24, 1.1 * p[2])); if (q.up) { var px = cl(p[0], r * 2.6, W - r * 2.6), txt = "×" + q.up; m = P.mood(G, k); c.fillStyle = "#ffffff"; c.beginPath(); if (c.roundRect) c.roundRect(px - r * 2.1, p[1] - r * 3, r * 4.2, r * 2.5, r * .9); else c.rect(px - r * 2.1, p[1] - r * 3, r * 4.2, r * 2.5); c.fill(); c.beginPath(); c.moveTo(px - r * .5, p[1] - r * .6); c.lineTo(px, p[1] + r * .1); c.lineTo(px + r * .5, p[1] - r * .6); c.fill(); face(c, px - r * .95, p[1] - r * 1.75, r * .85, m); c.fillStyle = "#23304a"; c.font = "800 " + Math.round(r * 1.15) + "px Arial,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(txt, px + r * .98, p[1] - r * 1.7); } } var z = q.bay; if (!G.ok) arrow(c, z.x, 1.6, z.z);
		}
		function arrow(c, x, y, z) { var p = e.pt(x, y + Math.abs(Math.sin(T * 3)) * .5, z); if (!p || p[3] > 110) return; var s = Math.max(9, Math.min(26, .9 * p[2])); c.fillStyle = "#ff8a1f"; c.strokeStyle = "#ffffff"; c.lineWidth = s * .22; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[0] - s, p[1] - s); c.lineTo(p[0] - s * .42, p[1] - s); c.lineTo(p[0] - s * .42, p[1] - s * 2); c.lineTo(p[0] + s * .42, p[1] - s * 2); c.lineTo(p[0] + s * .42, p[1] - s); c.lineTo(p[0] + s, p[1] - s); c.closePath(); c.stroke(); c.fill(); }
		function float(c, dt, W) { sparks = sparks.filter(function (s) { s.t += dt; if (s.t > 1.3) return false; if (s.vx != null) { s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.vy -= 12 * dt; } var p = e.pt(s.x, s.y + (s.w ? s.t * 1.6 : 0), s.z); if (!p) return true; c.globalAlpha = Math.min(1, 2.6 - s.t * 2); c.fillStyle = s.c; if (s.w) { c.font = "800 " + Math.round(Math.min(26, 15 + W / 90)) + "px Arial,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 5; c.strokeStyle = "#fff"; c.strokeText(s.w, p[0] + s.dx * 50, p[1]); c.fillText(s.w, p[0] + s.dx * 50, p[1]); } else c.fillRect(p[0], p[1], 7, 7); c.globalAlpha = 1; return true; }); }
		return { draw: draw, reset: reset, event: event, eye: e };
	}
	/* a vehicle for the shop, seen from the front and a little from above */
	function thumb(c, W, H, V, col, turn) { var e = new Eye(), s = Math.max(V.len * .74, V.wid * 2.4, 3.3); if (V.id === "double") s *= 1.12; turn = turn == null ? 2.45 : turn; e.yaw = 0; e.pitch = .36; e.f = Math.min(W * 1.5, H * 2.1); e.cx = W / 2; e.cy = H * .5; var d = s * 1.95, ty = V.id === "double" ? 2 : V.id === "ice" ? 1.7 : 1.15; e.x = 0; e.y = ty + Math.sin(e.pitch) * d; e.z = -Math.cos(e.pitch) * d; e.set(); var m = { x: 0, z: 0, sn: Math.sin(turn), cs: Math.cos(turn) }, a = V.len / 2 + .1, b = V.wid / 2 + .12; c.save(); c.lineJoin = "round"; if (flat(c, e, [[-a, -b], [a, -b], [a, b], [-a, b]].map(function (q) { return at(m, q[1], 0, q[0]); }))) { c.fillStyle = "rgba(20,25,40,.25)"; c.fill(); } mine(c, e, m, V, col || V.col, {}); c.restore(); }
	var API = { make: make, thumb: thumb, folk: folk, face: face, tone: tone }; if (typeof module !== "undefined" && module.exports) module.exports = API; else root.MESParkView = API;
})(typeof window !== "undefined" ? window : this);

/* MES Parking Game sounds (window.MESParkSound): engine, doors, coins and bumps with Web Audio, no files. */
(function () {
	"use strict";
	var ac = null, out = null, noise = null, vol = .6, E = null;
	function on() { if (!ac) { var A = window.AudioContext || window.webkitAudioContext; if (!A) return null; try { ac = new A({ latencyHint: "interactive" }); } catch (e) { return null; } out = ac.createGain(); out.gain.value = vol; var c = ac.createDynamicsCompressor(); out.connect(c); c.connect(ac.destination); noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); var d = noise.getChannelData(0), i; for (i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } if (ac.state !== "running") ac.resume(); return ac; }
	function tone(ty, f, f2, v, d, w) { var t = ac.currentTime + (w || 0), o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + .03); }
	function hiss(ty, f, f2, v, d, w) { var t = ac.currentTime + (w || 0), s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = ty; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(b); b.connect(g); g.connect(out); s.start(t); s.stop(t + d + .05); }
	var F = { tap: function () { tone("sine", 620, 820, .12, .05); }, coin: function () { tone("triangle", 988, 0, .2, .09); tone("triangle", 1319, 0, .22, .25, .07); }, off: function () { tone("sine", 660, 990, .2, .14); }, on: function () { tone("sine", 440, 590, .16, .1); }, tip: function () { [784, 988, 1319].forEach(function (f, i) { tone("triangle", f, 0, .18, .2, i * .07); }); },
		open: function () { hiss("bandpass", 2400, 700, .5, .35); tone("triangle", 660, 0, .14, .2, .05); tone("triangle", 880, 0, .14, .3, .2); }, close: function () { hiss("bandpass", 800, 2200, .4, .3); }, hit: function () { hiss("lowpass", 900, 90, .9, .3); tone("square", 110, 45, .24, .22); }, rub: function () { hiss("bandpass", 420, 300, .25, .3); }, nudge: function () { tone("sine", 130, 70, .22, .12); }, hump: function () { tone("sine", 120, 60, .35, .16); tone("sine", 110, 55, .3, .16, .16); }, miss: function () { tone("sine", 420, 300, .2, .22); tone("sine", 330, 230, .2, .3, .2); },
		done: function () { [523, 659, 784, 1047, 1319].forEach(function (f, i) { tone("triangle", f, 0, .26, .45, i * .1); }); }, lost: function () { [494, 440, 392, 330].forEach(function (f, i) { tone("triangle", f, 0, .22, .3, i * .16); }); }, buy: function () { [659, 784, 1047, 784, 1319].forEach(function (f, i) { tone("square", f, 0, .07, .16, i * .08); }); }, beep: function () { tone("square", 1050, 0, .05, .16); }, horn: function () { tone("sawtooth", 392, 0, .16, .34); tone("sawtooth", 494, 0, .14, .34); } };
	window.MESParkSound = { volume: function (v) { vol = v; if (out) out.gain.value = v; }, wake: function () { if (vol) on(); }, fx: function (n) { if (!vol || !F[n] || !on() || ac.state !== "running") return; F[n](); },
		/* share of the top speed 0-1, gas, size of the vehicle; null = quiet */
		run: function (v, gas, big) { if (!ac || ac.state !== "running") return; var t = ac.currentTime; if (!E) { if (v == null) return; var g = ac.createGain(), f = ac.createBiquadFilter(), a = ac.createOscillator(), b = ac.createOscillator(); a.type = "sawtooth"; b.type = "triangle"; f.type = "lowpass"; a.connect(f); b.connect(f); f.connect(g); g.gain.value = 0; g.connect(out); a.start(); b.start(); E = { g: g, f: f, a: a, b: b }; } if (v == null) { E.g.gain.setTargetAtTime(0, t, .08); return; } var h = (big > 7 ? 38 : 55) * (1 + v * 1.5 + (gas ? .18 : 0)); E.a.frequency.setTargetAtTime(h, t, .07); E.b.frequency.setTargetAtTime(h * 2.01, t, .07); E.f.frequency.setTargetAtTime(210 + v * 420 + (gas ? 160 : 0), t, .07); E.g.gain.setTargetAtTime(.05 + v * .05 + (gas ? .035 : 0), t, .08); } };
})();

/* MES Parking Game page (mes.fm/parking-game). Rules: lib.js (MESPark), picture: view.js (MESParkView), sound.js. Copies of the save: main_js/game-kit.js.
   Kept in localStorage "mes-parking:v1" (stars, coins, vehicles, settings). People at the stops: main_js/avatar-kit.js, read only. Debug: window.MESParkDebug. */
(function () {
	"use strict";
	var P = window.MESPark, VW = window.MESParkView, N = window.MESParkSound, GK = window.MESGameKit, root = document.getElementById("pg"); if (!P || !VW || !N || !root) return;
	var $ = function (id) { return document.getElementById(id); }, view = $("pg-view"), stage = $("pg-stage"), cv = $("pg-cv"), C = cv.getContext("2d"), ov = $("pg-ov"), KEY = "mes-parking:v1", COLS = ["#ffc21a", "#e5484d", "#f2b705", "#ff8a1f", "#2f9e8f", "#3b7dd8", "#1f8ad1", "#7c4dea", "#ff9fc6", "#3f9b4f", "#dfe6f2", "#23252e"];
	function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
	function btn(h, fn, c) { var b = el("button", "pg-b" + (c ? " " + c : ""), h); b.type = "button"; b.onclick = function () { N.wake(); N.fx("tap"); fn(b); }; return b; }
	function num(n) { return Math.round(n).toLocaleString("en-US"); }
	var toastT; function toast(m) { var t = $("pg-toast"); (document.fullscreenElement || (view.classList.contains("mes-pfill") ? view : root)).appendChild(t); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3000); }

	/* ---------- what is kept ---------- */
	var S; function int(v, a, b, d) { v = Math.floor(+v); return v >= a && v <= b ? v : d; }
	function clean(o) { o = o && typeof o === "object" ? o : {}; var s = { v: 1, at: int(o.at, 1, P.LEVELS, 1), n: int(o.n, 1, P.LEVELS, 1), coins: int(o.coins, 0, 1e9, 0), car: "bus", own: ["bus", "bean"], col: {}, st: "", hard: int(o.hard, 0, 2, 1), vol: o.vol >= 0 && o.vol <= 1 ? +o.vol : .6, snd: o.snd === 0 ? 0 : 1, cam: int(o.cam, 0, 1, 0), btn: o.btn ? 1 : 0, calm: o.calm ? 1 : 0, open: o.open ? 1 : 0, out: int(o.out, 0, 1e9, 0) }; P.CARS.forEach(function (c) { if (Array.isArray(o.own) && o.own.indexOf(c.id) >= 0 && s.own.indexOf(c.id) < 0) s.own.push(c.id); if (o.col && COLS.indexOf(o.col[c.id]) >= 0) s.col[c.id] = o.col[c.id]; }); if (s.own.indexOf(o.car) >= 0) s.car = o.car; s.st = String(o.st || "").replace(/[^0-3]/g, "0").slice(0, P.LEVELS); while (s.st.length < P.LEVELS) s.st += "0"; return s; }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private window */ } }
	try { S = clean(JSON.parse(localStorage.getItem(KEY))); } catch (e) { S = clean(null); } var fresh = S.st.indexOf("1") < 0 && S.st.indexOf("2") < 0 && S.st.indexOf("3") < 0; if (fresh && window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) S.calm = 1;
	function stars() { var n = 0, i; for (i = 0; i < S.st.length; i++) n += +S.st[i]; return n; } function star3(n) { return "★★★".slice(0, n) + "☆☆☆".slice(n); } function myCol(id) { return S.col[id] || P.car(id).col; }
	N.volume(S.snd ? S.vol : 0);

	/* ---------- the people at the stops ---------- */
	var people = [], driver = null;
	(function () {
		var A, l = [], HC = ["#2b2220", "#6b4226", "#a8642a", "#e0b050", "#8a3b1e", "#d9d4cc"], SK = ["#f2c6a4", "#e9ab7e", "#c98d5e", "#8d5a3b", "#6b4028", "#ffdcc0"], TC = ["#ff5d8f", "#4a86e8", "#2fae66", "#ffc02e", "#8b5cf6", "#ff8c42", "#1fb6c1", "#e63946"];
		function one(a, px, o) { var c = document.createElement("canvas"); c.width = c.height = px; A.draw(c.getContext("2d"), a, 0, 0, px, o); return c; }
		function go() { A = window.MESAvatar; if (!A) return; try { var me = A.current(), m = A.list() || []; if (me && !m.length) m = [me]; m.slice(0, 8).forEach(function (p) { l.push(p); }); var f = ["long", "curly", "pigtails", "bob", "afro", "bun", "braids", "pony"], b = ["short", "curly", "crop", "spiky", "quiff", "afro", "sidepart", "buzz"], i; for (i = l.length; i < 14; i++) { var g = i % 2, h = HC[(i * 5 + 1) % 6], old = i % 7 === 5; l.push(A.normalize({ g: g ? "m" : "f", age: old ? "old" : i % 3 ? "adult" : "kid", hair: (g ? b : f)[(i * 3) % 8], hairC: old ? "#d9d4cc" : h, hairC2: old ? "#d9d4cc" : h, skin: SK[(i * 7) % 6], top: ["tee", "hoodie", "shirt", "sweater"][i % 4], topC: TC[i % 8], botC: ["#4a6fa5", "#3b3f4a", "#7a5c43"][i % 3], glasses: i % 5 === 2 ? "round" : "none", hat: i % 6 === 4 ? "cap" : "none", hatC: TC[(i + 3) % 8], bag: i % 4 === 1 ? "back" : "none" })); } if (me) driver = one(Object.assign({}, me, { bg: "none", pose: "star" }), 240, { crop: "bust" }); } catch (e) { return; } (function next() { if (!l.length) return; try { var a = l.shift(); people.push(one(Object.assign({}, a, { bg: "none", pet: "none", car: "none", extra: "none", pose: people.length % 3 ? "stand" : "wave" }), 150, {})); } catch (e) { /* one picture less */ } setTimeout(next, 90); })(); }
		if (window.MESAvatar) return go(); var s = document.createElement("script"); s.src = "/main_js/avatar-kit.js?v=4"; s.async = true; s.onload = function () { setTimeout(go, 300); }; document.head.appendChild(s);
	})();

	/* ---------- the game loop ---------- */
	var V = VW.make(), G = null, L = null, bot = null, mode = "menu", keys = {}, tch = {}, touch = false, acc = 0, last = 0, end = 0, tries = {}, way = null, W = 0, H = 0, D = 1, beep = 0, hud = {}, used = false;
	function layout() { var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return; W = w; H = h; D = Math.min(2.5, window.devicePixelRatio || 1); if (w * h * D * D > 4.2e6) D = Math.sqrt(4.2e6 / w / h); cv.width = Math.round(w * D); cv.height = Math.round(h * D); stage.classList.toggle("is-low", h < 470); hud.p = hud.h = null; show(0); }
	function low() { return stage.classList.contains("is-touch") && mode === "play" && H > 470 ? 150 : 0; }
	function show(dt) { if (!G || !W) return; C.setTransform(D, 0, 0, D, 0, 0); V.draw(C, W, H, G, { dt: dt, cam: mode === "menu" ? 0 : S.cam, col: myCol(G.V.id), people: people, calm: S.calm, low: low(), way: way }); }
	function load(n, o) { o = o || {}; L = P.level(n, S.car, S.hard); G = P.start(L); V.reset(G); bot = null; way = null; end = 0; acc = 0; hud = {}; tch = {}; if (o.bot) bot = P.Driver(G); }
	function pad() { var l = navigator.getGamepads ? navigator.getGamepads() : [], i, q, p; for (i = 0; i < l.length; i++) { p = l[i]; if (!p || !p.connected) continue; q = p.buttons; var x = p.axes[0] || 0, B = function (k) { return q[k] && (q[k].pressed || q[k].value > .3); }; x = Math.abs(x) < .16 ? 0 : x; if (B(14)) x = -1; if (B(15)) x = 1; return { s: x, g: B(7) || B(0), b: B(6) || B(1) }; } return null; }
	function read() { var p = pad(), s = (keys.r || tch.r ? 1 : 0) - (keys.l || tch.l ? 1 : 0); return { s: s || (p ? p.s : 0), g: keys.g || tch.g || p && p.g, b: keys.b || tch.b || p && p.b }; }
	function tick() {
		var k = bot ? bot.keys(G) : read(); if (k.s || k.g || k.b) used = true; P.step(G, k);
		G.ev.forEach(function (e) { V.event(e, G); if (mode !== "menu") { N.fx(e.t); if (e.t === "coin" || e.t === "off") pop("pg-coin"); if (e.t === "off") pop("pg-ppl"); if (e.t === "hit") { pop("pg-hp"); if (navigator.vibrate && !S.calm) try { navigator.vibrate(60); } catch (x) { /* not allowed */ } } if (e.t === "miss") toast("You missed the stop: hold REVERSE to go back"); } }); G.ev.length = 0; if (G.done || G.lost) end += P.DT;
	}
	function pop(id) { var e = $(id); e.classList.remove("pop"); void e.offsetWidth; e.classList.add("pop"); }
	function loop(t) { requestAnimationFrame(loop); var dt = last ? Math.min(.1, (t - last) / 1000) : 0; last = t; if (stage.hidden || document.hidden) return; frame(dt); }
	function frame(dt) {
		if (!G) return; if (mode === "pause") return; acc = Math.min(.2, acc + dt * (mode === "demo" && L.kind === "park" ? 1.7 : mode === "demo" ? 1.4 : 1)); while (acc >= P.DT) { acc -= P.DT; tick(); } show(dt);
		if (mode === "menu") { if (end > 1.5) load(S.n, { bot: 1 }); return; } draw(); N.run(G.done || G.lost ? null : Math.abs(G.v) / G.V.top, G.gas, G.V.len); if (G.v < -.1 && G.V.len > 4.7) { beep += dt; if (beep > .75) { beep = 0; N.fx("beep"); } } else beep = .6;
		if (mode === "demo" && end > 1.3) { toast("Your turn!"); begin(L.n); } else if (mode === "play" && end > (G.done ? 1.5 : 1)) result();
	}
	function set(k, id, v, fn) { if (hud[k] === v) return; hud[k] = v; hud.z = 1; fn($(id), v); }
	function draw() {
		var ride = L.kind === "ride", h = P.hint(G), txt = function (e, v) { e.textContent = v; }; set("p", "pg-ppl", ride ? "🧍 " + G.out + "/" + L.total + (G.on ? " · 🚌 " + G.on : "") : "", function (e, v) { e.textContent = v; e.style.display = v ? "" : "none"; }); set("c", "pg-coin", num(S.coins + (mode === "play" ? G.money : 0)), txt); set("h", "pg-hp", W < 430 ? "❤️ " + Math.max(0, G.hearts) : "❤️".repeat(Math.max(0, G.hearts)) + "🤍".repeat(Math.max(0, L.hearts - G.hearts)), txt);
		set("f", "pg-fuel", ride ? Math.round(Math.max(0, G.fuel) * 50) / 50 : -1, function (e, v) { e.style.display = v < 0 ? "none" : ""; e.firstChild.style.setProperty("--v", v); e.firstChild.style.setProperty("--c", v < .2 ? "#e03131" : v < .45 ? "#f08c00" : "#2f9e44"); e.classList.toggle("low", v >= 0 && v < .2); e.setAttribute("aria-label", "Fuel " + Math.round(v * 100) + " %"); });
		set("l", "pg-lv", "Level " + L.n + (ride ? "" : " · " + L.name), txt); set("t", "pg-hint", h[0] + "|" + h[1], function (e) { e.textContent = h[0]; e.className = "pg-hint" + (h[1] > 0 ? " r" : h[1] < 0 ? " l" : ""); });
		set("w", "pg-way", ride ? L.n + "/" + G.i : "", function (e) { e.style.display = ride ? "" : "none"; if (!ride) return; $("pg-wayd").innerHTML = L.stops.map(function (s, i) { return '<u class="' + (i < G.i ? "ok" : s.fuel ? "f" : "") + '" style="left:' + (s.s / L.road.len * 100).toFixed(1) + '%"></u>'; }).join(""); $("pg-me").style.setProperty("--car", myCol(G.V.id)); });
		if (ride) { var w = P.cl(G.s / L.road.len * 100, 0, 100).toFixed(1) + "%"; set("s", "pg-me", w, function (e, v) { e.style.left = v; $("pg-wayf").style.width = v; }); } var rv = G.rev || Math.abs(G.v) < .05 || G.v < 0; set("b", "pg-brk", rv ? 1 : 0, function (e, v) { e.classList.toggle("rev", !!v); e.lastChild.textContent = v ? "REVERSE" : "BRAKE"; }); if (hud.z) { hud.z = 0; stage.classList.toggle("is-two", $("pg-ppl").parentNode.offsetHeight > 48); }
	}
	function begin(n, demo) {
		n = P.cl(n, 1, P.LEVELS); hide(); S.n = n; save(); keys = {}; load(n); mode = demo ? "demo" : "play"; if (demo) { bot = P.Driver(G); if (!bot.ok) { toast("No idea this time, sorry"); bot = null; mode = "play"; } else if (L.kind === "park") way = line(G, bot.way); }
		$("pg-hud").hidden = false; $("pg-demo").hidden = mode !== "demo"; stage.classList.toggle("is-demo", mode === "demo"); view.classList.add("is-on"); document.documentElement.classList.add("pg-gaming"); stage.classList.toggle("is-touch", touch || !!S.btn); layout(); stage.focus({ preventScroll: true }); draw();
		if (!demo && n === 1 && fresh && !tries[1]) toast(touch ? "GAS to go. Stand still and BRAKE becomes REVERSE" : "↑ gas, ↓ brake and reverse, ← → steer");
	}
	/* the way of the demo as points, so it can be drawn on the ground */
	function line(G0, w) { var l = [], g = P.start(L); g.x = G0.x; g.z = G0.z; g.h = G0.h; var x = g.x, z = g.z, h = g.h, o = g.V.len / 2 - g.V.back; (w || []).forEach(function (q) { var n = Math.ceil(q[2] / .4), i, s = q[2] / n * q[1]; for (i = 0; i < n; i++) { l.push([x + Math.sin(h) * o, z + Math.cos(h) * o]); h += Math.tan(q[0] * P.LOCK) / g.V.wb * s; x += Math.sin(h) * s; z += Math.cos(h) * s; } }); l.push([x + Math.sin(h) * o, z + Math.cos(h) * o]); return l; }
	function showMe() { N.run(null); begin(L.n, true); }

	/* ---------- windows ---------- */
	function hide() { ov.hidden = true; ov.textContent = ""; view.classList.remove("is-win"); }
	function win(title, fill, o) { o = o || {}; ov.textContent = ""; ov.hidden = false; ov.className = "pg-ov"; view.classList.add("is-win"); var w = el("div", "pg-win" + (o.w ? " w" : "")), h = el("h3", "", title); w.setAttribute("role", "dialog"); w.setAttribute("aria-label", title.replace(/<[^>]+>/g, "")); w.appendChild(h); if (!o.stay) { var x = el("button", "pg-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.onclick = function () { N.fx("tap"); (o.back || menu)(); }; w.appendChild(x); } fill(w); ov.appendChild(w); ov.scrollTop = 0; win.back = o.stay ? null : o.back || menu; var f = w.querySelector(".pg-b--go") || w.querySelector("button"); if (f && !o.nofocus) f.focus({ preventScroll: true }); return w; }
	function menu() {
		mode = "menu"; N.run(null); win.back = null; if (!G || end || G.V.id !== S.car || !bot || L.n !== S.n) load(S.n, { bot: 1 }); way = null; $("pg-hud").hidden = true; stage.classList.remove("is-touch", "is-demo"); view.classList.remove("is-on", "is-win"); document.documentElement.classList.remove("pg-gaming"); ov.hidden = false; ov.className = "pg-ov menu"; ov.textContent = "";
		var m = el("div", "pg-menu"), r, k = P.level(S.n, S.car, S.hard); m.appendChild(el("div", "pg-logo", "PARK<span>&amp; PICK UP</span>")); m.appendChild(btn("▶\ufe0e Level " + S.n + "<small>" + (k.kind === "park" ? "Parking: " + k.name : "Ride: " + k.total + (k.total === 1 ? " person, " : " people, ") + k.stops.length + " stops") + "</small>", function () { begin(S.n); }, "pg-b--go big"));
		r = el("div", "pg-two"); r.appendChild(btn("🚌 Garage<small>" + P.car(S.car).name + "</small>", garage)); r.appendChild(btn("🗺 Levels<small>★ " + stars() + " of " + P.LEVELS * 3 + "</small>", levels)); m.appendChild(r); r = el("div", "pg-seg"); r.setAttribute("role", "group"); r.setAttribute("aria-label", "How hard"); r.style.margin = "0"; P.HARD.forEach(function (n, i) { var b = btn(n, function () { S.hard = i; save(); end = 1; menu(); }); b.setAttribute("aria-pressed", String(S.hard === i)); r.appendChild(b); }); m.appendChild(r);
		r = el("div", "pg-two"); r.appendChild(btn("⚙\ufe0e Settings", settings)); r.appendChild(btn("💾 Save", keep)); m.appendChild(r); ov.appendChild(m); layout();
	}
	function pause() { if (mode === "demo") return begin(L.n); if (mode !== "play" || end) return; mode = "pause"; N.run(null); win("Level " + L.n + ": " + L.name, function (b) { b.appendChild(el("p", "", L.how)); b.appendChild(el("p", "pg-sub", "Stars: finish, no bumps, and under " + L.par + " seconds (now " + Math.round(G.t) + ").")); var r = el("div", "pg-bs"); r.appendChild(btn("▶\ufe0e Go on", resume, "pg-b--go")); r.appendChild(btn("↻ Start again", function () { begin(L.n); })); r.appendChild(btn("💡 Show me", showMe)); if (L.kind === "ride") r.appendChild(btn("↺ Back to the last stop", function () { P.reset(G); resume(); })); b.appendChild(r); r = el("div", "pg-bs"); r.appendChild(btn("🗺 Levels", levels)); r.appendChild(btn("🏠 Menu", function () { G = null; menu(); })); r.appendChild(sndBtn()); b.appendChild(r); }, { back: resume }); }
	function resume() { hide(); mode = "play"; last = 0; keys = {}; tch = {}; stage.focus({ preventScroll: true }); }
	function sndBtn() { var b = btn("", function () { S.snd = S.snd ? 0 : 1; N.volume(S.snd ? S.vol : 0); save(); t(); }); function t() { b.textContent = S.snd ? "🔊 Sound on" : "🔇 Sound off"; } t(); return b; }
	function result() {
		mode = "over"; N.run(null); var n = L.n, won = !!G.done; if (won) { var was = +S.st[n - 1]; S.coins += G.money; S.out += G.out || 0; if (G.stars > was) S.st = S.st.slice(0, n - 1) + G.stars + S.st.slice(n); S.at = Math.max(S.at, Math.min(P.LEVELS, n + 1)); S.n = Math.min(P.LEVELS, n + 1); fresh = false; tries[n] = 0; save(); } else tries[n] = (tries[n] || 0) + 1;
		var can = won && P.CARS.filter(function (c) { return S.own.indexOf(c.id) < 0 && c.price <= S.coins; })[0];
		win(won ? n === P.LEVELS ? "You finished all 400 levels!" : ["Done!", "Well done!", "Perfect!"][G.stars - 1] : "Not this time", function (b) {
			if (won && driver) { var d = el("canvas", "pg-who"); d.width = d.height = 240; d.getContext("2d").drawImage(driver, 0, 0); b.appendChild(d); } if (won) { var s = el("div", "pg-stars"); for (var i = 0; i < 3; i++) { var q = el("span", i < G.stars ? "on" : "", "★"); q.style.animationDelay = i * .2 + "s"; s.appendChild(q); } b.appendChild(s); s = el("div", "pg-sum"); s.innerHTML = "<span>⏱ " + Math.round(G.t) + " s</span>" + (L.kind === "ride" ? "<span>🧍 " + G.out + " people</span>" : "") + "<span><i class='pg-oc'></i>+" + num(G.money) + "</span>"; b.appendChild(s); b.appendChild(el("p", "pg-c pg-sub", G.stars === 3 ? "All three stars." : [G.hits ? "No bumps gives a star" : "", G.t > L.par ? "under " + L.par + " seconds gives a star" : ""].filter(Boolean).join(", ") + ".")); }
			else { b.appendChild(el("p", "pg-c", { red: "That light was red. Stop at the white line and wait for green.", zebra: "People were crossing. Stop before the stripes.", "The tank is empty": "The tank is empty. Try not to stand still for too long." }[G.lost] || "Too many bumps. Go slowly near other cars.")); if (S.hard) b.appendChild(el("p", "pg-c pg-sub", "You can also choose " + (S.hard === 2 ? "Normal or Easy" : "Easy") + " in the menu: more room and more hearts.")); }
			var r = el("div", "pg-bs"); if (won) { if (n < P.LEVELS) r.appendChild(btn("Level " + (n + 1) + " ▶\ufe0e", function () { begin(n + 1); }, "pg-b--go")); r.appendChild(btn("↻ Again", function () { begin(n); })); } else { r.appendChild(btn("↻ Try again", function () { begin(n); }, "pg-b--go")); r.appendChild(btn("💡 Show me", showMe)); if (tries[n] > 1 && n < P.LEVELS) r.appendChild(btn("Skip this level", function () { S.at = Math.max(S.at, n + 1); begin(n + 1); })); } r.appendChild(btn("🏠 Menu", menu)); b.appendChild(r); if (can) b.appendChild(btn("🎉 You can get the " + can.name + " now<small>Open the garage</small>", garage, "pg-new"));
		}, { stay: 1 }); ov.classList.add("end");
	}
	function garage() {
		win("Garage <small style='font-size:16px;white-space:nowrap'><i class='pg-oc'></i>" + num(S.coins) + "</small>", function (b) {
			var g = el("div", "pg-cs"), cs = el("div", "pg-cols"); P.CARS.forEach(function (c) { var own = S.own.indexOf(c.id) >= 0, x = el("button", "pg-c1" + (own ? "" : " no")), k = el("canvas"); x.type = "button"; k.width = 320; k.height = 192; var q = k.getContext("2d"), gr = q.createLinearGradient(0, 0, 0, 192); gr.addColorStop(0, "#bfe3f7"); gr.addColorStop(1, "#d9efc9"); q.fillStyle = gr; q.fillRect(0, 0, 320, 192); VW.thumb(q, 320, 192, c, myCol(c.id)); x.appendChild(k); x.appendChild(el("b", "", c.name)); x.appendChild(el("small", "", c.seats + " seats · " + c.len.toFixed(1) + " m")); x.appendChild(el("small", "", c.say)); x.appendChild(el("em", "", own ? S.car === c.id ? "✓ You drive it" : "Drive it" : "<i class='pg-oc'></i>" + num(c.price))); x.setAttribute("aria-pressed", String(S.car === c.id)); x.onclick = function () { N.wake(); if (own) { N.fx("horn"); S.car = c.id; } else if (S.coins >= c.price) { S.coins -= c.price; S.own.push(c.id); S.car = c.id; N.fx("buy"); toast("The " + c.name + " is yours!"); } else { N.fx("miss"); toast(num(c.price - S.coins) + " more coins for the " + c.name); return; } save(); var y = ov.scrollTop; garage(); ov.scrollTop = y; }; g.appendChild(x); });
			b.appendChild(el("b", "pg-lab", "Colour of the " + P.car(S.car).name)); COLS.forEach(function (c) { var x = el("button", "pg-col"); x.type = "button"; x.style.setProperty("--c", c); x.setAttribute("aria-label", "Colour " + c); x.setAttribute("aria-pressed", String(myCol(S.car) === c)); x.onclick = function () { N.wake(); N.fx("tap"); S.col[S.car] = c; save(); var y = ov.scrollTop; garage(); ov.scrollTop = y; }; cs.appendChild(x); }); b.appendChild(cs); b.appendChild(g);
		}, { w: 1, nofocus: 1 });
	}
	var chap = -1;
	function levels() {
		if (mode === "pause") { mode = "menu"; G = null; } if (chap < 0) chap = P.chapter(S.n); win("Levels", function (b) {
			var r = el("div", "pg-line1 pg-line2"), i = el("input", "tu-input"), c = el("div", "pg-chs"), g = el("div", "pg-lvs"); r.className = "pg-bs"; r.style.margin = "0 0 10px"; i.type = "number"; i.min = 1; i.max = P.LEVELS; i.placeholder = "Go to level…"; i.setAttribute("aria-label", "Go to level number"); i.style.cssText = "flex:1 1 130px;min-width:0;font-size:16px;min-height:46px"; function jump() { var n = Math.floor(+i.value); if (!(n >= 1 && n <= P.LEVELS)) return toast("Type a number from 1 to 400"); if (n > S.at && !S.open) return toast("You are at level " + S.at + ". Settings can open all levels."); begin(n); } i.onkeydown = function (e) { if (e.key === "Enter") jump(); e.stopPropagation(); }; r.appendChild(i); r.appendChild(btn("Go", jump)); b.appendChild(r);
			P.CHAPTERS.forEach(function (n, k) { var x = btn((k * 50 + 1) + "–" + (k * 50 + 50) + "<small>" + n + "</small>", function () { chap = k; levels(); }); x.setAttribute("aria-pressed", String(k === chap)); c.appendChild(x); }); b.appendChild(c);
			for (var n = chap * 50 + 1; n <= chap * 50 + 50; n++) (function (n) { var s = +S.st[n - 1], x = el("button", "pg-lvl" + (n === S.n ? " now" : ""), (n % 2 ? "🅿️ " : "🚌 ") + n + "<small class='" + (s ? "s" : "") + "'>" + (n > S.at && !S.open ? "🔒" : star3(s)) + "</small>"); x.type = "button"; x.disabled = n > S.at && !S.open; x.setAttribute("aria-label", "Level " + n + ", " + (n % 2 ? "parking" : "ride") + ", " + s + " stars"); x.onclick = function () { N.wake(); begin(n); }; g.appendChild(x); })(n); b.appendChild(g); setTimeout(function () { var q = c.children[chap]; if (q) c.scrollLeft = q.offsetLeft - 40; }, 0);
		}, { w: 1, nofocus: 1, back: function () { chap = -1; menu(); } });
	}
	function settings() {
		win("Settings", function (b) { var l = el("div", "pg-line1"), v = el("input"); l.className = "pg-row"; l.style.cssText = "display:flex;gap:10px;align-items:center;margin:0 0 10px"; l.appendChild(el("b", "", "Sound")); v.type = "range"; v.min = 0; v.max = 1; v.step = .05; v.value = S.snd ? S.vol : 0; v.setAttribute("aria-label", "Volume"); v.style.cssText = "flex:1;min-width:0;height:34px;accent-color:#0f766e"; v.oninput = function () { S.vol = +v.value; S.snd = S.vol > 0 ? 1 : 0; N.volume(S.vol); save(); }; v.onchange = function () { N.wake(); N.fx("coin"); }; l.appendChild(v); b.appendChild(l);
			[["btn", "Steering buttons and pedals on the picture, also on a computer"], ["calm", "Less movement (no shaking, rain or snow)"], ["open", "Open all 400 levels"]].forEach(function (q) { var a = el("label"), c = el("input"); a.style.cssText = "display:flex;gap:10px;align-items:center;min-height:46px;cursor:pointer"; c.type = "checkbox"; c.style.cssText = "width:22px;height:22px;flex:none;accent-color:#0f766e"; c.checked = !!S[q[0]]; c.onchange = function () { S[q[0]] = c.checked ? 1 : 0; save(); }; a.appendChild(c); a.appendChild(document.createTextNode(q[1])); b.appendChild(a); });
			b.appendChild(el("p", "pg-sub", "Keys: <kbd>←</kbd> <kbd>→</kbd> steer, <kbd>↑</kbd> gas, <kbd>↓</kbd> brake and reverse, <kbd>C</kbd> camera, <kbd>R</kbd> start again, <kbd>H</kbd> show me, <kbd>P</kbd> pause, <kbd>M</kbd> sound, <kbd>F</kbd> Fill window.")); b.appendChild(el("p", "pg-sub", "You have brought " + num(S.out) + (S.out === 1 ? " person" : " people") + " to their stop so far. People you make in the <a href='/avatar'>Avatar maker</a> wait at the stops.")); }, { nofocus: 1 });
	}
	var park = el("div"); park.hidden = true; root.appendChild(park);
	function keep() { save(); win("Save your game", function (b) { b.appendChild(el("p", "", "Your stars and vehicles are kept in this browser by themselves. To take them to another device, or to keep them if the browser is cleared, use one of these.")); if (!GK) return; if (!park.firstChild) { var x = el("div"); park.appendChild(x); GK.backup(x, { app: "parking-game", name: "MES Parking Game", folder: "Parking Game", file: "my-parking-game", ext: "mespark", toast: toast, text: function () { return "MESPARK1." + JSON.stringify(S); }, restore: restore }); } b.appendChild(park.firstChild); }, { nofocus: 1, back: function () { var q = ov.querySelector(".gk"); if (q) park.appendChild(q.closest(".pg-win > div") || q); menu(); } }); }
	/* the better of both, so opening an old copy never loses anything */
	function restore(t) { var o, i, a = ""; t = String(t).trim(); if (t.slice(0, 9) !== "MESPARK1.") return false; try { o = JSON.parse(t.slice(9)); } catch (e) { return false; } if (!o || !o.st) return false; o = clean(o); for (i = 0; i < P.LEVELS; i++) a += Math.max(+o.st[i], +S.st[i]); o.st = a; o.at = Math.max(o.at, S.at); o.coins = Math.max(o.coins, S.coins); o.out = Math.max(o.out, S.out); S.own.forEach(function (c) { if (o.own.indexOf(c) < 0) o.own.push(c); }); S = o; N.volume(S.snd ? S.vol : 0); save(); return "Your stars and vehicles are back."; }

	/* ---------- keys, fingers ---------- */
	var KM = { arrowleft: "l", a: "l", arrowright: "r", d: "r", arrowup: "g", w: "g", arrowdown: "b", s: "b", " ": "b" };
	document.addEventListener("keydown", function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return; var full = view.classList.contains("mes-pfill"); if (!full && !view.contains(e.target)) return; var k = e.key.toLowerCase();
		if (k === "m") { S.snd = S.snd ? 0 : 1; N.volume(S.snd ? S.vol : 0); save(); toast(S.snd ? "Sound on" : "Sound off"); return; } if (k === "f" && view.__mesPanel) { view.__mesPanel.fill.click(); return; }
		if (k === "escape" && win.back && !ov.hidden && ov.className.indexOf("menu") < 0) { e.preventDefault(); e.stopPropagation(); win.back(); return; } if (mode === "play" || mode === "demo") { if (k === "p" || k === "escape") { e.preventDefault(); e.stopPropagation(); pause(); return; } if (k === "c") { cam(); return; } if (k === "r") { begin(L.n); return; } if (k === "h" && mode === "play") { showMe(); return; } if (KM[k] && mode === "play") { e.preventDefault(); N.wake(); keys[KM[k]] = 1; if (touch) { touch = false; stage.classList.toggle("is-touch", !!S.btn); } } } else if (mode === "pause" && k === "p") resume();
	}, true);
	document.addEventListener("keyup", function (e) { var k = KM[e.key.toLowerCase()]; if (k) keys[k] = 0; }); window.addEventListener("blur", function () { keys = {}; tch = {}; paintT(); pause1(); }); document.addEventListener("visibilitychange", function () { if (document.hidden) pause1(); }); function pause1() { if (mode === "play" && used) pause(); }
	function cam() { S.cam = S.cam ? 0 : 1; save(); N.fx("tap"); } $("pg-cam").onclick = function () { cam(); stage.focus({ preventScroll: true }); }; $("pg-pause").onclick = pause; $("pg-stopdemo").onclick = function () { N.fx("tap"); begin(L.n); };
	/* several fingers at once; a finger may slide from left to right or from the brake to the gas */
	var F = {}, pads = [].slice.call(root.querySelectorAll("#pg-touch button")); function paintT() { pads.forEach(function (b) { b.classList.toggle("dn", !!tch[b.getAttribute("data-k")]); }); }
	function feel(e) { var best = null, d0 = 1e9; pads.forEach(function (b) { var r = b.getBoundingClientRect(), dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom), d = Math.hypot(dx, dy); if (d < d0) { d0 = d; best = b; } }); F[e.pointerId] = d0 < 46 ? best.getAttribute("data-k") : ""; tch = {}; Object.keys(F).forEach(function (i) { if (F[i]) tch[F[i]] = 1; }); paintT(); }
	$("pg-touch").addEventListener("pointerdown", function (e) { if (mode !== "play") return; e.preventDefault(); N.wake(); try { e.target.releasePointerCapture(e.pointerId); } catch (x) { /* a mouse */ } feel(e); }); window.addEventListener("pointermove", function (e) { if (F[e.pointerId] != null) feel(e); }); function off(e) { if (F[e.pointerId] == null) return; delete F[e.pointerId]; tch = {}; Object.keys(F).forEach(function (i) { if (F[i]) tch[F[i]] = 1; }); paintT(); } window.addEventListener("pointerup", off); window.addEventListener("pointercancel", off);
	stage.addEventListener("pointerdown", function (e) { if (e.pointerType === "touch" && !touch) { touch = true; if (mode === "play") { stage.classList.add("is-touch"); } } }); stage.addEventListener("contextmenu", function (e) { if (mode === "play") e.preventDefault(); }); stage.addEventListener("touchstart", function (e) { if (mode === "play" && e.target.closest("#pg-touch,canvas")) e.preventDefault(); }, { passive: false });

	(function wait(n) { if (window.MESPanel) { if (!view.__mesPanel) window.MESPanel.add(view, { bar: $("pg-vbar"), title: "MES Parking Game", onChange: function () { setTimeout(layout, 40); } }); } else if (n < 200) setTimeout(function () { wait(n + 1); }, 50); })(0);
	if (window.ResizeObserver) new ResizeObserver(layout).observe(stage); window.addEventListener("resize", layout); touch = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches); menu(); requestAnimationFrame(loop);
	window.MESParkDebug = { get G() { return G; }, get L() { return L; }, get S() { return S; }, get mode() { return mode; }, get people() { return people; }, V: V, set: function (o) { S = clean(o); save(); G = null; menu(); }, begin: begin, menu: menu, garage: garage, levels: levels, settings: settings, keep: keep, pause: pause, restore: restore, touch: function (v) { touch = !!v; stage.classList.toggle("is-touch", touch); layout(); }, keys: function (k) { keys = k; },
		/* seconds of game time, driven by the computer (auto) or by the keys; requestAnimationFrame does not run in a hidden pane */
		run: function (sec, auto) { if (auto && !bot) bot = P.Driver(G); for (var i = 0; i < sec * 60 && !(mode === "play" && ov.hidden === false); i++) frame(1 / 60); if (auto) bot = mode === "demo" || mode === "menu" ? bot : null; return [mode, +G.t.toFixed(1), G.done, G.lost]; } };
})();
