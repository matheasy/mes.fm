/* MESTrain: the pure part of MES Vancouver Train Ride: the route (from data/route.json, built by build_train_ride_data.py), the ground,
   the train's motion, the autopilot, stops and doors, the timetable. No page, no 3D. World: x east, z south, y up, metres.
   s = metres along the track of the train's front. Directions: psi, forward = (sin psi, cos psi), right of travel = (-cos psi, sin psi). */
(function (root) {
	"use strict";
	var R = {}, G = 9.81;
	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
	function mix(a, b, f) { return a + (b - a) * f; }
	R.clamp = clamp; R.smooth = smooth; R.mix = mix; R.G = G;
	/* the train of this page: four cars of our own design, about the size of the real ones */
	R.TRAIN = { cars: 4, car: 17, len: 68, w: 2.65, h: 3.35, floor: 0.95, acc: 1.0, brake: 1.15, emergency: 2.2, jerk: 0.95, power: 11.5, vtop: 25 };
	/* seconds from Surrey Central in the usual weekday timetable (TransLink GTFS, December 2026) */
	R.TIMES = { "Surrey Central": 0, "Gateway": 120, "Scott Road": 300, "Columbia": 480, "New Westminster": 600, "22nd Street": 780, "Edmonds": 900, "Royal Oak": 1080, "Metrotown": 1200, "Patterson": 1260, "Joyce–Collingwood": 1440, "29th Avenue": 1500, "Nanaimo": 1620, "Commercial–Broadway": 1800, "Main Street–Science World": 1980, "Stadium–Chinatown": 2100 };
	/* what is worth a look after each stop */
	R.NOTES = {
		"Surrey Central": "Towers of Surrey's new centre. The track runs high above the streets.", "Gateway": "The line turns west and drops toward the Fraser River.", "Scott Road": "Next comes the bridge over the Fraser River, 616 metres long. Look for the mountains on the right.",
		"Columbia": "A short tunnel under New Westminster, once the capital of British Columbia.", "New Westminster": "The river is on the left.", "22nd Street": "Homes on the slope above the river. Now the track climbs into Burnaby.", "Edmonds": "The highest part of the line comes next.",
		"Royal Oak": "Workshops and low houses, with mountains to the north.", "Metrotown": "The towers of Metrotown stand on both sides.", "Patterson": "Central Park: tall firs on the left.", "Joyce–Collingwood": "Now the train is in the city of Vancouver.", "29th Avenue": "A quiet part of the line, close to the ground.",
		"Nanaimo": "Trout Lake is on the right, among the trees.", "Commercial–Broadway": "The busiest place to change trains. Downtown is straight ahead.", "Main Street–Science World": "The silver dome is Science World, at the end of False Creek.", "Stadium–Chinatown": "The arena and the stadium are next to the station. This is the end of the ride."
	};

	/* ---- the packed file ---- */
	function bytes(b) { if (typeof atob === "function") { var s = atob(b), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; } return new Uint8Array(Buffer.from(b, "base64")); }
	function sum(a, k) { var o = new Float32Array(a.length), v = 0; for (var i = 0; i < a.length; i++) { v += a[i]; o[i] = v * k; } return o; }
	function grid(b, w, h, k) { var q = bytes(b), n = w * h, o = new Float32Array(n); for (var j = 0, i = 0; j < h; j++) { var v = 0; for (var x = 0; x < w; x++, i++) { var d = q[i] | q[n + i] << 8; if (d > 32767) d -= 65536; v += d; o[i] = v * k; } } return o; }
	function hash2(x, y) { var n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
	function noise(x, y) { var X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return mix(mix(hash2(X, Y), hash2(X + 1, Y), u), mix(hash2(X, Y + 1), hash2(X + 1, Y + 1), u), v) * 2 - 1; }
	R.noise = noise; R.hash2 = hash2;

	R.route = function (d) {
		var W = { d: d, step: d.step }, n = d.x.length, ST = d.step, x = sum(d.x, 0.1), z = sum(d.z, 0.1), y = sum(d.y, 0.05), opp = sum(d.opp, -0.1), vm = sum(d.vmax, 1 / 3.6), psi = new Float32Array(n), i;
		W.n = n; W.len = (n - 1) * ST; W.x = x; W.y = y; W.z = z; W.opp = opp;
		for (i = 0; i < n; i++) { var a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), p = Math.atan2(x[b] - x[a], z[b] - z[a]); if (i) { while (p - psi[i - 1] > Math.PI) p -= 2 * Math.PI; while (p - psi[i - 1] < -Math.PI) p += 2 * Math.PI; } psi[i] = p; }
		function cub(A, k, f) { var a = A[k > 0 ? k - 1 : 0], b = A[k], c = A[k + 1], e = A[k + 2 < n ? k + 2 : n - 1]; return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - e + f * (3 * (b - c) + e - a))); }
		function lin(A, s) { var u = clamp(s / ST, 0, n - 1.001), k = Math.floor(u); return A[k] + (A[k + 1] - A[k]) * (u - k); }
		/* the rail at s; psi = heading, grade = rise per metre, curv = turn per metre (+ = to the left), opp = the other track, metres to the right (it is on the left, so negative) */
		W.at = function (s, o) { o = o || {}; var u = clamp(s / ST, 0, n - 1.001), k = Math.floor(u), f = u - k; o.s = s; o.x = cub(x, k, f); o.y = cub(y, k, f); o.z = cub(z, k, f); o.psi = cub(psi, k, f); o.opp = opp[k] + (opp[k + 1] - opp[k]) * f; o.grade = (y[k + 1] - y[k]) / ST; o.curv = (psi[k + 1] - psi[k]) / ST; o.kind = +d.kind[k]; return o; };
		W.kind = function (s) { return +d.kind[clamp(Math.floor(s / ST), 0, n - 1)]; };
		/* speeds: the posted limit, held until the whole train has passed, and braked for in time */
		var L = new Float32Array(n), back = Math.ceil(R.TRAIN.len / ST), V = new Float32Array(n);
		for (i = 0; i < n; i++) { var m = 99; for (var k = Math.max(0, i - back); k <= i; k++) m = Math.min(m, vm[k]); L[i] = Math.min(m, R.TRAIN.vtop); } W.lim = L;
		V.set(L); for (i = n - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] * V[i + 1] + 2 * 0.65 * ST)); W.limit = function (s) { return L[clamp(Math.floor(s / ST), 0, n - 1)]; }; W.target = function (s) { return lin(V, s); };

		/* stations: stop = where the front of the train belongs, side = -1 doors on the left, 1 on the right */
		W.st = d.st.map(function (q, i) {
			var P = q.p.length ? q.p.slice() : [[q.s - 41, q.s + 41, -8.2, -1.5]], a = 1e9, b = -1e9, o = lin(opp, q.s), side = 0; P = P.map(function (p) { a = Math.min(a, p[0]); b = Math.max(b, p[1]); return p.slice(); });
			var mine = P.filter(function (p) { return p[3] <= 0.2 ? p[3] > -3 : p[2] > -0.5 && p[2] < 3; })[0] || P[0]; side = (mine[2] + mine[3]) / 2 < 0 ? -1 : 1;
			var w = R.TRAIN.w / 2 + 0.09, island = side < 0 && o < -6;
			P = P.map(function (p) { var left = (p[2] + p[3]) / 2 < 0, r = { a: p[0], b: p[1], l: p[2], r: p[3], s: left ? -1 : 1 }; if (left && island) { r.r = -w; r.l = o + w; } else if (left) { r.r = o - w; r.l = Math.min(p[2], o - w - 3); } else { r.l = w; r.r = Math.max(p[3], w + 3); } return r; });
			if (a > b - R.TRAIN.len - 4) { var c = (a + b) / 2; a = c - R.TRAIN.len / 2 - 3; b = c + R.TRAIN.len / 2 + 3; P.forEach(function (p) { p.a = a; p.b = b; }); }
			return { i: i, name: q.n, s: q.s, a: a, b: b, plat: P, side: side, island: island, stop: (a + b) / 2 + R.TRAIN.len / 2, t: R.TIMES[q.n], note: R.NOTES[q.n], y: lin(y, q.s), under: +d.kind[Math.round(q.s / ST)] === 2 };
		});
		W.station = function (s) { for (var i = 0; i < W.st.length; i++) if (s > W.st[i].a - 1 && s < W.st[i].b + 1) return W.st[i]; return null; };

		/* ---- ground ---- */
		var g = d.g, H = grid(g.h, g.nx + 1, g.nz + 1, 0.25), C = bytes(g.cls), CW = g.nx * 2, CH = g.nz * 2, F = grid(d.far.h, d.far.nx + 1, d.far.nz + 1, 1), f0 = d.far; W.C = C; W.CW = CW; W.CH = CH;
		function bil(A, w, h, u, v) { u = clamp(u, 0, w - 1.001); v = clamp(v, 0, h - 1.001); var i = Math.floor(u), j = Math.floor(v), f = u - i, q = v - j, k = j * w + i; return (A[k] * (1 - f) + A[k + 1] * f) * (1 - q) + (A[k + w] * (1 - f) + A[k + w + 1] * f) * q; }
		W.inside = function (x, z) { return x > g.x0 && z > g.z0 && x < g.x0 + g.nx * g.d && z < g.z0 + g.nz * g.d; };
		W.land = function (x, z) { return bil(H, g.nx + 1, g.nz + 1, (x - g.x0) / g.d, (z - g.z0) / g.d); };
		W.farLand = function (x, z) { return bil(F, f0.nx + 1, f0.nz + 1, (x - f0.x0) / f0.d, (z - f0.z0) / f0.d); }; W.far = f0; W.F = F;
		/* 0 homes, 1 trees and parks, 2 works, shops, offices, 3 sea and river, 4 lake */
		W.cls = function (x, z) { var i = Math.floor((x - g.x0) / 50), j = Math.floor((z - g.z0) / 50); return i < 0 || j < 0 || i >= CW || j >= CH ? 1 : C[j * CW + i] & 15; };
		W.water = function (x, z) { var u = (x - g.x0) / 50 - 0.5, v = (z - g.z0) / 50 - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, q = v - j; if (i < 0 || j < 0 || i >= CW - 1 || j >= CH - 1) return 0; var k = j * CW + i; return ((C[k] >> 4) * (1 - f) * (1 - q) + (C[k + 1] >> 4) * f * (1 - q) + (C[k + CW] >> 4) * (1 - f) * q + (C[k + CW + 1] >> 4) * f * q) / 15; };
		/* nearest point of the track, if it is close: out.s, out.d (metres to the right) */
		var cell = 40, grd = {}; for (i = 0; i < n; i++) { var key = Math.floor(x[i] / cell) + ":" + Math.floor(z[i] / cell); (grd[key] || (grd[key] = [])).push(i); }
		W.near = function (px, pz, out) {
			var X = Math.floor(px / cell), Z = Math.floor(pz / cell), best = 1e9, bi = -1; for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) { var l = grd[(X + a) + ":" + (Z + b)]; if (l) for (var q = 0; q < l.length; q++) { var i = l[q], dx = px - x[i], dz = pz - z[i], e = dx * dx + dz * dz; if (e < best) { best = e; bi = i; } } }
			if (bi < 0) return false; var ax = px - x[bi], az = pz - z[bi], sn = Math.sin(psi[bi]), cs = Math.cos(psi[bi]); out.i = bi; out.s = bi * ST + ax * sn + az * cs; out.d = -ax * cs + az * sn; return true;
		};
		/* coarse distance to the track for everything that must keep away from it */
		var big = 200, bg = {}; for (i = 0; i < n; i += 5) { var kx = Math.floor(x[i] / big), kz = Math.floor(z[i] / big); for (var aa = -1; aa <= 1; aa++) for (var bb = -1; bb <= 1; bb++) { var kk = (kx + aa) + ":" + (kz + bb), ll = bg[kk] || (bg[kk] = []); ll.push(i); } }
		W.dist = function (px, pz) { var l = bg[Math.floor(px / big) + ":" + Math.floor(pz / big)], m = 1e9; if (!l) return 400; for (var i = 0; i < l.length; i++) { var dx = px - x[l[i]], dz = pz - z[l[i]], e = dx * dx + dz * dz; if (e < m) m = e; } return Math.min(400, Math.sqrt(m)); };
		var tmp = {};
		/* the ground with the river bed, and the track's own cut or bank in it */
		W.H = function (px, pz) {
			var h, w = 0; if (W.inside(px, pz)) { h = W.land(px, pz); w = W.water(px, pz); } else h = W.farLand(px, pz);
			if (w > 0.01) h = mix(Math.max(h, 1.2), -7, smooth(0.25, 0.7, w)); else if (h < 4) h = Math.max(h, 1.2); if (!W.inside(px, pz) && h <= 1.3) h = -6;
			if (W.near(px, pz, tmp)) {
				var i = tmp.i, e = tmp.d > 0 ? tmp.d - 3.2 : opp[i] - 3.2 - tmp.d, k = +d.kind[i], r = y[i], st = W.station(tmp.s);
				if (k === 0) { if (st) e -= 7; h = mix(r - 0.75, h, smooth(0, 13, e)); }
				else if (k === 2) h = Math.max(h, mix(r + 6.4, h, smooth(4, 40, e)));
				else h = Math.min(h, mix(r - 2.6, h, smooth(0, 16, e - (st ? 7 : 0))));
			}
			return h;
		};
		/* the cable-stayed bridge: the middle of the water under it, towers half a main span away */
		(function () { var a = 0, m = 0, o = {}; for (var s = d.sky[0]; s < d.sky[1]; s += 10) { W.at(s, o); if (W.water(o.x, o.z) > 0.5) { a += s; m++; } } var c = m ? a / m : (d.sky[0] + d.sky[1]) / 2; W.sky = { a: c - 308, b: c + 308, c: c, t: [c - 170, c + 170], top: 123, main: 340 }; })();
		return W;
	};

	/* ---- tunnels as a row of boxes: everything of the surface (ground, roads, cellars) that lies inside one is not drawn ----
	   seg = {x, z, sn, cs: middle and direction, h: half length, l, r: left and right edge, y0, y1}; the last ones (from n) are the open cuts in front of the mouths, for the ground only */
	R.BORE = 2.35; R.tunnels = function (W) {
		var L = [], a = null, s; function one(a, b) {
			var t = { a: a, b: b, seg: [], mouths: [] }, s; function add(p, q, cut) { var o = W.at((p + q) / 2, {}), A = W.at(p, {}), B = W.at(q, {}), g = { x: o.x, z: o.z, sn: Math.sin(o.psi), cs: Math.cos(o.psi), h: (q - p) / 2 + (cut ? 0 : 0.3), l: Math.min(A.opp, B.opp) - R.BORE - 0.45, r: R.BORE + 0.45, y0: Math.min(A.y, B.y) - 1.2, y1: Math.max(A.y, B.y) + 5.12 }; if (cut) { g.l += 0.35; g.r -= 0.35; g.y0 = Math.min(A.y, B.y) - 0.6; g.y1 = g.y0 + 60; } else W.st.forEach(function (w) { if (w.under && q >= w.a - 5 && p <= w.b + 5) { w.plat.forEach(function (f) { g.l = Math.min(g.l, f.l - 1.3); g.r = Math.max(g.r, f.r + 1.3); }); g.y1 += 0.6; } }); t.seg.push(g); }
			add(a, a + 10); add(a + 10, a + 20); for (s = a + 20; s < b - 1; s += 20) add(s, Math.min(b, s + 20)); t.n = t.seg.length; if (a > 30) { t.mouths.push({ s: a, out: -1 }); add(a - 24, a, true); } if (b < W.len - 30) { t.mouths.push({ s: b, out: 1 }); add(b, b + 24, true); } return t;
		}
		for (s = 0; s < W.len; s += W.step) { var k = W.kind(s + 0.5) === 2; if (k && a === null) a = s; if (!k && a !== null) { L.push(one(a, s)); a = null; } } if (a !== null) L.push(one(a, W.len - 2)); return L;
	};
	R.bored = function (t, x, y, z, cut) { for (var i = 0; i < (cut ? t.seg.length : t.n); i++) { var g = t.seg[i], dx = x - g.x, dz = z - g.z, w = dz * g.sn - dx * g.cs; if (Math.abs(dx * g.sn + dz * g.cs) < g.h && w > g.l && w < g.r && y > g.y0 && y < g.y1) return true; } return false; };

	/* ---- roads to drive and walk on: {Q: [[x, y, z, metres from the start]], L}. q = {r: road, d: 1 or -1, s}; fills x, y, z, psi ---- */
	function ends(r) { return [r.Q[0], r.Q[r.Q.length - 1]].map(function (p) { return Math.round(p[0]) + ":" + Math.round(p[2]); }); }
	R.roadNet = function (roads) { var net = {}; roads.forEach(function (r) { ends(r).forEach(function (k, i) { (net[k] || (net[k] = [])).push({ r: r, d: i ? -1 : 1 }); }); }); return net; };
	R.onRoad = function (q) { var Q = q.r.Q, k = 1; while (k < Q.length - 1 && Q[k][3] < q.s) k++; var a = Q[k - 1], b = Q[k], f = clamp((q.s - a[3]) / ((b[3] - a[3]) || 1), 0, 1); q.x = a[0] + (b[0] - a[0]) * f; q.y = a[1] + (b[1] - a[1]) * f; q.z = a[2] + (b[2] - a[2]) * f; q.psi = Math.atan2((b[0] - a[0]) * q.d, (b[2] - a[2]) * q.d); return q; };
	/* go m metres on; at the end take one of the next roads (straight on is likelier, never back). false = the road ends here */
	R.travel = function (q, m, net, rnd) {
		q.s += m * q.d; var over = q.d > 0 ? q.s - q.r.L : -q.s; if (over < 0) { R.onRoad(q); return true; }
		var k = ends(q.r)[q.d > 0 ? 1 : 0], l = (net[k] || []).filter(function (e) { return e.r !== q.r; }), psi = q.psi, best = null, top = -1; if (psi === undefined) { q.s = clamp(q.s, 0, q.r.L); psi = R.onRoad(q).psi; }
		l.forEach(function (e) { var t = R.onRoad({ r: e.r, d: e.d, s: e.d > 0 ? 0.5 : e.r.L - 0.5 }), c = Math.cos(t.psi - psi), w = (0.5 + 0.5 * Math.max(0, c)) * (0.3 + rnd()); if (w > top && c >= -0.5) { top = w; best = e; } });
		if (!best) return false; q.r = best.r; q.d = best.d; q.s = best.d > 0 ? Math.min(over, best.r.L) : Math.max(0, best.r.L - over); R.onRoad(q); return true;
	};
	/* a lane in the air beside the line: side -1 or 1, h = metres above the rail. It keeps clear of buildings (top(x, z) = height of a roof or nothing) by coming closer to the line */
	R.hoverLane = function (W, side, h, top) {
		var ST = 10, n = Math.floor(W.len / ST), D = new Float32Array(n), Y = new Float32Array(n), d2 = new Float32Array(n), y2 = new Float32Array(n), o = {}, i, j;
		for (i = 0; i < n; i++) { W.at(i * ST, o); var out = side > 0 ? 0 : o.opp, g = -99, d, far = 9, X, Z; for (d = 9; d <= 33; d += 3) { X = o.x - Math.cos(o.psi) * (out + side * d); Z = o.z + Math.sin(o.psi) * (out + side * d); g = Math.max(g, W.H(X, Z)); } Y[i] = Math.max(o.y + h, g + h + 5); if (i * ST > W.sky.a - 60 && i * ST < W.sky.b + 60) far = 19; else for (d = 9; d <= 33; d += 3) { X = o.x - Math.cos(o.psi) * (out + side * d); Z = o.z + Math.sin(o.psi) * (out + side * d); var t = top ? top(X, Z) : undefined; if (t !== undefined && t > Y[i] - 2.5) break; far = d; } D[i] = far; }
		function pass(A, B, w, f, q) { for (i = 0; i < n; i++) { var v = q; for (j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) v = f(v, A[j]); B[i] = v; } } function avg(A, B, w) { for (i = 0; i < n; i++) { var v = 0, c = 0; for (j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) { v += A[j]; c++; } B[i] = v / c; } }
		pass(D, d2, 5, Math.min, 99); avg(d2, D, 5); pass(Y, y2, 6, Math.max, -99); avg(y2, Y, 6);
		return function (s) { var u = clamp(s / ST, 0, n - 1.001), k = Math.floor(u), f = u - k; W.at(s, o); var d = (side > 0 ? 0 : o.opp) + side * mix(D[k], D[k + 1], f); return [o.x - Math.cos(o.psi) * d, mix(Y[k], Y[k + 1], f), o.z + Math.sin(o.psi) * d, d]; };
	};

	/* ---- the train ---- */
	R.HILL = 0.3;      // the motor control takes most of a slope away; this share is left to feel
	R.drag = function (v) { return v > 0.01 ? 0.015 + 0.0004 * v + 0.00006 * v * v : 0; };      // rolling and air, m/s2
	R.trip = function (W, i, mode) { var q = W.st[i || 0]; return { mode: mode || "auto", s: q.stop, v: 0, a: 0, jerk: 0, at: i || 0, next: Math.min((i || 0) + 1, W.st.length - 1), state: "doors", door: 1, side: q.side, wait: 14, clock: q.t || 0, run: 0, log: [], ev: [], over: 0, lever: 0, end: false }; };
	/* lever: 1 = full power, -1 = full brake; em = emergency brake */
	R.step = function (T, W, lever, dt, em) {
		var K = R.TRAIN, want = em ? -K.emergency : lever > 0 ? lever * K.acc * Math.min(1, K.power / Math.max(T.v, 1)) : lever * K.brake, j = (em ? 3 : K.jerk) * dt, a0 = T.a; T.a += clamp(want - T.a, -j, j); T.jerk = (T.a - a0) / dt; T.lever = lever;
		var o = W.at(T.s - K.len / 2, T.o || (T.o = {})), pull = T.a - R.drag(T.v) - G * o.grade * R.HILL;
		if (T.v < 0.02 && (lever <= 0 || pull <= 0)) { T.v = 0; if (lever <= 0) T.a = Math.min(0, T.a) * (1 - Math.min(1, dt * 6)); return; }      // the parking brake holds it
		T.v = Math.max(0, T.v + pull * dt); T.s = Math.min(W.len - 2, T.s + T.v * dt); T.run += dt;
	};
	/* the lever a careful computer would choose: keep the limit, stop at the mark */
	R.autopilot = function (T, W, stop) {
		var K = R.TRAIN, d = stop - T.s, B = 0.72, lead = T.v * 0.55, vt = W.target(T.s + lead) - 0.4, ff = 0, vs = Math.sqrt(2 * B * Math.max(0, d - lead * 0.25)); if (d <= 0.02) return -1; if (vs < vt) { vt = vs; ff = -B; } if (d < 1.2) vt = Math.min(vt, 0.12 + d * 0.9);
		var a = clamp((vt - T.v) * 0.85 + ff, -1.05, K.acc) + R.drag(T.v) + G * R.HILL * W.at(T.s - K.len / 2, T.o || (T.o = {})).grade; return a > 0 ? clamp(a / (K.acc * Math.min(1, K.power / Math.max(T.v, 1))), 0, 1) : clamp(a / K.brake, -1, 0);
	};
	R.DOOR = 2.2; R.OK = 1.5;      // seconds the doors move, metres the stop may be off
	/* one moment of the ride. ctl (only when you drive) = {lever, em, go: close the doors and leave}. T.ev collects what happened. */
	R.tick = function (T, W, dt, ctl) {
		var q = W.st[T.next], me = T.mode === "drive"; T.clock += dt; ctl = ctl || {};
		if (T.state === "doors") {
			T.v = 0; T.a = 0; T.door = Math.min(1, T.door + dt / R.DOOR); T.wait -= dt; if (T.end) return;
			if (me ? ctl.go : T.wait <= 0) { T.state = "closing"; T.ev.push({ k: "closing", st: W.st[T.at] }); } return;
		}
		if (T.state === "closing") { T.door = Math.max(0, T.door - dt / R.DOOR); if (T.door === 0) { T.state = "run"; T.said = false; T.t0 = T.clock; T.ev.push({ k: "depart", st: W.st[T.at], next: q }); } return; }
		var d = q.stop - T.s, lever, em = false;
		if (me) { lever = clamp(ctl.lever || 0, -1, 1); em = !!ctl.em; var lim = W.limit(T.s); T.over = T.v > lim + 0.6 ? T.over + dt : 0; if (T.v > lim + 2.2) T.guard = true; if (T.guard) { lever = Math.min(lever, -0.8); if (T.v < lim) T.guard = false; else if (!T.told) { T.told = true; T.ev.push({ k: "guard" }); } } else T.told = false; }
		else lever = R.autopilot(T, W, q.stop);
		R.step(T, W, lever, dt, em);
		if (!T.said && d < Math.max(420, 0.42 * (q.stop - W.st[Math.max(0, T.next - 1)].stop)) && d < 700) { T.said = true; T.ev.push({ k: "near", st: q }); }
		d = q.stop - T.s;
		if (T.v === 0 && Math.abs(d) < (me ? R.OK : 0.8)) { T.state = "doors"; T.at = T.next; T.side = q.side; T.door = 0; T.wait = 24; T.end = T.next === W.st.length - 1; T.log.push({ i: T.at, err: -d, t: T.clock, me: me }); T.err = -d; T.ev.push({ k: "arrive", st: q, err: -d, end: T.end }); if (!T.end) T.next++; T.short = false; }
		else if (me && T.v === 0 && d < 60 && d > 0) { if (!T.short) { T.short = true; T.ev.push({ k: "short", st: q, d: d }); } }
		else if (d < -R.OK && (T.v === 0 || d < -90)) { T.log.push({ i: T.next, err: -d, t: T.clock, me: me, miss: true }); T.ev.push({ k: "missed", st: q, d: -d, end: T.next === W.st.length - 1 }); if (T.next === W.st.length - 1) { T.end = true; T.state = "doors"; T.at = T.next; T.door = 0; T.wait = 1e9; T.v = 0; } else { T.at = T.next; T.next++; T.said = false; T.short = false; } }
		else if (T.v > 0.5) T.short = false;
	};
	/* how good a stop is: metres off -> words */
	R.grade = function (e) { e = Math.abs(e); return e < 0.1 ? "Perfect" : e < 0.3 ? "Excellent" : e < 0.7 ? "Good" : e < 1.5 ? "Fair" : "Doors stay shut"; };
	/* seconds to the next stop at this pace: a quick look ahead along the allowed speeds */
	R.eta = function (T, W) { var s = T.s, q = W.st[T.next].stop, v = Math.max(T.v, 0.5), t = 0; if (T.state !== "run") return null; while (s < q && t < 900) { var d = q - s, vt = Math.min(W.target(s), Math.sqrt(1.5 * d) + 0.3); v = Math.min(vt, v + 0.8 * Math.min(1, 11.5 / v) * 2); var st = Math.max(0.4, v) * 2; s += st; t += 2; } return Math.round(t); };
	R.fmt = function (t) { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ":" + ("0" + t % 60).slice(-2); };
	/* picture quality from the time each picture takes (the same as in bike-ride) */
	R.governor = function (level, max) {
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
	};
	root.MESTrain = R; if (typeof module !== "undefined" && module.exports) module.exports = R;
})(typeof window !== "undefined" ? window : globalThis);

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

/* TrainLife: what moves around the line in MES Vancouver Train Ride: cars and trucks on the mapped roads, people on the pavements, and (when switched on) hover cars.
   Everything is instanced and only lives near the eye. Paths and lanes: lib.js (R.roadNet, R.travel, R.hoverLane).
   var L = TrainLife(T, K, R, W, {world, clip, top}); L.road(Q, L, w, bridge) for every road; L.ready(); L.update(dt, eye, s, {cars, folk, hover, show}) */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	window.TrainLife = function (T, K, R, W, o) {
		var M = K.M, roads = [], net = null, up = new T.Vector3(0, 1, 0), m4 = new T.Matrix4(), q4 = new T.Quaternion(), e3 = new T.Euler(0, 0, 0, "YXZ"), p3 = new T.Vector3(), s3 = new T.Vector3(), rnd = Math.random, lanes = null, A = {};
		/* the colour of the paint is picked in the shader from the number of the car */
		var PAINT = "float h=fract(sin(float(gl_InstanceID)*12.9+1.7)*4375.5);vec3 k=h<.26?vec3(.8):h<.42?vec3(.08,.09,.1):h<.56?vec3(.35,.37,.4):h<.72?vec3(.50,.05,.04):h<.87?vec3(.06,.16,.42):h<.94?vec3(.62,.36,.05):vec3(.16,.34,.22);";
		function inst(geo, mat, n) { var m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(T.DynamicDrawUsage); o.world.add(m); return m; }
		function paintMat(hover) {
			return K.mat({ side: T.DoubleSide,
				vs: "attribute vec4 tint;varying vec3 vW,vN,vC,vG;varying vec2 vU;void main(){vec4 w=instanceMatrix*vec4(position,1.);" + PAINT + (hover ? "w.y+=sin(uTime*1.7+h*40.)*.16;float g=fract(h*17.);vG=g<.4?vec3(.15,.95,1.):g<.7?vec3(.95,.3,1.):vec3(.35,1.,.55);" : "vG=tint.rgb;") + "vC=tint.r>.95&&tint.b>.95?k:tint.rgb;vU=uv;vN=mat3(instanceMatrix)*normal;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}",
				fs: "varying vec3 vW,vN,vC,vG;varying vec2 vU;void main(){vec3 n=normalize(vN);vec3 v=normalize(vW-uEye);if(dot(n,v)>0.)n=-n;vec3 c=lit(vC,n,cloudShade(vW.xz))+skyBase(reflect(v,n))*" + (hover ? ".16" : ".08") + ";" + (hover ? "if(vU.y>3.)c=vG*(.85+.9*uNight);else c+=vC*vU.y*(.5+uNight);" : "c+=vC*vU.y*uNight*1.6;") + "gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}" });
		}
		function box(b, w, h, d, x, y, z, c, glow, sway) { b.add(new T.BoxGeometry(w, h, d), { m: M(x, y, z, 1), color: c, glow: glow || 0, sway: sway || 0 }); }
		function lamps(b, z0, z1, y) { [-0.6, 0.6].forEach(function (x) { box(b, 0.35, 0.18, 0.06, x, y, z1, "#fff6df", 1.6); box(b, 0.35, 0.14, 0.06, x, y + 0.05, z0, "#a81414", 0.25); }); }
		function wheels(b, w, zs, r) { zs.forEach(function (z) { b.add(new T.CylinderGeometry(r, r, w, 8), { m: M(0, r, z, 1, 1, 1, 0, 0, Math.PI / 2), color: "#15171a" }); }); }
		function carGeo() { var b = new K.Bag(); box(b, 1.8, 0.62, 4.4, 0, 0.68, 0, "#ffffff"); b.add(new T.CylinderGeometry(0.86, 1.28, 0.6, 4, 1), { flat: true, m: M(0, 1.27, -0.2, 1, 1, 1.5).multiply(M(0, 0, 0, 1, 1, 1, 0, Math.PI / 4)), color: "#1f272e" }); box(b, 1.15, 0.05, 1.7, 0, 1.58, -0.2, "#ffffff"); wheels(b, 1.84, [-1.35, 1.35], 0.33); lamps(b, -2.21, 2.21, 0.7); return b.done(); }
		function truckGeo() { var b = new K.Bag(); box(b, 2.3, 2.5, 5.4, 0, 2.05, -1.1, "#e6e4dc"); box(b, 2.32, 0.35, 5.42, 0, 1.0, -1.1, "#ffffff"); box(b, 2.1, 1.5, 1.7, 0, 1.45, 2.55, "#ffffff"); box(b, 1.95, 0.7, 0.05, 0, 1.75, 3.41, "#1f272e"); box(b, 2.14, 0.55, 0.9, 0, 1.8, 2.75, "#1f272e"); wheels(b, 2.2, [-2.6, 2.4], 0.46); lamps(b, -3.82, 3.43, 0.95); return b.done(); }
		function folkGeo() {      // sway: the legs and arms that swing, one to each side
			var b = new K.Bag(), g = new T.CylinderGeometry(0.075, 0.065, 0.84, 5, 1); [-1, 1].forEach(function (x) { b.add(g, { m: M(x * 0.09, 0.42, 0, 1), color: "#2a3340", sway: x }); b.add(new T.CylinderGeometry(0.05, 0.045, 0.6, 4, 1), { m: M(x * 0.25, 1.14, 0, 1), color: "#ffffff", sway: -x * 0.9 }); });
			b.add(new T.CylinderGeometry(0.2, 0.17, 0.62, 7), { m: M(0, 1.14, 0, 1, 1, 0.7), color: "#ffffff" }); b.add(new T.SphereGeometry(0.125, 7, 6), { m: M(0, 1.6, 0, 1, 1.12, 1), color: "#b98a68" }); b.add(new T.SphereGeometry(0.135, 7, 5), { m: M(0, 1.65, -0.025, 1), color: "#35271e" }); return b.done();
		}
		function folkMat() {
			return K.mat({ side: T.DoubleSide, vs: "attribute vec4 tint;varying vec3 vW,vN,vC;void main(){float id=float(gl_InstanceID);float h=fract(sin(id*7.13+.6)*915.3),g=fract(h*31.7);vec3 k=h<.15?vec3(.42,.05,.05):h<.3?vec3(.05,.13,.33):h<.42?vec3(.62,.58,.5):h<.55?vec3(.04,.045,.055):h<.68?vec3(.6,.33,.05):h<.8?vec3(.15,.07,.24):h<.9?vec3(.06,.25,.23):vec3(.12,.19,.09);vec3 q=position;float ph=sin(uTime*(6.2+g)+id*1.7);float y=q.y<.85?.85-q.y:max(0.,1.44-q.y);q.z+=ph*tint.a*y*.62;q.y+=abs(ph)*.03;vC=tint.r>.98?k:q.y<.9?tint.rgb*(.6+1.6*g):tint.rgb*(.55+.75*g);vec4 w=instanceMatrix*vec4(q,1.);vN=mat3(instanceMatrix)*normal;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}", fs: "varying vec3 vW,vN,vC;void main(){vec3 n=normalize(vN);vec3 c=lit(vC,n,cloudShade(vW.xz))+vC*uNight*.3;gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}" });
		}
		/* our own hover car: a smooth hull, a glass roof, four glowing pods and a light strip at the back */
		function hoverGeo() {
			var b = new K.Bag(), G = 4; b.add(new T.SphereGeometry(1, 14, 8), { m: M(0, 0.95, 0, 1.05, 0.48, 2.6), color: "#ffffff" }); b.add(new T.SphereGeometry(1, 10, 6), { m: M(0, 1.3, -0.1, 0.72, 0.42, 1.25), color: "#16212b" });
			[[-1, -1.45], [1, -1.45], [-1, 1.35], [1, 1.35]].forEach(function (p) { b.add(new T.CylinderGeometry(0.5, 0.42, 0.24, 12), { m: M(p[0] * 1.08, 0.72, p[1], 1), color: "#39424b" }); b.add(new T.CylinderGeometry(0.36, 0.44, 0.08, 12), { m: M(p[0] * 1.08, 0.57, p[1], 1), color: "#9ff3ff", glow: G }); }); b.add(new T.SphereGeometry(1, 10, 5), { m: M(0, 0.58, 0, 0.5, 0.06, 1.8), color: "#9ff3ff", glow: G });
			box(b, 1.1, 0.09, 0.08, 0, 1.0, -2.42, "#ff4030", 2); [-0.45, 0.45].forEach(function (x) { box(b, 0.34, 0.1, 0.1, x, 0.95, 2.36, "#fff6df", 2); }); [-0.72, 0.72].forEach(function (x) { box(b, 0.06, 0.55, 0.7, x, 1.5, -1.95, "#ffffff"); }); box(b, 1.5, 0.06, 0.6, 0, 1.78, -2.0, "#ffffff"); return b.done();
		}
		A.road = function (Q, L, w, br) { roads.push({ Q: Q, L: L, w: w, br: br, lane: { "1": [], "-1": [] } }); };
		A.ready = function () {
			net = R.roadNet(roads); var mt = paintMat(false); A.car = inst(carGeo(), mt, 360); A.truck = inst(truckGeo(), mt, 48); A.folk = inst(folkGeo(), folkMat(), 360); A.hov = inst(hoverGeo(), paintMat(true), 200); A.car.userData.l = []; A.folk.userData.l = []; A.hov.userData.l = [];
			[A.car, A.truck, A.folk, A.hov].forEach(function (m) { if (o.clip) o.clip(m.material); });
		};
		A.far = 430; A.walk = 170;      // metres round the middle of things: how far cars and people are alive
		var near = [], nearF = [], nearT = 0;
		function list(x, z) { near = []; nearF = []; roads.forEach(function (r) { var d = 1e9; for (var i = 0; i < r.Q.length; i += 3) d = Math.min(d, Math.hypot(r.Q[i][0] - x, r.Q[i][2] - z)); if (d > A.far + 60) return; if (r.w >= 8 && r.L > 40) near.push(r); if (d < A.walk && !r.br && r.w >= 7 && r.L > 25) nearF.push(r); }); }
		function pick(l, q, x, z, far) {      // a new place: not right in front of the eye, unless everything is new
			var best = null, want = 2 + Math.floor(rnd() * 3); if (!l.length) return false;
			for (var i = 0; i < 10 && want > 0; i++) {      // of a few places the one closest to the line: that is where you look
				q.r = l[Math.floor(rnd() * l.length)]; q.d = rnd() < 0.5 ? 1 : -1; q.s = 1 + rnd() * (q.r.L - 2); R.onRoad(q); var d = Math.hypot(q.x - x, q.z - z); if (d > far || q.born && d < 110 && i < 8) continue; want--; var c = W.dist(q.x, q.z) * (0.6 + 0.8 * rnd()); if (!best || c < best.c) best = { c: c, r: q.r, d: q.d, s: q.s };
			} if (!best) { q.r = null; return false; } q.r = best.r; q.d = best.d; q.s = best.s; R.onRoad(q); q.born = true; q.k = 0; q.h = undefined; return true;
		}
		function turn(a, b, f) { var d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * f; }
		function traffic(n, dt, E) {
			var l = A.car.userData.l, c = 0, t = 0, i, q; if (n > l.length) while (l.length < n) l.push({ r: null, big: l.length % 9 === 4, want: 8 + rnd() * 6, v: 8 }); else if (n < l.length) l.length = n;
			near.forEach(function (r) { r.lane[1].length = r.lane[-1].length = 0; }); for (i = 0; i < n; i++) { q = l[i]; if (q.r) q.r.lane[q.d].push(q); }
			for (i = 0; i < n; i++) {
				q = l[i]; if (q.r) { var gap = 99, L = q.r.lane[q.d]; for (var j = 0; j < L.length; j++) { var g = (L[j].s - q.s) * q.d; if (L[j] !== q && g > 0 && g < gap) gap = g; } var want = gap < 9 ? 0 : gap < 30 ? Math.min(q.want, (gap - 9) * 0.6) : q.want; q.v += R.clamp(want - q.v, -5 * dt, 2.5 * dt); if (!R.travel(q, q.v * dt, net, rnd) || Math.hypot(q.x - E.x, q.z - E.z) > A.far + 120) q.r = null; }
				if (!q.r && !pick(near, q, E.x, E.z, A.far + 60)) continue; if (q.k < 1) q.k = Math.min(1, q.k + dt * 1.5);
				q.h = q.h === undefined ? q.psi : turn(q.h, q.psi, 1 - Math.exp(-dt * 5)); var off = q.r.w * 0.22; q4.setFromAxisAngle(up, q.h); m4.compose(p3.set(q.x - Math.cos(q.psi) * off, q.y + 0.1, q.z + Math.sin(q.psi) * off), q4, s3.setScalar(Math.max(0.01, q.k))); if (q.big && t < 48) A.truck.setMatrixAt(t++, m4); else if (c < 360) A.car.setMatrixAt(c++, m4);
			}
			A.car.count = c; A.truck.count = t; A.car.instanceMatrix.needsUpdate = A.truck.instanceMatrix.needsUpdate = true;
		}
		function walk(n, dt, E) {
			var l = A.folk.userData.l, c = 0, i, q; n = Math.min(n, 360); if (n < l.length) l.length = n; while (l.length < n) l.push({ r: null, v: 0.95 + rnd() * 0.6, side: rnd() < 0.5 ? -1 : 1 });
			for (i = 0; i < n; i++) { q = l[i]; if (q.r && (!R.travel(q, q.v * dt, net, rnd) || Math.hypot(q.x - E.x, q.z - E.z) > A.walk + 50)) q.r = null; if (!q.r && !pick(nearF, q, E.x, E.z, A.walk + 20)) continue; if (q.k < 1) q.k = Math.min(1, q.k + dt * 2); q.h = q.h === undefined ? q.psi : turn(q.h, q.psi, 1 - Math.exp(-dt * 5)); var off = (q.r.w / 2 - 0.5) * q.side; q4.setFromAxisAngle(up, q.h); m4.compose(p3.set(q.x - Math.cos(q.psi) * off, q.y, q.z + Math.sin(q.psi) * off), q4, s3.setScalar(Math.max(0.01, q.k * (0.92 + (i % 7) * 0.025)))); A.folk.setMatrixAt(c++, m4); }
			A.folk.count = c; A.folk.instanceMatrix.needsUpdate = true;
		}
		/* hover cars: two lanes on each side of the line, and some high over the streets */
		function fly(n, dt, E, s) {
			var l = A.hov.userData.l, c = 0, i, q; if (n && !lanes) lanes = [[-1, 5], [-1, 13], [1, 5], [1, 13]].map(function (a) { return R.hoverLane(W, a[0], a[1], o.top); }); if (n < l.length) l.length = n; while (l.length < n) { i = l.length; l.push(i % 5 < 3 ? { lane: i % 4, d: (i % 4) % 2 === (i % 4 < 2 ? 0 : 1) ? 1 : -1, v: 15 + rnd() * 13, s: null, dh: rnd() * 2.5 } : { r: null, v: 13 + rnd() * 9, dh: 15 + rnd() * 16 }); }
			for (i = 0; i < n; i++) {
				q = l[i]; var x, y, z, h; if (q.lane !== undefined) { if (q.s === null || Math.abs(q.s - s) > 820) { q.s = q.s === null ? s + (rnd() - 0.4) * 1500 : s + (q.s < s ? 1 : -1) * (700 + rnd() * 100); q.h = undefined; } q.s += q.v * q.d * dt; if (q.s < 20 || q.s > W.len - 40) { q.s = R.clamp(s + (rnd() - 0.5) * 1200, 30, W.len - 50); q.h = undefined; } var p = lanes[q.lane](q.s), f = lanes[q.lane](q.s + q.d * 9); x = p[0]; y = p[1] + q.dh; z = p[2]; h = Math.atan2(f[0] - x, f[2] - z); }
				else { if (q.r && (!R.travel(q, q.v * dt, net, rnd) || Math.hypot(q.x - E.x, q.z - E.z) > A.far + 150)) q.r = null; if (!q.r && !pick(near, q, E.x, E.z, A.far + 100)) continue; x = q.x; z = q.z; q.yy = q.h === undefined || q.yy === undefined ? q.y : q.yy + (q.y - q.yy) * (1 - Math.exp(-dt * 2)); y = q.yy + q.dh; h = q.psi; }
				var was = q.h; q.h = was === undefined ? h : turn(was, h, 1 - Math.exp(-dt * 3)); var lean = was === undefined || !dt ? 0 : R.clamp(-(q.h - was) / dt * 0.5, -0.5, 0.5); q.b = (q.b || 0) + (lean - (q.b || 0)) * (1 - Math.exp(-dt * 4)); e3.set(0, q.h, q.b); q4.setFromEuler(e3); A.hov.setMatrixAt(c++, m4.compose(p3.set(x, y, z), q4, s3.setScalar(1.15)));
			}
			A.hov.count = c; A.hov.instanceMatrix.needsUpdate = true;
		}
		A.update = function (dt, E, s, n) {
			var on = n.show; [A.car, A.truck, A.folk, A.hov].forEach(function (m) { m.visible = on && m.count > 0; }); if (!on) return; nearT -= dt; var c = n.mid || E; if (nearT <= 0) { nearT = 1; list(c.x, c.z); } dt = Math.min(dt, 0.25);
			traffic(Math.min(n.cars, 400), dt, c); walk(n.folk, dt, c); fly(Math.min(n.hover, 200), dt, c, s); [A.car, A.truck, A.folk, A.hov].forEach(function (m) { m.visible = m.count > 0; });
		};
		return A;
	};
})();

/* TrainView: the 3D picture of MES Vancouver Train Ride (three.js). Scenery parts: ../ride-kit/scene.js (K). Route, ground, train: lib.js (MESTrain).
   var v = TrainView(element, THREE); v.load(route); v.setSky(o); v.setLevel(0..4); v.frame(dt, trip, {cam, yaw, pitch, ...}); v.photo(...) */
(function () {
	"use strict";
	if (typeof window === "undefined") return;
	var R = window.MESTrain, K = window.MESRideKit;
	/* px: pixels per point, cells/split: ground, tn/tf: trees near/far, bf: buildings, gw: track with rails, cars, folk, hov: how many of each move near you (life.js), cq: cloud quality */
	var LEVELS = [
		{ px: 1, cells: 16, split: 0.8, tn: 0, tf: 420, bf: 1500, gw: 500, cars: 30, folk: 24, hov: 24, cq: 0 }, { px: 1.25, cells: 16, split: 0.95, tn: 60, tf: 620, bf: 2200, gw: 700, cars: 64, folk: 60, hov: 36, cq: 0 },
		{ px: 1.5, cells: 24, split: 1, tn: 90, tf: 850, bf: 3200, gw: 900, cars: 105, folk: 100, hov: 50, cq: 1 }, { px: 1.75, cells: 32, split: 1.05, tn: 130, tf: 1100, bf: 4500, gw: 1200, cars: 160, folk: 150, hov: 70, cq: 1 }, { px: 2, cells: 32, split: 1.3, tn: 190, tf: 1600, bf: 7000, gw: 1600, cars: 200, folk: 190, hov: 90, cq: 1 }];

	window.TrainView = function (el, T) {
		K.init(T);
		var V = { level: 2, LEVELS: LEVELS }, ren = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }), U = K.U, M = K.M;
		ren.outputColorSpace = T.SRGBColorSpace; ren.toneMapping = T.NeutralToneMapping; ren.toneMappingExposure = 0.8; ren.autoClear = false; ren.info.autoReset = false;
		ren.domElement.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;display:block;touch-action:none"; el.appendChild(ren.domElement); V.canvas = ren.domElement; V.renderer = ren;
		var scene = new T.Scene(), cam = new T.PerspectiveCamera(60, 1.6, 0.5, 90000), W = null, ground = null, plants = null, sky = K.skyDome(), sea = K.water({ deep: "#1d4a55", shallow: "#4b7a76", rough: 0.42 }), rain = K.rain(2.4), world = new T.Group(), chunks = [], live = [];
		scene.add(sky); scene.add(sea); scene.add(rain); scene.add(world); V.scene = scene; V.cam = cam;
		var close = new T.Scene(), cam2 = new T.PerspectiveCamera(60, 1.6, 0.03, 12), cabin = makeCabin(T); close.add(cabin.root);
		var uDark = { value: 0 }, uRainy = { value: 0 };
		/* nothing of the surface is drawn inside a tunnel: see R.tunnels. uTn: number of boxes, with the open cuts before the mouths / without them */
		var TN = 32, uT = { uTa: { value: [] }, uTb: { value: [] }, uTh: { value: new Float32Array(TN) }, uTn: { value: new T.Vector2() }, uTx: { value: new T.Vector4() }, uTy: { value: new T.Vector2() } }, tunnels = [], tunNow = null; for (var ti = 0; ti < TN; ti++) { uT.uTa.value.push(new T.Vector4()); uT.uTb.value.push(new T.Vector4()); }
		var BORE = "uniform vec4 uTa[32],uTb[32],uTx;uniform float uTh[32];uniform vec2 uTn,uTy;bool bored(vec3 p,float n){if(n<.5||p.x<uTx.x||p.z<uTx.y||p.x>uTx.z||p.z>uTx.w||p.y<uTy.x||p.y>uTy.y)return false;for(int i=0;i<32;i++){if(float(i)>=n)break;vec2 q=p.xz-uTa[i].xy;vec4 b=uTb[i];float w=q.y*uTa[i].z-q.x*uTa[i].w;if(abs(dot(q,uTa[i].zw))<uTh[i]&&w>b.x&&w<b.y&&p.y>b.z&&p.y<b.w)return true;}return false;}\n";
		function boreMat(m) { for (var k in uT) m.uniforms[k] = uT[k]; m.needsUpdate = true; return m; }
		function setTunnel(s) {
			var t = null, d = 2200; tunnels.forEach(function (q) { var e = Math.max(0, q.a - s, s - q.b); if (e < d) { d = e; t = q; } }); if (t === tunNow) return; tunNow = t; uT.uTn.value.set(0, 0); if (!t) return; var x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
			t.seg.slice(0, TN).forEach(function (g, i) { uT.uTa.value[i].set(g.x, g.z, g.sn, g.cs); uT.uTb.value[i].set(g.l, g.r, g.y0, g.y1); uT.uTh.value[i] = g.h; x0 = Math.min(x0, g.x - 30); x1 = Math.max(x1, g.x + 30); z0 = Math.min(z0, g.z - 30); z1 = Math.max(z1, g.z + 30); y0 = Math.min(y0, g.y0); y1 = Math.max(y1, g.y1); }); uT.uTx.value.set(x0, z0, x1, z1); uT.uTy.value.set(y0, y1); uT.uTn.value.set(Math.min(TN, t.seg.length), t.n);
		}
		function lin(c) { var k = new T.Color(c); return [k.r, k.g, k.b]; }

		/* ---- one material for everything built of flat faces. tint.a: 0 outdoors, 1 in a tunnel or hall. uv.x: 0 plain, 1 sleepers, 2 a lamp, 3 tiles, 4 painted steel ---- */
		var LAMP = "vec3 indoor(vec3 a,vec3 w){float d=distance(w,uEye);return a*(vec3(1.,.93,.80)*.52+vec3(.9,.95,1.)*.5*exp(-d*.035));}";
		var block = K.mat({ side: T.DoubleSide, uniforms: { uRainy: uRainy },
			vs: ["attribute vec4 tint;varying vec3 vW,vN;varying vec4 vC;varying vec2 vU;void main(){vC=tint;vU=uv;", "#ifdef USE_INSTANCING\nmat4 I=modelMatrix*instanceMatrix;\n#else\nmat4 I=modelMatrix;\n#endif", "vec4 w=I*vec4(position,1.);vN=mat3(I)*normal;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}"].join("\n"),
			fs: ["varying vec3 vW,vN;varying vec4 vC;varying vec2 vU;uniform float uRainy;" + LAMP + "void main(){vec3 v=vW-uEye;float d=length(v);v/=d;vec3 n=normalize(vN);if(dot(n,v)>0.)n=-n;vec3 a=vC.rgb;float g=texture2D(uNz,vW.xz/5.+vW.y*.13).g;float g2=texture2D(uNz,(vW.xz+vW.y)/31.).r;",
				"if(vU.x<.5)a*=.80+.22*g+.22*g2;else if(vU.x<1.5){float f=fract(vU.y/.72);float e=fwidth(vU.y)/.72;float k=smoothstep(.0,.08+e,f)*smoothstep(.42+e,.36,f);a=mix(a*(.75+.4*g),vec3(.33,.32,.30)*(.8+.3*g),k*clamp(1.2-e*1.6,0.,1.));}else if(vU.x>2.5&&vU.x<3.5){vec2 q=abs(fract(vW.xz/.6)-.5);a*=1.-.16*step(.47,max(q.x,q.y))*exp(-d*.06);}",
				"float sh=cloudShade(vW.xz);vec3 c=lit(a,n,sh);float il=vC.a>.8?vC.a:vC.a*uNight*2.4;if(il>.01)c=mix(c,indoor(a,vW)*(vC.a>.8?1.:1.25),il);if(uRainy>.1&&n.y>.8&&vC.a<.3)c+=skyBase(reflect(v,n))*.22*uRainy*pow(1.-max(dot(-v,n),0.),3.);",
				"if(vU.x>1.5&&vU.x<2.5)c=mix(c,vec3(2.1,1.95,1.6),max(step(.6,vC.a),uNight));if(vU.x>3.5)c+=skyBase(reflect(v,n))*.12;gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}"].join("\n") });
		function Bag() { this.p = []; this.n = []; this.c = []; this.u = []; }
		/* a face with four corners; c = [r, g, b], dark, kind, v0/v1 along */
		Bag.prototype.quad = function (a, b, c, d, col, dark, kind, v0, v1) {
			var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), q = [a, b, c, a, c, d], vv = [v0, v1, v1, v0, v1, v0];
			for (var i = 0; i < 6; i++) { this.p.push(q[i][0], q[i][1], q[i][2]); this.n.push(nx * l, ny * l, nz * l); this.c.push(col[0], col[1], col[2], dark || 0); this.u.push(kind || 0, vv[i] || 0); }
		};
		Bag.prototype.box = function (x0, y0, z0, x1, y1, z1, col, dark, kind, m) { var P = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]].map(function (p) { if (!m) return p; var v = new T.Vector3(p[0], p[1], p[2]).applyMatrix4(m); return [v.x, v.y, v.z]; }), s = this; [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [3, 2, 1, 0]].forEach(function (f) { s.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], col, dark, kind); }); return this; };
		Bag.prototype.geo = function (geo, m, col, dark, kind) { var g = geo.index ? geo.toNonIndexed() : geo.clone(); if (m) g.applyMatrix4(m); var P = g.attributes.position, N = g.attributes.normal; for (var i = 0; i < P.count; i++) { this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(col[0], col[1], col[2], dark || 0); this.u.push(kind || 0, 0); } return this; };
		Bag.prototype.done = function () { var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(this.n, 3)); g.setAttribute("tint", new T.Float32BufferAttribute(this.c, 4)); g.setAttribute("uv", new T.Float32BufferAttribute(this.u, 2)); return g; };
		function mesh(bag, mat) { var m = new T.Mesh(bag.done ? bag.done() : bag, mat || block); m.matrixAutoUpdate = false; m.geometry.computeBoundingSphere(); return m; }
		function frameAt(s) { var o = W.at(s, {}); o.rx = -Math.cos(o.psi); o.rz = Math.sin(o.psi); return o; }
		function pt(o, d, y) { return [o.x + o.rx * d, o.y + y, o.z + o.rz * d]; }
		/* pull a cross-section along the track. prof(o, s) = list of [right, up]; cols[i] = [colour, kind] of the face between point i and i + 1 (null = open) */
		function sweep(b, s0, s1, step, prof, cols, dark) {
			var n = Math.max(1, Math.ceil((s1 - s0) / step - 0.01)), A = null, sa = s0; for (var i = 0; i <= n; i++) { var s = Math.min(s1, s0 + i * step), o = frameAt(s), P = prof(o, s).map(function (p) { return pt(o, p[0], p[1]); }); if (A) for (var k = 0; k < cols.length; k++) if (cols[k]) b.quad(A[k], P[k], P[(k + 1) % P.length], A[(k + 1) % P.length], cols[k][0], dark, cols[k][1], sa, s); A = P; sa = s; }
		}
		var CON = lin("#a7a69f"), CON2 = lin("#8b8a84"), CON3 = lin("#77766f"), BALL = lin("#7b766c"), RAIL = lin("#8f8a86"), ALU = lin("#83868a"), POW = lin("#c8b98a"), WHITE = lin("#e9ebec"), STEEL = lin("#5d676e"), TILE = lin("#a9a7a0"), YEL = lin("#e8c229"), TEAL = lin("#1b8a8f"), GLASS = lin("#4c6470"), DARK = lin("#24282c"), WOOD = lin("#a97845");

		/* ---- ground ---- */
		function classTex() {
			var w = W.CW, h = W.CH, C = W.C, a = new Float32Array(w * h * 3), b, d = new Uint8Array(w * h * 4), i, x, z, c; for (i = 0; i < w * h; i++) { c = C[i] & 15; a[i * 3] = c === 1 ? 1 : 0; a[i * 3 + 1] = c === 2 ? 1 : 0; a[i * 3 + 2] = c === 4 ? 1 : 0; }
			for (z = 0; z < h; z++) for (x = 0; x < w; x++) { var o = z * w + x, l = z * w + Math.max(0, x - 1), r = z * w + Math.min(w - 1, x + 1), u = Math.max(0, z - 1) * w + x, v = Math.min(h - 1, z + 1) * w + x; for (c = 0; c < 3; c++) d[o * 4 + c] = 255 * (a[o * 3 + c] * 0.6 + (a[l * 3 + c] + a[r * 3 + c] + a[u * 3 + c] + a[v * 3 + c]) * 0.1); d[o * 4 + 3] = 255; }
			var t = new T.DataTexture(d, w, h, T.RGBAFormat); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t;
		}
		function groundMat() {
			var g = W.d.g; return boreMat(K.mat({ uniforms: { uCls: { value: classTex() }, uBox: { value: new T.Vector4(g.x0, g.z0, 1 / (g.nx * g.d), 1 / (g.nz * g.d)) }, uRainy: uRainy },
				vs: "attribute vec2 ab;varying vec3 vW,vN;varying vec2 vA;void main(){vW=position;vN=normal;vA=ab;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}",
				fs: ["varying vec3 vW,vN;varying vec2 vA;uniform sampler2D uCls;uniform vec4 uBox;uniform float uRainy;float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",
					BORE + "void main(){if(bored(vW,uTn.x))discard;vec2 p=vW.xz;float d=distance(vW,uEye);float nr=exp(-d*.012);vec4 n1=texture2D(uNz,p/7.),n2=texture2D(uNz,p/53.),n3=texture2D(uNz,p/410.);vec3 n=normalize(vN);vec2 q=(p-uBox.xy)*uBox.zw;vec4 k=texture2D(uCls,q);float ins=step(0.,q.x)*step(0.,q.y)*step(q.x,1.)*step(q.y,1.);k=mix(vec4(1.,0.,0.,1.),k,ins);",
					"vec3 lawn=mix(vec3(.105,.19,.045),vec3(.215,.27,.085),n2.r*.7+n1.g*.4)*(.72+.5*n1.b);vec3 wood=vec3(.05,.095,.035)*(.6+1.1*n2.b+.5*n1.r);vec3 grey=mix(vec3(.30,.295,.285),vec3(.43,.42,.40),n2.g)*(.8+.3*n1.r);",
					"float open=smoothstep(170.,215.,vA.x);vec2 g=vec2(mod(p.x,180.),mod(p.y,100.));float st=max(smoothstep(6.,4.6,abs(g.x-90.)),smoothstep(5.6,4.2,abs(g.y-50.)));float lane=smoothstep(3.4,2.2,abs(mod(p.y,100.)));",
					"vec2 ce=floor(p/vec2(15.,25.));float h=h2(ce);vec2 cf=abs(fract(p/vec2(15.,25.))-.5);float rf=step(max(cf.x,cf.y),.34)*step(.14,h);vec3 rc=mix(vec3(.20,.19,.19),vec3(.37,.30,.25),h2(ce+7.));rc=mix(rc,vec3(.42,.42,.42),step(.82,h));",
					"vec3 home=mix(lawn,grey,.18+.25*n3.g);home=mix(home,mix(rc,wood*1.7,step(.72,h2(ce+3.))*.8),rf*open*smoothstep(500.,1300.,d)*.85);home=mix(home,vec3(.235,.235,.24)*(.85+.25*n1.g),max(st,lane*.6)*open*(1.-smoothstep(1500.,4000.,d)*.6));",
					"vec2 we=floor(p/62.);vec2 wf=abs(fract(p/62.)-.5);float wh=h2(we);vec3 work=mix(grey*.85,mix(vec3(.55,.55,.54),vec3(.36,.38,.42),h2(we+5.)),step(max(wf.x,wf.y),.36)*step(.3,wh)*open*smoothstep(500.,1300.,d));",
					"vec3 park=mix(lawn,wood,smoothstep(.42,.62,n3.r*.5+n2.a*.5)*smoothstep(60.,500.,d));vec3 c=mix(home,park,smoothstep(.35,.65,k.r+(n2.g-.5)*.4));c=mix(c,work,smoothstep(.35,.65,k.g+(n2.g-.5)*.3));c=mix(c,wood,1.-ins);",
					"c=mix(c,vec3(.24,.225,.185)*(.8+.4*n1.g),smoothstep(3.,.4,vW.y+(n2.g-.5)*2.));c=mix(c,vec3(.10,.14,.06)*(.6+.9*n1.g+.4*n2.b),smoothstep(.80,.55,n.y));float bed=smoothstep(1.2,-.6,vA.y+(n1.g-.5));c=mix(c,vec3(.33,.315,.29)*(.6+.8*n1.b),bed);",
					"float lake=smoothstep(.4,.6,k.b)*step(2.5,vW.y)*ins;vec3 v=normalize(vW-uEye);float sh=cloudShade(p);n=normalize(n+vec3(n1.r-n1.g,0.,n1.b-n1.a)*.3*nr);vec3 o=lit(c,n,sh);if(lake>.01){vec3 r=reflect(v,vec3((n1.r-.5)*.06,1.,(n1.g-.5)*.06));o=mix(o,mix(vec3(.05,.10,.10)*uAmbS,skyBase(normalize(vec3(r.x,abs(r.y)+.01,r.z))),.55),lake);}",
					"if(uRainy>.1)o=o*.8+skyBase(reflect(v,n))*uRainy*.14*pow(1.-max(dot(-v,n),0.),3.);",
					// lit streets and windows of the parts that are only painted
					"float nl=uNight*open*ins*(1.-smoothstep(.3,.6,k.r))*(1.-smoothstep(.3,.6,k.b));if(nl>.01){vec2 lc=floor(p/vec2(30.,50.)),lf=fract(p/vec2(30.,50.))-.5;float w=max(.02,min(.4,fwidth(p.x)/30.*1.2));o+=vec3(1.,.66,.30)*nl*smoothstep(w,0.,length(lf*vec2(1.,1.66)))*step(.25,h2(lc))*.9*min(1.,.05/w);o+=vec3(1.,.7,.35)*.035*nl*st;}",
					"gl_FragColor=vec4(haze(o,vW),1.);" + K.END + "}"].join("\n") }));
		}
		function makeGround() {
			if (ground) { scene.remove(ground.group); ground.dispose(); } var t = {}, q = LEVELS[V.level]; V.cells = q.cells;
			ground = new K.Ground({ mat: V.gmat || (V.gmat = groundMat()), n: q.cells, min: 64, root: 8192, split: q.split, at: function (x, z, o) { var h = W.H(x, z); if (W.near(x, z, t) && Math.abs(t.d) < 60) { var e = t.d > 0 ? t.d - 3.2 : W.opp[t.i] - 3.2 - t.d; o.a = Math.max(0, e); o.b = W.kind(t.s) === 0 ? e : 9; } else { o.a = W.dist(x, z); o.b = 9; } return h; } }); scene.add(ground.group);
		}
		/* the mountains: one mesh for the whole horizon, sunk where the near ground is drawn */
		function mountains() {
			var f = W.far, w = f.nx + 1, h = f.nz + 1, g = new T.PlaneGeometry(1, 1, f.nx, f.nz), P = g.attributes.position; for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) { var k = j * w + i, y = W.F[k]; P.setXYZ(k, f.x0 + i * f.d, y < 1 ? -30 : y, f.z0 + j * f.d); } g.computeVertexNormals();
			var m = mesh(g, K.mat({ vs: "varying vec3 vW,vN;void main(){vec3 q=position;float d=distance(q.xz,uEye.xz);q.y-=mix(160.,0.,smoothstep(8200.,12500.,d))+d*d/16900000.;vW=q;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}",
				fs: "varying vec3 vW,vN;void main(){vec4 n2=texture2D(uNz,vW.xz/900.),n3=texture2D(uNz,vW.xz/4100.);float d=distance(vW,uEye);vec3 n=normalize(normalize(vN)+vec3(n2.r-n2.g,0.,n2.b-n2.a)*.7);vec3 c=vec3(.055,.10,.05)*(.7+.9*n2.g);c=mix(c,vec3(.30,.29,.28)*(.7+.5*n2.b),smoothstep(1050.,1500.,vW.y+(n3.g-.5)*500.+(1.-vN.y)*500.));float s=smoothstep(780.,1180.,vW.y+(n3.r-.5)*420.+(n2.g-.5)*260.)*smoothstep(.42,.72,n.y);c=mix(c,vec3(.84,.88,.94),s);if(vW.y<140.)c=mix(c,vec3(.21,.22,.2),.5*(1.-smoothstep(60.,140.,vW.y)));vec3 o=lit(c,n,cloudShade(vW.xz));gl_FragColor=vec4(haze(o,vW),1.);" + K.END + "}" })); m.frustumCulled = false; world.add(m);
			// Mount Baker: 3,286 m, 100 km to the south-east; drawn at 40 km, as large as it looks
			var b = new T.ConeGeometry(1, 1, 40, 14, true), p = b.attributes.position; for (i = 0; i < p.count; i++) { var x = p.getX(i), Y = p.getY(i) + 0.5, z = p.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z), e = Math.pow(1 - Y, 1.45) * (1 + 0.22 * R.noise(a * 1.9 + 9, Y * 4) + 0.1 * R.noise(a * 5, Y * 9)) + (Y > 0.99 ? 0 : 0.03); if (r > 0) { x *= e / r; z *= e / r; } p.setXYZ(i, x, Y - 0.05 * (Y > 0.99 ? 1 : 0), z); } b.computeVertexNormals();
			var bk = mesh(b, K.mat({ side: T.DoubleSide, vs: "varying vec3 vP,vN,vW;void main(){vP=position;vN=normalize(normal*vec3(1.,.4,1.));vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}", fs: "varying vec3 vP,vN,vW;void main(){vec4 t=texture2D(uNz,vec2(atan(vP.x,vP.z)*.5,vP.y*.7));vec3 n=normalize(vN+vec3(t.r-t.g,0.,t.b-t.a)*.5);vec3 c=mix(vec3(.16,.2,.24),vec3(.86,.89,.95),smoothstep(.25,.42,vP.y+(t.g-.5)*.25));vec3 o=lit(c,n,1.);vec3 v=normalize(vW-uEye);float up=smoothstep(.0,.5,vP.y);gl_FragColor=vec4(mix(skyBase(normalize(vec3(v.x,max(v.y,.012),v.z))),o,(.16+.34*up)*(1.-uMist)*(1.-uCover*.7)),1.);" + K.END + "}" }));
			bk.frustumCulled = false; V.baker = bk; world.add(bk);
		}

		/* ---- buildings from the map: walls with windows drawn by the shader ---- */
		var bmat = null, PAL = { 0: ["#d9d4c7", "#c9c2b0", "#b9c2c4", "#a7b0a2", "#c7a98b", "#e6e2d8", "#8f9aa3", "#b58f78"], 1: ["#c9c5bb", "#b7a58f", "#a9b0b3", "#c8bba6", "#98786a", "#d5d3cd"], 2: ["#b9bcbd", "#9fa9ad", "#c6c1b4", "#8d979b"], 3: ["#8fa0a8", "#a5a9a8", "#74868f", "#b5afa3"] }, ROOF = ["#4f4d4c", "#5e5650", "#6b655f", "#45484c", "#6e5546"].map(lin), FLAT = ["#8b8a87", "#77787a", "#9a978f"].map(lin); for (var pk in PAL) PAL[pk] = PAL[pk].map(lin);
		function buildMat() {
			return K.mat({ side: T.DoubleSide, vs: "attribute vec3 tint;attribute vec4 inf;varying vec3 vW,vN,vC;varying vec2 vU;varying vec4 vI;void main(){vC=tint;vU=uv;vI=inf;vW=position;vN=normal;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}",
				fs: ["varying vec3 vW,vN,vC;varying vec2 vU;varying vec4 vI;float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}",
					BORE + "void main(){if(bored(vW,uTn.y))discard;vec3 v=vW-uEye;float d=length(v);v/=d;vec3 n=normalize(vN);if(dot(n,v)>0.)n=-n;vec3 a=vC*(.86+.2*texture2D(uNz,vec2(vU.x*.05,vU.y*.03)+vI.y).g);float sh=cloudShade(vW.xz);vec3 gl=vec3(0.);float ga=0.,em=0.;",
					"if(vI.x<8.&&vI.z>2.){float k=vI.x,tall=smoothstep(28.,42.,vI.z);vec2 bay=k<.5?vec2(3.3,2.9):k<1.5?mix(vec2(3.4,3.),vec2(2.2,2.95),tall):k<2.5?vec2(6.,4.5):vec2(1.7,3.7);vec2 wn=k<.5?vec2(.38,.42):k<1.5?mix(vec2(.55,.5),vec2(.86,.74),tall):k<2.5?vec2(.6,.18):vec2(.9,.8);",
					"vec2 q=vU/bay,id=floor(q),f=fract(q)-.5;if(k>1.5&&k<2.5)f.y-=.18;vec2 e=fwidth(q);vec2 m=smoothstep(wn*.5+e*.6,wn*.5-e*.6-.001,abs(f));float w=m.x*m.y;float far=smoothstep(.35,1.1,max(e.x,e.y));w=mix(w,wn.x*wn.y,far);w*=step(.3,vU.y)*step(vU.y,vI.z-.5);if(k>1.5&&k<2.5)w*=step(3.,vU.y);ga=w;",
					"float r=h2(id+vI.y*91.);em=mix(step(mix(k>2.5?.62:.55,.42,far),r)*(.45+.8*h2(id+3.)),.38,far)*w;if(k>.5&&k<1.5){float sl=smoothstep(.40,.44,abs(f.y))*(1.-far);a=mix(a,vec3(.72,.71,.68),sl*(.35+.5*tall));if(tall>.5&&h2(vec2(floor(q.x/2.),vI.y))>.62)a*=mix(vec3(1.),vec3(.7,.78,.8),.6);}}",
					"vec3 c=lit(a,n,sh);if(ga>.001){vec3 r=reflect(v,n);float fr=.2+.6*pow(1.-max(dot(-v,n),0.),3.);vec3 g=mix(vec3(.045,.065,.075)*(uAmbS+uSunCol*.3),skyBase(normalize(vec3(r.x,abs(r.y)+.05,r.z))),fr);g+=uSunCol*pow(max(dot(r,uSun),0.),180.)*4.*sh;c=mix(c,g,ga*.92);float on=smoothstep(.12,.7,uNight+uMist*.15);c+=mix(vec3(1.,.70,.36),vec3(.85,.92,1.),step(.8,h2(vec2(vI.y*37.,2.)))*.8)*em*on*1.05;}",
					"gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}"].join("\n") });
		}
		function Walls() { this.p = []; this.n = []; this.c = []; this.u = []; this.i = []; }
		Walls.prototype.tri = function (a, b, c, col, inf, ua, ub, uc) { var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2], nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (var k = 0; k < 3; k++) { this.n.push(nx * l, ny * l, nz * l); this.c.push(col[0], col[1], col[2]); this.i.push(inf[0], inf[1], inf[2], 0); var t = [ua, ub, uc][k]; this.u.push(t ? t[0] : 0, t ? t[1] : 0); } };
		Walls.prototype.mesh = function () { var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(this.p, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(this.n, 3)); g.setAttribute("tint", new T.Float32BufferAttribute(this.c, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(this.u, 2)); g.setAttribute("inf", new T.Float32BufferAttribute(this.i, 4)); return mesh(g, bmat); };
		function house(b, P, y0, h, col, seed) {   // a gable roof over the box that fits best
			var best = null, i, j, n = P.length; for (i = 0; i < n; i++) { var q = P[(i + 1) % n], dx = q[0] - P[i][0], dz = q[1] - P[i][1], l = Math.hypot(dx, dz); if (l < 1.5) continue; dx /= l; dz /= l; var a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (j = 0; j < n; j++) { var u = P[j][0] * dx + P[j][1] * dz, v = -P[j][0] * dz + P[j][1] * dx; a0 = Math.min(a0, u); a1 = Math.max(a1, u); b0 = Math.min(b0, v); b1 = Math.max(b1, v); } var ar = (a1 - a0) * (b1 - b0); if (!best || ar < best.ar) best = { ar: ar, dx: dx, dz: dz, a0: a0, a1: a1, b0: b0, b1: b1 }; } if (!best) return;
			var B = best; if (B.b1 - B.b0 > B.a1 - B.a0) B = { dx: -best.dz, dz: best.dx, a0: best.b0, a1: best.b1, b0: -best.a1, b1: -best.a0 }; var ov = 0.45, wd = B.b1 - B.b0, e = y0 + h * 0.66, t = e + Math.min(h * 0.5, wd * 0.36), m = (B.b0 + B.b1) / 2, r = ROOF[Math.floor(seed * 5)], inf = [9, seed, h];
			function w(u, v, y) { return [u * B.dx - v * B.dz, y, u * B.dz + v * B.dx]; } var a = w(B.a0 - ov, B.b0 - ov, e), c = w(B.a1 + ov, B.b0 - ov, e), d = w(B.a1 + ov, m, t), f = w(B.a0 - ov, m, t), g = w(B.a0 - ov, B.b1 + ov, e), k = w(B.a1 + ov, B.b1 + ov, e);
			b.tri(a, c, d, r, inf); b.tri(a, d, f, r, inf); b.tri(f, d, k, r, inf); b.tri(f, k, g, r, inf); b.tri(w(B.a0, B.b0, e), w(B.a0, B.b1, e), w(B.a0, m, t - 0.15), col, inf); b.tri(w(B.a1, B.b0, e), w(B.a1, B.b1, e), w(B.a1, m, t - 0.15), col, inf); if (B.a1 - B.a0 > 7 && seed > 0.45) { var cx = B.a0 + (B.a1 - B.a0) * 0.3, br = lin("#8a5a48"); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(function (z, i, L) { var y = L[(i + 1) % 4], p0 = w(cx + z[0] * 0.8, m + z[1] * 0.8 + 0.4, e), p1 = w(cx + y[0] * 0.8, m + y[1] * 0.8 + 0.4, e), p2 = [p1[0], t + 0.7, p1[2]], p3 = [p0[0], t + 0.7, p0[2]]; b.tri(p0, p1, p2, br, inf); b.tri(p0, p2, p3, br, inf); }); }
			return e;
		}
		function occupy(x, z, top) { var k = Math.floor(x / 7) + ":" + Math.floor(z / 7); W.occ[k] = 1; if (top !== undefined) W.roof[k] = Math.max(top, W.roof[k] === undefined ? -99 : W.roof[k]); }
		V.free = function (x, z) { return !W.occ[Math.floor(x / 7) + ":" + Math.floor(z / 7)]; };
		function buildings() {
			bmat = boreMat(buildMat()); var D = W.d, k0 = 0, sets = {}, len = 400, v2 = T.ShapeUtils; W.occ = {}; W.roof = {};
			D.b.forEach(function (r, i) {
				k0 += D.bi[i]; var kd = r[0], h = r[1] / 2, x = r[2] / 2, z = r[3] / 2, P = [[x, z]], j, cx = 0, cz = 0; for (j = 4; j < r.length; j += 2) { x += r[j] / 2; z += r[j + 1] / 2; P.push([x, z]); } P.forEach(function (p) { cx += p[0]; cz += p[1]; }); cx /= P.length; cz /= P.length;
				if (Math.hypot(cx - LM.dome[0], cz - LM.dome[1]) < 60 && h > 9 || Math.hypot(cx - LM.stadium[0], cz - LM.stadium[1]) < 70 || Math.hypot(cx - LM.arena[0], cz - LM.arena[1]) < 45) { P.forEach(function (p) { occupy(p[0], p[1]); }); return; }
				var key = Math.floor(k0 * W.step / len) + (h > 32 ? "t" : ""), S = sets[key] || (sets[key] = { b: new Walls(), tall: h > 32 }), b = S.b, seed = R.hash2(i, 77), pal = PAL[kd], col = pal[Math.floor(seed * pal.length)], n = P.length, y0 = 1e9, y1 = -1e9; P.forEach(function (p) { var y = W.H(p[0], p[1]); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }); if (y1 < 0) return; y0 = Math.max(y0, 0.6); var base = Math.min((y0 + y1) / 2, y0 + 3), top = base + h, eave = top;
				for (j = 0; j < n; j++) { var p = P[j], q = P[(j + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), m; for (m = 0; m <= l; m += 5) occupy(p[0] + (q[0] - p[0]) * m / (l || 1), p[1] + (q[1] - p[1]) * m / (l || 1), top + 4); } occupy(cx, cz, top + 4);
				if (kd === 0) eave = house(b, P, base, Math.max(h, 5), col, seed) || top; var u = 0, inf = [kd, seed, eave - base];
				for (j = 0; j < n; j++) { p = P[j]; q = P[(j + 1) % n]; l = Math.hypot(q[0] - p[0], q[1] - p[1]); var bw = kd === 3 ? 1.7 : kd === 2 ? 6 : kd === 0 ? 3.3 : 2.2, un = Math.max(1, Math.round(l / bw)) * bw, A = [p[0], y0 - 1, p[1]], B = [q[0], y0 - 1, q[1]], C = [q[0], eave, q[1]], E = [p[0], eave, p[1]], w0 = y0 - 1 - base, w1 = eave - base; if (l < bw * 0.7) { b.tri(A, B, C, col, [9, seed, h]); b.tri(A, C, E, col, [9, seed, h]); } else { b.tri(A, B, C, col, inf, [0, w0], [un, w0], [un, w1]); b.tri(A, C, E, col, inf, [0, w0], [un, w1], [0, w1]); } }
				if (kd !== 0) { var V2 = P.map(function (p) { return new T.Vector2(p[0], p[1]); }), F = v2.triangulateShape(V2, []), rc = FLAT[Math.floor(seed * 3)]; F.forEach(function (f) { var a = P[f[0]], c = P[f[1]], d = P[f[2]]; b.tri([a[0], top, a[1]], [c[0], top, c[1]], [d[0], top, d[1]], rc, [9, seed, h]); });
					if (h > 14) { var w = h > 32 ? 4.5 : 2.5, hh = top + (h > 32 ? 4 : 2.4), Z = [[-w, -w], [w, -w], [w, w], [-w, w]].map(function (e) { return [cx + e[0], cz + e[1]]; }); for (j = 0; j < 4; j++) { p = Z[j]; q = Z[(j + 1) % 4]; b.tri([p[0], top, p[1]], [q[0], top, q[1]], [q[0], hh, q[1]], rc, [9, seed, h]); b.tri([p[0], top, p[1]], [q[0], hh, q[1]], [p[0], hh, p[1]], rc, [9, seed, h]); } b.tri([Z[0][0], hh, Z[0][1]], [Z[1][0], hh, Z[1][1]], [Z[2][0], hh, Z[2][1]], rc, [9, seed, h]); b.tri([Z[0][0], hh, Z[0][1]], [Z[2][0], hh, Z[2][1]], [Z[3][0], hh, Z[3][1]], rc, [9, seed, h]); } }
			});
			for (var k in sets) { var m = sets[k].b.mesh(); m.userData.tall = sets[k].tall; chunks.push(m); world.add(m); }
		}

		/* ---- roads; what moves on them is in life.js ---- */
		var life = null;
		function roadMeshes() {
				life = window.TrainLife(T, K, R, W, { world: world, top: function (x, z) { return W.roof[Math.floor(x / 7) + ":" + Math.floor(z / 7)]; } });
			var D = W.d, k0 = 0, sets = {}, mat = K.mat({ side: T.DoubleSide, vs: "attribute vec2 rd;varying vec3 vW;varying vec2 vU,vR;void main(){vU=uv;vR=rd;vec3 q=position;q.y+=min(3.,distance(q,uEye)*.0022)*step(rd.y,.5);vW=q;gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}",
				fs: BORE + "varying vec3 vW;varying vec2 vU,vR;void main(){if(bored(vW,uTn.y))discard;float d=distance(vW,uEye);vec4 n=texture2D(uNz,vW.xz/6.);float w=vR.x*.5,x=vU.x*w;vec3 c=vec3(.215,.215,.222)*(.82+.3*n.g);float e=fwidth(x);float f=1.-smoothstep(.1,.5,e);if(vR.x>9.5){c=mix(c,vec3(.75,.62,.2),smoothstep(.22,.1,abs(abs(x)-.22))*f*.8);float q=step(.5,fract(vU.y/9.));c=mix(c,vec3(.72),smoothstep(.14,.05,abs(abs(x)-w*.5))*q*f*.8);}else c=mix(c,vec3(.2),0.);c=mix(c,vec3(.44,.43,.41)*(.85+.2*n.r),smoothstep(w-1.15,w-1.,abs(x))*step(vR.y,.5));vec3 o=lit(c,vec3(0.,1.,0.),cloudShade(vW.xz));vec2 l=vec2(x,mod(vU.y,34.)-17.);o+=vec3(1.,.68,.32)*uNight*.32*exp(-dot(l,l)*.012);gl_FragColor=vec4(haze(o,vW),1.);" + K.END + "}" }); boreMat(mat);
			D.r.forEach(function (r, i) {
				k0 += D.ri[i]; var w = r[0], br = r[1], x = r[2], z = r[3], P = [[x, z]], j, L = 0, Q = []; for (j = 4; j < r.length; j += 2) { x += r[j]; z += r[j + 1]; P.push([x, z]); } for (j = 1; j < P.length; j++) L += Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]); if (L < 6) return;
				var s = 0, ya = Math.max(1, W.H(P[0][0], P[0][1])), yb = Math.max(1, W.H(P[P.length - 1][0], P[P.length - 1][1])), wet = 0; for (j = 1; j < P.length; j++) { var a = P[j - 1], b = P[j], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 14)); for (var q = j === 1 ? 0 : 1; q <= n; q++) { var f = q / n, X = a[0] + (b[0] - a[0]) * f, Z = a[1] + (b[1] - a[1]) * f; if (W.water(X, Z) > 0.6) wet++; Q.push([X, 0, Z, s + l * f]); } s += l; }
				var bigB = br && wet * 14 > 250, hi = br ? (bigB ? 44 : Math.min(7, L * 0.05)) : 0; Q.forEach(function (p) { var t = p[3] / L; p[1] = br ? ya + (yb - ya) * t + hi * Math.pow(Math.max(0, Math.sin(Math.PI * R.clamp(bigB ? 0.08 + t * 0.84 : t, 0, 1))), 0.8) - (bigB ? hi * 0.33 : 0) : W.H(p[0], p[2]) + 0.16; if (!br && p[1] < 0.8) p[1] = 0.8; });
				var key = Math.floor(k0 * W.step / 600), S = sets[key] || (sets[key] = { p: [], u: [], r: [] }), pa = null; Q.forEach(function (p, j) { var a = Q[Math.max(0, j - 1)], b = Q[Math.min(Q.length - 1, j + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2, c = [[p[0] - nx, p[1], p[2] - nz, -1, p[3]], [p[0] + nx, p[1], p[2] + nz, 1, p[3]]]; if (pa) [pa[0], c[0], c[1], pa[0], c[1], pa[1]].forEach(function (v) { S.p.push(v[0], v[1], v[2]); S.u.push(v[3], v[4]); S.r.push(w, br); }); pa = c; if (!br) { occupy(p[0], p[2]); occupy(p[0] - nx, p[2] - nz); occupy(p[0] + nx, p[2] + nz); } });
				if (bigB && !V.river) V.river = []; if (bigB) V.river.push(Q); life.road(Q, L, w, br);
			});
			for (var k in sets) { var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(sets[k].p, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(sets[k].u, 2)); g.setAttribute("rd", new T.Float32BufferAttribute(sets[k].r, 2)); var m = mesh(g, mat); chunks.push(m); world.add(m); }
			life.ready();
		}
		var cp = new T.Vector3(), one = new T.Vector3(1, 1, 1), upv = new T.Vector3(0, 1, 0);

		/* ---- homes, sheds and trees beyond the mapped strip, trees everywhere ---- */
		function simple(kind) {
			var b = new K.Bag(); if (kind === "home") { b.add(new T.BoxGeometry(9, 5, 11), { m: M(0, 2.2, 0, 1), color: "#cfc9bb" }); var rf = new T.CylinderGeometry(0.01, 7.4, 3, 4, 1); b.add(rf, { flat: true, m: M(0, 6.1, 0, 1, 1, 1.18).multiply(M(0, 0, 0, 1, 1, 1, 0, Math.PI / 4)), color: "#4c4a49" }); b.add(new T.BoxGeometry(9.1, 1, 6), { m: M(0, 2.6, 0, 1), color: "#39434a", glow: 0.55 }); }
			if (kind === "home2") { b.add(new T.BoxGeometry(8, 6, 13), { m: M(0, 2.7, 0, 1), color: "#a9b4b6" }); b.add(new T.CylinderGeometry(0.01, 7.6, 2.6, 4, 1), { flat: true, m: M(0, 6.9, 0, 0.9, 1, 1.3).multiply(M(0, 0, 0, 1, 1, 1, 0, Math.PI / 4)), color: "#6a5a50" }); b.add(new T.BoxGeometry(5, 1.1, 13.1), { m: M(0, 3.6, 0, 1), color: "#3a444b", glow: 0.7 }); }
			if (kind === "shed") { b.add(new T.BoxGeometry(34, 9, 26), { m: M(0, 4, 0, 1), color: "#a9adad" }); b.add(new T.BoxGeometry(34.3, 0.8, 26.3), { m: M(0, 8.4, 0, 1), color: "#7d868a" }); b.add(new T.BoxGeometry(34.2, 0.9, 20), { m: M(0, 5.6, 0, 1), color: "#46525a", glow: 0.5 }); }
			if (kind === "flat") { b.add(new T.BoxGeometry(18, 13, 30), { m: M(0, 6, 0, 1), color: "#bdb5a6" }); for (var i = 0; i < 4; i++) b.add(new T.BoxGeometry(18.2, 1.3, 27), { m: M(0, 2 + i * 3, 0, 1), color: "#434f57", glow: 0.45 }); }
			if (kind === "firF") { b.add(new T.ConeGeometry(2.1, 6, 6, 1, true), { m: M(0, 4, 0, 1), color: "#1c3320", color2: "#35552f" }); b.add(new T.ConeGeometry(1.4, 5, 6, 1, true), { m: M(0, 7.5, 0, 1), color: "#22402a", color2: "#4a6d3c" }); }
			if (kind === "oakF") b.add(new T.CylinderGeometry(0.16, 0.24, 3, 3, 1, true), { m: M(0, 1.2, 0, 1), color: "#57452f" }).add(new T.IcosahedronGeometry(2.5, 1), { m: M(0, 4.2, 0, 1, 0.95, 1), color: "#2c4a22", color2: "#5d7f38" });
			return b.done();
		}
		function plantSet() {
			var broad = function (c) { return K.tree({ h: 3, tr: 0.22, trunk: "#57452f", balls: [[0, 4.4, 0, 2.1, 0.85], [1.4, 3.8, 0.5, 1.4, 0.8], [-1.2, 3.9, -0.6, 1.5, 0.8]], colors: c, cards: 70, size: 0.85 }); }, F = simple("oakF"), P = simple("firF");
			return { home: { near: simple("home"), max: 3200 }, home2: { near: simple("home2"), max: 3200 }, shed: { near: simple("shed"), max: 500 }, flat: { near: simple("flat"), max: 400 }, fir: { near: K.pine(true), far: P, max: 500, maxFar: 5200 }, oak: { near: broad(["#4c7030", "#5a7d34", "#3f6229"]), far: F, max: 500, maxFar: 4200 }, maple: { near: broad(["#5f7f34", "#7a8f3a", "#4d6d2c"]), far: F, max: 400, maxFar: 3200 } };
		}
		function fill(x0, z0, C, r, put) {
			var i, x, z, h, D = W.dist(x0 + C / 2, z0 + C / 2), near = D < 170 + C, k = W.cls(x0 + C / 2, z0 + C / 2);
			function good() { h = W.H(x, z); return h > 1.4 && W.water(x, z) < 0.3; }
			if (D >= 130 && k !== 1) { var row, col; for (row = -1; row <= 1; row += 2) for (x = Math.ceil(x0 / 15) * 15; x < x0 + C; x += 15) { z = Math.floor((z0 + C / 2) / 100) * 100 + 50 + row * 24; var gx = ((x % 180) + 180) % 180; if (Math.abs(gx - 90) < 12 || r() < 0.1 || z < z0 || z >= z0 + C) continue; if (W.cls(x, z) !== 0 || !good()) continue; if (near && (W.dist(x, z) < 184 || !V.free(x, z))) continue; put(r() < 0.55 ? "home" : "home2", x + r() * 2, h, z, (r() < 0.5 ? 0 : Math.PI) + 0.02, 0.82 + 0.3 * r(), 0.9 + 0.3 * r()); }
				if (k === 2) for (i = 0; i < 3; i++) { x = x0 + 20 + r() * (C - 40); z = z0 + (i + 0.5) * C / 3; if (W.cls(x, z) !== 2 || !good() || W.dist(x, z) < 200) continue; put(r() < 0.6 ? "shed" : "flat", x, h, z, r() < 0.5 ? 0 : Math.PI / 2, 0.6 + 0.35 * r(), 0.7 + 0.7 * r()); } }
			var n = k === 1 ? 46 : k === 2 ? (near ? 18 : 7) : near ? 34 : 17; for (i = 0; i < n; i++) { x = x0 + r() * C; z = z0 + r() * C; var c = W.cls(x, z); if (c > 2 || c !== 1 && k === 1) continue; if (!good()) continue; var m = R.noise(x / 130, z / 130); if (c === 1 && m < -0.35) continue; if (W.dist(x, z) < 300) { if (!V.free(x, z)) continue; var t = {}; if (W.near(x, z, t) && t.d < 8.5 && t.d > W.opp[t.i] - 8.5) continue; if (W.dist(x, z) < 12) continue; } else if (c === 0) { z = Math.floor(z / 100) * 100 + 50 + (r() < 0.5 ? -9 : 9) + (r() - 0.5) * 2; if (r() < 0.35) z += 30; if (!good()) continue; }
				var fir = c === 1 ? m > -0.05 ? 0.72 : 0.35 : 0.2; if (r() < fir) put("fir", x, h - 0.1, z, r() * 6.28, (c === 1 ? 1.5 : 1) + 0.8 * r(), 0.95 + 0.4 * r()); else put(r() < 0.6 ? "oak" : "maple", x, h - 0.1, z, r() * 6.28, 0.85 + 0.75 * r()); }
		}

		/* ---- the track ---- */
		var TR = 300, track = {}, inBridge = function (s) { return s > W.sky.a - 5 && s < W.sky.b + 5; };
		function trough(d, st) { return function (o) { var q = d ? o.opp : 0, h = st ? 0.15 : 0.55; return [[q - 1.78, h], [q - 1.62, h], [q - 1.62, -0.32], [q + 1.62, -0.32], [q + 1.62, h], [q + 1.78, h], [q + 1.78, -0.85], [q + 1.0, -1.75], [q - 1.0, -1.75], [q - 1.78, -0.85]]; }; }
		var TC = [[CON, 0], [CON2, 0], [CON3, 1], [CON2, 0], [CON, 0], [CON, 0], [CON2, 0], [CON3, 0], [CON2, 0], [CON, 0]];
		function bar(x, w, y0, y1, d) { return function (o) { var q = (d ? o.opp : 0) + x; return [[q - w, y0], [q - w, y1], [q + w, y1], [q + w, y0]]; }; }
		function run(s0, s1, f) { var a = s0, k = W.kind(s0 + 1); for (var s = s0; s < s1; s += 10) { var q = W.kind(s + 1); if (q !== k) { f(a, s, k); a = s; k = q; } } f(a, s1, k); }
		/* the inside of a tunnel: 3.3 m of wall and an arch of 1.75 m */
		function arch(o) { var l = o.opp - R.BORE, r = R.BORE, m = (l + r) / 2, w = (r - l) / 2, P = [[l, -0.6]]; for (var j = 0; j <= 8; j++) { var t = Math.PI * (1 - j / 8); P.push([m + Math.cos(t) * w, 3.3 + Math.sin(t) * 1.75]); } P.push([r, -0.6]); return P; }
		var ARCH = Array.apply(null, Array(10)).map(function () { return [CON3, 0]; });
		/* a wall with an arch-shaped hole, from the arch up to y */
		function over(b, f, y, dark) { var P = arch(f); for (var j = 1; j < 9; j++) b.quad(pt(f, P[j][0], P[j][1]), pt(f, P[j + 1][0], P[j + 1][1]), pt(f, P[j + 1][0], y), pt(f, P[j][0], y), CON, dark || 0); }
		function trackChunk(i) {
			var s0 = i * TR, s1 = Math.min(W.len - 2, s0 + TR), b = new Bag(), f = new Bag(); if (s1 - s0 < 5) return { a: null, b: null };
			run(s0, s1, function (a, e, k) {
				var dark = k === 2 ? 1 : 0; [0, 1].forEach(function (d) {
					if (k === 0) sweep(b, a, e, 5, function (o) { var q = d ? o.opp : 0; return [[q - 2.2, -0.72], [q - 1.5, -0.2], [q + 1.5, -0.2], [q + 2.2, -0.7]]; }, [[BALL, 0], [BALL, 1], [BALL, 0]], 0); else sweep(b, a, e, 5, trough(d, !!W.station(a + 20)), k === 2 ? TC.slice(1, 4).reduce(function (l, c) { l.push(c); return l; }, [null]) : TC, dark);
					[-0.7175, 0.7175].forEach(function (x) { sweep(f, a, e, 5, bar(x, 0.036, -0.17, 0, d), [[RAIL, 4], [RAIL, 4], [RAIL, 4]], dark); }); sweep(f, a, e, 5, bar(0, 0.14, -0.2, 0.015, d), [[ALU, 4], [ALU, 4], [ALU, 4]], dark); if (k !== 0) sweep(f, a, e, 5, bar(d ? 1.45 : -1.45, 0.035, 0.05, 0.3, d), [[POW, 0], [POW, 0], [POW, 0]], dark);
				});
				if (k === 2) { sweep(b, a, e, 5, function (o) { return [[o.opp - 9, -0.40], [9, -0.40]]; }, [[CON3, 0]], 1); if (!hallAt(a, e)) sweep(b, a, e, 5, arch, ARCH, 1); else { var h = hallAt(a, e); if (a < h.a) sweep(b, a, h.a, 5, arch, ARCH, 1); if (e > h.b) sweep(b, h.b, e, 5, arch, ARCH, 1); }
					for (var s = Math.ceil(a / 12) * 12; s < e; s += 12) { if (hallAt(s, s)) continue; var o = frameAt(s), o2 = frameAt(s + 1.6), x = 2.28; [x, o.opp - x].forEach(function (d) { var g = d > 0 ? -0.07 : 0.07; b.quad(pt(o, d + g, 2.9), pt(o2, d + g, 2.9), pt(o2, d + g, 3.08), pt(o, d + g, 3.08), WHITE, 1, 2); }); } }
			});
			var A = mesh(b), B = mesh(f); world.add(A); world.add(B); return { a: A, b: B };
		}
		function hallAt(a, e) { for (var i = 0; i < W.st.length; i++) { var q = W.st[i]; if (q.under && e >= q.a - 4 && a <= q.b + 4) return { a: q.a - 4, b: q.b + 4 }; } return null; }
		function tracks(s, x, z, ms) {
			var far = LEVELS[V.level].gw, t0 = performance.now(), want = {}, i, a = Math.max(0, Math.floor((s - far * 1.7) / TR)), b = Math.min(Math.floor((W.len - 3) / TR), Math.floor((s + far * 2.4) / TR)), list = [], left = 0; for (i = a; i <= b; i++) { want[i] = 1; if (!track[i]) list.push(i); } list.sort(function (p, q) { return Math.abs(p * TR + 150 - s) - Math.abs(q * TR + 150 - s); });
			for (i = 0; i < list.length; i++) { if (performance.now() - t0 > ms) { left = list.length - i; break; } track[list[i]] = trackChunk(list[i]); }
			for (i in track) { var q = track[i]; if (!want[i]) { [q.a, q.b].forEach(function (m) { if (m) { world.remove(m); m.geometry.dispose(); } }); delete track[i]; } else if (q.b) q.b.visible = Math.abs(i * TR + 150 - s) < far; } return left;
		}
		/* columns under the raised track, built once for the whole line */
		function piers() {
			var L = [], H2 = [], s, o; for (s = 15; s < W.len; s += 30) { if (W.kind(s) !== 1 || s > W.sky.a - 8 && s < W.sky.b + 8) continue; o = frameAt(s); var one2 = o.opp > -8.5, D = one2 ? [o.opp / 2] : [0, o.opp]; D.forEach(function (d) { var x = o.x + o.rx * d, z = o.z + o.rz * d, h = Math.max(-5, W.H(x, z)) - 1, len = o.y - 2.6 - h; if (len < 1) return; L.push(new T.Matrix4().compose(new T.Vector3(x, h, z), new T.Quaternion().setFromAxisAngle(upv, o.psi), new T.Vector3(1, len, 1))); H2.push(new T.Matrix4().compose(new T.Vector3(x, o.y - 2.65, z), new T.Quaternion().setFromAxisAngle(upv, o.psi), new T.Vector3(one2 ? -o.opp + 2.4 : 2.4, 1, 1))); occupy(x, z); }); }
			function inst(g, a) { var m = new T.InstancedMesh(g, block, a.length); a.forEach(function (q, i) { m.setMatrixAt(i, q); }); m.frustumCulled = false; world.add(m); } inst(new Bag().geo(new T.CylinderGeometry(0.72, 0.8, 1, 10, 1, true), M(0, 0.5, 0, 1), CON2).done(), L); var c = new Bag(); c.quad([-0.5, 0.9, -0.75], [0.5, 0.9, -0.75], [0.3, 0, -0.65], [-0.3, 0, -0.65], CON2); c.quad([-0.5, 0.9, 0.75], [0.5, 0.9, 0.75], [0.3, 0, 0.65], [-0.3, 0, 0.65], CON2); c.quad([-0.3, 0, -0.65], [0.3, 0, -0.65], [0.3, 0, 0.65], [-0.3, 0, 0.65], CON3); c.quad([-0.5, 0.9, -0.75], [-0.5, 0.9, 0.75], [-0.3, 0, 0.65], [-0.3, 0, -0.65], CON2); c.quad([0.5, 0.9, -0.75], [0.5, 0.9, 0.75], [0.3, 0, 0.65], [0.3, 0, -0.65], CON2); inst(c.done(), H2);
		}
		/* tunnel mouths: a wall with an arch, and low walls along the cut before it; the far end of the last tunnel is closed */
		function portals() {
			var b = new Bag(); tunnels = R.tunnels(W); tunnels.forEach(function (t) {
				t.mouths.forEach(function (q) {
					var s = q.s, B = R.BORE, n = 8, j; [-0.3, 0.3].forEach(function (z) { var e = frameAt(s + z), l = e.opp - B; b.quad(pt(e, l - 11, -3), pt(e, l, -3), pt(e, l, 8.4), pt(e, l - 11, 6), CON); b.quad(pt(e, B, -3), pt(e, B + 11, -3), pt(e, B + 11, 6), pt(e, B, 8.4), CON); over(b, e, 8.4); });
					var f = frameAt(s - 0.3), g = frameAt(s + 0.3), l = f.opp - B, r = B, F = arch(f), G = arch(g); b.quad(pt(f, l - 11, 6), pt(g, l - 11, 6), pt(g, l, 8.4), pt(f, l, 8.4), CON2); b.quad(pt(f, l, 8.4), pt(g, l, 8.4), pt(g, r, 8.4), pt(f, r, 8.4), CON2); b.quad(pt(f, r, 8.4), pt(g, r, 8.4), pt(g, r + 11, 6), pt(f, r + 11, 6), CON2); for (j = 0; j < 10; j++) b.quad(pt(f, F[j][0], F[j][1]), pt(g, G[j][0], G[j][1]), pt(g, G[j + 1][0], G[j + 1][1]), pt(f, F[j + 1][0], F[j + 1][1]), CON2);
					b.quad(pt(f, l - 0.3, -0.8), pt(f, r + 0.3, -0.8), pt(g, r + 0.3, -0.39), pt(g, l - 0.3, -0.39), BALL); for (j = 0; j < n; j++) { var u = frameAt(s + q.out * 24 * j / n), v = frameAt(s + q.out * 24 * (j + 1) / n), h0 = 0.5 + 5.7 * Math.pow(1 - j / n, 1.3), h1 = 0.5 + 5.7 * Math.pow(1 - (j + 1) / n, 1.3); b.quad(pt(u, u.opp - B, -0.74), pt(u, B, -0.74), pt(v, B, -0.74), pt(v, v.opp - B, -0.74), BALL);
						[[u.opp - B, v.opp - B, -0.45], [B, B, 0.45]].forEach(function (w) { b.quad(pt(u, w[0], -1.5), pt(v, w[1], -1.5), pt(v, w[1], h1), pt(u, w[0], h0), CON); b.quad(pt(u, w[0] + w[2], -1.5), pt(v, w[1] + w[2], -1.5), pt(v, w[1] + w[2], h1), pt(u, w[0] + w[2], h0), CON); b.quad(pt(u, w[0], h0), pt(v, w[1], h1), pt(v, w[1] + w[2], h1), pt(u, w[0] + w[2], h0), CON2); if (j === n - 1) b.quad(pt(v, w[1], -1.5), pt(v, w[1] + w[2], -1.5), pt(v, w[1] + w[2], h1), pt(v, w[1], h1), CON2); }); }
				});
				if (t.b > W.len - 30) { var e = frameAt(W.len - 4); b.quad(pt(e, e.opp - 3, -1), pt(e, 3, -1), pt(e, 3, 6), pt(e, e.opp - 3, 6), DARK, 1); }
			}); if (b.p.length) world.add(mesh(b));
		}

		/* ---- the bridge over the Fraser: two towers of 123 m, a main span of 340 m, the cables in two planes ---- */
		function skyBridge() {
			var b = new Bag(), S = W.sky, white = lin("#cfcdc4"), side = function (o) { return [o.opp / 2 - 6.4, o.opp / 2 + 6.4]; };
			sweep(b, S.a, S.b, 8, function (o) { var c = o.opp / 2; return [[c - 6.6, -0.9], [c + 6.6, -0.9], [c + 6.6, -1.6], [c + 2.6, -2.7], [c - 2.6, -2.7], [c - 6.6, -1.6]]; }, [[white, 0], [white, 0], [CON2, 0], [CON2, 0], [CON2, 0], [white, 0]], 0);
			S.t.forEach(function (s, k) {
				var o = frameAt(s), c = o.opp / 2, ux = Math.sin(o.psi), uz = Math.cos(o.psi), top = S.top - o.y, foot = -6 - o.y; function P(d, y, l) { var p = pt(o, c + d, y); return [p[0] + ux * l, p[1], p[2] + uz * l]; }
				[-1, 1].forEach(function (e) { var L = [[13, foot, 3.0, 4.2], [8.6, 4, 2.3, 3.4], [6.2, top * 0.72, 1.8, 2.8], [6.0, top, 1.5, 2.4]]; for (var i = 0; i < 3; i++) { var A = L[i], B = L[i + 1], q = function (Z, a, l) { return P(e * Z[0] + a * Z[2] / 2, Z[1], l * Z[3] / 2); }; [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]].forEach(function (f) { b.quad(q(A, f[0][0], f[0][1]), q(A, f[1][0], f[1][1]), q(B, f[1][0], f[1][1]), q(B, f[0][0], f[0][1]), white); }); } b.quad(P(e * 6 - 0.8, top, -1.2), P(e * 6 + 0.8, top, -1.2), P(e * 6 + 0.8, top, 1.2), P(e * 6 - 0.8, top, 1.2), white);
					b.geo(new T.SphereGeometry(0.55, 8, 6), new T.Matrix4().makeTranslation.apply(new T.Matrix4(), P(e * 6, top + 0.5, 0)), lin("#ff5a48"), 0, 2); });
				[[-3.4, 9.2, 2.2], [top * 0.72, 6.2, 2.2], [top - 3, 6, 2]].forEach(function (z) { var y0 = z[0] - z[2] / 2, y1 = z[0] + z[2] / 2, w = z[1]; [[-1.2, -1.2], [1.2, 1.2]].forEach(function (l) { b.quad(P(-w, y0, l[0]), P(w, y0, l[0]), P(w, y1, l[1]), P(-w, y1, l[1]), white); }); b.quad(P(-w, y1, -1.2), P(w, y1, -1.2), P(w, y1, 1.2), P(-w, y1, 1.2), white); b.quad(P(-w, y0, -1.2), P(w, y0, -1.2), P(w, y0, 1.2), P(-w, y0, 1.2), CON2); });
				b.geo(new T.CylinderGeometry(9.5, 10.5, 7, 20), M(P(0, 0, 0)[0], -0.6, P(0, 0, 0)[2], 1.6, 1, 1, 0, o.psi), CON2);
				for (var j = 1; j <= 11; j++) [-1, 1].forEach(function (dir) { var reach = dir === (k ? -1 : 1) ? 163 : 135, e = frameAt(s + dir * reach * j / 11), y = top - 1 - (11 - j) * 3.1; [-1, 1].forEach(function (sd) { var A = P(sd * 6, y, 0), B = pt(e, e.opp / 2 + sd * 6.3, -0.9), r = 0.085, dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l * r, nz = dx / l * r; b.quad([A[0] + nx, A[1], A[2] + nz], [B[0] + nx, B[1], B[2] + nz], [B[0] - nx, B[1], B[2] - nz], [A[0] - nx, A[1], A[2] - nz], WHITE); b.quad([A[0], A[1] + r, A[2]], [B[0], B[1] + r * 1.2, B[2]], [B[0], B[1] - r * 1.2, B[2]], [A[0], A[1] - r, A[2]], WHITE); }); });
			});
			sweep(b, S.a, S.b, 8, function (o) { var c = o.opp / 2 - 6.4; return [[c, -0.9], [c, 0.15]]; }, [[WHITE, 0]], 0); sweep(b, S.a, S.b, 8, function (o) { var c = o.opp / 2 + 6.4; return [[c, -0.9], [c, 0.15]]; }, [[WHITE, 0]], 0); var m = mesh(b); world.add(m);
			// the road bridge next to it: deck, piers, one tall tower with cables
			if (V.river) { var r = new Bag(); V.river.forEach(function (Q) { for (var i = 1; i < Q.length; i++) { var a = Q[i - 1], c = Q[i], dx = c[0] - a[0], dz = c[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l * 5.6, nz = dx / l * 5.6, y = 0.25; r.quad([a[0] - nx, a[1] - 0.1, a[2] - nz], [c[0] - nx, c[1] - 0.1, c[2] - nz], [c[0] - nx, c[1] - 2.2, c[2] - nz], [a[0] - nx, a[1] - 2.2, a[2] - nz], CON); r.quad([a[0] + nx, a[1] - 0.1, a[2] + nz], [c[0] + nx, c[1] - 0.1, c[2] + nz], [c[0] + nx, c[1] - 2.2, c[2] + nz], [a[0] + nx, a[1] - 2.2, a[2] + nz], CON); r.quad([a[0] - nx, a[1] - 2.2, a[2] - nz], [c[0] - nx, c[1] - 2.2, c[2] - nz], [c[0] + nx, c[1] - 2.2, c[2] + nz], [a[0] + nx, a[1] - 2.2, a[2] + nz], CON3); if (i % 5 === 2 && (a[1] < 22 || W.water(a[0], a[2]) < 0.4)) r.box(a[0] - 1.6, Math.max(-5, W.H(a[0], a[2])) - 1, a[2] - 1.6, a[0] + 1.6, a[1] - 2, a[2] + 1.6, CON2); } });
				var A = V.river[0], B2 = V.river[1] || A, mid = A.reduce(function (p, q) { return q[1] > p[1] ? q : p; }), n = B2.reduce(function (p, q) { return Math.hypot(q[0] - mid[0], q[2] - mid[2]) < Math.hypot(p[0] - mid[0], p[2] - mid[2]) ? q : p; }), cx = (mid[0] + n[0]) / 2, cz = (mid[2] + n[2]) / 2, H = 162, ax = mid[0] - n[0], az = mid[2] - n[2], al = Math.hypot(ax, az) || 1, w = al / 2 + 7; ax /= al; az /= al; [-1, 1].forEach(function (e) { var f = [cx + ax * e * w * 1.25, -6, cz + az * e * w * 1.25], g = [cx + ax * e * 2.4, H, cz + az * e * 2.4]; [[-2.2, -2.2, 2.2, -2.2], [2.2, -2.2, 2.2, 2.2], [2.2, 2.2, -2.2, 2.2], [-2.2, 2.2, -2.2, -2.2]].forEach(function (q) { r.quad([f[0] + q[0], f[1], f[2] + q[1]], [f[0] + q[2], f[1], f[2] + q[3]], [g[0] + q[2] * 0.7, g[1], g[2] + q[3] * 0.7], [g[0] + q[0] * 0.7, g[1], g[2] + q[1] * 0.7], white); }); });
				[A, B2].forEach(function (Q, k) { var top = [cx, 0, cz]; Q.forEach(function (p, i) { var d = Math.hypot(p[0] - cx, p[2] - cz); if (d > 260 || d < 22) return; var y = 92 + 66 * d / 260, r2 = 0.11; r.quad([top[0], y + r2, top[2]], [p[0], p[1] + r2, p[2]], [p[0], p[1] - r2, p[2]], [top[0], y - r2, top[2]], WHITE); r.quad([top[0] + r2, y, top[2]], [p[0] + r2, p[1], p[2]], [p[0] - r2, p[1], p[2]], [top[0] - r2, y, top[2]], WHITE); }); }); world.add(mesh(r)); }
		}

		/* ---- stations ---- */
		function board(name) { var c = document.createElement("canvas"); c.width = 1024; c.height = 128; var g = c.getContext("2d"); g.fillStyle = "#12464f"; g.fillRect(0, 0, 1024, 128); g.fillStyle = "#7fd3c6"; g.fillRect(0, 116, 1024, 12); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; var f = 78; do { g.font = "bold " + f + "px Arial"; f -= 4; } while (g.measureText(name).width > 970); g.fillText(name, 512, 60); var t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; }
		var stations = [];
		function person() { var b = new Bag(), sk = lin("#b98a68"), tr = lin("#2c3440"); b.geo(new T.CylinderGeometry(0.13, 0.11, 0.82, 7), M(0, 0.41, 0, 1.15, 1, 0.8), tr); b.geo(new T.CylinderGeometry(0.17, 0.2, 0.62, 8), M(0, 1.12, 0, 1.2, 1, 0.75), [1, 1, 1]); b.geo(new T.SphereGeometry(0.17, 8, 6), M(0, 1.42, 0, 1.25, 0.5, 0.75), [1, 1, 1]); b.geo(new T.SphereGeometry(0.115, 9, 7), M(0, 1.64, 0, 1, 1.15, 1), sk); b.geo(new T.SphereGeometry(0.123, 9, 6), M(0, 1.68, -0.02, 1, 1, 1), lin("#3b2c22")); return b.done(); }
		var pgeo = null;
		function station(q) {
			var g = new T.Group(), b = new Bag(), dark = q.under ? 1 : 0, sh = q.under ? 1 : 0, l = 1e9, r = -1e9, lo, hi, step = 5, o = {}; q.plat.forEach(function (p) { l = Math.min(l, p.l); r = Math.max(r, p.r); }); W.at(q.s, o); l = Math.min(l, o.opp - 2); r = Math.max(r, 2); lo = l - 0.6; hi = r + 0.6;
			q.plat.forEach(function (p) {
				var island = q.island && p.s < 0 && p.r > -3, F = R.TRAIN.floor, L = function (o) { return island ? o.opp + R.TRAIN.w / 2 + 0.09 : p.l; }; sweep(b, p.a, p.b, step, function (o) { return [[L(o), -1.4], [L(o), F], [p.r, F], [p.r, -1.4]]; }, [[CON2, 0], [TILE, 3], [CON2, 0], [CON3, 0]], sh || 0.3);
				[[p.r, -1, Math.abs(p.r) < 2 || island], [null, 1, Math.abs(p.l) < 2 || island]].forEach(function (e) { if (!e[2] && !(e[0] !== null && p.r < 0 && !island)) return; sweep(b, p.a, p.b, step, function (o) { var x = e[0] === null ? L(o) : e[0]; return [[x + e[1] * 0.12, F + 0.012], [x + e[1] * 0.55, F + 0.012]]; }, [[YEL, 0]], sh || 0.3); });
				[p.a, p.b].forEach(function (s) { var f = frameAt(s); b.quad(pt(f, L(f), -1.4), pt(f, p.r, -1.4), pt(f, p.r, F), pt(f, L(f), F), CON2, sh); });
				var mid = function (o) { return (L(o) + p.r) / 2; }, w = p.r - (island ? o.opp + 1.4 : p.l), out = p.s > 0 ? p.r - 0.5 : p.l + 0.5; if (!island) sweep(b, p.a, p.b, step, function (o) { var x = p.s > 0 ? p.r : p.l; return [[x, F], [x, F + 1.25]]; }, [[GLASS, 4]], sh || 0.15);
				for (var s = p.a + 7; s < p.b - 5; s += 11) { var f = frameAt(s), c = island ? mid(f) : out, top = q.under ? 5.2 : 4.9; b.box(-0.17, F, -0.17, 0.17, top, 0.17, STEEL, sh || 0.3, 4, new T.Matrix4().compose(new T.Vector3().fromArray(pt(f, c, 0)), new T.Quaternion().setFromAxisAngle(upv, f.psi), one)); if (((s - p.a - 7) / 11 | 0) % 2 === 0) { var bm = new T.Matrix4().compose(new T.Vector3().fromArray(pt(frameAt(s + 3.2), c, F)), new T.Quaternion().setFromAxisAngle(upv, f.psi), one); b.box(-0.25, 0.4, -1, 0.25, 0.47, 1, WOOD, sh || 0.3, 0, bm); b.box(-0.2, 0, -0.8, 0.2, 0.4, -0.7, STEEL, sh, 0, bm); b.box(-0.2, 0, 0.7, 0.2, 0.4, 0.8, STEEL, sh, 0, bm); } }
				p.mid = mid; p.w = w;
			});
			if (q.under) { sweep(b, q.a - 4, q.b + 4, step, function () { return [[lo - 0.4, -1.5], [lo - 0.4, 5.6], [hi + 0.4, 5.6], [hi + 0.4, -1.5]]; }, [[lin("#b9b3a4"), 3], [CON, 0], [lin("#b9b3a4"), 3]], 1); [-1, 1].forEach(function (e) { var f = frameAt(e < 0 ? q.a - 4 : q.b + 4), x0 = f.opp - 2.35, x1 = 2.35; b.quad(pt(f, lo - 0.4, -1.5), pt(f, x0, -1.5), pt(f, x0, 5.6), pt(f, lo - 0.4, 5.6), CON, 1); b.quad(pt(f, x1, -1.5), pt(f, hi + 0.4, -1.5), pt(f, hi + 0.4, 5.6), pt(f, x1, 5.6), CON, 1); over(b, f, 5.6, 1); }); q.plat.forEach(function (p) { sweep(b, q.a, q.b, step, function (o) { var c = (p.l + p.r) / 2; return [[c - 0.12, 5.3], [c + 0.12, 5.3]]; }, [[WHITE, 2]], 1); }); }
			else {
				// a light curved roof over tracks and platforms, and lamps under it
				var n = 10, A = q.a + 4, B = q.b - 4, RF = lin("#d8dcdc"); sweep(b, A, B, step, function () { var P = []; for (var j = 0; j <= n; j++) { var t = j / n; P.push([lo + (hi - lo) * t, 4.9 + Math.sin(Math.PI * t) * Math.min(2.6, (hi - lo) * 0.13)]); } return P; }, Array.apply(null, Array(n)).map(function (z, j) { return j === 4 || j === 5 ? [GLASS, 4] : [RF, 0]; }), 0.28);
				[lo, hi].forEach(function (x) { sweep(b, A, B, step, function () { return [[x, 4.9], [x, 4.6]]; }, [[TEAL, 4]], 0); }); for (var s = A; s <= B; s += 11) { var f = frameAt(s), P = [], j; for (j = 0; j <= 6; j++) P.push([lo + (hi - lo) * j / 6, 4.75 + Math.sin(Math.PI * j / 6) * Math.min(2.6, (hi - lo) * 0.13)]); for (j = 0; j < 6; j++) b.quad(pt(f, P[j][0], P[j][1]), pt(f, P[j + 1][0], P[j + 1][1]), pt(f, P[j + 1][0], P[j + 1][1] - 0.28), pt(f, P[j][0], P[j][1] - 0.28), STEEL, 0, 4); }
				q.plat.forEach(function (p) { sweep(b, A, B, step, function (o) { var c = p.mid(o); return [[c - 0.1, 4.55], [c + 0.1, 4.55]]; }, [[WHITE, 2]], 0); });
				// the station house under a raised platform
				var hy = W.H(o.x + 4, o.z), rise = o.y - 1.6 - hy; if (rise > 4.5) { var c = frameAt(q.s), m = new T.Matrix4().compose(new T.Vector3().fromArray(pt(c, (lo + hi) / 2, 0)), new T.Quaternion().setFromAxisAngle(upv, c.psi), one), hw = (hi - lo) / 2 - 1; b.box(-hw, -rise - 2.6, -13, hw, -1.7, 13, lin("#9db0b3"), 0, 4, m); b.box(-hw - 0.3, -rise + 2.2, -13.3, hw + 0.3, -rise + 2.6, 13.3, TEAL, 0, 4, m); }
			}
			var body = mesh(b); g.add(body);
			var tx = board(q.name), sm = new T.MeshBasicMaterial({ map: tx, toneMapped: false }), sg = new T.PlaneGeometry(5.2, 0.65); q.plat.forEach(function (p) { [0.2, 0.5, 0.8].forEach(function (f) { var c = frameAt(p.a + (p.b - p.a) * f + 2.4), d = p.mid(c); [0, Math.PI].forEach(function (t) { var m = new T.Mesh(sg, sm); m.position.fromArray(pt(c, d, 3.55)); m.rotation.y = c.psi + t; g.add(m); var w = new T.Mesh(sg, sm); w.position.fromArray(pt(c, d + (t ? 0.2 : -0.2), 2.75)); w.rotation.y = c.psi + (t ? 1 : -1) * Math.PI / 2; g.add(w); }); }); });
			var pp = [], rr = K.cellRng(q.i, 9, 4), col = []; q.plat.forEach(function (p) { for (var i = 0; i < 13; i++) { var f = frameAt(p.a + 5 + rr() * (p.b - p.a - 10)), x = p.mid(f) + (rr() - 0.5) * Math.max(0.6, p.w - 2.2); pp.push(new T.Matrix4().compose(new T.Vector3().fromArray(pt(f, x, R.TRAIN.floor)), new T.Quaternion().setFromAxisAngle(upv, rr() * 6.28), new T.Vector3(1, 0.92 + 0.16 * rr(), 1))); col.push(lin(["#a33a3a", "#2f5d8a", "#5b6b4a", "#d9d4c8", "#31363d", "#c98a2e", "#6b4a7a", "#3f7f7a"][Math.floor(rr() * 8)])); } });
			var pm = new T.InstancedMesh(pgeo || (pgeo = person()), q.under ? peopleD : people, pp.length); pp.forEach(function (m, i) { pm.setMatrixAt(i, m); pm.setColorAt(i, new T.Color().setRGB(col[i][0], col[i][1], col[i][2])); }); pm.frustumCulled = false; g.add(pm); g.userData = { s: q.s, sm: sm }; world.add(g); stations.push(g);
		}
		function peopleMat(k) { return K.mat({ side: T.DoubleSide, vs: "attribute vec4 tint;varying vec3 vW,vN,vC;void main(){vC=tint.r>.98?instanceColor:tint.rgb;vec4 w=instanceMatrix*vec4(position,1.);vN=mat3(instanceMatrix)*normal;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}", fs: "varying vec3 vW,vN,vC;" + LAMP + "void main(){vec3 n=normalize(vN);vec3 c=" + (k ? "indoor(vC,vW)*(.7+.4*n.y)" : "lit(vC,n,.45)+vC*uNight*.62") + ";gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}" }); }
		var people = peopleMat(0), peopleD = peopleMat(1);

		/* ---- known places near the end of the line (simple shapes) ---- */
		var ll = function (la, lo) { return [(lo + 122.985) * 111320 * Math.cos(49.24 * Math.PI / 180), -(la - 49.24) * 111200]; }, LM = { dome: ll(49.27335, -123.10375), stadium: ll(49.27668, -123.11195), arena: ll(49.27782, -123.10880) };
		function landmarks() {
			var b = new Bag(), y = Math.max(1, W.H(LM.dome[0], LM.dome[1])), d = LM.dome, sil = lin("#c9d0d6"), wh = lin("#eef0f0"); var g = new T.IcosahedronGeometry(20, 3); g.computeVertexNormals(); b.geo(g, M(d[0], y + 22, d[1], 1), sil, 0, 4); b.box(d[0] - 26, y - 2, d[1] - 18, d[0] + 26, y + 9, d[1] + 18, lin("#dfe3e4"), 0, 4); b.box(d[0] - 26.3, y + 3, d[1] - 18.3, d[0] + 26.3, y + 6, d[1] + 18.3, GLASS, 0, 4);
			d = LM.stadium; y = Math.max(1, W.H(d[0], d[1])); var rot = -0.75; function el(r, h) { return function (a) { var x = Math.cos(a) * 112 * r, z = Math.sin(a) * 92 * r; return [d[0] + x * Math.cos(rot) - z * Math.sin(rot), y + h, d[1] + x * Math.sin(rot) + z * Math.cos(rot)]; }; } var n = 36, E = [el(1, -2), el(1, 27), el(0.86, 34), el(0.5, 41), el(0.12, 43)], C = [lin("#aeb6bb"), wh, wh, wh]; for (var i = 0; i < n; i++) { var a = i / n * 6.2832, c = (i + 1) / n * 6.2832; for (var k = 0; k < 4; k++) b.quad(E[k](a), E[k](c), E[k + 1](c), E[k + 1](a), C[k], 0, k ? 0 : 4); b.quad(E[4](a), E[4](c), [d[0], y + 43, d[1]], [d[0], y + 43, d[1]], wh); var p = el(0.98, 0)(a), q = el(0.93, 0)(a); b.box(p[0] - 0.9, y + 20, p[2] - 0.9, p[0] + 0.9, y + 64, p[2] + 0.9, wh); var m = el(0.45, 41)(a); b.quad([p[0], y + 63, p[2]], m, [m[0], m[1] - 0.4, m[2]], [p[0], y + 62.5, p[2]], WHITE); }
			d = LM.arena; y = Math.max(1, W.H(d[0], d[1])); rot = -0.75; d = d.slice(); var e2 = function (r, h) { return function (a) { var s = 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), 4) + Math.pow(Math.abs(Math.sin(a)), 4), 0.25), x = Math.cos(a) * s * 62 * r, z = Math.sin(a) * s * 48 * r; return [d[0] + x * Math.cos(rot) - z * Math.sin(rot), y + h, d[1] + x * Math.sin(rot) + z * Math.cos(rot)]; }; }; E = [e2(0.96, -2), e2(0.96, 8), e2(1, 8), e2(1, 25), e2(0.9, 30), e2(0.05, 33)]; C = [GLASS, wh, lin("#b9c3c9"), lin("#dfe3e6"), lin("#c9cdd0")]; for (i = 0; i < n; i++) { a = i / n * 6.2832; c = (i + 1) / n * 6.2832; for (k = 0; k < 5; k++) b.quad(E[k](a), E[k](c), E[k + 1](c), E[k + 1](a), C[k], 0, k < 3 ? 4 : 0); } world.add(mesh(b));
		}

		/* ---- the trains: four cars of our own design ---- */
		function carGeo(front) {
			var b = new K.Bag(), L = 16.5, w = R.TRAIN.w / 2, body = "#eef1f2", shape = [[-w, 0.25], [-w - 0.02, 1.0], [-w, 2.5], [-w + 0.28, 3.2], [-w + 0.7, 3.42], [w - 0.7, 3.42], [w - 0.28, 3.2], [w, 2.5], [w + 0.02, 1.0], [w, 0.25]], n = shape.length, secs = front ? [[-L / 2, 1], [L / 2 - 1.5, 1], [L / 2 - 0.55, 0.96], [L / 2, 0.84]] : [[-L / 2, 1], [L / 2, 1]], P = [], G = new T.BufferGeometry();
			for (var k = 0; k + 1 < secs.length; k++) for (var i = 0; i < n; i++) { var j = (i + 1) % n, A = secs[k], B = secs[k + 1], f = function (s, q) { return [q[0] * (s[1] + (1 - s[1]) * 0.3), s[1] < 1 ? 1.4 + (q[1] - 1.4) * s[1] : q[1], s[0]]; }, a = f(A, shape[i]), c = f(A, shape[j]), d = f(B, shape[j]), e = f(B, shape[i]); P.push.apply(P, [].concat(a, d, c, a, e, d)); }
			[[secs[0], -1], [secs[secs.length - 1], 1]].forEach(function (s) { for (var i = 1; i < n - 1; i++) [0, i, i + 1].forEach(function (q) { var S = s[0]; P.push(shape[q][0] * (S[1] + (1 - S[1]) * 0.3), S[1] < 1 ? 1.4 + (shape[q][1] - 1.4) * S[1] : shape[q][1], S[0]); }); }); G.setAttribute("position", new T.Float32BufferAttribute(P, 3)); b.add(G, { flat: true, color: body });
			[-1, 1].forEach(function (s) { b.add(new T.BoxGeometry(0.03, 0.95, 15.1 - (front ? 1 : 0)), { m: M(s * (w + 0.015), 2.02, front ? -0.5 : 0, 1), color: "#1c2329", glow: 0.95 }); b.add(new T.BoxGeometry(0.03, 0.16, 16.2 - (front ? 1.4 : 0)), { m: M(s * (w + 0.02), 1.2, front ? -0.65 : 0, 1), color: "#178f94" }); [-4.6, 0, 4.6].forEach(function (z) { b.add(new T.BoxGeometry(0.035, 2.05, 0.05), { m: M(s * (w + 0.03), 1.75, z - 0.75, 1), color: "#6f7a80" }); b.add(new T.BoxGeometry(0.035, 2.05, 0.05), { m: M(s * (w + 0.03), 1.75, z + 0.75, 1), color: "#6f7a80" }); b.add(new T.BoxGeometry(0.035, 2.05, 0.03), { m: M(s * (w + 0.03), 1.75, z, 1), color: "#6f7a80" }); b.add(new T.BoxGeometry(0.036, 0.95, 0.3), { m: M(s * (w + 0.02), 2.02, z + 1.1, 1), color: "#eef1f2" }); b.add(new T.BoxGeometry(0.036, 0.95, 0.3), { m: M(s * (w + 0.02), 2.02, z - 1.1, 1), color: "#eef1f2" }); }); });
			[-5.4, 5.4].forEach(function (z) { b.add(new T.BoxGeometry(2, 0.5, 2.6), { m: M(0, 0.28, z, 1), color: "#33383c" }); [-0.95, 0.95].forEach(function (d) { b.add(new T.CylinderGeometry(0.29, 0.29, 1.6, 12), { m: M(0, 0.29, z + d, 1, 1, 1, 0, 0, Math.PI / 2), color: "#4a4744" }); }); }); b.add(new T.BoxGeometry(1.7, 0.16, 5), { m: M(0, 3.48, -1, 1), color: "#c5cacc" });
			if (front) { b.add(new T.BoxGeometry(1.95, 1.15, 0.04), { m: M(0, 2.05, L / 2 + 0.012, 1), color: "#151b20", glow: 0.25 }); [-0.82, 0.82].forEach(function (x) { b.add(new T.BoxGeometry(0.34, 0.13, 0.05), { m: M(x, 1.0, L / 2 + 0.02, 1), color: "#fff9e8", glow: 2.2 }); }); b.add(new T.BoxGeometry(1.2, 0.2, 0.05), { m: M(0, 2.78, L / 2 - 0.02, 1), color: "#ffb84d", glow: 1.2 }); } return b.done();
		}
		var FR = 4, nCars = 12, head = null, midc = null, tm = new T.Matrix4(), tq = new T.Quaternion(), te = new T.Euler(0, 0, 0, "YXZ"), pa = {}, pb = {};
		function trains() { var mt = K.mat({ side: T.DoubleSide, vs: "attribute vec4 tint;varying vec3 vW,vN,vC;varying vec2 vU;varying float vD;void main(){vC=tint.rgb;vU=uv;vD=instanceColor.r;vec4 w=instanceMatrix*vec4(position,1.);vN=mat3(instanceMatrix)*normal;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}", fs: "varying vec3 vW,vN,vC;varying vec2 vU;varying float vD;" + LAMP + "void main(){vec3 n=normalize(vN);vec3 v=normalize(vW-uEye);if(dot(n,v)>0.)n=-n;vec3 c=mix(lit(vC,n,cloudShade(vW.xz)),indoor(vC,vW)*.9,vD);vec3 r=skyBase(normalize(reflect(v,n)+vec3(0.,.05,0.)));c+=r*(1.-vD)*(vU.y>.5&&vU.y<1.1?.32:.07);float on=max(uNight,vD);if(vU.y>0.)c+=(vU.y>2.?vec3(1.,.97,.9)*1.2:vU.y>1.1?vec3(1.,.55,.15)*.7:vec3(1.,.93,.78)*vU.y*(.55+.2*sin(vW.x*3.)*sin(vW.z*3.)))*max(on,vU.y>1.1?.6:0.);gl_FragColor=vec4(haze(c,vW),1.);" + K.END + "}" });
			head = new T.InstancedMesh(carGeo(true), mt, 8); midc = new T.InstancedMesh(carGeo(false), mt, 12); [head, midc].forEach(function (m) { m.frustumCulled = false; for (var i = 0; i < m.instanceMatrix.count; i++) m.setColorAt(i, new T.Color(0, 0, 0)); world.add(m); }); }
		/* one car with its middle at s on our track (side 0) or the other one (1); dir = 1 ahead, -1 back */
		function placeCar(m, i, s, other, dir) { W.at(R.clamp(s - 5.4, 1, W.len - 3), pa); W.at(R.clamp(s + 5.4, 1, W.len - 3), pb); var f = function (o) { var d = other ? o.opp : 0; return [o.x - Math.cos(o.psi) * d, o.y, o.z + Math.sin(o.psi) * d]; }, a = f(pa), b = f(pb), dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; te.set(-Math.atan2(dy, Math.hypot(dx, dz)) * dir, Math.atan2(dx * dir, dz * dir), 0); tq.setFromEuler(te); tm.compose(cp.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), tq, one); m.setMatrixAt(i, tm); m.instanceColor.setX(i, W.kind(s) === 2 ? 1 : 0); }
		var others = [], ow = 20;
		function traffic(dt, s) { ow -= dt; if (ow < 0 && others.length < 2) { ow = 45 + Math.random() * 50; others.push({ s: s + 1500, v: 19 }); } others = others.filter(function (o) { var st = null; W.st.forEach(function (q) { if (o.s > q.stop && (!st || q.stop > st.stop)) st = q; }); var want = 19, d = st ? o.s - (st.stop - 34) - 34 : 900; if (st && o.done !== st.i) { want = Math.min(19, Math.sqrt(Math.max(0, 1.4 * d))); if (d < 1.2 || want < 0.4) { o.v = 0; o.w = (o.w || 0) + dt; if (o.w > 18) { o.done = st.i; o.w = 0; } want = 0; } } o.v += R.clamp(want - o.v, -1.1 * dt, 0.9 * dt); o.s -= Math.max(0, o.v) * dt; return o.s > 80 && o.s > s - 900 && o.s < W.len - 80; }); }
		V.others = function () { return others; };
		function placeTrains(trip, hide) {
			var h = 0, m = 0, L = R.TRAIN.car, i; for (i = 0; i < 4; i++) { if (i === hide) continue; var s = trip.s - L / 2 - i * L; if (i === 0) placeCar(head, h++, s, false, 1); else if (i === 3) placeCar(head, h++, s, false, -1); else placeCar(midc, m++, s, false, 1); }
			others.forEach(function (o) { for (var i = 0; i < 4; i++) { var s = o.s + L / 2 + i * L; if (i === 0) placeCar(head, h++, s, true, -1); else if (i === 3) placeCar(head, h++, s, true, 1); else placeCar(midc, m++, s, true, 1); } }); head.count = h; midc.count = m; [head, midc].forEach(function (q) { q.instanceMatrix.needsUpdate = true; q.instanceColor.needsUpdate = true; });
		}

		/* ---- set up ---- */
		V.load = function (route) { W = route; V.gmat = null; makeGround(); mountains(); buildings(); roadMeshes(); piers(); portals(); skyBridge(); landmarks(); trains(); W.st.forEach(station); plants = new K.Scatter({ cell: 100, near: 90, far: 850, key: 21, types: plantSet(), mat: K.plantMat({ vary: 0.6 }), fill: fill }); plants.group.children.forEach(function (m) { m.frustumCulled = false; }); scene.add(plants.group); V.setLevel(V.level); V.ready = false; };
		V.setLevel = function (n) { V.level = n = Math.max(0, Math.min(4, n)); var q = LEVELS[n]; if (W) { if (V.cells !== q.cells) { makeGround(); V.ready = false; } else ground.o.split = q.split; if (plants) { plants.near = q.tn; plants.far = q.tf; } } K.cloudQ.value = q.cq; V.w = 0; V.size(); };
		V.size = function () { var w = Math.max(40, el.clientWidth), h = Math.max(40, el.clientHeight), dp = window.devicePixelRatio || 1, px = Math.min(dp, LEVELS[V.level].px); if (V.level === 0) px = Math.min(px, 0.7 * dp); if (w === V.w && h === V.h && px === V.px) return; V.w = w; V.h = h; V.px = px; ren.setPixelRatio(px); ren.setSize(w, h, false); cam.aspect = cam2.aspect = w / h; };
		V.setSky = function (o) { K.setSky(o); uRainy.value = o.rain ? 1 : 0; rain.visible = !!o.rain; cabin.light(K.U, K.sky, uDark.value); };
		var E = new T.Vector3(), Q = new T.Quaternion(), e1 = new T.Euler(0, 0, 0, "YXZ"), t0 = 0, roll = 0, dk = 0, o1 = {}, o2 = {}, sway = 0;
		/* where the eye is. cam: front, left, right (inside), follow, air (outside) */
		V.frame = function (dt, trip, o) {
			if (!W || !plants) return; V.size(); t0 += dt; U.uTime.value = t0; U.uWindS.value = 0.8; var s = trip.s, c = o.cam, ec = c === 'front' ? s - 1.75 : s - 24.6, inTun = W.kind(ec) === 2, yaw = o.yaw || 0, pit = o.pitch || 0; if (c === "follow" || c === "air") { if (W.kind(s) === 2 || W.kind(s - 34) === 2 || W.kind(s - 66) === 2) { c = "front"; inTun = W.kind(s - 1.75) === 2; } else inTun = false; } V.shown = c;
			/* the city is drawn in a tunnel too when a mouth is near: you see it through the opening (bored() keeps it out of the tunnel) */
				setTunnel(s); var city = !inTun || !tunNow || tunNow.mouths.some(function (q) { var d = q.s - ec; return c === "front" ? d > -70 && d < 300 : Math.abs(d) < 90; }); V.city = city;
				var inside = c === "front" || c === "left" || c === "right", fov, a = V.w / V.h, sh = o.steady ? 0 : Math.min(1, trip.v / 18), jit = sh * (0.004 * R.noise(t0 * 7, 1) + 0.0035 * R.noise(t0 * 13, 5)); roll += (R.clamp(-(trip.v * trip.v) * W.at(s - 8, o1).curv / 9.81 * 0.12, -0.03, 0.03) - roll) * (1 - Math.exp(-dt * 1.5));
			if (inside) {
				var es = c === "front" ? s - 1.75 : s - 24.6; W.at(es, o1); W.at(es + 4, o2); var side = c === "left" ? -1 : c === "right" ? 1 : 0, x = c === "front" ? 0 : side * 0.52, head2 = o1.psi + (c === "front" ? 0 : side < 0 ? Math.PI / 2 : -Math.PI / 2), gp = Math.atan2(o2.y - o1.y, 4), y = c === "front" ? 2.42 : 2.28; if (c === "front") { var ah = W.at(s + 14 + trip.v * 1.1, o2).psi - o1.psi; yaw += R.clamp(ah, -0.6, 0.6) * 0.32 * (o.still ? 0 : 1); }
				E.set(o1.x - Math.cos(o1.psi) * x, o1.y + y + jit, o1.z + Math.sin(o1.psi) * x); e1.set((c === "front" ? gp - 0.075 : -0.075) + pit, head2 + Math.PI + yaw, (c === "front" ? roll : 0) + jit * 0.4); fov = c === "front" ? 58 : 56;
			} else if (c === "follow") { W.at(s + 26, o1); W.at(s - 26, o2); var fd = o.side || 1; E.set(o1.x - Math.cos(o1.psi) * 13 * fd, o1.y + 5.2, o1.z + Math.sin(o1.psi) * 13 * fd); E.y = Math.max(E.y, W.H(E.x, E.z) + 3); var h2 = Math.atan2(o2.x - E.x, o2.z - E.z); e1.set(-0.09 + pit, h2 + Math.PI + yaw, 0); fov = 50; }
			else { W.at(s - 34, o1); var ang = o1.psi + 0.95 * Math.PI + yaw * 1.4 + Math.sin(t0 * 0.03) * 0.5, el2 = R.clamp(0.42 - pit * 1.2, 0.14, 1.3), rad = 118; E.set(o1.x + Math.sin(ang) * Math.cos(el2) * rad, o1.y + Math.sin(el2) * rad, o1.z + Math.cos(ang) * Math.cos(el2) * rad); E.y = Math.max(E.y, W.H(E.x, E.z) + 12); var hx = o1.x - E.x, hz = o1.z - E.z; e1.set(Math.atan2(o1.y + 3 - E.y, Math.hypot(hx, hz)), Math.atan2(hx, hz) + Math.PI, 0); fov = 48; }
			if (V.last && !inside && V.lastC === c && !o.cut) { E.lerp(V.last, Math.exp(-dt * 9)); } V.last = E.clone(); V.lastC = c;
			Q.setFromEuler(e1); if (a < 1.2) fov = Math.min(92, 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.6, 1.25 / a)) * 180 / Math.PI); cam.position.copy(E); cam.quaternion.copy(Q); cam.fov = cam2.fov = fov; cam.updateProjectionMatrix(); cam2.updateProjectionMatrix(); cam.updateMatrixWorld();
			U.uEye.value.copy(E); sea.position.set(E.x, 0, E.z); dk += ((inTun ? 1 : 0) - dk) * (1 - Math.exp(-dt * 3)); uDark.value = dk; if (V.baker) { var bx = 85200 - E.x, bz = 51500 - E.z, bl = Math.hypot(bx, bz); V.baker.position.set(E.x + bx / bl * 40000, E.y - 260, E.z + bz / bl * 40000); V.baker.scale.set(5600, 1130, 5600); V.baker.updateMatrix(); V.baker.visible = city; }
			var ms = V.ready ? (o.budget || 3) : 70, look = Math.min(500, trip.v * 14), q = LEVELS[V.level]; V.left = tracks(s, E.x, E.z, ms) + ground.update(E.x, E.y, E.z, ms); W.at(Math.min(W.len - 2, s + look * 0.5), o2); V.left += plants.update(o2.x, o2.z, ms * 0.8); if (V.left < 3) V.ready = true;
			for (var i = 0; i < chunks.length; i++) { var m = chunks[i], bs = m.geometry.boundingSphere; m.visible = city && (m.userData.tall || Math.hypot(bs.center.x - E.x, bs.center.z - E.z) - bs.radius < q.bf); }
			stations.forEach(function (g) { g.visible = Math.abs(g.userData.s - s) < 1500; g.children[g.children.length - 1].visible = Math.abs(g.userData.s - s) < 260; }); plants.group.visible = ground.group.visible = city; rain.visible = uRainy.value > 0 && !inTun;
			if (dt > 0) { traffic(dt, s); life.update(dt, E, s, lifeN(o, city, trip)); } placeTrains(trip, c === "front" ? 0 : inside ? 1 : -1);
			ren.info.reset(); ren.clear(); ren.render(scene, cam);
			if (inside && o.frame !== false) { ren.clearDepth(); cam2.position.set(0, 0, 0); e1.set(pit - 0.075, yaw, 0); if (c === "front" && !o.still) e1.y -= yaw - (o.yaw || 0); cam2.quaternion.setFromEuler(e1); cam2.updateMatrixWorld(); cabin.pose(c, trip, dk, a, uRainy.value * (1 - dk), t0, o.screen); ren.render(close, cam2); }
			V.calls = ren.info.render.calls; V.tris = ren.info.render.triangles;
		};
		var mid = {}; function lifeN(o, city, trip) { var q = LEVELS[V.level], k = o.life === undefined ? 1 : o.life; return { cars: Math.round(q.cars * k), folk: Math.round(q.folk * k), hover: o.hover ? q.hov : 0, show: city, mid: V.shown === "front" ? W.at(Math.min(W.len - 2, trip.s + 150), mid) : V.shown === "air" ? W.at(trip.s - 34, mid) : null }; }
		V.life = function () { return life; };
		V.photo = function (trip, o) { V.frame(0, trip, o); return ren.domElement.toDataURL("image/jpeg", 0.93); };
		return V;
	};

	/* ---- inside: the frame of the front window with a small desk, or a side window. The eye is at 0, looking along -z ---- */
	function makeCabin(T) {
		var root = new T.Group(), front = new T.Group(), side = new T.Group(), amb = new T.HemisphereLight("#ffffff", "#8a8a86", 2), sun = new T.DirectionalLight("#fff", 1); root.add(front, side, amb, sun, sun.target);
		var mt = function (c, r, m) { return new T.MeshStandardMaterial({ color: c, roughness: r === undefined ? 0.7 : r, metalness: m || 0, side: T.DoubleSide }); }, wall = mt("#cfd2cf", 0.75), dark = mt("#23282c", 0.7), teal = mt("#177f85", 0.6), steel = mt("#aeb4b8", 0.3, 0.7), seat = mt("#27506b", 0.95), desk = mt("#3a4146", 0.6);
		function hole(w, h, W, H, r, cx, cy) { var s = new T.Shape(); s.moveTo(-W, -H); s.lineTo(W, -H); s.lineTo(W, H); s.lineTo(-W, H); s.closePath(); (Array.isArray(cx) ? cx : [cx || 0]).forEach(function (x) { var p = new T.Path(), y = cy || 0; p.moveTo(x - w + r, y - h); p.lineTo(x + w - r, y - h); p.quadraticCurveTo(x + w, y - h, x + w, y - h + r); p.lineTo(x + w, y + h - r); p.quadraticCurveTo(x + w, y + h, x + w - r, y + h); p.lineTo(x - w + r, y + h); p.quadraticCurveTo(x - w, y + h, x - w, y + h - r); p.lineTo(x - w, y - h + r); p.quadraticCurveTo(x - w, y - h, x - w + r, y - h); s.holes.push(p); }); return s; }
		function frame(par, w, h, r, z, cx, cy, d) { var g = new T.ExtrudeGeometry(hole(w, h, 4.2, 2.6, r, cx, cy), { depth: d || 0.1, bevelEnabled: false, curveSegments: 10 }), m = new T.Mesh(g, wall); m.position.z = z; par.add(m); (Array.isArray(cx) ? cx : [cx || 0]).forEach(function (x) { var o = new T.Shape(), H = hole(w - 0.022, h - 0.022, w + 0.012, h + 0.012, r); var k = new T.Mesh(new T.ExtrudeGeometry(H, { depth: 0.02, bevelEnabled: false, curveSegments: 10 }), dark); k.position.set(x, cy || 0, z + (d || 0.1)); par.add(k); }); return m; }
		function box(par, w, h, d, x, y, z, m, rx) { var q = new T.Mesh(new T.BoxGeometry(w, h, d), m); q.position.set(x, y, z); if (rx) q.rotation.x = rx; par.add(q); return q; }
		// front: wide window, desk below it, a rail to hold
		frame(front, 1.12, 0.66, 0.16, -1.42, 0, 0.06, 0.12); box(front, 2.9, 0.06, 0.62, 0, -0.74, -1.12, desk, 0.12); box(front, 2.9, 0.5, 0.05, 0, -1.02, -0.84, wall); box(front, 2.9, 0.018, 0.02, 0, -0.705, -0.83, teal); [-1.3, 1.3].forEach(function (x) { box(front, 0.05, 3, 1.6, x, 0, -0.7, wall); });
		var scr = document.createElement("canvas"); scr.width = 384; scr.height = 192; var tex = new T.CanvasTexture(scr); tex.colorSpace = T.SRGBColorSpace; var sm = new T.Mesh(new T.PlaneGeometry(0.4, 0.2), new T.MeshBasicMaterial({ map: tex, toneMapped: false })); sm.position.set(-0.88, -0.6, -1.12); sm.rotation.set(-0.5, 0.42, 0, 'YXZ'); front.add(sm); var hs = new T.Mesh(new T.BoxGeometry(0.43, 0.23, 0.02), dark); hs.position.set(-0.885, -0.605, -1.133); hs.rotation.copy(sm.rotation); front.add(hs);
		var lev = new T.Group(); lev.position.set(0.92, -0.70, -1.0); front.add(lev); var st = new T.Mesh(new T.CylinderGeometry(0.012, 0.014, 0.13, 10), steel); st.position.y = 0.065; lev.add(st); var kn = new T.Mesh(new T.SphereGeometry(0.03, 14, 10), dark); kn.position.y = 0.14; lev.add(kn); box(front, 0.09, 0.02, 0.2, 0.92, -0.70, -1.0, dark, 0.12);
		// side: one large window, parts of the next ones, seat backs under it
		frame(side, 0.86, 0.5, 0.12, -0.86, [-1.92, 0, 1.92], 0.03, 0.07); box(side, 9, 0.025, 0.06, 0, -0.52, -0.77, steel); [-1.05, 0, 1.05].forEach(function (x) { var b = box(side, 0.94, 0.5, 0.09, x, -0.86, -0.68, seat, -0.12); var t = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.94, 12), seat); t.rotation.z = Math.PI / 2; t.position.set(x, -0.61, -0.71); side.add(t); }); var pole = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 4, 14), steel); pole.position.set(0.96, 0, -0.62); side.add(pole);
		// drops on the glass
		var dm = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, k: { value: 0 }, sp: { value: 0 } }, vertexShader: "varying vec2 vU;void main(){vU=position.xy;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}", fragmentShader: "varying vec2 vU;uniform float t,k,sp;float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}void main(){float a=0.,l=0.;for(int i=0;i<3;i++){float z=11.+float(i)*9.;vec2 p=vU*z;p.y+=t*(.04+.10*sp)*z*(i==0?1.:.12)*(.6+h(vec2(floor(p.x),4.)));vec2 c=floor(p),f=fract(p)-.5;float r=h(c+float(i)*7.);if(r>.62){vec2 o=(vec2(h(c+1.3),h(c+5.1))-.5)*.6;vec2 q=f-o;float s=.05+.13*(r-.62)*2.;q.y*=i==0?.55:.85;float d=length(q);float e=smoothstep(s,s*.7,d);a=max(a,e*.5);l=max(l,smoothstep(s*.5,0.,length(q-vec2(-s*.3,s*.35)))*e);}}gl_FragColor=vec4(mix(vec3(.30,.35,.38),vec3(1.),l),a*k*(.45+l));}" }), gl = new T.Mesh(new T.PlaneGeometry(5, 2.4), dm); gl.position.z = -1.5; root.add(gl);
		var lx = 0, last = ""; return {
			root: root, light: function (U, sky) { this.U = U; this.sky = sky; }, pose: function (c, trip, dk, asp, wet, t, screen) {
				var isF = c === "front"; front.visible = isF && asp > 0.95; side.visible = !isF && asp > 0.95; sm.visible = hs.visible = !!screen; gl.position.z = isF ? -1.5 : -0.93; gl.visible = wet > 0.02; dm.uniforms.t.value = t; dm.uniforms.k.value = wet; dm.uniforms.sp.value = Math.min(1, trip.v / 20); var U = this.U, night = Math.max(dk, this.sky.night); if (U) { amb.color.copy(U.uAmbS.value).lerp(new T.Color("#ffe9c8"), night * 0.8); amb.intensity = 1.15 * (1 - night) + 0.95 * night; sun.color.copy(U.uSunCol.value); sun.intensity = 0.32 * (1 - dk); sun.position.set(0.3, 1, 0.6); }
				lx += ((trip.lever || 0) * -0.5 - lx) * 0.2; lev.rotation.x = lx; var k = Math.round(trip.v * 3.6) + "|" + (trip.lim || 0) + "|" + (trip.txt || "") + "|" + Math.round((trip.lever || 0) * 10); if (k !== last && front.visible) { last = k; var g = scr.getContext("2d"); g.fillStyle = "#0d1b20"; g.fillRect(0, 0, 384, 192); g.fillStyle = "#eafff9"; g.textAlign = "center"; g.font = "bold 92px Arial"; g.fillText(trip.disp || "0", 130, 104); g.font = "bold 24px Arial"; g.fillStyle = "#a7d8cf"; g.fillText(trip.unit || "km/h", 130, 138); g.fillText("limit " + (trip.lim || ""), 130, 170); g.fillStyle = "#24424a"; g.fillRect(268, 20, 44, 152); var v = trip.lever || 0; g.fillStyle = v >= 0 ? "#4fd1a5" : "#ffb454"; g.fillRect(268, v >= 0 ? 96 - v * 76 : 96, 44, Math.abs(v) * 76); g.fillStyle = "#eafff9"; g.fillRect(260, 94, 60, 4); tex.needsUpdate = true; }
			}
		};
	}
})();

/* MES Vancouver Train Ride, the page: riding, driving, announcements, sounds, options. lib.js = MESTrain, view3d.js = TrainView, ../ride-kit/scene.js = MESRideKit. */
(function () {
	"use strict";
	var R = window.MESTrain, calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
	var K = window.MESSport.kit("vt", "mes-vancouver-train:v1", { hour: 10, wx: "clear", mode: "auto", cam: "front", vol: 0.8, voice: true, shud: true, notes: true, mph: false, frame: true, steady: calm, q: "auto", snd: true, lv: -1, life: "1", hover: false }); if (!K) return;
	var S = K.S, $ = K.$, stage = $("stage"), V = null, W = null, t = null, SND = new window.MESRideKit.Sound(), going = false, speed = 1, look = { y: 0, p: 0, ty: 0, tp: 0, t: 0 }, keys = {}, drag = null, lever = 0, em = false, go = false, gov = null, hour = S.hour, ride = 0, start = 0, pad = null, CAMS = ["front", "left", "right", "follow", "air"];
	(function () { var q = new URLSearchParams(location.search), h = parseFloat(q.get("t")), i = parseInt(q.get("s"), 10); if (h >= 0 && h < 24) hour = S.hour = h; if (["clear", "clouds", "mist", "rain"].indexOf(q.get("w")) >= 0) S.wx = q.get("w"); if (CAMS.indexOf(q.get("v")) >= 0) S.cam = q.get("v"); if (i > 0 && i < 15) start = i; if (q.get("hover") === "1") S.hover = true; if (q.get("mode") === "drive" || q.get("mode") === "auto") S.mode = q.get("mode"); })();
	if (CAMS.indexOf(S.cam) < 0) S.cam = "front";

	function clock(h) { var m = Math.round(h * 60) % 1440, H = Math.floor(m / 60), M = m % 60; return ((H + 11) % 12 + 1) + ":" + (M < 10 ? "0" : "") + M + (H < 12 ? " am" : " pm"); }
	function dist(m) { m = Math.max(0, m); if (S.mph) return m < 400 ? Math.round(m * 3.28084 / 10) * 10 + " ft" : (m / 1609.34).toFixed(1) + " mi"; return m < 950 ? (m < 100 ? Math.round(m) : Math.round(m / 10) * 10) + " m" : (m / 1000).toFixed(1) + " km"; }
	function spd(v) { return Math.round(v * (S.mph ? 2.23694 : 3.6)); }
	var hintT = 0; function hint(x, sec) { $("hint").textContent = x || ""; clearTimeout(hintT); if (x) hintT = setTimeout(function () { $("hint").textContent = ""; }, (sec || 5) * 1000); }

	/* ---- announcements: our own words, the device's own voice, two soft tones made here ---- */
	var sayT = 0; function say(html, speak, sec) { $("say").innerHTML = html; clearTimeout(sayT); sayT = setTimeout(function () { $("say").innerHTML = ""; }, (sec || 7) * 1000); if (speak && S.voice && S.snd !== false && going && window.speechSynthesis) { try { speechSynthesis.cancel(); var u = new SpeechSynthesisUtterance(speak), v = speechSynthesis.getVoices().filter(function (x) { return /^en[-_](CA|US|GB)/.test(x.lang); }); u.lang = "en-CA"; if (v.length) u.voice = v.filter(function (x) { return /en[-_]CA/.test(x.lang); })[0] || v[0]; u.rate = 0.98; u.volume = Math.min(1, S.vol + 0.1); speechSynthesis.speak(u); } catch (e) { /* no voice here */ } } }
	function spoken(n) { return n.replace("–", ", ").replace("22nd", "Twenty-second").replace("29th", "Twenty-ninth"); }
	function gong() { SND.tone(587, 586, 0.9, 0.07, "sine", 0, 0.02); SND.tone(440, 439, 1.3, 0.07, "sine", 0.28, 0.02); }
	function sideWord(q) { return q.side < 0 ? "left" : "right"; }
	function events() {
		while (t.ev.length) { var e = t.ev.shift(), q = e.st;
			if (e.k === "closing") { SND.tone(980, 975, 0.16, 0.05, "triangle", 0, 0.01); SND.tone(980, 975, 0.16, 0.05, "triangle", 0.24, 0.01); SND.tone(980, 975, 0.16, 0.05, "triangle", 0.48, 0.01); SND.puff(700, 0.7, 1.6, 0.10 * S.vol, 0.5); say("The doors are closing.", "", 3); }
			else if (e.k === "depart") { SND.puff(260, 0.7, 0.25, 0.3 * S.vol); if (S.notes && q.note) say(K.esc(q.note), "", 8); if (t.mode === "drive") hint(K.TOUCH ? "Slide the lever up for power." : "Hold ↑ for power, ↓ to brake.", 6); }
			else if (e.k === "near") { gong(); say("Next stop: <b>" + K.esc(q.name) + "</b>. Doors open on the " + sideWord(q) + "." + (q.i === W.st.length - 1 ? " This is the end of the ride." : ""), "Next stop: " + spoken(q.name) + ". Doors open on the " + sideWord(q) + ".", 8); }
			else if (e.k === "arrive") { lever = 0; go = false; SND.puff(900, 0.6, 1.4, 0.10 * S.vol); say("<b>" + K.esc(q.name) + "</b>" + (t.mode === "drive" ? "<br>" + R.grade(e.err) + ": " + Math.abs(e.err * (S.mph ? 3.28084 : 100)).toFixed(S.mph ? 1 : 0) + (S.mph ? " ft " : " cm ") + (e.err < 0 ? "before" : "past") + " the mark" : ""), spoken(q.name) + ".", 7); log(); if (e.end) setTimeout(finish, 2600); }
			else if (e.k === "short") hint("Too early: " + dist(e.d) + " to the mark. Give a little power.", 7); else if (e.k === "guard") hint("Too fast. The train brakes by itself.", 5);
			else if (e.k === "missed") { say("You passed <b>" + K.esc(q.name) + "</b>. On to the next stop.", "", 6); log(); if (e.end) finish(); }
		}
	}
	function log() { if (!t.log.length) return; $("log").innerHTML = '<div style="overflow-x:auto"><table class="vt-log"><thead><tr><th>Stop</th><th>Your time</th><th>Timetable</th><th>From the mark</th></tr></thead><tbody>' + t.log.map(function (l) { var q = W.st[l.i]; return "<tr><td>" + K.esc(q.name) + "</td><td>" + R.fmt(l.t) + "</td><td>" + R.fmt(q.t) + "</td><td>" + (l.miss ? "passed" : Math.round(Math.abs(l.err) * 100) + " cm" + (l.me ? " (" + R.grade(l.err) + ")" : "")) + "</td></tr>"; }).join("") + "</tbody></table></div>"; }
	function finish() { var me = t.log.filter(function (l) { return l.me; }), good = me.filter(function (l) { return !l.miss; }), avg = good.reduce(function (a, l) { return a + Math.abs(l.err); }, 0) / (good.length || 1); K.banner('<div class="sp-bigt">Stadium–Chinatown</div><div>You are downtown. The arena is next door.</div>' + (me.length ? "<small>You stopped at " + good.length + " of " + me.length + " stations" + (good.length ? ", " + Math.round(avg * 100) + " cm from the mark on average" : "") + ".</small>" : ""), [{ t: "↻ Ride again", fn: function () { fadeTo(function () { place(0); K.hideBanner(); }); } }, { t: "Stay here", fn: function () { K.hideBanner(); } }]); }

	/* ---- options ---- */
	function setSky() { var w = S.wx; V.setSky({ hour: hour, cover: w === "clear" ? 0.2 : w === "clouds" ? 0.55 : w === "mist" ? 0.45 : 0.95, mist: w === "mist" ? 0.62 : w === "rain" ? 0.24 : 0, rain: w === "rain", far: 34000, az: [1.65, -1.65] }); $("hourv").textContent = clock(hour); }
	function pressed(id, v) { [].forEach.call($(id).querySelectorAll("[data-v]"), function (x) { x.setAttribute("aria-pressed", String(x.getAttribute("data-v") === String(v))); }); }
	function sync() { pressed("wx", S.wx); pressed("cam", S.cam); pressed("life", S.life); $("hover").setAttribute("aria-pressed", String(!!S.hover)); $("hovo").checked = !!S.hover; $("hour").value = hour; $("hourv").textContent = clock(hour); var me = S.mode === "drive"; $("modeb").textContent = me ? "🎛 I drive" : "🚈 Just ride"; $("modeb").setAttribute("aria-label", me ? "You drive. Press to let the train drive itself." : "The train drives itself. Press to drive."); $("drive").hidden = !(me && going); stage.classList.toggle("is-driving", me && going); $("hud").hidden = !S.shud; $("un").textContent = S.mph ? "mph" : "km/h"; $("speed").textContent = speed + "× time"; $("st").value = t ? t.at : 0; }
	$("wx").addEventListener("click", function (e) { var x = e.target.closest("[data-v]"); if (!x) return; S.wx = x.getAttribute("data-v"); K.save(); sync(); setSky(); });
	$("life").addEventListener("click", function (e) { var x = e.target.closest("[data-v]"); if (!x) return; S.life = x.getAttribute("data-v"); K.save(); sync(); });
	function hover(on) { S.hover = on; K.save(); sync(); if (going) hint(on ? "Hover cars on. They fly next to the line and over the streets." : "Hover cars off.", 4); } $("hover").addEventListener("click", function () { hover(!S.hover); }); $("hovo").addEventListener("change", function () { hover(this.checked); });
	$("cam").addEventListener("click", function (e) { var x = e.target.closest("[data-v]"); if (x) view(x.getAttribute("data-v")); });
	$("hour").addEventListener("input", function () { hour = S.hour = +this.value; K.save(); setSky(); }); $("hq").addEventListener("click", function (e) { var x = e.target.closest("[data-h]"); if (!x) return; hour = S.hour = +x.getAttribute("data-h"); K.save(); setSky(); sync(); });
	["voice", "shud", "notes", "mph", "frame", "steady"].forEach(function (k) { K.chk(k, k, function () { sync(); if (k === "voice" && !S.voice && window.speechSynthesis) speechSynthesis.cancel(); }); }); $("vol").value = S.vol; $("vol").addEventListener("input", function () { S.vol = +this.value; K.save(); }); K.sel("q", "q", function () { gov = null; quality(); });
	function options(on) { var o = $("opt"); o.hidden = !on; $("gear").setAttribute("aria-expanded", String(on)); if (on) $("optx").focus({ preventScroll: true }); else if (o.contains(document.activeElement)) $("gear").focus({ preventScroll: true }); wake(); }
	$("gear").addEventListener("click", function () { options($("opt").hidden); }); $("optx").addEventListener("click", function () { options(false); }); $("st").addEventListener("change", function () { var i = +this.value; jump(i); options(false); });
	$("modeb").addEventListener("click", function () { mode(S.mode === "drive" ? "auto" : "drive"); }); $("speed").addEventListener("click", faster); $("new").addEventListener("click", function () { jump(0); }); $("photo").addEventListener("click", photo);
	$("link").addEventListener("click", function () { K.copy(location.origin + location.pathname + "?s=" + t.at + "&v=" + S.cam + "&t=" + Math.round(hour * 10) / 10 + "&w=" + S.wx + (S.hover ? "&hover=1" : ""), "Link copied. It opens at " + W.st[t.at].name + "."); });
	function view(c) { S.cam = c; K.save(); look.ty = look.tp = look.y = look.p = 0; sync(); }
	function faster() { speed = speed === 1 ? 2 : speed === 2 ? 4 : 1; sync(); }
	function mode(m) { S.mode = m; K.save(); if (t) { t.mode = m; t.guard = false; if (m === "auto" && t.state === "doors") t.wait = Math.min(t.wait, 5); } lever = 0; em = false; if (m === "drive") speed = 1; sync(); if (going) hint(m === "auto" ? "The train drives itself. Drag to look around." : t.state === "doors" ? "Close the doors, then give power." : K.TOUCH ? "Lever up: power. Lever down: brake." : "↑ power, ↓ brake. Stop at the mark.", 6); }
	function place(i) { t = R.trip(W, i, S.mode); lever = 0; em = go = false; look.y = look.p = look.ty = look.tp = 0; if (V) V.ready = false; sync(); $("say").innerHTML = ""; }
	function fadeTo(fn) { $("fade").classList.add("is-on"); setTimeout(function () { fn(); setTimeout(function () { $("fade").classList.remove("is-on"); }, 350); }, 700); }
	function jump(i) { if (i === W.st.length - 1) i--; fadeTo(function () { place(i); K.hideBanner(); if (!going) begin(S.mode); say("<b>" + K.esc(W.st[i].name) + "</b>", "", 4); }); }
	function photo() { if (!V) return; var a = document.createElement("a"); a.href = V.photo(t, viewOpts()); a.download = "mes-vancouver-train-ride.jpg"; document.body.appendChild(a); a.click(); a.remove(); SND.puff(2600, 0.8, 0.05, 0.2); K.toast("Picture saved."); }

	/* ---- sound: wheels, motor, air, doors; nothing is recorded ---- */
	function soundOn() { if (S.snd !== false && SND.start()) SND.volume(0.9); }
	$("snd").textContent = S.snd !== false ? "🔊" : "🔇"; $("snd").addEventListener("click", function () { S.snd = S.snd === false; K.save(); $("snd").textContent = S.snd ? "🔊" : "🔇"; if (S.snd) soundOn(); else { SND.stop(); if (window.speechSynthesis) speechSynthesis.cancel(); } });
	var joint = 0;
	function sounds(dt) {
		if (!SND.on) return; var v = t.v, k = S.vol, out = S.cam === "follow" || S.cam === "air", tun = W.kind(t.s) === 2, f = Math.min(1, v / 22), cv = Math.abs(W.at(t.s - 20, {}).curv), a = Math.abs(t.a), far = S.cam === "air" ? 0.45 : 1; k *= far;
		SND.loop("roll", k * (0.05 + 0.30 * f) * (v > 0.1 ? 1 : 0) * (tun ? 1.7 : 1), 130 + v * 16, "lowpass", 0.5, "brown"); SND.loop("hiss", k * 0.055 * f * f * (tun ? 2.1 : 1) * (out ? 1.5 : 1), 900 + v * 55, "bandpass", 0.6); SND.loop("vent", out ? 0 : k * 0.016, 420, "bandpass", 0.8, "", 0.5);
		SND.hum("mot", k * 0.020 * Math.min(1, a * 1.3) * (v > 0.2 ? 1 : 0), 110 + v * 21, "sawtooth", 700); SND.hum("mot2", k * 0.012 * Math.min(1, a * 1.3) * (v > 0.2 ? 1 : 0), 331 + v * 47, "triangle", 1800); SND.loop("flange", k * Math.max(0, Math.min(1, (cv - 0.004) * 220)) * f * 0.028, 2700 + 300 * Math.sin(ride * 3), "bandpass", 14); SND.loop("rain", S.wx === "rain" && !tun ? k * (out ? 0.07 : 0.035) : 0, out ? 5000 : 2400, out ? "highpass" : "bandpass", 0.4, "", 0.8);
		joint -= v * dt; if (joint < 0 && v > 1) { joint = 24 + Math.random() * 14; [0, 2.1].forEach(function (m) { SND.puff(170, 1.4, 0.07, k * 0.30 * f, m / v, "lowpass"); }); }
	}

	/* ---- keys, lever, finger, controller ---- */
	K.keys(function (e, k) {
		if (e.target.closest && e.target.closest("button") && (k === " " || k === "Enter")) return; if (e.target.type === "range" && /^Arrow/.test(k)) return; if (k === "Escape" && !$("opt").hidden) { options(false); e.preventDefault(); e.stopImmediatePropagation(); return; } wake();
		var nm = { ArrowUp: "u", w: "u", ArrowDown: "x", s: "x" }[k]; if (nm) { if (!going) return; e.preventDefault(); if (S.mode !== "drive") { if (!e.repeat) hint("Press R to drive the train yourself.", 4); return; } keys[nm] = true; return; }
		if (e.repeat) return; if (k >= "1" && k <= "5") view(CAMS[+k - 1]); else if (k === " ") { e.preventDefault(); lever = 0; em = false; } else if (k === "Enter") { if (going && S.mode === "drive") doors(); } else if (k === "x") { em = !em; if (em) hint("Emergency brake. Press Space to release it.", 5); } else if (k === "r") mode(S.mode === "drive" ? "auto" : "drive"); else if (k === "f") faster(); else if (k === "o") options($("opt").hidden); else if (k === "p") photo(); else if (k === "n") jump(0); else if (k === "h") hover(!S.hover); else if (k === "m") $("snd").click(); else return; e.stopPropagation();
	});
	document.addEventListener("keyup", function (e) { var k = e.key.length === 1 ? e.key.toLowerCase() : e.key, nm = { ArrowUp: "u", w: "u", ArrowDown: "x", s: "x" }[k]; if (nm) keys[nm] = false; }); window.addEventListener("blur", function () { keys = {}; });
	function doors() { if (t.state === "doors" && !t.end) go = true; } $("go").addEventListener("click", doors);
	var lv = $("lev"), lon = false; function setLev(e) { var b = lv.getBoundingClientRect(), y = R.clamp(1 - (e.clientY - b.top - 17) / (b.height - 34), 0, 1) * 2 - 1; lever = Math.abs(y) < 0.09 ? 0 : y; em = false; }
	lv.addEventListener("pointerdown", function (e) { e.preventDefault(); lon = true; lv.focus({ preventScroll: true }); try { lv.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } setLev(e); wake(); }); lv.addEventListener("pointermove", function (e) { if (lon) { setLev(e); wake(); } }); ["pointerup", "pointercancel"].forEach(function (n) { lv.addEventListener(n, function () { lon = false; }); });
	var box = $("3d"); box.addEventListener("pointerdown", function (e) { wake(); if (!$("opt").hidden) { options(false); return; } drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { box.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } stage.classList.add("is-drag"); });
	box.addEventListener("pointermove", function (e) { wake(); if (!drag || drag.id !== e.pointerId) return; var air = S.cam === "air", m = air ? 9 : 1.9; look.ty = R.clamp(look.ty + (e.clientX - drag.x) * 0.0042, -m, m); look.tp = R.clamp(look.tp + (e.clientY - drag.y) * 0.0032 * (air ? -1 : 1), -0.75, 0.75); look.t = ride; drag.x = e.clientX; drag.y = e.clientY; }); ["pointerup", "pointercancel"].forEach(function (n) { box.addEventListener(n, function (e) { if (drag && drag.id === e.pointerId) { drag = null; stage.classList.remove("is-drag"); look.t = ride; } }); });
	function gamepad() { pad = null; if (!navigator.getGamepads) return; var l = navigator.getGamepads(); for (var i = 0; i < l.length; i++) if (l[i] && l[i].connected && l[i].axes.length >= 2) { pad = l[i]; break; } if (!pad) return; var B = pad.buttons, z = function (v) { return Math.abs(v || 0) < 0.15 ? 0 : v; }, rx = z(pad.axes[2]), ry = z(pad.axes[3]); if (rx || ry) { look.ty = R.clamp(look.ty - rx * 0.04, -1.9, 1.9); look.tp = R.clamp(look.tp - ry * 0.025, -0.75, 0.75); look.t = ride; } if (S.mode === "drive" && going) { var p = (B[7] ? B[7].value : 0) - (B[6] ? B[6].value : 0); if (Math.abs(p) > 0.05 || gamepad.on) { lever = Math.abs(p) > 0.05 ? p : 0; gamepad.on = Math.abs(p) > 0.05; } } var a = B[0] && B[0].pressed; if (a && !gamepad.a) { if (!going) begin(S.mode); else doors(); } gamepad.a = a; }
	var idle = 0; function wake() { idle = 0; stage.classList.remove("is-calm"); $("view").classList.remove("is-calm"); } $("view").addEventListener("pointermove", wake); stage.addEventListener("focusin", wake);

	/* ---- the loop ---- */
	function viewOpts() { return { cam: S.cam, yaw: look.y, pitch: look.p, steady: S.steady, still: S.steady, screen: !S.shud && S.mode !== "drive", frame: S.frame, life: +S.life, hover: S.hover, budget: speed > 1 ? 5 : 3 }; }
	function step(dt) {
		if (S.mode === "drive") { if (keys.u) lever = Math.min(1, Math.max(lever, 0) + dt * 1.5); else if (keys.x) lever = Math.max(-1, Math.min(lever, 0) - dt * 1.8); }
		var n = Math.ceil(dt * speed / 0.034), h = dt * speed / n; for (var i = 0; i < n; i++) { R.tick(t, W, h, { lever: lever, em: em, go: go }); if (t.state !== "doors") go = false; }
	}
	var hudT = 0;
	function hud() {
		var q = W.st[t.next], here = W.st[t.at], d = q.stop - t.s, lim = W.limit(t.s), run = t.state === "run"; $("next").textContent = run ? "Next: " + q.name : t.end ? here.name + ", end of the ride" : here.name; var eta = run ? R.eta(t, W) : null; $("info").textContent = run ? dist(d) + (eta !== null ? ", " + (eta < 55 ? "about " + Math.max(5, Math.round(eta / 5) * 5) + " s" : "about " + Math.round(eta / 60) + " min") : "") + " · " + spd(t.v) + (S.mph ? " mph" : " km/h") : t.end ? "" : t.state === "closing" ? "Doors closing" : S.mode === "drive" ? "Doors open. Next: " + q.name : "Leaves in " + Math.max(0, Math.ceil(t.wait)) + " s · next " + q.name;
		$("status").textContent = run ? "Next stop " + q.name + ", " + dist(d) + ", " + spd(t.v) + (S.mph ? " mph" : " km/h") : "At " + here.name; line.fill.style.width = line.pos(t.s) + "%"; line.b.forEach(function (b, i) { b.classList.toggle("is-next", i === (run ? t.next : t.at)); });
		if (S.mode === "drive") { $("kmh").textContent = spd(t.v); $("lim").textContent = "limit " + spd(lim); $("kmh").parentNode.classList.toggle("is-over", t.v > lim + 0.4); $("knob").style.top = 17 + (1 - lever) / 2 * (lv.clientHeight - 34) + "px"; lv.setAttribute("aria-valuenow", Math.round(lever * 100)); $("go").disabled = t.state !== "doors" || t.end; $("go").textContent = t.state === "doors" ? "Close doors" : t.state === "closing" ? "Closing…" : "Doors shut"; var near = run && d < 260 && d > -40; $("mark").hidden = !near; if (near) { $("md").textContent = Math.abs(d) < 10 ? (S.mph ? (d * 3.28084).toFixed(1) + " ft" : d.toFixed(1) + " m") : dist(d); $("mi").style.top = (83 - (d > 0 ? 83 * Math.pow(d / 260, 0.45) : -17 * Math.min(1, -d / 20))) + "%"; } } else $("mark").hidden = true;
		if (!$("opt").hidden) $("qn").textContent = "Now: " + ["lowest", "low", "medium", "high", "highest"][V.level] + ", " + Math.round(1000 / (gov ? gov.ms : 16)) + " pictures a second";
	}
	function tick(dt) {
		ride += dt; gamepad(); if (going) { step(dt); events(); }
		if (!drag && S.cam !== "air" && ride - look.t > (t.v < 0.5 ? 20 : 6)) { look.ty *= 1 - Math.min(1, dt * 0.8); look.tp *= 1 - Math.min(1, dt * 0.8); } var kk = 1 - Math.exp(-dt * 9); look.y += (look.ty - look.y) * kk; look.p += (look.tp - look.p) * kk;
		t.disp = String(spd(t.v)); t.unit = S.mph ? "mph" : "km/h"; t.lim = spd(W.limit(t.s)); V.frame(dt, t, viewOpts()); if (V.ready && !$("load").hidden) $("load").hidden = true; sounds(dt); idle += dt; hudT -= dt; if (hudT < 0) { hudT = S.mode === "drive" ? 0.05 : 0.2; hud(); }
		if (idle > 4 && going && S.mode !== "drive" && $("opt").hidden && $("banner").hidden && !stage.classList.contains("is-calm") && !(stage.contains(document.activeElement) && document.activeElement.matches(":focus-visible"))) { stage.classList.add("is-calm"); $("view").classList.add("is-calm"); }
	}
	function quality() { if (S.q !== "auto") { V.setLevel(+S.q); return; } var s = S.lv >= 0 ? S.lv : K.TOUCH ? 1 : 3; gov = R.governor(s, K.TOUCH ? 3 : 4); V.setLevel(s); }
	var last = 0, running = false, vis = true;
	function kick() { if (running || !V || !t) return; running = true; last = 0; requestAnimationFrame(function lp(now) { if (document.hidden || !vis) { running = false; SND.volume(0); return; } var dt = last ? (now - last) / 1000 : 1 / 60; last = now; if (SND.on && SND.vol === 0) SND.volume(0.9); if (S.q === "auto" && V.ready && gov && gov.add(dt)) { V.setLevel(gov.level); S.lv = gov.level; K.save(); } tick(Math.min(0.1, dt)); requestAnimationFrame(lp); }); }
	function begin(m) { going = true; S.mode = m; K.save(); K.hideBanner(); soundOn(); t.mode = m; if (m === "auto") t.wait = Math.min(t.wait, 6); mode(m); idle = 0; var q = W.st[t.next]; gong(); say("Welcome aboard. Next stop: <b>" + K.esc(q.name) + "</b>.", "Welcome aboard. Next stop: " + spoken(q.name) + ".", 6); }
	function hello() { K.banner('<div class="sp-bigt">Surrey to downtown Vancouver</div><div>' + (start ? "From " + K.esc(W.st[start].name) + "." : "15 stops, one big bridge, mountains ahead.") + "</div><small>Not an official TransLink product.</small>", [{ t: "🚈 Just ride", fn: function () { begin("auto"); } }, { t: "🎛 I drive", fn: function () { begin("drive"); } }]); }
	var line = { b: [] };
	function strip() { var a = W.st[0].stop, z = W.st[W.st.length - 1].stop, L = $("line"); line.pos = function (s) { return R.clamp((s - a) / (z - a) * 100, 0, 100); }; line.fill = document.createElement("i"); L.appendChild(line.fill); W.st.forEach(function (q, i) { var b = document.createElement("button"); b.type = "button"; b.style.left = line.pos(q.stop) + "%"; b.setAttribute("aria-label", q.name); b.setAttribute("data-n", q.name); b.addEventListener("click", function () { jump(i); b.blur(); }); L.appendChild(b); line.b.push(b); }); $("st").innerHTML = W.st.slice(0, -1).map(function (q, i) { return '<option value="' + i + '">' + K.esc(q.name) + "</option>"; }).join(""); if (window.MESSelectSearch && window.MESSelectSearch.refresh) window.MESSelectSearch.refresh(); }

	(function add() { if (!window.MESPanel) { window.addEventListener("load", function () { if (window.MESPanel) add(); }); return; } window.MESPanel.add($("view"), { bar: $("pbar"), step: false, onChange: function () { setTimeout(function () { if (V) V.size(); }, 30); wake(); } }); })(); if (window.IntersectionObserver) new IntersectionObserver(function (es) { vis = es[0].isIntersecting; if (vis) kick(); }).observe(stage); document.addEventListener("visibilitychange", function () { if (!document.hidden) kick(); else { SND.volume(0); if (window.speechSynthesis) speechSynthesis.cancel(); } });
	Promise.all([window.MESSport3D.load(), fetch("/vancouver-train-ride/data/route.json?v=1").then(function (r) { if (!r.ok) throw new Error("The map did not load (" + r.status + ")."); return r.json(); })]).then(function (a) { W = R.route(a[1]); V = window.TrainView($("3d"), a[0]); D.V = V; quality(); strip(); t = R.trip(W, start, S.mode); V.load(W); if (window.MESSelect) try { window.MESSelect.enhance($("st"), { placeholder: "Find a station…", noun: "stations" }); } catch (e) {} setSky(); sync(); hello(); kick(); D.ready = true; }).catch(function (e) { $("load").innerHTML = "The 3D picture could not start on this device.<br><small>" + K.esc(e.message || e) + "</small>"; if (window.console) console.error(e); });

	/* the stopping distances in the text */
	(function () { var g = $("cv"); function draw() { var v = +g.value / 3.6, c = $("fig"), x = c.getContext("2d"), dk = K.dark(), ink = dk ? "#ececec" : "#1d2a2c", rows = [["Usual braking, 0.9 m/s²", 0.9, dk ? "#6fd0d4" : "#17767c"], ["Full brake, 1.15 m/s²", R.TRAIN.brake, dk ? "#ffc46b" : "#b26a00"], ["Emergency brake, 2.2 m/s²", R.TRAIN.emergency, dk ? "#ff9d8a" : "#b3372a"]], mx = 25 * 25 / 2 / 0.9; $("cvv").textContent = g.value + " km/h"; x.clearRect(0, 0, 640, 150); rows.forEach(function (r, i) { var d = v * v / 2 / r[1], y = 8 + i * 48; x.fillStyle = ink; x.font = "bold 15px Arial"; x.textAlign = "left"; x.fillText(r[0], 4, y + 12); x.fillStyle = r[2]; x.fillRect(4, y + 18, Math.max(3, d / mx * 540), 16); x.fillStyle = ink; x.fillText(Math.round(d) + " m", d / mx * 540 + 12, y + 32); }); $("ct").textContent = "From " + g.value + " km/h the usual stop takes " + Math.round(v * v / 1.8) + " m, " + (v * v / 1.8 / 68).toFixed(1) + " times the length of this train."; } g.addEventListener("input", draw); draw(); new MutationObserver(draw).observe(document.body, { attributes: true, attributeFilter: ["class"] }); })();
	var D = window.MESTrainDebug = { V: null, S: S, R: R, get t() { return t; }, get W() { return W; }, begin: begin, place: place, hour: function (h) { hour = S.hour = h; setSky(); }, sky: function () { setSky(); }, tick: tick, run: function (sec, dt) { for (var a = 0; a < sec; a += dt || 1 / 30) tick(dt || 1 / 30); }, at: function (s, v) { var i = 0; while (i < W.st.length - 2 && W.st[i + 1].stop < s) i++; place(i); t.s = s; t.v = v === undefined ? 15 : v; t.state = "run"; t.door = 0; t.said = true; t.next = i + 1; V.ready = false; }, lever: function (v) { lever = v; }, gov: function () { return gov; }, calm: function () { K.hideBanner(); $("say").innerHTML = ""; $("hint").textContent = ""; stage.classList.add("is-calm"); } };
})();
