/* MES Bubble Burst (mes.fm/dyeburst, called MES Dyeburst until 2026-12-23): the rules, with no page code. window.MESDye / module.exports.
   BYTE-IDENTICAL COPY at mes.fm/api/_dyeburst-lib.js (the leaderboard replays saved games with it): cp after editing, the tests check.
   Deterministic on purpose: only + - * / sqrt and whole numbers (own sine / cosine, own random numbers), so every browser and the server
   get the same game from the same seed and the same list of actions.

   Units: a bubble has radius 1, so the board is 22 wide. Rows alternate 11 and 10 bubbles; `off` says whether row 0 is a short row
   (a row pushed in from the top flips it). A cell is 0 empty, 1-7 a colour, STONE 8, PURSE 9, STEEL 10 (a lowered ceiling),
   11-17 a frozen colour. Shots: an angle code 0-1600 = -80.0 to +80.0 degrees from straight up, in tenths of a degree.

   Modes: "l" a level (clear every colour with the shots given), "e" endless, "d" the daily board (50 shots, same for everyone),
   "z" relax (no limits). One game = mode + seed + actions; act(g, code) plays one action and returns what happened. */
(function () {
	"use strict";
	var COLS = 11, ROWS = 17, DEAD = 13, H = Math.sqrt(3), W = 22, N = COLS * ROWS;
	var SX = 11, SY = 1 + DEAD * H + 2.2, HIT = 1.74, BURN = 1.5;
	var STONE = 8, PURSE = 9, STEEL = 10, ICE = 10;             // frozen colour c = ICE + c
	var RAINBOW = 20, BOMB = 21, FIRE = 22;
	var DAILY_SHOTS = 50, MAX_A = 7600, MID = 800, AMAX = 1600;
	var LOW = 80, HIGH = 1520;                                       // +-72 degrees: what the page lets you aim at (flatter shots only ping-pong between the walls)
	/* what coins buy (coins are only ever earned by popping bubbles) */
	var COST = { dye: 10, brush: 12, bucket: 30, rainbow: 25, bomb: 35, fire: 50, aim: 15, undo: 20, hint: 10, more: 40 };
	var FIRST = 8;                                                  // rows on a fresh daily / endless / relax board
	var AIM_SHOTS = 6, MORE_SHOTS = 5, START = 30, HIST = 12;
	/* action codes (0-4095, two characters each in a saved game) */
	var A = { swap: 1700, undo: 1701, aim: 1702, more: 1703, hint: 1704, dye: 1710, rainbow: 1720, bomb: 1721, fire: 1722, cancel: 1723, bucket: 1730, paint: 1800 };

	/* ---------- numbers ---------- */
	function hash(str) {
		var h = 1779033703 ^ str.length;
		for (var i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
		h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
		return (h ^ (h >>> 16)) >>> 0;
	}
	/* mulberry32: the state is g.rs, so it is part of every snapshot */
	function rnd(g, n) {
		g.rs = (g.rs + 0x6D2B79F5) | 0;
		var t = g.rs;
		t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return (((t ^ (t >>> 14)) >>> 0) % n);
	}
	var DIR = [];
	function dir(a) {                                               // unit vector of an angle code (Taylor series: same bits everywhere)
		if (DIR[a]) return DIR[a];
		var x = (a - MID) * 3.141592653589793 / 1800, x2 = x * x, s = x, c = 1, ts = x, tc = 1;
		for (var k = 1; k < 12; k++) { tc = -tc * x2 / ((2 * k - 1) * (2 * k)); c += tc; ts = -ts * x2 / ((2 * k) * (2 * k + 1)); s += ts; }
		return (DIR[a] = [s, c]);
	}

	/* ---------- the grid ---------- */
	function short(off, r) { return (r + off) & 1; }
	function width(off, r) { return COLS - short(off, r); }
	function cx(off, r, c) { return 1 + 2 * c + short(off, r); }
	function cy(r) { return 1 + r * H; }
	function near(off, i, out) {                                    // the up to six neighbours of a cell
		var r = (i / COLS) | 0, c = i - r * COLS, s = short(off, r), w = COLS - s, n = 0, k;
		if (c > 0) out[n++] = i - 1;
		if (c < w - 1) out[n++] = i + 1;
		for (k = -1; k <= 1; k += 2) {
			var r2 = r + k; if (r2 < 0 || r2 >= ROWS) continue;
			var w2 = width(off, r2), a = s ? c : c - 1;
			if (a >= 0 && a < w2) out[n++] = r2 * COLS + a;
			if (a + 1 >= 0 && a + 1 < w2) out[n++] = r2 * COLS + a + 1;
		}
		out.length = n;
		return out;
	}
	function isCol(k) { return k >= 1 && k <= 7; }
	function colOf(k) { return isCol(k) ? k : (k > ICE && k <= ICE + 7 ? k - ICE : 0); }
	function group(g, i) {
		var k = g.b[i], seen = {}, q = [i], nb = [], p = 0;
		seen[i] = 1;
		while (p < q.length) { near(g.off, q[p++], nb); for (var j = 0; j < nb.length; j++) if (!seen[nb[j]] && g.b[nb[j]] === k) { seen[nb[j]] = 1; q.push(nb[j]); } }
		return q;
	}
	function loose(g) {                                             // bubbles nothing holds up any more
		var seen = new Uint8Array(N), q = [], nb = [], p = 0, i, out = [];
		for (i = 0; i < COLS; i++) if (g.b[i]) { seen[i] = 1; q.push(i); }
		while (p < q.length) { near(g.off, q[p++], nb); for (var j = 0; j < nb.length; j++) if (!seen[nb[j]] && g.b[nb[j]]) { seen[nb[j]] = 1; q.push(nb[j]); } }
		for (i = 0; i < N; i++) if (g.b[i] && !seen[i]) out.push(i);
		return out;
	}
	function colours(g) { var s = [], i, k, h = 0; for (i = 0; i < N; i++) { k = colOf(g.b[i]); if (k) h |= 1 << k; } for (k = 1; k <= 7; k++) if (h & (1 << k)) s.push(k); return s; }
	function lowest(g) { for (var i = N - 1; i >= 0; i--) if (g.b[i]) return (i / COLS) | 0; return -1; }
	function left(g) { var n = 0; for (var i = 0; i < N; i++) if (colOf(g.b[i])) n++; return n; }

	/* ---------- the flight of a shot ---------- */
	/* -> {pts: [[x, y]...] (wall bounces and the end), cell: where it sticks (-1 = nowhere), burn: [cells] for a fireball} */
	function trace(g, a, fire) {
		var d = dir(a), dx = d[0], dy = d[1], x = SX, y = SY, pts = [[x, y]], b = g.b, off = g.off, guard = 0, low = lowest(g);
		var burn = [], seen = {};
		while (guard++ < 40) {
			var tw = dx > 1e-9 ? (W - 1 - x) / dx : dx < -1e-9 ? (x - 1) / -dx : 1e9;
			var tc = (y - 1) / dy, t = tw < tc ? tw : tc, hit = -1, r, c, i;
			var rTop = Math.floor((y - dy * t - 1) / H) - 1, rBot = Math.ceil((y - 1) / H) + 1;
			if (rTop < 0) rTop = 0; if (rBot > low) rBot = low;
			for (r = rBot; r >= rTop; r--) for (c = 0, i = r * COLS; c < COLS; c++, i++) {
				if (!b[i]) continue;
				var ox = cx(off, r, c) - x, oy = y - cy(r), along = ox * dx + oy * dy;
				if (along <= 0) continue;
				var d2 = ox * ox + oy * oy - along * along, R = fire && b[i] !== STEEL ? BURN : HIT;
				if (d2 >= R * R) continue;
				var th = along - Math.sqrt(R * R - d2); if (th < 0) th = 0;
				if (fire && b[i] !== STEEL) { if (along <= t + 1 && !seen[i]) { seen[i] = 1; burn.push([along, i]); } continue; }
				if (th < t) { t = th; hit = i; }
			}
			x += dx * t; y -= dy * t; pts.push([x, y]);
			if (hit >= 0 || t === tc) break;
			dx = -dx;
		}
		if (fire) return { pts: pts, cell: -1, burn: burn.map(function (z) { return z[1]; }) };
		var best = -1, bd = 1e9, r0 = Math.round((y - 1) / H), nb = [];
		for (r = Math.max(0, r0 - 2); r <= Math.min(ROWS - 1, r0 + 2); r++) for (c = 0; c < width(off, r); c++) {
			i = r * COLS + c; if (b[i]) continue;
			var ex = cx(off, r, c) - x, ey = cy(r) - y, e = ex * ex + ey * ey;
			if (e >= bd - 1e-9) continue;
			if (r > 0) { near(off, i, nb); for (var j = 0; j < nb.length; j++) if (b[nb[j]]) break; if (j === nb.length) continue; }
			bd = e; best = i;
		}
		return { pts: pts, cell: best, burn: burn };
	}

	/* ---------- making a game ---------- */
	function palette(g) { return g.md === "e" ? (g.n < 40 ? 5 : g.n < 110 ? 6 : 7) : g.md === "d" ? 5 : g.nc || 5; }
	function newRow(g) {                                            // a row for the top of the board
		var row = [], nc = palette(g), w = COLS - (g.off ^ 1), c, k;
		for (c = 0; c < COLS; c++) {
			if (c >= w) { row.push(0); continue; }
			var u = rnd(g, 100), v = rnd(g, nc) + 1, above = g.b[c];   // the row now on top (it moves down under this one)
			k = u < 13 && c && colOf(row[c - 1]) ? colOf(row[c - 1]) : u < 26 && colOf(above) ? colOf(above) : v;
			var z = rnd(g, 100);
			if (g.md !== "z") {
				if (z < 4) k = PURSE;
				else if (z < 7 && (g.md === "d" ? c > 0 : g.n > 60)) k = STONE;
				else if (z < 13 && (g.md === "d" || g.n > 30)) k = ICE + k;
			}
			row.push(k);
		}
		return row;
	}
	function push(g, row) {
		for (var i = N - 1; i >= COLS; i--) g.b[i] = g.b[i - COLS];
		g.off ^= 1;
		for (i = 0; i < COLS; i++) g.b[i] = row[i];
	}
	function draw(g) { var s = colours(g); return s.length ? s[rnd(g, s.length)] : rnd(g, palette(g)) + 1; }
	function create(md, seed, opt) {
		opt = opt || {};
		var g = { md: md, seed: String(seed), rs: hash(md + "|" + seed) | 0, b: new Int8Array(N), off: 0, n: 0, sc: 0, coins: opt.coins == null ? START : opt.coins, streak: 0, miss: 0, rows: 0,
			load: 0, next: 0, sp: 0, aim: 0, lim: 0, press: 0, over: "", pend: 0, nc: 0, popped: 0, dropped: 0, spent: 0, best: 0, clears: 0, hist: [] };
		if (md === "l") {
			var L = opt.level; g.lim = L.shots; g.press = L.press || 0; g.nc = L.nc || 5; g.off = L.off || 0;
			g.b = readMap(L.map);
		} else {
			if (md === "d") g.lim = DAILY_SHOTS;
			for (var i = 0; i < FIRST; i++) push(g, newRow(g));
			if (md !== "z") for (i = 0; i < COLS; i++) if (g.b[i] === STONE) g.b[i] = 1 + rnd(g, 5);
		}
		g.load = draw(g); g.next = draw(g);
		return g;
	}
	/* a level map: rows split by "/", "." empty, 1-7 colours, a-g frozen 1-7, S stone, P purse */
	function readMap(map) {
		var b = new Int8Array(N);
		map.split("/").forEach(function (row, r) {
			for (var c = 0; c < row.length && c < COLS; c++) {
				var ch = row.charAt(c), k = ".1234567SP".indexOf(ch), f = "abcdefg".indexOf(ch);
				b[r * COLS + c] = f >= 0 ? ICE + 1 + f : k > 0 ? k : 0;
			}
		});
		return b;
	}
	function writeMap(b) {
		var out = [], r, c, s;
		for (r = 0; r < ROWS; r++) { s = ""; for (c = 0; c < COLS; c++) { var k = b[r * COLS + c]; s += k > ICE ? "abcdefg".charAt(k - ICE - 1) : ".1234567SP".charAt(k); } out.push(s.replace(/\.+$/, "")); }
		while (out.length && !out[out.length - 1]) out.pop();
		return out.join("/");
	}
	var KEEP = ["rs", "off", "n", "sc", "coins", "streak", "miss", "rows", "load", "next", "sp", "aim", "lim", "over", "popped", "dropped", "best", "clears"];
	function snap(g) { var s = { b: g.b.slice() }; for (var i = 0; i < KEEP.length; i++) s[KEEP[i]] = g[KEEP[i]]; return s; }
	function restore(g, s) { g.b = s.b.slice(); for (var i = 0; i < KEEP.length; i++) g[KEEP[i]] = s[KEEP[i]]; }
	function clone(g) { var o = {}; for (var k in g) o[k] = g[k]; o.b = g.b.slice(); o.hist = []; return o; }

	/* ---------- one shot ---------- */
	function shoot(g, a, ev) {
		var kind = g.sp || g.load, tr = trace(g, a, kind === FIRE), pop = [], ice = [], nb = [], i, j, k, mark = {};
		ev.kind = kind; ev.pts = tr.pts; ev.cell = tr.cell; ev.a = a;
		function take(x) { if (!mark[x] && g.b[x] && g.b[x] !== STEEL) { mark[x] = 1; pop.push(x); } }
		if (kind === FIRE) tr.burn.forEach(take);
		else if (kind === BOMB) {
			if (tr.cell >= 0) {
				var ring = [tr.cell], seen = {}; seen[tr.cell] = 1;
				for (var lap = 0; lap < 2; lap++) ring.slice().forEach(function (x) { near(g.off, x, nb).slice().forEach(function (y) { if (!seen[y]) { seen[y] = 1; ring.push(y); } }); });
				ring.forEach(take);
			}
		} else if (tr.cell >= 0) {
			if (kind === RAINBOW) {
				var big = 0, bn = 0;
				near(g.off, tr.cell, nb).slice().forEach(function (x) {
					if (!isCol(g.b[x]) || mark[x]) return;
					var q = group(g, x); if (q.length > bn) { bn = q.length; big = g.b[x]; }
					if (q.length >= 2) q.forEach(take);
				});
				g.b[tr.cell] = big || draw(g);
				if (pop.length) { mark[tr.cell] = 1; pop.push(tr.cell); }
			} else {
				g.b[tr.cell] = kind;
				var q = group(g, tr.cell);
				if (q.length >= 3) q.forEach(take);
			}
		}
		/* what the pop touches: ice melts, purses open */
		if (pop.length && kind < BOMB) pop.slice().forEach(function (x) {
			near(g.off, x, nb).slice().forEach(function (y) { if (mark[y]) return; if (g.b[y] === PURSE) take(y); else if (g.b[y] > ICE && ice.indexOf(y) < 0) ice.push(y); });
		});
		ev.placed = tr.cell >= 0 && kind < BOMB ? g.b[tr.cell] : 0;
		var purses = 0;
		ev.pop = pop.map(function (x) { if (g.b[x] === PURSE) purses++; return [x, g.b[x]]; });
		pop.forEach(function (x) { g.b[x] = 0; });
		ice.forEach(function (x) { g.b[x] -= ICE; }); ev.ice = ice;
		var fall = loose(g);
		ev.drop = fall.map(function (x) { if (g.b[x] === PURSE) purses++; return [x, g.b[x]]; });
		fall.forEach(function (x) { g.b[x] = 0; });

		g.n++; if (g.aim) g.aim--;
		var p = pop.length, f = fall.length;
		if (p) {
			g.streak++; g.miss = 0;
			ev.pts10 = Math.floor((10 * p + 10 * Math.max(0, p - 3) + 25 * f) * (9 + Math.min(g.streak, 11)) / 10);
			ev.coins = p + 2 * f + 9 * purses + Math.min(g.streak - 1, 5);
		} else { g.streak = 0; g.miss++; ev.pts10 = 0; ev.coins = 0; }
		ev.streak = g.streak; ev.purses = purses;
		g.popped += p; g.dropped += f; if (p + f > g.best) g.best = p + f;
		/* the next bubble */
		if (g.sp) g.sp = 0; else { g.load = g.next; g.next = 0; }
		after(g, ev);
		g.sc += ev.pts10; g.coins += ev.coins;
		if (!g.next) g.next = draw(g);
		var cols = colours(g);
		if (cols.length) { if (cols.indexOf(g.load) < 0) g.load = draw(g); if (cols.indexOf(g.next) < 0) g.next = draw(g); }
	}
	/* rows coming in, the ceiling, winning and losing */
	function after(g, ev) {
		var L = left(g), i;
		ev.rows = 0;
		if (g.md === "l") {
			if (!L) { g.over = "win"; ev.coins += 15; ev.pts10 += 100 * (g.lim - g.n); return; }
			if (g.press && g.n % g.press === 0) { var st = []; for (i = 0; i < COLS; i++) st.push(i < COLS - (g.off ^ 1) ? STEEL : 0); push(g, st); ev.rows = 1; ev.steel = 1; }
			if (lowest(g) >= DEAD) g.over = "line";
			else if (g.n >= g.lim) g.over = "shots";
			return;
		}
		if (!L) { g.clears++; ev.clear = 1; ev.pts10 += 1000; ev.coins += 25; g.b = new Int8Array(N); }
		var want = 0;
		if (!L) want = FIRST - 1;
		else if (g.md === "e") {
			if (g.miss >= Math.max(2, 5 - Math.floor(g.n / 45))) { want = 1; g.miss = 0; }
			if (g.n % Math.max(3, 9 - Math.floor(g.n / 35)) === 0) want++;
		} else if (g.md === "d") { if (g.n % 6 === 0) want = 1; }
		if (g.md !== "z" || !L) while (want + lowest(g) + 1 < 6) want++;
		for (i = 0; i < want; i++) { push(g, newRow(g)); g.rows++; }
		ev.rows = want;
		if (lowest(g) >= DEAD) { if (g.md === "z") { for (i = DEAD * COLS; i < N; i++) g.b[i] = 0; } else g.over = "line"; }
		else if (g.lim && g.n >= g.lim) g.over = "done";
		if (g.over && g.md === "d") { ev.left = g.coins + ev.coins; ev.pts10 += 5 * ev.left; }
	}

	/* ---------- one action ---------- */
	function pay(g, c) { if (g.coins < c) return false; g.coins -= c; g.spent += c; return true; }
	/* -> what happened, or null when the action is not allowed now (nothing changes) */
	function act(g, code) {
		var ev = { code: code }, was;
		if (code !== (code | 0) || code < 0) return null;
		if (g.pend && !(code >= A.paint)) return null;
		if (code === A.undo) {
			was = g.hist[g.hist.length - 1];
			if (!was || was.coins < COST.undo || g.over === "win") return null;
			restore(g, was); g.hist.pop(); pay(g, COST.undo); ev.undo = 1; return ev;
		}
		if (code === A.more) {
			if (g.md !== "l" || g.over !== "shots" || !pay(g, COST.more)) return null;
			g.lim += MORE_SHOTS; g.over = ""; ev.more = 1; return ev;
		}
		if (g.over) return null;
		if (code <= AMAX) {
			was = snap(g); g.hist.push(was); if (g.hist.length > HIST) g.hist.shift();
			shoot(g, code, ev); return ev;
		}
		if (code === A.swap) { if (g.sp) return null; was = g.load; g.load = g.next; g.next = was; ev.swap = 1; return ev; }
		if (code === A.aim) { if (g.aim || !pay(g, COST.aim)) return null; g.aim = AIM_SHOTS; ev.aim = 1; return ev; }
		if (code === A.hint) { if ((g.md !== "l" && g.md !== "z") || !pay(g, COST.hint)) return null; ev.hint = 1; return ev; }
		if (code > A.dye && code <= A.dye + 7) {
			if (g.sp || g.load === code - A.dye || !pay(g, COST.dye)) return null;
			g.load = code - A.dye; ev.dye = g.load; return ev;
		}
		if (code >= A.rainbow && code <= A.fire) {
			var name = ["rainbow", "bomb", "fire"][code - A.rainbow];
			if (g.sp || !pay(g, COST[name])) return null;
			g.sp = RAINBOW + code - A.rainbow; ev.special = g.sp; return ev;
		}
		if (code === A.cancel) {
			if (!g.sp) return null;
			was = COST[["rainbow", "bomb", "fire"][g.sp - RAINBOW]]; g.coins += was; g.spent -= was; g.sp = 0; ev.cancel = 1; return ev;
		}
		if (code === A.bucket) { if (g.coins < COST.bucket) return null; g.pend = 1; ev.pend = 1; return ev; }
		if (code >= A.paint && code < A.paint + N * 8) {
			var z = code - A.paint, cell = z >> 3, col = z & 7, big = g.pend;
			g.pend = 0;
			var k = g.b[cell];
			if (!isCol(col) || !isCol(k) || k === col || !pay(g, big ? COST.bucket : COST.brush)) return null;
			ev.paint = big ? group(g, cell) : [cell]; ev.col = col;
			ev.paint.forEach(function (x) { g.b[x] = col; });
			var c2 = colours(g);
			if (c2.indexOf(g.load) < 0) g.load = draw(g);
			if (c2.indexOf(g.next) < 0) g.next = draw(g);
			return ev;
		}
		return null;
	}
	function paintCode(cell, col) { return A.paint + (cell << 3) + col; }

	/* ---------- saved games ---------- */
	var ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
	function encode(list) { return list.map(function (c) { return ABC.charAt(c >> 6) + ABC.charAt(c & 63); }).join(""); }
	function decode(s) {
		if (typeof s !== "string" || s.length % 2) return null;
		var out = [];
		for (var i = 0; i < s.length; i += 2) { var a = ABC.indexOf(s.charAt(i)), b = ABC.indexOf(s.charAt(i + 1)); if (a < 0 || b < 0) return null; out.push(a * 64 + b); }
		return out;
	}
	function replay(md, seed, list, opt) {
		var g = create(md, seed, opt);
		for (var i = 0; i < list.length; i++) if (!act(g, list[i])) return { err: "Action " + (i + 1) + " is not possible.", g: g };
		return { g: g };
	}
	function dailySeed(date) { return "daily-" + date; }
	function utcDate(ms) { return new Date(ms).toISOString().slice(0, 10); }
	var ID = "mes_dyeburst";
	function record(g, list, date) {
		var r = { v: 2, md: g.md, s: g.seed, sc: g.sc, n: g.n, a: encode(list) };
		if (g.md === "d") r.d = date;
		return r;
	}
	/* -> {ok, board, sc, n} | {ok: false, err} */
	function verify(r) {
		function no(e) { return { ok: false, err: e }; }
		if (r && r.v === 1) return no("The rules have changed since that game: please update the game.");
		if (!r || typeof r !== "object" || r.v !== 2) return no("Unknown record.");
		if (r.md !== "e" && r.md !== "d") return no("Only the daily board and endless games are ranked.");
		if (typeof r.s !== "string" || !/^[a-zA-Z0-9_-]{1,40}$/.test(r.s)) return no("Bad seed.");
		if (typeof r.a !== "string" || r.a.length > MAX_A) return no("The game is too long to save.");
		if (r.md === "d" && (!/^\d{4}-\d\d-\d\d$/.test(String(r.d)) || r.s !== dailySeed(r.d))) return no("That is not the board of that day.");
		var list = decode(r.a);
		if (!list || !list.length) return no("Bad list of shots.");
		var x = replay(r.md, r.s, list);
		if (x.err) return no(x.err);
		if (!x.g.over) return no("The game is not finished.");
		if (x.g.sc !== r.sc || x.g.n !== r.n) return no("The score does not match the replay.");
		return { ok: true, board: r.md === "d" ? "d:" + r.d : "e", sc: r.sc, n: r.n };
	}
	/* custom_json operations of one account (condenser_api.get_account_history), newest last */
	function parseHistory(rows, acct) {
		var out = [];
		(rows || []).forEach(function (row) {
			var o = row && row[1], op = o && o.op;
			if (!op || op[0] !== "custom_json" || op[1].id !== ID || (op[1].required_posting_auths || []).indexOf(acct) < 0) return;
			try { out.push({ trx: o.trx_id, ts: Date.parse(o.timestamp + "Z"), rec: JSON.parse(op[1].json) }); } catch (e) { /* not ours */ }
		});
		return out;
	}

	/* ---------- a simple player (hints, the level checker, the tests) ---------- */
	/* every cell a shot can reach -> the angle in the middle of the widest run of angles that gets there */
	function reach(g, step) {
		var runs = {}, last = -2, a0 = 0, a;
		function close(a1) { if (last >= 0) { var w = a1 - a0; if (!runs[last] || runs[last][1] < w) runs[last] = [Math.round((a0 + a1) / 2), w]; } }
		a0 = LOW;
		for (a = LOW; a <= HIGH; a += step) { var c = trace(g, a).cell; if (c !== last) { close(a - step); last = c; a0 = a; } }
		close(a - step);
		return Object.keys(runs).map(function (k) { return { cell: +k, a: runs[k][0], w: runs[k][1] }; });
	}
	function rate(g) {
		var seen = {}, i, single = 0, groups = 0, n = 0, deep = 0;
		for (i = 0; i < N; i++) {
			var k = g.b[i]; if (!k || k === STEEL || k === PURSE) continue;
			n++; deep += (i / COLS) | 0;
			if (!isCol(k)) { if (k > ICE) groups += 1.6; continue; }
			if (seen[i]) continue;
			var q = group(g, i); q.forEach(function (x) { seen[x] = 1; });
			groups++; if (q.length === 1) single++;
		}
		return -(n + 1.6 * groups + 0.9 * single + 0.03 * deep);
	}
	/* the moves worth trying: [{codes, val, g}], best first */
	function moves(g, step) {
		var cells = reach(g, step || 10), out = [], sw;
		for (sw = 0; sw < 2; sw++) {
			if (sw && (g.sp || g.load === g.next)) break;
			cells.forEach(function (t) {
				var h = clone(g); if (sw) act(h, A.swap);
				var e = act(h, t.a); if (!e) return;
				if (h.over && h.over !== "win" && h.over !== "done") { out.push({ codes: sw ? [A.swap, t.a] : [t.a], val: -1e4, g: h, w: t.w }); return; }
				out.push({ codes: sw ? [A.swap, t.a] : [t.a], val: h.over === "win" ? 1e6 - h.n : rate(h) + (t.w < 10 ? -0.4 : 0), g: h, w: t.w });
			});
		}
		return out.sort(function (p, q) { return q.val - p.val; });
	}

	var D = { COLS: COLS, ROWS: ROWS, DEAD: DEAD, H: H, W: W, N: N, SX: SX, SY: SY, STONE: STONE, PURSE: PURSE, STEEL: STEEL, ICE: ICE, RAINBOW: RAINBOW, BOMB: BOMB, FIRE: FIRE, MID: MID, AMAX: AMAX, LOW: LOW, HIGH: HIGH,
		COST: COST, A: A, DAILY_SHOTS: DAILY_SHOTS, AIM_SHOTS: AIM_SHOTS, MORE_SHOTS: MORE_SHOTS, START: START, MAX_A: MAX_A, ID: ID,
		hash: hash, dir: dir, cx: cx, cy: cy, width: width, near: near, group: group, loose: loose, colours: colours, colOf: colOf, isCol: isCol, lowest: lowest, left: left, trace: trace,
		create: create, act: act, clone: clone, paintCode: paintCode, readMap: readMap, writeMap: writeMap, encode: encode, decode: decode, replay: replay, dailySeed: dailySeed, utcDate: utcDate,
		record: record, verify: verify, parseHistory: parseHistory, reach: reach, rate: rate, moves: moves };
	if (typeof module !== "undefined" && module.exports) module.exports = D;
	else window.MESDye = D;
})();

/* Written by make-levels.js: do not edit by hand. map (see readMap in lib.js), nc colours, press = the ceiling comes down every N shots (0 = never),
   shots allowed, s3 / s2 = most shots for 3 / 2 stars, sol = a solution without coins. */
(function () {
	var L = [
		{"map":"33232353333/3323253533/23555525555/5232322555/52223222553","nc":3,"press":0,"shots":23,"s3":14,"s2":18,"sol":"K8LaNcakLQakJYImakRqSmMW"},
		{"map":"44115114415/4454111455/44455114455/4454114445/44455114455","nc":3,"press":0,"shots":21,"s3":13,"s2":16,"sol":"MCakQQakHgImakEiakDIFKN6"},
		{"map":"51111511111/2111111111/25222222212/5122221512/11555555255/1225521225/22551122551","nc":3,"press":0,"shots":23,"s3":14,"s2":18,"sol":"NSakH-O2akB4akUAJ2KeLuHW"},
		{"map":"13511513511/1513113351/31531113511/3155335513/33153355135/3153335515","nc":3,"press":0,"shots":27,"s3":16,"s2":21,"sol":"akNmakI6akOEakDmHCakNSLuakHWHWKeJE"},
		{"map":"21131333112/2212331122/P211131P223/232211223P/33322122312/331P223312/11223P31221","nc":3,"press":0,"shots":27,"s3":16,"s2":21,"sol":"akOiakNIakMgLaakRCRCMqakCgakNSH-Im"},
		{"map":"23213231231/2211223121/21332123322/2133112312/11133233123/1221331323/12321312331/1331112331","nc":3,"press":0,"shots":29,"s3":17,"s2":23,"sol":"PoF8akDmGGPUPAakPUakKAakKAKeHMG4"},
		{"map":"55533225532/5355P23533/23322333252/5322553325/22225532225/2353253253","nc":3,"press":0,"shots":29,"s3":17,"s2":23,"sol":"I6KKakKyMMakMqakKyH-akE2EiFeE2FK"},
		{"map":"35435443534/3553545553/34555433553/5555355435/54534555435/5543353445/33345545453/3443545444/54543444534","nc":3,"press":0,"shots":29,"s3":17,"s2":23,"sol":"JsakKoQQSmakRMakTiDcCgJOE2FKH-"},
		{"map":"55243354425/4253555422/54223354425/4423355422/45223355222/4423352422/43225353432","nc":4,"press":0,"shots":27,"s3":16,"s2":21,"sol":"ScNSH-QkakJEakN6H-akOiakHWH-Im"},
		{"map":"32211111211/5225115225/52511P11225/3352121533/11312255311/2112255112/2P1255P3122/5225533215","nc":4,"press":0,"shots":33,"s3":20,"s2":26,"sol":"MgakOiPeNmTiakNIKyR0akE2FKH-akISKAKe"},
		{"map":"44244444444/5555555545/22422222252/3333333333/44444444444/5P5P555555/2P222223222/333235P333","nc":4,"press":0,"shots":25,"s3":15,"s2":20,"sol":"K8akJEKyH-KUakEiKoakI6ImJE"},
		{"map":"54222222455/2221141222/52112412115/2515244422/24524154142/2214441122/55211111225/2142211425/51522152554","nc":4,"press":0,"shots":33,"s3":20,"s2":26,"sol":"Q4akRWSmB4akVQakRgPyKeLGPKN6PeJ2Ke"},
		{"map":"42222553535/4232355553/34545533534/4442233535/45223345442/4524344442/42544422543/5544522255/42542253553/2222235525","nc":4,"press":0,"shots":29,"s3":17,"s2":23,"sol":"akEECWakJYakK8KyGaKeGkakFAImE2FK"},
		{"map":"11112211311/31a3311331/433c43c1433/43344c344c/24442444244/244224422d/11221242a22/1221a43112","nc":4,"press":0,"shots":33,"s3":20,"s2":26,"sol":"akSIakFAOEMWakI6HCIwEiakLaSSSIIwFKHW"},
		{"map":"33451115453/3453115543/33451145d33/1344554441/a1135543311/134455443a/e5134d43455/5143445315/554c54d3155","nc":4,"press":0,"shots":33,"s3":20,"s2":26,"sol":"akSSakLkakNwKoakSmRMakKKKKakKeJsGQIIakRCakII"},
		{"map":"33334333133/1322222243/12422222224/2243224442/22342324222/4222222222/33312222222/3434424444/42244344113/4322442243/33122234331","nc":4,"press":0,"shots":34,"s3":21,"s2":27,"sol":"S6DIOEakKeUeakPKakEEakU8TiOOakEOFeakRCHWH-"},
		{"map":"44111541122/4455541112/44255415142/5541152545/52411522244/4524112224/14522144445/1P5222P445/4212451P555","nc":4,"press":0,"shots":30,"s3":18,"s2":24,"sol":"akNmakLQakO2UeKeakV4akOEOiHgakISakRqakSmIm"},
		{"map":"41435551144/413555114d/433554a4443/335111c433/35ee1143335/5511413335/55514431531/11d4551551/11413335511","nc":4,"press":0,"shots":32,"s3":20,"s2":26,"sol":"FKakGkFeEsDmEYMMakM-akN6akLkLaT2akJ2B4"},
		{"map":"53353555331/1133215315/22533233111/22111111S2/32231312225/1232112S52/53522232153/53552555S3/1315325S531/51S255S355","nc":4,"press":0,"shots":32,"s3":20,"s2":26,"sol":"akKKLuVuakWMGuakKyMMFoakL4ImakJ2akKeBkFK"},
		{"map":"53122222155/5122232215/55S33313525/SS52333353/55333233325/1133333351/S111533S511/3333335333/233S333333S","nc":4,"press":0,"shots":34,"s3":21,"s2":27,"sol":"akFKGkakGkakRCSwakEEakTsakEEFKakPAakLQakFKC0LQXc"},
		{"map":"12414211145/5112115111/15111155411/5551252211/22555542255/4225225125/41122454424/1442441442/11444115154","nc":4,"press":12,"shots":32,"s3":20,"s2":26,"sol":"GuakI6EYakEEFAIwakImakIwakMWHMFKN6EiE2"},
		{"map":"44444332352/43P5533533/22223344235/4522244425/523P2222553/533P255254/43535533335/3255223354/33325533444/3344533454","nc":4,"press":0,"shots":34,"s3":21,"s2":27,"sol":"akKKRCS6akTsakNIOYRCakImQkQ4akRCFeakDmRCB4"},
		{"map":"44225311422/4225331142/44255511522/422533a442/dd255311422/5223331442/d4251b21423/4225331441/442353a1452","nc":5,"press":0,"shots":34,"s3":21,"s2":27,"sol":"NmLQakKoDSakKeakMCakKeKUM-akDSakDSakKeakLuakGaakN6"},
		{"map":"51411111311/1155111311/523224S2255/52222222S5/33525555553/3355355551/44135333334/4213433334/SS224443451/2225443441/2255314441S","nc":5,"press":0,"shots":36,"s3":22,"s2":29,"sol":"UeakUoakRWPAVuakUeakUKU8GGKAJEH0akPAakPeImJE"},
		{"map":"41555511531/2552535511/43555545554/3332242434/31132543333/3332222333/34142224544/3413141244/44124442144","nc":5,"press":0,"shots":37,"s3":23,"s2":30,"sol":"akFKF8GkJsakDSakH0akHMakJsakGGakGkakEEPoPAFKakKAakKeN6"},
		{"map":"11533422444/1413332544/P4535531334/4442551123/53222242555/3331244152/25512133232/5544333315/12243415415/2225455511","nc":5,"press":0,"shots":39,"s3":24,"s2":32,"sol":"EEakSmEOKKakEON6NwakJOakNwOEakCgakPAFyLQakLaakKeLuHW"},
		{"map":"54442454455/4443253414/34341533341/4231111444/44314113344/4433115353/44424325233/5454531153/52142444355","nc":5,"press":12,"shots":39,"s3":24,"s2":32,"sol":"akSSakTESmTsFKGkakGaGaakGaGGakRqGGakLuDSNSQkJiKK"},
		{"map":"55554555515/55e5555555/33c33334133/3334233333/2b222222242/2222222b52/d4444444444/42d4444454/15aa12b1111/1a1411a151","nc":5,"press":0,"shots":39,"s3":24,"s2":32,"sol":"akRCakRWQGO2QaMCLkakFyMCLkJsKeMqImakHWakH-FKN6"},
		{"map":"31342124351/1332S12a51/234S1542431/342155a243/3c214514243/14b2112243/334421b4443/353SbS4343/5313424S33S/5113d43S14/13223433551","nc":5,"press":0,"shots":54,"s3":34,"s2":44,"sol":"S6UAakTEakDIakEYEiakISakTOakRgRMakI6akR-akKoKyakDcakJiDcJ2H-akH-PeOYakRCakPeJ2Ke"},
		{"map":"52545535554/2b25111312/311e1111111/1112252511/41211b21a1c/1242122324/53412521115/5131111113/4521114aee1/14bc11d551/23434b25112","nc":5,"press":0,"shots":43,"s3":27,"s2":35,"sol":"ISDIakFeFyakFyakHqakH-DSakG4HWakG4akFeakLaGaakIcRqakBkakFKH-Im"},
		{"map":"15552515153/1551155115/32115111341/3111411331/13334333433/4342433423/44442444244/2442244524/52225233524","nc":5,"press":11,"shots":39,"s3":24,"s2":32,"sol":"NmPoakQGakFKakOYOiakSSTiakTiakCMakOsJ2MCakCgGGLuEiE2"},
		{"map":"41123211133/2222SS1311/S4111114414/3S1S144414/55344255445/5332451445/31255553513/3255533351/2233332223S/1333322222/22222111422","nc":5,"press":0,"shots":41,"s3":25,"s2":33,"sol":"LGMqPURgakMqakRCPKakKKakO2OOLkakKyB4I6J2akFKakG4akGuJE"},
		{"map":"55553515534/235552b522/25P32422225/544d25cd45/e151c344P43/5212334111/55111511111/5a2d541513/1a1111211P1/a51a111211","nc":5,"press":0,"shots":40,"s3":25,"s2":33,"sol":"H-akCqUeakPoakMgJsJEakJsKAakPoGQakQGakPyakHWakMMakRCH-FKN6"},
		{"map":"34455552443/3544541123/24424525242/4231255211/23523545155/5315344525/55224433455/1554133434/44543411443","nc":5,"press":12,"shots":37,"s3":23,"s2":30,"sol":"akNmOYJsakOiakPyakPAakFKakP8TiUeakMqJOakNmBQakDmakEYN6"},
		{"map":"33244212454/3441312235/3441S525555/4415245435/41512253332/5252533332/S1235253331/5S5554341S/225513343S1/325314S112","nc":5,"press":0,"shots":44,"s3":28,"s2":36,"sol":"akKKLaRCakRWPoFKTiakSSCMSSakSIakQQakPKakCMakUUPUFeakRqJ2ImJE"},
		{"map":"11133322152/312313b22e/115334b2344/3355212534/33422135544/33321c3524/2215c144511/2215524451/42125144311/5524d511dd/55234521233","nc":5,"press":0,"shots":47,"s3":30,"s2":39,"sol":"EiakFyD6DwDwakLGJ2FyakFUKoakC0CqD6akOiakHMakNmISNcN6FeFKE2FK"},
		{"map":"44454552555/4443311454/42P2214451P/232524P442/351332P1523/3121133223/13432511111/P434P21312/131P2251155","nc":5,"press":13,"shots":44,"s3":28,"s2":36,"sol":"T2ScakFKakGkGGakFeakDwDIakMgL4akL4UUakFeFyakBQakHCakO2LQHCLuNS"},
		{"map":"33544442533/35224d4253/c3444dd5533/1c55225531/111522214Sa/1355b2S532/44135553b44/4133e53314/4413555S144/2411c3a142","nc":5,"press":0,"shots":44,"s3":28,"s2":36,"sol":"FKakGQRCWWSwakTOUAHWakRqFKakJYakFKKUKyakKUF8TYH-akFoakLGakFK"},
		{"map":"44531444244/2435555e51/4555e355554/5431551155/555155e1355/2232515555/553e53e5255/5151154415/45521a11545/4145215525/13415523b21","nc":5,"press":0,"shots":43,"s3":27,"s2":35,"sol":"ISakEiakFoakG4QuakDSakMWakGaakOEakE2akFeJOakPUImH-GuHWLGakPeakLuakFo"},
		{"map":"44222444452/3412d44542/1144d111144/5412145114/55111451511/3551553551/3c5e5333255/22353c2335/2231522b213","nc":5,"press":12,"shots":45,"s3":29,"s2":37,"sol":"JsakKoK8FKVaKKakMCakOOakIIakNSIcakMqakNmNITOakL4akMqakNmISakPeE2N6"},
		{"map":"44477767344/4P77775744/333761P7633/3366666333/33316613333/116666751P/11556665541/P544564455/33444644433/3344444433","nc":6,"press":0,"shots":45,"s3":29,"s2":37,"sol":"EEakFAakF8T2akSwakFyFyakFyakGQakE2akHWakBQakFUakLGGaakE2akBQakRCFyakLuN6B4"},
		{"map":"44753316156/4473331755/14773316654/4473331S55/44755346754/3573371655/44774316645/4S6336S554/44473515655/44731SS655","nc":6,"press":0,"shots":38,"s3":24,"s2":31,"sol":"SmakUAakEEGQUeakFyakH-akFoKyDmL4akBkD6akQQOOakPKPyH-"},
		{"map":"67733335776/264b337g66/2662637e666/55667g46e5/555f37f655f/5d55645522/2222565e733/74225e7565/44342522555/d334224566/3377d242426","nc":6,"press":0,"shots":47,"s3":30,"s2":39,"sol":"akOEDIakPKV4akGQakVkJEakJ2JOFUakJEQ4akFKakTYakHWakHWakRCakJ2RCakSSakPeKAKe"},
		{"map":"77711155777/7771155377/12244433223/2225431322/111555573S1/111S557S17/57433322444/4447422244/3457771S555/5552721155/73322244333","nc":6,"press":0,"shots":41,"s3":26,"s2":34,"sol":"akS6WWakPUakJYakDIKKSmakFUakC0akGaakFeakJOakFAEsE2LGJOakH-akNmN6"},
		{"map":"33334333353/2212235222/44445741424/1123711311/45115555555/2447777742/32133313123/2522222522/43544144444","nc":6,"press":11,"shots":46,"s3":30,"s2":38,"sol":"akNmOYFKGkakVQN6VaVQakISakFyMgNIakGkMgMCakMWEsHCakLuQaakPeE2E2"},
		{"map":"44442122444/4222552214/4225d55e224/225e665322/2255666e522/2656662f22/225e5655522/2c25555222/45222a22244/442222225d/144d1444443","nc":6,"press":0,"shots":43,"s3":27,"s2":35,"sol":"V4DIEYakF8DwakKoakFeakDmI6akH-akRMakH0ScGQakSwGQH-R-akScLuHW"},
		{"map":"13511111211/1211114411/35555555P55/3455P55515/44615333553/466343P552/P6P24445534/6211445331/22P14633442","nc":6,"press":11,"shots":44,"s3":28,"s2":36,"sol":"IIJsakNmakHqPoakMCakJOLQMqBuakH-JEakJ2akJiIwPKakDmakN6akImakNSISIw"},
		{"map":"55231511257/5b44351S27/g24a575aSSe/241Sg75a44/2da557e514S/b421eS154b/224425144c4/2c2S124b14/737441124d2/3774442441/2755b4bd2S3","nc":6,"press":0,"shots":67,"s3":43,"s2":56,"sol":"ISakLQL4akKoOEakLuakDIakH-HqakJEakFyFeakSmMgakM-MCNSFKakMCQuNSakMgakNwakTEMCakHMJOMqKKakPeakDwakImLGFKN6"},
		{"map":"67775775472/5775577517/265625552S5/2S52255615/62226272622/422S672642/42665466466/4S64466S47/1S4414S4747/1421144174/71117S11711","nc":6,"press":0,"shots":51,"s3":33,"s2":42,"sol":"DIEYEiEEakOEakFALkakOiakMgakPoO2C0E2NSakLGakL4akNwN6akQQakFeakBQUAakKeakFKE2FK"},
		{"map":"72226552222/7236136627/73336662327/7335762533/67555555533/2666625625/15166566122/2215555166/22215551122","nc":6,"press":13,"shots":49,"s3":32,"s2":41,"sol":"JsFKCWakPUakOiakMgakFUJEC-akH-akH-akP8akL4akEiakGkHMakIcakQkakJiMgJOLuN6NSIw"},
		{"map":"51233577777/7131a7g771/237g7766677/275726611b/65336651773/3336355e76/3c555536c12/25c5536c35/33f3332b62c","nc":6,"press":12,"shots":47,"s3":31,"s2":39,"sol":"FKakNmakGkJsakHqakDSK8akJEDSakKeakJiakEEIcNSakOOakJ2akKeakVaakLGakJsakKeIwJsIS"},
		{"map":"11133126666/1332226655/1333266e534/3cb2f65545/32S265554S1/b2665edd4a/S2S65544114/26S5541113/f5e54S411S3/655S436332/554441a332S","nc":6,"press":0,"shots":44,"s3":28,"s2":36,"sol":"EiUeakVuRWVQakWMakT2TiakGQakRqQQakGkakOiakPeakSSakOiakFAakJOakBkMMLuHM"},
		{"map":"12147333347/1315523334/31455P33714/5343374413/35233744322/5P33713452/3274412237P/3374452235/73144522473","nc":6,"press":12,"shots":51,"s3":33,"s2":42,"sol":"akFKFeakFUakLkE2akFeakMgFKakFUMCQ4akFKEsIwLGakMqKAakJ2KKakJsakKKakISHCHqEOEi"},
		{"map":"44777444477/55S7445447/75644555544/3554653S54/3355533335d/133533acc5/11343114a3c/61a4516111/6f1S1666611/g666S67661/771667417fS","nc":6,"press":0,"shots":49,"s3":32,"s2":41,"sol":"DIEYEEEiS6LGakDIakXIakRgRgakHqCMakMgakO2akNwakNmVaUeakVGBaakUUakNSMqFKKe"},
		{"map":"55746624755/5743664475/75746614745/2577464712/22475645522/6537667752/7P257275233/3255275523/33357175233/11425122P1/15325552311","nc":7,"press":0,"shots":49,"s3":32,"s2":41,"sol":"akISakLaakKUakMqakLaMgakN6akP8OOUUEiOOakLkakWgakQGTEakPUQ4PUakJ2T2PyFKGaLu"},
		{"map":"77777555555/S756611555/b27211d7777/2be267774S/6666625217b/6112222722/1142f7S1226/26666S11b6/61117S24421/4S16S22272/SS772266155","nc":6,"press":0,"shots":55,"s3":36,"s2":46,"sol":"akISKUakKKakUeakMgQkakOYPePeRWakPKQaakJYISRqakK8QGIwakKAakK8akQaakRqIwakKAMCakE2KoakCgM-"},
		{"map":"23333533373/1c52352c33/332b555225c/747553642g/7744655445g/g144d44413/a1114d71714/4111a11a11/11411111a11/11171a6121/15114a1111a","nc":7,"press":0,"shots":52,"s3":34,"s2":43,"sol":"DIakEYRCakCWakImakJsPeakOiakF8akDcakFyakQ4akO2akCqakEiakOOakLuakFKakKKakMqakN6akISImJOHWJ2Ke"},
		{"map":"14147555644/1a172e2534/72266f32111/2225633323/6774524d222/7273544d12/b6633c41777/f6633111g7/35514622266","nc":7,"press":13,"shots":50,"s3":33,"s2":42,"sol":"FKGkJsEsakGkakNmRCakB4akB4akPKUKakPoTEakVGCgakVkIcHCakE2akOEN6NSFAKoakT2KK"},
		{"map":"66633453665/67c4253c36/b332642b3S6/3c24712236/3322777223g/3S2467g233/3S622726e13/233274273c/66334233326/S633433366/166666S5651","nc":7,"press":0,"shots":52,"s3":34,"s2":43,"sol":"UeakTETiDIakEYTsakVkTOU8akUeVQVGVkTsTOakUAakVGNcakOOakSSScJOakQQakLGakN6E2FK"},
		{"map":"66611111546/S116461a16/711P2221417/7a1225711P/445332P57P4/S7733S3534/426133a3224/5722PP2S65/5131bSde565","nc":7,"press":14,"shots":53,"s3":35,"s2":44,"sol":"GuakEiLkakSSNwakPoakIIGkakEEakEOKeakJONmakDwakB4LGLQLGNSakK8NwNSakBkO2akLGN6D6akEs"},
		{"map":"52655551655/5515e5e555/d6S66626666/6fS66651Sb/Sb2S5221262/42S2222222/1114a11641S/4S11121111/7g7176a777S/77S75S77bg/44445dd4424","nc":6,"press":0,"shots":58,"s3":38,"s2":49,"sol":"DIOEKeUeakJ2KUGQakNmakMgakNcakFUNcakO2DIS6GQakJEUKK8akImH0TYakPeakOYakTiImakJ2RCakPeImJE"},
		{"map":"64133526257/6633221471/5P627621725/4637243715/P6433115757/6623127555/51P3P226753/7621437625/66223237454","nc":7,"press":13,"shots":53,"s3":35,"s2":44,"sol":"NmakSSakFKFAakGuakISImFAOYO2akDwakQuQGPeakHqakHqakC0IwakLGakImakNSPeakQuFeNSE2OOH-"},
		{"map":"55467756455/24P6g76645/e54fg726455/15445f4451/11ed65f1611/7ed46744e1/bb15444512b/21554d5512/221444P112P/3211551a23/33216551233","nc":7,"press":0,"shots":54,"s3":36,"s2":45,"sol":"DIEYakUeakEYakFAakLGakDwEYUoakFKLaL4CgL4akLaakJEHCH0LuFKakDcakEYakFKakLQCgC0KeGaLu"},
		{"map":"33355242451/3S5PP52266/45544226651/5346263611/24146S66313/422S361535/4222S615635/2262611365/P16611S3355/2662133654/66S11335544","nc":6,"press":0,"shots":51,"s3":34,"s2":43,"sol":"QuakUAQGN6akLkakNmH-akJYTEakRCakQQakRqakNIMgOORqakI6akSSakMqMCLGakPKakFyGaakLuFKN6"},
		{"map":"65622252176/S57722776f/4f6772P3474/47b6S31644/44S667P645S/25d4664427/653446d4775/533P445776/PSa15371754","nc":7,"press":14,"shots":52,"s3":35,"s2":44,"sol":"IIakLkakQ4TiNwakTsakDwakScakRCakOOakVuJYPARCQuakISDIakK8akK8UKakUKOiakCgakKKO2QuGGLu"},
		{"map":"11111112111/111112111S/72S22525721/632122322a/557a77g7712/c3777777S2/44455565227/26655S5b47/f6334442SS5/6331S42273/331136775e4","nc":7,"press":0,"shots":47,"s3":31,"s2":39,"sol":"DIakS6akDIakDcC-Q4akV4HqakGkakTOakKeakKKHCakGaHgGaakPoakR0LGakJsakRCRCakKyRCB4"},
		{"map":"36431673717/6537667354/77376445337/335644413P/PPP76467457/3537767357/55153733713/5145335773/51445357335","nc":6,"press":13,"shots":55,"s3":37,"s2":46,"sol":"PUakFKakFeakLkakFKN6akOiMqMgakC-akQ4akDcakJsakMMakLGakLuLQakMCakCCISLGakKeakLuakR-akE2akN6JOKKEYEi"},
		{"map":"33517555231/3P6P445553/35a4ef61553/5576445P53/6e664446f55/5562413625/52666466665/3e566P6555/675516e22c3/33e55555cc/2332333c332","nc":7,"press":0,"shots":57,"s3":38,"s2":48,"sol":"akDIakS6akWWTiVQakJiakMWMWakMgakMWXmakMqLQakWCHWakN6akFeakFKakKUakIcakMqakNSakHWE2akLaakKyakFKImakImH-Im"},
		{"map":"55155522322/255P522224/S1S22211P45/P322611145/35P111P3552/3S46P34552/S7633371221/7637377711/6S7S7766613/6767P6S763/266S6644414","nc":7,"press":0,"shots":54,"s3":36,"s2":45,"sol":"OEakDIakEYakRCakPKakTOakV4akUeakOYakN6akC0akPyakR0QaRCQaBQLQVGakVaakISakJiH0ISakNSImLGN6B4"},
		{"map":"47122277636/47626b36dd/474S2743g33/6a6aP6d427/1P617S74631/11S3322723/631344b71c3/41b14g3332/716S4g442S7","nc":6,"press":14,"shots":55,"s3":37,"s2":46,"sol":"akJsKoakMWakFKK8akHMIIMCakEsakEEXcakGkakDSakD6DSDcakI6akISakOOOOakISakOYakPAakK8EOJiE2N6EOEi"},
		{"map":"72227652522/72S2322g72/67g7f77767g/6776625f61/c6663666346/36f3366S36/13331336133/1331a33113/d111S1f2411/da14da124S/e534e44454d","nc":7,"press":0,"shots":53,"s3":36,"s2":45,"sol":"OEakKeakRCakEiakCWakMqakPUDIakFyFyFABuOsLaakK8akMCakRCQaakHWakFeMqNmakRMakEsakDmMgTOC0OE"},
		{"map":"22345355544/227PP15554/22433151644/33455641P1/331556542P1/331517P421/55544711366/5P64461P36/557442115P6","nc":7,"press":13,"shots":53,"s3":36,"s2":45,"sol":"IIDwPUakGQakT2akNcakFyKKakEiakPANIakISakLQHqakEsHCakQaakLaakHCakCMakSSakTOakLQakE2HCLuakNmHWH-"},
		{"map":"45444464434/25cc7P2e2P/2c33c32P372/c3PPb3d333/f73355g7335/d6c2222333/733c3227337/74c3b44336/45P32343267/433d7356f7/33gb5P63254","nc":6,"press":0,"shots":58,"s3":39,"s2":49,"sol":"V4OEakUoakTEakUoV4UeTEakWWakKeakUAMqakPKMqakVuTEDIKUSmKyO2O2JOakJOakR0akPKakOOEsGaLuJ2Ke"},
		{"map":"55555777747/5S5221177P/66S31445567/6646155S67/2412SS6677S/21P6666775/1S4232112PP/S227211516/4111775P442/111775544P/4P725666233","nc":7,"press":0,"shots":58,"s3":39,"s2":49,"sol":"akDIakEYakF8OEakKeakUeakUoVQBuRWakMqakOiakKUH-RCSmakGuRCakKKKKK8akBkakOOakC0NmNmakKKImakLuakQQFKN6"},
		{"map":"56111567231/566a645P1P/P6f66ePd52P/325f51d556/5P55733335S/443545d135/34633424433/7P47d614S3/75P4d733744","nc":7,"press":14,"shots":61,"s3":41,"s2":52,"sol":"akFKGkEEGuFKakLkakFUG4akGkHWakC0HWakGkHWHCakGQFeakDIISakEOOsakPUakLuDmakDwakSwQaR-akOYakPeE2NSEOEi"},
		{"map":"75777777777/5677777765/7e566f6S557/7e5666f55g/7SS556551S3/77d44444eS/7S445554477/3S55555533/3431a11133S/333S111333/33317111333","nc":6,"press":0,"shots":59,"s3":40,"s2":50,"sol":"OEKeMqMMakDILaakBuakMgakRCakN6SwRCLaakMgL4akN6LaakMgN6NSSwakLkakN6akLaakMgakN6akNSakJOakJOK8akHWJ2Ke"},
		{"map":"23744477361/235467P712/44P55661232/7766366322/5P457742633/4546713235/34566622441/2571622243/677P1163356","nc":7,"press":13,"shots":52,"s3":36,"s2":44,"sol":"JsakLuSSPUakMWakRWO2Q4akPUKKJOIwakImakO2H0akHMakPoakISakQGMCG4QkakHCPUE2NSH-E2NS"},
		{"map":"44441444424/1P75777762/677gg75ggg7/g7aag71cg7/7P717771747/77g7773777/g777777aP7P/7511g75116/777a3111775/32P75a6745/b67727745e3","nc":7,"press":0,"shots":63,"s3":43,"s2":54,"sol":"V4DIakEYakGaakHqakUoakEOakGuC-QuakN6akEsakRgakDSakE2JYHMakO2akMWakM-akJ2akImakNwakM-akI6akHgakH-akCWakPyakHWakL4akFKakFeWME2FK"},
		{"map":"51371111114/11134151PS/54555SP73SS/543555S525/23251222222/2222P22237/2777SP17344/7777717777/4SS444P43SS/P4P7142444/33333337334","nc":6,"press":0,"shots":52,"s3":36,"s2":44,"sol":"S6XIakWqakDIakQuakEYakF8akHqMgNcNmakMgakMqakH0akPoakJsKAO2IcakHWGuakI6akPyE2akE2akH-BkakFKIm"},
		{"map":"44414222133/44dc7P146c/44d55123a2d/435522413c/4bS46351157/5S55221a56/5d45S2211cS/443522SP32/42S51227a73","nc":7,"press":14,"shots":71,"s3":49,"s2":61,"sol":"GuakIIakEiakEOakGkPUakEiakLkEOL4akEOakMCakEEakKANcakDSDcakCCakKeImTOakPAakJ2akUKakOONmakMgKyPUOiakOEakFeakF8akEiakEEHWakH-akE2akNSMqG4"},
		{"map":"27636647411/4d77367441/1147e6674S1/63d77c441c/13S475g4143/3S7477S3aS/S53a47d3722/6317441132/3231dd21332/b5431133b5/2543S1a72S5","nc":7,"press":0,"shots":53,"s3":37,"s2":45,"sol":"DIEiFAakDIakV4QuakN6akEsakDSakDwakRgFyakWMakUyMWakU8RCI6akJ2akNwakBQakSwJEakGuakHMBkakBkEEFKKe"},
		{"map":"44425164672/4754464275/56761547751/2666257451/P2662567614/P655111157/66551655452/55P1716122/45776115156","nc":6,"press":13,"shots":60,"s3":41,"s2":51,"sol":"FKakQ4akVQSmFUakTiakS6akKAakMCakK8akOEMCM-SwakEONwakLaakTEakVuI6NcakKyakOENSFeOOakEYMqakEiakLQNmakOOHWH-"},
		{"map":"73655575667/5gP6556f71/4g766566g74/P47g66gg44/444P7fg74d6/d1P4774416/111d4gd4167/1c11d41167/33211411g74/312361P7g4/25e53737431","nc":7,"press":0,"shots":61,"s3":42,"s2":52,"sol":"DIakISakV4QuakEYakTiakLQakOYMgakTiakC0akN6EEFAakMgO2GQHqakPoakF8QkISakFyPyRCCMakSSIwakLGakH-RqE2FAKeJE"},
		{"map":"74211111636/1627412111/SS22611S35S/325S622421/1444P241112/2534245P1P/P53356661S4/5335665723/33777552465/65613557S7/741123S442P","nc":7,"press":0,"shots":61,"s3":42,"s2":52,"sol":"QuLGakMgakOEakW-akMgJ2akK8I6akH-akMgakDINwakM-I6akI6akIwakFKakQ4akBkJiGGC0akIwakLGCgKKKeI6PKakLGakQQakImFKN6"},
		{"map":"11517274717/ge42343753/43422327342/4472Sg2724/454P12S74PS/45572574e3/5e314g4P774/5125P45423/57335417d55","nc":6,"press":14,"shots":62,"s3":43,"s2":53,"sol":"SSLkakUAakN6akFKakGkakGaakGGakGaP8akVuPyPAakOOPAakRWakPyakQGakTEUUakMqakT2MgakQkakSmakP8akVuakBkCgD6KUKAakFoEiakPeE2"},
		{"map":"54466367444/4f3653g64S/636323S1567/667c143366/6f3S1113g76/3631111b66/66633233366/6363S33166/4466Sd65643/4e666f6S44/7761443S744","nc":7,"press":0,"shots":62,"s3":43,"s2":53,"sol":"DIOEakKeDIGGakB4GGakDIakB4akEEakEiakS6akRCEsakD6akTOOYakNmakVGakScakImFyakR0HgakMCakIwakGuakNcEEakEEKAakJ2akH0KeGaLu"},
		{"map":"51551544464/4P5555P441/664464776P7/6774466135/773266713P4/7221657554/22747722246/1777721626/22522231463","nc":7,"press":13,"shots":62,"s3":43,"s2":53,"sol":"GuJsHqHqQ4FKakHqT2akS6MWakPUO2PeakK8akCWakSSakS6PoISakNIakMgakCMDmakQkE2akKKakJiakE2MqNmPAOOKyH-JOKK"},
		{"map":"62274332424/42P3333224/42bc5c33236/322333262f/56564733e66/676773366c/P7473c2237g/3773324g7c/333522d43c2/b532644536/P22647P7266","nc":6,"press":0,"shots":57,"s3":40,"s2":49,"sol":"OEakRWakO2MgakUeakRCakNwOiakDIakPeM-akLaakEEUKakK8LQakKoLGKoMqLaFeakR0akPUakJsCMakKAH-akE2EsH-J2Ke"},
		{"map":"13551515313/4P5173S713/11S44312741/7147221771/47772777277/277S27754S/662222226P1/4S27621662/7165363626S/S66P346S36/432313334S3","nc":7,"press":0,"shots":60,"s3":42,"s2":51,"sol":"ISakEiOEakFUakJ2O2akVQakUyakQaakVuakJiJOIIHWKyakEsakGGPAakPARCakKeakC-akJ2akOYakPeakImakJOLkakGuF8akMWLuHWJ2Ke"},
		{"map":"23232417143/22444411S2/b2337711513/4431PP3357/P4P11653277/44g41eP3b7/S1643577466/11f33277d1/a1e33277166","nc":7,"press":14,"shots":61,"s3":43,"s2":52,"sol":"NmPAakFKOsOOakNIakNwSSakOsakUAO2akF8ISIIEODSMqakKKakHCakRMakNSakPAakDmI6JiKKI6JiQQakKKakD6FyQ4QQEOEi"},
		{"map":"27623677577/6262S22221/32b2262S222/13266f6S22/1b2b5662222/Sb76S36222/5126666b321/522222b221/77b2SS1b113/72562231a6/SS611251557","nc":6,"press":0,"shots":61,"s3":43,"s2":52,"sol":"V4akEiakCWQuakTiWgS6akOEakFyakWMLuNwakS6akVQakJsUAakTOakKyakPKKKakJ2akB4akM-N6akTsakK8PeUKHWHWKAakJ2akJOakNSakRqKe"},
		{"map":"16555263722/5554477222/66266P53642/44P6655532/44P71663275/4766644476/74744577776/4443322777/77332253611","nc":7,"press":13,"shots":61,"s3":43,"s2":52,"sol":"akGuakFKakH-GQDmakJsakDSMgHWakFoakIIakKyGuakFeEYakEiakMCakFyDmDIakO2QuakPUakOiFeMCakMqakC0LQakMMISJiRCGGKKIc"},
		{"map":"42337266634/1623f31663/11666411166/7d33a13146/77161777g11/P7gacg57g1/5e751555427/46e7554155/4455bdP1455/264547f445/25444722344","nc":7,"press":0,"shots":65,"s3":46,"s2":56,"sol":"LGakEiMgLGakHqakMgNmS6akMqakOYakCWOEakGuakPUakO2akOEakQGakLaakISOOakH-akRCakNcakOOFUakFyT2IIH-H-HWJ2HWOiKeG4akHWE2FK"},
		{"map":"41242676641/4746663464/633271P266S/36S22S2271/S322222SS3S/776P227671/4427S2S3443/72S741337P/6S7SS123742/232S2P1412/333711S1632","nc":6,"press":0,"shots":71,"s3":51,"s2":61,"sol":"akDIISakQuakPUakNwakNmakDcPKakPUakNmakU8WCVuakDSakPKakHqFKakGkOiQGFeakO2RMakP8akVaakVGakB4akUUKAakGuJORqakE2BQFyMCakMqLaHMImImE2FK"},
		{"map":"66245177443/266S24174d/16255633666/2227533366/e1376774222/1113g4dP22/P5533a66171/5554366611/374444b255P","nc":7,"press":14,"shots":59,"s3":42,"s2":51,"sol":"akFKQ4VQUeakGkakMWakTiakP8akKKFeakKyakSmakM-akE2akK8akEiISakISJsakNmakSmakFyOiakGaakPKakHqakISB4HWLkF8GGGuEOEi"},
		{"map":"33327337333/7e44454461/646dS444443/47c34556d4/44477457434/4S4442SS24/46457444644/d734a63274/13S6113S461/S542774d2a/5544d6d21c2","nc":7,"press":0,"shots":63,"s3":45,"s2":54,"sol":"DIakEYakDIakS6akXIakRgPoDSGGLkakNwakOYakQkakKoakNwK8akPUBkGkIIMgakLkMgakTiGaEOakOOakRCakKUakLQakKyH-akPeImMCMqDcN6"},
		{"map":"33562466612/6631166251/41141243211/11P112P141/56122331525/254P432145/2P232222225/2242612644/341344434P3","nc":6,"press":13,"shots":71,"s3":51,"s2":61,"sol":"FKakT2akQ4ScakJsTsakMgakS6akOYakGkakTsakIIakR0akRgSIOiakPAakP8SIakO2akTOQkP8akPUakEOakRWakEYEiEYakJOS6akKAIwOOCMMCHWakIIGuMqJ2P8PK"},
		{"map":"22266447711/2566c27711/22P3643774a/P26fd4477a/2416g447311/65P1443414/222664473aa/225644ag1a/122ff4f7g1P/2566P47713/3226641d771","nc":7,"press":0,"shots":63,"s3":45,"s2":54,"sol":"GGIcakJOakIcakKADIakJiakLkKKKeakLuakMgakM0akL4akEYakKoKULuakKKakKyakMCLuMqKKLuakKyakS6akUAakLGRCTEakSmakGQakScakXmakD6akE2akFU"},
		{"map":"57512247574/7511121157/37P16221P47/67441P557S/66P51615766/3P351155P6/3361S557653/12675557S2/33P15557433/4366776637/2436S7S6SP4","nc":7,"press":0,"shots":66,"s3":47,"s2":57,"sol":"akDIakLGakMWIcakV4akJsMgakQuOiakQuNwakKyOYakISJsakMgKUakJsakIIH-HqakJEEsKULQFKakMCMCOOakLQUAM-DmakGaakFAakH-IwLuE2FK"},
		{"map":"42255264477/255S6145a1/252S6541717/556b441177/57647411612/6654127472/6P5411SS242/4426177425/4S41f772275","nc":6,"press":14,"shots":65,"s3":47,"s2":56,"sol":"Q4PUFKakGkEYakFeFUakGGNmakP8NcMqVuakMgD6NmakEEakOYP8O2akMgOOakKyakO2akN6akKKakJYakNmakFyakIwakK8TERCGGakFeakGuJOakKKFyGG"}
	];
	if (typeof module !== "undefined" && module.exports) module.exports = L; else window.MESDyeLevels = L;
})();

/* MES Bubble Burst: the "Ink on paper" look. Everything here is drawn by code: flat print colours, a wobbly pen line, no gloss.
   ICON = the power-ups and the special bubbles as small SVG drawings; wobble() = a pen circle; paper() = the page behind the board. */
(function () {
	"use strict";
	var K = "#2b2622", P = "#f6eedd";
	function svg(body) { return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="128" height="128" fill="none" stroke="' + K + '" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">' + body + "</svg>"; }
	var ICON = {
		dye: svg('<path fill="' + P + '" d="M25 8h14v13l13 24c4 7-1 13-8 13H20c-7 0-12-6-8-13l13-24z"/><path stroke="none" fill="#d8493c" d="M20 38c8-4 15 4 25-1l6 11c3 5-2 8-7 8H20c-5 0-9-4-6-9z"/><path d="M25 8h14v13l13 24c4 7-1 13-8 13H20c-7 0-12-6-8-13l13-24zM22 8h20"/><circle cx="28" cy="47" r="2.6" fill="' + P + '" stroke="none"/><circle cx="37" cy="44" r="1.8" fill="' + P + '" stroke="none"/>'),
		brush: svg('<path fill="#c98a4b" d="M52 7c5 3 5 6 2 10L35 38l-8-7z"/><path fill="#b9b2a4" d="M27 31l8 7-4 5-9-8z"/><path fill="#3f78b8" d="M22 35l9 8c0 9-9 14-22 14 6-4 5-8 6-12 1-6 3-9 7-10z"/><path d="M18 45c0 3-1 5-3 7"/>'),
		bucket: svg('<path fill="#8a62a8" d="M10 25c-6 4-5 16-5 24 0 5 7 5 7 0 0-6 2-9 8-10z"/><path fill="#cfc7b6" d="M12 24 45 13l9 34c-7 8-19 12-28 9z"/><ellipse cx="28.500" cy="19" rx="17" ry="6.500" transform="rotate(-18 28.500 19)" fill="#8a62a8"/><path d="M15 17C18 3 36 0 43 10"/>'),
		rainbow: svg('<circle cx="32" cy="32" r="27" fill="' + P + '"/><path stroke="none" fill="#d8493c" d="M32 5a27 27 0 0 1 23.400 13.500L32 32z"/><path stroke="none" fill="#e8b13c" d="M55.400 18.500a27 27 0 0 1 0 27L32 32z"/><path stroke="none" fill="#56a064" d="M55.400 45.500A27 27 0 0 1 32 59V32z"/><path stroke="none" fill="#3f78b8" d="M32 59A27 27 0 0 1 8.600 45.500L32 32z"/><path stroke="none" fill="#8a62a8" d="M8.600 45.500a27 27 0 0 1 0-27L32 32z"/><path stroke="none" fill="#5fb9b4" d="M8.600 18.500A27 27 0 0 1 32 5v27z"/><circle cx="32" cy="32" r="27"/><circle cx="32" cy="32" r="7" fill="' + P + '"/>'),
		bomb: svg('<circle cx="29" cy="37" r="21" fill="#4a4540"/><path fill="#8d867b" d="M36 14l10 6-4 7-10-6z"/><path d="M42 16c2-8 8-9 12-6"/><path stroke="#d8493c" d="M55 4l1 3M60 10l-3 1M59 17l-3-2M48 5l2 2"/><path stroke="' + P + '" d="M15 36c0-7 4-11 9-12"/>'),
		fire: svg('<path fill="#d8493c" d="M33 4c2 10 20 16 20 34 0 13-9 21-21 21S11 51 11 39c0-8 4-12 7-17 1 5 3 7 6 8-1-10 3-19 9-26z"/><path fill="#e8b13c" d="M33 29c2 6 9 9 9 17 0 7-4 11-10 11s-10-4-10-10c0-4 2-6 4-9 1 3 2 4 4 4-1-5 0-9 3-13z"/>'),
		coin: svg('<circle cx="32" cy="32" r="25" fill="#e8b13c"/><circle cx="32" cy="32" r="17" stroke-width="2.200"/><path d="M32 23c-5 6-8 9-8 13a8 8 0 0 0 16 0c0-4-3-7-8-13z" fill="' + P + '" stroke-width="2.600"/>'),
		purse: svg('<circle cx="32" cy="32" r="29" fill="#f1dfb4"/><path fill="#c9803f" d="M22 24h20c7 6 11 14 9 22-1 6-6 8-19 8s-18-2-19-8c-2-8 2-16 9-22z"/><path fill="#e8b13c" d="M20 18c4 2 6-2 12-2s8 4 12 2l-3 7H23z"/><circle cx="32" cy="40" r="6.500" fill="#e8b13c" stroke-width="2.600"/>'),
		stone: svg('<path fill="#a59d90" d="M20 6 42 4l15 15 3 19-12 18-22 5L8 48 4 27z"/><path stroke-width="2.400" d="M20 6l6 14-9 9L4 27M26 20l18 2 13-3M44 22l4 16-9 9 9 9M39 47l-13-3-9-15M26 44l0 17"/>'),
		aim: svg('<circle cx="42" cy="15" r="9.500" fill="' + P + '"/><path stroke="#e8b13c" stroke-width="7" stroke-dasharray=".1 11.500" d="M32 59 12 34l19-17"/><path d="M8 24v20"/>'),
		undo: svg('<path stroke="currentColor" stroke-width="5" d="M21 12 8 25l13 13M9 25h28a14.500 14.500 0 0 1 0 29H20"/>'),
		hint: svg('<path fill="#e8b13c" d="M32 6a19 19 0 0 0-11 34.500V47h22v-6.500A19 19 0 0 0 32 6z"/><path fill="#cfc7b6" d="M23 47h18v7c0 3-4 5-9 5s-9-2-9-5z"/><path stroke-width="2.600" d="M27 30l5 5 5-5M32 35v11"/>'),
		look: svg('<path fill="' + P + '" d="M32 7C16 7 5 18 5 32s11 25 25 25c6 0 6-5 4-8-3-5 0-9 5-9h9c7 0 11-4 11-10C59 16 47 7 32 7z"/><circle cx="19" cy="26" r="4.500" fill="#d8493c" stroke-width="2.400"/><circle cx="31" cy="18" r="4.500" fill="#e8b13c" stroke-width="2.400"/><circle cx="45" cy="23" r="4.500" fill="#3f78b8" stroke-width="2.400"/><circle cx="18" cy="40" r="4.500" fill="#56a064" stroke-width="2.400"/>')
	};
	function noise(n) { var x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); }
	/* a circle as a pen draws it: not quite round, the ends overlap a little */
	function wobble(c, x, y, r, seed, amount) {
		var n = 9, i, pts = []; for (i = 0; i < n; i++) { var a = i / n * Math.PI * 2 + noise(seed) * 6, q = r * (1 + (noise(seed * 9 + i) - 0.5) * (amount == null ? 0.05 : amount)); pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
		c.beginPath();
		for (i = 0; i <= n; i++) { var p = pts[i % n], w = pts[(i + 1) % n], mx = (p[0] + w[0]) / 2, my = (p[1] + w[1]) / 2, k = 1.055; mx = x + (mx - x) * k; my = y + (my - y) * k; if (!i) c.moveTo(mx, my); else c.quadraticCurveTo(x + (p[0] - x) * k, y + (p[1] - y) * k, mx, my); }
	}
	/* the page: warm paper (or a dark blue one), fibres, and loose pencil bubbles near the edges */
	function paper(c, w, h, dark) {
		var i, x, y, s = Math.max(120, Math.min(w, h)); c.save();
		c.fillStyle = dark ? "#1f2b33" : "#efe5d0"; c.fillRect(0, 0, w, h); c.lineCap = "round";
		c.strokeStyle = dark ? "rgba(255,255,255,0.05)" : "rgba(110,80,40,0.10)"; c.lineWidth = 1;
		for (i = 0; i < Math.min(420, w * h / 1600); i++) { x = noise(i + 1) * w; y = noise(i + 700) * h; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (noise(i + 90) - 0.5) * 11, y + (noise(i + 31) - 0.5) * 11); c.stroke(); }
		c.strokeStyle = dark ? "rgba(246,238,221,0.13)" : "rgba(60,48,38,0.15)";
		for (i = 0; i < Math.min(46, w * h / 9000); i++) { var r = s * (0.02 + noise(i + 5) * 0.06); x = noise(i + 41) * w; y = noise(i + 77) * h; c.lineWidth = 1.4; wobble(c, x, y, r, i + 3, 0.12); c.stroke(); if (r > s * 0.03) { c.beginPath(); c.arc(x, y, r * 0.68, 3.5, 4.5); c.stroke(); } }
		c.restore();
	}
	window.MESDyeInk = { ICON: ICON, uri: function (n) { return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(ICON[n]); }, wobble: wobble, paper: paper, K: K, P: P };
})();

/* MES Bubble Burst page (mes.fm/dyeburst; called MES Dyeburst until 2026-12-23, the ids, storage keys and Hive id keep that name). Rules: lib.js (window.MESDye). Levels: levels.js (window.MESDyeLevels, written by make-levels.js).
   State in localStorage "mes-dyeburst:v1" (purse, stars, settings, statistics, the running game of each mode).
   Hive: main_js/hive.js signs one custom_json (id "mes_dyeburst") per saved game, /api/dyeburst replays it. On localhost (no /api) an
   in-browser stand-in (localStorage "mes-dyeburst:mock") does that. Debug: window.MESDyeDebug (step(ms) for a hidden pane). */
(function () {
	"use strict";
	var D = window.MESDye, LV = window.MESDyeLevels, A = D && D.A;
	var root = document.getElementById("db");
	if (!D || !LV || !root) return;
	var $ = function (id) { return document.getElementById(id); };
	var MOCK = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
	var API = "/api/dyeburst", IMG = "/dyeburst/img/", SITE = "https://mes.fm/dyeburst";
	var LS = "mes-dyeburst:v1", COARSE = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
	var view = $("db-view"), stage = $("db-stage"), cv = $("db-cv"), cx = cv.getContext("2d");
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function num(n) { return Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
	function plural(n, w) { return num(n) + " " + w + (n === 1 ? "" : "s"); }
	var toastT;
	function toast(m) { var t = $("db-toast"); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3200); }

	/* ---------- what is kept ---------- */
	var S = { purse: 60, stars: {}, best: {}, lvl: 1, md: "l", snd: true, sym: true, calm: false, any: false, lbk: "d", g: {}, tips: {}, look: { sh: "round", fi: "ink", bg: "paper" }, rules: 1, art: 0, full: false,
		st: { games: 0, shots: 0, pop: 0, drop: 0, coins: 0, spent: 0, big: 0, streak: 0 }, top: [], days: {} };
	try { var old = JSON.parse(localStorage.getItem(LS) || "{}"); Object.keys(S).forEach(function (k) { if (old[k] !== undefined && typeof old[k] === typeof S[k]) S[k] = old[k]; }); } catch (e) { /* first visit */ }
	if (!(S.purse >= 0 && S.purse < 1e9)) S.purse = 60;
	if (S.rules !== 2) { S.rules = 2; S.g = {}; S.best = {}; S.top = []; }      // 2026-12-23: fuller boards and new levels; stars and coins stay
	if (S.art !== 1) { S.art = 1; if (S.look.sh === "round" && S.look.fi === "glossy" && S.look.bg === "night") S.look = { sh: "round", fi: "ink", bg: "paper" }; }      // 2026-12-26: the drawn look is the new standard; a look somebody chose stays
	S.lvl = Math.max(1, Math.min(LV.length, S.lvl | 0 || 1));
	var saveT;
	function saveNow() { clearTimeout(saveT); saveT = 0; keepGame(); try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { /* storage full or off */ } }
	function save() { if (!saveT) saveT = setTimeout(saveNow, 400); }
	window.addEventListener("pagehide", saveNow);
	document.addEventListener("visibilitychange", function () { if (document.hidden) saveNow(); });

	/* ---------- the running game ---------- */
	var run = { g: null, md: "l", level: 1, seed: "", date: "", list: [], aim: D.MID, demo: null, paid: null, tool: null, col: 0, cursor: -1, hint: null, busy: false, ended: false };
	var V = { b: new Int8Array(D.N), off: 0 };                         // the board as drawn (behind the rules while a shot flies)
	var fly = null, dying = [], falling = [], bits = [], texts = [], coins = [], slide = 0, shake = 0, dirty = true;
	function today() { return D.utcDate(Date.now()); }
	function show() { V.b = run.g.b.slice(); V.off = run.g.off; }
	function keepGame() {
		var g = run.g; if (!g || run.demo) return;
		if (g.over) { delete S.g[run.md]; return; }
		if (run.md === "e" || run.md === "d") { S.g[run.md] = run.list.length ? { s: run.seed, d: run.date, a: D.encode(run.list) } : undefined; return; }
		var o = {}; Object.keys(g).forEach(function (k) { if (k !== "b" && k !== "hist") o[k] = g[k]; });
		S.g[run.md] = g.n ? { lv: run.level, g: o, b: Array.prototype.join.call(g.b, ",") } : undefined;
	}
	function start(md, opt) {
		opt = opt || {};
		if (run.g && !opt.keep) keepGame();
		run.md = md; run.list = []; run.demo = null; run.paid = null; run.tool = null; run.hint = null; run.aim = D.MID; run.ended = false; run.date = ""; run.cursor = -1;
		fly = null; dying = []; falling = []; bits = []; texts = []; coins = []; slide = 0;
		var old = opt.fresh || opt.demo ? null : S.g[md];
		run.g = null;
		if (md === "l") {
			run.level = Math.max(1, Math.min(LV.length, opt.level || S.lvl)); run.seed = "level-" + run.level;
			if (old && old.lv === run.level) thaw(old);
			if (!run.g) run.g = D.create("l", run.seed, { level: LV[run.level - 1], coins: opt.demo ? 0 : S.purse });
			if (!opt.demo) S.lvl = run.level;
		} else if (md === "z") {
			run.seed = seed(); if (old) thaw(old);
			if (!run.g) run.g = D.create("z", run.seed, { coins: S.purse });
		} else {
			run.date = md === "d" ? today() : ""; run.seed = md === "d" ? D.dailySeed(run.date) : opt.seed || seed();
			if (old && (md === "e" || old.d === run.date)) { var l = D.decode(old.a), x = l && D.replay(md, old.s, l); if (x && !x.err && !x.g.over) { run.g = x.g; run.seed = old.s; run.list = l; } }
			if (!run.g) run.g = D.create(md, run.seed);
		}
		if (opt.demo) { run.demo = { list: D.decode(LV[run.level - 1].sol), i: 0, t: 0.9 }; }
		else { S.md = md; if (!run.g.n) S.st.games++; }
		document.documentElement.classList.add("db-gaming");
		show(); closeOv(); hud(); tools(); pal(); save(); dirty = true;
		if (!opt.demo) coach();
	}
	function thaw(o) {
		try {
			var g = o.g; g.b = Int8Array.from(o.b.split(",").map(Number)); g.hist = [];
			if (g.b.length !== D.N || g.over) return;
			g.coins = S.purse; run.g = g; run.seed = g.seed;
		} catch (e) { /* start afresh */ }
	}
	function seed() { var s = "", abc = "abcdefghjkmnpqrstuvwxyz23456789"; for (var i = 0; i < 10; i++) s += abc.charAt(Math.floor(Math.random() * abc.length)); return s; }

	/* play one action of the rules and set the pictures going */
	function doAct(code) {
		if (fly) return null;
		var g = run.g, was = { coins: g.coins, over: g.over };
		var ev = D.act(g, code);
		if (!ev) return null;
		if (!run.demo) { run.list.push(code); if (run.md === "l" || run.md === "z") S.purse = g.coins; var paid = was.coins - g.coins; if (code > D.AMAX && paid > 0) S.st.spent += paid; }
		run.hint = null;
		if (code <= D.AMAX) launch(ev);
		else if (ev.undo) { if (run.paid != null) unpay(); run.ended = false; closeOv(); dying = []; falling = []; show(); snd("undo"); say("Your last shot is back."); }
		else if (ev.more) { run.ended = false; closeOv(); snd("buy"); say("Five more bubbles."); }
		else if (ev.paint) {
			ev.paint.forEach(function (c, i) { V.b[c] = g.b[c]; splash(c, V.off, ev.col, i * 0.03); });
			snd("paint"); say(ev.paint.length === 1 ? "Painted one bubble " + NAMES[ev.col] + "." : "Painted " + ev.paint.length + " bubbles " + NAMES[ev.col] + ".");
		} else if (ev.dye) { snd("paint"); burstAt(D.SX, D.SY, ev.dye, 10); say("Your bubble is now " + NAMES[ev.dye] + "."); }
		else if (ev.special) { snd("buy"); say({ 20: "Rainbow loaded.", 21: "Bomb loaded.", 22: "Fireball loaded." }[ev.special]); }
		else if (ev.aim) { snd("buy"); say("Long aim for the next " + D.AIM_SHOTS + " shots."); }
		else if (ev.swap) snd("swap");
		else if (ev.cancel) snd("undo");
		hud(); tools(); pal(); save(); dirty = true;
		return ev;
	}

	/* ---------- a shot on the screen ---------- */
	function launch(ev) {
		var L = [0], p = ev.pts;
		for (var i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
		fly = { ev: ev, L: L, d: 0, i: 1, burn: [] };
		if (ev.kind === D.FIRE) fly.burn = ev.pop.map(function (x) {     // when does the fireball pass each bubble?
			var r = (x[0] / D.COLS) | 0, X = D.cx(V.off, r, x[0] % D.COLS), Y = D.cy(r), best = 1e9, at = 0;
			for (var k = 1; k < p.length; k++) for (var s = 0; s <= 1.0001; s += 0.05) { var d = Math.hypot(p[k - 1][0] + (p[k][0] - p[k - 1][0]) * s - X, p[k - 1][1] + (p[k][1] - p[k - 1][1]) * s - Y); if (d < best) { best = d; at = L[k - 1] + (L[k] - L[k - 1]) * s; } }
			return [at, x[0], x[1]];
		}).sort(function (a, b) { return a[0] - b[0]; });
		snd("shoot"); hideTip();
	}
	function flyAt() { var f = fly, p = f.ev.pts, i = f.i, k = (f.d - f.L[i - 1]) / Math.max(1e-6, f.L[i] - f.L[i - 1]); k = Math.max(0, Math.min(1, k)); return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k]; }
	function stepFly(dt) {
		var f = fly; f.d += dt * 70;
		while (f.i < f.L.length - 1 && f.d >= f.L[f.i]) { f.i++; snd("wall"); }
		while (f.burn.length && f.burn[0][0] <= f.d) { var b = f.burn.shift(); V.b[b[1]] = 0; splash(b[1], V.off, D.colOf(b[2]), 0); snd("pop", bits.length); }
		if (f.d >= f.L[f.L.length - 1]) { fly = null; land(f.ev); }
	}
	function land(ev) {
		var g = run.g, off = V.off, at = ev.pts[ev.pts.length - 1], C = D.COLS;
		var X = at[0], Y = at[1];
		if (ev.cell >= 0) { X = D.cx(off, (ev.cell / C) | 0, ev.cell % C); Y = D.cy((ev.cell / C) | 0); }
		if (ev.kind !== D.FIRE) ev.pop.map(function (x) { var r = (x[0] / C) | 0; return [Math.hypot(D.cx(off, r, x[0] % C) - X, D.cy(r) - Y), x]; }).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (o, i) {
			var x = o[1], r = (x[0] / C) | 0;
			dying.push({ x: D.cx(off, r, x[0] % C), y: D.cy(r), k: x[1], t: -Math.min(0.45, o[0] * 0.035 + i * 0.012), i: i });
		});
		ev.drop.forEach(function (x) { var r = (x[0] / C) | 0; falling.push({ x: D.cx(off, r, x[0] % C), y: D.cy(r), vx: (Math.random() - 0.5) * 9, vy: -4 - Math.random() * 5, k: x[1] }); });
		if (ev.kind === D.BOMB) { shake = S.calm ? 0 : 0.35; snd("bomb"); burstAt(X, Y, 8, 26); }
		else if (!ev.pop.length) snd("stick");
		if (ev.ice && ev.ice.length) snd("ice");
		show();
		if (ev.rows) { slide = -ev.rows * D.H; if (ev.steel) snd("steel"); }
		if (ev.coins) {
			texts.push({ x: X, y: Y, t: 0, s: "+" + num(ev.pts10) + (ev.streak > 1 ? "  ×" + ev.streak : "") });
			for (var i = 0; i < Math.min(9, ev.coins); i++) coins.push({ x: X + (Math.random() - 0.5) * 4, y: Y + (Math.random() - 0.5) * 3, t: -i * 0.05 });
			if (!run.demo) { S.st.pop += ev.pop.length; S.st.drop += ev.drop.length; S.st.coins += ev.coins; S.st.big = Math.max(S.st.big, ev.pop.length + ev.drop.length); S.st.streak = Math.max(S.st.streak, ev.streak); if (run.md === "l" || run.md === "z") S.purse = g.coins; }
		}
		if (!run.demo) S.st.shots++;
		if (ev.clear) { texts.push({ x: 11, y: 9, t: 0, s: "Board clear! +1,000", big: 1 }); snd("win"); }
		var parts = [];
		if (ev.pop.length) parts.push(ev.pop.length + " burst"); if (ev.drop.length) parts.push(ev.drop.length + " fell"); if (ev.purses) parts.push(plural(ev.purses, "purse") + " opened");
		if (ev.coins) parts.push("+" + plural(ev.coins, "coin")); if (ev.rows && !ev.clear) parts.push(ev.steel ? "the ceiling came down" : "a new row came in");
		say(parts.length ? parts.join(", ") + "." : "No match: it sticks.");
		hud(); tools(); pal(); save();
		if (wish) { var w = wish; wish = ""; if (!g.over && !run.demo) useTool(w); }
		if (g.over) { run.ended = true; setTimeout(function () { if (run.g === g && g.over) finish(ev); }, S.calm ? 250 : 900); }
	}

	/* ---------- the end of a game ---------- */
	function btn(o, label, go) { return '<button type="button" class="db-b' + (go ? " db-b--go" : "") + '" data-o="' + o + '">' + label + "</button>"; }
	function finish(ev) {
		var g = run.g, L = LV[run.level - 1], undo = g.over !== "win" && g.hist.length && g.hist[g.hist.length - 1].coins >= D.COST.undo;
		if (run.demo) { run.demo = null; ov('<h3>That is one way to do it</h3><p>' + g.n + " shots, and not one coin spent.</p><div class=\"db-bs\">" + btn("retry", "▶︎ Now you", 1) + btn("menu", "☰ Levels") + "</div>"); return; }
		if (run.md === "l" && g.over === "win") {
			var s = g.n <= L.s3 ? 3 : g.n <= L.s2 ? 2 : 1, was = S.stars[run.level] || 0, more = run.level < LV.length;
			S.stars[run.level] = Math.max(was, s); if (!S.best[run.level] || g.n < S.best[run.level]) S.best[run.level] = g.n;
			if (more) S.lvl = run.level + 1;
			snd("win"); if (!S.calm) for (var i = 0; i < 5; i++) burstAt(4 + i * 3.5, 6 + (i % 2) * 4, 1 + i, 16);
			ov('<div class="db-stars" role="img" aria-label="' + plural(s, "star") + '">' + "★★★".slice(0, s) + "<i>" + "★★★".slice(s) + "</i></div><h3>Level " + run.level + ' done</h3><div class="db-res"><span><b>' + num(g.sc) + "</b> points</span><span><b>" + g.n + "</b> of " + g.lim + " shots</span></div>" +
				(s < 3 ? '<p class="s">Three stars: ' + L.s3 + " shots or fewer.</p>" : "") + (more ? "" : "<p>You have cleared the last level. Well played!</p>") + '<div class="db-bs">' + (more ? btn("next", "Next level ▶︎", 1) : "") + btn("retry", "↺ Again", !more) + btn("menu", "☰ Levels") + shareBtn() + "</div>");
		} else if (run.md === "l") {
			snd("lose");
			ov("<h3>" + (g.over === "shots" ? "Out of bubbles" : "The bubbles reached the line") + "</h3><p>" + plural(D.left(g), "coloured bubble") + " left. You have " + plural(g.coins, "coin") + '.</p><div class="db-bs">' +
				(g.over === "shots" && g.coins >= D.COST.more ? btn("more", "＋5 bubbles (" + D.COST.more + " coins)", 1) : "") + (undo ? btn("undo", "Undo (" + D.COST.undo + " coins)") : "") + btn("retry", "↺ Try again", !(g.over === "shots" && g.coins >= D.COST.more)) + btn("demo", "Show me") + btn("menu", "☰ Levels") + "</div>");
		} else {
			pay(); snd(g.over === "done" ? "win" : "lose");
			ov("<h3>" + (run.md === "d" ? "Daily board " + esc(run.date) : "Endless") + (run.paid.rec ? " · new best!" : "") + '</h3><p style="font-size:1.8em;font-weight:700;margin:.1em 0">' + num(g.sc) + ' <small style="font-size:.55em">points</small></p><p class="s">' + plural(g.n, "shot") + ", " + num(g.popped) + " burst, " + num(g.dropped) + " fell, biggest shot " + g.best + "." +
				(g.over === "line" ? " The bubbles reached the line." : "") + (run.md === "d" && ev && ev.left ? " Coins left were worth " + num(5 * ev.left) + " points." : "") + " " + plural(run.paid.coins, "coin") + " went into your purse.</p>" +
				'<div class="db-bs">' + btn("hive", "Save to Hive leaderboard", 1) + btn("fresh", "↺ Play again") + (undo ? btn("undo", "Undo (" + D.COST.undo + " coins)") : "") + btn("copy", "Copy my result") + shareBtn() + btn("menu", "☰ Menu") + '</div><div id="db-hbox"></div>');
		}
		hud(); tools(); saveNow();
	}
	function shareBtn() { return window.MESScoreShare ? btn("share", MESScoreShare.label()) : ""; }
	/* the picture + text for "Share my score" (main_js/score-share.js) */
	function shareScore() {
		var g = run.g, lv = run.md === "l", L = LV[run.level - 1], s = lv ? (g.n <= L.s3 ? 3 : g.n <= L.s2 ? 2 : 1) : 0, b = lv ? D.create("l", run.seed, { level: L, coins: 0 }) : g, rows = Math.max(9, D.lowest(b) + 2), H1 = D.cy(rows - 1) + 1.2;
		MESScoreShare.open({
			game: "dyeburst", name: "MES Bubble Burst", accent: "#7a3df0", icon: "/dyeburst/img/logo.png", tag: "bubbleburst",
			url: "https://mes.fm/dyeburst?" + (lv ? "level=" + run.level : "m=" + run.md),
			title: lv ? "Level " + run.level + " " + "★★★".slice(0, s) : num(g.sc), sub: lv ? "Cleared with " + plural(g.n, "shot") : run.md === "d" ? "points, daily board " + run.date : "points, endless",
			stats: [["Points", num(g.sc)], ["Shots", lv ? g.n + " of " + g.lim : g.n], ["Burst", num(g.popped)], ["Fell", num(g.dropped)], ["Biggest shot", g.best]],
			text: "🫧 " + (lv ? "I cleared level " + run.level + " with " + plural(g.n, "shot") + " and " + plural(s, "star") : "I scored " + num(g.sc) + " points " + (run.md === "d" ? "on today's daily board" : "in endless mode") + " with " + plural(g.n, "shot")) + " in MES Bubble Burst!",
			board: { w: D.W, h: H1, draw: function (c) {   // a cleared level is empty, so its starting board is shown
				c.fillStyle = S.look.bg === "paper" ? "#f7efdc" : "#170c33"; c.fillRect(0, 0, D.W, H1);
				for (var i = 0; i < D.N; i++) if (b.b[i]) { var r = (i / D.COLS) | 0; if (r < rows) c.drawImage(sprite(b.b[i], 56), D.cx(b.off, r, i % D.COLS) - 1, D.cy(r) - 1, 2, 2); }
			} }
		});
	}
	/* end of a ranked game: the left-over coins go into the purse, the score into the lists (undo takes both back) */
	function pay() {
		var g = run.g, best = run.md === "d" ? S.days[run.date] || 0 : S.top.length ? S.top[0].sc : 0;
		run.paid = { coins: g.coins, rec: g.sc > best && best > 0, top: JSON.stringify(S.top), day: S.days[run.date] };
		S.purse += g.coins;
		if (run.md === "d") { if (g.sc > best) S.days[run.date] = g.sc; }
		else { S.top.push({ sc: g.sc, n: g.n, d: today() }); S.top.sort(function (a, b) { return b.sc - a.sc; }); S.top = S.top.slice(0, 10); }
	}
	function unpay() { S.purse = Math.max(0, S.purse - run.paid.coins); S.top = JSON.parse(run.paid.top); if (run.md === "d") { if (run.paid.day) S.days[run.date] = run.paid.day; else delete S.days[run.date]; } run.paid = null; }

	/* ---------- menus on the stage ---------- */
	var ovEl = $("db-ov"), lastFocus = null;
	function ov(html, x) {
		ovEl.innerHTML = '<div class="db-panel" role="dialog" aria-label="Bubble Burst menu">' + (x ? '<button type="button" class="db-x" data-o="close" aria-label="Close">✕</button>' : "") + html + "</div>";
		if (ovEl.hidden) lastFocus = document.activeElement;
		ovEl.hidden = false; ovEl.scrollTop = 0; hideTip(); run.tool = null; pal(); tools();
		var f = ovEl.querySelector(".db-b--go") || ovEl.querySelector(".db-lv.now") || ovEl.querySelector("button"); if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* old browser */ }
		dirty = true;
	}
	function closeOv() { if (ovEl.hidden) return; ovEl.hidden = true; ovEl.innerHTML = ""; try { (lastFocus && document.contains(lastFocus) && stage.contains(lastFocus) ? lastFocus : stage).focus({ preventScroll: true }); } catch (e) { /* fine */ } dirty = true; }
	function open(i) { return S.any || i === 1 || (run.md === "l" && i === run.level) || !!S.stars[i - 1] || !!S.stars[i]; }
	function menu() {
		var n = 0, i; for (i = 1; i <= LV.length; i++) n += S.stars[i] || 0;
		var h = "<h3>MES Bubble Burst</h3><div class=\"db-modes\">" +
			'<button type="button" data-o="d">Daily board<small>' + (S.days[today()] ? "Your best today: " + num(S.days[today()]) : "50 shots, same for everyone") + "</small></button>" +
			'<button type="button" data-o="e">∞ Endless<small>' + (S.top[0] ? "Best: " + num(S.top[0].sc) : "How long can you last?") + "</small></button>" +
			'<button type="button" data-o="z">Relax<small>No limits</small></button><button type="button" data-o="look">Bubble look<small>Paper, hearts, blocks, neon...</small></button></div>' +
			'<p style="display:flex;justify-content:space-between;margin:.2em 0 .5em"><b>Levels</b><span>★ ' + n + " / " + LV.length * 3 + "</span></p><div class=\"db-lvs\">";
		for (i = 1; i <= LV.length; i++) h += '<button type="button" class="db-lv' + (run.md === "l" && i === run.level ? " now" : "") + '" data-l="' + i + '"' + (open(i) ? "" : ' aria-disabled="true"') + ' aria-label="Level ' + i + (S.stars[i] ? ", " + plural(S.stars[i], "star") : open(i) ? "" : ", locked") + '">' + i + "<i>" + (S.stars[i] ? "★★★".slice(0, S.stars[i]) : open(i) ? "" : "🔒") + "</i></button>";
		h += '</div><div class="db-bs">' + btn("retry", "↺ Restart") + (run.md === "l" ? btn("demo", "Show me level " + run.level) : "") + btn("snd", S.snd ? "Sound: on" : "Sound: off") + btn("sym", S.sym ? "◆ Signs on" : "◇ Signs off") + btn("look", "Bubble look") + btn("any", S.any ? "Any level: on" : "Any level: off") + btn("full", S.full ? "Whole aim line: on" : "Whole aim line: off") + btn("calm", S.calm ? "Less movement: on" : "Less movement: off") + btn("lb", "Leaderboard") + btn("stats", "Statistics") + btn("how", "How to play") + (window.MESDyeAbout ? btn("about", "About") : "") + "</div>";
		ov(h, 1);
		var cur = ovEl.querySelector(".db-lv.now"); if (cur && cur.scrollIntoView && ovEl.scrollHeight > ovEl.clientHeight) ovEl.scrollTop = Math.max(0, cur.offsetTop - ovEl.clientHeight / 2);
	}
	function how() {
		ov("<h3>How to play</h3><p><b>Aim and shoot.</b> " + (COARSE ? "Drag to aim, let go to shoot. The dotted line shows the start of the path; a wall sends the bubble back at the same angle. Slide back down to the shooter to cancel." : "Move the mouse to aim, click to shoot. Or use ← → and Space. The dotted line shows the start of the path; a wall sends the bubble back at the same angle.") + " Three or more touching bubbles of one colour burst, and whatever hung on them falls.</p><p><b>Earn coins.</b> 1 for each burst bubble, 2 for each that falls, 10 for a purse, more for a streak.</p><p><b>Spend them.</b> Dye changes the bubble in the shooter. Brush paints one bubble on the board, Bucket a whole group. There are also a rainbow, a bomb, a fireball, the whole aim line, undo and hints.</p><p><b>Swap.</b> " + (COARSE ? "Tap" : "Click") + " the shooter to use the small bubble next to it first.</p><p><b>Ice</b> melts when something bursts beside it. <b>Stones</b> never match: make them fall, or bomb them.</p><div class=\"db-bs\">" + btn("close", "Got it", 1) + "</div>", 1);
	}
	ovEl.addEventListener("click", function (e) {
		if (e.target === ovEl && ovEl.querySelector(".db-x")) return closeOv();
		var l = e.target.closest("[data-l]"), b = e.target.closest("[data-o]");
		if (l) { var i = +l.getAttribute("data-l"); if (open(i)) start("l", { level: i }); else toast("Finish level " + (i - 1) + " first, or switch on \"Any level\" below."); return; }
		if (!b) return;
		var o = b.getAttribute("data-o");
		if (o === "close") closeOv();
		else if (o === "menu") menu();
		else if (o === "how") how();
		else if (o === "look") look();
		else if (/^(th|sh|fi|bg):/.test(o)) setLook(o);
		else if (o === "next") start("l", { level: run.level + 1, fresh: 1 });
		else if (o === "retry" || o === "fresh") again();
		else if (o === "demo") start("l", { level: run.level, demo: 1 });
		else if (o === "more") doAct(A.more);
		else if (o === "undo") doAct(A.undo);
		else if (o === "d" || o === "e" || o === "z") start(o);
		else if (o === "snd") { sound(); menu(); }
		else if (o === "sym") { var lk = !!ovEl.querySelector(".db-lks"); shapes(); if (lk) look("sym"); else menu(); }
		else if (o === "any") { S.any = !S.any; btns(); save(); menu(); }
		else if (o === "full") { S.full = !S.full; btns(); save(); menu(); }
		else if (o === "calm") { S.calm = !S.calm; btns(); save(); menu(); }
		else if (o === "lb" || o === "stats") { closeOv(); if (window.MESDyeAbout) tab(o); else { var cl = view.classList.contains("mes-pfill") && view.querySelector(".mes-pbtn"); if (cl) cl.click(); tab(o, 1); } }
		else if (o === "about") ov(window.MESDyeAbout, 1);
		else if (o === "hive") hiveBox();
		else if (o === "share") shareScore();
		else if (o === "copy") copy("MES Bubble Burst, " + (run.md === "d" ? "daily board " + run.date : "endless") + ": " + num(run.g.sc) + " points in " + run.g.n + " shots. " + SITE + "?m=" + run.md);
	});
	function again() { if (run.md === "l") start("l", { level: run.level, fresh: 1 }); else start(run.md, { fresh: 1 }); }
	function copy(t) { var done = function () { toast("Copied."); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { prompt("Copy this:", t); }); else prompt("Copy this:", t); }

	/* ---------- HUD, power-ups, colour chooser ---------- */
	var NAMES = ["", "red", "yellow", "green", "blue", "violet", "turquoise", "pink"];
	var TOOLS = [["dye", "Dye", "", "Change the colour of the bubble in the shooter"], ["brush", "Brush", "", "Paint one bubble on the board"], ["bucket", "Bucket", "", "Paint a whole group on the board"],
		["rainbow", "Rainbow", "", "Matches every group it touches"], ["bomb", "Bomb", "", "Bursts everything within two bubbles"], ["fire", "Fireball", "", "Burns a straight path to the top"],
		["aim", "Long aim", "", "See the whole path, every bounce and where it sticks, for " + D.AIM_SHOTS + " shots"], ["undo", "Undo", "", "Take back your last shot"], ["hint", "Hint", "", "Show a good shot"]];
	var INK = window.MESDyeInk;
	$("db-coin").innerHTML = INK.ICON.coin;
	$("db-tools").innerHTML = TOOLS.map(function (t, i) {
		return '<button type="button" class="db-tool" data-tool="' + t[0] + '" title="' + t[3] + " (" + (i + 1) + ')" aria-label="' + t[1] + ", " + D.COST[t[0]] + " coins: " + t[3] + '">' + '<span class="db-ti" aria-hidden="true">' + INK.ICON[t[0]] + "</span>" + '<span class="db-tn">' + t[1] + "</span><small>" + D.COST[t[0]] + "</small></button>";
	}).join("") + '<button type="button" class="db-tool db-tool--look" title="Change the shape, the material and the background (B)" aria-label="Bubble look"><span class="db-ti" aria-hidden="true">' + INK.ICON.look + '</span><span class="db-tn">Look</span><small>free</small></button>';
	function say(t) { $("db-status").textContent = t; }
	function hud() {
		var g = run.g; if (!g) return;
		var name = run.md === "l" ? "Level " + run.level : run.md === "d" ? "Daily board" : run.md === "e" ? "Endless" : "Relax";
		var sub = run.demo ? "Showing a solution" : g.lim ? plural(Math.max(0, g.lim - g.n), "shot") + " left" : plural(g.n, "shot");
		if (g.press && !run.demo) sub += " · ceiling in " + (g.press - g.n % g.press);
		$("db-hname").textContent = name; $("db-hsub").textContent = sub; $("db-hscore").textContent = num(g.sc);
		$("db-hst").textContent = g.streak > 1 ? "streak ×" + g.streak : "points";
		var c = $("db-hcoins"), t = num(g.coins); if (c.textContent !== t) { c.textContent = t; var box = $("db-hcoin"); box.classList.remove("bump"); void box.offsetWidth; box.classList.add("bump"); }
	}
	function canTool(t) {
		var g = run.g; if (!g || run.demo) return false;
		if (t === "undo") return !!(g.over !== "win" && g.hist.length && g.hist[g.hist.length - 1].coins >= D.COST.undo);
		if (g.over) return false;
		if (g.sp && t === ["rainbow", "bomb", "fire"][g.sp - D.RAINBOW]) return true;
		if (g.coins < D.COST[t]) return false;
		if (t === "hint") return run.md === "l" || run.md === "z";
		if (t === "aim") return !g.aim;
		if (t === "dye" || t === "rainbow" || t === "bomb" || t === "fire") return !g.sp;
		return true;
	}
	function tools() {
		var g = run.g;
		[].forEach.call($("db-tools").children, function (b) {
			var t = b.getAttribute("data-tool"); if (!t) return; var on = run.tool === t || (t === "aim" && g && g.aim > 0) || (g && g.sp && t === ["rainbow", "bomb", "fire"][g.sp - D.RAINBOW]);
			b.setAttribute("aria-disabled", canTool(t) || on ? "false" : "true"); b.setAttribute("aria-pressed", on ? "true" : "false");
			b.querySelector("small").textContent = t === "aim" && g && g.aim ? "×" + g.aim : D.COST[t];
		});
	}
	var wish = "";
	function useTool(t) {
		var g = run.g; if (!g) return;
		if (fly) { wish = t; return; }                                  // pressed while a shot is in the air: do it when it lands
		if (run.demo) return toast("This is the computer playing. Press ☰ to stop it.");
		if (run.tool === t) { run.tool = null; pal(); tools(); dirty = true; return; }
		if (g.sp && t === ["rainbow", "bomb", "fire"][g.sp - D.RAINBOW]) { doAct(A.cancel); return; }
		if (!canTool(t)) {
			if (g.over && t !== "undo") return;
			if (t === "undo" && !g.hist.length) return toast("Nothing to undo yet.");
			if (t === "hint" && run.md !== "l" && run.md !== "z") return toast("No hints in ranked games: it would not be fair.");
			if (g.sp) return toast("Shoot what is loaded first, or press it again to hand it back.");
			if (t === "aim" && g.aim) return toast("Long aim is already on.");
			snd("no"); return toast("That costs " + D.COST[t] + " coins and you have " + num(g.coins) + ". Burst some bubbles first.");
		}
		if (t === "dye" || t === "brush" || t === "bucket") {
			run.tool = t; var c = D.colours(g); run.col = t === "dye" ? 0 : c.indexOf(g.load) >= 0 ? g.load : c[0] || 1; run.cursor = -1; pal(); tools(); dirty = true; return;
		}
		if (t === "hint") return hint();
		doAct(A[t]);
	}
	$("db-tools").addEventListener("click", function (e) { var b = e.target.closest("button"), t = b && b.getAttribute("data-tool"); if (t) useTool(t); else if (b) look(); });
	function pal() {
		var p = $("db-pal"), t = run.tool, g = run.g;
		if (!t || !g || g.over) { p.hidden = true; run.tool = g && g.over ? null : t; return; }
		var cols = D.colours(g).filter(function (c) { return t !== "dye" || c !== g.load; });
		p.innerHTML = "<p>" + (t === "dye" ? "Which colour do you want to shoot?" : t === "brush" ? "Pick a colour, then the bubble to paint" : "Pick a colour, then the group to paint") + "</p><div>" + cols.map(function (c) { return '<button type="button" data-c="' + c + '" aria-pressed="' + (c === run.col) + '" aria-label="' + NAMES[c] + '" title="' + NAMES[c] + '"></button>'; }).join("") + '<button type="button" class="x" data-c="0" aria-label="Cancel" title="Cancel (Esc)">✕</button></div>';
		[].forEach.call(p.querySelectorAll("[data-c]"), function (b) { var c = +b.getAttribute("data-c"); if (c) { var k = document.createElement("canvas"), px = 80; k.width = k.height = px; k.getContext("2d").drawImage(sprite(c, px), 0, 0, px, px); b.appendChild(k); } });
		p.hidden = false;
	}
	$("db-pal").addEventListener("click", function (e) {
		var b = e.target.closest("[data-c]"); if (!b) return; var c = +b.getAttribute("data-c");
		pickCol(c);
	});
	function pickCol(c) {
		if (!c) { run.tool = null; pal(); tools(); dirty = true; return; }
		if (run.tool === "dye") { run.tool = null; doAct(A.dye + c); pal(); return; }
		run.col = c; pal(); dirty = true;
	}
	function paint(cell) {
		var g = run.g, t = run.tool, k = cell >= 0 ? g.b[cell] : 0;
		if (!k) return;
		if (!D.isCol(k)) return toast(k === D.STONE ? "A stone will not take any colour." : k === D.PURSE ? "That is a purse: burst something next to it." : k === D.STEEL ? "That is the ceiling." : "It is frozen: burst something next to it first.");
		if (k === run.col) return toast("That one is " + NAMES[k] + " already.");
		run.tool = null;
		if (t === "bucket" && !doAct(A.bucket)) return;
		doAct(D.paintCode(cell, run.col)); pal(); tools();
	}
	function hint() {
		if (!doAct(A.hint)) return;
		var g = run.g, best = null;
		D.moves(g, 10).slice(0, 8).forEach(function (m) { var v = m.val; if (!m.g.over) { var n = D.moves(m.g, 40)[0]; if (n) v = n.val; } if (!best || v > best.v) best = { v: v, m: m }; });
		if (!best) return;
		var c = best.m.codes, a = c[c.length - 1], sw = c.length > 1;
		run.hint = { a: a, swap: sw, tr: D.trace(g, a) }; run.aim = a; dirty = true;
		say(sw ? "Swap your two bubbles first, then shoot along the gold line." : "Shoot along the gold line."); tip(sw ? "Swap your two bubbles first, then shoot along the gold line" : "Shoot along the gold line", 5);
	}

	/* short tips on the stage, each shown once */
	var tipT = 0;
	function tip(t, s) { var e = $("db-tip"); e.textContent = t; e.hidden = false; tipT = s || 6; }
	function hideTip() { $("db-tip").hidden = true; tipT = 0; }
	var COACH = { 1: COARSE ? "Drag to aim, let go to shoot. Match three of a colour!" : "Move to aim, click to shoot. Match three of a colour!", 2: "Every burst pays coins. Wrong colour? Press the dye bottle and change it.", 3: "From here on the line is short: guess the rest. " + (COARSE ? "Tap" : "Click") + " the shooter to swap your two bubbles", 5: "Gold purses hold 10 coins: burst something next to one", 6: "The brush paints a bubble on the board. Make your own matches!", 14: "Frozen bubbles melt when something bursts beside them", 19: "Stones never match: make them fall", 21: "The ceiling comes down as you shoot. Watch the counter!" };
	function coach() { var k = run.md === "l" ? run.level : run.md, t = run.md === "l" ? COACH[run.level] : run.md === "d" ? "50 shots. Every coin left at the end is worth 5 points" : ""; if (t && !S.tips[k] && !run.g.n) { S.tips[k] = 1; tip(t, 7); } else hideTip(); }

	/* ---------- size ---------- */
	var G = { w: 0, h: 0, u: 20, x: 0, y: 0, dpr: 1, wide: false };
	var UH = D.SY + 2.1;
	function layout() {
		var w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
		var wide = w - Math.min(h / UH, 60) * D.W >= 260 && w > h, T = $("db-tools"), H = $("db-hud"), st = stage.style;
		G.w = w; G.h = h; G.wide = wide; stage.classList.toggle("is-wide", wide); view.classList.toggle("db-wide", wide);
		if (wide) {
			G.u = h / UH; G.x = (w - G.u * D.W) / 2; G.y = 0;
			var side = Math.min(G.x - 14, 210), cols = h < 560 ? 3 : 2, tw = Math.min(G.x - 14, cols === 3 ? 230 : 190);
			st.setProperty("--db-hw", side + "px"); st.setProperty("--db-hx", Math.max(6, G.x - side - 10) + "px");
			T.style.cssText = "grid-template-columns:repeat(" + cols + ",1fr);left:" + (G.x + G.u * D.W + 8) + "px;top:6px;width:" + tw + "px;";
			$("db-pal").style.cssText = "bottom:8px;"; 
		} else {
			var top = view.classList.contains("mes-pfill") && $("db-vbar").offsetHeight ? 98 : 58, two = h - top - 60 - UH * w / D.W >= 76, tb = two ? 138 : 60;
			G.u = Math.min(w / D.W, (h - top - tb) / UH); G.x = (w - G.u * D.W) / 2;
			G.y = top + Math.max(0, (h - top - tb - G.u * UH) / 2);
			st.setProperty("--db-hw", (w - 12) + "px"); st.setProperty("--db-hx", "6px");
			T.style.cssText = "grid-template-columns:repeat(" + (two ? 5 : 9) + ",1fr);left:4px;right:4px;bottom:4px;";
			T.classList.toggle("two", two);
			$("db-pal").style.cssText = "bottom:" + (tb + 4) + "px;"; 
		}
		$("db-tip").style.bottom = Math.round(h - G.y - (D.SY - 2.6) * G.u) + "px";
		G.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
		cv.width = Math.round(w * G.dpr); cv.height = Math.round(h * G.dpr); dirty = true;
	}
	if (window.ResizeObserver) new ResizeObserver(layout).observe(stage);
	window.addEventListener("resize", layout);

	/* ---------- pictures ---------- */
	var VIVID = ["#fff", "#f2354a", "#ffc21a", "#2fb84f", "#2e6bf6", "#a04be8", "#1fd0dc", "#ff7fc4"];
	var VDARK = ["#999", "#8e0f22", "#b46a00", "#0f6a2a", "#12328f", "#561c97", "#07707c", "#b72a78"];
	/* the drawn look has print colours of its own */
	var PRINT = ["#fff", "#d8493c", "#ecb53f", "#5aa566", "#3f78b8", "#8a62a8", "#6cc3bd", "#ee9bb4"], PDARK = ["#999", "#8f2a20", "#a8761a", "#2f6a3b", "#244a78", "#553a6c", "#357a75", "#b05a76"];
	var COL = VIVID, DARK = VDARK;
	function inks(fi) { COL = fi === "ink" ? PRINT : VIVID; DARK = fi === "ink" ? PDARK : VDARK; }
	function isDark() { return document.body.classList.contains("dark-mode"); }
	/* paper is a light page in the light theme and a dark one in the dark theme; every other background is dark */
	function pen() { return S.look.bg === "paper" && !isDark() ? "#2b2622" : "#f6eedd"; }
	function dress() { inks(S.look.fi); stage.classList.toggle("is-paper", S.look.bg === "paper"); cache = {}; dirty = true; }
	if (window.MutationObserver) new MutationObserver(function () { dirty = true; if (ovEl.querySelector(".db-lks")) drawLooks(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
	var pics = {}, bgs = {};
	["dye", "brush", "bucket", "rainbow", "bomb", "fire", "coin", "purse", "stone"].forEach(function (n) { var i = new Image(); i.onload = function () { pics[n] = i; cache = {}; dirty = true; if (run.tool) pal(); }; i.src = INK.uri(n); });
	var cache = {};
	function shape(c, x, y, r, k) {                                     // one shape per colour, for people who cannot tell the colours apart
		var i, a; c.beginPath();
		if (k === 1) { c.moveTo(x, y + r); c.bezierCurveTo(x - r * 1.7, y - r * 0.2, x - r * 0.7, y - r * 1.3, x, y - r * 0.4); c.bezierCurveTo(x + r * 0.7, y - r * 1.3, x + r * 1.7, y - r * 0.2, x, y + r); }
		else if (k === 2) for (i = 0; i < 10; i++) { a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(x + Math.cos(a) * (i % 2 ? r * 0.48 : r * 1.1), y + Math.sin(a) * (i % 2 ? r * 0.48 : r * 1.1)); }
		else if (k === 3) { c.moveTo(x, y - r); c.lineTo(x + r, y + r * 0.8); c.lineTo(x - r, y + r * 0.8); }
		else if (k === 4) c.rect(x - r * 0.78, y - r * 0.78, r * 1.56, r * 1.56);
		else if (k === 5) { c.moveTo(x, y - r * 1.1); c.lineTo(x + r * 0.95, y); c.lineTo(x, y + r * 1.1); c.lineTo(x - r * 0.95, y); }
		else if (k === 6) { c.moveTo(x, y - r * 1.15); c.bezierCurveTo(x + r * 0.5, y - r * 0.3, x + r * 0.9, y, x + r * 0.8, y + r * 0.4); c.arc(x, y + r * 0.3, r * 0.8, 0, Math.PI); c.bezierCurveTo(x - r * 0.9, y, x - r * 0.5, y - r * 0.3, x, y - r * 1.15); }
		else { var t = r * 0.34; [[-t, -r], [t, -r], [t, -t], [r, -t], [r, t], [t, t], [t, r], [-t, r], [-t, t], [-r, t], [-r, -t], [-t, -t]].forEach(function (p) { c.lineTo(x + p[0], y + p[1]); }); }
		c.closePath();
	}
	var SHAPES = { round: "Round", square: "Square", block: "Block", heart: "Heart", star: "Star", tri: "Triangle", diamond: "Diamond", gem: "Gem", hex: "Hexagon", flower: "Flower" };
	var FINISH = { ink: "Ink", glossy: "Glossy", clear: "Clear", matte: "Plain", pixel: "Pixels", metal: "Metal", neon: "Neon", candy: "Candy", face: "Faces" };
	var BACKS = { paper: "Paper", night: "Workshop", blocks: "Block world", candy: "Candy land", space: "Space", sea: "Under the sea", plain: "Dark" };
	/* name, shape, finish, background */
	var THEMES = { ink: ["Ink on paper", "round", "ink", "paper"], classic: ["Glossy", "round", "glossy", "night"], blocks: ["Block world", "block", "pixel", "blocks"], glass: ["Clear bubbles", "round", "clear", "sea"], hearts: ["Hearts", "heart", "glossy", "candy"], jewels: ["Jewels", "gem", "metal", "space"], neon: ["Neon", "round", "neon", "plain"], sweets: ["Sweets", "round", "candy", "candy"], faces: ["Funny faces", "round", "face", "sea"], stars: ["Stars", "star", "glossy", "space"], toys: ["Toy shapes", "tri", "matte", "candy"] };
	if (!SHAPES[S.look.sh]) S.look.sh = "round"; if (!FINISH[S.look.fi]) S.look.fi = "ink"; if (!BACKS[S.look.bg]) S.look.bg = "paper";
	dress();
	function poly(c, m, R, n, a0, inner) { var i, a, q, k = inner ? n * 2 : n; for (i = 0; i < k; i++) { a = a0 + i * 2 * Math.PI / k; q = inner && i % 2 ? R * inner : R; c.lineTo(m + Math.cos(a) * q, m + Math.sin(a) * q); } }
	/* the outline of a bubble, about as big as the round one so that neighbours still touch */
	function outline(c, m, R, sh) {
		var q = R * 0.88, i;
		c.beginPath();
		if (sh === "block") c.rect(m - q, m - q, q * 2, q * 2);
		else if (sh === "square") { var z = q * 0.36; c.moveTo(m - q + z, m - q); c.arcTo(m + q, m - q, m + q, m + q, z); c.arcTo(m + q, m + q, m - q, m + q, z); c.arcTo(m - q, m + q, m - q, m - q, z); c.arcTo(m - q, m - q, m + q, m - q, z); }
		else if (sh === "heart") { c.moveTo(m, m + R * 0.98); c.bezierCurveTo(m - R * 1.75, m - R * 0.12, m - R * 0.78, m - R * 1.45, m, m - R * 0.5); c.bezierCurveTo(m + R * 0.78, m - R * 1.45, m + R * 1.75, m - R * 0.12, m, m + R * 0.98); }
		else if (sh === "star") poly(c, m, R * 1.02, 5, -Math.PI / 2, 0.56);
		else if (sh === "tri") { c.moveTo(m, m - R * 0.98); c.lineTo(m + R, m + R * 0.82); c.lineTo(m - R, m + R * 0.82); }
		else if (sh === "diamond") { c.moveTo(m, m - R); c.lineTo(m + R * 0.86, m); c.lineTo(m, m + R); c.lineTo(m - R * 0.86, m); }
		else if (sh === "gem") { c.moveTo(m - R * 0.58, m - R * 0.78); c.lineTo(m + R * 0.58, m - R * 0.78); c.lineTo(m + R, m - R * 0.22); c.lineTo(m, m + R * 0.96); c.lineTo(m - R, m - R * 0.22); }
		else if (sh === "hex") poly(c, m, R, 6, -Math.PI / 2);
		else if (sh === "flower") for (i = 0; i < 6; i++) { var a = i * Math.PI / 3; c.moveTo(m + Math.cos(a) * R * 0.58 + R * 0.41, m + Math.sin(a) * R * 0.58); c.arc(m + Math.cos(a) * R * 0.58, m + Math.sin(a) * R * 0.58, R * 0.41, 0, 7); }
		else c.arc(m, m, R, 0, 7);
		if (sh === "flower") { c.moveTo(m + R * 0.6, m); c.arc(m, m, R * 0.6, 0, 7); } else c.closePath();
	}
	var FLOOR = { heart: 0.02, tri: 0.2, gem: -0.12, star: 0.05 };      // where the middle of each shape looks to be
	function sprite(k, px) { px = Math.max(8, Math.round(px)); var id = k + "|" + px; return cache[id] || (cache[id] = paintSprite(k, px, S.look)); }
	function paintSprite(k, px, L) { inks(L.fi); var e = paintOne(k, px, L); inks(S.look.fi); return e; }
	function paintOne(k, px, L) {
		var e = document.createElement("canvas"); e.width = e.height = px; var c = e.getContext("2d"), m = px / 2, R = px * 0.485, col = D.colOf(k), g, i, j;
		var pic = { 8: "stone", 9: "purse", 20: "rainbow", 21: "bomb", 22: "fire" }[k];
		if (pic && pics[pic]) { c.drawImage(pics[pic], 0, 0, px, px); return e; }
		if (k === D.STEEL) { g = c.createLinearGradient(0, 0, 0, px); g.addColorStop(0, "#8d86a8"); g.addColorStop(0.5, "#5b5478"); g.addColorStop(1, "#38325a"); c.fillStyle = g; c.fillRect(0, px * 0.06, px, px * 0.88); c.fillStyle = "#c9c3e0"; c.beginPath(); c.arc(m, m, px * 0.1, 0, 7); c.fill(); return e; }
		var A1 = COL[col] || "#8b93a5", A2 = DARK[col] || "#3a4050", fi = L.fi, round = L.sh === "round", my = m + R * (FLOOR[L.sh] || 0);
		function edge(w, style) { c.save(); outline(c, m, R, L.sh); c.clip(); outline(c, m, R, L.sh); c.lineWidth = w * 2; c.lineJoin = "round"; c.strokeStyle = style; c.stroke(); c.restore(); }
		if (fi === "ink") {
			/* flat colour printed a hair off the pen line, a few shading strokes, one mark of light */
			var lw = Math.max(1.1, px * 0.05), ro = R - lw * 0.75; R = ro;
			c.save(); if (round) INK.wobble(c, m, m, R, col + 2); else outline(c, m, R, L.sh); c.fillStyle = A1; c.fill(); c.clip();
			c.globalAlpha = 0.5; c.strokeStyle = A2; c.lineWidth = px * 0.035; c.lineCap = "round";
			for (i = 0; i < 4; i++) { c.beginPath(); c.moveTo(m + R * (0.98 - i * 0.02), my + R * (0.08 + i * 0.24)); c.lineTo(m + R * (0.52 - i * 0.18), my + R * (0.5 + i * 0.2)); c.stroke(); }
			c.globalAlpha = 1; c.restore();
			c.lineJoin = "round"; c.lineCap = "round"; c.strokeStyle = INK.K; c.lineWidth = lw; if (round) INK.wobble(c, m, m, R, col + 2); else outline(c, m, R, L.sh); c.stroke();
			if (round) { c.strokeStyle = "rgba(255,252,240,0.9)"; c.lineWidth = px * 0.055; c.beginPath(); c.arc(m, m, R * 0.72, 3.55, 4.35); c.stroke(); }
			if (S.sym && col) { shape(c, m, my + R * 0.06, R * (round ? 0.42 : 0.36), col); c.fillStyle = "#fdf7ea"; c.fill(); c.strokeStyle = INK.K; c.lineWidth = Math.max(0.8, px * 0.028); c.stroke(); }
			if (k > D.ICE) { c.save(); outline(c, m, R, L.sh); c.clip(); c.fillStyle = "rgba(226,240,244,0.62)"; c.fillRect(0, 0, px, px); c.strokeStyle = INK.K; c.globalAlpha = 0.75; c.lineWidth = Math.max(1, px * 0.03); [[0.1, 0.35, 0.5, 0.2], [0.5, 0.2, 0.62, 0.55], [0.62, 0.55, 0.95, 0.62], [0.62, 0.55, 0.4, 0.95]].forEach(function (l) { c.beginPath(); c.moveTo(l[0] * px, l[1] * px); c.lineTo(l[2] * px, l[3] * px); c.stroke(); }); c.restore(); }
			return e;
		}
		c.save(); outline(c, m, R, L.sh); c.clip();
		if (fi === "clear") {
			c.globalAlpha = 0.3; c.fillStyle = A1; c.fillRect(0, 0, px, px); c.globalAlpha = 1;
			g = c.createRadialGradient(m, my, R * 0.35, m, my, R); g.addColorStop(0, "rgba(255,255,255,0.06)"); g.addColorStop(1, A1); c.globalAlpha = 0.75; c.fillStyle = g; c.fillRect(0, 0, px, px); c.globalAlpha = 1;
		} else if (fi === "neon") { c.fillStyle = "#0b0718"; c.fillRect(0, 0, px, px); c.globalAlpha = 0.28; c.fillStyle = A1; c.fillRect(0, 0, px, px); c.globalAlpha = 1; }
		else if (fi === "metal") { g = c.createLinearGradient(0, 0, px, px); [[0, "#fff"], [0.16, A1], [0.42, A2], [0.55, A1], [0.68, "#fff"], [0.8, A1], [1, A2]].forEach(function (z) { g.addColorStop(z[0], z[1]); }); c.fillStyle = g; c.fillRect(0, 0, px, px); c.globalAlpha = 0.35; c.fillStyle = A1; c.fillRect(0, 0, px, px); c.globalAlpha = 1; }
		else if (fi === "candy") {
			c.fillStyle = A1; c.fillRect(0, 0, px, px); c.fillStyle = "rgba(255,255,255,0.72)";
			for (i = 0; i < 6; i++) { c.beginPath(); c.moveTo(m, my); for (j = 0; j <= 8; j++) { var t = i * Math.PI / 3 + j * 0.11; c.lineTo(m + Math.cos(t) * px * j / 9, my + Math.sin(t) * px * j / 9); } for (j = 8; j >= 0; j--) { t = i * Math.PI / 3 + 0.42 + j * 0.11; c.lineTo(m + Math.cos(t) * px * j / 9, my + Math.sin(t) * px * j / 9); } c.fill(); }
		} else if (fi === "pixel") {
			/* 8 x 8 squares, a pattern of its own for each colour (bricks, sand, grass, water, crystal, ore, blossom) */
			var q = px / 8, seed = col * 7919 + 13;
			for (i = 0; i < 8; i++) for (j = 0; j < 8; j++) {
				seed = (seed * 48271) % 2147483647; var u = seed % 100, tone = u < 30 ? 1 : u < 44 ? 2 : 0;
				if (col === 1) tone = i % 4 === 3 || (j + (i >> 2) * 4) % 8 === 3 ? 3 : u < 30 ? 1 : 0;
				else if (col === 3) tone = i < 2 + (seed >> 7) % 2 ? 2 : u < 35 ? 1 : 0;
				else if (col === 4) tone = (i + (j >> 1)) % 4 === 0 ? 2 : u < 25 ? 1 : 0;
				else if (col === 5) tone = (i + j) % 5 === 0 ? 2 : (i - j + 8) % 5 === 0 ? 3 : 0;
				else if (col === 6) tone = u < 22 ? 2 : u < 40 ? 3 : 0;
				c.fillStyle = A1; c.fillRect(j * q, i * q, q + 0.6, q + 0.6);
				if (tone) { c.globalAlpha = tone === 1 ? 0.28 : tone === 2 ? 0.4 : 0.6; c.fillStyle = tone === 2 ? "#fff" : A2; c.fillRect(j * q, i * q, q + 0.6, q + 0.6); c.globalAlpha = 1; }
			}
		} else {
			g = c.createRadialGradient(m, my, R * 0.1, m, my, R * 1.05); g.addColorStop(0, A1); g.addColorStop(fi === "matte" ? 0.9 : 0.68, A1); g.addColorStop(1, A2); c.fillStyle = g; c.fillRect(0, 0, px, px);
			if (fi !== "matte") { g = c.createRadialGradient(m, px * 0.92, 0, m, px * 0.92, R * 0.95); g.addColorStop(0, "rgba(255,255,255,0.42)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, px, px); }   // light through the glass
		}
		c.restore();
		if (fi === "pixel") { edge(px * 0.045, A2); }
		else if (fi === "neon") { c.save(); outline(c, m, R * 0.86, L.sh); c.lineJoin = "round"; c.shadowColor = A1; c.shadowBlur = px * 0.12; c.strokeStyle = A1; c.lineWidth = px * 0.085; c.stroke(); c.shadowBlur = 0; c.strokeStyle = "rgba(255,255,255,0.8)"; c.lineWidth = px * 0.025; c.stroke(); c.restore(); }
		else { edge(px * (fi === "clear" ? 0.05 : 0.03), fi === "clear" ? A1 : round ? "rgba(255,255,255,0.35)" : A2); if (!round) { c.globalAlpha = 0.5; edge(px * 0.012, "#fff"); c.globalAlpha = 1; } }
		if (fi === "face" && col) {
			var ey = my - R * 0.12, ex = R * 0.32; c.fillStyle = "#fff"; [-1, 1].forEach(function (s) { c.beginPath(); c.ellipse(m + s * ex, ey, R * 0.24, R * 0.29, 0, 0, 7); c.fill(); });
			c.fillStyle = "#1b1430"; [-1, 1].forEach(function (s) { c.beginPath(); c.arc(m + s * ex + R * 0.05 * (col % 3 - 1), ey + R * 0.05, R * 0.13, 0, 7); c.fill(); });
			c.strokeStyle = c.fillStyle; c.lineCap = "round"; c.lineWidth = Math.max(1, R * 0.09); c.beginPath();
			if (col === 2) { c.arc(m, my + R * 0.36, R * 0.13, 0, 7); c.fill(); } else if (col === 4) { c.moveTo(m - R * 0.22, my + R * 0.42); c.lineTo(m + R * 0.22, my + R * 0.36); c.stroke(); } else if (col === 6) { c.arc(m, my + R * 0.56, R * 0.24, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); } else { c.arc(m, my + R * 0.22, R * 0.3, Math.PI * 0.12, Math.PI * 0.88); if (col === 1 || col === 7) { c.closePath(); c.fill(); } else c.stroke(); }
			if (col === 5) { c.lineWidth = R * 0.08; c.beginPath(); c.moveTo(m - ex * 1.6, ey - R * 0.42); c.lineTo(m - ex * 0.4, ey - R * 0.28); c.moveTo(m + ex * 1.6, ey - R * 0.42); c.lineTo(m + ex * 0.4, ey - R * 0.28); c.stroke(); }
		}
		if (S.sym && col && fi !== "face") { shape(c, m, my + R * 0.06, R * (round ? 0.44 : 0.34), col); c.fillStyle = "rgba(255,255,255,0.9)"; c.fill(); c.strokeStyle = A2; c.globalAlpha = 0.7; c.lineWidth = Math.max(0.7, px * 0.025); c.stroke(); c.globalAlpha = 1; }
		if (/^(glossy|clear|face|candy)$/.test(fi)) { c.save(); outline(c, m, R, L.sh); c.clip(); g = c.createLinearGradient(0, px * 0.06, 0, px * 0.42); g.addColorStop(0, "rgba(255,255,255,0.85)"); g.addColorStop(1, "rgba(255,255,255,0.05)"); c.fillStyle = g; c.beginPath(); c.ellipse(m * 0.86, px * 0.2, R * (round ? 0.55 : 0.4), R * (round ? 0.27 : 0.16), -0.25, 0, 7); c.fill(); c.restore(); }
		if (k > D.ICE) {
			c.save(); outline(c, m, R, L.sh); c.clip(); c.fillStyle = "rgba(214,240,255,0.5)"; c.fillRect(0, 0, px, px); c.strokeStyle = "rgba(255,255,255,0.95)"; c.lineWidth = Math.max(1, px * 0.045);
			[[0.1, 0.35, 0.5, 0.2], [0.5, 0.2, 0.62, 0.55], [0.62, 0.55, 0.95, 0.62], [0.62, 0.55, 0.4, 0.95], [0.5, 0.2, 0.8, 0.05]].forEach(function (l) { c.beginPath(); c.moveTo(l[0] * px, l[1] * px); c.lineTo(l[2] * px, l[3] * px); c.stroke(); }); c.restore();
			edge(Math.max(1.5, px * 0.06), "#e6f7ff");
		}
		return e;
	}
	/* the picture behind the board, filling w x h */
	function backdrop(c, id, w, h) {
		if (id === "paper") {
			/* drawn once per size and theme */
			var key = "paper" + Math.round(w) + "x" + Math.round(h) + isDark(), q = G.dpr || 1, sheet = bgs[key];
			if (!sheet) { if (w > 200) Object.keys(bgs).forEach(function (z) { if (/^paper/.test(z) && !/^paper(72|180)x/.test(z)) delete bgs[z]; }); sheet = bgs[key] = document.createElement("canvas"); sheet.width = Math.round(w * q); sheet.height = Math.round(h * q); var sc = sheet.getContext("2d"); sc.scale(q, q); INK.paper(sc, w, h, isDark()); }
			c.drawImage(sheet, 0, 0, w, h); return;
		}
		var i = bgs[id]; c.fillStyle = "#120c26"; c.fillRect(0, 0, w, h);
		if (id === "plain") return;
		if (!i) { i = bgs[id] = new Image(); i.onload = function () { i.ok = 1; dirty = true; if (ovEl.querySelector(".db-lks")) drawLooks(); }; i.src = IMG + (id === "night" ? "bg.jpg" : "bg-" + id + ".jpg"); }
		if (i.ok) { var s = Math.max(w / i.width, h / i.height); c.drawImage(i, (w - i.width * s) / 2, (h - i.height * s) / 2, i.width * s, i.height * s); }
	}
	function put(k, x, y, s, al) { var d = 2 * G.u * (s || 1), im = sprite(k, 2 * G.u * G.dpr); if (al != null) cx.globalAlpha = al; cx.drawImage(im, G.x + x * G.u - d / 2, G.y + y * G.u - d / 2, d, d); if (al != null) cx.globalAlpha = 1; }
	function burstAt(x, y, col, n) { if (S.calm) n = Math.min(n, 3); for (var i = 0; i < n; i++) { var a = Math.random() * 6.28, v = 4 + Math.random() * 13; bits.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, c: COL[col] || "#aeb4c4", r: 0.12 + Math.random() * 0.24, t: 0, l: 0.45 + Math.random() * 0.35 }); } }
	function splash(cell, off, col, wait) { var r = (cell / D.COLS) | 0; burstAt(D.cx(off, r, cell % D.COLS), D.cy(r), col, 7); }

	function draw() {
		var g = run.g, d = G.dpr, u = G.u, i, x, y; if (!G.w) return;
		cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, G.w, G.h);
		backdrop(cx, S.look.bg, G.w, G.h);
		if (shake > 0) cx.translate((Math.random() - 0.5) * shake * 26, (Math.random() - 0.5) * shake * 26);
		/* the board */
		var ppr = S.look.bg === "paper", ink = pen(); cx.fillStyle = ppr ? (isDark() ? "rgba(12,18,23,0.45)" : "rgba(255,252,243,0.72)") : "rgba(14,8,34,0.62)"; cx.fillRect(G.x, G.y, u * D.W, u * UH);
		cx.strokeStyle = ppr ? ink : "rgba(190,170,255,0.4)"; cx.lineWidth = ppr ? 2 : 1.5; cx.beginPath(); cx.moveTo(G.x, G.y); cx.lineTo(G.x, G.y + u * UH); cx.moveTo(G.x + u * D.W, G.y); cx.lineTo(G.x + u * D.W, G.y + u * UH); cx.stroke();
		var low = -1; for (i = D.N - 1; i >= 0; i--) if (V.b[i]) { low = (i / D.COLS) | 0; break; }
		var ly = G.y + (D.cy(D.DEAD) - 1) * u, near = low >= D.DEAD - 3;
		cx.setLineDash([u * 0.5, u * 0.5]); cx.strokeStyle = near ? (ppr ? "#d8493c" : "rgba(255,95,110,0.95)") : ppr ? ink : "rgba(255,255,255,0.28)"; cx.lineWidth = near ? 2.5 : 1.5; cx.globalAlpha = ppr && !near ? 0.4 : 1; cx.beginPath(); cx.moveTo(G.x, ly); cx.lineTo(G.x + u * D.W, ly); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1;
		cx.save(); cx.beginPath(); cx.rect(G.x, G.y, u * D.W, u * UH); cx.clip();
		for (i = 0; i < D.N; i++) if (V.b[i]) { var r = (i / D.COLS) | 0; put(V.b[i], D.cx(V.off, r, i % D.COLS), D.cy(r) + slide); }
		dying.forEach(function (o) { if (o.t < 0) put(o.k, o.x, o.y); else put(o.k, o.x, o.y, 1 + o.t * 3.4, Math.max(0, 1 - o.t * 7)); });
		falling.forEach(function (o) { put(o.k, o.x, o.y); });
		cx.restore();
		if (g) {
			if (run.tool && run.tool !== "dye" && !g.over) aimPaint(g);
			else if (!fly && !g.over && !run.demo && ovEl.hidden && !(ptr && ptr.off)) guide(g);
			shooter(g);
		}
		if (fly) { var p = flyAt(); if (fly.ev.kind === D.FIRE) burstAt(p[0], p[1] + 0.6, 2, 1); put(fly.ev.kind, p[0], p[1], fly.ev.kind === D.FIRE ? 1.25 : 1); }
		bits.forEach(function (b) { cx.globalAlpha = Math.max(0, 1 - b.t / b.l); cx.fillStyle = b.c; if (S.look.fi === "pixel") { cx.fillRect(G.x + (b.x - b.r) * u, G.y + (b.y - b.r) * u, b.r * u * 2, b.r * u * 2); return; } cx.beginPath(); cx.arc(G.x + b.x * u, G.y + b.y * u, b.r * u, 0, 7); cx.fill(); }); cx.globalAlpha = 1;
		var hc = $("db-hcoin"), tx = hc.offsetLeft + $("db-hud").offsetLeft + 20, ty = hc.offsetTop + $("db-hud").offsetTop + hc.offsetHeight / 2;
		coins.forEach(function (c) { if (c.t < 0) return; var k = c.t / 0.6, e = k * k; x = (G.x + c.x * u) * (1 - e) + tx * e; y = (G.y + c.y * u) * (1 - e) + ty * e - Math.sin(k * 3.14) * 30; var z = 22; if (pics.coin) cx.drawImage(pics.coin, x - z / 2, y - z / 2, z, z); else { cx.fillStyle = "#ffd34d"; cx.beginPath(); cx.arc(x, y, 9, 0, 7); cx.fill(); } });
		cx.textAlign = "center"; cx.lineJoin = "round";
		texts.forEach(function (t) { var fs = Math.max(16, u * (t.big ? 1.9 : 1.25)); cx.font = "800 " + fs + "px system-ui, sans-serif"; cx.globalAlpha = Math.min(1, (1.2 - t.t) * 3); y = G.y + t.y * u - t.t * u * 2; x = Math.max(G.x + fs * 2.2, Math.min(G.x + u * D.W - fs * 2.2, G.x + t.x * u)); if (t.big) x = G.x + u * 11; cx.strokeStyle = "rgba(10,5,25,0.85)"; cx.lineWidth = fs * 0.22; cx.strokeText(t.s, x, y); cx.fillStyle = "#fff"; cx.fillText(t.s, x, y); cx.globalAlpha = 1; });
	}
	/* the dotted aim line. Normal: a short stretch from the shooter that fades out, so judging the rest is the game (the first two levels, a shown
	   hint, Relax and the "whole line" switch show more). Whole line: to where the bubble sticks, over one bounce. Long aim: every bounce. */
	var SHORT = 7.5;
	function guide(g) {
		var h = run.hint && !run.hint.swap && run.hint.a === run.aim || run.hint && run.hint.swap, all = g.aim > 0 || !!h, whole = all || S.full || run.md === "z" || run.md === "l" && run.level <= 2;
		var tr = D.trace(g, run.aim, g.sp === D.FIRE), p = tr.pts, full = all || whole && p.length <= 3, i, u = G.u, col = h ? (S.look.bg === "paper" && !isDark() ? "#c98a14" : "#ffd34d") : g.sp ? pen() : COL[g.load];
		var max = full ? 1e9 : whole ? Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) + Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) + 3 : SHORT;
		var len = 0, next = 2.1, rim = S.look.bg === "paper" ? pen() : "rgba(255,255,255,0.7)"; cx.fillStyle = col;
		for (i = 1; i < p.length; i++) {
			var dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1], L = Math.hypot(dx, dy);
			while (next < len + L && next < max) { var k = (next - len) / L, X = G.x + (p[i - 1][0] + dx * k) * u, Y = G.y + (p[i - 1][1] + dy * k) * u; cx.globalAlpha = whole ? 0.95 : Math.max(0.25, 1.1 - next / SHORT); cx.beginPath(); cx.arc(X, Y, Math.max(2, u * 0.17), 0, 7); cx.fill(); cx.strokeStyle = rim; cx.lineWidth = 0.8; cx.stroke(); next += 1.15; }
			len += L;
		}
		cx.globalAlpha = 1;
		if (full && tr.cell >= 0) { var r = (tr.cell / D.COLS) | 0; put(g.sp || g.load, D.cx(g.off, r, tr.cell % D.COLS), D.cy(r), 0.96, 0.5); }
	}
	function aimPaint(g) {
		if (run.cursor < 0) return;
		var k = g.b[run.cursor]; if (!D.isCol(k)) return;
		(run.tool === "bucket" ? D.group(g, run.cursor) : [run.cursor]).forEach(function (c) { var r = (c / D.COLS) | 0, x = D.cx(g.off, r, c % D.COLS), y = D.cy(r); if (k !== run.col) put(run.col, x, y, 0.96, 0.85); cx.strokeStyle = "#ffd34d"; cx.lineWidth = Math.max(2, G.u * 0.16); cx.beginPath(); cx.arc(G.x + x * G.u, G.y + y * G.u, G.u * 0.95, 0, 7); cx.stroke(); });
	}
	function shooter(g) {
		var u = G.u, x = G.x + D.SX * u, y = G.y + D.SY * u, d = D.dir(run.aim);
		var ppr = S.look.bg === "paper", ink = pen(); cx.fillStyle = ppr ? (isDark() ? "rgba(246,238,221,0.14)" : "rgba(43,38,34,0.10)") : "rgba(120,90,220,0.35)"; if (ppr) INK.wobble(cx, x, y, u * 1.55, 4); else { cx.beginPath(); cx.arc(x, y, u * 1.55, 0, 7); } cx.fill(); cx.strokeStyle = ppr ? ink : "rgba(220,205,255,0.7)"; cx.lineWidth = 2; cx.stroke();
		if (!g.over && !run.tool) { cx.fillStyle = ink; cx.beginPath(); var tx = x + d[0] * u * 2.0, ty = y - d[1] * u * 2.0; cx.moveTo(tx, ty); cx.lineTo(x + d[0] * u * 1.6 - d[1] * u * 0.32, y - d[1] * u * 1.6 - d[0] * u * 0.32); cx.lineTo(x + d[0] * u * 1.6 + d[1] * u * 0.32, y - d[1] * u * 1.6 + d[0] * u * 0.32); cx.fill(); }
		if (g.over && !fly) return;
		var last = g.lim && g.n >= g.lim, hold = fly ? g.next : 0;
		if (!last || fly) { if (!fly) put(g.sp || g.load, D.SX, D.SY); }
		if (!(g.lim && g.lim - g.n < (fly ? 1 : 2)) || g.sp) put(fly ? g.load : g.sp ? g.load : g.next, D.SX - 3.7, D.SY + 0.45, 0.72);
		cx.fillStyle = ink; cx.font = "700 " + Math.max(12, u * 0.95) + "px system-ui, sans-serif"; cx.textAlign = "center"; cx.fillText("⇄", x - u * 2.2, y + u * 0.8);
		if (g.lim) { cx.font = "800 " + Math.max(13, u * 1.05) + "px system-ui, sans-serif"; cx.fillStyle = g.lim - g.n <= 5 ? (ink === "#2b2622" ? "#b3261a" : "#ff9aa5") : ink; cx.textAlign = "left"; cx.fillText("× " + Math.max(0, g.lim - g.n), x + u * 2.3, y + u * 0.8); }
	}

	/* ---------- the clock ---------- */
	var lastT = 0;
	function tick(dt) {
		if (tipT > 0) { tipT -= dt; if (tipT <= 0) hideTip(); }
		var busy = fly || dying.length || falling.length || bits.length || texts.length || coins.length || slide || shake > 0;
		if (fly) stepFly(dt);
		if (slide) { slide += dt * D.H * 6; if (slide > 0) slide = 0; }
		if (shake > 0) shake -= dt;
		dying = dying.filter(function (o) { var b = o.t < 0; o.t += dt; if (b && o.t >= 0) { burstAt(o.x, o.y, D.colOf(o.k), 7); snd("pop", o.i); } return o.t < 0.15; });
		falling = falling.filter(function (o) { o.vy += 62 * dt; o.x += o.vx * dt; o.y += o.vy * dt; if (o.x < 1 && o.vx < 0 || o.x > 21 && o.vx > 0) o.vx = -o.vx; if (o.y > UH - 0.8) { burstAt(o.x, UH - 1, D.colOf(o.k), 5); snd("pop", 6); return false; } return true; });
		bits = bits.filter(function (o) { o.t += dt; o.vy += 26 * dt; o.x += o.vx * dt; o.y += o.vy * dt; return o.t < o.l; });
		if (bits.length > 420) bits.splice(0, bits.length - 420);
		texts = texts.filter(function (o) { o.t += dt; return o.t < 1.2; });
		coins = coins.filter(function (o) { o.t += dt; if (o.t >= 0.6) { snd("coin"); return false; } return true; });
		if (run.demo && !fly && ovEl.hidden && !run.g.over) { run.demo.t -= dt; var nx = run.demo.list[run.demo.i]; if (nx <= D.AMAX) { var df = nx - run.aim; run.aim += Math.sign(df) * Math.min(Math.abs(df), Math.ceil(dt * 1500)); dirty = true; } if (run.demo.t <= 0 && nx != null) { if (nx <= D.AMAX) run.aim = nx; run.demo.i++; run.demo.t = 0.75; doAct(nx); } }
		keysHeld(dt); pad(dt);
		if (busy || dirty) { dirty = false; draw(); }
	}
	function loop(t) { var dt = Math.min(0.05, (t - lastT) / 1000 || 0.016); lastT = t; if (stage.offsetParent !== null) tick(dt); requestAnimationFrame(loop); }

	/* ---------- mouse and touch ---------- */
	var ptr = null;
	function pos(e) { var r = cv.getBoundingClientRect(), z = r.width ? G.w / r.width : 1; return [((e.clientX - r.left) * z - G.x) / G.u, ((e.clientY - r.top) * z - G.y) / G.u]; }
	function aimAt(p) { var dx = p[0] - D.SX, dy = D.SY - p[1]; if (dy < 0.35) dy = 0.35; var a = Math.round(Math.atan2(dx, dy) * 1800 / Math.PI) + D.MID; run.aim = Math.max(D.LOW, Math.min(D.HIGH, a)); dirty = true; }
	/* a finger or mouse this low cannot be a shot: nothing is fired and the line is hidden */
	function tooLow(p) { return p[1] > D.SY - 0.6; }
	function cellAt(p) { var best = -1, bd = 1.35, g = run.g; for (var i = 0; i < D.N; i++) if (g.b[i]) { var r = (i / D.COLS) | 0, d = Math.hypot(D.cx(g.off, r, i % D.COLS) - p[0], D.cy(r) - p[1]); if (d < bd) { bd = d; best = i; } } return best; }
	function onShooter(p) { return Math.hypot(p[0] - D.SX, p[1] - D.SY) < 1.7 || Math.hypot(p[0] - D.SX + 3.7, p[1] - D.SY - 0.45) < 1.6; }
	function shootNow() { if (fly || !run.g || run.g.over || run.demo || !ovEl.hidden) return; doAct(run.aim); }
	function swap() { if (run.demo || fly || run.g.over) return; if (run.g.sp) return toast("Shoot what is loaded first, or press it again to hand it back."); var h = run.hint; if (doAct(A.swap) && h && h.swap) { run.hint = { a: h.a, swap: false, tr: h.tr }; run.aim = h.a; } }
	function track(p) {
		var low = tooLow(p); if (low !== ptr.off) { ptr.off = low; dirty = true; }
		if (low) return;
		aimAt(p); var t = performance.now(); ptr.log.push([t, run.aim, p[0], p[1]]); while (ptr.log.length > 2 && ptr.log[1][0] < t - 90) ptr.log.shift();
	}
	/* lifting a finger rolls it a little: when it only moved slightly in the last moment, shoot where it was before that */
	function steady(q) {
		var l = q.log, t = performance.now(), i = 0; if (!q.touch || l.length < 2) return;
		while (i < l.length - 1 && l[i + 1][0] <= t - 80) i++;
		var a = l[i], b = l[l.length - 1]; if (Math.hypot(a[2] - b[2], a[3] - b[3]) < 1.1) run.aim = a[1];
	}
	cv.addEventListener("pointerdown", function (e) {
		if (e.button) return; e.preventDefault(); wake(); stage.focus({ preventScroll: true });
		if (run.demo) return toast("This is the computer playing. Press ☰ to stop it.");
		var p = pos(e); ptr = { id: e.pointerId, touch: e.pointerType !== "mouse", sh: onShooter(p), off: false, log: [] };
		try { cv.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
		if (run.tool && run.tool !== "dye") { run.cursor = cellAt(p); dirty = true; return; }
		if (!ptr.sh) { run.hint = null; track(p); }
	});
	cv.addEventListener("pointermove", function (e) {
		var p = pos(e);
		if (run.demo) return;
		if (run.tool && run.tool !== "dye") { var c = cellAt(p); if (c !== run.cursor) { run.cursor = c; dirty = true; } return; }
		if (ptr && ptr.id === e.pointerId) { if (ptr.sh && !onShooter(p) && p[1] < D.SY - 2) ptr.sh = false; if (!ptr.sh) track(p); }
		else if (!ptr && e.pointerType === "mouse" && !run.hint && !tooLow(p)) aimAt(p);
	});
	cv.addEventListener("pointerup", function (e) {
		if (!ptr || ptr.id !== e.pointerId) return; var p = pos(e), was = ptr; ptr = null;
		if (run.tool && run.tool !== "dye") { paint(cellAt(p)); return; }
		if (was.sh) { if (onShooter(p)) swap(); return; }
		dirty = true; if (was.off || tooLow(p) || !was.log.length) { say("Shot cancelled."); return; }
		steady(was);
		shootNow();
	});
	cv.addEventListener("pointercancel", function () { ptr = null; dirty = true; });
	cv.addEventListener("contextmenu", function (e) { e.preventDefault(); });

	/* ---------- keyboard and gamepad ---------- */
	var held = {}, heldT = 0, hover = false;
	stage.addEventListener("pointerenter", function () { hover = true; }); stage.addEventListener("pointerleave", function () { hover = false; });
	function mine(e) {
		if ($("db-p-play").hidden || e.ctrlKey || e.metaKey || e.altKey) return false;
		var t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t && t.isContentEditable) return false;
		return view.classList.contains("mes-pfill") || view.contains(document.activeElement) || (hover && (document.activeElement === document.body || !document.activeElement));
	}
	document.addEventListener("keydown", function (e) {
		if (!mine(e)) return;
		var k = e.key, l = k.toLowerCase();
		if (!ovEl.hidden) { if (k === "Escape" && ovEl.querySelector(".db-x")) { e.preventDefault(); e.stopPropagation(); closeOv(); } else if (/^Arrow/.test(k)) { var bs = [].slice.call(ovEl.querySelectorAll("button")), i = bs.indexOf(document.activeElement); i = Math.max(0, Math.min(bs.length - 1, i + (k === "ArrowRight" || k === "ArrowDown" ? 1 : -1))); bs[i].focus(); e.preventDefault(); } return; }
		var onBtn = document.activeElement && document.activeElement.tagName === "BUTTON" && view.contains(document.activeElement);
		if (onBtn && (k === " " || k === "Enter")) return;
		if (k === "Escape") { if (run.tool || run.g.sp) { e.preventDefault(); e.stopPropagation(); if (run.tool) pickCol(0); else doAct(A.cancel); } return; }
		if (run.tool) {
			if (/^[1-7]$/.test(k)) { var cs = [].slice.call($("db-pal").querySelectorAll("[data-c]")); var b = cs[+k - 1]; if (b) pickCol(+b.getAttribute("data-c")); e.preventDefault(); return; }
			if (run.tool !== "dye" && /^Arrow/.test(k)) { moveCursor(k); e.preventDefault(); return; }
			if (run.tool !== "dye" && (k === " " || k === "Enter")) { if (!e.repeat) paint(run.cursor); e.preventDefault(); return; }
		}
		if (k === "ArrowLeft" || k === "ArrowRight") { held[k] = 1; held.fine = e.shiftKey; if (!e.repeat) { heldT = 0; run.hint = null; run.aim = Math.max(D.LOW, Math.min(D.HIGH, run.aim + (k === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 2 : 10))); dirty = true; } }
		else if (k === " " || k === "ArrowUp" || k === "Enter") { if (!e.repeat) { wake(); shootNow(); } }
		else if (k === "ArrowDown" || l === "x") { if (!e.repeat) swap(); }
		else if (/^[1-9]$/.test(k)) useTool(TOOLS[+k - 1][0]);
		else if (l === "z" || l === "u") useTool("undo");
		else if (l === "h") useTool("hint");
		else if (l === "r") again();
		else if (l === "l") menu();
		else if (l === "m") sound();
		else if (l === "c") shapes();
		else if (l === "b") look();
		else if (l === "f") { var f = [].filter.call(view.querySelectorAll(".mes-pbtn"), function (b) { return /window/i.test(b.textContent); })[0]; if (f) f.click(); else return; }
		else return;
		e.preventDefault();
	}, true);
	document.addEventListener("keyup", function (e) { delete held[e.key]; });
	window.addEventListener("blur", function () { held = {}; });
	function keysHeld(dt) {
		var s = (held.ArrowRight ? 1 : 0) - (held.ArrowLeft ? 1 : 0); if (!s || run.demo || !ovEl.hidden || run.tool) return;
		heldT += dt; if (heldT < 0.18) return;
		run.aim = Math.max(D.LOW, Math.min(D.HIGH, run.aim + Math.round(s * Math.max(1, dt * (held.fine ? 60 : Math.min(900, 160 + heldT * 700)))))); dirty = true;
	}
	function moveCursor(k) {
		var g = run.g, d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k], best = -1, bd = 1e9, i;
		var r0 = run.cursor < 0 ? D.lowest(g) + 1 : (run.cursor / D.COLS) | 0, x0 = run.cursor < 0 ? 11 : D.cx(g.off, r0, run.cursor % D.COLS), y0 = D.cy(r0);
		if (run.cursor < 0) d = [0, -1];
		for (i = 0; i < D.N; i++) if (D.isCol(g.b[i]) && i !== run.cursor) { var r = (i / D.COLS) | 0, x = D.cx(g.off, r, i % D.COLS) - x0, y = D.cy(r) - y0, f = x * d[0] + y * d[1], s = Math.abs(x * d[1]) + Math.abs(y * d[0]); if (f < 0.5) continue; f += s * 2.2; if (f < bd) { bd = f; best = i; } }
		if (best >= 0) { run.cursor = best; dirty = true; say(NAMES[g.b[best]] + ", row " + (((best / D.COLS) | 0) + 1)); }
	}
	var padWas = {};
	function pad(dt) {
		var ps = navigator.getGamepads ? navigator.getGamepads() : [], p = null, i; for (i = 0; i < ps.length; i++) if (ps[i] && ps[i].connected) { p = ps[i]; break; }
		if (!p || $("db-p-play").hidden) return;
		function hit(n) { var d = p.buttons[n] && p.buttons[n].pressed, r = d && !padWas[n]; padWas[n] = d; return r; }
		var x = Math.abs(p.axes[0] || 0) > 0.18 ? p.axes[0] : 0; if (p.buttons[14] && p.buttons[14].pressed) x = -0.5; if (p.buttons[15] && p.buttons[15].pressed) x = 0.5;
		if (x && ovEl.hidden && !run.demo) { run.aim = Math.max(D.LOW, Math.min(D.HIGH, Math.round(run.aim + x * Math.abs(x) * 900 * dt + Math.sign(x)))); dirty = true; }
		if (hit(0)) { wake(); if (ovEl.hidden) shootNow(); else if (ovEl.contains(document.activeElement)) document.activeElement.click(); }
		if (hit(2) && ovEl.hidden) swap(); if (hit(9)) { if (ovEl.hidden) menu(); else if (ovEl.querySelector(".db-x")) closeOv(); }
	}

	/* ---------- how the bubbles look (only a picture: the rules and the bounces are the same for every look) ---------- */
	function lookBtn(k, id, name) { var on = k === "th" ? THEMES[id][1] === S.look.sh && THEMES[id][2] === S.look.fi && THEMES[id][3] === S.look.bg : S.look[k] === id; return '<button type="button" class="db-lk" data-o="' + k + ":" + id + '" aria-pressed="' + on + '"><canvas data-k="' + k + '" data-i="' + id + '" width="' + (k === "th" ? 180 : 72) + '" height="72"></canvas><span>' + name + "</span></button>"; }
	function look(keep) {
		var top = keep ? ovEl.scrollTop : 0;
		function row(k, set) { return '<div class="db-lks' + (k === "th" ? " big" : "") + '">' + Object.keys(set).map(function (id) { return lookBtn(k, id, typeof set[id] === "string" ? set[id] : set[id][0]); }).join("") + "</div>"; }
		ov("<h3>Bubble look</h3><p><b>Ready-made</b></p>" + row("th", THEMES) + "<p><b>Shape</b></p>" + row("sh", SHAPES) + "<p><b>Made of</b></p>" + row("fi", FINISH) + "<p><b>Background</b></p>" + row("bg", BACKS) + '<div class="db-bs">' + btn("sym", S.sym ? "◆ Signs on the bubbles: on" : "◇ Signs on the bubbles: off") + btn("close", "Play", 1) + "</div>", 1);
		drawLooks();
		if (keep) { ovEl.scrollTop = top; var f = ovEl.querySelector('[data-o="' + keep + '"]'); if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* fine */ } }
	}
	function drawLooks() {
		var now = S.look;
		[].forEach.call(ovEl.querySelectorAll("canvas[data-k]"), function (c) {
			var k = c.getAttribute("data-k"), id = c.getAttribute("data-i"), x = c.getContext("2d");
			if (k === "bg") { backdrop(x, id, 72, 72); return; }
			var l = k === "th" ? { sh: THEMES[id][1], fi: THEMES[id][2], bg: THEMES[id][3] } : { sh: k === "sh" ? id : now.sh, fi: k === "fi" ? id : now.fi, bg: now.bg };
			if (k === "th") { backdrop(x, l.bg, 180, 72); if (l.bg !== "paper") { x.fillStyle = "rgba(14,8,34,0.45)"; x.fillRect(0, 0, 180, 72); } }
			(k === "th" ? [1, 2, 4] : [1]).forEach(function (col, i) { x.drawImage(paintSprite(k === "th" ? col : { round: 4, square: 3, block: 3, heart: 1, star: 2, tri: 3, diamond: 5, gem: 6, hex: 2, flower: 7 }[l.sh] || 4, 112, l), k === "th" ? 5 + i * 58 : 8, 8, 56, 56); });
		});
	}
	function setLook(o) {
		var k = o.slice(0, 2), id = o.slice(3), t = THEMES[id];
		if (k === "th" && t) S.look = { sh: t[1], fi: t[2], bg: t[3] }; else if (k !== "th") S.look[k] = id;
		dress(); save(); look(o);
	}

	/* ---------- sound (made in the browser) ---------- */
	var ac = null, popAt = 0;
	function wake() { if (!S.snd) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) { ac = null; } }
	function tone(f, f2, len, vol, type, wait) { var t = ac.currentTime + (wait || 0), o = ac.createOscillator(), g = ac.createGain(); o.type = type || "sine"; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + len + 0.02); }
	function noise(len, vol, f) { var n = Math.floor(ac.sampleRate * len), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0), s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2); s.buffer = b; q.type = "lowpass"; q.frequency.value = f; g.gain.value = vol; s.connect(q); q.connect(g); g.connect(ac.destination); s.start(); }
	function snd(n, i) {
		if (!S.snd || !ac || ac.state !== "running" || document.hidden) return;
		try {
			if (n === "pop") { if (ac.currentTime - popAt < 0.022) return; popAt = ac.currentTime; var f = 420 * Math.pow(1.0595, Math.min(24, (i || 0) * 2)); tone(f, f * 1.7, 0.09, 0.16); }
			else if (n === "coin") { tone(1320, 0, 0.05, 0.05, "square"); tone(1760, 0, 0.09, 0.05, "square", 0.045); }
			else if (n === "shoot") tone(240, 620, 0.1, 0.12, "triangle");
			else if (n === "wall") tone(300, 220, 0.05, 0.07, "triangle");
			else if (n === "stick") tone(190, 120, 0.09, 0.15);
			else if (n === "swap") tone(520, 700, 0.07, 0.08, "triangle");
			else if (n === "paint") { noise(0.22, 0.16, 1500); tone(330, 880, 0.2, 0.09, "triangle"); }
			else if (n === "buy") { tone(660, 0, 0.08, 0.09, "triangle"); tone(990, 0, 0.12, 0.09, "triangle", 0.07); }
			else if (n === "undo") tone(700, 320, 0.16, 0.09, "triangle");
			else if (n === "no") tone(170, 130, 0.16, 0.12, "square");
			else if (n === "ice") { tone(2100, 2600, 0.12, 0.05); tone(2800, 0, 0.1, 0.04, "sine", 0.06); }
			else if (n === "steel") { noise(0.25, 0.2, 500); tone(110, 70, 0.25, 0.2, "triangle"); }
			else if (n === "bomb") { noise(0.5, 0.5, 700); tone(130, 40, 0.45, 0.35); }
			else if (n === "win") [523, 659, 784, 1047].forEach(function (f, k) { tone(f, 0, 0.22, 0.12, "triangle", k * 0.11); });
			else if (n === "lose") [440, 370, 294].forEach(function (f, k) { tone(f, 0, 0.25, 0.1, "triangle", k * 0.16); });
		} catch (e) { /* no sound */ }
	}
	function sound() { S.snd = !S.snd; if (S.snd) wake(); btns(); save(); }
	function shapes() { S.sym = !S.sym; cache = {}; btns(); pal(); save(); dirty = true; }
	function btns() { $("db-snd").setAttribute("aria-pressed", S.snd); $("db-snd").textContent = S.snd ? "Sound: on" : "Sound: off"; $("db-sym").setAttribute("aria-pressed", S.sym); $("db-any").checked = S.any; $("db-calm").checked = S.calm; $("db-full").checked = S.full; }
	$("db-look").addEventListener("click", function () { look(); }); $("db-snd").addEventListener("click", sound); $("db-sym").addEventListener("click", shapes);
	$("db-menu").addEventListener("click", menu); $("db-hmenu").addEventListener("click", menu); $("db-again").addEventListener("click", again);
	$("db-any").addEventListener("change", function () { S.any = this.checked; save(); }); $("db-full").addEventListener("change", function () { S.full = this.checked; dirty = true; save(); }); $("db-calm").addEventListener("change", function () { S.calm = this.checked; save(); });

	/* ---------- tabs ---------- */
	var tabs = [].slice.call($("db-tabs").children);
	function tab(t, focus) { tabs.forEach(function (b) { var on = b.getAttribute("data-t") === t; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; $("db-p-" + b.getAttribute("data-t")).hidden = !on; if (on && focus) b.focus(); }); if (t === "lb") loadLb(); if (t === "stats") stats(); if (t === "play") layout(); }
	$("db-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) tab(b.getAttribute("data-t")); });
	$("db-tabs").addEventListener("keydown", function (e) { var i = tabs.indexOf(document.activeElement), d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d && i >= 0) { e.preventDefault(); tab(tabs[(i + d + tabs.length) % tabs.length].getAttribute("data-t"), 1); } });

	/* ---------- statistics ---------- */
	function stats() {
		var s = S.st, n = 0, w = 0, i; for (i = 1; i <= LV.length; i++) { n += S.stars[i] || 0; if (S.stars[i]) w++; }
		var days = Object.keys(S.days).sort().reverse().slice(0, 14);
		$("db-stats").innerHTML = '<div class="db-scards"><div class="db-scard"><h3>Levels</h3><p>Finished: <b>' + w + "</b> of " + LV.length + "</p><p>Stars: <b>" + n + "</b> of " + LV.length * 3 + '</p></div><div class="db-scard"><h3>Coins</h3><p>In your purse: <b>' + num(S.purse) + "</b></p><p>Earned: <b>" + num(s.coins) + "</b></p><p>Spent: <b>" + num(s.spent) + '</b></p></div><div class="db-scard"><h3>All games</h3><p>Games started: <b>' + num(s.games) + "</b></p><p>Shots: <b>" + num(s.shots) + "</b></p><p>Burst: <b>" + num(s.pop) + "</b>, fell: <b>" + num(s.drop) + "</b></p><p>Biggest shot: <b>" + plural(s.big, "bubble") + "</b></p><p>Longest streak: <b>" + s.streak + "</b></p></div>" +
			'<div class="db-scard"><h3>Endless: best scores</h3>' + (S.top.length ? "<ol>" + S.top.map(function (x) { return "<li><b>" + num(x.sc) + "</b> <small>" + x.n + " shots, " + esc(x.d) + "</small></li>"; }).join("") + "</ol>" : '<p class="db-sub">None yet.</p>') + '</div><div class="db-scard"><h3>Daily boards</h3>' + (days.length ? days.map(function (d) { return "<p>" + esc(d) + ": <b>" + num(S.days[d]) + "</b></p>"; }).join("") : '<p class="db-sub">None yet.</p>') + "</div></div>";
	}
	$("db-sreset").addEventListener("click", function () { if (!confirm("Clear your statistics, stars, coins and best scores in this browser?")) return; S.st = { games: 0, shots: 0, pop: 0, drop: 0, coins: 0, spent: 0, big: 0, streak: 0 }; S.top = []; S.days = {}; S.stars = {}; S.best = {}; S.purse = 60; S.lvl = 1; S.g = {}; S.tips = {}; run.g = null; start("l", { level: 1, fresh: 1 }); saveNow(); stats(); });

	/* ---------- Hive ---------- */
	var HV = window.MESHive || null;
	function me() { var u = HV && HV.user && HV.user(); return u ? u.name : MOCK ? sessionStorage.getItem("mes-dyeburst:mockacct") || "" : ""; }
	function avatar(n) { return "https://images.hive.blog/u/" + encodeURIComponent(n) + "/avatar/small"; }
	function face(n) { return (MOCK ? "" : '<img alt="" loading="lazy" src="' + esc(avatar(n)) + '">') + "@" + esc(n); }
	function login(box, done) {
		var u = me();
		if (u) { box.innerHTML = '<p class="db-who">Signed in as <b>' + face(u) + '</b> <button type="button" class="tu-btn" data-h="out">Log out</button></p>'; box.querySelector("button").onclick = function () { sessionStorage.removeItem("mes-dyeburst:mockacct"); if (HV && HV.user && HV.user()) HV.logout(); login(box, done); }; return; }
		box.innerHTML = '<div class="db-hrow"><input class="tu-input" placeholder="Your Hive username" autocomplete="username" autocapitalize="none" spellcheck="false" aria-label="Hive username"><button type="button" class="tu-btn tu-btn--primary">Log in with Hive</button></div><p class="tu-note">' + (MOCK ? "Test copy: any username works here and nothing is signed." : "Hive Keychain (the extension or the phone app) proves you own the account by signing with your posting key. Your keys never leave Keychain.") + "</p>";
		var b = box.querySelector("button"), i = box.querySelector("input");
		function go() {
			var n = i.value.trim().replace(/^@/, "").toLowerCase();
			if (!/^[a-z][a-z0-9.-]{2,15}$/.test(n)) return toast("That is not a Hive username.");
			if (MOCK) { sessionStorage.setItem("mes-dyeburst:mockacct", n); login(box, done); if (done) done(); return; }
			if (!HV) return toast("The Hive helpers did not load: reload the page.");
			b.disabled = true; b.textContent = "Check Keychain…";
			HV.login(n).then(function () { login(box, done); if (done) done(); }, function (e) { b.disabled = false; b.textContent = "Log in with Hive"; if (e && /keychain|signer/i.test((e.message || "") + (e.code || "")) && HV.helpHtml) { var d = document.createElement("div"); d.innerHTML = HV.helpHtml(); box.appendChild(d); } else toast((e && e.message) || "Could not log in."); });
		}
		b.onclick = go; i.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
	}
	function hiveBox() {
		var box = $("db-hbox"); if (!box) return;
		var rec = D.record(run.g, run.list, run.date), v = D.verify(rec), u = me();
		if (!v.ok) { box.innerHTML = '<p class="s">This game cannot be saved: ' + esc(v.err) + "</p>"; return; }
		box.innerHTML = '<p class="s">Saves one public, permanent message (custom_json id mes_dyeburst) from your Hive account with the seed and every shot. It uses only your posting key, through Keychain, and costs no HIVE.</p><div data-h="in"></div>';
		var inn = box.querySelector('[data-h="in"]');
		if (!u) return login(inn, hiveBox);
		inn.innerHTML = '<p class="db-who"><b>' + face(u) + '</b></p><button type="button" class="db-b db-b--go">Sign and save this game</button><p class="s" data-h="msg" role="status"></p>';
		var msg = inn.querySelector('[data-h="msg"]'), b = inn.querySelector("button");
		b.onclick = function () {
			b.disabled = true; msg.textContent = "Waiting for Keychain…";
			var p = MOCK && !(HV && HV.user && HV.user()) ? Promise.resolve("mock" + Date.now().toString(16)) : (HV ? HV.keychain() : Promise.resolve(null)).then(function (kc) {
				if (!kc) throw new Error("Hive Keychain is not available here.");
				return new Promise(function (ok, no) { kc.requestCustomJson(u, D.ID, "Posting", JSON.stringify(rec), "Save a Bubble Burst game (" + num(rec.sc) + " points)", function (r) { if (r && r.success) { var x = r.result || {}; ok(x.id || x.tx_id || x.trx_id || ""); } else no(new Error((r && (r.message || (r.error && (r.error.message || r.error)))) || "Cancelled in Keychain")); }); });
			});
			p.then(function (trx) { msg.innerHTML = "Saved on Hive" + (/^mock/.test(trx) || !trx ? "" : ' (<a href="https://hivehub.dev/tx/' + esc(trx) + '" target="_blank" rel="noopener">transaction</a>)') + ". Checking it for the leaderboard…"; submit(u, trx, rec, msg, 0); }, function (e) { b.disabled = false; msg.textContent = (e && e.message) || "Not saved."; });
		};
	}
	function submit(u, trx, rec, msg, n) {
		api("POST", { act: "submit", acct: u, trx: trx }, null, rec).then(function (r) {
			if (r.ok) msg.innerHTML = "On the leaderboard: <b>#" + r.rank + "</b> of " + r.count + "." + (r.best === false ? " Your earlier score there was better, so it stays." : "");
			else if (r.code === 404 && n < 8) { msg.textContent = "Waiting for the next Hive block… (" + (n + 1) + ")"; setTimeout(function () { submit(u, trx, rec, msg, n + 1); }, 3500); }
			else msg.textContent = "Saved on Hive, but not added to the leaderboard: " + String(r.error || "unknown problem").replace(/\.$/, "") + ".";
		});
	}
	if (HV && HV.onChange) HV.onChange(function () { if (!$("db-p-lb").hidden) login($("db-hlogin")); });
	function loadLb() {
		login($("db-hlogin"));
		[].forEach.call($("db-lbk").children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === S.lbk); });
		var key = S.lbk === "d" ? "d:" + today() : "e", box = $("db-lb");
		$("db-lbnote").textContent = S.lbk === "d" ? "Today's board (" + today() + " UTC): most points with 50 shots." : "Endless: most points on any board.";
		box.innerHTML = '<p class="db-sub">Loading…</p>';
		api("GET", null, { board: key, n: 50 }).then(function (r) {
			if (!r.ok) { box.innerHTML = '<p class="db-sub">' + esc(r.error || "Could not load the leaderboard.") + "</p>"; return; }
			if (!r.top.length) { box.innerHTML = '<p class="db-sub">Nobody yet. Finish a game, press "Save to Hive leaderboard", and be the first.</p>'; return; }
			var u = me();
			box.innerHTML = '<table class="db-tbl"><thead><tr><th>#</th><th>Player</th><th>Points</th><th>Shots</th><th>Proof</th></tr></thead><tbody>' + r.top.map(function (x, i) { return "<tr" + (x.acct === u ? ' class="me"' : "") + "><td>" + (i + 1) + "</td><td>" + face(x.acct) + "</td><td><b>" + num(x.sc) + "</b></td><td>" + (x.n | 0) + "</td><td>" + (x.trx && !/^mock/.test(x.trx) ? '<a href="https://hivehub.dev/tx/' + esc(x.trx) + '" target="_blank" rel="noopener">on Hive</a>' : "—") + "</td></tr>"; }).join("") + "</tbody></table>" + (r.count > r.top.length ? '<p class="db-sub">' + plural(r.count, "player") + " in all.</p>" : "");
		});
	}
	$("db-lbk").addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) { S.lbk = b.getAttribute("data-v"); save(); loadLb(); } });
	$("db-lbref").addEventListener("click", loadLb);
	function api(method, body, query, rec) {
		if (MOCK) return Promise.resolve(mockApi(method, body, query || {}, rec));
		return fetch(API + (query ? "?" + new URLSearchParams(query).toString() : ""), method === "POST" ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}).then(function (r) {
			return r.json().catch(function () { return {}; }).then(function (j) { j.code = r.status; if (!r.ok && !j.error) j.error = "HTTP " + r.status; j.ok = r.ok; return j; });
		}, function () { return { ok: false, code: 0, error: "Could not reach mes.fm. The game itself works without a connection." }; });
	}
	function mockApi(method, b, q, rec) {
		var K = "mes-dyeburst:mock", db = {}; try { db = JSON.parse(localStorage.getItem(K) || "{}"); } catch (e) { /* empty */ }
		if (method === "GET") { var l = db[q.board] || []; return { ok: true, top: l.slice(0, 50), count: l.length }; }
		var v = D.verify(rec); if (!v.ok) return { ok: false, code: 422, error: v.err };
		var L = db[v.board] = db[v.board] || [], old = L.filter(function (x) { return x.acct === b.acct; })[0], best = !old || v.sc > old.sc;
		if (best) { L = db[v.board] = L.filter(function (x) { return x.acct !== b.acct; }); L.push({ acct: b.acct, sc: v.sc, n: v.n, trx: b.trx }); L.sort(function (x, y) { return y.sc - x.sc; }); }
		localStorage.setItem(K, JSON.stringify(db));
		return { ok: true, board: v.board, rank: 1 + L.map(function (x) { return x.acct; }).indexOf(b.acct), count: L.length, best: best };
	}

	/* ---------- start ---------- */
	btns();
	function panel() { if (window.MESPanel && !view.__mesPanel) { window.MESPanel.add(view, { bar: $("db-vbar"), title: "MES Bubble Burst", noTheme: true, onChange: function () { setTimeout(layout, 40); } }); } }
	(function wait(n) { if (window.MESPanel) panel(); else if (n < 200) setTimeout(function () { wait(n + 1); }, 50); })(0);   // panel-view.js loads after this file
	layout();
	(function () {
		var q = new URLSearchParams(location.search), m = q.get("m"), l = +q.get("level");
		if (l >= 1 && l <= LV.length) start("l", { level: l | 0 }); else start(m === "d" || m === "e" || m === "z" ? m : S.md === "e" || S.md === "d" || S.md === "z" ? S.md : "l");
	})();
	requestAnimationFrame(loop);
	window.MESDyeDebug = { run: run, S: S, G: G, V: V, closeOv: closeOv, cancel: function () { if (run.tool) { pickCol(0); return true; } return false; }, start: start, act: doAct, menu: menu, tab: tab, layout: layout, fly: function () { return fly; }, step: function (ms) { for (var t = 0; t < (ms || 16); t += 16) tick(0.016); draw(); } };
})();
