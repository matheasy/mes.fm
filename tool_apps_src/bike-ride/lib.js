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
