/* MES Dice Templates: shapes, nets, tabs, numbering and page layout (no DOM). Browser global MESDice; node: require().
 * Tests: node tool_apps_src/dice-templates-tests.js. Lengths: shapes have inradius 1, everything on paper is in mm, y up. */
(function (root) {
	'use strict';
	var PHI = (1 + Math.sqrt(5)) / 2, EPS = 1e-6;
	function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
	function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
	function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
	function unit(a) { var l = Math.sqrt(dot(a, a)); return [a[0] / l, a[1] / l, a[2] / l]; }
	function rng(seed) { var s = (seed | 0) || 1; return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

	/* ---------- shapes: a solid = the planes of its faces ---------- */
	function signs(v) { var out = []; for (var i = 0; i < 8; i++) { var p = [i & 1 ? -v[0] : v[0], i & 2 ? -v[1] : v[1], i & 4 ? -v[2] : v[2]]; if (!out.some(function (q) { return Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[2] - p[2]) < EPS; })) out.push(p); } return out; }
	function even(list) { var out = []; list.forEach(function (v) { signs(v).forEach(function (p) { out.push(p, [p[1], p[2], p[0]], [p[2], p[0], p[1]]); }); }); return uniq(out); }
	function all(list) { var out = []; list.forEach(function (v) { out = out.concat(even([v]), even([[v[1], v[0], v[2]]])); }); return uniq(out); }
	function uniq(a) { var seen = {}, out = []; a.forEach(function (p) { var k = p.map(function (x) { return Math.round(x * 1e5) + 0; }).join(); if (!seen[k]) { seen[k] = 1; out.push(p); } }); return out; }
	function ring(n, off, c, s) { var o = []; for (var i = 0; i < n; i++) { var a = (i + off) / n * 2 * Math.PI; o.push([c * Math.cos(a), c * Math.sin(a), s]); } return o; }
	function spindle(n, tilt) { var c = Math.cos(tilt), s = Math.sin(tilt); return ring(n, 0, c, s).concat(ring(n, n % 2 ? 0.5 : 0, c, -s)); }   // odd n: trapezohedron, even n: bipyramid, so every face has one opposite
	function barrel(n) {
		var t = 50 * Math.PI / 180, L = n <= 4 ? 3.2 : 2.6, pl = ring(n, 0, 1, 0).map(function (q) { return { n: q, d: 1, num: true }; });
		[1, -1].forEach(function (z) { ring(n, 0, Math.cos(t), z * Math.sin(t)).forEach(function (q) { pl.push({ n: q, d: Math.cos(t) + Math.sin(t) * L / 2, num: false }); }); });
		return pl;
	}
	var SOLIDS = {
		tetra: function () { return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]; },
		cube: function () { return [[0, 0, 1], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, 0, -1]]; },   // in the order of the numbers 1-6 of a right-handed (western) die
		octa: function () { return signs([1, 1, 1]); },
		dodeca: function () { return even([[0, 1, PHI]]); },
		rhombic: function () { return even([[1, 1, 0]]); },
		icosa: function () { return uniq(signs([1, 1, 1]).concat(even([[0, 1 / PHI, PHI]]))); },
		deltoid24: function () { return even([[1, 1, 1 + Math.SQRT2]]); },
		tetrakis: function () { return all([[0, 1, 2]]); },
		rhombic30: function () { return even([[0, 0, PHI], [0.5, PHI / 2, PHI * PHI / 2]]); },
		disdyakis48: function () { return all([[1, 1 + Math.SQRT2, 1 + 2 * Math.SQRT2]]); },
		deltoid60: function () { return even([[1, 1, Math.pow(PHI, 3)], [PHI * PHI, PHI, 2 * PHI], [2 + PHI, 0, PHI * PHI]]); },
		disdyakis120: function () { return even([[1 / PHI, 1 / PHI, 3 + PHI], [2 / PHI, PHI, 1 + 2 * PHI], [1 / PHI, PHI * PHI, 3 * PHI - 1], [2 * PHI - 1, 2, 2 + PHI], [PHI, 3, 2 * PHI]]); }
	};
	var cache = {};
	function solid(id) {
		if (cache[id]) return cache[id];
		var m = /^(spindle|barrel)(\d+)$/.exec(id), pl;
		if (m && m[1] === 'barrel') pl = barrel(+m[2]);
		else pl = (m ? spindle(+m[2], (+m[2] === 5 ? 42 : 40) * Math.PI / 180) : SOLIDS[id]()).map(function (n) { return { n: unit(n), d: 1, num: true }; });
		var V = [], n = pl.length, i, j, k;
		function add(p) { for (var q = 0; q < V.length; q++) if (Math.abs(V[q][0] - p[0]) + Math.abs(V[q][1] - p[1]) + Math.abs(V[q][2] - p[2]) < 1e-5) return; V.push(p); }
		for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
			var cij = cross(pl[i].n, pl[j].n); if (dot(cij, cij) < 1e-9) continue;
			for (k = j + 1; k < n; k++) {
				var det = dot(cij, pl[k].n); if (Math.abs(det) < 1e-7) continue;
				var a = cross(pl[j].n, pl[k].n), b = cross(pl[k].n, pl[i].n), p = [0, 1, 2].map(function (x) { return (pl[i].d * a[x] + pl[j].d * b[x] + pl[k].d * cij[x]) / det; }), ok = true;
				for (var q = 0; q < n; q++) if (dot(pl[q].n, p) > pl[q].d + 1e-6) { ok = false; break; }
				if (ok) add(p);
			}
		}
		var faces = pl.map(function (P) {
			var ids = []; V.forEach(function (v, x) { if (Math.abs(dot(P.n, v) - P.d) < 1e-5) ids.push(x); });
			var c = [0, 1, 2].map(function (x) { return ids.reduce(function (s, w) { return s + V[w][x]; }, 0) / ids.length; });
			var u = unit(sub(V[ids[0]], c)), w = cross(P.n, u);
			ids.sort(function (x, y) { var X = sub(V[x], c), Y = sub(V[y], c); return Math.atan2(dot(X, w), dot(X, u)) - Math.atan2(dot(Y, w), dot(Y, u)); });
			return { v: ids, n: P.n, d: P.d, num: P.num };
		});
		var by = {};
		faces.forEach(function (f, x) { f.v.forEach(function (a, e) { by[a + '_' + f.v[(e + 1) % f.v.length]] = [x, e]; }); });
		faces.forEach(function (f) { f.nb = f.v.map(function (a, e) { return by[f.v[(e + 1) % f.v.length] + '_' + a]; }); });
		var f0 = faces[0], low = 0; V.forEach(function (v) { low = Math.min(low, dot(f0.n, v)); });
		return cache[id] = { id: id, V: V, faces: faces, num: faces.map(function (f, x) { return x; }).filter(function (x) { return faces[x].num; }), height: f0.d - low };   // height = how tall it stands on a face
	}

	/* ---------- the dice ---------- */
	var DICE = [
		{ id: 'd3', name: 'd3', solid: 'cube', rep: 2, n: 3, tags: 'three cube', note: 'A cube with 1, 2 and 3 twice.' },
		{ id: 'd4', name: 'd4', solid: 'tetra', n: 4, corner: true, tags: 'four pyramid tetrahedron', note: 'Read the number that stands upright at the top corner.' },
		{ id: 'd5', name: 'd5', solid: 'spindle5', rep: 2, n: 5, tags: 'five', note: 'A ten-sided die with 1 to 5 twice.' },
		{ id: 'd6', name: 'd6', solid: 'cube', n: 6, tags: 'six cube classic normal regular', note: 'Opposite sides add up to 7.' },
		{ id: 'd8', name: 'd8', solid: 'octa', n: 8, tags: 'eight octahedron', note: 'Opposite sides add up to 9.' },
		{ id: 'd10', name: 'd10', solid: 'spindle5', n: 10, zero: true, tags: 'ten 0-9 trapezohedron', note: 'Numbered 0 to 9; most games read 0 as 10.' },
		{ id: 'd100', name: 'd%', solid: 'spindle5', n: 10, zero: true, tens: true, tags: 'percent hundred 100 tens percentile', note: '00 to 90. Roll it with a d10 for 1 to 100.' },
		{ id: 'd12', name: 'd12', solid: 'dodeca', n: 12, tags: 'twelve dodecahedron months', note: 'Twelve pentagons. Opposite sides add up to 13.' },
		{ id: 'd12r', name: 'd12 diamond', solid: 'rhombic', n: 12, tags: 'twelve rhombic dodecahedron diamond', note: 'Twelve diamonds instead of pentagons.' },
		{ id: 'd14', name: 'd14', solid: 'spindle7', n: 14, tags: 'fourteen two weeks', note: 'Like a d10 with seven sides at each end.' },
		{ id: 'd16', name: 'd16', solid: 'spindle8', n: 16, tags: 'sixteen hexadecimal', note: 'Two eight-sided pyramids, back to back.' },
		{ id: 'd18', name: 'd18', solid: 'spindle9', n: 18, tags: 'eighteen', note: 'Like a d10 with nine sides at each end.' },
		{ id: 'd20', name: 'd20', solid: 'icosa', n: 20, tags: 'twenty icosahedron dnd rpg', note: 'Opposite sides add up to 21.' },
		{ id: 'd24', name: 'd24', solid: 'deltoid24', n: 24, tags: 'twenty-four hours kite', note: 'Twenty-four kites: one for every hour.' },
		{ id: 'd24t', name: 'd24 triangle', solid: 'tetrakis', n: 24, tags: 'twenty-four tetrakis', note: 'Looks like a cube with a low pyramid on each side.' },
		{ id: 'd30', name: 'd30', solid: 'rhombic30', n: 30, tags: 'thirty rhombic triacontahedron days', note: 'Thirty diamonds: nearly a day for each day of the month.' },
		{ id: 'd48', name: 'd48', solid: 'disdyakis48', n: 48, tags: 'forty-eight big', note: 'For patient people.' },
		{ id: 'd60', name: 'd60', solid: 'deltoid60', n: 60, tags: 'sixty minutes big', note: 'Best as a giant die on several sheets.' },
		{ id: 'd120', name: 'd120', solid: 'disdyakis120', n: 120, tags: 'hundred and twenty biggest', note: 'The largest fair die of this kind. Make it giant.' }
	];
	for (var b = 3; b <= 12; b++) DICE.push({ id: 'b' + b, name: b + '-side roller', solid: 'barrel' + b, n: b, barrel: true, tags: 'barrel long log rolling stick prism ' + ['three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][b - 3] + ' d' + b, note: b % 2 ? 'Rolls like a log. An edge ends up on top, so read the side it lands on.' : 'Rolls like a log. Read the side on top.' });
	function die(id) { for (var i = 0; i < DICE.length; i++) if (DICE[i].id === id) return DICE[i]; return DICE[3]; }

	/* ---------- which number goes on which face: opposite sides add up, high and low spread out ---------- */
	function order(d) {
		var S = solid(d.solid), F = S.num, n = F.length, i, pairs = [], used = {};
		if (d.solid === 'cube') return [1, 2, 3, 4, 5, 6];
		if (d.corner) return [1, 2, 3, 4];
		F.forEach(function (f) { if (used[f]) return; var g = F.filter(function (x) { return !used[x] && dot(S.faces[x].n, S.faces[f].n) < -1 + 1e-6; })[0]; if (g !== undefined) { used[f] = used[g] = 1; pairs.push([F.indexOf(f), F.indexOf(g)]); } });
		var val = [], R = rng(n * 7 + 1);
		if (d.barrel) { for (i = 0; i < n; i++) val[i] = i; if (pairs.length * 2 === n) for (i = 0; i < n / 2; i++) { var lo = i % 2 ? n - i : i + 1; val[i] = lo; val[i + n / 2] = n + 1 - lo; } else for (i = 0; i < n; i++) val[i] = i + 1; return val; }
		pairs.forEach(function (p, k) { var hi = k % 2; val[p[hi]] = k + 1; val[p[1 - hi]] = n - k; });
		var at = S.V.map(function (v, x) { return F.map(function (f, q) { return S.faces[f].v.indexOf(x) >= 0 ? q : -1; }).filter(function (q) { return q >= 0; }); });
		function cost() { var c = 0; at.forEach(function (a) { var m = a.reduce(function (s, q) { return s + val[q]; }, 0) / a.length - (n + 1) / 2; c += m * m * a.length; }); return c; }
		var best = cost();
		for (i = 0; i < (n > 40 ? 1500 : 3000); i++) {
			var a = pairs[Math.floor(R() * pairs.length)], c = pairs[Math.floor(R() * pairs.length)], old = val.slice();
			if (a === c) { val[a[0]] = old[a[1]]; val[a[1]] = old[a[0]]; } else { val[a[0]] = old[c[0]]; val[a[1]] = old[c[1]]; val[c[0]] = old[a[0]]; val[c[1]] = old[a[1]]; }
			var now = cost(); if (now <= best) best = now; else val = old;
		}
		return val;
	}
	var PIPS = { 1: [[0, 0]], 2: [[-1, 1], [1, -1]], 3: [[-1, 1], [0, 0], [1, -1]], 4: [[-1, 1], [1, 1], [-1, -1], [1, -1]], 5: [[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]], 6: [[-1, 1], [-1, 0], [-1, -1], [1, 1], [1, 0], [1, -1]],
		7: [[-1, 1], [-1, 0], [-1, -1], [0, 0], [1, 1], [1, 0], [1, -1]], 8: [[-1, 1], [-1, 0], [-1, -1], [0, 1], [0, -1], [1, 1], [1, 0], [1, -1]], 9: [[-1, 1], [-1, 0], [-1, -1], [0, 1], [0, 0], [0, -1], [1, 1], [1, 0], [1, -1]] };
	function flips(s, top) { if (!/^[01689]+$/.test(s)) return false; var r = s.split('').reverse().map(function (c) { return { 0: '0', 1: '1', 6: '9', 8: '8', 9: '6' }[c]; }).join(''); return r !== s && !/^0/.test(r) && +r <= (top || 1e9); }   // 6 / 9, 68 / 89 ... get a line under them
	/* what each numbered face shows: [{kind: num | text | pips | blank, text, n, line}]; mode: numbers | dots | list | blank */
	function content(d, o) {
		var S = solid(d.solid), F = S.num, val = order(d), list = (o.list || []).filter(function (x) { return String(x).trim() !== ''; }), top = d.tens ? 90 : d.n;
		return F.map(function (f, q) {
			var v = val[q], k = d.rep ? (v > d.n ? 2 * d.n + 1 - v : v) : v;      // d3 on a cube, d5 on a d10: 1 and its opposite show the same
			if (o.mode === 'blank') return { kind: 'blank' };
			if (o.mode === 'list') return list.length ? { kind: 'text', text: String(list[(v - 1) % list.length]).trim(), v: v } : { kind: 'blank' };
			if (o.mode === 'dots' && !d.zero && k <= 9) return { kind: 'pips', n: k, v: v };
			if (d.zero) k = k - 1;
			var t = d.tens ? (k ? String(k * 10) : '00') : String(k);
			return { kind: 'num', text: t, v: v, line: top >= 9 && !d.tens && flips(t, d.zero ? 9 : d.n) };
		});
	}

	/* ---------- flat shapes ---------- */
	function overlap(A, B, slack) {   // separating axis test for two convex polygons; slack (mm) = how much they may touch
		for (var r = 0; r < 2; r++) {
			var P = r ? B : A;
			for (var i = 0; i < P.length; i++) {
				var a = P[i], c = P[(i + 1) % P.length], nx = c[1] - a[1], ny = a[0] - c[0], l = Math.hypot(nx, ny); if (l < 1e-9) continue; nx /= l; ny /= l;
				var a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, j, t;
				for (j = 0; j < A.length; j++) { t = A[j][0] * nx + A[j][1] * ny; if (t < a0) a0 = t; if (t > a1) a1 = t; }
				for (j = 0; j < B.length; j++) { t = B[j][0] * nx + B[j][1] * ny; if (t < b0) b0 = t; if (t > b1) b1 = t; }
				if (a1 <= b0 + slack || b1 <= a0 + slack) return false;
			}
		}
		return true;
	}
	function inside(P, x, y, pad) { for (var i = 0; i < P.length; i++) { var a = P[i], c = P[(i + 1) % P.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (((c[0] - a[0]) * (y - a[1]) - (c[1] - a[1]) * (x - a[0])) / l < (pad || 0)) return false; } return true; }
	function edgeDist(P, x, y) { var m = 1e9; for (var i = 0; i < P.length; i++) { var a = P[i], c = P[(i + 1) % P.length]; m = Math.min(m, ((c[0] - a[0]) * (y - a[1]) - (c[1] - a[1]) * (x - a[0])) / Math.hypot(c[0] - a[0], c[1] - a[1])); } return m; }
	function middle(P) {   // centre and radius of the largest circle inside
		var x = 0, y = 0; P.forEach(function (p) { x += p[0] / P.length; y += p[1] / P.length; });
		var s = 0; P.forEach(function (p) { s = Math.max(s, Math.hypot(p[0] - x, p[1] - y)); });
		var r = edgeDist(P, x, y); s /= 2;
		while (s > r * 1e-4) { var moved = false; for (var k = 0; k < 8; k++) { var X = x + s * Math.cos(k * Math.PI / 4), Y = y + s * Math.sin(k * Math.PI / 4), q = edgeDist(P, X, Y); if (q > r + 1e-9) { x = X; y = Y; r = q; moved = true; } } if (!moved) s /= 2; }
		return { x: x, y: y, r: r };
	}
	/* largest text box (w = width for height 1) that fits in the face: {x, y, h, a} with a = which way is up (radians) */
	function fitText(P, w) {
		var m = middle(P), dirs = [], best = null;
		P.forEach(function (p, i) { var c = P[(i + 1) % P.length]; dirs.push(Math.atan2((p[1] + c[1]) / 2 - m.y, (p[0] + c[0]) / 2 - m.x), Math.atan2(p[1] - m.y, p[0] - m.x)); });
		dirs.forEach(function (a) {
			var ux = Math.cos(a), uy = Math.sin(a), lo = 0, hi = m.r * 4;
			for (var k = 0; k < 18; k++) { var h = (lo + hi) / 2, ok = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(function (c) { var X = c[0] * w * h / 2, Y = c[1] * h / 2; return inside(P, m.x + X * uy + Y * ux, m.y - X * ux + Y * uy, m.r * 0.1); }); if (ok) lo = h; else hi = h; }
			if (!best || lo > best.h * 1.02) best = { x: m.x, y: m.y, h: lo, a: a, r: m.r };
		});
		return best;
	}

	/* ---------- unfolding: lay the faces flat, one joined to the next, never on top of each other ---------- */
	function local(S, f) { var F = S.faces[f], o = S.V[F.v[0]], u = unit(sub(S.V[F.v[1]], o)), w = cross(F.n, u); return F.v.map(function (x) { var d = sub(S.V[x], o); return [dot(d, u), dot(d, w)]; }); }
	function place(P, e, a, b2) {   // move polygon P so its edge e runs from a to b2
		var p = P[e], q = P[(e + 1) % P.length], t = Math.atan2(b2[1] - a[1], b2[0] - a[0]) - Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(t), s = Math.sin(t);
		return P.map(function (z) { var x = z[0] - p[0], y = z[1] - p[1]; return [a[0] + x * c - y * s, a[1] + x * s + y * c]; });
	}
	function unfold(S, rootFace, ax, ay, R, gap) {
		var n = S.faces.length, L = S.loc || (S.loc = S.faces.map(function (f, i) { return local(S, i); })), put = {}, list = [], front = [], cx = 0, cy = 0;
		function lay(f, poly, par, pe, e) { var m = middle(poly); var o = { f: f, p: poly, par: par, pe: pe, e: e, m: m }; put[f] = o; list.push(o); cx += m.x; cy += m.y; S.faces[f].nb.forEach(function (nb, i) { if (!put[nb[0]]) front.push({ from: f, ei: i, to: nb[0], te: nb[1], poly: place(L[nb[0]], nb[1], poly[(i + 1) % poly.length], poly[i]), j: R ? R() : 0 }); }); }
		lay(rootFace, L[rootFace], -1, -1, -1);
		while (list.length < n) {
			var best = null, bc = 1e9;
			front = front.filter(function (c) { return !put[c.to] && !c.bad; });
			front.forEach(function (c) { if (!c.m) c.m = middle(c.poly); var k = Math.abs(c.m.x - list[0].m.x) * ax + Math.abs(c.m.y - list[0].m.y) * ay + c.j * gap; if (k < bc) { bc = k; best = c; } });
			if (!best) return null;
			if (list.some(function (o) { return o.f !== best.from && overlap(o.p, best.poly, 1e-4); })) { best.bad = true; continue; }
			lay(best.to, best.poly, best.from, best.ei, best.te);
		}
		return list;
	}
	function key(net) { var b = box(net.reduce(function (a, o) { return a.concat(o.p); }, [])); return net.map(function (o) { return o.par; }).sort().join() + Math.round((b.w * b.h) * 100); }
	function box(P, c, s) { if (c === undefined) { c = 1; s = 0; } var a = 1e9, b2 = -1e9, d = 1e9, e = -1e9; for (var i = 0; i < P.length; i++) { var x = P[i][0] * c - P[i][1] * s, y = P[i][0] * s + P[i][1] * c; if (x < a) a = x; if (x > b2) b2 = x; if (y < d) d = y; if (y > e) e = y; } return { x: a, y: d, w: b2 - a, h: e - d }; }
	var TURN = []; for (var ti = 0; ti < 60; ti++) TURN.push([Math.cos(ti * Math.PI / 60), Math.sin(ti * Math.PI / 60)]);
	function fitIn(P, w, h) { var best = { s: 0 }; TURN.forEach(function (t, i) { var b2 = box(P, t[0], t[1]), s = Math.min(w / b2.w, h / b2.h); if (s > best.s * 1.0001) best = { s: s, t: i, b: b2 }; }); return best; }   // biggest scale over all turns
	var nets = {};
	/* the best few nets of a solid, best first (the one that prints largest on a 0.77 page) */
	function netsOf(id, join) {
		join = join || 'tabs'; var ck = id + join; if (nets[ck]) return nets[ck];
		var S = solid(id), n = S.faces.length, R = rng(99), out = [], seen = {}, tries = n > 60 ? 12 : n > 40 ? 24 : n > 24 ? 50 : 130, size = Math.sqrt(n) * 0.5;
		for (var i = 0; i < tries; i++) {
			var w = i < 8 ? [[1, 1], [1, 0.3], [0.3, 1], [1, 0.1], [0.1, 1], [1, 0.6], [0.6, 1], [0.02, 1]][i] : [0.1 + R(), 0.1 + R()], net = unfold(S, i < 8 ? 0 : Math.floor(R() * n), w[0], w[1], R, i < 8 ? 0.001 : size * R());
			if (!net) continue;
			var P = net.reduce(function (a, o) { return a.concat(o.p); }, []), k = key(net); if (seen[k]) continue; seen[k] = 1;
			var bd = build(S, net, 30, join, 99), sc = fitIn(P, 1, 1.3).s * (1 - (join === 'slots' ? 1.2 : 0.8) * bd.tape / Math.max(1, bd.edges.length / 2)) * (1 - 0.1 * bd.small / n);
			out.push({ net: net, sc: sc });
		}
		out.sort(function (a, c) { return c.sc - a.sc; });
		return nets[ck] = out.slice(0, 8).map(function (o) { return o.net; });
	}

	/* ---------- tabs and slits ---------- */
	function flap(a, b2, h, kind, slit) {   // a polygon on the outside (right) of edge a -> b2; kind: glue | in (tongue) | back (behind the slit)
		var l = Math.hypot(b2[0] - a[0], b2[1] - a[1]), ux = (b2[0] - a[0]) / l, uy = (b2[1] - a[1]) / l, pts, c = l / 2, s2 = slit / 2;
		if (kind === 'in') pts = [[c + s2 * 0.93, 0], [c - s2 * 0.93, 0], [c - s2 * 1.07, h * 0.4], [c - s2 * 0.62, h], [c + s2 * 0.62, h], [c + s2 * 1.07, h * 0.4]];
		else { var m = Math.min(slit, l * 0.48); pts = [[l, 0], [0, 0], [m, h], [l - m, h]]; }
		return pts.map(function (p) { return [a[0] + ux * p[0] + uy * p[1], a[1] + uy * p[0] - ux * p[1]]; });
	}
	/* the printed piece in mm: faces, tabs, fold and cut lines. join: tabs (glue) | slots (no glue) | none (tape / stickers) */
	function build(S, net, scale, join, maxTab) {
		var faces = net.map(function (o) { return { f: o.f, par: o.par, e: o.e, pe: o.pe, p: o.p.map(function (q) { return [q[0] * scale, q[1] * scale]; }) }; }), on = {}, tabs = [], lines = [], tape = 0, small = 0, edges = [];
		faces.forEach(function (o) { on[o.f] = o; });
		faces.forEach(function (o) {
			S.faces[o.f].nb.forEach(function (nb, i) {
				var a = o.p[i], c = o.p[(i + 1) % o.p.length], g = on[nb[0]], child = g && g.par === o.f && g.pe === i, mine = o.par === nb[0] && o.e === i;
				if (child) { lines.push({ k: 'fold', a: a, b: c }); return; }
				if (mine) return;
				edges.push({ f: o.f, i: i, g: nb[0], j: nb[1], a: a, b: c, id: o.f < nb[0] ? o.f + '_' + i : nb[0] + '_' + nb[1], lead: o.f < nb[0] });
			});
		});
		function free(poly, own) { return !faces.some(function (o) { return o.f !== own && overlap(o.p, poly, 0.05); }) && !tabs.some(function (t) { return overlap(t.p, poly, 0.05); }); }
		function best(E, kind, need) {   // the largest tab that fits beside what is already there
			var l = Math.hypot(E.b[0] - E.a[0], E.b[1] - E.a[1]), H = Math.min(maxTab, l * (kind === 'back' ? 0.2 : 0.3)), r = null;
			[1, 0.8, 0.62, 0.48, 0.36].some(function (q) { var h = H * q; return [1, 0.7, 0.5, 0.35].some(function (m) { var s = kind === 'in' ? l * (0.72 - (1 - m) * 0.35) : h / Math.tan(m * 62 * Math.PI / 180); if (kind !== 'in' && s > l * 0.42) return false; if (kind === 'in' && need && Math.abs(s - need) > 1e-6) s = need; var p = flap(E.a, E.b, h, kind, s); if (free(p, E.f)) { r = { p: p, h: h, slit: s, q: q * m }; return true; } return false; }); });
			return r;
		}
		if (join !== 'none') {
			var done = {}, todo = edges.slice();
			if (net.length === 1) todo = edges;
			todo.forEach(function (E) {
				if (done[E.id]) return; done[E.id] = 1;
				var mate = edges.filter(function (x) { return x.id === E.id && x !== E; })[0], alone = !mate;
				if (alone) {   // one face per piece: the lower-numbered face has the tab, the other has the slit
					if (join === 'tabs') { if (E.lead) { var q0 = best(E, 'glue'); if (q0) { tabs.push({ p: q0.p, k: 'glue', f: E.f, i: E.i, id: E.id }); E.flap = 1; } else tape++; } }
					else { var q1 = best(E, E.lead ? 'in' : 'back'); if (q1) { tabs.push({ p: q1.p, k: E.lead ? 'in' : 'back', f: E.f, i: E.i, id: E.id, slit: q1.slit }); E.flap = 1; if (!E.lead) E.slit = Math.hypot(E.b[0] - E.a[0], E.b[1] - E.a[1]) * 0.72; } else tape++; }
					return;
				}
				var A, B, sw = false;
				if (join === 'tabs') { A = best(E, 'glue'); B = best(mate, 'glue'); if (B && (!A || B.q > A.q + 1e-9)) { sw = true; A = B; } if (A) { var w = sw ? mate : E; tabs.push({ p: A.p, k: 'glue', f: w.f, i: w.i, id: E.id }); w.flap = 1; if (A.q < 0.4) small++; } else tape++; return; }
				var two = [[E, mate], [mate, E]].map(function (m) {   // tongue on one side, slit with a backing flap on the other: try both ways round
					var A1 = best(m[0], 'in'); if (!A1) return null; tabs.push({ p: A1.p }); var B1 = best(m[1], 'back'); tabs.pop(); return { a: A1, b: B1, m: m, q: (B1 ? 10 + B1.q : 0) + A1.q };
				}).filter(Boolean).sort(function (x, y) { return y.q - x.q; })[0];
				if (two && two.b) { two.m[0].flap = two.m[1].flap = 1; two.m[1].slit = two.a.slit; tabs.push({ p: two.a.p, k: 'in', f: two.m[0].f, i: two.m[0].i, id: E.id, slit: two.a.slit }, { p: two.b.p, k: 'back', f: two.m[1].f, i: two.m[1].i, id: E.id }); return; }
				tape++; A = best(E, 'glue'); B = best(mate, 'glue'); if (B && (!A || B.q > A.q)) { sw = true; A = B; }   // no room for both: a plain tab, to tape or glue
				if (A) { var w2 = sw ? mate : E; tabs.push({ p: A.p, k: 'glue', f: w2.f, i: w2.i, id: E.id }); w2.flap = 1; }
			});
		}
		edges.forEach(function (E) {
			if (!E.flap) { lines.push({ k: 'cut', a: E.a, b: E.b }); return; }
			if (E.slit) {
				var l = Math.hypot(E.b[0] - E.a[0], E.b[1] - E.a[1]), u = (1 - E.slit / l) / 2, at = function (t) { return [E.a[0] + (E.b[0] - E.a[0]) * t, E.a[1] + (E.b[1] - E.a[1]) * t]; };
				lines.push({ k: 'fold', a: E.a, b: at(u) }, { k: 'slit', a: at(u), b: at(1 - u) }, { k: 'fold', a: at(1 - u), b: E.b }); return;
			}
			var t = tabs.filter(function (x) { return x.f === E.f && x.i === E.i; })[0];
			if (t.k === 'in') { lines.push({ k: 'cut', a: E.a, b: t.p[1] }, { k: 'fold', a: t.p[1], b: t.p[0] }, { k: 'cut', a: t.p[0], b: E.b }); } else lines.push({ k: 'fold', a: E.a, b: E.b });
		});
		tabs.forEach(function (t) { for (var i = 1; i < t.p.length; i++) lines.push({ k: 'cut', a: t.p[i], b: t.p[(i + 1) % t.p.length] }); });
		var ids = {}, c = 0; edges.forEach(function (E) { if (ids[E.id] === undefined) ids[E.id] = c++; });
		edges.forEach(function (E) { E.name = name(ids[E.id]); });
		var pts = []; faces.forEach(function (o) { pts = pts.concat(o.p); }); tabs.forEach(function (t) { pts = pts.concat(t.p); });
		return { faces: faces, tabs: tabs, lines: lines, edges: edges, pts: pts, tape: tape, small: small };
	}
	function name(i) { var s = ''; i++; while (i > 0) { i--; s = String.fromCharCode(65 + i % 26) + s; i = Math.floor(i / 26); } return s; }
	function pieces(id, scale, join, split, which, maxTab) {
		var S = solid(id), all2 = split ? null : netsOf(id, join);
		if (!split) return [build(S, all2[(which || 0) % all2.length], scale, join, maxTab)];
		var names = {}, c = 0, L = S.loc || (S.loc = S.faces.map(function (f, i) { return local(S, i); }));
		return S.faces.map(function (f, i) { var p = build(S, [{ f: i, p: L[i], par: -1, e: -1, pe: -1 }], scale, join, maxTab); p.edges.forEach(function (E) { if (names[E.id] === undefined) names[E.id] = c++; E.name = name(names[E.id]); }); return p; });
	}

	/* ---------- paper ---------- */
	var PAPER = [
		{ id: 'letter', name: 'Letter (8.5 × 11 in)', w: 215.9, h: 279.4 }, { id: 'a4', name: 'A4 (210 × 297 mm)', w: 210, h: 297 }, { id: 'legal', name: 'Legal (8.5 × 14 in)', w: 215.9, h: 355.6 },
		{ id: 'tabloid', name: 'Tabloid / Ledger (11 × 17 in)', w: 279.4, h: 431.8 }, { id: 'a3', name: 'A3 (297 × 420 mm)', w: 297, h: 420 }, { id: 'a5', name: 'A5 (148 × 210 mm)', w: 148, h: 210 }, { id: 'a6', name: 'A6 (105 × 148 mm)', w: 105, h: 148 },
		{ id: 'halfletter', name: 'Half Letter (5.5 × 8.5 in)', w: 139.7, h: 215.9 }, { id: 'photo46', name: 'Photo 4 × 6 in', w: 101.6, h: 152.4 }, { id: 'photo57', name: 'Photo 5 × 7 in', w: 127, h: 177.8 }, { id: 'photo810', name: 'Photo 8 × 10 in', w: 203.2, h: 254 },
		{ id: 'craft12', name: 'Craft card 12 × 12 in', w: 304.8, h: 304.8 }, { id: 'super13', name: 'Super B (13 × 19 in)', w: 330.2, h: 482.6 }, { id: 'a2', name: 'A2 (420 × 594 mm)', w: 420, h: 594 }, { id: 'a1', name: 'A1 (594 × 841 mm)', w: 594, h: 841 }, { id: 'poster', name: 'Poster 24 × 36 in', w: 609.6, h: 914.4 }
	];
	function paper(id, cw, ch) { if (id === 'custom') return { id: id, name: 'Custom', w: Math.min(2000, Math.max(50, cw || 210)), h: Math.min(2000, Math.max(50, ch || 297)) }; for (var i = 0; i < PAPER.length; i++) if (PAPER[i].id === id) return PAPER[i]; return PAPER[0]; }
	var LAP = 10, GAP = 4;
	/* Lay the die out on sheets. o: {solid, join, split, net, paper {w, h}, margin, size: 'sheet' | 'mm' | 'poster', per (pieces a sheet), mm (height of the die), cols, rows, copies}
	   -> {scale, height, sheets: [{items: [{piece, t (turn), x, y}], view {x, y} for tiles, tag}], cols, rows, tiles, tape, pieces} */
	function layout(o) {
		var S = solid(o.solid), pw = o.paper.w - 2 * o.margin, ph = o.paper.h - 2 * o.margin - 7, maxTab = o.maxTab || 16, W = pw, H = ph, per = 1, i;   // 7 mm at the bottom for the note and the ruler
		function cell(k) { var best = null; for (var c = 1; c <= k; c++) { var r = Math.ceil(k / c), w = (pw - (c - 1) * GAP) / c, h = (ph - (r - 1) * GAP) / r; if (w < 8 || h < 8) continue; var s = fitAll(first, w, h); if (!best || s > best.s) best = { s: s, w: w, h: h, c: c, r: r }; } return best || { s: fitAll(first, pw, ph), w: pw, h: ph, c: 1, r: 1 }; }
		function fitAll(ps, w, h) { var s = 1e9; ps.forEach(function (p) { s = Math.min(s, fitIn(p.pts, w, h).s); }); return s; }
		var first = pieces(o.solid, 20, o.join, o.split, o.net, maxTab), sc = 20, c = { c: 1, r: 1, w: pw, h: ph };
		if (o.size === 'mm') sc = o.mm / S.height;
		else {
			if (o.size === 'poster' && !o.split) { W = o.cols * pw - (o.cols - 1) * LAP; H = o.rows * ph - (o.rows - 1) * LAP; }
			else { c = cell(Math.max(1, o.per || 1)); per = c.c * c.r; W = c.w; H = c.h; }
			for (i = 0; i < 6; i++) { var ps = pieces(o.solid, sc, o.join, o.split, o.net, maxTab), q = fitAll(ps, W, H); sc *= q; if (Math.abs(q - 1) < 1e-4) break; }
			for (i = 0; i < 8 && fitAll(pieces(o.solid, sc, o.join, o.split, o.net, maxTab), W, H) < 1 - 1e-6; i++) sc *= 0.997;
		}
		var P = pieces(o.solid, sc, o.join, o.split, o.net, maxTab), sheets = [], copies = Math.max(1, o.copies || 1), out = { scale: sc, height: sc * S.height, pieces: P, sheets: sheets, cols: 1, rows: 1, tiles: false, tape: P.reduce(function (s, p) { return s + p.tape; }, 0) / (1), lap: LAP };
		if (o.size === 'mm') {   // how many fit side by side at this size
			var bestN = 0;
			for (var cc = 1; cc <= 12; cc++) for (var rr = 1; rr <= 16; rr++) { if (cc * rr <= bestN) continue; var cw = (pw - (cc - 1) * GAP) / cc, ch = (ph - (rr - 1) * GAP) / rr; if (cw < 5 || ch < 5) continue; if (fitAll(P, cw, ch) >= 1 - 1e-9) { bestN = cc * rr; c = { c: cc, r: rr, w: cw, h: ch }; } }
			per = bestN;
		}
		var fits = per > 0 && !(o.size === 'poster' && !o.split);
		if (fits) {
			var jobs = []; for (i = 0; i < copies; i++) P.forEach(function (p) { jobs.push(p); });
			if (o.size === 'sheet' && !o.split && copies === 1) { jobs = []; for (i = 0; i < Math.max(1, o.per || 1); i++) jobs.push(P[0]); }
			jobs.forEach(function (p, k) {
				if (k % per === 0) sheets.push({ items: [] });
				var f = fitIn(p.pts, c.w, c.h), at = k % per, col = at % c.c, row = Math.floor(at / c.c);
				sheets[sheets.length - 1].items.push({ piece: p, t: f.t, x: col * (c.w + GAP) + (c.w - f.b.w) / 2 - f.b.x, y: ph - (row * (c.h + GAP) + (c.h - f.b.h) / 2) - f.b.h - f.b.y });   // y up from the bottom of the printable area
			});
			out.per = per; return out;
		}
		out.tiles = true;
		for (var cp = 0; cp < copies; cp++) P.forEach(function (p, pi) {
			var best = null, turns = o.size === 'poster' ? [fitIn(p.pts, W, H).t] : TURN.map(function (t, k) { return k; });
			turns.forEach(function (t) {
				var T = TURN[t], b2 = box(p.pts, T[0], T[1]), cols = Math.max(1, Math.ceil((b2.w - LAP - 1e-6) / (pw - LAP))), rows = Math.max(1, Math.ceil((b2.h - LAP - 1e-6) / (ph - LAP)));
				if (best && cols * rows > best.cols * best.rows) return;
				var offx = ((cols * pw - (cols - 1) * LAP) - b2.w) / 2 - b2.x, offy = ((rows * ph - (rows - 1) * LAP) - b2.h) / 2 - b2.y, polys = p.faces.concat(p.tabs).map(function (f) { return f.p.map(function (q) { return [q[0] * T[0] - q[1] * T[1] + offx, q[0] * T[1] + q[1] * T[0] + offy]; }); }), use = [];
				for (var r = rows - 1; r >= 0; r--) for (var k = 0; k < cols; k++) { var x = k * (pw - LAP), y = r * (ph - LAP), R = [[x, y], [x + pw, y], [x + pw, y + ph], [x, y + ph]]; if (polys.some(function (q) { return overlap(q, R, 0.3); })) use.push({ items: [{ piece: p, t: t, x: offx - x, y: offy - y }], c: k, r: rows - 1 - r, piece: pi, copy: cp }); }
				if (!best || use.length < best.use.length) best = { use: use, cols: cols, rows: rows };
			});
			out.cols = Math.max(out.cols, best.cols); out.rows = Math.max(out.rows, best.rows);
			best.use.forEach(function (u) { u.cols = best.cols; u.rows = best.rows; u.tag = (o.split ? 'Part ' + (pi + 1) + ', ' : '') + 'row ' + (u.r + 1) + ', column ' + (u.c + 1); sheets.push(u); });
		});
		return out;
	}

	/* ---------- a small PDF: one JPEG picture per page, true to size ---------- */
	function pdf(pages, title) {   // pages: [{w, h (mm), jpg (Uint8Array), pw, ph}]
		var parts = [], off = [], len = 0, enc = function (s) { var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; };
		function put(x) { var a = typeof x === 'string' ? enc(x) : x; parts.push(a); len += a.length; }
		function obj(n, body, data) { off[n] = len; put(n + ' 0 obj\n' + body); if (data) { put('\nstream\n'); put(data); put('\nendstream'); } put('\nendobj\n'); }
		put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
		obj(1, '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>');
		obj(2, '<< /Type /Pages /Count ' + pages.length + ' /Kids [' + pages.map(function (p, i) { return (4 + i * 3) + ' 0 R'; }).join(' ') + '] >>');
		obj(3, '<< /Title (' + String(title || 'Dice template').replace(/[^\x20-\x7e]/g, '').replace(/[()\\]/g, '\\$&') + ') /Creator (MES Dice Templates, mes.fm/dice-templates) >>');
		pages.forEach(function (p, i) {
			var n = 4 + i * 3, W = (p.w * 72 / 25.4).toFixed(3), H = (p.h * 72 / 25.4).toFixed(3), c = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /P Do Q';
			obj(n, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /P ' + (n + 2) + ' 0 R >> >> /Contents ' + (n + 1) + ' 0 R >>');
			obj(n + 1, '<< /Length ' + c.length + ' >>', c);
			obj(n + 2, '<< /Type /XObject /Subtype /Image /Width ' + p.pw + ' /Height ' + p.ph + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpg.length + ' >>', p.jpg);
		});
		var x = len, total = 4 + pages.length * 3;
		put('xref\n0 ' + total + '\n0000000000 65535 f \n'); for (var i = 1; i < total; i++) put(('0000000000' + off[i]).slice(-10) + ' 00000 n \n');
		put('trailer\n<< /Size ' + total + ' /Root 1 0 R /Info 3 0 R >>\nstartxref\n' + x + '\n%%EOF\n');
		var out = new Uint8Array(len), at = 0; parts.forEach(function (a) { out.set(a, at); at += a.length; }); return out;
	}
	/* binary STL of the solid, standing on a face, height in mm */
	function stl(id, mm) {
		var S = solid(id), k = mm / S.height, tri = [], f0 = S.faces[0], z = [-f0.n[0], -f0.n[1], -f0.n[2]], x = unit(sub(S.V[f0.v[1]], S.V[f0.v[0]])), y = cross(z, x), P = S.V.map(function (v) { return [dot(v, x) * k, dot(v, y) * k, (dot(v, z) + f0.d) * k]; });
		S.faces.forEach(function (f) { for (var i = 2; i < f.v.length; i++) tri.push([P[f.v[0]], P[f.v[i - 1]], P[f.v[i]]]); });
		var b2 = new ArrayBuffer(84 + tri.length * 50), d = new DataView(b2), at = 84; d.setUint32(80, tri.length, true);
		tri.forEach(function (t) { var n = unit(cross(sub(t[1], t[0]), sub(t[2], t[0]))); [n].concat(t).forEach(function (p) { p.forEach(function (q) { d.setFloat32(at, q, true); at += 4; }); }); at += 2; });
		return new Uint8Array(b2);
	}
	var API = { DICE: DICE, PAPER: PAPER, PIPS: PIPS, TURN: TURN, LAP: LAP, die: die, solid: solid, order: order, content: content, overlap: overlap, middle: middle, fitText: fitText, netsOf: netsOf, build: build, pieces: pieces, paper: paper, layout: layout, box: box, pdf: pdf, stl: stl, flips: flips, dot: dot };
	if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.MESDice = API;
})(this);
