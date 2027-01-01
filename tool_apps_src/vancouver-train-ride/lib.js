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
