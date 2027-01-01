/* MES Jet Ski Racing rules (mes.fm/jet-ski-racing). Pure: no page, no clock, no Math.random. Runs in the page, in node (tests) and in
   api/_jet-ski-lib.js (byte-identical copy, replays time trials). Only + - * / sqrt floor imul and the sine below, so every browser and
   the server get exactly the same ride. A change of any number that a time trial uses needs a new V.
   Metres and seconds, y up, 60 steps a second. Heading 0 looks along +z; forward = (sin h, cos h), right = (cos h, -sin h). */
(function (root, make) { if (typeof module === "object" && module.exports) module.exports = make(); else root.MESJet = make(); })(this, function () {
	"use strict";
	var ID = "mes_jetski", V = 1, LOW = 1, HZ = 60, DT = 1 / 60, EVERY = 4, MAXIN = 5400, G = 9.81, PI = 3.141592653589793, TAU = 6.283185307179586;
	var AB = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
	/* own sine (error below 0.00006), because Math.sin may differ in the last digit between browsers */
	function sin(x) { x = x / TAU; x = (x - Math.floor(x + 0.5)) * TAU; if (x > PI / 2) x = PI - x; if (x < -PI / 2) x = -PI - x; var q = x * x; return x * (1 - q * (0.16666666 - q * (0.00833333 - q * (0.0001984 - q * 0.00000275)))); }
	function cos(x) { return sin(x + PI / 2); }
	function wrap(a) { a = a / TAU; return (a - Math.floor(a + 0.5)) * TAU; }
	function cl(v, a, b) { return v < a ? a : v > b ? b : v; }
	function hash(s) { var h = 2166136261, i; for (i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
	function rng(s) { return function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

	/* ---------- the places ----------
	   pts: [x, z, half width]. tun: [from, to] in parts of the lap, under rock. ramps / rocks: [part of the lap, sideways -1..1, (size)].
	   w: waves [height, length, direction, speed factor]. sea: circles without land. */
	var COURSES = [
		{ id: "palm", name: "Palm Bay", text: "A warm lagoon with wide bends. Good for a first ride.", laps: 2, theme: "palm", w: [[0.26, 26, 0.4], [0.15, 13, 1.5], [0.07, 6.5, 2.6]],
			pts: [[0, 0, 24], [-8, 120, 24], [40, 225, 26], [150, 262, 26], [250, 210, 24], [300, 110, 22], [392, 52, 24], [430, -58, 26], [350, -150, 26], [232, -140, 22], [150, -190, 22], [45, -160, 24]],
			ramps: [[0.14, 0.1], [0.62, -0.25]], rocks: [[0.3, 0.45, 2.6], [0.47, -0.5, 2.2], [0.8, 0.35, 2.4]], sea: [[430, -200, 150], [-120, 60, 120]] },
		{ id: "cave", name: "Smuggler's Cave", text: "In through the cliff, out into the waves.", laps: 2, theme: "cave", w: [[0.4, 34, 0.9], [0.22, 17, 2.2], [0.09, 7, 0.1]],
			pts: [[0, 0, 24], [30, 130, 24], [130, 200, 22], [240, 170, 17], [320, 80, 15], [330, -40, 15], [260, -130, 19], [300, -240, 24], [210, -320, 26], [90, -290, 24], [60, -180, 20], [-20, -110, 22]],
			tun: [[0.235, 0.455]], ramps: [[0.07, -0.2], [0.56, 0.1]], rocks: [[0.16, 0.5, 2.8], [0.6, -0.45, 3], [0.72, 0.4, 2.6], [0.88, -0.35, 2.2]], sea: [[330, -350, 150], [-90, 60, 120]] },
		{ id: "harbour", name: "Harbour Night", text: "Between the docks by neon light. Tight corners.", laps: 2, theme: "harbour", w: [[0.17, 20, 2.1], [0.12, 10, 0.6], [0.06, 5.5, 3.6]],
			pts: [[0, 0, 20], [0, 150, 20], [50, 220, 18], [130, 215, 17], [165, 130, 17], [225, 80, 17], [310, 110, 18], [385, 70, 18], [390, -30, 18], [310, -80, 17], [280, -170, 18], [190, -215, 19], [90, -180, 18], [60, -90, 17]],
			ramps: [[0.08, 0], [0.5, 0.2], [0.76, -0.2]], rocks: [[0.27, 0.4, 1.8], [0.63, -0.4, 1.8]], sea: [[390, 220, 130]] },
		{ id: "glacier", name: "Glacier Run", text: "Icebergs, a tunnel of blue ice and long straights.", laps: 2, theme: "glacier", w: [[0.32, 40, 3.5], [0.2, 19, 5.1], [0.08, 7, 2]],
			pts: [[0, 0, 26], [-30, 160, 26], [40, 290, 24], [180, 310, 22], [270, 220, 16], [280, 100, 15], [370, 20, 22], [480, -40, 26], [470, -160, 26], [340, -200, 24], [210, -130, 22], [90, -160, 24]],
			tun: [[0.4, 0.53]], ramps: [[0.1, 0.15], [0.7, 0]], rocks: [[0.05, -0.5, 3.2], [0.22, 0.4, 3.6], [0.62, -0.4, 3.6], [0.8, 0.45, 3.2], [0.92, -0.1, 2.6]], sea: [[520, -160, 150], [-150, 120, 130]] },
		{ id: "storm", name: "Storm Cape", text: "Waves as high as a house front. Hold on.", laps: 2, theme: "storm", w: [[1.0, 52, 0.7], [0.46, 27, 1.7], [0.16, 11, 5.6]],
			pts: [[0, 0, 28], [20, 150, 28], [120, 250, 28], [260, 240, 26], [330, 130, 24], [440, 90, 26], [500, -30, 28], [430, -150, 28], [290, -160, 24], [200, -250, 26], [70, -220, 28], [10, -120, 26]],
			ramps: [[0.35, 0]], rocks: [[0.12, -0.45, 3], [0.42, 0.45, 3.4], [0.58, -0.4, 3], [0.77, 0.4, 3.2]], sea: [[540, -100, 190], [-130, 60, 160], [100, 380, 150]] },
		/* the Star Cup */
		{ id: "blossom", name: "Blossom Lake", text: "Pink trees, red bridges and smooth water. Full speed all the way.", laps: 2, theme: "blossom", w: [[0.16, 24, 1.1], [0.1, 11, 2.4], [0.05, 5.5, 0.3]],
			pts: [[0, 0, 24], [15, 130, 24], [-40, 240, 24], [30, 340, 25], [160, 330, 26], [215, 220, 24], [320, 190, 24], [410, 110, 24], [380, -20, 25], [260, -30, 22], [190, -130, 22], [80, -180, 24], [0, -110, 24]],
			ramps: [[0.09, 0.2], [0.5, -0.2], [0.79, 0.15]], rocks: [[0.25, -0.45, 2.2], [0.6, 0.5, 2.2], [0.88, -0.4, 2.2]], sea: [[170, 120, 90]] },
		{ id: "canyon", name: "Canyon Rapids", text: "A fast river deep between red walls. Left, right, left.", laps: 2, theme: "canyon", w: [[0.3, 22, 0.2], [0.2, 12, 1.9], [0.1, 6, 3.3]],
			pts: [[0, 0, 20], [0, 140, 20], [-60, 250, 19], [-180, 280, 18], [-260, 200, 18], [-230, 90, 18], [-320, 10, 19], [-420, 40, 20], [-500, -50, 21], [-450, -170, 21], [-330, -190, 19], [-230, -120, 18], [-130, -190, 19], [-30, -140, 20]],
			tun: [[0.4, 0.49]], ramps: [[0.06, 0], [0.63, 0.1]], rocks: [[0.2, 0.5, 1.9], [0.36, -0.5, 1.8], [0.72, 0.5, 2], [0.9, -0.45, 1.9]], sea: [] },
		{ id: "jungle", name: "Jungle River", text: "Past waterfalls and old temples. Mind the tree trunks.", laps: 2, theme: "jungle", w: [[0.24, 21, 2.8], [0.17, 11, 0.9], [0.08, 6, 4.4]],
			pts: [[0, 0, 19], [-40, 120, 18], [30, 225, 17], [-10, 335, 18], [100, 410, 19], [215, 345, 17], [195, 225, 16], [290, 155, 17], [400, 195, 19], [475, 95, 19], [400, -10, 17], [290, -25, 16], [250, -130, 17], [130, -190, 19], [20, -120, 20]],
			tun: [[0.7, 0.79]], ramps: [[0.3, 0], [0.55, 0.15]], rocks: [[0.06, 0.45, 2], [0.16, -0.5, 2], [0.42, 0.5, 2], [0.62, -0.5, 2.1], [0.9, 0.4, 2.2]], sea: [] },
		{ id: "aurora", name: "Northern Lights", text: "Ice and green light in the sky, and big rolling waves.", laps: 2, theme: "aurora", w: [[0.55, 44, 0.3], [0.28, 20, 1.4], [0.1, 8, 5.2]],
			pts: [[0, 0, 25], [10, 200, 25], [90, 330, 24], [230, 345, 22], [305, 245, 18], [290, 125, 17], [370, 35, 21], [500, 65, 25], [595, -30, 26], [545, -165, 25], [400, -195, 22], [290, -110, 20], [170, -170, 22], [50, -140, 25]],
			tun: [[0.34, 0.43]], ramps: [[0.08, -0.1], [0.56, 0.2]], rocks: [[0.14, 0.45, 3.2], [0.25, -0.45, 3], [0.64, 0.4, 3.4], [0.78, -0.45, 2.8], [0.93, 0.3, 3]], sea: [[640, -60, 160], [-140, 120, 130]] },
		{ id: "volcano", name: "Volcano Bay", text: "Round the smoking mountain, through a tunnel of lava. The hardest one.", laps: 2, theme: "volcano", w: [[0.85, 46, 1.2], [0.44, 24, 2.6], [0.17, 10, 0.2]],
			pts: [[0, 0, 26], [-10, 140, 26], [60, 270, 25], [200, 330, 24], [320, 275, 20], [440, 305, 22], [545, 200, 25], [525, 60, 23], [420, -15, 17], [450, -135, 21], [350, -230, 25], [215, -195, 24], [90, -225, 25], [5, -120, 25]],
			tun: [[0.535, 0.615]], ramps: [[0.1, 0.1], [0.44, 0], [0.9, -0.1]], rocks: [[0.19, 0.45, 3], [0.33, -0.5, 2.6], [0.68, 0.45, 2.8], [0.77, -0.4, 3.2], [0.84, 0.5, 2.8]], sea: [[-140, 60, 140], [620, 180, 140]] }];
	/* five races in a row; the order of the list above */
	var CUPS = [{ id: "sun", name: "Sun Cup", c: ["palm", "cave", "harbour", "glacier", "storm"] }, { id: "star", name: "Star Cup", c: ["blossom", "canyon", "jungle", "aurora", "volcano"] }];

	/* ---------- the vehicles: power, top speed, turning, grip (how fast sideways sliding stops), weight, length ---------- */
	var CRAFT = [
		{ id: "marlin", name: "Marlin", kind: "ski", text: "Good at everything", acc: 13.4, top: 28, turn: 1.62, grip: 2.7, mass: 1, len: 1.35, wid: 0.55, c: ["#1f7fd6", "#ffffff"] },
		{ id: "wasp", name: "Wasp", kind: "ski", text: "Jumps out of corners, a little slower on the straights", acc: 15.6, top: 27, turn: 1.74, grip: 2.9, mass: 0.86, len: 1.2, wid: 0.5, c: ["#ffc21f", "#1d1d24"] },
		{ id: "orca", name: "Orca", kind: "ski", text: "Heavy and fast, wide in the bends", acc: 12, top: 29.2, turn: 1.5, grip: 2.5, mass: 1.25, len: 1.5, wid: 0.62, c: ["#20232e", "#f2f5fa"] },
		{ id: "coral", name: "Coral", kind: "ski", text: "Holds the line, never slides far", acc: 13, top: 27.7, turn: 1.6, grip: 3.6, mass: 1, len: 1.35, wid: 0.58, c: ["#ff5a5f", "#ffe9d6"] },
		{ id: "skipper", name: "Skipper", kind: "boat", text: "A small speedboat: calm in waves", acc: 11.6, top: 29, turn: 1.42, grip: 3, mass: 1.7, len: 2.2, wid: 0.85, c: ["#c9372c", "#f7efe2"] },
		{ id: "comet", name: "Mahogany", kind: "boat", text: "Long wooden racer: the highest speed, the widest turn", acc: 10.8, top: 30, turn: 1.32, grip: 2.7, mass: 1.9, len: 2.5, wid: 0.85, c: ["#8a4a24", "#f0dcb4"] }];
	var NAMES = ["Tide", "Marlow", "Ines", "Koa", "Bruno", "Saga", "Pim"];

	/* ---------- a course worked out: points every 4 m or so ---------- */
	var ready = {};
	function course(id) {
		if (ready[id]) return ready[id]; var C = COURSES.filter(function (c) { return c.id === id; })[0]; if (!C) return null; var P = C.pts, n = P.length, S = [], i, j, k, u, len = 0, SUB = 26;
		function cr(a, b, c, d, u) { return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u); }
		var raw = []; for (i = 0; i < n; i++) for (j = 0; j < SUB; j++) { u = j / SUB; var a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n]; raw.push([cr(a[0], b[0], c[0], d[0], u), cr(a[1], b[1], c[1], d[1], u), b[2] + (c[2] - b[2]) * u]); }
		var L = [0]; for (i = 1; i <= raw.length; i++) { a = raw[i - 1]; b = raw[i % raw.length]; L.push(L[i - 1] + Math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]))); }
		len = L[raw.length]; var N = Math.round(len / 4), st = len / N; k = 0;
		for (i = 0; i < N; i++) { var t = i * st; while (L[k + 1] < t) k++; u = (t - L[k]) / (L[k + 1] - L[k]); a = raw[k]; b = raw[(k + 1) % raw.length]; S.push({ x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, w: a[2] + (b[2] - a[2]) * u }); }
		for (i = 0; i < N; i++) { a = S[(i + N - 1) % N]; b = S[(i + 1) % N]; var dx = b.x - a.x, dz = b.z - a.z, l = Math.sqrt(dx * dx + dz * dz); S[i].tx = dx / l; S[i].tz = dz / l; }
		var T = { id: id, C: C, S: S, N: N, st: st, len: len, tun: [], ramps: [], rocks: [], gates: [], laps: C.laps };
		(C.tun || []).forEach(function (q) { T.tun.push([Math.round(q[0] * N), Math.round(q[1] * N)]); });
		for (i = 0; i < N; i++) { S[i].cv = 0; T.tun.forEach(function (q) { var e = Math.min(i - q[0], q[1] - i); if (e >= 0) S[i].cv = 1; S[i].q = Math.max(S[i].q || 0, cl((e + 5) / 8, 0, 1)); }); S[i].q = S[i].q || 0; }
		function put(q) { var s = S[Math.round(q[0] * N) % N], o = q[1] * s.w; return { x: s.x + s.tz * o, z: s.z - s.tx * o, tx: s.tx, tz: s.tz, i: Math.round(q[0] * N) % N }; }
		(C.ramps || []).forEach(function (q) { var r = put(q); r.L = 5; r.W = 3.6; r.H = 2.3; T.ramps.push(r); }); (C.rocks || []).forEach(function (q) { var r = put(q); r.r = q[2]; T.rocks.push(r); });
		/* a gate about every 110 m: its middle moves from side to side; width 9 */
		k = Math.round(len / 110); for (i = 0; i < k; i++) { j = Math.round((i + 0.5) / k * N) % N; var o = [0.38, -0.34, 0.12, -0.4, 0.3, -0.1][i % 6]; T.rocks.concat(T.ramps).forEach(function (r) { if (Math.abs(r.i - j) < 7) o = r.r ? ((r.x - S[j].x) * S[j].tz - (r.z - S[j].z) * S[j].tx > 0 ? -0.35 : 0.35) : 0; }); if (S[j].cv) o *= 0.6; o *= S[j].w; T.gates.push({ i: j, o: o, x: S[j].x + S[j].tz * o, z: S[j].z - S[j].tx * o, tx: S[j].tx, tz: S[j].tz, W: 5.5 }); }
		T.W = C.w.map(function (w) { var kk = TAU / w[1]; return { a: w[0], kx: kk * sin(w[2]), kz: kk * cos(w[2]), om: Math.sqrt(G * kk) * 0.8, ph: w[2] * 7 }; });
		return (ready[id] = T);
	}
	/* height of the sea without ramps. calm = 0 open water, 1 under rock */
	function wave(T, x, z, t, calm) { var y = 0, i, w; for (i = 0; i < T.W.length; i++) { w = T.W[i]; y += w.a * sin(w.kx * x + w.kz * z - w.om * t + w.ph); } return y * (1 - 0.62 * calm); }
	/* what carries the hull: the sea, or a ramp floating on it */
	function floor(T, x, z, t, s) {
		var y = wave(T, x, z, t, s.q), i, r, dx, dz, a, b, h; s.onr = 0;
		for (i = 0; i < T.ramps.length; i++) { r = T.ramps[i]; dx = x - r.x; dz = z - r.z; if (dx > 9 || dx < -9 || dz > 9 || dz < -9) continue; a = dx * r.tx + dz * r.tz; b = dx * r.tz - dz * r.tx; if (a > -r.L && a < r.L && b > -r.W && b < r.W) { h = -0.3 + (r.H + 0.3) * (a + r.L) / (2 * r.L); if (h > y - 0.2) { y = Math.max(y, h); s.onr = 1; } } }
		return y;
	}

	/* ---------- one rider ---------- */
	function rider(T, craft, slot, name) {
		var S = T.S, i = (T.N - 6 - Math.floor(slot / 2) * 3) % T.N, s = S[i], o = (slot % 2 ? 0.26 : -0.26) * s.w; if (slot === 0) o = -0.12 * s.w;
		return { c: craft, name: name || "", x: s.x + s.tz * o, y: 0, z: s.z - s.tx * o, vx: 0, vy: 0, vz: 0, h: head(s.tx, s.tz), r: 0, p: 0, pv: 0, b: 0, bv: 0, st: 0, i: i, lap: 0, q: s.q, air: 0, at: 0, wet: 1, boost: 0.35, bon: 0, trick: 0, tt: 0, tk: 0, wipe: 0, gate: 0, got: 0, miss: 0, done: 0, best: 0, ls: 0, prog: -1, spd: 0, slam: 0, onr: 0, side: 0, ai: null, hits: 0 };
	}
	/* heading of a direction without atan2: search with the own sine (exact enough, the same everywhere) */
	function head(tx, tz) { var a = 0, st = PI / 2, i, d; if (tz < 0) a = tx >= 0 ? PI * 0.75 : -PI * 0.75; for (i = 0; i < 40; i++) { d = sin(a) * tz - cos(a) * tx; a -= cl(d, -1, 1) * (cos(a) * tz + sin(a) * tx >= 0 ? 1 : 1.6); } return wrap(a); }
	function near(T, k, x, z) { var S = T.S, N = T.N, b = 1e18, bi = k.i, j, i, d, dx, dz; for (j = -4; j <= 5; j++) { i = (k.i + j + N) % N; dx = x - S[i].x; dz = z - S[i].z; d = dx * dx + dz * dz; if (d < b) { b = d; bi = i; } } return bi; }

	/* c = {s: steering -3..3, g: 0 roll, 1 gas, 2 brake, b: 1 boost / trick} */
	function step(T, k, c, t, ev) {
		var C = k.c, S = T.S, sh = sin(k.h), ch = cos(k.h), fx = sh, fz = ch, rx = ch, rz = -sh, L = C.len, W = C.wid, vf, vs, i, d;
		var sp = floor(T, k.x + fx * L, k.z + fz * L, t, k), or = k.onr, ss = floor(T, k.x - fx * L, k.z - fz * L, t, k); or += k.onr; var sl = floor(T, k.x - rx * W, k.z - rz * W, t, k), sr = floor(T, k.x + rx * W, k.z + rz * W, t, k); or += k.onr;
		var mid = (sp + ss + sl + sr) / 4, slope = (sp - ss) / (2 * L), bank = (sr - sl) / (2 * W); vf = k.vx * fx + k.vz * fz; vs = k.vx * rx + k.vz * rz;
		var steer = c.s / 3, gas = c.g === 1 ? 1 : 0, brake = c.g === 2 ? 1 : 0; if (k.wipe > 0) { k.wipe -= DT; steer = 0; gas = 0; brake = 0; }
		k.st += cl(steer - k.st, -5.2 * DT, 5.2 * DT);
		/* up and down: the hull is a spring on the water, planing lifts it */
		var pv = cl(vf, 0, 40), lift = pv * 0.0075, dep = mid + 0.12 + lift - k.y, wv = (mid - (k.pm == null ? mid : k.pm)) / DT; k.pm = mid; if (wv > 14) wv = 14; if (wv < -14) wv = -14;
		var ay = -G, wet = dep > (k.air ? 0 : -0.13);
		if (wet && dep > 0) { ay += cl(dep, 0, 1.6) * (62 / C.mass + 6) + (wv - k.vy) * (dep > 0.05 ? 5.2 : 2.2); }
		if (!k.air && !wet) { k.air = 1; k.at = 0; k.jy = k.y; }
		if (k.air) { k.at += DT; if (wet) land(k, slope, vf, ev, or); }
		k.vy += ay * DT; if (k.vy > 9) k.vy = 9; k.y += k.vy * DT; if (k.y < mid - 0.9) { k.y = mid - 0.9; if (k.vy < wv) k.vy = wv; }
		/* nose and lean follow the water, in the air they are free */
		var pt = wet ? slope + (gas ? 0.05 + (1 - cl(vf / 16, 0, 1)) * 0.14 : -0.02) - brake * 0.08 : cl(k.vy * 0.03, -0.32, 0.4), kp = wet ? 46 : 5; k.pv += ((pt - k.p) * kp - k.pv * (wet ? 9 : 3)) * DT; k.p += k.pv * DT;
		var bt = wet ? -bank * 0.55 + k.st * (0.12 + 0.5 * cl(pv / 26, 0, 1)) : k.st * 0.35; k.bv += ((bt - k.b) * 40 - k.bv * 10) * DT; k.b += k.bv * DT;
		/* forward */
		if (c.b && !k.pb) { if (k.air && k.at > 0.1 && !k.trick && k.wipe <= 0) { k.trick = k.st < -0.4 ? 2 : k.st > 0.4 ? 3 : 1; k.tt = 0; ev.push({ e: "trick", k: k }); } }
		k.bon = 0; if (c.b && !k.air && k.boost > 0 && k.wipe <= 0) { k.bon = 1; k.boost -= DT / 2.6; if (k.boost < 0) k.boost = 0; } k.pb = c.b;
		if (k.trick) { k.tt += DT / 0.86; if (k.tt >= 1) { k.trick = 0; k.tk++; ev.push({ e: "flip", k: k }); } }
		if (k.tow > 0) k.tow -= DT;
		var top = C.top * (k.bon ? 1.27 : 1) * (k.tow > 0 ? 1.045 : 1) * (k.ai ? k.ai.f : 1), acc = C.acc * (k.bon ? 1.6 : 1);
		if (wet) {
			var drag = acc / (top * top) * vf * (vf > 0 ? vf : -vf); vf += (gas || k.bon ? acc : 0) * DT - drag * DT - vf * (gas ? 0.02 : 0.42) * DT; vf -= slope * G * (or ? 0.35 : 0.62) * DT; vs -= bank * G * 0.3 * DT;
			if (brake) vf -= (vf > 0.5 ? 13 : vf > -4 ? 4 : 0) * DT;
			vf -= (k.st > 0 ? k.st : -k.st) * vf * 0.085 * DT * (1 + brake);
			/* turning: the jet pushes the back round, so gas helps; the brake makes it tight and sliding */
			var tr = C.turn * k.st * cl(vf / 7, -0.6, 1) * (1 - 0.3 * cl((vf - 12) / 20, 0, 1)) * (gas || k.bon ? 1 : 0.72) * (brake && vf > 6 ? 1.42 : 1); k.r += (tr - k.r) * 6.5 * DT;
			d = C.grip * (brake ? 0.55 : 1) * DT; vs -= vs * (d > 1 ? 1 : d);
		} else { vf -= vf * 0.03 * DT; k.r += (k.st * 0.5 - k.r) * 2 * DT; }
		if (k.wipe > 0) { vf -= vf * 2.4 * DT; vs -= vs * 2.4 * DT; }
		k.h = wrap(k.h + k.r * DT); k.vx = fx * vf + rx * vs; k.vz = fz * vf + rz * vs; k.x += k.vx * DT; k.z += k.vz * DT; k.spd = Math.sqrt(k.vx * k.vx + k.vz * k.vz); k.air = wet ? 0 : 1; k.wet = wet ? 1 : 0; k.vs = vs; k.vf = vf;
		/* where on the course */
		i = near(T, k, k.x, k.z); var s = S[i]; if (i !== k.i) { d = i - k.i; if (d < -T.N / 2) { k.lap++; } else if (d > T.N / 2) { k.lap--; } k.i = i; } k.q = s.q;
		var o = (k.x - s.x) * s.tz - (k.z - s.z) * s.tx; k.side = o; k.prog = k.lap * T.N + i + ((k.x - s.x) * s.tx + (k.z - s.z) * s.tz) / T.st;
		/* the shore */
		d = (o > 0 ? o : -o) - s.w + 0.9; if (d > 0) { var nx = o > 0 ? s.tz : -s.tz, nz = o > 0 ? -s.tx : s.tx, vn = k.vx * nx + k.vz * nz, e = s.cv ? 1 : cl(d * 0.35, 0.05, 1); k.x -= nx * d * e; k.z -= nz * d * e; if (vn > 0) { k.vx -= nx * vn * 1.35; k.vz -= nz * vn * 1.35; if (vn > 4) { ev.push({ e: "bump", k: k, v: vn }); k.hits++; } } k.vx -= k.vx * 1.1 * DT; k.vz -= k.vz * 1.1 * DT; if (vn > 0) { var hd = wrap(head2(s.tx, s.tz) - k.h); if (hd > -1.9 && hd < 1.9) k.h = wrap(k.h + hd * 0.07); } }
		for (i = 0; i < T.rocks.length; i++) { var r = T.rocks[i], ex = k.x - r.x, ez = k.z - r.z; d = r.r + 0.8; e = ex * ex + ez * ez; if (e < d * d && k.y < r.r * 1.1) { e = Math.sqrt(e) || 1; ex /= e; ez /= e; k.x = r.x + ex * d; k.z = r.z + ez * d; vn = k.vx * ex + k.vz * ez; if (vn < 0) { k.vx -= ex * vn * 1.5; k.vz -= ez * vn * 1.5; ev.push({ e: "bump", k: k, v: -vn }); k.hits++; if (vn < -15) { k.wipe = 0.7; } } } }
		/* gates: the nearer to the middle, the more boost */
		var g = T.gates[k.gate]; if (g) { d = (k.x - g.x) * g.tx + (k.z - g.z) * g.tz; var ds = (k.x - g.x) * g.tz - (k.z - g.z) * g.tx, ahead = i2(T, k.i, g.i); if (d >= 0 && d < 12 && ahead > -6) { if (ds < g.W && ds > -g.W) { var ex2 = (ds < 0 ? -ds : ds) / g.W; k.boost = Math.min(1, k.boost + 0.2 + 0.14 * (1 - ex2)); k.got++; ev.push({ e: "gate", k: k, g: k.gate, good: ex2 < 0.35 ? 1 : 0 }); } else { k.miss++; ev.push({ e: "miss", k: k, g: k.gate }); } k.gate = (k.gate + 1) % T.gates.length; } else if (ahead < -8 && ahead > -60) { k.gate = (k.gate + 1) % T.gates.length; k.miss++; } }
	}
	function i2(T, i, g) { var d = g - i; if (d > T.N / 2) d -= T.N; if (d < -T.N / 2) d += T.N; return d; }
	var hc = {}; function head2(x, z) { var key = x + "," + z; return hc[key] == null ? (hc[key] = head(x, z)) : hc[key]; }
	function land(k, slope, vf, ev, or) {
		var big = k.at > 0.45, fall = -k.vy; k.slam = fall; if (k.trick) { k.trick = 0; k.tk = 0; k.wipe = 1.15; k.boost *= 0.6; ev.push({ e: "wipe", k: k }); k.vx *= 0.45; k.vz *= 0.45; }
		else if (k.tk) { k.boost = Math.min(1, k.boost + 0.42 * k.tk); ev.push({ e: "nice", k: k, n: k.tk }); k.tk = 0; }
		else if (big && !or) { var off = k.p - slope; if (off < 0) off = -off; if (off < 0.22) { k.boost = Math.min(1, k.boost + 0.06); } else { k.vx *= 0.93; k.vz *= 0.93; } }
		if (k.at > 0.22 || fall > 3) ev.push({ e: "splash", k: k, v: fall, at: k.at }); k.air = 0; k.at = 0;
	}

	/* ---------- computer riders: they use the same buttons ---------- */
	function drive(T, k, t, all) {
		var a = k.ai, S = T.S, N = T.N, sp = k.spd, la = 3 + Math.floor(sp * 0.3), s = S[(k.i + la) % N], s2 = S[(k.i + la * 2 + 3) % N], s3 = S[(k.i + la * 3 + 4) % N], off, i, g, d, c = { s: 0, g: 1, b: 0 };
		var bend = s.tz * s3.tx - s.tx * s3.tz; off = cl(bend * 0.95, -0.55, 0.55) * s.w * a.line + a.off * s.w * 0.22;
		g = T.gates[k.gate]; d = i2(T, k.i, g.i); if (d > 0 && d < 16) { off = g.o + a.off * 2.2 * (1 - a.sk) ; if (d < la) { s = S[g.i]; } }
		for (i = 0; i < T.rocks.length; i++) { var r = T.rocks[i]; d = i2(T, k.i, r.i); if (d > -1 && d < 14) { var ro = (r.x - S[r.i].x) * S[r.i].tz - (r.z - S[r.i].z) * S[r.i].tx; if (Math.abs(off - ro) < r.r + 3.2) off = ro + (off >= ro ? 1 : -1) * (r.r + 3.4); } }
		off = cl(off, -s.w + 3.5, s.w - 3.5); var tx = s.x + s.tz * off - k.x, tz = s.z - s.tx * off - k.z, l = Math.sqrt(tx * tx + tz * tz) || 1; tx /= l; tz /= l;
		var sh = sin(k.h), ch = cos(k.h), er = sh * tz - ch * tx, fw = sh * tx + ch * tz; er = -er; if (fw < 0) er = er > 0 ? 1 : -1; c.s = cl(Math.round(er * 8.5 - k.r * 0.5), -3, 3);
		var sharp = Math.abs(S[(k.i + la) % N].tx * s2.tz - S[(k.i + la) % N].tz * s2.tx); if ((sharp > 0.62 && sp > 21) || (Math.abs(er) > 0.62 && sp > 13)) c.g = 0; if (Math.abs(er) > 0.85 && sp > 15) c.g = 2;
		if (k.boost > a.save && sharp < 0.3 && Math.abs(er) < 0.16) a.use = 1; if (k.boost < 0.03 || sharp > 0.5) a.use = 0; if (a.use && !k.air) c.b = 1;
		if (k.air && k.vy > 5 && a.trick && k.at > 0.1 && k.at < 0.2) c.b = 1;
		return c;
	}

	/* ---------- a race ----------
	   o: {course, craft (index), mode: "race" | "time", level: 0 easy, 1 medium, 2 hard, 3 expert, seed} */
	function race(o) {
		var T = course(o.course), R = rng(hash((o.seed || "x") + o.course)), g = { T: T, mode: o.mode, level: o.level || 0, t: 0, wt: 0, go: 210, ks: [], ev: [], over: 0, laps: o.laps || T.laps, rank: [], fin: 0 }, i, me;
		me = rider(T, CRAFT[o.craft], o.mode === "time" ? 0 : 5, "You"); me.me = 1; g.me = me; g.craft = o.craft;
		if (o.mode === "race") { var nm = NAMES.slice(), base = [0.865, 0.94, 0.995, 1.035][g.level]; for (i = 0; i < 5; i++) { var k = rider(T, CRAFT[Math.floor(R() * CRAFT.length)], i, nm.splice(Math.floor(R() * nm.length), 1)[0]); k.ai = { f: 1, base: base + (R() - 0.35) * 0.05 - i * 0.004, line: 0.4 + R() * 0.7, off: R() * 2 - 1, sk: [0.2, 0.6, 0.95, 1][g.level], save: [0.95, 0.6, 0.35, 0.2][g.level] + R() * 0.2, use: 0, trick: g.level > 0 && R() < 0.35 * g.level }; k.ai.f = k.ai.base; g.ks.push(k); } }
		g.ks.push(me); g.ks.forEach(function (k) { k.y = wave(T, k.x, k.z, 0, k.q) + 0.1; k.gate = 0; }); return g;
	}
	/* one step. inp = the player's buttons; the sea moves during the countdown too */
	function tick(g, inp) {
		var T = g.T, i, j, a, b, c, k, live = g.go <= 0; if (g.go > 0) { g.go--; if (g.go === 0) g.ev.push({ e: "go" }); }
		g.wt += DT; if (live) g.t++;
		for (i = 0; i < g.ks.length; i++) {
			k = g.ks[i]; c = k.ai || k.done ? null : inp; if (!c) { if (!k.ai) k.ai = { f: 0.82, base: 0.82, line: 0.6, off: 0, sk: 0.7, save: 2, use: 0, trick: 0 }; c = drive(T, k, g.wt, g.ks); if (k.done) c.b = 0; else { /* a light pull so the field stays together */ var gap = (g.me.prog - k.prog) * T.st; k.ai.f = k.ai.base * (1 + cl(gap / 700, -0.05, 0.05)); } }
			if (!live) { c = { s: 0, g: 0, b: 0 }; k.vx *= 0.9; k.vz *= 0.9; } j = k.lap; step(T, k, c, g.wt, g.ev);
			if (k.lap > j && k.lap > (k.top || 0) && !k.done) { k.top = k.lap; if (k.lap > 1) { a = g.t - k.ls; if (!k.best || a < k.best) k.best = a; k.last = a; g.ev.push({ e: "lap", k: k, t: a, n: k.lap - 1 }); } k.ls = g.t; if (k.lap > g.laps) { k.done = g.t; g.rank.push(k); g.ev.push({ e: "finish", k: k, place: g.rank.length }); if (k === g.me) g.fin = g.t; } }
		}
		/* bumping, and the pull behind another one */
		for (i = 0; i < g.ks.length; i++) for (j = i + 1; j < g.ks.length; j++) { a = g.ks[i]; b = g.ks[j]; var dx = b.x - a.x, dz = b.z - a.z, d = dx * dx + dz * dz, m = a.c.wid + b.c.wid + 1; if (d < m * m && Math.abs(a.y - b.y) < 1.4) { d = Math.sqrt(d) || 1; dx /= d; dz /= d; var pu = (m - d) / 2, wa = b.c.mass / (a.c.mass + b.c.mass); a.x -= dx * pu * 2 * wa; a.z -= dz * pu * 2 * wa; b.x += dx * pu * 2 * (1 - wa); b.z += dz * pu * 2 * (1 - wa); var v = (b.vx - a.vx) * dx + (b.vz - a.vz) * dz; if (v < 0) { a.vx += dx * v * wa * 1.2; a.vz += dz * v * wa * 1.2; b.vx -= dx * v * (1 - wa) * 1.2; b.vz -= dz * v * (1 - wa) * 1.2; if (v < -3) g.ev.push({ e: "bump", k: a, k2: b, v: -v }); } } else if (d < 196) { c = dx * a.vx + dz * a.vz > 0 ? a : b; var q = c === a ? b : a, al = (q.x - c.x) * sin(c.h) + (q.z - c.z) * cos(c.h); if (al > 3 && al * al > d * 0.93) c.tow = 0.4; } }
		if (!g.over && g.me.done) g.over = 1; if (!g.over && g.t >= MAXIN * EVERY) g.over = 2;
	}
	function order(g) { return g.ks.slice().sort(function (a, b) { return (a.done || 1e9) - (b.done || 1e9) || b.prog - a.prog; }); }
	function place(g, k) { return order(g).indexOf(k) + 1; }
	function ms(t) { return Math.round(t * 1000 / 60); }
	function clock(m) { if (!(m >= 0)) return "-"; var s = Math.floor(m / 1000), c = Math.floor(m % 1000 / 10); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2) + "." + ("0" + c).slice(-2); }

	/* ---------- time trials: one character for every 4 steps ---------- */
	function code(c) { return AB[(c.s + 3) + 7 * c.g + 21 * (c.b ? 1 : 0)]; }
	function uncode(ch) { var n = AB.indexOf(ch); if (n < 0 || n > 41) return null; return { s: n % 7 - 3, g: Math.floor(n % 21 / 7), b: n > 20 ? 1 : 0 }; }
	/* long presses are the rule: "A" then "~" + count character for repeats of 4 or more */
	function squeeze(s) { var o = "", i = 0, j; while (i < s.length) { j = i; while (j < s.length && s[j] === s[i] && j - i < 64) j++; o += s[i]; if (j - i >= 4) o += "~" + AB[j - i - 1]; else for (var q = i + 1; q < j; q++) o += s[q]; i = j; } return o; }
	function unsqueeze(s) { var o = "", i, n; for (i = 0; i < s.length; i++) { if (s[i] === "~") { n = AB.indexOf(s[++i]); if (n < 0 || !o) return null; o += new Array(n + 1).join(o[o.length - 1]); } else o += s[i]; if (o.length > MAXIN) return null; } return o; }
	function record(g, inp, app) { var o = { v: V, c: g.T.id, k: g.craft, sc: ms(g.fin), b: ms(g.me.best), i: squeeze(inp) }; if (app) o.a = app; return o; }
	function replay(o) { var s = unsqueeze(o.i), g, i, c; if (!s) return null; g = race({ course: o.c, craft: o.k, mode: "time" }); while (g.go > 0) tick(g, { s: 0, g: 0, b: 0 }); g.ev.length = 0; for (i = 0; i < s.length * EVERY && !g.over; i++) { if (i % EVERY === 0) { c = uncode(s[i / EVERY]); if (!c) return null; } tick(g, c); g.ev.length = 0; } g.used = i; g.n = s.length; return g; }
	function verify(o) {
		function bad(e) { return { ok: false, err: e }; }
		if (!o || typeof o !== "object" || o.v !== V) return bad("This ride was made with another version of the rules."); if (typeof o.c !== "string" || !course(o.c)) return bad("Unknown course."); if (!(o.k >= 0 && o.k < CRAFT.length && o.k === Math.floor(o.k))) return bad("Unknown craft.");
		if (typeof o.i !== "string" || o.i.length < 30 || o.i.length > 7600 || !/^[A-Za-z0-9_~-]+$/.test(o.i)) return bad("Bad moves."); var g = replay(o); if (!g) return bad("Bad moves."); if (g.over !== 1) return bad("The ride does not reach the finish."); if (Math.ceil(g.used / EVERY) !== g.n) return bad("There are moves after the finish."); if (ms(g.fin) !== o.sc || ms(g.me.best) !== o.b) return bad("The replay gives another time.");
		return { ok: true, board: o.c, sc: o.sc, n: o.k, key: o.c + o.k + o.i };
	}
	function boardOk(k) { return COURSES.some(function (c) { return c.id === k; }); }
	function parseHistory(rows, acct) { var out = []; (rows || []).forEach(function (r) { var x = r && r[1], op = x && x.op, d; if (!op || op[0] !== "custom_json" || op[1].id !== ID || (op[1].required_posting_auths || [])[0] !== acct) return; try { d = JSON.parse(op[1].json); } catch (e) { return; } out.push({ trx: x.trx_id, ts: Date.parse(x.timestamp + "Z"), rec: d }); }); return out; }
	return { ID: ID, V: V, LOW: LOW, HZ: HZ, EVERY: EVERY, MAXIN: MAXIN, COURSES: COURSES, CUPS: CUPS, CRAFT: CRAFT, sin: sin, cos: cos, wrap: wrap, hash: hash, rng: rng, course: course, wave: wave, race: race, tick: tick, drive: drive, order: order, place: place, ms: ms, clock: clock, code: code, uncode: uncode, squeeze: squeeze, unsqueeze: unsqueeze, record: record, replay: replay, verify: verify, boardOk: boardOk, parseHistory: parseHistory, head: head };
});
