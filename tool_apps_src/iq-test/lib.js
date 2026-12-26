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
