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
