/* MESRide: the pure part of MES Bike Ride (mes.fm/bike-ride): landscapes, the trail, the bike's physics, the breathing guide.
   No drawing in here. Tests: node tool_apps_src/bike-ride-tests.js. Units: metres, seconds, kilograms, radians.
   The world: y up, the trail runs toward +z, the sea is y = 0. Facing +z the right hand is -x; `d` = distance from the middle of the
   trail, + = right. A ride = place + seed + length: the same three numbers always give the same ride. */
(function (root) {
	"use strict";
	var G = 9.81, RHO = 1.2;
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
	function mix(a, b, t) { return a + (b - a) * t; }

	/* numbers that look random but always come out the same */
	function hashStr(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
	function rng(seed) { var a = hashStr(seed); return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
	function noiseMaker(seed) {
		var r = rng("n" + seed), P = new Uint8Array(512), GX = new Float64Array(256), GY = new Float64Array(256), i;
		for (i = 0; i < 256; i++) { P[i] = i; var a = r() * Math.PI * 2; GX[i] = Math.cos(a); GY[i] = Math.sin(a); }
		for (i = 255; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = P[i]; P[i] = P[j]; P[j] = t; }
		for (i = 0; i < 256; i++) P[i + 256] = P[i];
		/* gradient noise, about -1..1 */
		function n2(x, y) {
			var X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y; X &= 255; Y &= 255;
			var u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
			var A = P[X] + Y, B = P[X + 1] + Y, a = P[A], b = P[B], c = P[A + 1], d = P[B + 1];
			var p = GX[a] * fx + GY[a] * fy, q = GX[b] * (fx - 1) + GY[b] * fy, s = GX[c] * fx + GY[c] * (fy - 1), w = GX[d] * (fx - 1) + GY[d] * (fy - 1);
			p += (q - p) * u; s += (w - s) * u; return (p + (s - p) * v) * 1.5;
		}
		return n2;
	}

	/* The places. side: how steep the ground falls (-) or rises (+) left and right of the trail; free: how far from the trail you may ride;
	   hills / mount: size of the hills near and the mountains far; floor: height of the valley floor as a part of the trail's height. */
	var PLACES = {
		ridge: { name: "Green Ridge", note: "Grass and wildflowers on a long ridge, the sea on both sides", drop: 0.05, left: [-0.72, 0.16], right: [-0.55, 0.34], hills: 20, mount: 120, floor: 0, free: 13, cliff: 34, bend: 1, wide: 5, terr: 0 },
		autumn: { name: "Autumn Woods", note: "Golden birches and maples above a quiet bay", drop: 0.045, left: [-0.45, 0.2], right: [0.16, 0.3], hills: 26, mount: 210, floor: 0.35, free: 4.2, cliff: 12, bend: 1.15, wide: 6, terr: 0 },
		alpine: { name: "Alpine Meadows", note: "Pines, snowy peaks and a cold lake far below", drop: 0.055, left: [-0.58, 0.2], right: [0.34, 0.25], hills: 30, mount: 900, floor: 0.3, free: 9, cliff: 10, bend: 1, wide: 8, terr: 0 },
		lavender: { name: "Lavender Hills", note: "Purple fields, cypress trees and warm stone", drop: 0.036, left: [-0.34, 0.14], right: [0.02, 0.16], hills: 34, mount: 190, floor: 0.45, free: 6, cliff: 14, bend: 0.85, wide: 14, terr: 0 },
		mesa: { name: "Red Mesa", note: "Red rock, dry grass and a turquoise gulf", drop: 0.042, left: [-0.55, 0.22], right: [0.12, 0.4], hills: 42, mount: 330, floor: 0.12, free: 8, cliff: 40, bend: 0.95, wide: 11, terr: 1 }
	};
	var ORDER = ["ridge", "autumn", "alpine", "lavender", "mesa"];
	var LENGTHS = { 2: "Short (about 5 minutes)", 5: "Medium (about 12 minutes)", 10: "Long (about 25 minutes)" };

	/* One ride's landscape. W.len = length of the trail in metres; W.at(s) = the trail there; W.H(x, z) = height of the ground;
	   W.trail(x, z) = {d, s, th, e}: distance from the trail, distance along it, its direction and height. */
	function world(o) {
		var id = PLACES[o.place] ? o.place : "ridge", P = PLACES[id], len = clamp(+o.km || 5, 1, 20) * 1000, seed = String(o.seed || "1");
		var N = noiseMaker(id + ":" + seed), PRE = 500, POST = 900, n = PRE + len + POST + 1, i;
		// 1) the trail: a direction that wanders but never turns back, and a slope that rolls
		var tx = new Float64Array(n), tz = new Float64Array(n), th = new Float64Array(n), te = new Float64Array(n), w = new Float64Array(n), sum = 0;
		for (i = 0; i < n; i++) {
			var s = i - PRE, end = smooth(len - 40, len - 330, s), st = smooth(-20, 90, s);
			th[i] = P.bend * (0.95 * N(s / 210, 3.5) + 0.62 * N(s / 78, 17.5) + 0.2 * N(s / 34, 31.5)) * mix(0.25, 1, st) * mix(0.15, 1, end); th[i] = 1.15 * Math.tanh(th[i] / 1.15);
			w[i] = s < 0 ? 0.35 : s > len ? 0 : Math.max(-0.55, 1 + 1.5 * N(s / 240, 47.5) + 1.1 * N(s / 85, 61.5)) * mix(0.06, 1, end) * mix(0.8, 1, st);
			if (s >= 0 && s < len) sum += w[i];
		}
		var LOW = 2.4, top = LOW + P.drop * len, k = (top - LOW) / sum, x = 0, z = 0, e = top;
		for (i = PRE; i < n; i++) { tx[i] = x; tz[i] = z; te[i] = e; x += Math.sin(th[i]); z += Math.cos(th[i]); e -= w[i] * k; }
		x = 0; z = 0; e = top;
		for (i = PRE; i > 0; i--) { x -= Math.sin(th[i - 1]); z -= Math.cos(th[i - 1]); e += w[i - 1] * k; tx[i - 1] = x; tz[i - 1] = z; te[i - 1] = e; }
		// 2) the same by z, one entry a metre (the trail never turns back, so there is exactly one point for each z)
		var z0 = Math.ceil(tz[0]), z1 = Math.floor(tz[n - 1]), m = z1 - z0 + 1, X = new Float64Array(m), S = new Float64Array(m), T = new Float64Array(m), E = new Float64Array(m), j = 0;
		for (i = 0; i < m; i++) { var zz = z0 + i; while (j < n - 2 && tz[j + 1] < zz) j++; var f = (zz - tz[j]) / (tz[j + 1] - tz[j]); X[i] = mix(tx[j], tx[j + 1], f); S[i] = j + f - PRE; T[i] = mix(th[j], th[j + 1], f); E[i] = mix(te[j], te[j + 1], f); }
		var zEnd = tz[PRE + len];
		var last = { d: 0, s: 0, th: 0, e: 0 };
		function trail(px, pz, out) {
			out = out || {}; var u = clamp(pz - z0, 0, m - 1.001), a = Math.floor(u), g = u - a, t = T[a] + (T[a + 1] - T[a]) * g;
			out.d = -(px - (X[a] + (X[a + 1] - X[a]) * g)) * Math.cos(t); out.s = S[a] + (S[a + 1] - S[a]) * g; out.th = t; out.e = E[a] + (E[a + 1] - E[a]) * g; return out;
		}
		function at(s) { var u = clamp(s + PRE, 0, n - 1.001), a = Math.floor(u), g = u - a; return { x: mix(tx[a], tx[a + 1], g), z: mix(tz[a], tz[a + 1], g), y: mix(te[a], te[a + 1], g), th: mix(th[a], th[a + 1], g), slope: -w[a] * k }; }
		function H(px, pz) {
			trail(px, pz, last);
			var d = last.d, u = d < 0 ? -d : d, e = last.e, L = d < 0 ? P.left : P.right;
			var a = L[0] + L[1] * 1.5 * N(pz / 520, d < 0 ? 5.5 : 9.5), v = Math.max(0, u - P.wide * (1 + 0.5 * N(pz / 130, d < 0 ? 71.5 : 75.5)));
			var q = Math.sqrt(v * v + 900) - 30, h;
			if (a < 0) h = e + a * q * (1 + 0.35 * N(px / 260, pz / 260)); else { var R = 60 + 170 * (0.5 + 0.5 * N(pz / 900, 13.5)); h = e + R * (1 - Math.exp(-a * q / R)); }
			var far = smooth(20, 260, u);
			if (far > 0) h += far * P.hills * (N(px / 330, pz / 330) + 0.45 * N(px / 120 + 7, pz / 120));
			var mt = smooth(420, 2100, u);
			if (mt > 0) { var r = 1 - Math.abs(N(px / 1500 + 3.3, pz / 1500)), r2 = 1 - Math.abs(N(px / 520 + 9.1, pz / 520)); h += mt * P.mount * Math.max(0, r * r * 1.15 + r2 * r * 0.42 - 0.62); }
			var fl = d < 0 ? 0 : P.floor * smooth(12, 90, u) * e * (0.75 + 0.5 * N(px / 700, pz / 700)); if (fl > 0) { var kk = 45 * smooth(12, 90, u) + 1, hh = clamp(0.5 + 0.5 * (fl - h) / kk, 0, 1); h = mix(h, fl, hh) + kk * hh * (1 - hh) * smooth(12, 60, u); }
			// steps of rock (mesa)
			if (P.terr && u > 14) { var st = 26, y = h / st, b = Math.floor(y), c = y - b; h = mix(h, (b + smooth(0.55, 0.95, c)) * st, 0.8 * smooth(14, 90, u)); }
			// cliffs over the sea
			if (h < P.cliff && u > 12) { var cl = P.cliff * smooth(-0.5, 0.5, N(px / 300 + 40, pz / 300)), c2 = smooth(12, 60, u); if (cl > 4 && h < cl) h = mix(h, h > 0 ? cl * Math.pow(h / cl, 0.32) : h * 2, c2); }
			// the last metres: a beach that runs into the water
			var bz = pz - zEnd; if (bz > -120) { h = mix(h, Math.min(h, e + 0.8 * smooth(4, 14, u) * N(px / 40, pz / 40)), smooth(-120, 0, bz) * smooth(420, 160, u)); if (bz > 14) h -= Math.pow(bz - 14, 1.1) * 0.05 + smooth(40, 500, bz) * Math.max(0, h) * 1.02; }
			// small bumps beside the trail; the trail itself is a shallow groove
			var o1 = smooth(0.7, 6, u); if (o1 > 0) h += o1 * (0.55 * N(px / 17, pz / 17) + 0.2 * N(px / 5.5, pz / 5.5)); h -= 0.07 * (1 - smooth(0.35, 0.95, u));
			return h < -40 ? -40 : h;
		}
		return { id: id, place: P, seed: seed, len: len, top: top, zEnd: zEnd, zMin: z0, zMax: z1, N: N, trail: trail, at: at, H: H,
			slopeAt: function (px, pz, dx, dz, q) { q = q || 1; return (H(px + dx * q, pz + dz * q) - H(px - dx * q, pz - dz * q)) / (2 * q); } };
	}

	/* The bike. Everything a rolling bicycle feels: gravity along the slope, rolling resistance (more on grass), air drag, brakes that cannot
	   beat the tyres' grip, pedalling with a power in watts, and curves ridden by leaning: turn rate = g tan(lean) / speed. */
	var BIKE = { m: 86, cda: 0.5, crrTrail: 0.016, crrGrass: 0.045, crrSand: 0.09, mu: 0.75, maxLean: 0.6, L: 1.15, brake: 5.2, watts: 170 };
	function bikeAt(W, s) { var p = W.at(s || 0); return { x: p.x, z: p.z, psi: p.th, v: 0, lean: 0, dl: 0, bar: 0, s: s || 0, d: 0, dist: 0, t: 0, grade: 0, brk: 0, ped: 0, alat: 0, on: true, end: false, e0: 0 }; }
	/* c = {steer -1..1 (+ = right), brake 0..1, pedal 0..1, assist 0..1 (how much the trail pulls), wind: tail wind m/s} */
	var tr = {};
	function step(b, W, c, dt) {
		var dx = Math.sin(b.psi), dz = Math.cos(b.psi);
		W.trail(b.x, b.z, tr); b.s = tr.s; b.d = tr.d;
		var g = W.slopeAt(b.x, b.z, dx, dz, 0.8), cs = 1 / Math.sqrt(1 + g * g), sn = g * cs, N = BIKE.m * G * cs, u = Math.abs(b.d);
		b.grade = g; b.on = u < 0.75;
		var crr = b.on ? BIKE.crrTrail : BIKE.crrGrass; if (tr.e < 3.4 && W.len - b.s < 60) crr = BIKE.crrSand;
		var va = b.v - (c.wind || 0), F = -BIKE.m * G * sn - 0.5 * RHO * BIKE.cda * va * Math.abs(va), res = crr * N;
		b.brk += (clamp(c.brake || 0, 0, 1) - b.brk) * Math.min(1, dt * 7); b.ped += (clamp(c.pedal || 0, 0, 1) - b.ped) * Math.min(1, dt * 3);
		res += Math.min(b.brk * BIKE.brake * BIKE.m, BIKE.mu * N * 0.85);
		F += b.ped * Math.min(BIKE.watts * (c.power || 1) / Math.max(b.v, 0.6), 190 * (c.power || 1));
		if (b.v > 0.02 || Math.abs(F) > res) { var a = (F - (b.v > 0 ? res : res * Math.sign(F))) / BIKE.m, nv = b.v + a * dt; b.v = nv < 0 ? 0 : nv; } else b.v = 0;
		// steering: the rider asks for a lean; the bike gets there in about a third of a second
		var st = clamp(c.steer || 0, -1, 1), lim = Math.min(BIKE.maxLean, Math.atan(BIKE.mu * 0.8)), want;
		if (b.v < 0.05) want = 0; else want = st * lim * smooth(0.2, 5, b.v);
		// away from the trail the bike turns back by itself, long before a tree or an edge
		var free = W.place.free, out = c.assist ? smooth(0.5, 3.5, u) * c.assist : 0; out = Math.max(out, smooth(free * 0.45, free * 0.9, u)); if (b.s > W.len - 5) out = 0;
		if (out > 0 && b.v > 0.1) { var tb = pursuit(b, W); want = mix(want, clamp(tb, -lim, lim), out); }
		b.dl += ((want - b.lean) * 42 - b.dl * 11) * dt; b.lean = clamp(b.lean + b.dl * dt, -0.75, 0.75);
		var yaw = b.v > 0.05 ? G * Math.tan(b.lean) / Math.max(b.v, 2.2) * Math.min(1, b.v / 2.2) : 0;
		b.alat = yaw * b.v; b.psi -= yaw * dt;             // + lean = right = toward -x
		b.bar = b.v > 0.4 ? clamp(Math.atan(BIKE.L * yaw / Math.max(b.v, 1)) - b.dl * 0.05, -0.6, 0.6) : b.bar * (1 - Math.min(1, dt * 2));
		var ds = b.v * cs * dt; b.x += Math.sin(b.psi) * ds; b.z += Math.cos(b.psi) * ds; b.dist += b.v * dt; b.t += dt;
		// the end of the trail: the sand stops you before the water
		if (b.s > W.len + 4) { b.v *= Math.max(0, 1 - dt * 1.6); if (b.v < 0.15) b.v = 0; }
		b.end = b.s > W.len - 12 && b.v < 0.3;
		return b;
	}
	/* the lean that takes the bike back to the trail a little ahead */
	function pursuit(b, W) {
		var la = 3.5 + b.v * 0.85, p = W.at(b.s + la), dx = p.x - b.x, dz = p.z - b.z, L2 = dx * dx + dz * dz, al = Math.atan2(dx, dz) - b.psi;
		while (al > Math.PI) al -= 2 * Math.PI; while (al < -Math.PI) al += 2 * Math.PI;
		var curv = 2 * Math.sin(al) / Math.sqrt(L2 || 1);   // + = left
		return Math.atan(-curv * b.v * b.v / G);
	}
	/* "Just ride": steer along the trail, brake for bends and when it gets faster than the chosen pace, pedal when it gets slow */
	function autopilot(b, W, pace) {
		var lim = Math.min(BIKE.maxLean, Math.atan(BIKE.mu * 0.8)), v = b.v, tgt = pace, i;
		for (i = 2; i < 34; i += 4) { var c = Math.abs(W.at(b.s + i + 4).th - W.at(b.s + i).th) / 4, vc = Math.sqrt(2.3 / Math.max(c, 1e-4)); vc = Math.sqrt(vc * vc + 2 * 1.1 * i); if (vc < tgt) tgt = vc; }
		var left = W.len - 3 - b.s; tgt = Math.min(tgt, left > 0 ? Math.sqrt(2 * 0.55 * left) + 0.35 : 0);
		var steer = clamp(pursuit(b, W) / (lim * smooth(0.2, 5, v) || 1), -1, 1);
		return { steer: steer, brake: left < 0.5 ? 0.5 : clamp((v - tgt) * 0.45, 0, 0.7), pedal: left < 2 ? 0 : clamp((Math.min(tgt, pace) * 0.86 - v) * 0.7, 0, 1), assist: 0, power: pace > 9 ? 1.5 : 1, tgt: tgt };
	}
	/* what a bike rolls at on a steady slope with nobody braking (for the page's table) */
	function rollSpeed(grade, crr) { var c = 1 / Math.sqrt(1 + grade * grade), f = BIKE.m * G * (grade * c - (crr || BIKE.crrTrail) * c); return f <= 0 ? 0 : Math.sqrt(f / (0.5 * RHO * BIKE.cda)); }

	/* breathing patterns: seconds in, hold, out, hold */
	var BREATH = { calm: { name: "Calm: 4 in, 6 out", p: [4, 0, 6, 0] }, even: { name: "Even: 5.5 in, 5.5 out", p: [5.5, 0, 5.5, 0] }, box: { name: "Box: 4 in, 4 hold, 4 out, 4 hold", p: [4, 4, 4, 4] }, deep: { name: "4-7-8: 4 in, 7 hold, 8 out", p: [4, 7, 8, 0] } };
	function breath(id, t) {
		var p = (BREATH[id] || BREATH.calm).p, all = p[0] + p[1] + p[2] + p[3], u = ((t % all) + all) % all, n = Math.floor(t / all), W = ["Breathe in", "Hold", "Breathe out", "Hold"];
		for (var i = 0; i < 4; i++) { if (u < p[i]) { var f = u / p[i], e = 0.5 - 0.5 * Math.cos(Math.PI * f); return { i: i, word: W[i], left: Math.ceil(p[i] - u), size: i === 0 ? e : i === 1 ? 1 : i === 2 ? 1 - e : 0, n: n }; } u -= p[i]; }
		return { i: 0, word: W[0], left: p[0], size: 0, n: n };
	}

	/* picture quality from measured frame times: down fast, up slowly and only when there is room; a level that failed is not tried again soon */
	function governor(level, max) {
		var g = { level: level, max: max, ms: 16, bad: 0, good: 0, block: {}, t: 0 };
		g.add = function (dt) {
			var ms = dt * 1000; if (!(ms > 0) || ms > 250) return false;     // a tab that was hidden, a stall while loading
			g.t += dt; g.ms += (ms - g.ms) * 0.06;
			if (g.t < 1.2) return false;
			if (g.ms > 23) { g.bad += dt; g.good = 0; } else if (g.ms < 17.6) { g.good += dt; g.bad = 0; } else { g.bad = Math.max(0, g.bad - dt); g.good = 0; }
			if (g.bad > (g.ms > 40 ? 0.5 : 1.4) && g.level > 0) { g.block[g.level] = (g.block[g.level] || 0) + 1; g.level--; g.bad = g.good = g.t = 0; g.ms = 17; return true; }
			if (g.good > 7 && g.level < g.max && !(g.block[g.level + 1] > 0)) { g.level++; g.good = g.bad = g.t = 0; return true; }
			return false;
		};
		return g;
	}

	/* the short code of a ride for links: place letter + km + seed, for example r5-k3x9 */
	function code(o) { return ORDER.indexOf(o.place) + "-" + (o.km || 5) + "-" + o.seed; }
	function parse(c) { var m = /^(\d)-(\d{1,2})-([a-z0-9]{1,12})$/i.exec(String(c || "")); if (!m || !ORDER[+m[1]] || !LENGTHS[+m[2]]) return null; return { place: ORDER[+m[1]], km: +m[2], seed: m[3].toLowerCase() }; }

	var A = { G: G, PLACES: PLACES, ORDER: ORDER, LENGTHS: LENGTHS, BIKE: BIKE, BREATH: BREATH, clamp: clamp, smooth: smooth, mix: mix, rng: rng, hashStr: hashStr, noiseMaker: noiseMaker, world: world, bikeAt: bikeAt, step: step, pursuit: pursuit, autopilot: autopilot, rollSpeed: rollSpeed, breath: breath, governor: governor, code: code, parse: parse };
	if (typeof module !== "undefined" && module.exports) module.exports = A; else root.MESRide = A;
})(typeof self !== "undefined" ? self : this);

/* MESRideKit: the shared outdoor scenery of the calm ride pages (bike-ride, vancouver-train-ride): sky with a day cycle, clouds, sea, ground tiles with
   levels of detail, grass, plants, and the building blocks for ride sounds. Needs three.js (MESSport3D.load()). Put into a page with js_parts.
   Everything is drawn with its own shaders that share the uniforms K.U, so the haze, the sun and the clouds' shadows always agree. */
(function () {
	"use strict";
	if (typeof window === "undefined" || window.MESRideKit) return;
	var T, K = window.MESRideKit = {};
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
	function hash(n) { n = Math.imul(n ^ (n >>> 15), 2246822519); n = Math.imul(n ^ (n >>> 13), 3266489917); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
	function cellRng(x, z, k) { var a = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ Math.imul(k || 1, 83492791)) >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
	K.cellRng = cellRng; K.hash = hash;

	/* ---- textures made in the page ---- */
	function tileNoise(n, per, oct, seed) {
		var out = new Float32Array(n * n), amp = 1, tot = 0;
		for (var o = 0; o < oct; o++) {
			var p = per << o, g = new Float32Array(p * p * 2); for (var i = 0; i < p * p; i++) { var a = hash(i * 7 + seed * 1013 + o * 77) * 6.2832; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
			for (var y = 0; y < n; y++) { var fy = y / n * p, Y = Math.floor(fy), v = fy - Y, vv = v * v * v * (v * (v * 6 - 15) + 10), Y1 = (Y + 1) % p;
				for (var x = 0; x < n; x++) { var fx = x / n * p, X = Math.floor(fx), u = fx - X, uu = u * u * u * (u * (u * 6 - 15) + 10), X1 = (X + 1) % p, q = (Y * p + X) * 2, r = (Y * p + X1) * 2, s = (Y1 * p + X) * 2, t = (Y1 * p + X1) * 2;
					var A = g[q] * u + g[q + 1] * v, B = g[r] * (u - 1) + g[r + 1] * v, C = g[s] * u + g[s + 1] * (v - 1), D = g[t] * (u - 1) + g[t + 1] * (v - 1); A += (B - A) * uu; C += (D - C) * uu; out[y * n + x] += (A + (C - A) * vv) * amp; } }
			tot += amp; amp *= 0.52;
		}
		for (i = 0; i < out.length; i++) out[i] = clamp(0.5 + out[i] / tot * 1.25, 0, 1); return out;
	}
	function dataTex(n, d) { var t = new T.DataTexture(d, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }
	function noiseTex() {
		var n = 256, a = tileNoise(n, 4, 5, 1), b = tileNoise(n, 8, 5, 2), c = tileNoise(n, 32, 3, 3), e = tileNoise(n, 5, 6, 4), d = new Uint8Array(n * n * 4);
		for (var i = 0; i < n * n; i++) { d[i * 4] = a[i] * 255; d[i * 4 + 1] = b[i] * 255; d[i * 4 + 2] = c[i] * 255; d[i * 4 + 3] = e[i] * 255; } return dataTex(n, d);
	}
	function waveTex() {
		var n = 256, h = tileNoise(n, 10, 4, 9), d = new Uint8Array(n * n * 4);
		for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) { var i = y * n + x, dx = h[y * n + (x + 1) % n] - h[y * n + (x + n - 1) % n], dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]; d[i * 4] = clamp(128 + dx * 900, 0, 255); d[i * 4 + 1] = clamp(128 + dy * 900, 0, 255); d[i * 4 + 2] = h[i] * 255; d[i * 4 + 3] = 255; } return dataTex(n, d);
	}
	/* a clump of leaves (white, tinted by the plant) on a clear ground */
	function leafTex(kind) {
		var c = document.createElement("canvas"); c.width = c.height = 128; var g = c.getContext("2d"), r = cellRng(3, 5, kind === "needle" ? 9 : 2);
		for (var i = 0; i < (kind === "needle" ? 150 : 62); i++) {
			var a = r() * 6.283, d = Math.sqrt(r()) * 47, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, l = 150 + 105 * r() | 0; g.save(); g.translate(x, y); g.rotate(kind === "needle" ? a + (r() - 0.5) : r() * 6.283); g.fillStyle = "rgb(" + l + "," + l + "," + l + ")"; g.beginPath();
			if (kind === "needle") g.ellipse(0, 0, 13, 1.7, 0, 0, 7); else g.ellipse(0, 0, 11 + 4 * r(), 6 + 2 * r(), 0, 0, 7); g.fill(); g.restore();
		}
		var im = g.getImageData(0, 0, 128, 128), D = im.data; for (i = 0; i < D.length; i += 4) if (D[i + 3] < 8) { D[i] = D[i + 1] = D[i + 2] = 200; }
		var t = new T.DataTexture(new Uint8Array(D.buffer), 128, 128, T.RGBAFormat); t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
	}

	/* ---- what all shaders share ---- */
	K.GLSL = [
		"uniform vec3 uSun,uSunCol,uTop,uHor,uGlow,uAmbS,uAmbG,uEye;uniform float uTime,uFog,uCover,uNight,uMist,uWindS;uniform sampler2D uNz;uniform vec2 uWind;",
		"vec3 skyBase(vec3 d){float y=clamp(d.y,0.,1.);vec3 c=mix(uHor,uTop,1.-exp(-y*3.6));float s=max(dot(d,uSun),0.);float l=1.-smoothstep(0.,.55,y);c+=uGlow*(pow(s,5.)*.45*l+pow(s,40.)*.4+pow(s,400.)*.9*(1.-uNight));return mix(c,uHor*1.02,uMist*(1.-smoothstep(0.,.5,y))*.7);}",
		"float cloudShade(vec2 p){float n=texture2D(uNz,p/3600.+uWind*uTime*.00022).r*.65+texture2D(uNz,p/1300.-uWind*uTime*.0003).g*.35;return 1.-smoothstep(.62-uCover*.34,.80-uCover*.3,n)*.62;}",
		"vec3 haze(vec3 c,vec3 w){vec3 v=w-uEye;float d=length(v);v/=d;float hf=uMist*.8+(1.-uMist*.8)*exp(-max(0.,(w.y+uEye.y)*.5)*.0016);float f=1.-exp(-pow(d*uFog*(.35+.65*hf),1.15));return mix(c,skyBase(normalize(vec3(v.x,max(v.y,.015),v.z))),f);}",
		"vec3 grade(vec3 c){float l=dot(c,vec3(.2126,.7152,.0722));return max(vec3(0.),mix(vec3(l),c,.83-.22*uNight));}",
		"vec3 lit(vec3 a,vec3 n,float sh){float l=max(dot(n,uSun),0.);return a*(uSunCol*l*sh+mix(uAmbG,uAmbS,n.y*.5+.5));}"
	].join("\n");
	K.END = "\ngl_FragColor.rgb=grade(gl_FragColor.rgb);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>";

	/* time of day: [hour, zenith, horizon, glow round the sun, sun light, light from the sky, light from the ground, brightness of the sun, night] */
	var DAY = [
		[0, "#0a1430", "#1a2c52", "#22355c", "#9db8ff", "#374a7a", "#16213a", 1.05, 1], [4.6, "#0c1838", "#22365f", "#2c3f68", "#9db8ff", "#3a4c7c", "#18233c", 1.0, 1],
		[5.7, "#28457f", "#c98f8f", "#ff9a62", "#ff9d6b", "#6a76a8", "#3a3340", 0.7, 0.35], [6.6, "#3f73b8", "#f2c4a0", "#ffb061", "#ffb27a", "#90a5cc", "#55504a", 1.9, 0], [8.5, "#3478cf", "#c3dbee", "#ffe0ae", "#ffe6c0", "#a3c0e6", "#666a55", 2.8, 0],
		[12, "#2a6cc8", "#b5d5ef", "#fff0cc", "#fff4e0", "#a9c8ee", "#6a7058", 3.1, 0], [15.5, "#2f70c6", "#c2d8ea", "#ffe3b0", "#ffeccb", "#a6c2e6", "#6b6a55", 2.9, 0], [17.6, "#3f73b4", "#f0cfa0", "#ffb45a", "#ffcf90", "#b4bcd6", "#7a6c58", 2.7, 0],
		[18.7, "#3c5f9e", "#f5a978", "#ff8a3a", "#ffae70", "#a9a8cc", "#75606a", 2.1, 0.02], [19.5, "#243d78", "#c97a80", "#ff6d4a", "#f09a80", "#7f86b8", "#4c4558", 0.8, 0.35], [20.6, "#101d44", "#33406c", "#40486e", "#9db8ff", "#3f5080", "#1a2540", 0.9, 0.9], [24, "#0a1430", "#1a2c52", "#22355c", "#9db8ff", "#374a7a", "#16213a", 1.05, 1]
	];
	K.sunAt = function (h, az0, az1) {
		var day = h > 5.6 && h < 19.7, u = day ? (h - 5.6) / 14.1 : (((h + 24 - 19.7) % 24) / 9.9), el = day ? Math.max(0.035, Math.sin(u * Math.PI) * 1.02) : 0.25 + Math.sin(u * Math.PI) * 0.5, az = day ? az0 + (az1 - az0) * u : 0.9 - 1.2 * u;
		return { x: Math.sin(az) * Math.cos(el), y: Math.sin(el), z: Math.cos(az) * Math.cos(el), day: day };
	};
	/* o = {hour, cover 0..1, mist 0..1, far: metres you can see, az: [sunrise, sunset] measured from +z} */
	K.setSky = function (o) {
		var h = ((o.hour % 24) + 24) % 24, i = 0; while (i < DAY.length - 2 && DAY[i + 1][0] <= h) i++;
		var a = DAY[i], b = DAY[i + 1], f = (h - a[0]) / (b[0] - a[0]), U = K.U, c = K._c || (K._c = new T.Color()), az = o.az || [-0.95, 0.42];
		function col(u, k, m) { u.value.set(a[k]).lerp(c.set(b[k]), f).multiplyScalar(m || 1); }
		var cov = o.cover || 0, mi = o.mist || 0, dim = 1 - 0.72 * smooth(0.45, 1, cov) - 0.2 * mi, br = a[7] + (b[7] - a[7]) * f, night = a[8] + (b[8] - a[8]) * f;
		col(U.uTop, 1); col(U.uHor, 2); col(U.uGlow, 3, dim); col(U.uSunCol, 4, br * dim); col(U.uAmbS, 5, 1.05); col(U.uAmbG, 6, 1);
		var g = (U.uHor.value.r + U.uHor.value.g + U.uHor.value.b) / 3, gr = 0.75 * smooth(0.4, 1, cov) + 0.35 * mi; c.setRGB(g * 0.92, g * 0.97, g * 1.04); U.uTop.value.lerp(c, gr * 0.85); U.uHor.value.lerp(c, gr * 0.6);
		var s = K.sunAt(h, az[0], az[1]); U.uSun.value.set(s.x, s.y, s.z).normalize(); U.uCover.value = cov; U.uMist.value = mi; U.uNight.value = night; U.uFog.value = 1 / ((o.far || 5200) * Math.exp(-5.2 * mi) * (1 - 0.35 * smooth(0.5, 1, cov))); K.sky = { sun: s, night: night, dim: dim, light: br * dim };
	};

	K.init = function (three) {
		T = K.T = three; if (K.U) return K;
		K.U = { uSun: { value: new T.Vector3(0, 1, 0) }, uSunCol: { value: new T.Color() }, uTop: { value: new T.Color() }, uHor: { value: new T.Color() }, uGlow: { value: new T.Color() }, uAmbS: { value: new T.Color() }, uAmbG: { value: new T.Color() }, uEye: { value: new T.Vector3() }, uTime: { value: 0 }, uFog: { value: 0.0002 }, uCover: { value: 0.3 }, uNight: { value: 0 }, uMist: { value: 0 }, uWindS: { value: 1 }, uWind: { value: new T.Vector2(0.8, 0.6) }, uNz: { value: noiseTex() } };
		K.waves = { value: waveTex() }; K.leaf = { value: leafTex("leaf") }; K.needle = { value: leafTex("needle") }; return K;
	};
	K.mat = function (o) {
		var u = {}, k; for (k in K.U) u[k] = K.U[k]; for (k in (o.uniforms || {})) u[k] = o.uniforms[k];
		return new T.ShaderMaterial({ uniforms: u, vertexShader: K.GLSL + "\n" + o.vs, fragmentShader: K.GLSL + "\n" + o.fs, side: o.side || T.FrontSide, transparent: !!o.transparent, depthWrite: o.depthWrite !== false, blending: o.add ? T.AdditiveBlending : T.NormalBlending });
	};

	/* ---- sky, sea ---- */
	K.skyDome = function (o) {
		o = o || {};
		var m = new T.Mesh(new T.SphereGeometry(1, 40, 24), K.mat({ side: T.BackSide, depthWrite: false, uniforms: { uAurora: K.aurora = { value: 0 }, uCloudQ: K.cloudQ = { value: 1 } },
			vs: "varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position*100.,1.);gl_Position=p.xyww;}",
			fs: ["varying vec3 vD;uniform float uAurora,uCloudQ;float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",
				"float dens(vec2 p){float a=texture2D(uNz,p*.055+uWind*uTime*.0006).r;float b=texture2D(uNz,p*.16+uWind*uTime*.0011).a;float c=texture2D(uNz,p*.47-uWind*uTime*.0009).g;return a*.55+b*.3+c*.15;}",
				"void main(){vec3 d=normalize(vD);vec3 c=skyBase(vec3(d.x,max(d.y,0.),d.z));float s=dot(d,uSun);",
				"if(uNight>.02&&d.y>0.){vec2 g=vec2(atan(d.x,d.z)*70.,asin(clamp(d.y,-1.,1.))*70.);g.x*=max(.25,cos(asin(clamp(d.y,-1.,1.))));vec2 id=floor(g),f=fract(g)-.5;float r=h21(id);if(r>.86){vec2 o=(vec2(h21(id+3.1),h21(id+7.7))-.5)*.6;float tw=.75+.25*sin(uTime*(1.+r*3.)+r*90.);c+=vec3(.85,.92,1.)*smoothstep(.09*(r-.6)*2.,0.,length(f-o))*tw*uNight*smoothstep(.02,.25,d.y)*(r-.8)*6.;}}",
				"if(uAurora>.01&&d.y>.03){float x=atan(d.x,d.z);for(int i=0;i<3;i++){float k=float(i);float w=texture2D(uNz,vec2(x*.21+k*.31+uTime*.0016,k*.37+uTime*.0011)).r;float y0=.13+k*.09+(w-.5)*.55;float rr=texture2D(uNz,vec2(x*1.9+uTime*.004,k*.2)).b;float a=smoothstep(y0-.015,y0+.02,d.y)*exp(-(d.y-y0)*(5.5-k))*(.35+.95*rr);c+=mix(vec3(.10,.95,.45),vec3(.45,.25,.95),smoothstep(0.,.35,d.y-y0))*a*uAurora*.34*uNight;}}",
				"float disc=uNight>.5?smoothstep(.99955,.9997,s):smoothstep(.99965,.99985,s);c+=(uNight>.5?vec3(1.4,1.45,1.5)*(.75+.5*texture2D(uNz,d.xy*9.).r):uSunCol*5.)*disc*(1.-uMist*.8);if(uNight>.5)c+=vec3(.25,.3,.42)*pow(max(s,0.),260.)*.5;",
				"if(d.y>.012){vec2 p=d.xz/(d.y+.11)*2.2+uEye.xz*.00035;float n=dens(p),e=.60-uCover*.36;float a=smoothstep(e,e+.17,n)*smoothstep(.012,.16,d.y);if(a>.003){float q=uCloudQ>.5?dens(p+uSun.xz*.35):n;float li=clamp(1.-(q-n)*3.2-(n-e)*1.1,.25,1.25);vec3 cc=uAmbS*1.0+uSunCol*.34*li+uGlow*pow(max(s,0.),8.)*.5*(1.-smoothstep(0.,.25,n-e));cc=mix(cc,c,.12+.55*(1.-smoothstep(.02,.22,d.y)));c=mix(c,cc,a*(.94-uMist*.3));}}",
				"gl_FragColor=vec4(c,1.);" + K.END + "}"].join("\n") }));
		m.frustumCulled = false; m.renderOrder = -10; return m;
	};
	K.water = function (o) {
		o = o || {}; var g = new T.PlaneGeometry(2, 2, 1, 1); g.rotateX(-Math.PI / 2);
		var geo = new T.CircleGeometry(1, 48); geo.rotateX(-Math.PI / 2);
		var m = new T.Mesh(geo, K.mat({ uniforms: { uWv: K.waves, uDeep: { value: new T.Color(o.deep || "#0b3d5c") }, uShal: { value: new T.Color(o.shallow || "#1f7f8c") }, uRough: { value: o.rough || 1 } },
			vs: "varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
			fs: ["varying vec3 vW;uniform sampler2D uWv;uniform vec3 uDeep,uShal;uniform float uRough;void main(){vec3 v=normalize(vW-uEye);float d=distance(vW,uEye);vec2 p=vW.xz;",
				"vec2 n=(texture2D(uWv,p/19.+uWind*uTime*.02).rg-.5)*.55*exp(-d*.004)+(texture2D(uWv,p.yx/63.-uWind*uTime*.011).rg-.5)*.75*exp(-d*.0012)+(texture2D(uWv,p/310.+uWind.yx*uTime*.004).rg-.5)*.7;",
				"n*=uRough*.62;vec3 N=normalize(vec3(n.x,1.,n.y));float f=.02+.98*pow(1.-max(dot(-v,N),0.),5.);f=min(f,.86);vec3 r=reflect(v,N);r.y=abs(r.y)+.01;float sh=cloudShade(p);float big=texture2D(uNz,p/1700.+uTime*.0002).r;",
				"vec3 c=mix(uDeep,uShal,smoothstep(.35,.75,big)*.55+.1)*(uSunCol*.30*sh*max(uSun.y,.12)+uAmbS*.62);c=mix(c,skyBase(normalize(r)),f);float g=pow(max(dot(normalize(r),uSun),0.),240.);c+=uSunCol*g*3.2*sh+uSunCol*pow(max(dot(normalize(r),uSun),0.),24.)*.10*sh;",
				"float cap=smoothstep(.74,.86,texture2D(uWv,p/41.+uWind*uTime*.016).b*.6+texture2D(uNz,p/230.).g*.4)*exp(-d*.0009)*uRough;c=mix(c,(uSunCol*.3+uAmbS)*.9,cap*.45);",
				"gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}"].join("\n") }));
		m.scale.set(16000, 1, 16000); m.frustumCulled = false; m.renderOrder = 5; return m;
	};

	/* ---- the ground: square tiles, small ones near you, big ones far away; each has a skirt that hides the seams ----
	   o = {mat, at(x, z, out) -> height, writes out.a and out.b for the shader, min: smallest tile, root: biggest, n: cells a side, split} */
	K.Ground = function (o) {
		var self = this, N = o.n || 32, M = N + 3, group = this.group = new T.Group(), tiles = {}, pool = [], h = new Float32Array(M * M), ax = new Float32Array(M * M), bx = new Float32Array(M * M), out = { a: 0, b: 0 }, queue = [], idx;
		var per = 4 * N, nv = (N + 1) * (N + 1) + per; this.o = o; this.count = 0;
		(function () { var a = [], x, z, w = N + 1; for (z = 0; z < N; z++) for (x = 0; x < N; x++) { var i = z * w + x; if ((x + z) & 1) a.push(i, i + w, i + 1, i + 1, i + w, i + w + 1); else a.push(i, i + w, i + w + 1, i, i + w + 1, i + 1); }
			var e = [], b = w * w; for (x = 0; x < N; x++) e.push(x); for (z = 0; z < N; z++) e.push(z * w + N); for (x = N; x > 0; x--) e.push(N * w + x); for (z = N; z > 0; z--) e.push(z * w); self.edge = e;
			for (i = 0; i < per; i++) { var p = e[i], q = e[(i + 1) % per], r = b + i, s = b + (i + 1) % per; a.push(p, q, r, q, s, r); } idx = new T.BufferAttribute(new Uint16Array(a), 1); })();
		function fresh() { var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(nv * 3), 3)); g.setAttribute("normal", new T.BufferAttribute(new Float32Array(nv * 3), 3)); g.setAttribute("ab", new T.BufferAttribute(new Float32Array(nv * 2), 2)); g.setIndex(idx); g.boundingSphere = new T.Sphere(); var m = new T.Mesh(g, o.mat); m.matrixAutoUpdate = false; return m; }
		function build(t) {
			var m = pool.pop() || fresh(), g = m.geometry, c = t.size / N, P = g.attributes.position.array, Q = g.attributes.normal.array, A = g.attributes.ab.array, i = 0, x, z, lo = 1e9, hi = -1e9;
			for (z = 0; z < M; z++) for (x = 0; x < M; x++) { h[i] = o.at(t.x + (x - 1) * c, t.z + (z - 1) * c, out); ax[i] = out.a; bx[i] = out.b; i++; }
			i = 0; for (z = 0; z <= N; z++) for (x = 0; x <= N; x++) { var k = (z + 1) * M + x + 1, y = h[k], nx = h[k - 1] - h[k + 1], nz = h[k - M] - h[k + M], ny = 2 * c, l = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz); P[i * 3] = t.x + x * c; P[i * 3 + 1] = y; P[i * 3 + 2] = t.z + z * c; Q[i * 3] = nx * l; Q[i * 3 + 1] = ny * l; Q[i * 3 + 2] = nz * l; A[i * 2] = ax[k]; A[i * 2 + 1] = bx[k]; if (y < lo) lo = y; if (y > hi) hi = y; i++; }
			var e = self.edge, drop = c * 1.1 + 0.3; for (var j = 0; j < per; j++, i++) { var p = e[j]; P[i * 3] = P[p * 3]; P[i * 3 + 1] = P[p * 3 + 1] - drop; P[i * 3 + 2] = P[p * 3 + 2]; Q[i * 3] = Q[p * 3]; Q[i * 3 + 1] = Q[p * 3 + 1]; Q[i * 3 + 2] = Q[p * 3 + 2]; A[i * 2] = A[p * 2]; A[i * 2 + 1] = A[p * 2 + 1]; }
			g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.ab.needsUpdate = true; g.boundingSphere.center.set(t.x + t.size / 2, (lo + hi) / 2, t.z + t.size / 2); g.boundingSphere.radius = Math.hypot(t.size * 0.71, (hi - lo) / 2 + drop);
			t.lo = lo; t.hi = hi; t.mesh = m; m.visible = false; group.add(m); self.count++;
		}
		function get(x, z, size) { var k = size + ":" + x + ":" + z; return tiles[k] || (tiles[k] = { x: x, z: z, size: size, mesh: null, seen: 0, k: k }); }
		var stamp = 0, ex, ey, ez;
		function dist(t) { var dx = Math.max(t.x - ex, 0, ex - t.x - t.size), dz = Math.max(t.z - ez, 0, ez - t.z - t.size), dy = t.mesh ? Math.max(0, ey - t.hi) : 0; return Math.sqrt(dx * dx + dz * dz + dy * dy); }
		/* shows t or its four children; true when that ground is covered */
		function walk(t) {
			t.seen = stamp; var want = t.size > o.min && dist(t) < t.size * (o.split || 1.05);
			if (!t.mesh) queue.push(t);
			if (want) { var s = t.size / 2, c = [get(t.x, t.z, s), get(t.x + s, t.z, s), get(t.x, t.z + s, s), get(t.x + s, t.z + s, s)], ready = true, i; for (i = 0; i < 4; i++) { c[i].seen = stamp; if (!c[i].mesh) { ready = false; queue.push(c[i]); } } if (ready) { for (i = 0; i < 4; i++) walk(c[i]); return; } }
			if (t.mesh) t.mesh.visible = true;
		}
		/* ms = time it may take now */
		this.update = function (x, y, z, ms) {
			ex = x; ey = y; ez = z; var t0 = performance.now(), R = o.root, a, b, n = 0;
			do {
				stamp++; queue.length = 0; group.children.forEach(function (m) { m.visible = false; }); var X = Math.floor(x / R - 0.5) * R, Z = Math.floor(z / R - 0.5) * R;
				for (a = -1; a <= 2; a++) for (b = -1; b <= 2; b++) if (!o.keep || o.keep(X + a * R, Z + b * R, R)) walk(get(X + a * R, Z + b * R, R));
				if (!queue.length) break;
				queue.sort(function (p, q) { return (q.size - p.size) || (dist(p) - dist(q)); }); var i = 0; do { build(queue[i++]); n++; } while (i < queue.length && performance.now() - t0 < ms);
			} while (performance.now() - t0 < ms);
			if (stamp % 30 === 0 || n > 20) for (var k in tiles) { var t = tiles[k]; if (stamp - t.seen > 240) { if (t.mesh) { group.remove(t.mesh); pool.push(t.mesh); t.mesh = null; self.count--; } delete tiles[k]; } }
			return queue.length;
		};
		this.dispose = function () { for (var k in tiles) if (tiles[k].mesh) { group.remove(tiles[k].mesh); tiles[k].mesh.geometry.dispose(); } pool.forEach(function (m) { m.geometry.dispose(); }); tiles = {}; pool = []; };
	};

	/* ---- small things near you (grass, flowers): one draw per cell ----
	   o = {geo, mat, cell, radius, max: instances a cell, fill(x0, z0, cell, rnd, put(x, y, z, turn, size, r, g, b))} */
	K.Field = function (o) {
		var group = this.group = new T.Group(), cells = {}, pool = [], self = this, last = ""; this.o = o; this.radius = o.radius; this.part = 1;
		function fresh() { var g = new T.InstancedBufferGeometry(); g.setIndex(o.geo.index); for (var k in o.geo.attributes) g.setAttribute(k, o.geo.attributes[k]); g.setAttribute("iPos", new T.InstancedBufferAttribute(new Float32Array(o.max * 4), 4)); g.setAttribute("iTint", new T.InstancedBufferAttribute(new Float32Array(o.max * 4), 4)); g.boundingSphere = new T.Sphere(); var m = new T.Mesh(g, o.mat); m.matrixAutoUpdate = false; return m; }
		function build(c) {
			var m = pool.pop() || fresh(), g = m.geometry, P = g.attributes.iPos.array, Q = g.attributes.iTint.array, n = 0, lo = 1e9, hi = -1e9;
			o.fill(c.x * o.cell, c.z * o.cell, o.cell, cellRng(c.x, c.z, o.key || 5), function (x, y, z, turn, size, r, gg, b) { if (n >= o.max) return; P[n * 4] = x; P[n * 4 + 1] = y; P[n * 4 + 2] = z; P[n * 4 + 3] = turn; Q[n * 4] = r; Q[n * 4 + 1] = gg; Q[n * 4 + 2] = b; Q[n * 4 + 3] = size; if (y < lo) lo = y; if (y > hi) hi = y; n++; });
			c.n = n; if (!n) { pool.push(m); c.mesh = null; c.done = true; return; } g.attributes.iPos.needsUpdate = g.attributes.iTint.needsUpdate = true; g.boundingSphere.center.set((c.x + 0.5) * o.cell, (lo + hi) / 2, (c.z + 0.5) * o.cell); g.boundingSphere.radius = o.cell * 0.72 + (hi - lo) / 2 + 1; c.mesh = m; c.done = true; group.add(m);
		}
		this.update = function (x, z, ms) {
			var C = o.cell, R = Math.ceil(self.radius / C), X = Math.floor(x / C), Z = Math.floor(z / C), t0 = performance.now(), list = [], i, j, k;
			for (k in cells) cells[k].keep = false;
			for (i = -R; i <= R; i++) for (j = -R; j <= R; j++) { var dx = (X + i + 0.5) * C - x, dz = (Z + j + 0.5) * C - z, d = Math.sqrt(dx * dx + dz * dz); if (d > self.radius + C * 0.7) continue; k = (X + i) + ":" + (Z + j); var c = cells[k] || (cells[k] = { x: X + i, z: Z + j, mesh: null, done: false }); c.keep = true; c.d = d; if (!c.done) list.push(c); }
			for (k in cells) { c = cells[k]; if (!c.keep) { if (c.mesh) { group.remove(c.mesh); pool.push(c.mesh); } delete cells[k]; } }
			var did = 0; if (list.length) { list.sort(function (a, b) { return a.d - b.d; }); while (did < list.length) { build(list[did++]); if (performance.now() - t0 > ms) break; } }
			for (k in cells) { c = cells[k]; if (c.mesh) c.mesh.geometry.instanceCount = Math.ceil(c.n * self.part * (1 - 0.62 * smooth(self.radius * 0.25, self.radius, c.d))); }
			if (o.mat.uniforms.uR) o.mat.uniforms.uR.value = self.radius; return list.length - did;
		};
		this.clear = function () { for (var k in cells) if (cells[k].mesh) { group.remove(cells[k].mesh); pool.push(cells[k].mesh); } cells = {}; };
		this.dispose = function () { this.clear(); pool.forEach(function (m) { m.geometry.dispose(); }); pool = []; };
	};

	/* ---- trees, rocks, houses: instanced, a detailed form near you and a light one far away ----
	   o = {cell, near, far, types: {name: {near: geo, far: geo, max, maxFar, reach}}, mat, fill(x0, z0, cell, rnd, put(type, x, y, z, turn, size, sy))} */
	K.Scatter = function (o) {
		var group = this.group = new T.Group(), cells = {}, S = {}, self = this, key = "", M = new T.Matrix4(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), p = new T.Vector3(), s = new T.Vector3(); this.near = o.near; this.far = o.far; this.cells = cells;
		function mesh(g, n) { var m = new T.InstancedMesh(g, o.mat, n); m.frustumCulled = false; m.count = 0; group.add(m); return m; }
		for (var k in o.types) { var t = o.types[k]; S[k] = { n: mesh(t.near, t.max), f: t.far ? mesh(t.far, t.maxFar || t.max) : null }; }
		function build(c) { c.L = {}; o.fill(c.x * o.cell, c.z * o.cell, o.cell, cellRng(c.x, c.z, o.key || 11), function (type, x, y, z, turn, size, sy) { q.setFromAxisAngle(up, turn); M.compose(p.set(x, y, z), q, s.set(size, size * (sy || 1), size)); (c.L[type] || (c.L[type] = [])).push.apply(c.L[type], M.elements); }); c.done = true; }
		this.update = function (x, z, ms) {
			var C = o.cell, X = Math.floor(x / C), Z = Math.floor(z / C), R = Math.ceil(self.far / C), t0 = performance.now(), k, i, j, c, list = [], now = X + ":" + Z + ":" + self.near + ":" + self.far;
			if (now !== key) { for (k in cells) cells[k].keep = false; for (i = -R; i <= R; i++) for (j = -R; j <= R; j++) { if (Math.hypot(i, j) * C > self.far + C) continue; k = (X + i) + ":" + (Z + j); c = cells[k] || (cells[k] = { x: X + i, z: Z + j, done: false }); c.keep = true; c.d = Math.hypot((X + i + 0.5) * C - x, (Z + j + 0.5) * C - z); } for (k in cells) if (!cells[k].keep) delete cells[k]; key = now; self.dirty = true; }
			for (k in cells) if (!cells[k].done) list.push(cells[k]);
			if (list.length) { list.sort(function (a, b) { return a.d - b.d; }); for (i = 0; i < list.length; i++) { build(list[i]); if (performance.now() - t0 > ms) { i++; break; } } self.left = list.length - i; self.wait = (self.wait || 0) + 1; if (!self.left || self.wait > 20) { self.dirty = true; self.wait = 0; } }
			if (!self.dirty) return self.left || 0; self.dirty = false;
			var cnt = {}, ty; for (ty in S) cnt[ty] = [0, 0];
			var order = []; for (k in cells) if (cells[k].done) order.push(cells[k]); order.sort(function (a, b) { return a.d - b.d; });
			order.forEach(function (c) { for (var ty in c.L) { var st = S[ty], t = o.types[ty], a = c.L[ty], nr = c.d < self.near || !st.f, m = nr ? st.n : st.f, w = nr ? 0 : 1, n = cnt[ty][w], room = m.instanceMatrix.count - n, add = Math.min(room, a.length / 16); if (add <= 0 || (t.reach && c.d > t.reach)) continue; m.instanceMatrix.array.set(add * 16 === a.length ? a : a.slice(0, add * 16), n * 16); cnt[ty][w] += add; } });
			for (ty in S) { S[ty].n.count = cnt[ty][0]; S[ty].n.instanceMatrix.needsUpdate = true; if (S[ty].f) { S[ty].f.count = cnt[ty][1]; S[ty].f.instanceMatrix.needsUpdate = true; } }
			return self.left || 0;
		};
		this.dispose = function () { group.children.slice().forEach(function (m) { group.remove(m); m.dispose(); }); };
	};

	/* ---- building shapes: a bag of triangles with colour, leaf picture (uv.x >= 0) and how much the wind moves them ---- */
	K.Bag = function () { this.p = []; this.n = []; this.c = []; this.u = []; };
	K.Bag.prototype.add = function (geo, o) {
		o = o || {}; var g = geo.index ? geo.toNonIndexed() : geo, m = o.m, P = g.attributes.position, c = new T.Color(o.color || "#fff"), c2 = o.color2 ? new T.Color(o.color2) : c, v = new T.Vector3(), i; if (m) { g = g.clone(); g.applyMatrix4(m); P = g.attributes.position; } if (o.flat || !g.attributes.normal) g.computeVertexNormals(); var N = g.attributes.normal, lo = 1e9, hi = -1e9; for (i = 0; i < P.count; i++) { lo = Math.min(lo, P.getY(i)); hi = Math.max(hi, P.getY(i)); }
		for (i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); var f = (v.y - lo) / Math.max(1e-6, hi - lo); this.p.push(v.x, v.y, v.z); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(c.r + (c2.r - c.r) * f, c.g + (c2.g - c.g) * f, c.b + (c2.b - c.b) * f, o.sway || 0); this.u.push(-1, o.glow || 0); } return this;
	};
	/* a card with a leaf clump at (x, y, z), light as if it sat on a ball around (cx, cy, cz) */
	K.Bag.prototype.leaf = function (x, y, z, size, cx, cy, cz, color, r, dark, sway, kind) {
		var n = new T.Vector3(x - cx, y - cy, z - cz).normalize(), a = new T.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), f = n.clone().multiplyScalar(0.55).add(a).normalize(), s = new T.Vector3().crossVectors(f, new T.Vector3(0.1, 1, 0.2)).normalize().multiplyScalar(size), t = new T.Vector3().crossVectors(s, f).normalize().multiplyScalar(size), c = new T.Color(color).multiplyScalar(dark), q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]], k = kind ? 2 : 0; n.y += 0.25; n.normalize();
		for (var i = 0; i < 6; i++) { var e = q[i]; this.p.push(x + s.x * e[0] + t.x * e[1], y + s.y * e[0] + t.y * e[1], z + s.z * e[0] + t.z * e[1]); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b, sway); this.u.push(k + (e[0] * 0.5 + 0.5) * 0.999, e[1] * 0.5 + 0.5); }
	};
	K.Bag.prototype.done = function () { var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(this.n, 3)); g.setAttribute("tint", new T.Float32BufferAttribute(this.c, 4)); g.setAttribute("uv", new T.Float32BufferAttribute(this.u, 2)); return g; };
	/* the material of all of them. uv.x: < 0 solid (uv.y > 0 = a light at night), 0..1 leaves, 2..3 needles */
	K.plantMat = function (o) {
		o = o || {}; return K.mat({ side: T.DoubleSide, uniforms: { uLeaf: K.leaf, uNeedle: K.needle, uVary: { value: o.vary === undefined ? 1 : o.vary }, uReach: { value: o.reach || 1e6 } },
			vs: ["attribute vec4 tint;varying vec3 vW,vN;varying vec4 vC;varying vec2 vU;uniform float uVary,uReach;void main(){vC=tint;vU=uv;",
				"#ifdef USE_INSTANCING\nmat4 M=modelMatrix*instanceMatrix;\n#else\nmat4 M=modelMatrix;\n#endif",
				"vec3 b=M[3].xyz;vec4 w=M*vec4(position,1.);vN=normalize(mat3(M)*normal);float h=fract(sin(dot(b.xz,vec2(12.98,78.23)))*43758.5);vec3 k=vec3(1.+(h-.5)*.34,1.+(fract(h*7.)-.5)*.2,1.+(fract(h*13.)-.5)*.3);vC.rgb*=mix(vec3(1.),k,uVary*step(0.,uv.x));",
				"float g=texture2D(uNz,w.xz/90.-uWind*uTime*.035).r;w.xz+=uWind*tint.a*uWindS*((g-.4)*1.5+.35*sin(uTime*2.1+b.x+position.y*1.4+position.x*3.));vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}"].join("\n"),
			fs: ["varying vec3 vW,vN;varying vec4 vC;varying vec2 vU;uniform sampler2D uLeaf,uNeedle;void main(){vec3 a=vC.rgb;vec3 n=normalize(vN);float tr=0.;",
				"if(vU.x>=0.){vec4 t=vU.x>1.5?texture2D(uNeedle,vec2(vU.x-2.,vU.y)):texture2D(uLeaf,vU);if(t.a<.42)discard;a*=t.r*1.15;tr=1.;}else if(!gl_FrontFacing)n=-n;",
				"float sh=cloudShade(vW.xz);float l=dot(n,uSun);l=mix(max(l,0.),max(l*.6+.4,0.),tr);vec3 c=a*(uSunCol*l*sh+mix(uAmbG,uAmbS,n.y*.5+.5));if(tr>.5){vec3 v=normalize(vW-uEye);c+=a*uSunCol*pow(max(dot(v,uSun),0.),6.)*.5*sh;}",
				"if(vU.x<0.&&vU.y>0.)c+=vec3(1.,.72,.36)*vU.y*(uNight*1.3+uMist*.1);gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}"].join("\n") });
	};

	/* ---- trees and rain, for every page ---- */
	var M = K.M = function (x, y, z, sx, sy, sz, rx, ry, rz) { return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz)); };
	var tree = K.tree = function (o) {   // o = {h, trunk colour, balls: [[x, y, z, r]], colours, cards, size}
			var b = new K.Bag(), r = K.cellRng(o.h * 10 | 0, o.cards, 3); b.add(new T.CylinderGeometry(o.tr * 0.6, o.tr, o.h, 6, 1, true), { m: M(0, o.h / 2, 0, 1), color: o.trunk, color2: o.trunk2 || o.trunk });
			var tot = 0; o.balls.forEach(function (q) { tot += q[3] * q[3]; });
			o.balls.forEach(function (q) { var n = Math.max(3, Math.round(o.cards * q[3] * q[3] / tot)); for (var i = 0; i < n; i++) { var y = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + q[0] * 9, s = Math.sqrt(1 - y * y), k = q[3] * (0.72 + 0.28 * r()), Y = q[4] || 1; b.leaf(q[0] + Math.cos(a) * s * k, q[1] + y * k * Y, q[2] + Math.sin(a) * s * k, o.size * (0.85 + 0.4 * r()), q[0], q[1] - q[3] * 0.25, q[2], o.colors[Math.floor(r() * o.colors.length)], r, 0.5 + 0.55 * (y * 0.5 + 0.5) + 0.15 * r(), o.sway || 0.12); } });
			return b.done();
		};
	K.both = function (o, few) { var f = {}; for (var k in o) f[k] = o[k]; f.cards = few || 13; f.size = o.size * (o.balls.length > 2 ? 2.0 : 2.1); f.balls = o.balls.length > 3 ? o.balls.slice(0, 3) : o.balls; return { near: tree(o), far: tree(f) }; };
	K.pine = function (near) { var b = new K.Bag(), r = K.cellRng(7, near ? 1 : 2, 3), H = 9.5; b.add(new T.CylinderGeometry(0.06, 0.2, H * 0.95, 6, 1, true), { m: M(0, H * 0.47, 0, 1), color: "#4a3a2a", color2: "#3c3026" }); var lv = near ? 11 : 5; for (var i = 0; i < lv; i++) { var f = i / (lv - 1), y = 1.3 + f * (H - 1.5), rad = 1.9 * (1 - f * 0.93) + 0.1, n = near ? Math.max(3, Math.round(9 - 6 * f)) : 3; for (var j = 0; j < n; j++) { var a = j / n * 6.283 + i * 1.3 + r() * 0.5, k = rad * (0.55 + 0.1 * r()); b.leaf(Math.cos(a) * k, y - rad * 0.18, Math.sin(a) * k, rad * (near ? 0.56 : 0.95) + 0.12, 0, y - 0.6, 0, ["#2f5230", "#294a2e", "#3b5f36"][j % 3], r, 0.55 + 0.6 * f * 0.8 + 0.2 * r(), 0.07, 1); } } return b.done(); };
	K.rain = function (nearest) { var n = 1500, p = new Float32Array(n * 6), i; for (i = 0; i < n; i++) { var a = K.hash(i * 5), b = K.hash(i * 5 + 1), c = K.hash(i * 5 + 2); p.set([a, b, c, a, b + 10, c], i * 6); } var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(p, 3)); var m = new T.LineSegments(g, K.mat({ transparent: true, depthWrite: false, uniforms: { uNr: { value: nearest || 0.3 } }, vs: "uniform float uNr;varying float vA;void main(){float e=step(5.,position.y);vec3 B=vec3(18.,12.,18.);vec3 q=vec3(position.x,position.y-e*10.,position.z)*B;q.y-=uTime*8.5;q.xz+=uWind*uTime*1.2;q=mod(q-uEye+B*.5,B)-B*.5+uEye;q.y+=e*.42;q.xz-=uWind*e*.06;vec4 v=viewMatrix*vec4(q,1.);vA=smoothstep(uNr,uNr+1.2,-v.z)*(1.-e*.6);gl_Position=projectionMatrix*v;}", fs: "varying float vA;void main(){gl_FragColor=vec4(uAmbS*1.2+uSunCol*.1,vA*.32);" + K.END + "}" })); m.frustumCulled = false; m.visible = false; m.renderOrder = 21; return m; };

	/* ---- sound: loops of noise and soft tones, all made here ---- */
	K.Sound = function () {
		var AC = null, nb, brown, master, L = {}, self = this; this.on = false; this.vol = 0.8;
		this.start = function () {
			try {
				if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return false; AC = self.ac = new C(); var n = AC.sampleRate * 4, i, b = 0; nb = AC.createBuffer(1, n, AC.sampleRate); brown = AC.createBuffer(1, n, AC.sampleRate); var d = nb.getChannelData(0), e = brown.getChannelData(0); for (i = 0; i < n; i++) { d[i] = Math.random() * 2 - 1; b = (b + 0.02 * d[i]) / 1.02; e[i] = b * 3.5; } for (i = 0; i < 2000; i++) { var f = i / 2000; e[n - 2000 + i] = e[n - 2000 + i] * (1 - f) + e[i] * f; }
					master = self.master = AC.createGain(); master.gain.value = 0; var cp = AC.createDynamicsCompressor(); master.connect(cp); cp.connect(AC.destination); }
				if (AC.state === "suspended") AC.resume(); self.on = true; self.volume(self.vol); return true;
			} catch (e2) { return false; }
		};
		this.volume = function (v) { self.vol = v; if (AC) master.gain.setTargetAtTime(self.on ? v : 0, AC.currentTime, 0.25); };
		this.stop = function () { self.on = false; if (AC) { master.gain.setTargetAtTime(0, AC.currentTime, 0.15); setTimeout(function () { if (!self.on && AC) AC.suspend(); }, 700); } };
		/* a lasting noise: name, volume, filter frequency; the filter kind and width are fixed at the first call */
		this.loop = function (name, vol, freq, type, q, src, slow) {
			if (!AC || !self.on) return; var l = L[name];
			if (!l) { l = L[name] = { n: AC.createBufferSource(), f: AC.createBiquadFilter(), g: AC.createGain() }; l.n.buffer = src === "brown" ? brown : nb; l.n.loop = true; l.f.type = type || "bandpass"; l.f.Q.value = q || 0.7; l.g.gain.value = 0; l.n.connect(l.f); l.f.connect(l.g); l.g.connect(master); l.n.start(0, Math.random() * 3); }
			l.g.gain.setTargetAtTime(vol, AC.currentTime, slow || 0.12); l.f.frequency.setTargetAtTime(freq, AC.currentTime, slow || 0.12);
		};
		this.hum = function (name, vol, freq, type, cut) {
			if (!AC || !self.on) return; var l = L[name];
			if (!l) { l = L[name] = { o: AC.createOscillator(), f: AC.createBiquadFilter(), g: AC.createGain() }; l.o.type = type || "sine"; l.f.type = "lowpass"; l.f.frequency.value = cut || 900; l.g.gain.value = 0; l.o.connect(l.f); l.f.connect(l.g); l.g.connect(master); l.o.start(); }
			l.g.gain.setTargetAtTime(vol, AC.currentTime, 0.08); l.o.frequency.setTargetAtTime(freq, AC.currentTime, 0.06);
		};
		this.tone = function (f0, f1, dur, vol, type, when, att) { if (!AC || !self.on) return; var t = AC.currentTime + (when || 0), o = AC.createOscillator(), g = AC.createGain(); o.type = type || "sine"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || 0.008)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03); };
		this.puff = function (freq, q, dur, vol, when, type) { if (!AC || !self.on) return; var t = AC.currentTime + (when || 0), n = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); n.buffer = nb; f.type = type || "bandpass"; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(f); f.connect(g); g.connect(master); n.start(t, Math.random() * 3); n.stop(t + dur + 0.02); };
		this.now = function () { return AC ? AC.currentTime : 0; };
	};
})();

/* MESSport: the small shared page kit of the sports games (curling, bowling, basketball; js_parts "../sport-kit/kit.js").
   var K = MESSport.kit("cu", "mes-curling:v1", defaults)
     K.$(name) = element "cu-<name>",  K.S settings (localStorage) + K.save(),  K.esc / clamp / toast / copy
     K.seg(name, key, fn)     a .tu-seg group bound to S[key];  K.sel(name, key, fn) a <select>;  K.chk(name, key, fn) a checkbox
     K.tabs(fn(tab))          the section tabs (data-t);  K.show(tab)
     K.sound.tone / noise     synthesised sounds, silent when S.snd is false;  K.soundButton(name)
     K.keys(fn(e, key))       key presses while the game is on screen and nobody is typing
     K.panel(onChange)        Fill window + Full screen (panel-view.js) on cu-view / cu-pbar / cu-stage
     K.zoom(fn() -> stage)    + and - buttons on the picture (.sp-zoom; each page says where in its app.css) and the keys + -
     K.banner(html, [{t, fn, main}]) / K.hideBanner()
     K.share(o)               main_js/score-share.js;  K.hiveBackup(el, app, get, put) = save / load settings on Hive */
(function () {
	"use strict";
	if (typeof window === "undefined" || window.MESSport) return;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function kit(p, KEY, defs) {
		var root = document.getElementById(p); if (!root) return null;
		var K = { root: root, S: defs, esc: esc, MOCK: /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search), TOUCH: typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches };
		var S = K.S;
		try { var sv = JSON.parse(localStorage.getItem(KEY) || "null"); if (sv) for (var k in sv) S[k] = sv[k]; } catch (e) { /* defaults */ }
		K.save = function () { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
		var $ = K.$ = function (id) { return document.getElementById(p + "-" + id); };
		K.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
		K.rnd = function () { return Math.random().toString(36).slice(2, 10); };
		K.ago = function (ms) { var m = Math.round(ms / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
		K.dark = function () { return document.body.classList.contains("dark-mode"); };
		var tt = 0;
		K.toast = function (msg, html) { var t = $("toast"); var f = document.fullscreenElement || document.querySelector(".mes-pfill"), h = f && f.contains && f !== document.documentElement ? f : t._home || (t._home = t.parentNode); if (!t._home) t._home = t.parentNode; if (t.parentNode !== h) h.appendChild(t); if (html) t.innerHTML = msg; else t.textContent = msg; t.classList.add("tu-toast--show"); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 4200); };
		K.copy = function (text, done) { if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { K.toast(done); }, function () { prompt("Copy this:", text); }); else prompt("Copy this:", text); };
		K.seg = function (id, key, fn) {
			var g = $(id);
			function sync() { [].forEach.call(g.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === String(S[key]))); }); }
			g.addEventListener("click", function (e) { var b = e.target.closest("button[data-v]"); if (!b) return; var v = b.getAttribute("data-v"); S[key] = /^-?\d+(\.\d+)?$/.test(v) ? +v : v; K.save(); sync(); if (fn) fn(S[key]); });
			sync(); return sync;
		};
		K.sel = function (id, key, fn) { var e = $(id); e.value = String(S[key]); if (e.selectedIndex < 0) e.selectedIndex = 0; e.addEventListener("change", function () { S[key] = /^-?\d+(\.\d+)?$/.test(e.value) ? +e.value : e.value; K.save(); if (fn) fn(S[key]); }); };
		K.chk = function (id, key, fn) { var e = $(id); e.checked = !!S[key]; e.addEventListener("change", function () { S[key] = e.checked; K.save(); if (fn) fn(S[key]); }); };
		var tabFn = null;
		K.show = function (t) {
			[].forEach.call($("tabs").querySelectorAll("[data-t]"), function (b) { var on = b.getAttribute("data-t") === t; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; $("p-" + b.getAttribute("data-t")).hidden = !on; });
			K.tab = t; if (tabFn) tabFn(t);
		};
		K.tabs = function (fn) {
			tabFn = fn; K.tab = "play";
			$("tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) K.show(b.getAttribute("data-t")); });
			$("tabs").addEventListener("keydown", function (e) { if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return; var l = [].slice.call(this.querySelectorAll("[data-t]")), i = l.indexOf(document.activeElement); if (i < 0) return; i = (i + (e.key === "ArrowRight" ? 1 : l.length - 1)) % l.length; l[i].focus(); K.show(l[i].getAttribute("data-t")); e.preventDefault(); e.stopPropagation(); });
		};
		/* sound */
		var AC = null, nb = null;
		function audio() {
			if (S.snd === false) return null;
			try { if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); nb = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate); var d = nb.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } if (AC.state === "suspended") AC.resume(); } catch (e) { return null; }
			return AC;
		}
		K.sound = {
			tone: function (dur, type, f0, f1, vol, delay) { if (!audio()) return; try { var t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + 0.05); } catch (e) { /* optional */ } },
			noise: function (dur, type, f0, f1, q, vol, att, delay) { if (!audio()) return; try { var t = AC.currentTime + (delay || 0), n = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); n.buffer = nb; n.loop = true; fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (att || 0.01)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(fl); fl.connect(g); g.connect(AC.destination); n.start(t); n.stop(t + dur + 0.05); } catch (e) { /* optional */ } },
			/* a sound that keeps going (rumble of a stone, a rolling ball): set(volume 0..1, frequency), 0 = off */
			loop: function (type, q) { var n = null, fl, g; return function (vol, f) { if (!vol || !audio()) { if (g) g.gain.setTargetAtTime(0, AC.currentTime, 0.05); return; } try { if (!n) { n = AC.createBufferSource(); n.buffer = nb; n.loop = true; fl = AC.createBiquadFilter(); fl.type = type; fl.Q.value = q; g = AC.createGain(); g.gain.value = 0; n.connect(fl); fl.connect(g); g.connect(AC.destination); n.start(); } g.gain.setTargetAtTime(vol, AC.currentTime, 0.06); fl.frequency.setTargetAtTime(f, AC.currentTime, 0.06); } catch (e) { /* optional */ } }; },
			cheer: function (v) { K.sound.noise(2.2, "bandpass", 700, 950, 0.6, 0.3 * (v || 1), 0.3); K.sound.noise(2, "bandpass", 1300, 1700, 0.8, 0.13 * (v || 1), 0.3, 0.1); }
		};
		K.soundButton = function (id) { var b = $(id); function sy() { b.textContent = S.snd !== false ? "🔊" : "🔇"; b.setAttribute("aria-pressed", String(S.snd !== false)); } b.addEventListener("click", function () { S.snd = S.snd === false; K.save(); sy(); if (S.snd) K.sound.tone(0.06, "sine", 900, 900, 0.08); }); sy(); };
		K.keys = function (fn) {
			document.addEventListener("keydown", function (e) {
				if (e.target.closest && e.target.closest("input:not([type=range]):not([type=checkbox]), select, textarea, [contenteditable]")) return;
				if (e.ctrlKey || e.metaKey || e.altKey) return;
				if (K.tab && K.tab !== "play") return;
				if (document.querySelector("[aria-modal=true]:not([hidden])")) return;
				fn(e, e.key.length === 1 ? e.key.toLowerCase() : e.key);
			});
		};
		K.panel = function (onChange) {
			function add() { window.MESPanel.add($("view"), { bar: $("pbar"), stage: $("stage"), onChange: function () { setTimeout(onChange, 30); } }); }
			if (window.MESPanel) add(); else window.addEventListener("load", function () { if (window.MESPanel) add(); });
		};
		K.zoom = function (get) {
			var w = document.createElement("div"); w.className = "sp-zoom"; w.id = p + "-zoom"; w.setAttribute("role", "group"); w.setAttribute("aria-label", "Zoom");
			function go(k) { var s = get(); if (s) s.zoom(k); }
			[["−", "Zoom out (-)", 1.25], ["+", "Zoom in (+)", 0.8]].forEach(function (x) { var b = document.createElement("button"); b.type = "button"; b.className = "sp-ob"; b.textContent = x[0]; b.title = x[1]; b.setAttribute("aria-label", x[1].slice(0, -4)); b.addEventListener("click", function () { go(x[2]); }); w.appendChild(b); });
			$("stage").appendChild(w); K.keys(function (e, k) { if (k === "+" || k === "=") go(0.8); else if (k === "-" || k === "_") go(1.25); }); return w;
		};
		K.banner = function (html, btns) {
			var b = $("banner"); b.innerHTML = '<div class="sp-bin">' + html + (btns && btns.length ? '<div class="sp-bbtns"></div>' : "") + "</div>"; b.hidden = false; b.classList.toggle("is-plain", !(btns && btns.length));
			(btns || []).forEach(function (x, i) { var q = document.createElement("button"); q.type = "button"; q.className = "sp-big" + (i ? " sp-big--2" : ""); q.textContent = x.t; q.addEventListener("click", x.fn); b.querySelector(".sp-bbtns").appendChild(q); if (!i) setTimeout(function () { try { q.focus({ preventScroll: true }); } catch (e) { /* old */ } }, 40); });
		};
		/* a small button on a control panel that folds it away (remembered) */
		K.fold = function (id, label) {
			var el = $(id), b = document.createElement("button"), k = "fold_" + id; b.type = "button"; b.className = "sp-ob sp-fold"; el.insertBefore(b, el.firstChild);
			function sy() { el.classList.toggle("is-folded", !!S[k]); b.textContent = S[k] ? "⚙ " + label : "▾"; b.title = S[k] ? "Show the controls" : "Hide the controls"; b.setAttribute("aria-label", b.title); b.setAttribute("aria-expanded", String(!S[k])); }
			b.addEventListener("click", function () { S[k] = !S[k]; K.save(); sy(); }); sy();
		};
		K.hideBanner = function () { $("banner").hidden = true; };
		K.canvas = function (c, w, h) { var d = Math.min(2, window.devicePixelRatio || 1); if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); } c.style.width = w + "px"; c.style.height = h + "px"; var x = c.getContext("2d"); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); return x; };
		/* save / load the page's settings and statistics on Hive (main_js/hive.js + hive-store.js) */
		K.hiveBackup = function (box, app, what, get, put) {
			function H() { return window.MESHive; } function ST() { return window.MESHiveStore; }
			function draw() {
				var u = H() && H().user(), n = u ? u.name : "";
				if (!H() || !ST()) { box.innerHTML = '<p class="tu-note">The Hive helpers did not load: reload the page to save on Hive.</p>'; return; }
				box.innerHTML = n ? '<p>Signed in as <b>@' + esc(n) + '</b></p><div class="sp-row"><button type="button" class="tu-btn tu-btn--primary" data-h="save">⬢ Save to Hive</button><button type="button" class="tu-btn" data-h="load">Load from Hive</button><button type="button" class="tu-btn" data-h="out">Log out</button></div>' :
					'<div class="sp-row"><input class="tu-input sp-user" placeholder="Your Hive username" autocomplete="username" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary" data-h="in">Log in with Hive</button></div>';
			}
			box.addEventListener("click", function (e) {
				var b = e.target.closest("[data-h]"); if (!b) return; var a = b.getAttribute("data-h");
				if (a === "in") { H().login(box.querySelector(".sp-user").value).then(function () { draw(); }, function (er) { if (/keychain|signer/i.test((er && er.message) || "")) { var d = document.createElement("div"); d.innerHTML = H().helpHtml(); box.appendChild(d); } else K.toast((er && er.message) || "Could not log in."); }); return; }
				if (a === "out") { H().logout(); draw(); return; }
				b.disabled = true;
				var me = H().user().name, st = ST(), P = a === "save" ? st.save(app, "all", get(), { encrypt: false }) :
					st.list(me, { app: app, name: "all", first: true }).then(function (l) { l = l.filter(function (x) { return x.complete; }); return l.length ? st.load(l[0]) : null; });
				P.then(function (r) { b.disabled = false; if (a === "save") K.toast("Saved on Hive (" + what + ")."); else if (!r) K.toast("Nothing saved on Hive yet."); else { put(typeof r === "string" ? r : r.text !== undefined ? r.text : r); K.toast("Loaded from Hive."); } }, function (er) { b.disabled = false; K.toast((er && er.message) || "That did not work."); });
			});
			if (H()) H().onChange(draw); draw(); K.hiveRedraw = draw;
		};
		return K;
	}
	window.MESSport = { kit: kit, esc: esc };
})();

/* BikeView: the 3D picture of MES Bike Ride (three.js). Scenery parts come from ../ride-kit/scene.js (K), the landscape from lib.js (MESRide).
   var v = BikeView(element, THREE); v.load(world, sky); v.setLevel(0..4); v.frame(dt, bike, opts); v.size(); v.photo() */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var R = window.MESRide, K = window.MESRideKit;
	/* the look of each place */
	var LOOK = {
		ridge: { ga: "#3f7424", gb: "#6f9636", dry: "#9c9448", rock: "#6f6a60", rock2: "#8d877a", dirt: "#8a7558", sand: "#d8c79a", wood: "#3f5e2a", forest: 0.12, snow: 1e4, deep: "#0a4263", shallow: "#2391a0", blade: [0.2, 0.34], dens: 1,
			flowers: [["#fff6e8", 1.0], ["#ffd23f", 1.1], ["#c77dff", 0.8], ["#ff6b8b", 0.7]], fl: 1.15, rows: 0 },
		autumn: { ga: "#6d7a2c", gb: "#a08a36", dry: "#b0702c", rock: "#64605a", rock2: "#827c72", dirt: "#7d5b3c", sand: "#c9b98f", wood: "#a8602a", forest: 0.95, snow: 1e4, deep: "#123c55", shallow: "#3b7f86", blade: [0.14, 0.26], dens: 0.6,
			flowers: [["#e8832a", 0.7], ["#d9482b", 0.6], ["#f3c33c", 0.8]], fl: 0.6, rows: 0 },
		alpine: { ga: "#4a7a30", gb: "#79983f", dry: "#94904a", rock: "#77787c", rock2: "#9a9a9c", dirt: "#8d7a62", sand: "#b9b3a2", wood: "#2c4a30", forest: 0.75, snow: 520, deep: "#0c4a63", shallow: "#38a3a5", blade: [0.12, 0.22], dens: 0.85,
			flowers: [["#ffffff", 0.8], ["#5b7cfa", 0.8], ["#ffd43b", 0.9], ["#e64980", 0.6]], fl: 1.3, rows: 0 },
		lavender: { ga: "#8a8a3e", gb: "#b0a04e", dry: "#c4a860", rock: "#a08f74", rock2: "#c0ad8d", dirt: "#c09a6a", sand: "#e0cfa2", wood: "#55632f", forest: 0.3, snow: 1e4, deep: "#0f4a70", shallow: "#2f9aa8", blade: [0.14, 0.26], dens: 0.6,
			flowers: [["#e03131", 0.9], ["#fff3bf", 0.7], ["#7950f2", 0.6]], fl: 0.6, rows: 1 },
		mesa: { ga: "#a08a4a", gb: "#b98f4c", dry: "#c98a50", rock: "#a4482a", rock2: "#d07a45", dirt: "#c98d5e", sand: "#e8c592", wood: "#7a7a40", forest: 0.12, snow: 1e4, deep: "#0a5a6e", shallow: "#28b3b0", blade: [0.16, 0.3], dens: 0.28,
			flowers: [["#ffd43b", 0.7], ["#ff922b", 0.7], ["#f783ac", 0.6]], fl: 0.14, rows: 0 }
	};
	/* quality levels: pixel ratio, grass radius, grass share, trees near / far, ground cells, clouds twice */
	var LEVELS = [{ px: 0.7, gr: 22, gp: 0.4, tn: 45, tf: 260, cells: 20, split: 0.75, cq: 0 }, { px: 1, gr: 30, gp: 0.5, tn: 70, tf: 360, cells: 24, split: 0.85, cq: 0 }, { px: 1.25, gr: 40, gp: 0.7, tn: 100, tf: 480, cells: 28, split: 1, cq: 1 }, { px: 1.6, gr: 52, gp: 0.9, tn: 140, tf: 620, cells: 32, split: 1.1, cq: 1 }, { px: 2, gr: 66, gp: 1, tn: 190, tf: 800, cells: 36, split: 1.2, cq: 1 }];

	window.BikeView = function (el, T) {
		K.init(T);
		var V = { level: 2, LEVELS: LEVELS }, ren = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: false });
		ren.outputColorSpace = T.SRGBColorSpace; ren.toneMapping = T.NeutralToneMapping; ren.toneMappingExposure = 0.8; ren.autoClear = false; ren.info.autoReset = false;
		ren.domElement.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none"; el.appendChild(ren.domElement); V.canvas = ren.domElement; V.renderer = ren;
		var scene = new T.Scene(), cam = new T.PerspectiveCamera(70, 1.6, 0.35, 20000), W = null, L = null, ground = null, grass = null, flowers = null, plants = null, sky = K.skyDome(), sea = null, U = K.U;
		scene.add(sky); V.scene = scene; V.cam = cam;
		var close = new T.Scene(), cam2 = new T.PerspectiveCamera(70, 1.6, 0.03, 12), sun = new T.DirectionalLight("#fff", 3), hemi = new T.HemisphereLight("#fff", "#444", 1.2), bike = makeBike(T); close.add(sun); close.add(hemi); close.add(sun.target); close.add(bike.root);

		/* ---- the ground ---- */
		function groundMat(p, l) {
			var c = function (x) { return { value: new T.Color(x) }; };
			return K.mat({ uniforms: { gA: c(l.ga), gB: c(l.gb), gD: c(l.dry), rA: c(l.rock), rB: c(l.rock2), cT: c(l.dirt), cS: c(l.sand), cW: c(l.wood), uForest: { value: l.forest }, uSnow: { value: l.snow }, uRows: { value: l.rows }, uTerr: { value: p.terr }, uWet: V.wet || (V.wet = { value: 0 }) },
				vs: "attribute vec2 ab;varying vec3 vW,vN;varying vec2 vA;void main(){vW=position;vN=normal;vA=ab;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}",
				fs: ["varying vec3 vW,vN;varying vec2 vA;uniform vec3 gA,gB,gD,rA,rB,cT,cS,cW;uniform float uForest,uSnow,uRows,uTerr,uWet;",
					"void main(){vec2 p=vW.xz;float dist=distance(vW,uEye);float nr=exp(-dist*.02);vec4 n1=texture2D(uNz,p/6.3),n2=texture2D(uNz,p/47.),n3=texture2D(uNz,p/390.),n4=texture2D(uNz,p/1.35);vec3 n=normalize(vN);",
					"float bp=mix(n2.g*.5+n1.b*.5,n1.g*.5+n4.b*.5,nr);n=normalize(n+vec3(n1.r-n1.g,0.,n1.b-n1.a)*.30*nr+vec3(n2.r-n2.g,0.,n2.b-n2.a)*.32);",
					"vec3 g=mix(gA,gB,smoothstep(.3,.72,n3.g*.6+n2.r*.4));g=mix(g,gD,smoothstep(.55,.8,n3.a*.55+n2.b*.45)*.6);g*=.60+.62*bp;float gt=texture2D(uNz,p/vec2(.55,.8)).b;g*=mix(1.,.55+.9*gt,nr*.8);",
					"float hf=smoothstep(26.,70.,abs(vA.x));float wd=smoothstep(.62-uForest*.5,.72-uForest*.42,n3.r*.6+n2.g*.4)*hf*smoothstep(.45,.75,vN.y)*step(.05,uForest);vec3 wc=cW*(.45+.95*n2.b*n2.b+.5*n1.r);g=mix(g,wc,wd*smoothstep(90.,330.,dist));",
					"float fm=smoothstep(.47,.53,texture2D(uNz,p/520.+.37).g)*uRows*smoothstep(9.,14.,abs(vA.x))*smoothstep(.86,.93,vN.y);float rw=.5+.5*sin(p.x*3.927+n3.r*2.);rw=mix(rw,.6,smoothstep(40.,150.,dist));g=mix(g,mix(gD*.75,vec3(.27,.13,.52)*(.8+.5*n1.b),smoothstep(.25,.6,rw)),fm);",
					"float st=1.-smoothstep(.60,.80,vN.y+(n2.b-.5)*.24);if(uTerr>.5)st=max(st,smoothstep(.45,.75,n3.a+.1)*.55);float band=texture2D(uNz,vec2(vW.y*.011+n2.r*.03,.3)).b;vec3 r=mix(rA,rB,mix(n1.a*.6+n2.g*.4,band,.35+.5*uTerr))*(.62+.62*bp);vec3 c=mix(g,r,st);",
					"float sd=smoothstep(4.6,2.6,vW.y+(n2.g-.5)*2.4)*smoothstep(.55,.8,vN.y);c=mix(c,cS*(.8+.35*n1.b),sd);float wetl=smoothstep(1.1,.25,vW.y+.25*sin(uTime*.55+n3.r*20.));c*=1.-.35*wetl*sd;",
					"float sn=smoothstep(uSnow-60.,uSnow+130.,vW.y+(n3.r-.5)*260.+(n2.g-.5)*90.)*smoothstep(.42,.66,vN.y+(n2.b-.5)*.2);c=mix(c,vec3(.86,.90,.96),sn);",
					"float ed=(n1.g-.5)*.55+(n4.b-.5)*.35;float tw=.40+.16*(n2.r-.5);float t=1.-smoothstep(tw-.07,tw+.15,abs(vA.x)+ed*.7);vec3 dc=cT*(.62+.40*n4.b+.34*n1.a);float peb=smoothstep(.66,.74,n4.g)*nr;dc=mix(dc,rB*.95,peb*.6);dc*=1.-.18*smoothstep(.22,.05,abs(abs(vA.x)-.12));c=mix(c,dc,t*(1.-sd*.55));",
					"c*=1.-uWet*.3;float sh=cloudShade(p);vec3 o=lit(c,n,sh);if(uWet>.05){vec3 v=normalize(vW-uEye);o+=skyBase(reflect(v,n))*uWet*(.05+.3*t)*pow(1.-max(dot(-v,n),0.),3.);}",
					"float fo=smoothstep(.0,.10,vW.y)*smoothstep(.55,.12,vW.y+.22*sin(uTime*.55+n3.r*20.)-(n1.b-.5)*.25);o=mix(o,(uSunCol*.32*sh+uAmbS)*.95,fo*.8);gl_FragColor=vec4(haze(o,vW),1.);" + K.END + "}"].join("\n") });
		}

		/* ---- grass and flowers ---- */
		function bladeGeo() {   // a tuft: three bent blades
			var g = new T.BufferGeometry(), p = [], ix = [], u = [], b, i;
			for (b = 0; b < 5; b++) { var a = b * 2.4 + 0.4, ox = Math.cos(a) * (0.05 + 0.03 * b), oz = Math.sin(a) * (0.05 + 0.03 * b), h = [1, 0.84, 0.7, 0.6, 0.5][b], o = p.length / 3; for (i = 0; i < 3; i++) { var f = i / 3, w = 0.0155 * (1 - f * 0.55); p.push(ox - Math.sin(a) * w, f * h, oz + Math.cos(a) * w, ox + Math.sin(a) * w, f * h, oz - Math.cos(a) * w); u.push(f, a, f, a); } p.push(ox, h, oz); u.push(1, a); for (i = 0; i < 2; i++) { var q = o + i * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } ix.push(o + 4, o + 5, o + 6); }
			g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g;
		}
		var bladeG = bladeGeo(), GV = ["attribute vec4 iPos,iTint;varying vec3 vC,vW;varying float vH;uniform float uR;uniform vec2 uBike;",
			"void main(){float h=uv.x;vH=h;float ca=cos(iPos.w),sa=sin(iPos.w);vec3 q=position;float d=distance(iPos.xz,uEye.xz);float fade=1.-smoothstep(uR*.72,uR,d);float H=iTint.a*fade;q.y*=H;q.xz*=1.+d*.045;float bend=h*h*H*.55;q.x+=cos(uv.y)*bend*.6;q.z+=sin(uv.y)*bend*.6;q.xz=mat2(ca,-sa,sa,ca)*q.xz;",
			"vec3 w=iPos.xyz+q;float g=texture2D(uNz,iPos.xz/62.-uWind*uTime*.055).r;float g2=texture2D(uNz,iPos.xz/11.-uWind*uTime*.11).b;w.xz+=uWind*h*h*H*uWindS*((g-.36)*2.6+(g2-.5)*.9);vec2 aw=iPos.xz-uBike;float ad=length(aw);w.xz+=aw/max(ad,.05)*h*H*.5*smoothstep(.9,.2,ad);vC=iTint.rgb*(.92+.35*smoothstep(.45,.75,g));vW=w;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}"].join("\n");
		var bikeXZ = { value: new T.Vector2() };
		function grassMat() { return K.mat({ side: T.DoubleSide, uniforms: { uR: { value: 40 }, uBike: bikeXZ }, vs: GV, fs: "varying vec3 vC,vW;varying float vH;void main(){float sh=cloudShade(vW.xz);vec3 a=vC*mix(.42,1.28,vH);vec3 v=normalize(vW-uEye);vec3 c=a*(uSunCol*sh*(.42+.42*max(uSun.y,0.))+uAmbS*.95);c+=a*uSunCol*sh*pow(max(dot(v,uSun),0.),5.)*vH*.9;gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}" }); }
		function flowerGeo() { var g = new T.BufferGeometry(), p = [], u = [], ix = [0, 1, 2, 2, 1, 3]; p.push(-0.006, 0, 0, 0.006, 0, 0, -0.005, 0.93, 0, 0.005, 0.93, 0); u.push(-1, 0, -1, 0, -1, 1, -1, 1); [[0, 0.35], [2.1, 0.75]].forEach(function (a, k) { var b = 4 + k * 4, s = 0.16, c = Math.cos(a[0]), z = Math.sin(a[0]), t = a[1]; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { var x = q[0] * s, y = q[1] * s * Math.cos(t), w = q[1] * s * Math.sin(t); p.push(x * c - w * z, 1 + y, x * z + w * c); u.push(q[0] * 0.5 + 0.5, q[1] * 0.5 + 0.5); }); ix.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(u, 2)); g.setIndex(ix); return g; }
		var flowerG = flowerGeo();
		function flowerMat() { return K.mat({ side: T.DoubleSide, uniforms: { uR: { value: 40 } }, vs: ["attribute vec4 iPos,iTint;varying vec3 vC,vW;varying vec2 vU;uniform float uR;void main(){vU=uv;float d=distance(iPos.xz,uEye.xz);float f=1.-smoothstep(uR*.75,uR,d);float S=abs(iTint.a)*f;float lv=step(iTint.a,0.);vec3 q=position;float ca=cos(iPos.w),sa=sin(iPos.w);float hd=step(0.,uv.x);",
			"vec3 r=q-vec3(0.,hd,0.);r*=mix(1.,.38+d*.018,hd);if(lv>.5){r=vec3(r.x*(.8+d*.03),r.y*3.2,r.z*(.8+d*.03));q=vec3(r.x,hd*.55+r.y,r.z);}else q=r+vec3(0.,hd,0.);q*=S;q.xz=mat2(ca,-sa,sa,ca)*q.xz;vec3 w=iPos.xyz+q;float g=texture2D(uNz,iPos.xz/62.-uWind*uTime*.055).r;w.xz+=uWind*position.y*S*uWindS*(g-.36)*1.5;vC=iTint.rgb;vW=w;if(lv>.5)vU.x+=2.*hd;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}"].join("\n"),
			fs: "varying vec3 vC,vW;varying vec2 vU;void main(){vec3 a=vC;if(vU.x<0.)a=vec3(.12,.22,.05);else if(vU.x<1.5){vec2 q=vU*2.-1.;float r=length(q),t=atan(q.y,q.x);if(r>.62+.36*abs(cos(t*2.5)))discard;a=mix(vec3(.95,.62,.08),a*(.72+.4*r),smoothstep(.2,.3,r));}else{vec2 q=vec2(vU.x-2.,vU.y)*2.-1.;float w=.62-.35*abs(q.y)+.2*sin(q.y*19.+q.x*7.);if(abs(q.x)>w)discard;a*=.7+.5*vU.y;}float sh=cloudShade(vW.xz);vec3 v=normalize(vW-uEye);vec3 c=a*(uSunCol*sh*(.5+.35*max(uSun.y,0.))+uAmbS)+a*uSunCol*sh*pow(max(dot(v,uSun),0.),5.)*.6;gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}" }); }
		function hex(c) { var k = new T.Color(c); return [k.r, k.g, k.b]; }
		function fillers() {
			var P = W.place, l = L, N = W.N, a = hex(l.ga), b = hex(l.gb), dr = hex(l.dry), fl = l.flowers.map(function (f) { return hex(f[0]).concat(f[1]); }), t = {};
			function ok(x, z, h) { if (h < 4.2) return false; var s = Math.abs(W.H(x + 1.2, z) - h) + Math.abs(W.H(x, z + 1.2) - h); return s < (W.id === "mesa" ? 1.1 : 1.75); }
			function field(x, z) { return l.rows && Math.abs(t.d) > 11 && N(x / 160 + 31, z / 160) > 0.02; }
			V.field = field;
			return {
				grass: function (x0, z0, C, r, put) {
					var n = Math.floor(C * C * 13 * l.dens);
					for (var i = 0; i < n; i++) { var x = x0 + r() * C, z = z0 + r() * C, h = W.H(x, z); W.trail(x, z, t); var u = Math.abs(t.d); if (u < 0.42 + r() * 0.3 || !ok(x, z, h)) continue; var m = N(x / 26, z / 26); if (l.dens < 0.5 && m < -0.1 + r() * 0.3) continue; if (field(x, z) && r() < 0.8) continue; var k = r(), e = R.clamp(0.5 + N(x / 70, z / 70) + (k - 0.5) * 0.5, 0, 1), dy = r() < 0.12 ? 0.8 : R.clamp(N(x / 44 + 9, z / 44) * 1.2, 0, 0.6), v = 0.85 + 0.3 * r();
						put(x, h - 0.03, z, r() * 6.28, (l.blade[0] + (l.blade[1]) * r() * (0.55 + 0.6 * R.clamp(m + 0.5, 0, 1))) * R.mix(0.55, 1.1, R.smooth(0.5, 2.4, u)), R.mix(R.mix(a[0], b[0], e), dr[0], dy) * v, R.mix(R.mix(a[1], b[1], e), dr[1], dy) * v, R.mix(R.mix(a[2], b[2], e), dr[2], dy) * v); }
				},
				flowers: function (x0, z0, C, r, put) {
					var n = Math.floor(C * C * 2.2 * l.fl), i, x, z, h;
					for (i = 0; i < n; i++) { x = x0 + r() * C; z = z0 + r() * C; var pt = N(x / 19 + 5, z / 19), kind = Math.floor(R.clamp((N(x / 55 + 21, z / 55) * 0.9 + 0.5) * fl.length + (r() - 0.5), 0, fl.length - 0.01)); if (pt < -0.05 + r() * 0.3) continue; h = W.H(x, z); W.trail(x, z, t); if (Math.abs(t.d) < 0.75 || !ok(x, z, h) || field(x, z)) continue; var f = fl[kind], v = 0.85 + 0.25 * r(); put(x, h - 0.02, z, r() * 6.28, (0.24 + 0.24 * r()) * f[3], f[0] * v, f[1] * v, f[2] * v); }
					if (l.rows) for (x = Math.ceil(x0 / 1.6) * 1.6; x < x0 + C; x += 1.6) for (z = z0; z < z0 + C; z += 0.34) { W.trail(x, z, t); if (!field(x, z)) continue; h = W.H(x, z); if (!ok(x, z, h)) continue; for (i = 0; i < 3; i++) { var q = 0.75 + 0.5 * r(); put(x + (r() - 0.5) * 0.65, h - 0.02, z + r() * 0.34, r() * 6.28, -(0.36 + 0.16 * r()), 0.30 * q, 0.14 * q, 0.60 * q); } }
				},
				plants: function (x0, z0, C, r, put) {
					var far = P.free + 1.6, id = W.id, i, x, z, h, u, m;
					function spot() { x = x0 + r() * C; z = z0 + r() * C; W.trail(x, z, t); u = Math.abs(t.d); h = W.H(x, z); m = N(x / 95 + 50, z / 95); return h > 4.5; }
					function flat(k) { var a1 = W.H(x + 2, z) - h, b1 = W.H(x, z + 2) - h; return a1 * a1 + b1 * b1 < k * k; }
					var dens = { ridge: 3, autumn: 34, alpine: 20, lavender: 7, mesa: 6 }[id];
					for (i = 0; i < dens; i++) { if (!spot() || u < far || !flat(id === "alpine" ? 1.7 : 1.4)) continue; var s = 0.75 + 0.6 * r();
						if (id === "ridge") { if (m > 0.05) put(r() < 0.7 ? "oak" : "bush", x, h - 0.1, z, r() * 6.28, s * 0.9); }
						else if (id === "autumn") { if (m > -0.55 || u < 40) put(["gold", "red", "birch", "orange", "gold", "pine"][Math.floor(r() * 6)], x, h - 0.1, z, r() * 6.28, s, 0.9 + 0.35 * r()); }
						else if (id === "alpine") { if (m > -0.05 && h < 560) put("pine", x, h - 0.1, z, r() * 6.28, s, 0.9 + 0.5 * r()); }
						else if (id === "lavender") { if (field(x, z)) continue; if (m > 0) put(r() < 0.55 ? "cypress" : "olive", x, h - 0.1, z, r() * 6.28, s, 0.9 + 0.4 * r()); }
						else if (m > -0.1) put(r() < 0.7 ? "scrub" : "agave", x, h - 0.05, z, r() * 6.28, s); }
					n = { ridge: 5, autumn: 9, alpine: 9, lavender: 4, mesa: 12 }[id]; for (i = 0; i < n; i++) { if (!spot() || u < 2.1) continue; if (r() < 0.6 && u > 3) put("rock", x, h - 0.12, z, r() * 6.28, 0.22 + 0.9 * r() * r() * (u > 9 ? 2.4 : 1), 0.6 + 0.4 * r()); else if (u > 2.6 && flat(1.3)) put(id === "mesa" ? "scrub" : "bush", x, h - 0.05, z, r() * 6.28, 0.35 + 0.35 * r()); }
					// cypress avenue, fence posts, a cottage or a lighthouse, sheep
					var n; if (id === "lavender" || id === "ridge") for (z = Math.ceil(z0 / 9) * 9; z < z0 + C; z += 9) { var sg = Math.floor(z / 400) % 2 ? 1 : -1; if (N(z / 240, 80.5) < 0.12) continue; if (z < 20 || z > W.zEnd - 90) continue; W.trail(0, z, t); var dd = sg * (id === "lavender" ? 8.2 : 3.4), c = W.at(t.s); x = c.x - Math.cos(c.th) * dd; var zz = c.z + Math.sin(c.th) * dd; if (x < x0 || x >= x0 + C) continue; h = W.H(x, zz); if (id === "lavender") put("cypress", x, h - 0.1, zz, z, 0.95, 1.1); else put("post", x, h - 0.15, zz, c.th, 1); }
					if (r() < 0.045 && spot() && u > 24 && u < 260 && flat(0.45) && h > 9) put("cottage", x, h - 0.4, z, r() * 6.28, 1);
					if (id === "ridge" && r() < 0.16 && spot() && u > 8 && u < 90) for (i = 0; i < 5; i++) { x += (r() - 0.5) * 12; z += (r() - 0.5) * 12; h = W.H(x, z); W.trail(x, z, t); if (Math.abs(t.d) > 5 && h > 5) put("sheep", x, h, z, r() * 6.28, 0.85 + 0.25 * r()); }
				}
			};
		}

		/* ---- the plants' shapes ---- */
		var M = K.M, both = K.both, pine = K.pine, rain = K.rain(); scene.add(rain);
		function shapes() {
			var g = {}, rk = new T.IcosahedronGeometry(1, 1), p = rk.attributes.position, v = new T.Vector3(); for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); var q = 0.78 + 0.32 * K.hash((v.x * 31 | 0) + (v.y * 57 | 0) * 7 + (v.z * 91 | 0) * 13); p.setXYZ(i, v.x * q, v.y * q * 0.75, v.z * q); }
			g.rock = { near: new K.Bag().add(rk, { flat: true, color: L.rock, color2: L.rock2, m: M(0, 0.3, 0, 1) }).done(), max: 420 }; g.rock.far = g.rock.near;
			g.post = { near: new K.Bag().add(new T.CylinderGeometry(0.055, 0.07, 1.25, 6), { m: M(0, 0.62, 0, 1), color: "#6d5a45", color2: "#9a8468" }).add(new T.CylinderGeometry(0.008, 0.008, 9.6, 3), { m: M(0, 1.0, 4.5, 1, 1, 1, Math.PI / 2), color: "#777777" }).add(new T.CylinderGeometry(0.008, 0.008, 9.6, 3), { m: M(0, 0.62, 4.5, 1, 1, 1, Math.PI / 2), color: "#777777" }).done(), max: 200 }; g.post.far = g.post.near;
			var c = new K.Bag(); c.add(new T.BoxGeometry(6.4, 3, 4.6), { m: M(0, 1.5, 0, 1), color: "#e9dfcb", color2: "#f7f0e2" }); var rf = new T.CylinderGeometry(0.001, 3.55, 1.9, 4, 1); c.add(rf, { flat: true, m: M(0, 3.9, 0, 1.48, 1, 1, 0, 0, 0).multiply(M(0, 0, 0, 1, 1, 1, 0, Math.PI / 4)), color: L === LOOK.lavender ? "#b5623c" : "#5b5b63", color2: L === LOOK.lavender ? "#c97b52" : "#74747e" }); c.add(new T.BoxGeometry(0.6, 1.6, 0.6), { m: M(1.6, 4.3, 0, 1), color: "#c9bfae" }); c.add(new T.BoxGeometry(0.95, 1.9, 0.08), { m: M(0, 0.95, 2.31, 1), color: "#4c6b8a" }); [-2, 2].forEach(function (x) { c.add(new T.BoxGeometry(0.9, 0.95, 0.08), { m: M(x, 1.75, 2.31, 1), color: "#33404c", glow: 1.6 }); c.add(new T.BoxGeometry(0.9, 0.95, 0.08), { m: M(x, 1.75, -2.31, 1), color: "#33404c", glow: 1.6 }); }); g.cottage = { near: c.done(), max: 24 }; g.cottage.far = g.cottage.near;
			var bush = function (cols) { return both({ h: 0.4, tr: 0.05, trunk: "#4a3a2a", balls: [[0, 0.65, 0, 0.75, 0.75], [0.5, 0.5, 0.3, 0.5, 0.8]], colors: cols, cards: 34, size: 0.36, sway: 0.05 }, 8); };
			if (W.id === "ridge") { g.oak = both({ h: 3, tr: 0.24, trunk: "#57452f", balls: [[0, 4.4, 0, 2.1, 0.8], [1.5, 3.7, 0.5, 1.4, 0.8], [-1.3, 3.8, -0.6, 1.5, 0.8]], colors: ["#4c7030", "#5a7d34", "#3f6229"], cards: 120, size: 0.72 }); g.bush = bush(["#4c7030", "#6b8a35", "#d9b92f"]);
				var s = new K.Bag(); s.add(new T.IcosahedronGeometry(0.42, 2), { m: M(0, 0.72, 0, 0.95, 0.85, 1.45), color: "#cfc8b8", color2: "#fbf7ee" }); s.add(new T.IcosahedronGeometry(0.16, 1), { m: M(0, 0.86, 0.72, 0.85, 1, 1.35), color: "#2e2a28" }); [[-0.18, 0.35], [0.18, 0.35], [-0.18, -0.35], [0.18, -0.35]].forEach(function (q) { s.add(new T.CylinderGeometry(0.035, 0.035, 0.45, 5), { m: M(q[0], 0.22, q[1], 1), color: "#2e2a28" }); }); g.sheep = { near: s.done(), max: 60 }; g.sheep.far = g.sheep.near; }
			if (W.id === "autumn") { var bl = [[0, 5.6, 0, 1.9, 1.15], [1.1, 4.6, 0.5, 1.35, 0.9], [-1, 4.8, -0.6, 1.4, 0.9]]; [["gold", ["#d79a22", "#e6b437", "#c17f1c"], "#5a4632"], ["red", ["#a8321c", "#c4491f", "#8e2a1c"], "#4d3a2c"], ["orange", ["#cc6a1c", "#de862b", "#b3541a"], "#54402e"], ["birch", ["#d8b03a", "#c9a52e", "#e3c552"], "#d9d5cc"]].forEach(function (q) { g[q[0]] = both({ h: 4.6, tr: q[0] === "birch" ? 0.13 : 0.2, trunk: q[2], trunk2: q[0] === "birch" ? "#f0ede4" : q[2], balls: bl, colors: q[1], cards: 105, size: 0.62, sway: 0.16 }); }); g.pine = { near: pine(true), far: pine(false) }; g.bush = bush(["#a35c22", "#8a6a2a", "#6d6a2c"]); }
			if (W.id === "alpine") { g.pine = { near: pine(true), far: pine(false) }; g.bush = bush(["#3d6130", "#52713a", "#c2417a"]); }
			if (W.id === "lavender") { g.cypress = both({ h: 1.6, tr: 0.13, trunk: "#5a4a35", balls: [[0, 2.0, 0, 0.75, 1.5], [0, 4.0, 0, 0.72, 1.6], [0, 5.9, 0, 0.5, 1.7]], colors: ["#2f4a26", "#38552b", "#273f22"], cards: 110, size: 0.4, sway: 0.09 }, 14); g.olive = both({ h: 2.1, tr: 0.2, trunk: "#6a5a47", balls: [[0, 3, 0, 1.5, 0.75], [1, 2.6, 0.3, 0.95, 0.8], [-0.9, 2.7, -0.4, 1, 0.8]], colors: ["#7f8f5c", "#93a071", "#6f7f50"], cards: 100, size: 0.5 }); g.bush = bush(["#7a8a45", "#98a050", "#6f7f50"]); }
			if (W.id === "mesa") { g.scrub = both({ h: 0.5, tr: 0.06, trunk: "#6a5238", balls: [[0, 0.9, 0, 0.9, 0.8], [0.7, 0.7, 0.3, 0.6, 0.8]], colors: ["#6f7a3c", "#8a8a48", "#59662f"], cards: 44, size: 0.36, sway: 0.05 }, 9); var ag = new K.Bag(); for (i = 0; i < 16; i++) { var an = i * 2.4, tl = 0.35 + 0.055 * i; ag.add(new T.ConeGeometry(0.09, 1.15, 4), { flat: true, m: new T.Matrix4().makeRotationY(an).multiply(M(0, 0.05, 0, 1, 1, 1, 0, 0, -1.35 + tl)).multiply(M(0, 0.55, 0, 1)), color: "#5c7a5e", color2: "#8fae86" }); } g.agave = { near: ag.done(), max: 120 }; g.agave.far = g.agave.near; }
			for (var k in g) { g[k].max = g[k].max || 420; g[k].maxFar = g[k].maxFar || 2600; } if (g.sheep) g.sheep.reach = 260; if (g.post) g.post.reach = 240; g.rock.reach = 260; if (g.bush) g.bush.reach = 230; return g;
		}

		/* ---- gulls, and dust / petals / fireflies / rain in the air ---- */
		var birds = (function () { var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0.22, 0, 0, -0.25, 0.62, 0.02, 0.02, 0.62, 0.02, 0.02, 0, 0, -0.25, 1.25, 0, -0.16, 0, 0, -0.25, 0, 0, 0.22, -0.62, 0.02, 0.02, 0, 0, -0.25, -0.62, 0.02, 0.02, -1.25, 0, -0.16], 3)); var n = 14, m = new T.InstancedMesh(g, K.mat({ side: T.DoubleSide, vs: "varying vec3 vW;void main(){vec3 q=position;float id=instanceMatrix[3].w>0.?instanceMatrix[0].x*7.:0.;float ph=fract(sin(dot(instanceMatrix[3].xz,vec2(1.,0.))*0.+id*3.)*9.)*6.;float fl=sin(uTime*(4.6+id*.3)+id*5.)*smoothstep(-.2,.5,sin(uTime*.5+id*2.));q.y+=abs(q.x)*fl*.55+abs(q.x)*.12;vec4 w=instanceMatrix*vec4(q,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}", fs: "varying vec3 vW;void main(){gl_FragColor=vec4(haze(vec3(.85)*(uSunCol*.35+uAmbS*.9),vW),1.);" + K.END + "}" }), n); m.frustumCulled = false; scene.add(m); return m; })();
		var bm = new T.Matrix4(); function flyBirds(t, b) { for (var i = 0; i < birds.count; i++) { var a = t * (0.09 + 0.012 * (i % 5)) + i * 2.1, r = 35 + 13 * (i % 6), cx = b.x + (i % 2 ? 60 : -55) + Math.sin(t * 0.02 + i) * 30, cz = b.z + 95 + 12 * i, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, y = b.y + 15 + (i % 7) * 3.5 + Math.sin(t * 0.3 + i) * 2; bm.makeRotationY(-a).multiply(M(0, 0, 0, 1, 1, 1, 0, 0, -0.35)).setPosition(x, y, z); birds.setMatrixAt(i, bm); } birds.instanceMatrix.needsUpdate = true; birds.visible = K.sky && K.sky.night < 0.5; }
		var motes = (function () { var n = 500, p = new Float32Array(n * 3); for (var i = 0; i < n * 3; i++) p[i] = K.hash(i * 3 + 1); var g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(p, 3)); var m = new T.Points(g, K.mat({ transparent: true, depthWrite: false, uniforms: { uKind: { value: 0 }, uCol: { value: new T.Color("#fff") }, uPx: { value: 600 } }, vs: "uniform float uKind,uPx;varying float vA;varying vec3 vW;void main(){vec3 B=vec3(26.,9.,26.);vec3 q=position*B;q.xz+=uWind*uTime*(uKind>1.5?.15:1.1);q.y+=sin(uTime*.7+position.x*50.)*.35-(uKind<.5?0.:uKind<1.5?uTime*.45:0.);q.x+=sin(uTime*.9+position.z*60.)*.5;vec3 c=uEye+vec3(0.,1.2,0.);q=mod(q-c+B*.5,B)-B*.5+c;vW=q;vec4 v=viewMatrix*vec4(q,1.);gl_Position=projectionMatrix*v;float tw=uKind>1.5?pow(max(0.,sin(uTime*1.7+position.x*90.)),3.):1.;vA=tw*smoothstep(13.,8.,length(v.xyz))*smoothstep(.6,1.6,-v.z);gl_PointSize=uPx*(uKind>1.5?.035:uKind>.5?.026:.012)/max(.4,-v.z);}", fs: "uniform float uKind;uniform vec3 uCol;varying float vA;varying vec3 vW;void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;vec3 c=uKind>1.5?vec3(1.6,1.5,.5):uCol*(uSunCol*.45+uAmbS);if(uKind>.5&&uKind<1.5&&abs(q.x+q.y*.4)>.55)discard;gl_FragColor=vec4(c,vA*(uKind>1.5?(1.-r):uKind>.5?.9:.5*(1.-r)));" + K.END + "}" })); m.frustumCulled = false; m.renderOrder = 20; scene.add(m); return m; })();

		/* ---- one ride ---- */
		V.load = function (world) {
			W = world; L = LOOK[W.id]; [ground, grass, flowers, plants].forEach(function (x) { if (x) { scene.remove(x.group); x.dispose(); } }); if (sea) scene.remove(sea);
			sea = K.water({ deep: L.deep, shallow: L.shallow, rough: W.id === "alpine" ? 0.55 : 1 }); sea.position.y = 0; scene.add(sea);
			var F = fillers(), t = {}; V.F = F;
			var mat = groundMat(W.place, L); makeGround(mat, t);
			grass = new K.Field({ geo: bladeG, mat: grassMat(), cell: 10, radius: 40, max: 1300, key: 5, fill: F.grass }); scene.add(grass.group);
			flowers = new K.Field({ geo: flowerG, mat: flowerMat(), cell: 14, radius: 40, max: 1500, key: 6, fill: F.flowers }); scene.add(flowers.group);
			plants = new K.Scatter({ cell: 48, near: 100, far: 500, key: 11, types: shapes(), mat: K.plantMat({}), fill: F.plants }); scene.add(plants.group);
			motes.material.uniforms.uCol.value.set(W.id === "autumn" ? "#e08a2a" : "#ffffff"); V.setLevel(V.level); V.ready = false;
		};
		function makeGround(mat, t) { if (ground) { scene.remove(ground.group); ground.dispose(); } t = t || {}; V.gmat = mat; var q = LEVELS[V.level]; V.cells = q.cells; ground = new K.Ground({ mat: mat, n: q.cells, min: 64, root: 4096, split: q.split, at: function (x, z, o) { var h = W.H(x, z); W.trail(x, z, t); o.a = t.d; o.b = t.s; return h; } }); scene.add(ground.group); }
		V.setLevel = function (n) { V.level = n = Math.max(0, Math.min(4, n)); var q = LEVELS[n]; if (W) { if (V.cells !== q.cells) { makeGround(V.gmat); V.ready = false; } grass.radius = q.gr; grass.part = q.gp; flowers.radius = q.gr * 1.15; flowers.part = Math.min(1, q.gp * 1.1); plants.near = q.tn; plants.far = q.tf; } K.cloudQ.value = q.cq; V.w = 0; V.size(); };
		V.size = function () { var w = Math.max(40, el.clientWidth), h = Math.max(40, el.clientHeight), px = Math.min(window.devicePixelRatio || 1, LEVELS[V.level].px); if (V.level === 0) px = Math.min(px, 0.7 * (window.devicePixelRatio || 1)); if (V.photoing) return; if (w === V.w && h === V.h && px === V.px) return; V.w = w; V.h = h; V.px = px; ren.setPixelRatio(px); ren.setSize(w, h, false); cam.aspect = cam2.aspect = w / h; motes.material.uniforms.uPx.value = h * px; };
		V.setSky = function (o) { K.setSky(o); var s = U.uSun.value; sun.position.set(s.x * 5, s.y * 5, s.z * 5); sun.color.copy(U.uSunCol.value); sun.intensity = 1; var m = Math.max(sun.color.r, sun.color.g, sun.color.b, 0.01); sun.color.multiplyScalar(1 / m); sun.intensity = m * 1.0; hemi.color.copy(U.uAmbS.value); hemi.groundColor.copy(U.uAmbG.value); hemi.intensity = 3.0; K.aurora.value = W && W.id === "alpine" && o.cover < 0.6 ? 1 : 0; V.wet.value = o.rain ? 0.8 : 0; rain.visible = !!o.rain; };
		var E = new T.Vector3(), Q = new T.Quaternion(), QB = new T.Quaternion(), e1 = new T.Euler(0, 0, 0, "YXZ"), smY = null, pitchS = 0, t0 = 0;
		/* o = {yaw, pitch: looking around; bob: springs; hands: bool; high: bool; now} */
		V.frame = function (dt, b, o) {
			if (!W) return; V.size(); t0 += dt; U.uTime.value = t0; U.uWindS.value = o.wind === undefined ? 1 : o.wind;
			var gy = W.H(b.x, b.z), fx = Math.sin(b.psi), fz = Math.cos(b.psi), front = W.H(b.x + fx * 1.1, b.z + fz * 1.1), rear = W.H(b.x - fx * 0.3, b.z - fz * 0.3), pit = Math.atan2(front - rear, 1.4);
			if (smY === null || Math.abs(smY - gy) > 4) { smY = gy; pitchS = pit; } var k = 1 - Math.exp(-dt * 14); smY += (gy - smY) * k; pitchS += (pit - pitchS) * (1 - Math.exp(-dt * 5));
			var yy = smY + (b.v > 0.3 ? 0 : 0) + (gy - smY) * 0.5, right = [-Math.cos(b.psi), Math.sin(b.psi)], ln = b.lean, up = o.high ? 4.2 : 1.62, back = o.high ? -2.5 : 0;
			E.set(b.x + right[0] * Math.sin(ln) * 1.15 + fx * back, yy + up * Math.cos(ln * 0.8) + (o.bob || 0), b.z + right[1] * Math.sin(ln) * 1.15 + fz * back); if (o.high) E.y = Math.max(E.y, W.H(E.x, E.z) + 2.5);
			e1.set(pitchS * 0.55 + (o.pitch || 0) - (o.high ? 0.08 : 0.15), b.psi + Math.PI + (o.yaw || 0), -ln * 0.5); Q.setFromEuler(e1);
			cam.position.copy(E); cam.quaternion.copy(Q); var a = V.w / V.h, fov = (o.high ? 58 : 62) + Math.min(6, b.v * 0.45); if (a < 1.2) fov = Math.min(86, 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.55, 1.2 / a)) * 180 / Math.PI); cam.fov = cam2.fov = fov; cam.updateProjectionMatrix(); cam2.updateProjectionMatrix(); cam.updateMatrixWorld();
			U.uEye.value.copy(E); bikeXZ.value.set(b.x + fx * 0.6, b.z + fz * 0.6); sea.position.x = E.x; sea.position.z = E.z;
			var ms = V.ready ? (o.budget || 3) : 60; V.left = ground.update(E.x, E.y, E.z, ms) + grass.update(E.x + fx * 6, E.z + fz * 6, ms * 0.6) + flowers.update(E.x + fx * 6, E.z + fz * 6, ms * 0.4) + plants.update(E.x, E.z, ms * 0.6); if (V.left < 3) V.ready = true;
			var nt = K.sky && K.sky.night > 0.4; motes.material.uniforms.uKind.value = nt ? 2 : W.id === "autumn" ? 1 : 0; motes.visible = !rain.visible && !(nt && W.id === "mesa"); flyBirds(t0, { x: b.x, y: gy, z: b.z });
			ren.info.reset(); ren.clear(); ren.render(scene, cam);
			if (o.hands !== false && !o.high) { ren.clearDepth(); cam2.position.set(0, 0, 0); cam2.quaternion.copy(Q); cam2.updateMatrixWorld(); e1.set(pitchS, b.psi + Math.PI, -ln * 0.92); QB.setFromEuler(e1); bike.root.position.set(b.x - E.x + fx * 0.27, yy - E.y + Math.tan(pitchS) * 0.27, b.z - E.z + fz * 0.27); bike.root.quaternion.copy(QB); bike.pose(b, o, dt); ren.render(close, cam2); }
			V.calls = ren.info.render.calls; V.tris = ren.info.render.triangles;
		};
		V.photo = function (b, o) { V.frame(0, b, o); return ren.domElement.toDataURL("image/jpeg", 0.93); };
		V.bike = bike; return V;
	};

	/* ---- the bike seen from the saddle: origin on the ground under the rider, -z forward, x right ---- */
	function makeBike(T) {
		var root = new T.Group(), mt = function (c, r, m) { return new T.MeshStandardMaterial({ color: c, roughness: r === undefined ? 0.6 : r, metalness: m || 0 }); };
		var black = mt("#1b1d21", 0.55), rubber = mt("#17181a", 0.92), alu = mt("#8f979f", 0.35, 0.6), paint = mt("#1f6f78", 0.35, 0.15), skin = mt("#c98f6b", 0.65), glove = mt("#2d3640", 0.85), pad = mt("#d1793a", 0.8), sleeve = mt("#7d8f86", 0.95), tan = mt("#8a5a36", 0.75);
		function cyl(par, r1, r2, a, b, mat, n) { var A = new T.Vector3(a[0], a[1], a[2]), B = new T.Vector3(b[0], b[1], b[2]), d = B.clone().sub(A), m = new T.Mesh(new T.CylinderGeometry(r2, r1, d.length(), n || 14), mat); m.position.copy(A).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()); par.add(m); return m; }
		function ball(par, r, p, mat, s) { var m = new T.Mesh(new T.SphereGeometry(r, 16, 12), mat); m.position.set(p[0], p[1], p[2]); if (s) m.scale.set(s[0], s[1], s[2]); par.add(m); return m; }
		function tube(par, pts, r, mat, n) { var m = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); })), n || 24, r, 8), mat); par.add(m); return m; }
		// frame, seen between the knees
		cyl(root, 0.017, 0.017, [0, 0.80, 0.12], [0, 0.90, -0.51], paint); cyl(root, 0.019, 0.019, [0, 0.36, 0.05], [0, 0.82, -0.52], paint);
		// steering parts turn round the head tube
		var steer = new T.Group(), HEAD = new T.Vector3(0, 0.95, -0.52), axis = new T.Vector3(0, 0.94, 0.342).normalize(); steer.position.copy(HEAD); root.add(steer); var s = new T.Group(); s.position.copy(HEAD).multiplyScalar(-1); steer.add(s);
		cyl(s, 0.021, 0.021, [0, 0.8, -0.565], [0, 1.0, -0.5], paint); cyl(s, 0.019, 0.019, [0, 0.98, -0.505], [0, 1.045, -0.485], black); cyl(s, 0.02, 0.018, [0, 1.035, -0.485], [0, 1.055, -0.56], black); ball(s, 0.012, [0, 1.052, -0.482], alu, [1, 0.5, 1]);
		tube(s, [[-0.375, 1.075, -0.505], [-0.2, 1.082, -0.545], [-0.1, 1.062, -0.56], [0, 1.055, -0.562], [0.1, 1.062, -0.56], [0.2, 1.082, -0.545], [0.375, 1.075, -0.505]], 0.0125, black, 40);
		// fork and wheel
		var fork = new T.Group(); s.add(fork); [-0.07, 0.07].forEach(function (x) { cyl(s, 0.017, 0.017, [x, 0.74, -0.61], [x, 0.56, -0.735], alu, 16); cyl(fork, 0.023, 0.021, [x, 0.61, -0.70], [x, 0.33, -0.90], black); }); cyl(s, 0.028, 0.028, [-0.075, 0.76, -0.598], [0.075, 0.76, -0.598], black);
		var wheel = new T.Group(); wheel.position.set(0, 0.355, -0.90); fork.add(wheel); var tyre = new T.Mesh(new T.TorusGeometry(0.322, 0.038, 14, 56), rubber); tyre.rotation.y = Math.PI / 2; wheel.add(tyre); var rim = new T.Mesh(new T.TorusGeometry(0.292, 0.011, 8, 48), alu); rim.rotation.y = Math.PI / 2; wheel.add(rim);
		var kn = new T.InstancedMesh(new T.BoxGeometry(0.02, 0.012, 0.02), rubber, 168), m4 = new T.Matrix4(), i; for (i = 0; i < 168; i++) { var a = i / 56 * 6.2832 / 3 * 3 + (i % 3) * 0.03, q = [-0.028, 0, 0.028][i % 3]; m4.makeRotationX(a).multiply(new T.Matrix4().makeTranslation(q, 0.359 - Math.abs(q) * 0.42, 0)); kn.setMatrixAt(i, m4); } wheel.add(kn);
		var sp = []; for (i = 0; i < 28; i++) { var an = i / 28 * 6.2832; sp.push(i % 2 ? 0.02 : -0.02, Math.cos(an + 0.3) * 0.02, Math.sin(an + 0.3) * 0.02, 0, Math.cos(an) * 0.285, Math.sin(an) * 0.285); } var sg = new T.BufferGeometry(); sg.setAttribute("position", new T.Float32BufferAttribute(sp, 3)); wheel.add(new T.LineSegments(sg, new T.LineBasicMaterial({ color: "#9aa2aa" }))); cyl(wheel, 0.02, 0.02, [-0.05, 0, 0], [0.05, 0, 0], black);
		// cables, bell, computer
		tube(s, [[-0.2, 1.078, -0.56], [-0.13, 1.09, -0.66], [-0.03, 1.0, -0.66], [-0.02, 0.86, -0.6]], 0.0032, rubber); tube(s, [[0.2, 1.078, -0.56], [0.13, 1.1, -0.67], [0.04, 1.0, -0.665], [0.03, 0.84, -0.6]], 0.0032, rubber);
		var bell = ball(s, 0.021, [-0.135, 1.095, -0.552], mt("#c9a14a", 0.25, 0.8), [1, 0.62, 1]); cyl(s, 0.006, 0.006, [-0.135, 1.065, -0.555], [-0.135, 1.09, -0.552], black);
		var cc = document.createElement("canvas"); cc.width = 192; cc.height = 128; var ctx = new T.CanvasTexture(cc); ctx.colorSpace = T.SRGBColorSpace; var comp = new T.Group(); comp.position.set(0, 1.085, -0.54); comp.rotation.x = 0.55; s.add(comp); var bx = new T.Mesh(new T.BoxGeometry(0.066, 0.012, 0.05), black); comp.add(bx); var scr = new T.Mesh(new T.PlaneGeometry(0.057, 0.038), new T.MeshBasicMaterial({ map: ctx, toneMapped: false })); scr.rotation.x = -Math.PI / 2; scr.position.y = 0.0065; comp.add(scr);
		// levers, grips, hands
		var lev = [], arms = [];
		[-1, 1].forEach(function (d) {
			var h = new T.Group(); h.position.set(d * 0.315, 1.078, -0.519); h.rotation.y = d * -0.22; s.add(h);    // along x = the bar
			var gr = new T.Mesh(new T.CylinderGeometry(0.0165, 0.0165, 0.13, 16), rubber); gr.rotation.z = Math.PI / 2; h.add(gr); for (var j = -4; j <= 4; j++) { var rg = new T.Mesh(new T.TorusGeometry(0.0168, 0.0016, 6, 16), rubber); rg.rotation.y = Math.PI / 2; rg.position.x = j * 0.0135; h.add(rg); } ball(h, 0.018, [d * 0.067, 0, 0], alu, [0.35, 1, 1]);
			var pv = new T.Group(); pv.position.set(-d * 0.095, -0.004, -0.024); h.add(pv); cyl(h, 0.011, 0.009, [-d * 0.1, 0, 0], [-d * 0.09, -0.004, -0.03], black); tube(pv, [[0, 0, 0], [d * 0.03, -0.004, -0.022], [d * 0.075, -0.008, -0.026], [d * 0.125, -0.012, -0.018]], 0.0045, alu); lev.push(pv);
			// the hand: back of the hand over the grip, four fingers bent round it, the thumb under it
			var H = new T.Group(); h.add(H); ball(H, 0.045, [0, 0.026, 0.014], glove, [0.98, 0.44, 0.82]); ball(H, 0.03, [0, 0.036, 0.012], pad, [0.95, 0.3, 0.7]);
			for (j = 0; j < 4; j++) { var x = d * (-0.036 + j * 0.0235), rr = 0.0105 - (j === 3 ? 0.0015 : 0); if (j === 0) { H.userData.ix = tube(H, [[x, 0.03, -0.014], [x - d * 0.004, 0.022, -0.04], [x - d * 0.006, 0.0, -0.055], [x - d * 0.006, -0.012, -0.05]], rr, glove, 14); ball(H, rr, [x - d * 0.006, -0.012, -0.05], skin); } else { var f = new T.Mesh(new T.TorusGeometry(0.0268, rr, 9, 16, 3.7), glove); f.rotation.y = Math.PI / 2; f.rotation.order = "YXZ"; f.position.x = x; f.rotation.z = -0.6 - 3.7 + 3.5; H.add(f); } ball(H, rr * 1.18, [x, 0.029, -0.018], glove); }
			tube(H, [[-d * 0.035, 0.022, 0.022], [-d * 0.056, 0.008, 0.02], [-d * 0.062, -0.012, 0.002], [-d * 0.055, -0.02, -0.014]], 0.0112, glove, 14); ball(H, 0.0112, [-d * 0.055, -0.02, -0.014], skin);
			// arm: cuff, forearm, sleeve; it ends out of sight near the elbow
			var A = [d * 0.31, 1.108, -0.478], Bp = [d * 0.45, 1.135, -0.16], Cp = [d * 0.52, 1.13, 0.2]; cyl(s, 0.031, 0.034, [d * 0.31, 1.104, -0.49], [d * 0.323, 1.122, -0.44], glove, 18); cyl(s, 0.027, 0.034, [d * 0.318, 1.112, -0.455], [d * 0.36, 1.126, -0.32], skin, 18); cyl(s, 0.040, 0.050, [d * 0.352, 1.124, -0.345], Bp, sleeve, 18); cyl(s, 0.05, 0.06, Bp, Cp, sleeve, 18); ball(s, 0.05, Bp, sleeve); var cu = new T.Mesh(new T.TorusGeometry(0.038, 0.005, 8, 22), sleeve); cu.position.set(d * 0.352, 1.124, -0.345); cu.lookAt(new T.Vector3(Bp[0], Bp[1], Bp[2])); s.add(cu); arms.push(A);
		});
		var qA = new T.Quaternion(), spin = 0, comp0 = 0, lastTxt = "", bar = 0;
		return { root: root, comp: comp, pose: function (b, o, dt) {
			spin -= b.v * dt / 0.355; wheel.rotation.x = spin % 6.2832; bar += (b.bar - bar) * Math.min(1, (dt || 0.016) * 12); qA.setFromAxisAngle(axis, -bar); steer.quaternion.copy(qA); lev[0].rotation.y = b.brk * 0.2; lev[1].rotation.y = -b.brk * 0.2;
			comp0 += (((o.press || 0) + b.brk * 0.02) - comp0) * Math.min(1, (dt || 0.016) * 10); s.position.y = -HEAD.y - comp0; fork.position.y = comp0; comp.visible = !!o.comp;
			if (o.comp) { var tx = (o.mph ? b.v * 2.23694 : b.v * 3.6).toFixed(0) + "|" + (o.mph ? (b.dist / 1609.34).toFixed(1) + " mi" : (b.dist / 1000).toFixed(1) + " km"); if (tx !== lastTxt) { lastTxt = tx; var g = cc.getContext("2d"), p = tx.split("|"); g.fillStyle = "#cfd8c4"; g.fillRect(0, 0, 192, 128); g.fillStyle = "#1a211a"; g.textAlign = "center"; g.font = "bold 78px Arial"; g.fillText(p[0], 82, 74); g.font = "bold 20px Arial"; g.fillText(o.mph ? "mph" : "km/h", 162, 72); g.font = "bold 28px Arial"; g.fillText(p[1], 96, 114); ctx.needsUpdate = true; } }
		} };
	}
})();

/* MES Bike Ride, the page: riding (by itself or steered), options, sounds, breathing guide. lib.js = MESRide, view3d.js = BikeView, ../ride-kit/scene.js = MESRideKit. */
(function () {
	"use strict";
	var R = window.MESRide, calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
	var K = window.MESSport.kit("br", "mes-bike-ride:v1", { place: "ridge", hour: 18, flow: false, wx: "clear", pace: 6.6, km: 5, mode: "auto", bre: "off", vol: 0.8, mus: 0, on: true, comp: true, shud: false, mph: /^en-(US|GB)/.test(navigator.language || ""), hands: true, high: false, steady: calm, q: "auto", snd: true, seed: "", tilt: false, lv: -1 }); if (!K) return;
	var S = K.S, $ = K.$, stage = $("stage"), V = null, W = null, b = null, SND = new window.MESRideKit.Sound(), going = false, stopped = false, ended = 0, hour = S.hour, look = { y: 0, p: 0, t: 0, ty: 0, tp: 0 }, keys = {}, drag = null, steer = 0, tiltV = 0, pad = null, gov = null, bob = { y: 0, v: 0, last: 0 }, skyT = 9, press = 0;
	if (!R.PLACES[S.place]) S.place = "ridge"; S.tilt = false;

	/* a link brings its own ride */
	(function () { var q = new URLSearchParams(location.search), c = R.parse(q.get("r")), h = parseFloat(q.get("t")), w = q.get("w"); if (c) { S.place = c.place; S.km = c.km; S.seed = c.seed; } if (h >= 0 && h < 24) hour = S.hour = h; if (["clear", "clouds", "mist", "rain"].indexOf(w) >= 0) S.wx = w; if (q.get("mode") === "auto" || q.get("mode") === "me") S.mode = q.get("mode"); })();
	function newSeed() { return Math.random().toString(36).slice(2, 7); }
	if (!S.seed) S.seed = newSeed();

	function clock(h) { var m = Math.round(h * 60) % 1440, H = Math.floor(m / 60), M = m % 60; return ((H + 11) % 12 + 1) + ":" + (M < 10 ? "0" : "") + M + (H < 12 ? " am" : " pm"); }
	function part(h) { return h < 5.6 || h >= 20.6 ? "night" : h < 7.5 ? "sunrise" : h < 11.5 ? "morning" : h < 14 ? "midday" : h < 17 ? "afternoon" : h < 18.7 ? "evening sun" : h < 19.7 ? "sunset" : "dusk"; }
	function dist(m) { return S.mph ? (m / 1609.34).toFixed(1) + " mi" : (m / 1000).toFixed(1) + " km"; }
	function status() { if (!b) return; var left = Math.max(0, W.len - b.s), nm = W.place.name + ", " + part(hour); $("status").textContent = left < 25 ? nm + ". You are at the water." : nm + ". " + dist(left) + " to the sea."; }
	var hintT = 0; function hint(t, sec) { $("hint").textContent = t || ""; clearTimeout(hintT); if (t) hintT = setTimeout(function () { $("hint").textContent = ""; }, (sec || 5) * 1000); }

	function setSky() { var w = S.wx; V.setSky({ hour: hour, cover: w === "clear" ? 0.18 : w === "clouds" ? 0.5 : w === "mist" ? 0.4 : 0.95, mist: w === "mist" ? 0.75 : w === "rain" ? 0.28 : 0, rain: w === "rain", far: W.id === "mesa" ? 11000 : W.id === "alpine" ? 11000 : W.id === "ridge" ? 10000 : 8000 }); $("hourv").textContent = clock(hour); }
	function load(keepHour) { W = R.world({ place: S.place, seed: S.seed, km: S.km }); b = R.bikeAt(W, 0); ended = 0; stopped = false; look.y = look.p = look.ty = look.tp = 0; if (!keepHour) hour = S.hour; V.load(W); setSky(); K.save(); sync(); status(); }
	function fadeTo(fn) { $("fade").classList.add("is-on"); setTimeout(function () { fn(); setTimeout(function () { $("fade").classList.remove("is-on"); }, 350); }, 1650); }
	function nextRide(place) { fadeTo(function () { S.place = place || R.ORDER[(R.ORDER.indexOf(S.place) + 1) % R.ORDER.length]; S.seed = newSeed(); load(true); K.hideBanner(); }); }

	/* ---- options ---- */
	var ART = { ridge: "linear-gradient(170deg,#7db4dd 0 38%,#2c7fa0 38% 52%,#6b9a35 52%)", autumn: "linear-gradient(170deg,#c9d6dd 0 35%,#d28a24 35% 70%,#a8462a 70%)", alpine: "linear-gradient(170deg,#6fa3da 0 28%,#e8eef5 28% 48%,#3d6b3a 48%)", lavender: "linear-gradient(170deg,#e9c98f 0 38%,#7a52b8 38% 74%,#a08a45 74%)", mesa: "linear-gradient(170deg,#8fc4e0 0 34%,#c2603a 34% 70%,#d29a5c 70%)" };
	$("place").innerHTML = R.ORDER.map(function (id) { return '<button type="button" data-v="' + id + '" title="' + K.esc(R.PLACES[id].note) + '" style="background:' + ART[id] + '">' + K.esc(R.PLACES[id].name) + "</button>"; }).join("");
	$("km").innerHTML = Object.keys(R.LENGTHS).map(function (k) { return '<option value="' + k + '">' + R.LENGTHS[k] + "</option>"; }).join("");
	$("bre").insertAdjacentHTML("beforeend", Object.keys(R.BREATH).map(function (k) { return '<option value="' + k + '">' + R.BREATH[k].name + "</option>"; }).join(""));
	function pressed(id, v) { [].forEach.call($(id).querySelectorAll("[data-v]"), function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-v") === String(v))); }); }
	function sync() {
		pressed("place", S.place); pressed("wx", S.wx); pressed("pace", S.pace); $("hour").value = hour; $("hourv").textContent = clock(hour);
		$("modeb").textContent = S.mode === "auto" ? "🚲 Just ride" : "🙌 I steer"; $("modeb").setAttribute("aria-label", S.mode === "auto" ? "The bike steers itself. Press to steer yourself." : "You steer. Press to let the bike steer itself.");
		$("stop").textContent = stopped ? "▶ Ride on" : "⏸ Stop and look"; var me = S.mode !== "auto" && going; $("brake").hidden = $("pedal").hidden = !(me && K.TOUCH); $("hud").hidden = !S.shud; $("breath").hidden = S.bre === "off" || !going; $("un").textContent = S.mph ? "mph" : "km/h";
	}
	$("place").addEventListener("click", function (e) { var x = e.target.closest("[data-v]"); if (x) nextRide(x.getAttribute("data-v")); });
	$("wx").addEventListener("click", function (e) { var x = e.target.closest("[data-v]"); if (!x) return; S.wx = x.getAttribute("data-v"); K.save(); sync(); setSky(); });
	$("pace").addEventListener("click", function (e) { var x = e.target.closest("[data-v]"); if (!x) return; S.pace = +x.getAttribute("data-v"); K.save(); sync(); });
	$("hour").addEventListener("input", function () { hour = S.hour = +this.value; K.save(); setSky(); status(); });
	$("hq").addEventListener("click", function (e) { var x = e.target.closest("[data-h]"); if (!x) return; hour = S.hour = +x.getAttribute("data-h"); K.save(); setSky(); sync(); status(); });
	K.sel("km", "km", function () { nextRide(S.place); }); K.sel("bre", "bre", function () { br0 = ride; sync(); });
	["flow", "on", "comp", "shud", "mph", "hands", "high", "steady"].forEach(function (k) { K.chk(k, k, function () { sync(); status(); }); });
	$("vol").value = S.vol; $("mus").value = S.mus; $("vol").addEventListener("input", function () { S.vol = +this.value; K.save(); }); $("mus").addEventListener("input", function () { S.mus = +this.value; K.save(); });
	K.sel("q", "q", function () { gov = null; quality(); });
	function options(on) { var o = $("opt"); o.hidden = !on; $("gear").setAttribute("aria-expanded", String(on)); if (on) $("optx").focus({ preventScroll: true }); else if (o.contains(document.activeElement)) $("gear").focus({ preventScroll: true }); wake(); }
	$("gear").addEventListener("click", function () { options($("opt").hidden); }); $("optx").addEventListener("click", function () { options(false); });
	$("modeb").addEventListener("click", function () { mode(S.mode === "auto" ? "me" : "auto"); }); $("stop").addEventListener("click", function () { halt(); });
	$("new").addEventListener("click", function () { nextRide(); }); $("photo").addEventListener("click", photo); $("link").addEventListener("click", function () { K.copy(location.origin + location.pathname + "?r=" + R.code({ place: S.place, km: S.km, seed: S.seed }) + "&t=" + (Math.round(hour * 10) / 10) + "&w=" + S.wx, "Link copied. It opens exactly this ride."); });
	function mode(m) { S.mode = m; K.save(); sync(); hint(m === "auto" ? "The bike steers itself. Drag to look around." : K.TOUCH ? "Slide a finger left or right to lean." : "← → lean, ↑ pedal, ↓ brake. Press R to let the bike steer again.", 6); }
	function halt() { if (!going) return; stopped = !stopped; sync(); if (stopped) hint("Take your time. Drag to look around.", 5); }
	function photo() { if (!V || !b) return; var a = document.createElement("a"); a.href = V.photo(b, viewOpts(0)); a.download = "mes-bike-ride-" + S.place + ".jpg"; document.body.appendChild(a); a.click(); a.remove(); SND.puff(2600, 0.8, 0.05, 0.2); K.toast("Picture saved."); }

	/* ---- sound ---- */
	var hub = null, nextBird = 2, nextPeb = 0, nextNote = 1, chord = 0;
	function soundOn() { if (S.snd !== false && SND.start()) SND.volume(0.9); }
	$("snd").textContent = S.snd !== false ? "🔊" : "🔇"; $("snd").addEventListener("click", function () { S.snd = S.snd === false; K.save(); $("snd").textContent = S.snd ? "🔊" : "🔇"; if (S.snd) soundOn(); else SND.stop(); });
	function freehub(rate, vol) {
		var A = SND.ac; if (!A || !SND.on) return; if (!hub) { var n = A.sampleRate, bf = A.createBuffer(1, n, n), d = bf.getChannelData(0); for (var i = 0; i < 22; i++) { var at = Math.floor(i / 22 * n), am = 0.7 + 0.3 * Math.sin(i * 2.4); for (var j = 0; j < 420; j++) d[at + j] += Math.sin(j * 0.52) * Math.exp(-j / 38) * am; } hub = { s: A.createBufferSource(), g: A.createGain() }; hub.s.buffer = bf; hub.s.loop = true; hub.g.gain.value = 0; hub.s.connect(hub.g); hub.g.connect(SND.master); hub.s.start(); }
		hub.s.playbackRate.setTargetAtTime(Math.max(0.05, rate), A.currentTime, 0.05); hub.g.gain.setTargetAtTime(vol, A.currentTime, 0.05);
	}
	function sounds(dt) {
		if (!SND.on) return; var v = b.v, k = S.vol, on = b.on, h = Math.max(0, W.H(b.x, b.z)), gust = 0.75 + 0.25 * Math.sin(ride * 0.37) * Math.sin(ride * 0.13 + 1), n = window.MESRideKit.sky.night, wet = S.wx === "rain";
		SND.loop("wind", k * (0.018 + 0.0016 * v * v) * gust, 260 + v * 48, "bandpass", 0.55); SND.loop("low", k * (0.10 + 0.012 * v) * gust, 170 + v * 14, "lowpass", 0.4, "brown", 0.4);
		SND.loop("tyre", k * Math.min(0.11, v * 0.0105) * (on ? 1 : 0.55), on ? 620 + v * 62 : 1900, "bandpass", 0.8); SND.loop("leaf", on ? 0 : k * Math.min(0.06, v * 0.007), 3600, "bandpass", 0.5); SND.loop("brk", k * b.brk * Math.min(1, v / 4) * 0.035, 2300, "bandpass", 2.5);
		var sea = Math.exp(-h / 55) * 0.55 + 0.03, wv = 0.62 + 0.38 * Math.sin(ride * 0.62) * Math.sin(ride * 0.21 + 2); SND.loop("sea", k * sea * wv * 0.42, 380 + 260 * wv, "lowpass", 0.3, "brown", 0.7); SND.loop("surf", k * Math.exp(-h / 24) * Math.pow(wv, 3) * 0.09, 2400, "bandpass", 0.4, "", 0.5);
		SND.loop("rain", wet ? k * 0.085 : 0, 5200, "highpass", 0.4, "", 0.8); SND.loop("crick", n > 0.5 && !wet && W.id !== "alpine" ? k * 0.010 * (0.6 + 0.4 * Math.sin(ride * 21)) : 0, 4300, "bandpass", 26, "", 0.02);
		freehub(v / 2.23, b.ped < 0.05 && v > 0.4 ? k * 0.028 * Math.min(1, v / 3) : 0);
		nextPeb -= dt * v; if (nextPeb < 0 && on && v > 0.5) { nextPeb = 0.5 + Math.random() * 2.6; SND.puff(1100 + Math.random() * 2300, 3, 0.02 + Math.random() * 0.03, k * 0.09 * Math.random()); }
		nextBird -= dt; if (nextBird < 0) { nextBird = 2.5 + Math.random() * 8; if (n < 0.4 && !wet) { if ((W.id === "ridge" || h < 40) && Math.random() < 0.45) { for (var g = 0; g < 3; g++) SND.tone(1250 - g * 60, 820, 0.32, k * 0.012, "sawtooth", g * 0.38, 0.06); } else { var f = 2300 + Math.random() * 2200, c = 2 + Math.floor(Math.random() * 5), up = Math.random() < 0.5 ? 1.25 : 0.8; for (var i = 0; i < c; i++) SND.tone(f * (1 + 0.06 * (i % 2)), f * up, 0.07 + 0.05 * Math.random(), k * 0.014, "sine", i * 0.13, 0.015); } } else if (n >= 0.4 && Math.random() < 0.25 && !wet) { SND.tone(410, 392, 0.5, k * 0.03, "sine", 0, 0.1); SND.tone(410, 380, 0.9, k * 0.03, "sine", 0.75, 0.12); } }
		if (S.mus > 0) { nextNote -= dt; if (nextNote < 0) { nextNote = 1.6 + Math.random() * 2.6; var root = [146.83, 123.47, 98, 110][Math.floor(chord++ / 6) % 4], sc = [1, 1.125, 1.25, 1.5, 1.6667, 2, 2.25, 2.5], q = root * sc[Math.floor(Math.random() * 8)], m = S.mus * 0.05; if (chord % 6 === 1) { SND.tone(root / 2, root / 2, 11, m * 1.5, "sine", 0, 3); SND.tone(root * 0.75, root * 0.75, 10, m * 0.9, "triangle", 0.2, 3.5); } SND.tone(q, q, 6.5, m, "sine", 0, 1.4); SND.tone(q * 2, q * 2, 4.5, m * 0.35, "triangle", 0.05, 1.1); SND.tone(q, q, 5, m * 0.35, "sine", 0.55, 1.6); } }
	}
	function bell() { SND.tone(2450, 2440, 1.3, 0.09, "sine"); SND.tone(4130, 4120, 0.8, 0.045, "sine"); SND.tone(2450, 2440, 1.5, 0.07, "sine", 0.16); }

	/* ---- hands on the bars: keys, finger, tilt, controller ---- */
	K.keys(function (e, k) {
		if (e.target.closest && e.target.closest("button") && (k === " " || k === "Enter")) return; if (e.target.type === "range" && /^Arrow/.test(k)) return;
		if (k === "Escape" && !$("opt").hidden) { options(false); e.preventDefault(); e.stopImmediatePropagation(); return; }
		var nm = { ArrowLeft: "l", a: "l", ArrowRight: "r", d: "r", ArrowUp: "u", w: "u", ArrowDown: "x", s: "x" }[k]; wake();
		if (nm) { if (!going) return; e.preventDefault(); keys[nm] = true; if (S.mode === "auto" && (nm === "l" || nm === "r")) mode("me"); if (stopped && nm === "u") { stopped = false; sync(); } return; }
		if (e.repeat) return; if (k === " ") { e.preventDefault(); halt(); } else if (k === "r") mode(S.mode === "auto" ? "me" : "auto"); else if (k === "o") options($("opt").hidden); else if (k === "c") { S.high = !S.high; $("high").checked = S.high; K.save(); } else if (k === "b") bell(); else if (k === "p") photo(); else if (k === "n") nextRide(); else if (k === "m") $("snd").click(); else return; e.stopPropagation();
	});
	document.addEventListener("keyup", function (e) { var k = e.key.length === 1 ? e.key.toLowerCase() : e.key, nm = { ArrowLeft: "l", a: "l", ArrowRight: "r", d: "r", ArrowUp: "u", w: "u", ArrowDown: "x", s: "x" }[k]; if (nm) keys[nm] = false; }); window.addEventListener("blur", function () { keys = {}; });
	var box = $("3d");
	box.addEventListener("pointerdown", function (e) { wake(); if (!$("opt").hidden) { options(false); return; } var st = S.mode !== "auto" && going && e.pointerType === "touch" && !drag; drag = drag && st === false ? drag : { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, steer: st }; try { box.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } stage.classList.add("is-drag"); });
	box.addEventListener("pointermove", function (e) { wake(); if (!drag || drag.id !== e.pointerId) return; if (drag.steer) { drag.v = R.clamp((e.clientX - drag.sx) / 95, -1, 1); return; } look.ty = R.clamp(look.ty + (e.clientX - drag.x) * 0.0042, -2.6, 2.6); look.tp = R.clamp(look.tp + (e.clientY - drag.y) * 0.0032, -0.75, 0.75); look.t = ride; drag.x = e.clientX; drag.y = e.clientY; });
	["pointerup", "pointercancel"].forEach(function (n) { box.addEventListener(n, function (e) { if (drag && drag.id === e.pointerId) { drag = null; stage.classList.remove("is-drag"); look.t = ride; } }); });
	function hold(id, k) { var x = $(id); x.addEventListener("pointerdown", function (e) { e.preventDefault(); keys[k] = true; x.classList.add("is-on"); if (k === "u" && stopped) { stopped = false; sync(); } try { x.setPointerCapture(e.pointerId); } catch (z) { /* gone */ } }); ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (n) { x.addEventListener(n, function () { keys[k] = false; x.classList.remove("is-on"); }); }); x.addEventListener("contextmenu", function (e) { e.preventDefault(); }); } hold("brake", "x"); hold("pedal", "u");
	if (!K.TOUCH || !window.DeviceOrientationEvent) $("tiltl").hidden = true;
	function onTilt(e) { var a = (screen.orientation && screen.orientation.angle) || window.orientation || 0, g = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : e.gamma; tiltV = Math.abs(g) < 2.5 ? 0 : R.clamp(g / 26, -1, 1); }
	$("tilt").addEventListener("change", function () { var on = this.checked, c = this, D = window.DeviceOrientationEvent; function go() { S.tilt = on; if (on) { window.addEventListener("deviceorientation", onTilt); if (S.mode === "auto") mode("me"); } else { window.removeEventListener("deviceorientation", onTilt); tiltV = 0; } } if (on && D.requestPermission) D.requestPermission().then(function (r) { if (r === "granted") go(); else { c.checked = false; K.toast("The phone did not allow it."); } }, function () { c.checked = false; }); else go(); });
	function gamepad() { pad = null; if (!navigator.getGamepads) return; var l = navigator.getGamepads(); for (var i = 0; i < l.length; i++) if (l[i] && l[i].connected && l[i].axes.length >= 2) { pad = l[i]; break; } if (!pad) return; var z = function (v) { return Math.abs(v) < 0.14 ? 0 : v; }, B = pad.buttons, rx = z(pad.axes[2] || 0), ry = z(pad.axes[3] || 0); if (rx || ry) { look.ty = R.clamp(look.ty - rx * 0.04, -2.6, 2.6); look.tp = R.clamp(look.tp - ry * 0.025, -0.75, 0.75); look.t = ride; } var a = B[0] && B[0].pressed; if (a && !gamepad.a) { if (!going) begin(S.mode); else halt(); } gamepad.a = a; if (S.mode === "auto" && going && Math.abs(z(pad.axes[0])) > 0.4) mode("me"); }

	/* overlays go away while nothing is touched */
	var idle = 0; function wake() { idle = 0; stage.classList.remove("is-calm"); $("view").classList.remove("is-calm"); } $("view").addEventListener("pointermove", wake); stage.addEventListener("pointermove", wake); stage.addEventListener("focusin", wake);

	/* ---- the loop ---- */
	var ride = 0, br0 = 0, acc = 0, stT = 0;
	function viewOpts() { var st = S.steady; return { yaw: look.y, pitch: look.p, bob: st ? 0 : bob.y, press: st ? 0 : press, hands: S.hands, high: S.high, comp: S.comp, mph: S.mph, wind: S.wx === "rain" ? 1.35 : S.wx === "mist" ? 0.45 : 1, budget: 3 }; }
	function controls() {
		if (!going) return { steer: 0, brake: 1, pedal: 0 }; if (stopped) { var s = S.mode === "auto" ? R.autopilot(b, W, 1).steer : steer; return { steer: s, brake: 0.55, pedal: 0, assist: 0.5 }; }
		if (S.mode === "auto") { var c = R.autopilot(b, W, S.pace); if (keys.x) { c.brake = 0.7; c.pedal = 0; } if (keys.u) { c.pedal = 1; c.brake = 0; } return c; }
		var g = pad ? (Math.abs(pad.axes[0]) < 0.12 ? 0 : pad.axes[0]) : 0, want = (keys.r ? 1 : 0) - (keys.l ? 1 : 0) + (drag && drag.steer ? drag.v || 0 : 0) + tiltV + g; steer += (R.clamp(want, -1, 1) * 0.8 - steer) * 0.06;
		return { steer: steer, brake: Math.max(keys.x ? 0.75 : 0, pad && pad.buttons[6] ? pad.buttons[6].value : 0), pedal: Math.max(keys.u ? 1 : 0, pad && pad.buttons[7] ? pad.buttons[7].value : 0), assist: Math.abs(want) < 0.05 ? 0.35 : 0, power: 1.25 };
	}
	function tick(dt) {
		ride += dt; gamepad(); acc = Math.min(acc + dt, 0.12); while (acc >= 1 / 120) { R.step(b, W, controls(), 1 / 120); acc -= 1 / 120; }
		if (S.flow && going) { hour = (hour + dt / 75) % 24; skyT += dt; if (skyT > 0.25) { skyT = 0; setSky(); if (!$("opt").hidden) $("hour").value = hour; } }
		// the ground shakes the bars a little, the arms take most of it
		var gr = (b.on ? 0.010 : 0.02) * W.N(b.s / 0.55, 3.3) + (b.on ? 0.014 : 0.024) * W.N(b.s / 1.9, 8.1), vy = (gr - bob.last) / Math.max(dt, 0.004); bob.last = gr; bob.v += (R.clamp(vy, -0.9, 0.9) * 9 - bob.y * 190 - bob.v * 15) * dt; bob.y = R.clamp(bob.y + bob.v * dt, -0.05, 0.05); press = R.clamp(gr * 0.9, -0.01, 0.018);
		if (!drag && ride - look.t > (stopped || b.v < 0.4 ? 30 : 3.5)) { look.ty *= 1 - Math.min(1, dt * 0.9); look.tp *= 1 - Math.min(1, dt * 0.9); } var kk = 1 - Math.exp(-dt * 9); look.y += (look.ty - look.y) * kk; look.p += (look.tp - look.p) * kk;
		if (S.mode === "auto" && going) { var a = W.at(b.s + 9 + b.v).th - b.psi; look.auto = (look.auto || 0) + (R.clamp(a, -0.4, 0.4) * 0.45 - (look.auto || 0)) * dt * 1.2; } else look.auto = (look.auto || 0) * (1 - dt * 1.5); var o = viewOpts(); o.yaw += look.auto || 0;
		V.frame(dt, b, o); if (V.ready && !$("load").hidden) { $("load").hidden = true; }
		sounds(dt); idle += dt; if (idle > 3.5 && going && $("opt").hidden && $("banner").hidden && !stage.classList.contains("is-calm") && !(stage.contains(document.activeElement) && document.activeElement.matches(":focus-visible"))) { stage.classList.add("is-calm"); $("view").classList.add("is-calm"); }
		if (S.bre !== "off" && going) { var q = R.breath(S.bre, ride - br0); $("ring").style.transform = "scale(" + (0.36 + 0.64 * q.size).toFixed(3) + ")"; if (q.word !== breatheW) $("bw").textContent = breatheW = q.word; $("bn").textContent = q.left; }
		stT -= dt; if (stT < 0) { stT = 0.4; status(); if (S.shud) { $("sp").textContent = (b.v * (S.mph ? 2.23694 : 3.6)).toFixed(0); $("more").textContent = (b.grade * 100).toFixed(0).replace("-0", "0") + "% slope, " + dist(b.dist); } if (!$("opt").hidden) $("qn").textContent = "Now: " + ["lowest", "low", "medium", "high", "highest"][V.level] + ", " + Math.round(1000 / (gov ? gov.ms : 16)) + " pictures a second"; }
		if (b.end && !ended && going) { ended = ride; arrive(); } if (ended && S.on && S.mode === "auto" && ride - ended > 14 && !$("fade").classList.contains("is-on")) { nextRide(); ended = ride + 1e6; }
	}
	var breatheW = "";
	function arrive() { var again = { t: "The same ride again", fn: function () { fadeTo(function () { load(true); K.hideBanner(); }); } }; if (S.on && S.mode === "auto") { K.banner('<div class="sp-bigt">The sea.</div><small>The next place comes by itself in a moment.</small>'); setTimeout(function () { if ($("banner").classList.contains("is-plain")) K.hideBanner(); }, 7000); } else K.banner('<div class="sp-bigt">You reached the sea.</div><small>' + dist(b.dist) + " in " + Math.round(b.t / 60) + " minutes</small>", [{ t: "Ride on", fn: function () { K.hideBanner(); nextRide(); } }, again]); }
	function quality() { var a = S.q === "auto"; if (!a) { V.setLevel(+S.q); return; } var start = S.lv >= 0 ? S.lv : K.TOUCH ? 1 : 3; gov = R.governor(start, K.TOUCH ? 3 : 4); V.setLevel(start); }
	var last = 0, running = false, vis = true;
	function kick() { if (running || !V) return; running = true; last = 0; requestAnimationFrame(function lp(now) { if (document.hidden || !vis) { running = false; SND.volume(0); return; } var dt = last ? (now - last) / 1000 : 1 / 60; last = now; if (SND.on && SND.vol === 0) SND.volume(0.9); if (S.q === "auto" && V.ready && gov && gov.add(dt)) { V.setLevel(gov.level); S.lv = gov.level; K.save(); } tick(Math.min(0.1, dt)); requestAnimationFrame(lp); }); }
	function begin(m) { going = true; stopped = false; S.mode = m; K.save(); K.hideBanner(); soundOn(); br0 = ride; sync(); mode(m); idle = 0; }
	function hello() { K.banner('<div class="sp-bigt">' + K.esc(W.place.name) + "</div><div>" + K.esc(W.place.note) + '.</div><small>Best with headphones. Nothing to win, nothing to lose.</small>', [{ t: "🚲 Just ride", fn: function () { begin("auto"); } }, { t: "🙌 I steer", fn: function () { begin("me"); } }]); }

	(function add() { if (!window.MESPanel) { window.addEventListener("load", function () { if (window.MESPanel) add(); }); return; } window.MESPanel.add($("view"), { bar: $("pbar"), step: false, onChange: function () { setTimeout(function () { if (V) V.size(); }, 30); wake(); } }); })(); if (window.IntersectionObserver) new IntersectionObserver(function (es) { vis = es[0].isIntersecting; if (vis) kick(); }).observe(stage); document.addEventListener("visibilitychange", function () { if (!document.hidden) kick(); else SND.volume(0); });
	window.MESSport3D.load().then(function (T) { V = window.BikeView($("3d"), T); quality(); load(); hello(); kick(); D.V = V; }).catch(function (e) { $("load").innerHTML = "The 3D picture could not start on this device.<br><small>" + K.esc(e.message || e) + "</small>"; if (window.console) console.error(e); });

	/* the slope picture in the text */
	(function () {
		var g = $("g"); function draw() {
			var p = +g.value / 100, c = $("fig"), x = c.getContext("2d"), dk = K.dark(), ink = dk ? "#ececec" : "#1d2a24", v = R.rollSpeed(p); $("gv").textContent = g.value + "%"; x.clearRect(0, 0, 640, 190); var a = Math.atan(p), X = 300, Y = 118, u = function (s, h) { return [X + s * Math.cos(a) + h * Math.sin(a), Y + s * Math.sin(a) - h * Math.cos(a)]; };
			x.lineWidth = 4; x.strokeStyle = dk ? "#7fd8b4" : "#1f7a5c"; x.beginPath(); x.moveTo.apply(x, u(-290, 0)); x.lineTo.apply(x, u(330, 0)); x.stroke(); x.lineWidth = 3; x.strokeStyle = ink; [[-34, 20], [34, 20]].forEach(function (w) { var q = u(w[0], w[1]); x.beginPath(); x.arc(q[0], q[1], 18, 0, 7); x.stroke(); }); x.beginPath(); [[-34, 20], [-10, 44], [24, 46], [34, 20], [24, 46], [2, 20], [-34, 20], [2, 20], [-10, 44]].forEach(function (w, i) { var q = u(w[0], w[1]); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); }); x.stroke(); var hd = u(6, 88); x.beginPath(); x.moveTo.apply(x, u(-12, 48)); x.lineTo.apply(x, u(2, 76)); x.lineTo.apply(x, u(24, 52)); x.stroke(); x.beginPath(); x.arc(hd[0], hd[1], 8, 0, 7); x.stroke();
			function arrow(s, len, col, t, h) { if (Math.abs(len) < 3) return; var A = u(s, h), B = u(s + len, h), e = Math.sign(len); x.strokeStyle = x.fillStyle = col; x.lineWidth = 5; x.beginPath(); x.moveTo(A[0], A[1]); x.lineTo(B[0], B[1]); x.stroke(); var C = u(s + len + e * 13, h), D1 = u(s + len, h + 8), D2 = u(s + len, h - 8); x.beginPath(); x.moveTo(C[0], C[1]); x.lineTo(D1[0], D1[1]); x.lineTo(D2[0], D2[1]); x.fill(); x.font = "bold 15px Arial"; x.textAlign = e > 0 ? "left" : "right"; var L = u(s + len + e * 19, h - 5); x.fillText(t, L[0], L[1]); }
			var F = R.BIKE.m * R.G * Math.sin(a), rr = R.BIKE.m * R.G * Math.cos(a) * R.BIKE.crrTrail, k = 0.9; arrow(62, F * k, dk ? "#ffb454" : "#b85c00", "slope " + F.toFixed(0) + " N", 40); arrow(-62, -Math.min(rr, F || rr) * k, dk ? "#8fc1ff" : "#1c5fb8", "tyres " + Math.min(rr, F).toFixed(0) + " N", 16); arrow(-62, -Math.max(0, F - rr) * k, dk ? "#ff9d9d" : "#b0232f", "air " + Math.max(0, F - rr).toFixed(0) + " N", 52);
			$("gt").textContent = v > 0.5 ? "On a " + g.value + "% slope the bike settles at " + (v * 3.6).toFixed(0) + " km/h (" + (v * 2.23694).toFixed(0) + " mph) without brakes." : "Too flat: the tyres' resistance is bigger than the pull. The bike rolls to a stop.";
		} g.addEventListener("input", draw); draw(); new MutationObserver(draw).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	})();
	var D = window.MESBikeRideDebug = { V: null, S: S, R: R, get b() { return b; }, get W() { return W; }, begin: begin, load: load, hour: function (h) { hour = S.hour = h; setSky(); }, sky: function () { setSky(); }, tick: tick, /* requestAnimationFrame stands still in a hidden pane */ run: function (sec, dt) { for (var t = 0; t < sec; t += dt || 1 / 30) tick(dt || 1 / 30); }, jump: function (s) { b = R.bikeAt(W, s); b.v = S.pace; V.ready = false; }, gov: function () { return gov; }, calm: function () { K.hideBanner(); stage.classList.add("is-calm"); $("view").classList.add("is-calm"); } };
})();
