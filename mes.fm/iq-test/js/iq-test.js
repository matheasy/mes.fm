/* MESIQ: the MES IQ Test engine (tool_apps_src/iq-test). Pure logic: runs in the browser, in node (tests: node tool_apps_src/iq-test-tests.js) and in
   api/iq.js as _iq-lib.js, a byte-identical copy (cp after editing; bank.js -> _iq-bank.js too). The server gives out the seed and scores the answers with the same code.
   build(seed, mode) -> {mode, secs, q: [question]}; question = {dom, kind, d (level 1-5), q (text), fig (svg or ""), ch: [{t} or {svg}], a (index of the right one), why}
   Every question is generated from the seed and checked while it is made: exactly one choice fits, the choices differ, and where another simple rule
   would also explain the picture, the question is thrown away and drawn again.
   Score: Rasch-type model with guessing. b(level) = -2 ... 2 are OUR estimates of how hard a level is, not measured on a sample of people. */
(function (root) {
	"use strict";
	var isNode = typeof module !== "undefined" && module.exports;
	function bank() { return root.MESIQBank || (isNode ? require(__filename.indexOf("_iq-lib") >= 0 ? "./_iq-bank.js" : "./bank.js") : null); }

	/* ---------- random: the same seed gives the same test everywhere ---------- */
	function rng(str) {
		var h = 1779033703 ^ str.length, i; for (i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
		function s() { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^= h >>> 16) >>> 0; }
		var a = s(), b = s(), c = s(), d = s();
		function u() { var t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ (b >>> 9); b = c + (c << 3) | 0; c = (c << 21) | (c >>> 11); c = c + t | 0; return t >>> 0; }
		for (i = 0; i < 12; i++) u();
		return { n: function (n) { return Math.floor(u() / 4294967296 * n); }, i: function (lo, hi) { return lo + this.n(hi - lo + 1); }, p: function (x) { return x[this.n(x.length)]; }, sh: function (x) { x = x.slice(); for (var j = x.length - 1; j > 0; j--) { var k = this.n(j + 1), t = x[j]; x[j] = x[k]; x[k] = t; } return x; }, c: function (p) { return u() / 4294967296 < p; } };
	}
	function r1(n) { return Math.round(n * 10) / 10; }
	function range(n) { var a = []; for (var i = 0; i < n; i++) a.push(i); return a; }
	/* right answer + wrong ones -> shuffled choices; null when there are not enough different wrong ones */
	function mix(r, right, wrong, n, key) {
		key = key || function (x) { return String(x); }; var seen = {}, out = []; seen[key(right)] = 1;
		wrong.forEach(function (w) { var k = key(w); if (out.length < n - 1 && !seen[k]) { seen[k] = 1; out.push(w); } });
		if (out.length < n - 1) return null;
		var all = r.sh([right].concat(out)); return { all: all, a: all.indexOf(right) };
	}
	function txt(m, q) { q.ch = m.all.map(function (t) { return { t: String(t) }; }); q.a = m.a; return q; }
	function pics(m, q, draw) { q.ch = m.all.map(function (c) { return { svg: draw(c) }; }); q.a = m.a; return q; }

	/* ---------- pictures: dark ink on light paper in both themes ---------- */
	var INK = "#1d2733", MID = "#9aa7b8";
	function svg(w, h, s, alt) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="' + (alt || "picture") + '">' + s + "</svg>"; }
	function poly(cx, cy, R, n, rot) { return range(n).map(function (i) { var a = (rot + i * 360 / n - 90) * Math.PI / 180; return r1(cx + R * Math.cos(a)) + "," + r1(cy + R * Math.sin(a)); }).join(" "); }
	/* shapes 0-5 */
	var SH = ["circle", "triangle", "square", "diamond", "pentagon", "star"];
	function shape(k, cx, cy, R, fill) {
		var st = ' fill="' + ["none", MID, INK][fill] + '" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"';
		if (k === 0) return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r1(R * 0.92) + '"' + st + "/>";
		if (k === 5) return '<polygon points="' + range(10).map(function (i) { var a = (i * 36 - 90) * Math.PI / 180, q = i % 2 ? R * 0.45 : R * 1.08; return r1(cx + q * Math.cos(a)) + "," + r1(cy + q * Math.sin(a)); }).join(" ") + '"' + st + "/>";
		var g = [0, [3, 0, 1.08], [4, 45, 1.12], [4, 0, 1.1], [5, 0, 1.05]][k]; return '<polygon points="' + poly(cx, cy + (k === 1 ? R * 0.15 : 0), R * g[2], g[0], g[1]) + '"' + st + "/>";
	}
	var SPOT = { 1: [[50, 50]], 2: [[28, 50], [72, 50]], 3: [[50, 27], [27, 71], [73, 71]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]], 5: [[25, 25], [75, 25], [50, 50], [25, 75], [75, 75]] };
	function cellShapes(c) { var R = { 1: 30, 2: 18, 3: 17, 4: 17, 5: 14 }[c.n]; if (c.size != null) R = [13, 23, 34][c.size]; return SPOT[c.n].map(function (p) { return shape(c.s, p[0], p[1], R, c.f); }).join("") + (c.rot != null ? '<g transform="rotate(' + c.rot * 45 + ' 50 50)"><path d="M50 50V8M50 8l-7 11M50 8l7 11" stroke="#ffffff" stroke-width="9" stroke-linecap="round" fill="none"/><path d="M50 50V8M50 8l-7 11M50 8l7 11" stroke="' + INK + '" stroke-width="4" fill="none"/></g>' : ""); }
	function frame(x, y, s, inner) { return '<g transform="translate(' + x + " " + y + ')"><rect x="1" y="1" width="' + s + '" height="' + s + '" rx="6" fill="#ffffff" stroke="' + MID + '" stroke-width="2"/><g transform="scale(' + s / 100 + ')">' + inner + "</g></g>"; }
	function matrix(cells, draw, alt) { var s = ""; for (var i = 0; i < 9; i++) s += frame((i % 3) * 108 + 4, Math.floor(i / 3) * 108 + 4, 100, i === 8 ? '<text x="50" y="68" font-size="52" font-weight="700" text-anchor="middle" fill="' + INK + '">?</text>' : draw(cells[i])); return svg(328, 328, s, alt || "Three by three grid of pictures, the last one is missing"); }
	function one(draw) { return function (c) { return svg(104, 104, frame(2, 2, 100, draw(c)), "answer picture"); }; }

	/* ========== PATTERNS ========== */
	/* 3x3 grid, every attribute follows a rule along the row: same in a row, one step more each time, or each of three once */
	function qMatrix(r, d) {
		var many = [0, 1, 2, 2, 3, 4][d], use = r.sh(["s", "f", "n", "rot", "size"]).filter(function (k, i, a) { return !(k === "size" && a.indexOf("n") >= 0 && a.indexOf("n") < i) && !(k === "n" && a.indexOf("size") >= 0 && a.indexOf("size") < i); }).slice(0, many);
		if (use.length < many || (use.indexOf("rot") >= 0 && use.indexOf("n") >= 0)) return null;
		var base = { s: r.n(6), f: r.n(3), n: 1 }, rules = {}, say = [], NM = { s: "shape", f: "shading", n: "number of shapes", rot: "direction of the arrow", size: "size" };
		var cells = range(9).map(function () { return Object.assign({}, base); });
		use.forEach(function (k, ui) {
			var rule = k === "s" || k === "f" ? (d >= 3 || ui ? r.p(["latin", "row", "col"]) : r.p(["row", "col"])) : k === "rot" ? "step" : r.p(d >= 3 ? ["step", "latin"] : ["step", "col"]);
			if (ui === 0 && d >= 3 && rule !== "step") rule = "latin";
			rules[k] = rule; var v = k === "s" ? r.sh(range(6)).slice(0, 3) : k === "f" ? r.sh([0, 1, 2]) : k === "n" ? (rule === "step" ? [1, 2, 3] : r.sh([1, 2, 3])) : k === "size" ? [0, 1, 2] : null, dir = r.c(0.5) ? 1 : 2, st = r.p([1, 2, 3, 5, 6, 7]), s0 = [r.n(8), r.n(8), r.n(8)], up = k === "n" ? r.n(2) : 0;
			for (var y = 0; y < 3; y++) for (var x = 0; x < 3; x++) cells[y * 3 + x][k] = k === "rot" ? (s0[y] + st * x) % 8 : rule === "latin" ? v[(x + dir * y) % 3] : rule === "row" ? v[y] : rule === "col" ? v[x] : v[x] + (k === "n" ? up * y : 0);
			say.push(NM[k] + ": " + (k === "rot" ? "turns by " + (st > 4 ? (8 - st) * 45 + "° to the left" : st * 45 + "° to the right") + " each time" : rule === "latin" ? "each of the three appears once in every row and column" : rule === "row" ? "the same along each row" : rule === "col" ? "the same down each column" : "one step more to the right"));
		});
		var right = cells[8], key = function (c) { return [c.s, c.f, c.n, c.rot == null ? "" : c.rot, c.size == null ? "" : c.size].join(); }, wrong = [], K = use.concat(use.length < 2 ? ["f", "s"].filter(function (k) { return use.indexOf(k) < 0; }) : []);
		function alt(c, k) { c = Object.assign({}, c); if (k === "s") c.s = (c.s + 1 + r.n(5)) % 6; if (k === "f") c.f = (c.f + 1 + r.n(2)) % 3; if (k === "n") c.n = c.n >= 5 ? 4 : c.n <= 1 ? 2 : c.n + r.p([-1, 1]); if (k === "rot") c.rot = (c.rot + r.p([1, 2, 4, 6, 7])) % 8; if (k === "size") c.size = (c.size + 1 + r.n(2)) % 3; return c; }
		for (var t = 0; t < 40; t++) { var c = alt(right, K[t % K.length]); if (t > 8 && r.c(0.5)) c = alt(c, r.p(K)); wrong.push(c); }
		wrong = wrong.slice(0, 6).concat(cells.slice(5, 8), wrong.slice(6)); if (d >= 3) wrong = r.sh(wrong);
		var m = mix(r, right, wrong, 6, key); if (!m) return null;
		return pics(m, { q: "Which picture completes the grid?", fig: matrix(cells, cellShapes), why: "Look at one thing at a time. " + say.map(function (s) { return s[0].toUpperCase() + s.slice(1); }).join(". ") + "." }, one(cellShapes));
	}
	/* third picture = first and second combined. lines = bits of a 10-line figure */
	var LN = [[15, 15, 85, 15], [85, 15, 85, 85], [85, 85, 15, 85], [15, 85, 15, 15], [15, 15, 50, 50], [85, 15, 50, 50], [85, 85, 50, 50], [15, 85, 50, 50], [50, 15, 50, 50], [50, 50, 50, 85]];
	function lines(b) { return LN.map(function (l, i) { return b >> i & 1 ? '<path d="M' + l[0] + " " + l[1] + "L" + l[2] + " " + l[3] + '" stroke="' + INK + '" stroke-width="6" stroke-linecap="round"/>' : ""; }).join(""); }
	var OPS = { or: function (a, b) { return a | b; }, xor: function (a, b) { return a ^ b; }, and: function (a, b) { return a & b; }, minus: function (a, b) { return a & ~b; }, first: function (a) { return a; }, second: function (a, b) { return b; }, swap: function (a, b) { return b & ~a; } };
	var OPSAY = { or: "The third picture is the first two laid on top of each other.", xor: "Lay the first two on top of each other and take away every line that is in both.", and: "The third picture keeps only the lines that are in both of the first two.", minus: "The third picture is the first one without the lines of the second." };
	function fits(c, idx) { return Object.keys(OPS).filter(function (o) { return idx.every(function (t) { return OPS[o](c[t[0]], c[t[1]]) === c[t[2]]; }); }); }
	function bits(b) { var n = 0; while (b) { n += b & 1; b >>= 1; } return n; }
	function qOverlay(r, d) {
		var op = d <= 3 ? r.p(["or", "and"]) : r.p(["xor", "minus"]), c = [], y, t;
		for (y = 0; y < 3; y++) { t = 0; do { var a = r.n(1024), b = r.n(1024), z = OPS[op](a, b); } while (t++ < 300 && (bits(a) < 3 || bits(b) < 3 || bits(a) > 6 || bits(b) > 6 || bits(z) < 1 || bits(z) > 8 || a === b || z === a || z === b || !(a & b))); if (t >= 300) return null; c.push(a, b, z); }
		var f = fits(c, [[0, 1, 2], [3, 4, 5]]); if (f.length !== 1) return null;
		if (fits(c, [[0, 3, 6], [1, 4, 7]]).some(function (o) { return OPS[o](c[2], c[5]) !== c[8]; })) return null;
		var wrong = ["or", "xor", "and", "minus", "swap"].filter(function (o) { return o !== op; }).map(function (o) { return OPS[o](c[6], c[7]); }).filter(Boolean); wrong = r.sh(wrong); for (t = 0; t < 12; t++) wrong.push(c[8] ^ (1 << r.n(10)));
		var m = mix(r, c[8], wrong.filter(Boolean), 6); if (!m) return null;
		return pics(m, { q: "In each row the first two pictures make the third. Which picture is missing?", fig: matrix(c, lines), why: OPSAY[op] }, one(lines));
	}
	/* marks that walk round a ring of 8 fields (d high: two or three marks, one with growing steps) */
	var RING = [[17, 17], [50, 17], [83, 17], [83, 50], [83, 83], [50, 83], [17, 83], [17, 50]];
	function ring(p) { return '<path d="M34 2V98M66 2V98M2 34H98M2 66H98" stroke="' + MID + '" stroke-width="1.5"/>' + [[INK, 0], [MID, 2], ["none", 1]].map(function (k, i) { return p[i] == null ? "" : shape(k[1], RING[p[i]][0] + (i ? (i === 1 ? 0 : 0) : 0), RING[p[i]][1], 11, k[0] === "none" ? 0 : k[0] === MID ? 1 : 2); }).join(""); }
	function qRing(r, d) {
		var n = d <= 2 ? 1 : d <= 4 ? 2 : 3, st = [], grow = d >= 4 ? 0 : -1, s0 = r.sh(range(8)).slice(0, n), i, t;
		for (i = 0; i < n; i++) st.push(r.p([1, 2, 3, -1, -2, -3])); if (n > 1 && st[0] === st[1]) return null; if (grow === 0) st[0] = r.p([1, -1]);
		function at(i, k) { var v = i === grow ? st[i] * k * (k + 1) / 2 : st[i] * k; return ((s0[i] + v) % 8 + 8) % 8; }
		var fr = range(6).map(function (k) { return range(n).map(function (i) { return at(i, k); }); });
		if (fr.some(function (f) { return new Set(f).size < n; })) return null;
		var right = fr[5], wrong = []; for (t = 0; t < 60; t++) { var w = right.slice(), j = r.n(n); w[j] = (w[j] + r.i(1, 7)) % 8; if (t > 20 && n > 1) { j = (j + 1) % n; w[j] = (w[j] + r.i(0, 7)) % 8; } if (new Set(w).size === n) wrong.push(w); }
		var m = mix(r, right, wrong, d <= 2 ? 5 : 6); if (!m) return null;
		var s = ""; for (t = 0; t < 5; t++) s += frame(t * 106 + 3, 3, 100, ring(fr[t])); s += frame(533, 3, 100, '<text x="50" y="68" font-size="52" font-weight="700" text-anchor="middle" fill="' + INK + '">?</text>');
		return pics(m, { q: "The marks move by a rule. Which picture comes next?", fig: svg(640, 106, s, "Row of five pictures, the sixth is missing"), wide: 1, why: ["The black circle", "The grey square", "The white triangle"].slice(0, n).map(function (nm, i) { var dir = st[i] > 0 ? "clockwise" : "anticlockwise"; return nm + (i === grow ? " moves " + dir + " by 1, then 2, 3, 4 and 5 fields" : " moves " + Math.abs(st[i]) + (Math.abs(st[i]) === 1 ? " field " : " fields ") + dir + " each time"); }).join(". ") + "." }, one(ring));
	}

	/* ========== SPACE ========== */
	function norm(c) { var mx = Math.min.apply(null, c.map(function (p) { return p[0]; })), my = Math.min.apply(null, c.map(function (p) { return p[1]; })); return c.map(function (p) { return [p[0] - mx, p[1] - my]; }).sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; }); }
	function turn(c, k) { c = c.map(function (p) { return p.slice(); }); for (var i = 0; i < k; i++) c = c.map(function (p) { return [-p[1], p[0]]; }); return norm(c); }
	function flip(c) { return norm(c.map(function (p) { return [-p[0], p[1]]; })); }
	function ck(c) { return norm(c).map(String).join(";"); }
	function canon(c) { return range(4).map(function (k) { return ck(turn(c, k)); }).sort()[0]; }
	function blocks(c) { var w = Math.max.apply(null, c.map(function (p) { return p[0]; })) + 1, h = Math.max.apply(null, c.map(function (p) { return p[1]; })) + 1, s = Math.min(84 / Math.max(w, h), 24), x = (100 - w * s) / 2, y = (100 - h * s) / 2; return c.map(function (p) { return '<rect x="' + r1(x + p[0] * s) + '" y="' + r1(y + p[1] * s) + '" width="' + r1(s) + '" height="' + r1(s) + '" fill="' + (p[2] ? INK : "#c9d6ea") + '" stroke="' + INK + '" stroke-width="2"/>'; }).join(""); }
	function polyomino(r, n) { var c = [[0, 0]], has = { "0,0": 1 }; while (c.length < n) { var b = r.p(c), e = r.p([[1, 0], [-1, 0], [0, 1], [0, -1]]), q = [b[0] + e[0], b[1] + e[1]]; if (!has[q]) { has[q] = 1; c.push(q); } } return norm(c); }
	function qRotate(r, d) {
		var n = [0, 4, 5, 5, 6, 7][d], c = polyomino(r, n), t, me = canon(c); if (canon(flip(c)) === me) return null;   // must differ from its mirror image
		if (new Set(range(4).map(function (k) { return ck(turn(c, k)); })).size < 4) return null;
		var right = turn(c, r.i(1, 3)), wrong = [turn(flip(c), r.n(4)), turn(flip(c), r.n(4)), turn(flip(c), r.n(4))], out = {}; out[me] = 1; out[canon(flip(c))] = 1;
		for (t = 0; t < 80 && wrong.length < 9; t++) { var i = r.n(n), q = c.filter(function (p, j) { return j !== i; }), b = r.p(q), e = r.p([[1, 0], [-1, 0], [0, 1], [0, -1]]), z = [b[0] + e[0], b[1] + e[1]]; if (q.some(function (p) { return p[0] === z[0] && p[1] === z[1]; }) || (z[0] === c[i][0] && z[1] === c[i][1])) continue; q = q.concat([z]); if (!joined(q) || out[canon(q)]) continue; out[canon(q)] = 1; wrong.push(turn(q, r.n(4))); }
		if (d >= 3) wrong = wrong.slice(0, 3).concat(r.sh(wrong.slice(3))); else wrong = r.sh(wrong);
		var m = mix(r, right, wrong, 5, ck); if (!m) return null;
		return pics(m, { q: "Which one is the same shape, only turned (not flipped over)?", fig: one(blocks)(c), small: 1, why: "Turn the shape in your head and compare the corners. The others are mirror images, which would have to be flipped over, or have one square in another place." }, one(blocks));
	}
	function joined(c) { var set = {}, seen = {}, st = [c[0]]; c.forEach(function (p) { set[p[0] + "," + p[1]] = 1; }); seen[c[0][0] + "," + c[0][1]] = 1; var k = 0; while (st.length) { var p = st.pop(); k++; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (e) { var q = [p[0] + e[0], p[1] + e[1]], s = q[0] + "," + q[1]; if (set[s] && !seen[s]) { seen[s] = 1; st.push(q); } }); } return k === c.length; }
	/* paper folding on a 4x4 sheet: folds "L" (left half over to the right), "R", "T", "B"; holes are punched in what is left */
	function hit(h, x, y) { return h.some(function (p) { return p[0] === x && p[1] === y; }); }
	function sheet(area, holes, ghost) { var s = '<rect x="10" y="10" width="80" height="80" fill="' + (ghost ? "none" : "#fff8dc") + '" stroke="' + MID + '" stroke-width="1.5" stroke-dasharray="' + (ghost ? "5 4" : "none") + '"/>'; if (ghost) s += '<rect x="' + (10 + area[0] * 20) + '" y="' + (10 + area[1] * 20) + '" width="' + (area[2] - area[0]) * 20 + '" height="' + (area[3] - area[1]) * 20 + '" fill="#ffe9a8" stroke="' + INK + '" stroke-width="3"/>'; return s + holes.map(function (p) { return '<circle cx="' + (20 + p[0] * 20) + '" cy="' + (20 + p[1] * 20) + '" r="6" fill="' + INK + '"/>'; }).join(""); }
	function unfold(holes, folds) { var h = holes.map(function (p) { return p.slice(); }); folds.slice().reverse().forEach(function (f) { var add = h.map(function (p) { return f.ax === 0 ? [2 * f.at - 1 - p[0], p[1]] : [p[0], 2 * f.at - 1 - p[1]]; }); add.forEach(function (p) { if (!hit(h, p[0], p[1])) h.push(p); }); }); return h.sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; }); }
	function qFold(r, d) {
		var nf = d <= 2 ? 1 : d <= 4 ? 2 : 3, area = [0, 0, 4, 4], folds = [], pics0 = [sheet(area, [], false)], ax = r.n(2), i;
		for (i = 0; i < nf; i++) { var lo = area[ax], hi = area[ax + 2], mid = (lo + hi) / 2, keepLow = r.c(0.5); folds.push({ ax: ax, at: mid, low: keepLow }); area = area.slice(); if (keepLow) area[ax + 2] = mid; else area[ax] = mid; pics0.push(sheet(area, [], true)); ax = 1 - ax; }
		var cells = [], x, y; for (y = area[1]; y < area[3]; y++) for (x = area[0]; x < area[2]; x++) cells.push([x, y]);
		var nh = Math.min(cells.length - (cells.length > 1 ? 1 : 0), d === 1 ? 1 : d === 5 ? 1 : r.i(1, 2)), holes = r.sh(cells).slice(0, nh); pics0[pics0.length - 1] = sheet(area, [], true); pics0.push(sheet(area, holes, true));
		var right = unfold(holes, folds), wrong = [], k = function (h) { return h.map(String).join(";"); }; function srt(h) { return h.sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; }); }
		wrong.push(srt(holes.map(function (p) { return p.slice(); })), unfold(holes, folds.slice(1)), unfold(holes, folds.slice(0, -1)));
		wrong.push(srt(right.map(function (p) { return [p[1], p[0]]; })), srt(right.map(function (p) { return [(p[0] + 2) % 4, p[1]]; })), srt(right.map(function (p) { return [p[0], (p[1] + 2) % 4]; })), srt(right.map(function (p) { return [(p[0] + 1) % 4, p[1]]; })), srt(right.map(function (p) { return [p[0], (p[1] + 1) % 4]; })));
		var o = cells.filter(function (c) { return !hit(holes, c[0], c[1]); }); if (o.length) wrong.push(unfold([o[0]], folds));
		wrong = r.sh(wrong.filter(function (h) { return new Set(h.map(String)).size === h.length; })); var m = mix(r, right, wrong, 5, k); if (!m) return null;
		var s = pics0.map(function (p, j) { return frame(j * 124 + 3, 3, 100, p) + (j < pics0.length - 1 ? '<path d="M' + (j * 124 + 107) + ' 53h14m-6-6l7 6l-7 6" stroke="' + INK + '" stroke-width="3" fill="none"/>' : ""); }).join("");
		return pics(m, { q: "A square sheet is folded " + ["", "once", "twice", "three times"][nf] + " and then punched. What does it look like when it is opened again?", fig: svg(pics0.length * 124 - 18, 106, s, "Folding steps of the sheet, holes in the last one"), wide: pics0.length > 3 ? 1 : 0, why: "Undo the folds one at a time, the last fold first. At every fold each hole gets a twin on the other side of the fold line, so " + holes.length + (holes.length === 1 ? " hole becomes " : " holes become ") + right.length + "." }, one(function (h) { return sheet(null, h, false); }));
	}
	/* cubes: heights fall towards the viewer, so the top of every column can be seen */
	function qCubes(r, d) {
		var n = d <= 2 ? 2 : 3, mx = d <= 2 ? 3 : d <= 4 ? 3 : 4, h = [], x, y, z; for (y = 0; y < n; y++) { h.push([]); for (x = 0; x < n; x++) { var cap = Math.min(y ? h[y - 1][x] : mx, x ? h[y][x - 1] : mx); h[y].push(cap <= 0 ? 0 : x + y === 0 ? mx : r.i(Math.max(x + y >= 2 * n - 2 ? 0 : 1, cap - 2), cap)); } }
		var tot = [].concat.apply([], h).reduce(function (a, b) { return a + b; }, 0); if (tot < 4 || new Set([].concat.apply([], h)).size < 2) return null;
		var W = 26, H = 15, U = 30, s = "", vis = 0; function P(a, b, c) { return r1(150 + (a - b) * W) + "," + r1(130 + (a + b) * H - c * U); }
		for (y = 0; y < n; y++) for (x = 0; x < n; x++) for (z = 0; z < h[y][x]; z++) { var top = z === h[y][x] - 1, le = y === n - 1 || h[y + 1][x] <= z, ri = x === n - 1 || h[y][x + 1] <= z; if (top || le || ri) vis++; var f = function (a, c) { return '<polygon points="' + a.join(" ") + '" fill="' + c + '" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round"/>'; }; if (le) s += f([P(x, y + 1, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], "#8fb1dd"); if (ri) s += f([P(x + 1, y, z), P(x + 1, y + 1, z), P(x + 1, y + 1, z + 1), P(x + 1, y, z + 1)], "#5f86bb"); if (top) s += f([P(x, y, z + 1), P(x + 1, y, z + 1), P(x + 1, y + 1, z + 1), P(x, y + 1, z + 1)], "#dfeafa"); }
		var wrong = r.sh([vis, tot - 1, tot + 1, tot - 2, tot + 2, tot + 3]).filter(function (v) { return v > 0; }); if (vis !== tot) wrong = [vis].concat(wrong); var m = mix(r, tot, wrong, 5); if (!m) return null; m = sorted(m, tot);
		return txt(m, { q: "The pile has no hidden gaps: every cube stands on another cube or on the floor. How many cubes are there?", fig: svg(300, 130 + 2 * n * H + 12, s, "Pile of cubes"), why: "Count the height of each column and add them up: " + [].concat.apply([], h).filter(Boolean).join(" + ") + " = " + tot + "." });
	}
	function sorted(m, right) { var a = m.all.slice().sort(function (x, y) { return x - y; }); return { all: a, a: a.indexOf(right) }; }
	/* cube nets (six squares), folded by rolling a cube over them */
	var NETS = [[[1, 0], [0, 1], [1, 1], [2, 1], [3, 1], [1, 2]], [[0, 0], [0, 1], [1, 1], [2, 1], [3, 1], [0, 2]], [[0, 0], [0, 1], [1, 1], [2, 1], [3, 1], [3, 2]], [[2, 0], [0, 1], [1, 1], [2, 1], [3, 1], [1, 2]], [[0, 0], [1, 0], [1, 1], [2, 1], [3, 1], [2, 2]], [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2]], [[0, 0], [1, 0], [2, 0], [2, 1], [3, 1], [4, 1]], [[1, 0], [0, 1], [1, 1], [2, 1], [3, 1], [3, 2]]];
	function opposite(net) { /* -> index of the square opposite each square */
		var face = {}, idx = {}, st = [[net[0], [0, 1, 2, 3, 4, 5]]]; net.forEach(function (p, i) { idx[p] = i; });   // cube = [down, up, north, south, west, east]
		while (st.length) { var q = st.pop(), p = q[0], c = q[1], i = idx[p]; if (face[i] != null) continue; face[i] = c[0]; [[1, 0, [c[5], c[4], c[2], c[3], c[0], c[1]]], [-1, 0, [c[4], c[5], c[2], c[3], c[1], c[0]]], [0, -1, [c[2], c[3], c[1], c[0], c[4], c[5]]], [0, 1, [c[3], c[2], c[0], c[1], c[4], c[5]]]].forEach(function (e) { var t = [p[0] + e[0], p[1] + e[1]]; if (idx[t] != null && face[idx[t]] == null) st.push([t, e[2]]); }); }
		return net.map(function (p, i) { var want = [1, 0, 3, 2, 5, 4][face[i]]; for (var j = 0; j < 6; j++) if (face[j] === want) return j; return -1; });
	}
	var SYM = ["A", "B", "C", "D", "E", "F"];
	function qNet(r, d) {
		var net = NETS[d <= 3 ? r.n(4) : r.i(3, 7)], c = turn(net, r.n(4)); if (r.c(0.5)) c = flip(c); var op = opposite(c), nm = r.sh(SYM), i = r.n(6); if (op.indexOf(-1) >= 0) return null;
		var near = c.some(function (p, j) { return j === op[i] && Math.abs(p[0] - c[i][0]) + Math.abs(p[1] - c[i][1]) === 2; }); if (d >= 4 && near) return null;
		var w = Math.max.apply(null, c.map(function (p) { return p[0]; })) + 1, h = Math.max.apply(null, c.map(function (p) { return p[1]; })) + 1, s = c.map(function (p, j) { return '<rect x="' + (p[0] * 56 + 4) + '" y="' + (p[1] * 56 + 4) + '" width="56" height="56" fill="#ffffff" stroke="' + INK + '" stroke-width="3"/><text x="' + (p[0] * 56 + 32) + '" y="' + (p[1] * 56 + 43) + '" font-size="32" font-weight="700" text-anchor="middle" fill="' + INK + '">' + nm[j] + "</text>"; }).join("");
		var all = nm.filter(function (x) { return x !== nm[i]; }).sort(); return { q: "This is folded into a cube. Which letter is on the side opposite " + nm[i] + "?", fig: svg(w * 56 + 8, h * 56 + 8, s, "Unfolded cube with the letters A to F"), ch: all.map(function (x) { return { t: x }; }), a: all.indexOf(nm[op[i]]), why: "Two squares in a straight line with exactly one between them end up opposite each other; fold the rest round the middle to find the other pairs. Opposite " + nm[i] + " is " + nm[op[i]] + "." };
	}

	/* ========== NUMBERS ========== */
	function qSeries(r, d) {
		var a = r.i(2, 12), k = r.i(2, 9), s = [], why, i, n = 6, x;
		var t = r.p({ 1: ["add", "sub"], 2: ["mul", "grow"], 3: ["alt", "sq", "two"], 4: ["fib", "mulp", "cube", "two2"], 5: ["alt3", "prod", "tri3", "grow2"] }[d]);
		if (t === "add") { for (i = 0; i <= n; i++) s.push(a + i * k); why = "Add " + k + " each time."; }
		if (t === "sub") { a = r.i(60, 95); for (i = 0; i <= n; i++) s.push(a - i * k); why = "Take away " + k + " each time."; }
		if (t === "mul") { k = r.i(2, 3); a = r.i(1, 5); n = 5; for (i = 0; i <= n; i++) s.push(a * Math.pow(k, i)); why = "Multiply by " + k + " each time."; }
		if (t === "grow") { k = r.i(1, 4); x = a; for (i = 0; i <= n; i++) { s.push(x); x += k + i; } why = "The step grows by one each time: +" + [0, 1, 2, 3, 4, 5].map(function (q) { return k + q; }).join(", +") + "."; }
		if (t === "alt") { var p = r.i(4, 11), q = r.i(1, 3); n = 7; x = a; for (i = 0; i <= n; i++) { s.push(x); x += i % 2 ? -q : p; } why = "Add " + p + ", take away " + q + ", and so on in turn."; }
		if (t === "sq") { k = r.i(-3, 5); if (!k) k = 1; a = r.i(1, 4); for (i = 0; i <= n; i++) s.push((a + i) * (a + i) + k); why = "Square numbers " + (k > 0 ? "plus " + k : "minus " + -k) + ": " + a + "², " + (a + 1) + "², " + (a + 2) + "² ..."; }
		if (t === "two") { var b = r.i(20, 40), k2 = r.i(2, 5); n = 8; k = r.i(2, 6); for (i = 0; i <= n; i++) s.push(i % 2 ? b - k2 * (i - 1) / 2 : a + k * i / 2); why = "Two series take turns: one goes up by " + k + ", the other down by " + k2 + "."; }
		if (t === "fib") { s = [r.i(1, 5), r.i(2, 7)]; for (i = 2; i <= n; i++) s.push(s[i - 1] + s[i - 2]); why = "Each number is the sum of the two before it."; }
		if (t === "mulp") { k = r.i(2, 3); var c = r.p([-1, 1, 2, 3]); a = r.i(3, 6); n = 5; s = [a]; for (i = 1; i <= n; i++) s.push(s[i - 1] * k + c); why = "Multiply by " + k + " and " + (c > 0 ? "add " + c : "take away " + -c) + "."; }
		if (t === "cube") { k = r.p([-1, 1, 2]); n = 5; for (i = 0; i <= n; i++) s.push(Math.pow(i + 1, 3) + k); why = "Cube numbers " + (k > 0 ? "plus " + k : "minus 1") + ": 1³, 2³, 3³ ..."; }
		if (t === "two2") { n = 8; k = r.i(2, 4); a = r.i(1, 4); b = r.i(3, 9); for (i = 0; i <= n; i++) s.push(i % 2 ? b + k * (i - 1) / 2 : a * Math.pow(2, i / 2)); why = "Two series take turns: one doubles, the other goes up by " + k + "."; }
		if (t === "alt3") { n = 7; x = r.i(2, 5); c = r.i(1, 4); for (i = 0; i <= n; i++) { s.push(x); x = i % 2 ? x * 2 : x + c; } why = "Add " + c + ", double, add " + c + ", double, and so on."; }
		if (t === "prod") { s = [r.i(1, 3), r.i(2, 3)]; n = 5; c = r.i(0, 1); for (i = 2; i <= n; i++) s.push(s[i - 1] * s[i - 2] + c); if (s[n] > 20000) return null; why = "Multiply the two numbers before it" + (c ? " and add 1" : "") + "."; }
		if (t === "tri3") { s = [r.i(0, 2), r.i(1, 3), r.i(1, 4)]; n = 7; for (i = 3; i <= n; i++) s.push(s[i - 1] + s[i - 2] + s[i - 3]); why = "Each number is the sum of the three before it."; }
		if (t === "grow2") { x = a; k = 1; for (i = 0; i <= n; i++) { s.push(x); x += k; k *= 2; } why = "The steps double: +1, +2, +4, +8, +16, +32."; }
		var right = s[n], shown = s.slice(0, n), l = s[n - 1] - s[n - 2], w = r.sh([right + 1, right - 1, right + 2, right - 2, s[n - 1] + l, right + k, right - k, right + 10, right - 10, right + 3]).filter(function (v) { return v !== s[n - 1] && v >= 0; });
		if (s[n - 1] + l !== right && s[n - 1] + l >= 0) w = [s[n - 1] + l].concat(w); if (new Set(shown).size < 3) return null;
		var m = mix(r, right, w, 5); if (!m) return null; return txt(sorted(m, right), { q: "Which number comes next?", big: shown.join(", ") + ", ?", why: why });
	}
	/* three rows [a, b, c] with the same rule; a rule list makes sure nothing simpler fits the two full rows and gives another answer */
	var RULES = [["a + b", function (a, b) { return a + b; }, 1], ["a × b", function (a, b) { return a * b; }, 2], ["a - b", function (a, b) { return a - b; }, 1]];
	(function () { [-3, -2, -1, 1, 2, 3, 4].forEach(function (k) { var t = k > 0 ? " + " + k : " - " + -k; RULES.push(["a × b" + t, function (a, b) { return a * b + k; }, 4], ["a + b" + t, function (a, b) { return a + b + k; }, 3], ["a - b" + t, function (a, b) { return a - b + k; }, 3]); }); RULES.push(["2 × a + b", function (a, b) { return 2 * a + b; }, 4], ["a + 2 × b", function (a, b) { return a + 2 * b; }, 4], ["2 × (a + b)", function (a, b) { return 2 * (a + b); }, 3], ["a × a + b", function (a, b) { return a * a + b; }, 5], ["a × a - b", function (a, b) { return a * a - b; }, 5], ["a × b + a", function (a, b) { return a * b + a; }, 5], ["a × b - a", function (a, b) { return a * b - a; }, 5], ["a × b + a + b", function (a, b) { return a * b + a + b; }, 5], ["3 × a - b", function (a, b) { return 3 * a - b; }, 4], ["a × a + b × b", function (a, b) { return a * a + b * b; }, 5]); })();
	function qRule(r, d) {
		var R = r.p(RULES.filter(function (x) { return x[2] === Math.min(5, Math.max(1, d)); })), rows = [], t = 0; while (rows.length < 3 && t++ < 60) { var a = r.i(3, 9), b = r.i(2, 9), c = R[1](a, b); if (a !== b && c > 0 && !rows.some(function (q) { return q[0] === a || q[1] === b; })) rows.push([a, b, c]); } if (rows.length < 3) return null;
		var right = rows[2][2], others = RULES.filter(function (x) { return x[1](rows[0][0], rows[0][1]) === rows[0][2] && x[1](rows[1][0], rows[1][1]) === rows[1][2]; }); if (others.some(function (x) { return x[1](rows[2][0], rows[2][1]) !== right; })) return null;
		var w = r.sh([rows[2][0] + rows[2][1], rows[2][0] * rows[2][1], right + 1, right - 1, right + 2, right - 2, right + rows[2][0]]).filter(function (v) { return v > 0; }), m = mix(r, right, w, 5); if (!m) return null;
		var s = ""; rows.forEach(function (q, y) { q.forEach(function (v, x) { var X = x * 100 + 4 + (x === 2 ? 26 : 0), Y = y * 66 + 4, miss = y === 2 && x === 2; s += '<rect x="' + X + '" y="' + Y + '" width="90" height="56" rx="8" fill="' + (x === 2 ? "#dfeafa" : "#ffffff") + '" stroke="' + INK + '" stroke-width="2"/><text x="' + (X + 45) + '" y="' + (Y + 39) + '" font-size="31" font-weight="700" text-anchor="middle" fill="' + INK + '">' + (miss ? "?" : v) + "</text>"; }); s += '<path d="M198 ' + (y * 66 + 32) + 'h22m-8-7l9 7l-9 7" stroke="' + INK + '" stroke-width="3" fill="none"/>'; });
		return txt(sorted(m, right), { q: "In every row the first two numbers make the third by the same rule. Which number is missing?", fig: svg(326, 196, s, "Three rows of numbers"), why: "The rule is " + R[0].replace(/\ba\b/g, "first").replace(/\bb\b/g, "second") + ": " + rows.map(function (q) { return q[0] + " and " + q[1] + " give " + q[2]; }).join("; ") + "." });
	}
	/* scales: circle = p squares, triangle + squares = circles ... */
	function qScales(r, d) {
		var sq = 1, ci = r.i(2, 4), tr = r.i(2, 6), st = r.i(3, 7), L = [], ask, ans, why; if (new Set([ci, tr, st]).size < 3) return null;
		function row(a) { return a; }
		if (d <= 2) { L = [[[0], range(ci).map(function () { return 2; })]]; var k = r.i(2, 3); ask = range(k).map(function () { return 0; }); ans = k * ci; why = "One circle weighs as much as " + ci + " squares, so " + k + " circles need " + k + " × " + ci + " = " + ans + "."; }
		else { L = [[[0], range(ci).map(function () { return 2; })]]; if (tr <= ci) return null; var x = tr - ci; if (x > 4) return null; L.push([[1], [0].concat(range(x).map(function () { return 2; }))]); if (d === 3) { ask = [1, 0]; ans = tr + ci; why = "A circle is " + ci + " squares, so a triangle is " + ci + " + " + x + " = " + tr + ". Together: " + ans + "."; } else { var e = 2 * tr - st; if (e < 1 || e > 4) return null; L.push([[5].concat(range(e).map(function () { return 2; })), [1, 1]]); ask = d === 4 ? [5, 0] : [5, 5, 1]; ans = d === 4 ? st + ci : 2 * st + tr; why = "Circle = " + ci + ", triangle = " + ci + " + " + x + " = " + tr + ", star = 2 × " + tr + " - " + e + " = " + st + " squares. Together: " + ans + "."; } }
		function pan(a, cx, y) { var g = 23, w = a.length * g, big = a.length > 5; if (big) return a.map(function (k, i) { return shape(k, cx - 46 + (i % 5) * 23, y - 14 - Math.floor(i / 5) * 23, 9.5, k === 2 ? 0 : k === 0 ? 2 : 1); }).join(""); return a.map(function (k, i) { return shape(k, cx - w / 2 + g / 2 + i * g, y - 14, 9.5, k === 2 ? 0 : k === 0 ? 2 : 1); }).join(""); }
		var s = "", y = 62; L.concat([[ask, null]]).forEach(function (p, i) { var cx = 160; s += '<path d="M28 ' + y + "H138M182 " + y + "H292M83 " + y + "v10H237v-10M160 " + (y + 10) + "v16M140 " + (y + 26) + 'h40" stroke="' + INK + '" stroke-width="3" fill="none"/>' + pan(p[0], 83, y) + (p[1] ? pan(p[1], 237, y) : '<text x="237" y="' + (y - 8) + '" font-size="19" font-weight="700" text-anchor="middle" fill="' + INK + '">? squares</text>'); y += 92; });
		var m = mix(r, ans, r.sh([ans + 1, ans - 1, ans + 2, ans - 2, ans + 3, ans + ci]).filter(function (v) { return v > 0; }), 5); if (!m) return null;
		return txt(sorted(m, ans), { q: "All scales are level. How many white squares are needed on the last one?", fig: svg(320, y - 28, s, "Scales with shapes"), why: why });
	}
	function qStory(r, d) {
		var a, b, c, right, q, why, w, u = ""; var t = r.p({ 1: ["share", "left"], 2: ["pct", "speed"], 3: ["age", "work", "avg"], 4: ["hand", "avg2", "mixa"], 5: ["meet", "digits", "twice"] }[d]);
		if (t === "share") { a = r.i(3, 6); b = r.i(4, 9); q = a + " friends share " + a * b + " cards equally. How many does each one get?"; right = b; why = a * b + " ÷ " + a + " = " + b + "."; }
		if (t === "left") { a = r.i(20, 40); b = r.i(5, 9); c = r.i(2, 4); right = a - b * c; if (right < 2) return null; q = "A box holds " + a + " apples. " + c + " baskets take " + b + " apples each. How many are left in the box?"; why = a + " - " + c + " × " + b + " = " + right + "."; }
		if (t === "pct") { a = r.p([40, 60, 80, 120, 160, 200]); b = r.p([10, 20, 25, 50]); right = a - a * b / 100; q = "A coat costs $" + a + ". It is " + b + "% off. What does it cost now?"; why = b + "% of " + a + " is " + a * b / 100 + ", so it costs " + a + " - " + a * b / 100 + " = " + right + "."; u = "$"; }
		if (t === "speed") { a = r.p([60, 80, 90, 100]); b = r.p([30, 90, 150, 45]); right = a * b / 60; if (right !== Math.round(right)) return null; q = "A train travels at " + a + " km an hour. How many kilometers does it cover in " + b + " minutes?"; why = b + " minutes is " + b / 60 + " hours, and " + a + " × " + b / 60 + " = " + right + "."; }
		if (t === "age") { a = r.i(4, 9); b = r.i(2, 5); right = a * 3; c = right + b; q = "Mia is three times as old as Leo. In " + b + " years Leo will be " + (a + b) + ". How old is Mia now?"; why = "Leo is " + a + " now, so Mia is 3 × " + a + " = " + right + "."; w = [c, 3 * (a + b), a + b]; }
		if (t === "work") { a = r.i(3, 6); b = r.i(4, 8); c = a * 2; right = b * 2 * 1; q = a + " machines make " + a * b + " toys in an hour. How many toys do " + 2 + " machines make in an hour?"; right = 2 * b; why = "One machine makes " + b + " toys an hour, two make " + right + "."; w = [b, a * b / 2, a * 2]; }
		if (t === "avg") { a = r.i(5, 12); b = a + r.i(1, 4); c = a + r.i(2, 9); right = c; var m0 = (a + b + c) / 3; if (m0 !== Math.round(m0)) return null; q = "The average of three numbers is " + m0 + ". Two of them are " + a + " and " + b + ". What is the third?"; why = "The three add up to 3 × " + m0 + " = " + 3 * m0 + "; " + 3 * m0 + " - " + a + " - " + b + " = " + c + "."; w = [m0, 3 * m0, 2 * m0 - a]; }
		if (t === "hand") { a = r.i(5, 9); right = a * (a - 1) / 2; q = a + " people meet and everyone shakes hands once with everyone else. How many handshakes are there?"; why = "Each of the " + a + " shakes " + (a - 1) + " hands, and every handshake is counted twice: " + a + " × " + (a - 1) + " ÷ 2 = " + right + "."; w = [a * (a - 1), a, a * a, 2 * a]; }
		if (t === "avg2") { a = r.i(4, 6); b = r.i(70, 80); c = b + r.i(1, 3); right = c * (a + 1) - b * a; if (right > 100) return null; q = "After " + a + " tests Sam's average is " + b + ". What must Sam score on the next test to bring the average to " + c + "?"; why = c + " × " + (a + 1) + " = " + c * (a + 1) + " points are needed and " + b + " × " + a + " = " + a * b + " are there: " + right + "."; w = [c, 2 * c - b, right - (c - b)]; }
		if (t === "mixa") { a = r.i(8, 14); b = r.i(3, 7); q = "Chickens and rabbits in a yard have " + (a + b) + " heads and " + (2 * a + 4 * b) + " legs together. How many rabbits are there?"; right = b; why = "If all " + (a + b) + " were chickens there would be " + 2 * (a + b) + " legs. The " + 2 * b + " extra legs belong to " + b + " rabbits."; w = [a, 2 * b, a - b]; }
		if (t === "meet") { a = r.p([40, 50, 60]); b = r.p([30, 60, 80]); c = r.i(2, 4); if (a === b) return null; right = c; q = "Two towns are " + (a + b) * c + " km apart. A car leaves each town at the same time, driving towards the other at " + a + " and " + b + " km an hour. After how many hours do they meet?"; why = "Together they close " + (a + b) + " km every hour: " + (a + b) * c + " ÷ " + (a + b) + " = " + c + "."; w = [c + 1, c - 1, c + 2, c + 3, 2 * c]; }
		if (t === "digits") { a = r.i(2, 7); b = a + r.i(1, 2); right = 10 * a + b; q = "A two-digit number has digits that add up to " + (a + b) + ". With its digits swapped it is " + 9 * (b - a) + " larger. What is the number?"; why = "Swapping adds 9 for every step between the digits, so they differ by " + (b - a) + " and add up to " + (a + b) + ": " + right + "."; w = [10 * b + a, 10 * (a - 1) + b + 1, 10 * (a + 1) + b - 1]; }
		if (t === "twice") { a = r.i(6, 12); b = r.i(3, 5); right = a * Math.pow(2, 1); q = "A pond plant doubles its area every day and fills the pond on day " + (a + b) + ". On which day does it cover a quarter of the pond?"; right = a + b - 2; why = "Half the pond is one day earlier, a quarter two days earlier: day " + right + "."; w = [Math.round((a + b) / 4), a + b - 1, Math.round((a + b) / 2), a + b - 4]; }
		var m = mix(r, right, (w || []).concat(r.sh([right + 1, right - 1, right + 2, right - 2, right + 5, right * 2])).filter(function (v) { return v > 0 && v === Math.round(v); }), 5); if (!m) return null; m = sorted(m, right); m.all = m.all.map(function (v) { return u + v; }); return txt(m, { q: q, why: why });
	}

	/* ========== WORDS ========== */
	function qWord(kind) { return function (r, d, used) {
		var l = bank()[kind], near = l.map(function (x, i) { return i; }).filter(function (i) { return l[i][0] === d && !used[kind + i]; }); if (!near.length) return null; var i = r.p(near), x = l[i], m; used[kind + i] = 1;
		if (kind === "an") { m = mix(r, x[4], r.sh(x[5]), 5); return txt(m, { q: x[1] + " is to " + x[2] + " as " + x[3] + " is to ...", cap: 1, why: x[6] }); }
		if (kind === "odd") { m = mix(r, x[2], x[1], 5); return txt(m, { q: "Which one does not belong with the others?", why: x[3] }); }
		m = mix(r, x[2], r.sh(x[3]), 5); return txt(m, { q: "What does “" + x[1] + "” mean?", why: x[4] });
	}; }

	/* ========== LOGIC ========== */
	var NON = ["blips", "tarns", "mips", "zogs", "lunks", "quims", "dax", "wugs", "fleps", "borts", "nims", "krells"].filter(function (x) { return x !== "quims" && x !== "dax"; });
	/* statements about three groups; a world = which of the 7 kinds of thing (member of A, B, C or not) exist. Every group has at least one member. */
	function holds(s, w) { var x = s[1], y = s[2], any = false, all = true; for (var k = 1; k < 8; k++) if (w >> k & 1 && k >> x & 1) { if (k >> y & 1) any = true; else all = false; } return s[0] === "all" ? all : s[0] === "some" ? any : s[0] === "no" ? !any : !all; }
	var WORLDS = range(256).filter(function (w) { return !(w & 1) && [0, 1, 2].every(function (g) { for (var k = 1; k < 8; k++) if (w >> k & 1 && k >> g & 1) return true; return false; }); });
	function follows(pre, s) { return WORLDS.every(function (w) { return !pre.every(function (p) { return holds(p, w); }) || holds(s, w); }); }
	function sayS(s, n) { return { all: "All " + n[s[1]] + " are " + n[s[2]], some: "Some " + n[s[1]] + " are " + n[s[2]], no: "No " + n[s[1]] + " are " + n[s[2]], not: "Some " + n[s[1]] + " are not " + n[s[2]] }[s[0]] + "."; }
	function qSyll(r, d) {
		var n = r.sh(NON).slice(0, 3), K = d <= 2 ? ["all"] : d === 3 ? ["all", "some"] : ["all", "some", "no", "not"], pre = [[r.p(K), 0, 1], [r.p(K), r.c(d > 3 ? 0.5 : 0) ? 2 : 1, 0]]; pre[1][2] = pre[1][1] === 2 ? 1 : 2;
		if (d >= 3 && pre.every(function (p) { return p[0] === "all"; })) return null; if (!WORLDS.some(function (w) { return pre.every(function (p) { return holds(p, w); }); })) return null;
		var cand = []; ["all", "some", "no", "not"].forEach(function (k) { cand.push([k, 0, 2], [k, 2, 0]); if (k === "all" || k === "not") cand.push([k, 1, 0], [k, 2, 1]); });
		cand = cand.filter(function (c) { return !pre.some(function (p) { return String(p) === String(c); }); });
		var good = cand.filter(function (c) { return follows(pre, c); }), bad = cand.filter(function (c) { return !follows(pre, c); }), none = "None of these must be true", right, opt;
		if (!good.length) { if (d < 4 || r.c(0.6)) return null; right = none; opt = r.sh(bad).slice(0, 4).map(function (c) { return sayS(c, n); }); }
		else { var g = r.p(good); right = sayS(g, n); opt = r.sh(bad).slice(0, 3).map(function (c) { return sayS(c, n); }); if (d >= 4) opt.push(none); else opt = r.sh(bad).slice(0, 4).map(function (c) { return sayS(c, n); }); }
		var m = mix(r, right, opt, 5); if (!m) return null; if (m.all.indexOf(none) >= 0) { m.all.splice(m.all.indexOf(none), 1); m.all.push(none); m.a = m.all.indexOf(right); }
		return txt(m, { q: "These are true. Which sentence must then be true as well? (There is at least one of every kind.)", say: pre.map(function (p) { return sayS(p, n); }), why: right === none ? "You can draw circles for the three groups in a way that keeps both sentences true but breaks each of the others." : "Draw the groups as circles: however you draw them so that both sentences hold, “" + right.replace(/\.$/, "") + "” holds too. The others can be broken." });
	}
	var PPL = ["Ava", "Ben", "Cleo", "Dan", "Eva", "Finn", "Gus", "Hana", "Ivo", "June"];
	function perms(a) { if (a.length < 2) return [a]; var o = []; a.forEach(function (x, i) { perms(a.slice(0, i).concat(a.slice(i + 1))).forEach(function (p) { o.push([x].concat(p)); }); }); return o; }
	function qOrder(r, d) {
		var n = d <= 2 ? 4 : 5, nm = r.sh(PPL).slice(0, n).sort(), all = perms(range(n)), sol = r.p(all), pos = function (p, x) { return p.indexOf(x); }, cl = [], t = 0;
		function clue() { var a = r.n(n), b = r.n(n), k = r.n(d <= 2 ? 2 : 5), A = nm[a], B = nm[b]; if (a === b) return null; var pa = pos(sol, a), pb = pos(sol, b);
			if (k === 0) return pa < pb ? [A + " finished before " + B + ".", function (p) { return pos(p, a) < pos(p, b); }] : null;
			if (k === 1) return pb === pa + 1 ? [B + " came straight after " + A + ".", function (p) { return pos(p, b) === pos(p, a) + 1; }] : null;
			if (k === 2) return pa > 0 && pa < n - 1 ? [A + " was neither first nor last.", function (p) { var q = pos(p, a); return q > 0 && q < n - 1; }] : null;
			if (k === 3) return Math.abs(pa - pb) === 2 ? ["Exactly one person finished between " + (a < b ? A + " and " + B : B + " and " + A) + ".", function (p) { return Math.abs(pos(p, a) - pos(p, b)) === 2; }] : null;
			return Math.abs(pa - pb) !== 1 ? [(a < b ? A + " and " + B : B + " and " + A) + " did not finish next to each other.", function (p) { return Math.abs(pos(p, a) - pos(p, b)) !== 1; }] : null; }
		var left = all; while (left.length > 1 && t++ < 200 && cl.length < 7) { var c = clue(); if (!c || cl.some(function (q) { return q[0] === c[0]; })) continue; var nx = left.filter(c[1]); if (nx.length < left.length) { cl.push(c); left = nx; } } if (left.length !== 1) return null;
		for (var i = 0; i < cl.length; i++) { var rest = cl.slice(0, i).concat(cl.slice(i + 1)); if (all.filter(function (p) { return rest.every(function (q) { return q[1](p); }); }).length === 1) { cl = rest; i = -1; } }
		if (cl.length < (d <= 2 ? 2 : 3) || cl.length > 5) return null; var at = r.n(n), ORD = ["first", "second", "third", "fourth", "fifth"]; if (at === n - 1) ORD[at] = "last"; cl = r.sh(cl);
		return { q: n + " friends ran a race; no two finished together. Who came " + ORD[at] + "?", say: cl.map(function (q) { return q[0]; }), ch: nm.map(function (x) { return { t: x }; }), a: sol[at], why: "Only one order fits every sentence: " + sol.map(function (x) { return nm[x]; }).join(", ") + ".", chk: [sol] };
	}
	function qLiar(r, d) {
		var n = d <= 4 ? 3 : 4, nm = r.sh(PPL).slice(0, n).sort(), st = range(n).map(function (i) { var k = r.n(d <= 3 ? 1 : 3), o = r.p(range(n).filter(function (j) { return j !== i; })), o2 = r.p(range(n).filter(function (j) { return j !== i && j !== o; })), v = r.c(0.6);
			if (k === 0) return [nm[o] + (v ? " always lies." : " always tells the truth."), function (t) { return t[o] !== v; }];
			if (k === 1) return [(o < o2 ? nm[o] + " and " + nm[o2] : nm[o2] + " and " + nm[o]) + (v ? " are the same kind." : " are different kinds."), function (t) { return (t[o] === t[o2]) === v; }];
			var c = r.i(1, n - 1); return ["Exactly " + c + " of us " + (c === 1 ? "is a liar." : "are liars."), function (t) { return t.filter(function (x) { return !x; }).length === c; }]; });
		var sols = range(1 << n).map(function (b) { return range(n).map(function (i) { return !!(b >> i & 1); }); }).filter(function (t) { return st.every(function (s, i) { return s[1](t) === t[i]; }); }); if (sols.length !== 1) return null; var s = sols[0], T = s.map(function (v, i) { return v ? nm[i] : null; }).filter(Boolean); if (!T.length || T.length === n) return null;
		function nameSet(b) { var a = nm.filter(function (x, i) { return b >> i & 1; }); return a.length ? (a.length === n ? "All of them" : a.length === 1 ? "Only " + a[0] : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]) : "Nobody"; }
		var rb = s.reduce(function (a, v, i) { return a | (v ? 1 << i : 0); }, 0), m = mix(r, nameSet(rb), r.sh(range(1 << n).filter(function (b) { return b !== rb; }).map(nameSet)), 5); if (!m) return null;
		return txt(m, { q: "Each person either always tells the truth or always lies. Who tells the truth?", say: st.map(function (q, i) { return nm[i] + ": “" + q[0] + "”"; }), why: "Try each person as a truth teller and follow what that means. Only one way has no contradiction: " + nameSet(rb).replace(/^Only /, "only ") + (T.length === 1 ? " tells" : " tell") + " the truth." });
	}
	var ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", W4 = ["LAMP", "FISH", "ROAD", "MILK", "BIRD", "GOLD", "STAR", "MOON", "DESK", "CAKE", "WIND", "FROG", "SHIP", "BOOK", "HAND", "TREE"];
	function qCode(r, d) {
		var a = r.sh(W4).slice(0, 2), t = d <= 2 ? "shift" : d === 3 ? r.p(["back", "alt"]) : r.p(["mirror", "grow", "revshift"]), k = r.i(1, 3), say;
		function enc(w, kk, tt) { var l = w.split("").map(function (c, i) { var p = ABC.indexOf(c); if (tt === "shift" || tt === "revshift") p += kk; if (tt === "back") p -= kk; if (tt === "alt") p += i % 2 ? -kk : kk; if (tt === "grow") p += i + 1; if (tt === "mirror") p = 25 - p; return ABC[(p + 26) % 26]; }); if (tt === "revshift") l.reverse(); return l.join(""); }
		say = { shift: "Every letter moves " + k + (k === 1 ? " place" : " places") + " forward in the alphabet.", back: "Every letter moves " + k + (k === 1 ? " place" : " places") + " back in the alphabet.", alt: "The letters move " + k + " forward and " + k + " back in turn.", grow: "The first letter moves 1 forward, the second 2, the third 3 and the fourth 4.", mirror: "A becomes Z, B becomes Y, C becomes X and so on.", revshift: "Every letter moves " + k + " forward and the word is then written backwards." }[t];
		var right = enc(a[1], k, t), wr = []; [["shift", k], ["back", k], ["alt", k], ["grow", 1], ["mirror", 1], ["revshift", k], ["shift", k + 1]].forEach(function (x) { var w = enc(a[1], x[1], x[0]); if (enc(a[0], x[1], x[0]) !== enc(a[0], k, t)) wr.push(w); }); wr = r.sh(wr); wr.unshift(right.slice(0, 2) + right[3] + right[2]);
		var m = mix(r, right, wr, 5); if (!m) return null; return txt(m, { q: "In a code, " + a[0] + " is written " + enc(a[0], k, t) + ". How is " + a[1] + " written?", why: say, mono: 1 });
	}
	function qWalk(r, d) {
		var n = d <= 2 ? 2 : d <= 4 ? 4 : 5, DX = [0, 1, 0, -1], DY = [1, 0, -1, 0], NMD = ["north", "east", "south", "west"], f = r.n(4), x = 0, y = 0, say = ["You start facing " + NMD[f] + "."], i; for (i = 0; i < n; i++) { var s = r.i(1, 5); x += DX[f] * s; y += DY[f] * s; say.push("Walk " + s + (s === 1 ? " step." : " steps.")); if (i < n - 1) { var t = r.p([1, 3, 1, 3, 2]); if (d <= 2 && t === 2) t = 1; f = (f + t) % 4; say.push(t === 2 ? "Turn round." : "Turn " + (t === 1 ? "right." : "left.")); } }
		var ns = y > 0 ? "north" : "south", ew = x > 0 ? "east" : "west"; if (!x && !y) return null; function where(a, b) { return !a ? Math.abs(b) + " " + (b > 0 ? "north" : "south") : !b ? Math.abs(a) + " " + (a > 0 ? "east" : "west") : Math.abs(b) + " " + (b > 0 ? "north" : "south") + " and " + Math.abs(a) + " " + (a > 0 ? "east" : "west"); }
		var m = mix(r, where(x, y), r.sh([[-x, y], [x, -y], [-x, -y], [y, x], [x + 1, y], [x, y + 1], [-y, x]].filter(function (p) { return p[0] || p[1]; }).map(function (p) { return where(p[0], p[1]); })), 5); if (!m) return null;
		return txt(m, { q: "Where are you now, counted from the start?", say: [say.join(" ")], why: "Keep two counts, one for north and south and one for east and west: you end " + where(x, y) + "." });
	}

	/* ---------- the tests: which kind and level at which place ---------- */
	var KIND = { matrix: ["Patterns", qMatrix], overlay: ["Patterns", qOverlay], ring: ["Patterns", qRing], rotate: ["Space", qRotate], fold: ["Space", qFold], cubes: ["Space", qCubes], net: ["Space", qNet], series: ["Numbers", qSeries], rule: ["Numbers", qRule], scales: ["Numbers", qScales], story: ["Numbers", qStory], an: ["Words", qWord("an")], odd: ["Words", qWord("odd")], syn: ["Words", qWord("syn")], syll: ["Logic", qSyll], order: ["Logic", qOrder], liar: ["Logic", qLiar], code: ["Logic", qCode], walk: ["Logic", qWalk] };
	var NAME = { matrix: "Picture grid", overlay: "Combined pictures", ring: "Moving marks", rotate: "Turned shape", fold: "Folded paper", cubes: "Counting cubes", net: "Folded cube", series: "Number series", rule: "Number rule", scales: "Scales", story: "Word problem", an: "Word pairs", odd: "Odd one out", syn: "Word meaning", syll: "Conclusions", order: "Finishing order", liar: "Truth or lie", code: "Letter code", walk: "Directions" };
	var DOMS = ["Patterns", "Space", "Numbers", "Words", "Logic"];
	var MODES = {
		full: { name: "Full test", secs: 1800, plan: "matrix1 an1 series1 rotate1 odd1 walk2 cubes2 series2 ring2 an2 code2 matrix2 story2 fold2 syll2 rule2 syn3 order2 matrix3 scales3 rotate3 an3 series3 net3 overlay3 syll3 odd4 fold4 story4 ring4 liar4 series5 matrix5 overlay5 order4 net5" },
		quick: { name: "Quick test", secs: 600, plan: "matrix1 series2 an2 rotate2 matrix3 order2 scales3 syn3 fold3 overlay4 code4 series5" },
		pics: { name: "Without word questions", secs: 1500, plan: "matrix1 series1 rotate1 cubes2 ring2 series2 fold2 rule2 matrix2 walk2 scales2 matrix3 rotate3 series3 net3 order2 overlay3 fold3 rule3 code3 scales4 ring4 matrix4 cubes5 series4 overlay4 net5 series5 matrix5 fold5" }
	};
	function parsePlan(s) { return s.split(" ").map(function (x) { return { k: x.slice(0, -1), d: +x.slice(-1) }; }); }
	function makeQ(kind, d, seed, used) { for (var t = 0; t < 4000; t++) { var q = KIND[kind][1](rng(seed + "|" + t), d, used || {}); if (q) { q.kind = kind; q.dom = KIND[kind][0]; q.d = d; return q; } } throw new Error("no question: " + kind + d + " " + seed); }
	function build(seed, mode) { var M = MODES[mode] || MODES.full, used = {}; return { mode: MODES[mode] ? mode : "full", secs: M.secs, seed: seed, q: parsePlan(M.plan).map(function (p, i) { return makeQ(p.k, p.d, seed + "/" + i + "/" + p.k, used); }) }; }

	/* ---------- scoring ---------- */
	var BD = [0, -2, -1, 0, 1, 2], SLOPE = 1.2;
	function pRight(th, d, nch) { var c = 1 / nch; return c + (1 - c) / (1 + Math.exp(-SLOPE * (th - BD[d]))); }
	/* items [{d, n (choices), ok}] -> {iq, lo, hi, th, se}: average over the abilities that explain the answers, starting from the usual bell curve */
	function estimate(items) { var s0 = 0, s1 = 0, s2 = 0; for (var i = -80; i <= 80; i++) { var th = i / 20, l = -th * th / 2; items.forEach(function (x) { var p = pRight(th, x.d, x.n); l += Math.log(x.ok ? p : 1 - p); }); var w = Math.exp(l + 10); s0 += w; s1 += w * th; s2 += w * th * th; } var m = s1 / s0, se = Math.sqrt(Math.max(0, s2 / s0 - m * m)); return { th: m, se: se, iq: clampIq(100 + 15 * m), lo: clampIq(100 + 15 * (m - se)), hi: clampIq(100 + 15 * (m + se)) }; }
	function clampIq(v) { return Math.max(55, Math.min(145, Math.round(v))); }
	/* answers: array of choice numbers, null / -1 = not answered (counts as wrong) */
	function score(test, ans) {
		var dom = {}, right = 0, blank = 0; DOMS.forEach(function (d) { dom[d] = [0, 0]; });
		var it = test.q.map(function (q, i) { var a = ans[i], ok = a === q.a; if (a == null || a < 0) blank++; dom[q.dom][1]++; if (ok) { right++; dom[q.dom][0]++; } return { d: q.d, n: q.ch.length, ok: ok }; });
		var e = estimate(it); return { mode: test.mode, right: right, total: it.length, blank: blank, dom: dom, iq: e.iq, lo: e.lo, hi: e.hi, ok: it.map(function (x) { return x.ok; }) };
	}
	function erf(x) { var t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; }
	/* share of the usual bell curve below a score */
	function below(iq) { return 0.5 * (1 + erf((iq - 100) / 15 / Math.SQRT2)); }
	function band(iq) { return iq >= 130 ? "far above the middle" : iq >= 115 ? "well above the middle" : iq >= 105 ? "a little above the middle" : iq >= 95 ? "right in the middle" : iq >= 85 ? "a little below the middle" : "below the middle"; }
	function encAns(a, n) { var s = ""; for (var i = 0; i < n; i++) s += a[i] == null || a[i] < 0 ? "-" : String(a[i]); return s; }
	function decAns(s, n) { s = String(s || ""); if (s.length !== n || !/^[-0-5]*$/.test(s)) return null; return s.split("").map(function (c) { return c === "-" ? null : +c; }); }
	/* a result inside a link: mode.iq.lo.hi.seconds.right-per-domain */
	function encRes(r) { return [r.mode, r.iq, r.lo, r.hi, r.secs || 0].concat(DOMS.map(function (d) { return r.dom[d][0] + "-" + r.dom[d][1]; })).join("."); }
	function decRes(s) { var p = String(s || "").split("."); if (p.length !== 10 || !MODES[p[0]]) return null; var n = p.slice(1, 5).map(Number), dom = {}, R = 0, T = 0, ok = n.every(function (v) { return v >= 0 && v < 20000 && v === Math.round(v); }) && n[0] >= 55 && n[0] <= 145; DOMS.forEach(function (d, i) { var q = p[5 + i].split("-").map(Number); if (q.length !== 2 || !(q[0] >= 0 && q[0] <= q[1] && q[1] <= 40)) ok = false; dom[d] = q; R += q[0]; T += q[1]; }); return ok ? { mode: p[0], iq: n[0], lo: n[1], hi: n[2], secs: n[3], dom: dom, right: R, total: T } : null; }
	function newSeed(rand) { var a = "abcdefghijkmnpqrstuvwxyz23456789", s = ""; for (var i = 0; i < 12; i++) s += a[Math.floor(rand() * 32) % 32]; return s; }
	var API = { MODES: MODES, DOMS: DOMS, KIND: KIND, NAME: NAME, build: build, makeQ: makeQ, parsePlan: parsePlan, score: score, estimate: estimate, below: below, band: band, encAns: encAns, decAns: decAns, encRes: encRes, decRes: decRes, newSeed: newSeed, rng: rng, _t: { opposite: opposite, NETS: NETS, canon: canon, flip: flip, turn: turn, unfold: unfold, follows: follows, fits: fits, WORLDS: WORLDS } };
	root.MESIQ = API;
	if (isNode) module.exports = API;
})(typeof window !== "undefined" ? window : globalThis);

/* MES IQ Test: the word questions (all written for this page). Everything else is generated in lib.js.
   an = "A is to B as C is to ?" [level, A, B, C, answer, [4 wrong], why]; odd = [level, [4 that belong], odd one, why]; syn = [level, word, answer, [4 wrong], why] */
(function (root) {
	"use strict";
	var B = {};
	B.an = [
		[1, "puppy", "dog", "kitten", "cat", ["lion", "mouse", "paw", "fur"], "A puppy is a young dog; a kitten is a young cat."],
		[1, "glove", "hand", "sock", "foot", ["shoe", "leg", "wool", "finger"], "A glove covers a hand; a sock covers a foot."],
		[1, "day", "night", "summer", "winter", ["sun", "month", "warm", "spring"], "Day and night are opposites; so are summer and winter."],
		[1, "bird", "nest", "bee", "hive", ["honey", "flower", "wing", "sting"], "A bird lives in a nest; a bee lives in a hive."],
		[1, "eye", "see", "ear", "hear", ["sound", "head", "music", "loud"], "You see with an eye; you hear with an ear."],
		[2, "author", "book", "composer", "symphony", ["piano", "concert", "orchestra", "singer"], "An author writes a book; a composer writes a symphony."],
		[2, "thermometer", "temperature", "scale", "weight", ["kitchen", "balance", "height", "metal"], "A thermometer measures temperature; a scale measures weight."],
		[2, "knife", "cut", "shovel", "dig", ["soil", "garden", "handle", "hole"], "A knife is for cutting; a shovel is for digging."],
		[2, "fish", "school", "wolf", "pack", ["forest", "cub", "den", "howl"], "A group of fish is a school; a group of wolves is a pack."],
		[2, "page", "book", "petal", "flower", ["leaf", "garden", "stem", "vase"], "A page is one part of a book; a petal is one part of a flower."],
		[2, "hungry", "eat", "tired", "sleep", ["bed", "work", "night", "yawn"], "Eating ends hunger; sleeping ends tiredness."],
		[2, "whisper", "shout", "stroll", "sprint", ["walk", "path", "slow", "stand"], "A shout is a strong form of speaking and a whisper a weak one; a sprint is fast and a stroll slow."],
		[3, "drought", "rain", "famine", "food", ["hunger", "farm", "desert", "poverty"], "A drought is a lack of rain; a famine is a lack of food."],
		[3, "sculptor", "chisel", "surgeon", "scalpel", ["hospital", "patient", "nurse", "operation"], "Each uses the tool to cut: a chisel, a scalpel."],
		[3, "island", "water", "oasis", "desert", ["palm", "camel", "lake", "heat"], "An island is surrounded by water; an oasis is surrounded by desert."],
		[3, "prologue", "play", "overture", "opera", ["singer", "ending", "theater", "ticket"], "A prologue opens a play; an overture opens an opera."],
		[3, "archipelago", "island", "constellation", "star", ["sky", "planet", "telescope", "night"], "An archipelago is a group of islands; a constellation is a group of stars."],
		[3, "inch", "length", "ounce", "weight", ["pound", "scale", "distance", "gold"], "An inch is a unit of length; an ounce is a unit of weight."],
		[3, "seed", "plant", "spark", "fire", ["light", "match", "ash", "electricity"], "A seed can grow into a plant; a spark can grow into a fire."],
		[3, "lock", "key", "problem", "solution", ["question", "door", "trouble", "teacher"], "A key opens a lock; a solution opens (solves) a problem."],
		[4, "arid", "moist", "frugal", "wasteful", ["careful", "poor", "thrifty", "generous"], "Arid is the opposite of moist; frugal is the opposite of wasteful."],
		[4, "cartographer", "map", "lexicographer", "dictionary", ["letter", "novel", "library", "law"], "A cartographer makes maps; a lexicographer makes dictionaries."],
		[4, "verbose", "words", "opulent", "wealth", ["poverty", "taste", "color", "opera"], "Verbose means having very many words; opulent means having very much wealth."],
		[4, "fragile", "break", "volatile", "evaporate", ["freeze", "fly", "glow", "sink"], "Something fragile breaks easily; something volatile evaporates easily."],
		[4, "novice", "expert", "sapling", "tree", ["forest", "leaf", "seed", "wood"], "A novice may become an expert; a sapling may become a tree."],
		[4, "quarry", "stone", "orchard", "fruit", ["tree", "farmer", "grass", "fence"], "Stone is taken from a quarry; fruit is taken from an orchard."],
		[5, "ephemeral", "lasting", "taciturn", "talkative", ["silent", "calm", "secret", "angry"], "Ephemeral is the opposite of lasting; taciturn is the opposite of talkative."],
		[5, "apiary", "bees", "aviary", "birds", ["planes", "fish", "eggs", "pilots"], "Bees are kept in an apiary; birds are kept in an aviary."],
		[5, "placate", "anger", "slake", "thirst", ["water", "hunger", "fear", "fire"], "To placate is to calm anger; to slake is to end thirst."],
		[5, "alloy", "metal", "chord", "note", ["song", "string", "piano", "melody"], "An alloy is several metals together; a chord is several notes together."]
	];
	B.odd = [
		[1, ["apple", "banana", "cherry", "grape"], "carrot", "The others are fruit."],
		[1, ["hammer", "saw", "drill", "wrench"], "nail", "The others are tools; a nail is what the tool works on."],
		[1, ["car", "bus", "truck", "tram"], "boat", "The others travel on land."],
		[1, ["red", "green", "yellow", "purple"], "bright", "The others are colors."],
		[2, ["violin", "cello", "harp", "guitar"], "trumpet", "The others have strings; a trumpet is blown."],
		[2, ["whale", "dolphin", "seal", "otter"], "shark", "The others are mammals; a shark is a fish."],
		[2, ["minute", "hour", "week", "second"], "clock", "The others are lengths of time."],
		[2, ["triangle", "square", "hexagon", "pentagon"], "circle", "The others have straight sides."],
		[2, ["eagle", "sparrow", "owl", "crow"], "penguin", "The others can fly."],
		[3, ["oxygen", "iron", "gold", "helium"], "water", "The others are elements; water is a compound."],
		[3, ["poem", "novel", "essay", "letter"], "library", "The others are pieces of writing."],
		[3, ["Paris", "Rome", "Madrid", "Cairo"], "Sydney", "The others are capital cities; Australia's capital is Canberra."],
		[3, ["liter", "gallon", "pint", "cup"], "kilogram", "The others measure volume; a kilogram measures mass."],
		[3, ["Mars", "Venus", "Saturn", "Neptune"], "Moon", "The others are planets that go round the Sun."],
		[4, ["8", "27", "64", "125"], "100", "The others are cubes: 2³, 3³, 4³ and 5³."],
		[4, ["level", "radar", "civic", "rotor"], "motor", "The others read the same backwards."],
		[4, ["meander", "stroll", "saunter", "amble"], "dash", "The others mean to walk slowly."],
		[4, ["17", "23", "41", "59"], "51", "The others are prime numbers; 51 = 3 × 17."],
		[5, ["terse", "laconic", "succinct", "brief"], "garrulous", "The others mean using few words."],
		[5, ["listen", "silent", "enlist", "tinsel"], "tensile", "The others use exactly the letters E I L N S T; tensile has an extra E."],
		[5, ["knight", "gnome", "psalm", "wreath"], "kettle", "The others begin with a silent letter."]
	];
	B.syn = [
		[2, "ancient", "very old", ["very large", "very rare", "very quiet", "very cold"], "Ancient means very old."],
		[2, "vanish", "disappear", ["arrive", "polish", "explode", "win"], "To vanish is to disappear."],
		[2, "reluctant", "unwilling", ["relaxed", "reliable", "related", "eager"], "Reluctant means unwilling."],
		[3, "candid", "honest", ["sweet", "hidden", "colorful", "careless"], "Candid means open and honest."],
		[3, "scarce", "hard to find", ["frightening", "expensive", "badly damaged", "easy to see"], "Scarce means there is little of it."],
		[3, "conceal", "hide", ["cancel", "agree", "freeze", "admit"], "To conceal is to hide."],
		[3, "robust", "strong", ["rude", "round", "red", "rusty"], "Robust means strong and healthy."],
		[4, "mitigate", "make less severe", ["move to another country", "copy exactly", "argue in court", "make stronger"], "To mitigate is to make something less severe."],
		[4, "ambiguous", "having more than one meaning", ["very ambitious", "able to use both hands", "completely false", "easy to understand"], "Ambiguous means that it can be understood in more than one way."],
		[4, "tenacious", "not giving up easily", ["easily scared", "very tense", "ten years old", "quick to forgive"], "Tenacious means holding on firmly."],
		[4, "superfluous", "more than is needed", ["of the best quality", "very liquid", "extremely fast", "hard to believe"], "Superfluous means unnecessary because there is already enough."],
		[5, "obfuscate", "make unclear", ["make official", "remove dust", "refuse politely", "surround"], "To obfuscate is to make something hard to understand."],
		[5, "perfunctory", "done with little care", ["done to perfection", "working by itself", "smelling pleasant", "done in secret"], "Perfunctory means done quickly as a routine, without real interest."],
		[5, "equivocal", "deliberately vague", ["equal in size", "spoken loudly", "having one voice", "perfectly balanced"], "Equivocal means open to more than one reading, often on purpose."]
	];
	root.MESIQBank = B;
	if (typeof module !== "undefined" && module.exports) module.exports = B;
})(typeof window !== "undefined" ? window : globalThis);

/* MES IQ Test page (tool_apps_src/iq-test). Engine: lib.js (MESIQ), word questions: bank.js, server: mes.fm/api/iq.js. window.__iq = debug object. */
(function () {
	"use strict";
	var L = window.MESIQ, root = document.getElementById("iq"); if (!L || !root) return;
	function $(id) { return document.getElementById("iq-" + id); }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function get(k, d) { try { var v = JSON.parse(localStorage.getItem("mes-iq:" + k)); return v == null ? d : v; } catch (e) { return d; } }
	function put(k, v) { try { if (v == null) localStorage.removeItem("mes-iq:" + k); else localStorage.setItem("mes-iq:" + k, JSON.stringify(v)); } catch (e) { /* private window */ } }
	var toastT; function toast(t) { var x = $("toast"); x.textContent = t; x.classList.add("is-on", "show"); clearTimeout(toastT); toastT = setTimeout(function () { x.classList.remove("is-on", "show"); }, 2600); }
	function mmss(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	function rseed() { var b = new Uint8Array(12), i = 0; crypto.getRandomValues(b); return L.newSeed(function () { return (b[i++] % 32) / 32; }); }
	function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
	function day(t) { return new Date(t).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }); }

	/* ---------- server, or a stand-in in this browser on localhost / ?mock=1 ---------- */
	var MOCK = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
	function api(method, x) {
		if (MOCK) return new Promise(function (ok, no) { setTimeout(function () { try { var r = mock(method, x); if (r.error) no(new Error(r.error)); else ok(r); } catch (e) { no(e); } }, 120); });
		var o = method === "GET" ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(x) };
		return fetch("/api/iq" + (method === "GET" ? "?" + new URLSearchParams(x) : ""), o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || "The server did not answer. Try again."); e.status = r.status; throw e; } return j; }); }, function () { throw new Error("No connection. Try again."); });
	}
	function mock(m, x) {
		var d = get("mock", { s: {}, r: {} }), id;
		if (m === "GET") { if (x.r) return d.r[x.r] || { error: "not found" }; var l = Object.keys(d.r).map(function (k) { var e = d.r[k], r = L.decRes(e.res); return { id: k, n: e.n, m: r.mode, iq: r.iq, right: r.right, total: r.total, secs: r.secs, t: e.t }; }).filter(function (e) { return e.m === x.board; }), h = {}; l.forEach(function (e) { h[e.iq] = (h[e.iq] || 0) + 1; }); var rows = l.filter(function (e) { return e.n; }).sort(function (a, b) { return b.iq - a.iq || b.right - a.right || a.secs - b.secs; }); rows.forEach(function (e, i) { e.r = i + 1; }); return { rows: rows, total: rows.length, hist: h, count: l.length }; }
		if (x.a === "start") { id = rseed(); d.s[id] = { seed: rseed(), t: Date.now(), m: x.mode }; put("mock", d); return { id: id, seed: d.s[id].seed, mode: x.mode, secs: L.MODES[x.mode].secs }; }
		if (x.a === "finish") { var s = d.s[x.id]; if (!s) return { error: "This test was already handed in, or it was started too long ago." }; delete d.s[x.id]; var t = L.build(s.seed, s.m), r = L.score(t, L.decAns(x.ans, t.q.length)); r.secs = Math.round((Date.now() - s.t) / 1000); id = rseed(); d.r[id] = { n: "", res: L.encRes(r), t: Date.now() }; put("mock", d); return { rid: id, key: "0", res: L.encRes(r), secs: r.secs, ranked: true, why: "", share: 0.62 }; }
		if (x.a === "name") { d.r[x.rid].n = x.name; put("mock", d); var b = mock("GET", { board: L.decRes(d.r[x.rid].res).mode }), i = b.rows.filter(function (e) { return e.id === x.rid; })[0].r; return { rank: { month: i, all: i } }; }
		if (x.a === "remove") { d.r[x.rid].n = ""; put("mock", d); return { ok: true }; } return { error: "bad request" };
	}

	/* ---------- the running test: R = {mode, seed, id (server) or "", clock, t0, ans, flag, at, seen} ---------- */
	var R = get("run", null), T = null, view = "home", tick = 0, fromList = false, shown = null, hist = get("hist", []), busy = false;
	function keep() { put("run", R); }
	function secs() { return (Date.now() - R.t0) / 1000; }
	function left() { return T.secs - secs(); }
	function open() { return R.ans.reduce(function (a, v, i) { if (v == null) a.push(i); return a; }, []); }
	function begin(mode, clock, seed) {
		if (busy) return; busy = true; stage('<p class="iq-mut">Making your questions…</p>');
		var local = function (note) { go({ id: "", seed: seed || rseed(), mode: mode }, note); };
		function go(s, note) { busy = false; R = { mode: s.mode, seed: s.seed, id: s.id, clock: clock, t0: Date.now(), ans: [], flag: [], at: 0, note: note || "", ch: !!seed }; T = L.build(R.seed, R.mode); R.ans = T.q.map(function () { return null; }); R.flag = T.q.map(function () { return 0; }); keep(); show("test"); }
		if (!clock || seed) return setTimeout(local, 30);
		api("POST", { a: "start", mode: mode }).then(go, function (e) { local("The leaderboard could not be reached (" + e.message + "), so this test is not ranked."); });
	}
	function resume() { T = L.build(R.seed, R.mode); if (!Array.isArray(R.ans) || R.ans.length !== T.q.length) { R = null; keep(); return false; } return true; }
	function stopTick() { clearInterval(tick); tick = 0; }
	function clock() { if (!R || (view !== "test" && view !== "list")) return; var c = $("clock"); if (!R.clock) { c.hidden = true; return; } var l = left(); c.hidden = false; c.textContent = "⏱ " + mmss(l); c.classList.toggle("is-low", l < 120); if (l <= 0 && !busy) { toast("Time is up. Your answers were handed in."); finish(); } }

	/* ---------- drawing ---------- */
	function stage(h) { $("stage").innerHTML = h; }
	function top() { var m = $("main"); if (m.classList.contains("mes-pfill") || m.classList.contains("mes-pside")) { m.scrollTop = 0; $("stage").scrollTop = 0; } else if (m.getBoundingClientRect().top < 0 || (R && view !== "home" && m.getBoundingClientRect().top > window.innerHeight * 0.4)) m.scrollIntoView({ block: "start" }); }
	function show(v) {
		view = v; stopTick(); if (v === "test" || v === "list") { tick = setInterval(clock, 500); clock(); } else $("clock").hidden = true;
		$("listb").hidden = v !== "test"; $("board").hidden = $("mine").hidden = v === "test" || v === "list";
		({ home: home, test: question, list: list, result: result })[v](); top();
	}
	function home() {
		$("title").textContent = "Choose a test"; var last = get("mode", "full"), DS = { full: "Every kind of question. The best estimate.", quick: "A short version with a rougher score.", pics: "Pictures, numbers and logic only. Good if English is not your first language." };
		var c = chal ? '<div class="iq-note"><b>A friend sent you this test.</b> You get exactly the same questions (' + esc(L.MODES[chal.mode].name.toLowerCase()) + ', ' + L.parsePlan(L.MODES[chal.mode].plan).length + " questions). It is not ranked, but you can compare your scores.<div class=\"iq-row\"><button type=\"button\" class=\"tu-btn tu-btn--primary\" data-a=\"chal\">Start my friend's test</button></div></div>" : "";
		stage((R ? '<div class="iq-note is-warn"><b>You have an unfinished test.</b> ' + plural(R.ans.filter(function (v) { return v != null; }).length, "answer") + " so far" + (R.clock ? ", and the clock is still running" : "") + '.<div class="iq-row"><button type="button" class="tu-btn tu-btn--primary" data-a="cont">Continue</button><button type="button" class="tu-btn" data-a="drop">Throw it away</button></div></div>' : "") + c +
			'<p class="iq-note"><b>For fun, not a clinical test.</b> You get a score with a middle of 100, but the levels were set by us and not measured on thousands of people. Real IQ tests are given by a trained person.</p>' +
			'<fieldset class="iq-modes"><legend class="iq-h3">Which one?</legend>' + Object.keys(L.MODES).map(function (k) { var m = L.MODES[k]; return '<label class="iq-mode"><input type="radio" name="iq-mode" value="' + k + '"' + (k === last ? " checked" : "") + "><b>" + m.name + "</b><span>" + L.parsePlan(m.plan).length + " questions, " + m.secs / 60 + ' minutes</span><span class="iq-mut">' + DS[k] + "</span></label>"; }).join("") + "</fieldset>" +
			'<label class="iq-check"><input type="checkbox" id="iq-noclock"> Practice without a clock (not ranked)</label>' +
			'<div class="iq-row"><button type="button" class="tu-btn tu-btn--primary iq-big" data-a="start">Start the test</button></div>' +
			'<p class="iq-mut">You can skip questions, go back and change answers. Before you hand in, you see a list of all questions. An empty answer counts as wrong, so a guess is never worse. Paper and a pencil are fine, a calculator is not.</p>');
		paintBoard(); paintHist();
	}
	function strip() { return '<div class="iq-strip" role="group" aria-label="Questions">' + T.q.map(function (q, i) { return '<button type="button" data-go="' + i + '" class="' + (R.ans[i] != null ? "is-ans" : "") + (R.flag[i] ? " is-flag" : "") + '"' + (i === R.at ? ' aria-current="true"' : "") + ' aria-label="Question ' + (i + 1) + (R.ans[i] != null ? ", answered" : ", no answer yet") + (R.flag[i] ? ", marked" : "") + '"><i></i></button>'; }).join("") + "</div>"; }
	function body(q) { return (q.big ? '<p class="iq-bignum">' + esc(q.big) + "</p>" : "") + (q.say ? '<ul class="iq-say">' + q.say.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ul>" : ""); }
	function ask(q) { return esc(q.cap ? q.q[0].toUpperCase() + q.q.slice(1) : q.q); }
	function question() {
		var i = R.at, q = T.q[i], n = T.q.length, pics = !!q.ch[0].svg, short = !pics && q.ch.every(function (c) { return c.t.length < 9; }); $("title").textContent = "Question " + (i + 1) + " of " + n;
		stage((R.note && i === 0 ? '<p class="iq-note is-warn">' + esc(R.note) + "</p>" : "") + strip() + '<div class="iq-qbox' + (q.fig ? " has-fig" : "") + (q.wide ? " is-wide" : "") + (q.small ? " is-small" : "") + '"><div class="iq-ask"><p class="iq-mut">' + q.dom + " · " + L.NAME[q.kind] + '</p><p class="iq-q" id="iq-q" tabindex="-1">' + ask(q) + "</p>" + body(q) + "</div>" + (q.fig ? '<div class="iq-fig">' + q.fig + "</div>" : "") +
			'<div class="iq-chs' + (pics ? " is-pics" : short ? " is-short" : "") + '" role="radiogroup" aria-labelledby="iq-q">' + q.ch.map(function (c, j) { var on = R.ans[i] === j; return '<button type="button" class="iq-ch" role="radio" data-c="' + j + '" aria-checked="' + on + '" tabindex="' + (on || (R.ans[i] == null && !j) ? 0 : -1) + '"' + (c.svg ? ' aria-label="Picture ' + (j + 1) + '"' : "") + '><kbd aria-hidden="true">' + (j + 1) + "</kbd>" + (c.svg || "<span>" + esc(c.t) + "</span>") + "</button>"; }).join("") + "</div></div>" +
			'<div class="iq-nav"><button type="button" class="tu-btn" data-a="back"' + (i ? "" : " disabled") + '>← Back</button><button type="button" class="tu-btn" data-a="flag" aria-pressed="' + !!R.flag[i] + '">🔖 ' + (R.flag[i] ? "Marked" : "Look again later") + "</button>" + (fromList || i === n - 1 ? '<button type="button" class="tu-btn tu-btn--primary iq-next" data-a="list">' + (fromList ? "Back to the list" : "Check and hand in") + "</button>" : "") + (i < n - 1 ? '<button type="button" class="tu-btn' + (fromList ? "" : ' tu-btn--primary iq-next') + '" data-a="next" id="iq-nextb">' + (R.ans[i] == null ? "Skip →" : "Next →") + "</button>" : "") + "</div>" + '<p class="iq-mut iq-hide">Keys: 1 to ' + q.ch.length + " to choose, Enter for the next question.</p>");
	}
	function pick(j) { if (view !== "test" || !T.q[R.at].ch[j]) return; R.ans[R.at] = R.ans[R.at] === j ? null : j; keep(); [].forEach.call(root.querySelectorAll(".iq-ch"), function (b, k) { b.setAttribute("aria-checked", String(R.ans[R.at] === k)); b.tabIndex = (R.ans[R.at] == null ? 0 : R.ans[R.at]) === k ? 0 : -1; }); var s = root.querySelector('.iq-strip [data-go="' + R.at + '"]'); s.classList.toggle("is-ans", R.ans[R.at] != null); if ($("nextb")) $("nextb").textContent = R.ans[R.at] == null ? "Skip →" : "Next →"; }
	function goTo(i) { R.at = Math.max(0, Math.min(T.q.length - 1, i)); keep(); show("test"); var q = $("q"); if (q) q.focus({ preventScroll: true }); }
	function list() {
		var o = open(), fl = R.flag.filter(Boolean).length, n = T.q.length; $("title").textContent = "Check your answers"; fromList = true;
		stage('<div class="iq-sum"><span>' + (n - o.length) + " of " + n + " answered</span>" + (o.length ? '<span class="is-open">' + o.length + " without an answer</span>" : "") + (fl ? "<span>🔖 " + fl + " marked</span>" : "") + "</div><p>Press a question to go to it. You can come back here at any time.</p>" +
			'<div class="iq-row">' + (o.length ? '<button type="button" class="tu-btn" data-a="firstopen">Go to the first one without an answer</button>' : "") + '<button type="button" class="tu-btn tu-btn--primary" data-a="finish">' + (o.length ? "Hand in with " + o.length + " empty" : "Hand in my answers") + "</button></div>" +
			'<ol class="iq-list">' + T.q.map(function (q, i) { var a = R.ans[i], c = a == null ? null : q.ch[a]; return '<li><button type="button" class="iq-it' + (c ? "" : " is-open") + '" data-go="' + i + '"><span class="iq-num">' + (i + 1) + "</span><span>" + (R.flag[i] ? "🔖 " : "") + L.NAME[q.kind] + "<small>" + (!c ? "No answer yet" : c.svg ? "Your answer: picture " + (a + 1) : "Your answer: " + esc(c.t)) + "</small></span>" + (c && c.svg ? c.svg : "") + "</button></li>"; }).join("") + "</ol>" +
			(n > 12 ? '<div class="iq-row"><button type="button" class="tu-btn tu-btn--primary" data-a="finish">' + (o.length ? "Hand in with " + o.length + " empty" : "Hand in my answers") + "</button></div>" : ""));
	}

	/* ---------- handing in, results ---------- */
	function finish() {
		if (busy || !R) return; busy = true; stopTick(); var t = Math.round(R.clock ? Math.min(T.secs, secs()) : secs()), ans = L.encAns(R.ans, T.q.length), r = L.score(T, R.ans), run = R; r.secs = t;
		var rec = { t: Date.now(), res: L.encRes(r), seed: R.seed, ans: ans, clock: R.clock ? 1 : 0, note: R.id ? "" : R.ch ? "Your friend's questions: not ranked." : R.clock ? "Not ranked: the leaderboard could not be reached when you started." : "Practice without a clock: not ranked." };
		function done() { busy = false; if (R === run) { R = null; keep(); } fromList = false; hist.unshift(rec); hist = hist.slice(0, 60); put("hist", hist); shown = rec; show("result"); }
		if (!R.id) return done(); stage('<p class="iq-mut">Checking your answers…</p>');
		(function send(tries) { api("POST", { a: "finish", id: run.id, mode: run.mode, ans: ans }).then(function (s) { rec.res = s.res; rec.rid = s.rid; rec.key = s.key; rec.ranked = s.ranked ? 1 : 0; rec.share = s.share; rec.note = s.why ? "Not ranked: " + s.why : ""; done(); }, function (e) { if (tries && !e.status) return setTimeout(function () { send(tries - 1); }, 1500); rec.note = "Not ranked: " + e.message; done(); }); })(2);
	}
	function curve(r) { var W = 520, H = 190, x = function (q) { return (q - 50) / 100 * W; }, y = function (q) { return 150 - 120 * Math.exp(-Math.pow((q - 100) / 15, 2) / 2); }, p = "", f = "M0 150", q; for (q = 50; q <= 150; q++) { p += (q === 50 ? "M" : "L") + x(q).toFixed(1) + " " + y(q).toFixed(1); if (q <= r.iq) f += "L" + x(q).toFixed(1) + " " + y(q).toFixed(1); } f += "L" + x(r.iq) + " 150Z"; var tx = Math.max(60, Math.min(W - 60, x(r.iq)));
		return '<svg class="iq-curve" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Bell curve with your score at ' + r.iq + '"><path d="' + f + '" fill="var(--iq-pick)"/><path d="M' + x(r.lo) + " 150H" + x(r.hi) + '" stroke="var(--iq-bar)" stroke-width="7" stroke-linecap="round"/><path d="' + p + '" fill="none" stroke="var(--iq-bar)" stroke-width="3"/><path d="M' + x(r.iq) + " 150V" + (y(r.iq) - 8) + '" stroke="var(--iq-ink)" stroke-width="3"/><text class="iq-you" text-anchor="middle" x="' + tx + '" y="' + Math.max(16, y(r.iq) - 14) + '">' + r.iq + "</text>" + [70, 85, 100, 115, 130].map(function (v) { return '<text text-anchor="middle" x="' + x(v) + '" y="176">' + v + "</text>"; }).join("") + "</svg>"; }
	function resHead(r) { var b = L.below(r.iq); return '<div class="iq-res"><div class="iq-score"><span class="iq-mut">Score</span><b>' + r.iq + "</b><strong>" + L.band(r.iq)[0].toUpperCase() + L.band(r.iq).slice(1) + '</strong><p class="iq-mut">Likely between ' + r.lo + " and " + r.hi + "</p></div><div>" + curve(r) + '<p class="iq-mut">On the usual bell curve ' + (b * 100 < 1 ? "less than 1" : Math.min(99, Math.round(b * 100))) + "% of people score below " + r.iq + ". The thick line shows the likely range.</p></div></div>" + '<div class="iq-sum"><span>' + r.right + " of " + r.total + " right</span><span>⏱ " + mmss(r.secs) + "</span><span>" + L.MODES[r.mode].name + "</span></div>" + '<div class="iq-dom">' + L.DOMS.filter(function (d) { return r.dom[d][1]; }).map(function (d) { var v = r.dom[d]; return "<b>" + d + '</b><div class="iq-track"><i style="width:' + Math.round(v[0] / v[1] * 100) + '%"></i></div><span>' + v[0] + " / " + v[1] + "</span>"; }).join("") + "</div>"; }
	var wrongOnly = true;
	function result() {
		var h = shown, r = L.decRes(h.res); $("title").textContent = h.friend ? "A shared result" : "Your result";
		if (h.friend) { stage((h.n ? "<p><b>" + esc(h.n) + "</b> took this test on " + day(h.t) + ".</p>" : "") + resHead(r) + (h.typed ? '<p class="iq-mut">This result comes from the link itself and was not checked.</p>' : '<p class="iq-mut">Checked by mes.fm.</p>') + '<div class="iq-row"><button type="button" class="tu-btn tu-btn--primary iq-big" data-a="home">Take the test yourself</button></div><p class="iq-note"><b>For fun, not a clinical test.</b></p>'); paintBoard(); paintHist(); return; }
		stage(resHead(r) + (h.share != null ? "<p>You did better than <b>" + Math.round(h.share * 100) + "%</b> of the people who took this test on mes.fm.</p>" : "") + '<p class="iq-note"><b>For fun, not a clinical test.</b> The levels are our own estimate, so an official test could give a clearly different number.</p>' +
			(h.ranked ? '<h3 class="iq-h3">Put it on the leaderboard</h3><div id="iq-rank"></div>' : h.note ? '<p class="iq-mut">' + esc(h.note) + "</p>" : "") +
			'<h3 class="iq-h3">Share or save</h3><div class="iq-row">' + (window.MESScoreShare ? '<button type="button" class="tu-btn tu-btn--primary" data-a="share">' + esc(window.MESScoreShare.label()) + "</button>" : "") + '<button type="button" class="tu-btn" data-a="link">🔗 Copy link to my result</button><button type="button" class="tu-btn" data-a="chalink">🤝 Send a friend the same questions</button><button type="button" class="tu-btn" data-a="hive">⬢ Save to Hive</button><button type="button" class="tu-btn" data-a="home">Another test</button></div><div id="iq-hbox"></div>' +
			'<h3 class="iq-h3">All questions and answers</h3><div class="tu-chips"><button type="button" class="tu-chip" data-a="wrong" aria-pressed="' + wrongOnly + '">Only the ones I missed</button><button type="button" class="tu-chip" data-a="all" aria-pressed="' + !wrongOnly + '">All</button></div><div id="iq-answers"></div>');
		rankBox(); answers(); paintBoard(); paintHist();
	}
	function answers() {
		var h = shown, r = L.decRes(h.res), t; try { t = L.build(h.seed, r.mode); } catch (e) { return; } var a = L.decAns(h.ans, t.q.length); if (!a) return; if (L.score(t, a).right !== r.right) { $("answers").innerHTML = '<p class="iq-mut">The questions were changed since this test, so they cannot be shown any more.</p>'; return; }
		var one = function (q, j) { var c = j == null ? null : q.ch[j]; return !c ? "<b>nothing</b>" : c.svg ? c.svg : "<b>" + esc(c.t) + "</b>"; };
		var s = t.q.map(function (q, i) { var ok = a[i] === q.a; if (ok && wrongOnly) return ""; return '<div class="iq-ans' + (ok ? " is-ok" : "") + (q.wide ? " is-wide" : "") + (q.small ? " is-small" : "") + '"><p><span class="iq-tag">' + (ok ? "✓ Right" : a[i] == null ? "– No answer" : "✗ Wrong") + '</span> <span class="iq-mut">Question ' + (i + 1) + " · " + L.NAME[q.kind] + " · level " + q.d + '</span></p><p class="iq-q">' + ask(q) + "</p>" + body(q) + (q.fig ? '<div class="iq-fig">' + q.fig + "</div>" : "") + '<div class="iq-two">' + (ok ? "" : "<div>Your answer: " + one(q, a[i]) + "</div>") + "<div>Right answer: " + one(q, q.a) + '</div></div><p class="iq-why">' + esc(q.why) + "</p></div>"; }).join("");
		$("answers").innerHTML = s || "<p>You got every question right. 🎉</p>";
	}
	function rankBox(msg, bad) {
		var b = $("rank"), h = shown; if (!b) return;
		b.innerHTML = (h.name ? "<p>You are on the leaderboard as <b>" + esc(h.name) + "</b>" + (h.rank && h.rank.all ? ": <b>number " + h.rank.all + "</b> of all time" + (h.rank.month ? ", number " + h.rank.month + " this month" : "") : "") + '.</p><div class="iq-row"><button type="button" class="tu-btn" data-a="unname">Take my name off</button></div>' :
			'<div class="iq-row"><input id="iq-name" class="tu-input iq-in" type="text" maxlength="24" autocomplete="nickname" aria-label="Name for the leaderboard" placeholder="Name or nickname" value="' + esc(get("name", "")) + '"><button type="button" class="tu-btn tu-btn--primary" data-a="name">Add my name</button></div><p class="iq-mut">Everyone can see the name, the score and the time. Leave it empty if you do not want that.</p>') + (msg ? '<p class="' + (bad ? "iq-err" : "iq-mut") + '" role="status">' + esc(msg) + "</p>" : "");
	}
	function setName(off) {
		var h = shown, n = off ? "" : $("name").value.trim(); if (!off && !n) return rankBox("Type a name first.", 1); if (!off) put("name", n);
		api("POST", off ? { a: "remove", rid: h.rid, key: h.key } : { a: "name", rid: h.rid, key: h.key, name: n }).then(function (r) { h.name = n; h.rank = r.rank || null; put("hist", hist); bmode = L.decRes(h.res).mode; if (shown === h) rankBox(off ? "Your name is off the leaderboard." : ""); paintBoard(true); }, function (e) { if (shown === h) rankBox(e.message, 1); });
	}
	function link(h) { return "https://mes.fm/iq-test?" + (h.rid ? "r=" + h.rid : "v=" + h.res); }
	function copy(t, ok) { var f = function () { window.prompt("Copy this:", t); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast(ok); }, f); else f(); }
	function share() {
		var h = shown, r = L.decRes(h.res); window.MESScoreShare.open({ game: "iq-test", name: "MES IQ Test", accent: "#3451b2", icon: "/iq-test/img/logo.png", tag: "iqtest", url: link(h), title: String(r.iq), sub: (r.mode === "pics" ? "No words" : L.MODES[r.mode].name) + ", just for fun", stats: [["Right", r.right + " / " + r.total], ["Time", mmss(r.secs)]].concat(L.DOMS.filter(function (d) { return r.dom[d][1]; }).slice(0, 4).map(function (d) { return [d, r.dom[d][0] + " / " + r.dom[d][1]]; })), text: "🧠 I scored " + r.iq + " on the MES IQ Test (" + r.right + " of " + r.total + " right in " + mmss(r.secs) + "). It is just for fun.",
			board: { w: 100, h: 80, draw: function (c) { var q, y = function (q) { return 66 - 52 * Math.exp(-Math.pow((q - 100) / 15, 2) / 2); }; c.fillStyle = "#ffffff"; c.fillRect(0, 0, 100, 80); c.fillStyle = "#cfdafb"; c.beginPath(); c.moveTo(0, 66); for (q = 50; q <= r.iq; q++) c.lineTo(q - 50, y(q)); c.lineTo(r.iq - 50, 66); c.fill(); c.strokeStyle = "#3451b2"; c.lineWidth = 1.2; c.beginPath(); for (q = 50; q <= 150; q++) c[q === 50 ? "moveTo" : "lineTo"](q - 50, y(q)); c.stroke(); c.strokeStyle = "#1e2733"; c.beginPath(); c.moveTo(r.iq - 50, 66); c.lineTo(r.iq - 50, 11); c.stroke(); c.fillStyle = "#1e2733"; c.textAlign = "center"; c.font = "800 7px system-ui,sans-serif"; c.fillText(r.iq, Math.max(8, Math.min(92, r.iq - 50)), 9); c.font = "4px system-ui,sans-serif"; c.fillStyle = "#56606e";[70, 85, 100, 115, 130].forEach(function (v) { c.fillText(v, v - 50, 73); }); } } });
	}

	/* ---------- saves on Hive: the list of results, locked with the visitor's key unless they say otherwise ---------- */
	function hiveBox(box, msg, bad) {
		var HS = window.MESHiveStore, HV = window.MESHive; if (!HS || !HV) { box.innerHTML = '<p class="iq-mut">The Hive part did not load.</p>'; return; } var u = HV.user && HV.user();
		box.innerHTML = '<div class="iq-note"><p>Saves your list of results to the Hive blockchain with your Hive account. Everything on Hive is public and stays forever, so the copy is locked with your key unless you switch that off.</p>' + (u ? '<label class="iq-check"><input type="checkbox" class="iq-lock" checked> Lock it so only I can read it</label><div class="iq-row"><b>@' + esc(u.name) + '</b><button type="button" class="tu-btn tu-btn--primary" data-h="save">Save ' + plural(hist.length, "result") + '</button><button type="button" class="tu-btn" data-h="load">Open my last save</button></div>' : '<div class="iq-row"><input type="text" class="tu-input iq-in iq-hname" autocapitalize="off" autocomplete="username" spellcheck="false" aria-label="Hive name" placeholder="Hive name"><button type="button" class="tu-btn tu-btn--primary" data-h="login">Log in with Hive</button></div>') + '<p role="status" class="iq-hmsg ' + (bad ? "iq-err" : "iq-mut") + '">' + esc(msg || "") + "</p></div>";
		function say(t, b) { var m = box.querySelector(".iq-hmsg"); if (m) { m.textContent = t; m.className = "iq-hmsg " + (b ? "iq-err" : "iq-mut"); } } function err(e) { say(e.message || String(e), 1); }
		box.onclick = function (e) {
			var b = e.target.closest("[data-h]"); if (!b) return; var a = b.getAttribute("data-h");
			if (a === "login") { say("Confirm in Keychain…"); HV.login(box.querySelector(".iq-hname").value.trim().toLowerCase().replace(/^@/, "")).then(function () { hiveBox(box); }, err); }
			if (a === "save") { var lock = box.querySelector(".iq-lock").checked; if (lock && !HS.canEncrypt()) return say("This login cannot lock the copy. Use the Keychain browser extension, or switch the lock off.", 1); if (!hist.length) return say("There is no result to save yet.", 1); HS.save("iq-test", "results", JSON.stringify({ v: 1, hist: hist.map(function (h) { return { t: h.t, res: h.res, seed: h.seed, ans: h.ans, clock: h.clock }; }) }), { encrypt: lock, onProgress: say }).then(function () { say("Saved to Hive" + (lock ? ", locked with your key." : ". Everyone can read it.")); }, err); }
			if (a === "load") { say("Looking…"); HS.list(u.name, {}).then(function (l) { l = (l.saves || l).filter(function (s) { return s.app === "iq-test"; }); if (!l.length) return say("Nothing is saved there yet."); return HS.load(l[0]).then(function (t) { var n = merge(typeof t === "string" ? t : t.data || t.text); hiveBox(box, plural(n, "result") + " added."); paintHist(); }); }).catch(err); }
		};
	}
	function merge(text) { var d = JSON.parse(text), have = {}, n = 0; hist.forEach(function (h) { have[h.t] = 1; }); (d.hist || []).forEach(function (h) { if (h && h.t > 0 && !have[h.t] && L.decRes(h.res) && /^[a-z0-9]{12}$/.test(h.seed) && /^[-0-5]{0,60}$/.test(h.ans)) { hist.push({ t: +h.t, res: String(h.res), seed: h.seed, ans: h.ans, clock: h.clock ? 1 : 0, note: "" }); n++; } }); hist.sort(function (a, b) { return b.t - a.t; }); hist = hist.slice(0, 60); put("hist", hist); return n; }

	/* ---------- leaderboard and own results ---------- */
	var bmode = "full", bper = "all", bn = 0;
	function paintBoard() {
		$("btabs").innerHTML = Object.keys(L.MODES).map(function (k) { return '<button type="button" class="tu-chip" data-m="' + k + '" aria-pressed="' + (k === bmode) + '">' + L.MODES[k].name + "</button>"; }).join("") + '<button type="button" class="tu-chip" data-p="' + (bper === "all" ? "month" : "all") + '" aria-pressed="' + (bper === "month") + '">Only this month</button>';
		var my = ++bn, mine = {}; hist.forEach(function (h) { if (h.rid) mine[h.rid] = 1; }); if (!$("brows").innerHTML) $("brows").innerHTML = '<p class="iq-mut">Loading…</p>';
		api("GET", { board: bmode, p: bper }).then(function (b) { if (my !== bn) return; $("brows").innerHTML = (b.rows.length ? '<table class="iq-tab"><thead><tr><th class="n">#</th><th>Name</th><th class="n">Score</th><th class="n">Right</th><th class="n">Time</th></tr></thead><tbody>' + b.rows.slice(0, 100).map(function (e) { return "<tr" + (mine[e.id] ? ' class="is-me"' : "") + '><td class="n">' + e.r + "</td><td>" + esc(e.n) + '</td><td class="n">' + e.iq + '</td><td class="n">' + e.right + "/" + e.total + '</td><td class="n">' + mmss(e.secs) + "</td></tr>"; }).join("") + "</tbody></table>" : "<p>Nobody is on this list yet. Be the first!</p>") + '<p class="iq-mut">' + (b.count ? plural(b.count, "ranked test") + " taken so far. " : "") + "Same score: more right answers first, then less time.</p>"; }, function (e) { if (my === bn) $("brows").innerHTML = '<p class="iq-mut">The leaderboard cannot be shown right now. ' + esc(e.message) + "</p>"; });
	}
	function paintHist() {
		if (!hist.length) { $("hist").innerHTML = '<p class="iq-mut">Your results show up here. They stay in this browser.</p><div class="iq-row"><button type="button" class="tu-btn" data-a="hive2">⬢ Open results saved on Hive</button></div><div id="iq-hbox2"></div>'; return; }
		$("hist").innerHTML = '<table class="iq-tab"><thead><tr><th>Date</th><th>Test</th><th class="n">Score</th><th class="n">Right</th><th></th></tr></thead><tbody>' + hist.map(function (h, i) { var r = L.decRes(h.res); return "<tr><td>" + day(h.t) + "</td><td>" + L.MODES[r.mode].name + (h.clock ? "" : ", no clock") + '</td><td class="n">' + r.iq + '</td><td class="n">' + r.right + "/" + r.total + '</td><td class="n"><button type="button" class="tu-btn" data-see="' + i + '">Open</button></td></tr>'; }).join("") + '</tbody></table><div class="iq-row"><button type="button" class="tu-btn" data-a="hive2">⬢ Save to or open from Hive</button><button type="button" class="tu-btn" data-a="clear">Clear this list</button></div><div id="iq-hbox2"></div>';
	}

	/* ---------- clicks and keys ---------- */
	var ACT = {
		start: function () { var m = root.querySelector('input[name="iq-mode"]:checked').value; put("mode", m); fromList = false; begin(m, !$("noclock").checked); },
		chal: function () { fromList = false; begin(chal.mode, true, chal.seed); }, cont: function () { if (resume()) { fromList = false; show("test"); } else show("home"); }, drop: function () { R = null; keep(); show("home"); },
		back: function () { goTo(R.at - 1); }, next: function () { goTo(R.at + 1); }, flag: function () { R.flag[R.at] = R.flag[R.at] ? 0 : 1; keep(); question(); }, list: function () { show("list"); }, firstopen: function () { goTo(open()[0]); }, finish: finish,
		home: function () { shown = null; chal = null; if (location.search && !/mock=1/.test(location.search)) history.replaceState(null, "", location.pathname); show("home"); }, wrong: function () { wrongOnly = true; chips(); }, all: function () { wrongOnly = false; chips(); },
		name: function () { setName(); }, unname: function () { setName(true); }, share: share, link: function () { copy(link(shown), "Link copied"); }, chalink: function () { copy("https://mes.fm/iq-test?q=" + L.decRes(shown.res).mode + "." + shown.seed, "Link copied: the same questions, without your answers"); },
		hive: function () { hiveBox($("hbox")); }, hive2: function () { hiveBox($("hbox2")); }, clear: function () { if (window.confirm("Remove all results from this browser?")) { hist = []; put("hist", hist); paintHist(); } }
	};
	function chips() { [].forEach.call(root.querySelectorAll('[data-a="wrong"],[data-a="all"]'), function (b) { b.setAttribute("aria-pressed", String((b.getAttribute("data-a") === "wrong") === wrongOnly)); }); answers(); }
	root.addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b || b.disabled || busy) return; var a = b.getAttribute("data-a");
		if (b.id === "iq-listb") return show("list"); if (a && ACT[a]) return ACT[a]();
		if (b.hasAttribute("data-c")) return pick(+b.getAttribute("data-c")); if (b.hasAttribute("data-go")) return goTo(+b.getAttribute("data-go"));
		if (b.hasAttribute("data-m")) { bmode = b.getAttribute("data-m"); return paintBoard(); } if (b.hasAttribute("data-p")) { bper = b.getAttribute("data-p"); return paintBoard(); } if (b.hasAttribute("data-see")) { shown = hist[+b.getAttribute("data-see")]; show("result"); $("main").scrollIntoView({ block: "start" }); }
	});
	document.addEventListener("keydown", function (e) {
		if (view !== "test" || busy || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; var n = T.q[R.at].ch.length, on = e.target.closest && e.target.closest(".iq-ch");
		if (/^[1-6]$/.test(e.key) && +e.key <= n) { e.preventDefault(); if (R.ans[R.at] !== +e.key - 1) pick(+e.key - 1); }
		else if (on && /^Arrow/.test(e.key)) { e.preventDefault(); var j = (+on.getAttribute("data-c") + (/Right|Down/.test(e.key) ? 1 : n - 1)) % n; if (R.ans[R.at] !== j) pick(j); root.querySelectorAll(".iq-ch")[j].focus(); }
		else if (e.key === "Enter" && (on ? R.ans[R.at] === +on.getAttribute("data-c") : !e.target.closest("button, a"))) { e.preventDefault(); if (fromList || R.at === T.q.length - 1) show("list"); else goTo(R.at + 1); }
	});
	function panel() { if (window.MESPanel) window.MESPanel.add($("main"), { bar: $("bar"), stage: $("stage"), title: "IQ Test" }); }
	if (window.MESPanel) panel(); else window.addEventListener("load", panel);

	var P = new URLSearchParams(location.search), chal = null, m = /^(full|quick|pics)\.([a-z0-9]{12})$/.exec(P.get("q") || ""); if (m) chal = { mode: m[1], seed: m[2] };
	if (R) { try { if (!resume()) R = null; } catch (e) { R = null; } }
	if (L.decRes(P.get("v"))) { shown = { friend: 1, typed: 1, res: P.get("v") }; show("result"); }
	else if (/^[a-z0-9]{12}$/.test(P.get("r") || "")) { stage('<p class="iq-mut">Loading the result…</p>'); api("GET", { r: P.get("r") }).then(function (e) { if (!L.decRes(e.res)) throw 0; shown = { friend: 1, res: e.res, n: e.n, t: e.t }; show("result"); }).catch(function () { show("home"); toast("That result is not kept any more."); }); }
	else show("home");
	window.__iq = { L: L, st: function () { return { R: R, T: T, view: view, shown: shown, hist: hist }; }, pick: pick, goTo: goTo, show: show, finish: finish, fill: function (ok) { T.q.forEach(function (q, i) { R.ans[i] = i % 10 < ok ? q.a : i % 7 ? (q.a + 1) % q.ch.length : null; }); keep(); } };
})();
