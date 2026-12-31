/* MES Bubble Burst (mes.fm/bubble-burst, called MES Dyeburst until 2026-12-23): the rules, with no page code. window.MESDye / module.exports.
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
	var COST = { dye: 10, brush: 12, bucket: 30, rainbow: 25, bomb: 35, fire: 50, aim: 15, undo: 20, hint: 10, more: 20, more10: 40 };
	var FIRST = 8;                                                  // rows on a fresh daily / endless / relax board
	var AIM_SHOTS = 6, MORE_SHOTS = 5, START = 30, HIST = 12;
	/* action codes (0-4095, two characters each in a saved game) */
	var A = { swap: 1700, undo: 1701, aim: 1702, more: 1703, hint: 1704, more10: 1705, dye: 1710, rainbow: 1720, bomb: 1721, fire: 1722, cancel: 1723, bucket: 1730, paint: 1800 };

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
		if (code === A.more || code === A.more10) {                 // five or ten bubbles more, when they have run out (only in levels, so no saved game changes)
			was = code === A.more10;
			if (g.md !== "l" || g.over !== "shots" || !pay(g, was ? COST.more10 : COST.more)) return null;
			g.lim += was ? 2 * MORE_SHOTS : MORE_SHOTS; g.over = ""; ev.more = 1; return ev;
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
		{"map":"42255264477/255S6145a1/252S6541717/556b441177/57647411612/6654127472/6P5411SS242/4426177425/4S41f772275","nc":6,"press":14,"shots":65,"s3":47,"s2":56,"sol":"Q4PUFKakGkEYakFeFUakGGNmakP8NcMqVuakMgD6NmakEEakOYP8O2akMgOOakKyakO2akN6akKKakJYakNmakFyakIwakK8TERCGGakFeakGuJOakKKFyGG"},
		{"map":"44122227453/433P221241/P22777527P4/22713P7214/7223743372P/4224752442/24723147424/4452177424/51472P27221/73332P7444/53743421443","nc":6,"press":0,"shots":50,"s3":34,"s2":42,"sol":"DIakJYEEakS6akDmMgakOiakQGPeR0akGkFyGGakFUakQ4KAakQQDmakRCQGFAPKakLGakJ2akImakOYRCB4"},
		{"map":"21217157533/77371155e3/11551757532/54134172c4/45c3342524d/5553252217/22344217711/2274537a71/5bb34477711/4g71475553/77715155533","nc":6,"press":0,"shots":57,"s3":39,"s2":48,"sol":"akOEakPoPKakDISIakOsakFKakVuakVuVaV4HMLGakFeakIIakH-MCKoakNcO2akFeISakHMakOOakImIIIwakF8akMgH-akKyIc"},
		{"map":"22272222522/2312222122/11554433622/7344727771/77777777777/7743366227/11111711621/1511117133/3361S27S1S1/555S525555/S3515555455","nc":7,"press":0,"shots":57,"s3":39,"s2":48,"sol":"akS6akGGakB4HgakDIakGGakIILQOiakRgTOakS6akRgakTOakDwakDSakRWakO2I6OEakGQakHCakMCLuKUakHMakPeakN6akQaakQaH-Im"},
		{"map":"44566543454/464e4S4744/44444c47546/53663S6654/3355456657S/3354555714/7733653c1g4/4733176315/1S65S114111/1147447141/66141111cf6","nc":6,"press":0,"shots":60,"s3":41,"s2":51,"sol":"DIakEYakV4akEEakEiLGakHqRWUAUAakEiVkakVQUyPoakBQMqLkMqakEYakMCakEYakJiakHMGGakGGakRCakDmakRCLGL4SSFKN6"},
		{"map":"31331524521/133P512221/34222422213/3322111223/5P42P112221/4422531345/43PP5522554/4P311P3555/22153355442","nc":5,"press":0,"shots":44,"s3":30,"s2":37,"sol":"LkJYQ4akK8akFKF8CqRqE2akImH-akMCakSSakNmMqMCKKN6akPeakImakIwPeHWH-"},
		{"map":"15243533342/1775573776/22473343747/1777777677/57717771771/7777527777/37757474773/3777774762/44P77177726","nc":7,"press":14,"shots":60,"s3":41,"s2":51,"sol":"akFKGkSSEOakFAakS6TESmakLkakGGJiHWHWakKyISJsQGRgJsakOEakEYakEOScakR-O2akGaN6ISGuMqKKakKyEOEi"},
		{"map":"21554456622/55f344a221/33cd26622a1/c26413566P/2c36P261155/32f6521652/6662b11e3c3/65623af13c/222112213P3/2d65153332/42152c24566","nc":6,"press":0,"shots":63,"s3":43,"s2":54,"sol":"akUeakDIakEYEYakEEEYEsakEsQuakV4akN6akRWakT2akWMakEOakOEakFoakFoEEOYakKyGGakGGFeFeakPoakQQakImHWPeGaLuKeLGJ2Ke"},
		{"map":"24444464445/4644443166/63SS5222343/6462222343/14S35552544/4S23555644/SS32PS62543/4532252124/252242221S3/4424455424/44544444443","nc":6,"press":0,"shots":61,"s3":42,"s2":52,"sol":"DIEYF8akIIakLQakF8DIEYakF8LGakBuakHgakKoakO2PKakQuakLuakQuakKUakISakLGakPeakKoakPoakPARCQQNcakMgF8akQGakPKakDmJ2Ke"},
		{"map":"45657552655/d735e53736/523362b733P/77a4361d46/33423P61733/3173b47437/56333345435/2255625445/2746g44451b","nc":7,"press":14,"shots":71,"s3":49,"s2":61,"sol":"akFKakSSakFeFKakGkIIJsLuJsHqakKoakKoLuakPoakKeKoakLuakRWakPyakLkDmMMakEOakEOakUKakOEakOOakLGPeVuakB4akPoakB4KyakMqKyLuakNSakFyKKIc"},
		{"map":"44712434161/4625e42616/4421c43f165/d1P1P4c611/6635257f525/6a3S3c7652/663576725be/65P5761252/227d721bf34/2e74P21243/227412a3436","nc":7,"press":0,"shots":90,"s3":63,"s2":77,"sol":"ISakS6akTOSwakRgakBaJ2JsakPoakP8QaRqakLaakPUakRqRqakJsI6akS6TYTiOOPKQQakOYakISTOakSwakOiakMMakPePKQaOiPePKakQaUUakM0RqakKKRCJsJEakM-PeakJEakGkakJiakLaakKyIwImB4"},
		{"map":"44774355476/4773656224/7P636363644/7633636342/P3776336444/36335364P4/53637336444/P633635747/P3626PP7354/P66PP37334/66447733552","nc":6,"press":0,"shots":52,"s3":36,"s2":44,"sol":"LGakHqakKKakS6EYFeUAakC-akSIakLuakCqakNINSPAakPyQQakN6akCMakJsPKakNmakQQakVuMWCMakHWakH0E2FK"},
		{"map":"33224456776/372dde5276/b2445177661/2dd5117661/4aaa3331453/451333c213/5eg733c1332/e7g1111332/7g61113122a/766a13c242/3fa13c22244","nc":7,"press":0,"shots":55,"s3":38,"s2":47,"sol":"QuakN6VkS6akDIakEYakSIakRWSwakTsPKOOakVaQaakLkPKakLkakDcakMqMCNmakNcLuakEEakUUPKakBQakFyakFeakJOB4"},
		{"map":"44241367723/1243333773/72134363334/2633334336/11674337442/S644177442/144434SS4S1/636633S221/7733631777S/7S34211116/S344SS21267","nc":6,"press":0,"shots":53,"s3":37,"s2":45,"sol":"OES6RgTOakDIakWWakEYakUoakWWakWMakOOPoakGQakISakRCakJOSIakQGSmakQaakSIRMakLGakKAB4KKakH0N6HWH-"},
		{"map":"41673356657/16577S6457/3677666S476/777763641d/57714437116/7775d73144/13777765S73/165g511556/f1776747365/4673771557/6734cS33634","nc":6,"press":0,"shots":56,"s3":39,"s2":48,"sol":"akDIakS6akGGakOEakXIakWqQkRWS6akPoP8O2akIIHgUAakHgNcLaakPKakGGakSIakE2akM-akE2EiLaKKKeJ2KeSSDc"},
		{"map":"22425551441/212335541P/22133413343/2314533451/42551333255/2355242445/53223325444/3222322345/332113P1413","nc":5,"press":0,"shots":39,"s3":27,"s2":33,"sol":"akQ4akTEIIakRWakSSakKoakL4akMCakKAFyM-akS6akH-FeEiE2akRCakImakLGE2FK"},
		{"map":"44536264326/2644656666/34266356225/5666556636/37644276625/75425522PP/5262P524473/4322556255/536422727P4","nc":6,"press":14,"shots":59,"s3":41,"s2":50,"sol":"akGuakEiT2akScakHqakPUakP8akKAKALGakMqakJOEYakKyakKAakJ2KeakLkakDcLuakVQakKeakJ2akJsLuNSakFeakN6akKyakNSakEiakE2H-Ic"},
		{"map":"44422574322/4P53566544/75b32232ef4/5553c35e44/Pe65723P533/d574c73435/5de2337753b/gbc5c35554/4445e647546/35f65P5742/744d34dP442","nc":6,"press":0,"shots":64,"s3":44,"s2":55,"sol":"S6akXILGOiakJ2NmakLuakTEH-akS6akLuakH-akKKJsakKKakWMakMgakR0M-akMMakHMakUUakH0F8akGaakIIakGuakFKakPKakG4akB4akPeakOYRCPeGaLu"},
		{"map":"72744423515/7774444551/34764456S11/S551112P22/5551116S62P/55S11116P6/256222PP377/666222333S/66S32233377/3537773445/33377744S25","nc":7,"press":0,"shots":59,"s3":41,"s2":50,"sol":"QuN6V4SSRWakUeT2SwVQUeakDIakEiakPUSmakEsakJEHMO2akFoakGGakRWakKKakDSakJEakGuFUakLQakPyQQakKeakGaakLuRCB4"},
		{"map":"33444224672/3744g71217/661232147g1/27P42222b2/62324c22161/2632247226/db362644742/fb16626dPd/11674b64666","nc":6,"press":14,"shots":64,"s3":44,"s2":55,"sol":"LkakNwakOYakNcakMqFKakGkF8akGaGGakHWIIIIGuakISakI6akG4akI6akEOFyakEENIIwakPAakJiakMqakISIIakHWakEsPUakNwE2akNSakKKEOEi"},
		{"map":"33355433323/31373232S7/3c343a32273/d45555514d/1a44bd4641a/11d444dd11/4b1S1711125/2S71661122/77b6666b277/7732162277/6SggSf6Sg66","nc":7,"press":0,"shots":70,"s3":49,"s2":60,"sol":"DIakOEPKakOEEYF8akBuIIakKoS6XIakRgPKRWDwakFUFUakTsD6akXIakEYakQaNwUUakMCakU8NcakUUakFKakPyakQQFKRCHWakMMakNcNSFUakMWakFKLu"},
		{"map":"66234457221/7334455321/3255753P125/4455452314/4P751665556/4755673756/77555552677/755P25562P/221145563P4/2325565337/11557633447","nc":7,"press":0,"shots":53,"s3":37,"s2":45,"sol":"OEDIakPUNmMqakEEakV4PUakEYakRWakNmKoC-akLkSmakPeP8akMqM-akLaakJ2akPUEiPUakKyCgB4akImakLGakGa"},
		{"map":"67472244473/61122d2272/c3764674116/612a12a116/21133114b13/1163116611/21a1a346a4b/1771137111/213111a1274/7g71711234/11131116111","nc":6,"press":0,"shots":53,"s3":37,"s2":45,"sol":"ISakWqKADIakXIRCQGakQGRWakRCakJ2LQakP8akNcPKakPUakJYakN6akMCakIwKKakKeakKAH-RCKyE2FKImJE"},
		{"map":"13155773322/1S557S3322/755S7332266/5577332266/77733226621/7733226611/36322663155/3322661155/22S66311517/2266115577/66611357133","nc":6,"press":0,"shots":56,"s3":39,"s2":48,"sol":"DIEYakF8F8U8RMakOYakTYakScR0QaR0akRMP8RCQaakQaakRqakR-PKQaakU8RCakRCOOakRqMqJOakLGImakImIw"},
		{"map":"25766646662/377S666663/26333373b62/663337333c/76545d4322b/6S374SS766/26c35443362/6433331666/f6333333162/6666716246/3566S666674","nc":7,"press":0,"shots":61,"s3":42,"s2":52,"sol":"DIakEYakUeakWqakF8akIIEYakBuakWgakF8akLGakFyakFAakFAPKOiL4akFeRqKAakR0akRqakH0akKeakLGGaakJOakISakLuakEOakPoJ2KeE2FK"},
		{"map":"22242153134/2341521111/2P1111111P2/PP441244P2/142P1214425/3141111351/21411531112/121P322212/43P1451P243","nc":5,"press":0,"shots":40,"s3":28,"s2":34,"sol":"akQ4akLkakJYNcakN6TsakTsSSakOsHWRqakGuakHWRCSSakMCakLuakE2akHWakFKGaLu"},
		{"map":"13744736133/37314P6731/67434536413/4411373441/77663134333/514P771136/55637446365/4656517345/44635646345","nc":6,"press":14,"shots":57,"s3":40,"s2":49,"sol":"SSakQ4TYakSmR0TiakBkSSakQaakFKakTYakJsBkGGakMMakB4akPeakUoFeOOakO2LGLuKeH0JOKeakIIakJsJOakKKGGGu"},
		{"map":"44221166553/422af7ee54/3721f11e35d/26a1616644/11P54a6f4P4/af11216444/PP62617644d/g6eaf16474/5e61611P213/Pc3161222d/2P66PP27117","nc":7,"press":0,"shots":65,"s3":45,"s2":56,"sol":"akEiFAakS6akV4akVQakRgakP8FKP8akF8akPoNcakKKakOEBQGaNSakOOUKakMMOOPoPyakQuPKNmakL4akUKakRqakL4akQGakPUakUoakO2akVGKeSwCM"},
		{"map":"55336625146/53326S2221/56342S441P5/P5621SS112/611P155S163/6P15535356/225453623S6/2441311336/S111P5P1642/532SP346S2/13256361225","nc":6,"press":0,"shots":62,"s3":43,"s2":53,"sol":"QuakDIakEiakDIEiakEsEsakLGTiakWWCCakF8MqakCqakEEIIH-akOYOiakIwakIIakCWakHWFAakMgGuHgakPAPoB4PKGaFKN6E2FK"},
		{"map":"61512321445/1551632143/45331135323/4461611431/3614111111c/1522c3f214/e26a3443534/261e6e1255/543335532f2","nc":6,"press":14,"shots":65,"s3":45,"s2":56,"sol":"NmakLQakOEakQ4akMgMqOOakPyQQIIakMqakLuH-L4EOakFoakMqakB4akUyakRWakK8akImLuLGB4UKHgakMCakFoakE2akFUNcOOEOEiKKakJiH0"},
		{"map":"66135226774/623ScS2g73/6143P2gg42c/7b3322572c/53gg3244133/P3577d76PS/23334dS7fS1/3P46SP5641/72331315125/f4c3333333/34S36621551","nc":7,"press":0,"shots":75,"s3":52,"s2":64,"sol":"akISBaJsJ2akW-akPUOiakNcakO2akMqSSDIakEYakOiOYakNSNmakISakRCakSmakNSI6akOiakH-OiakNmakLQakKyakImKyakPUakKUakIIakN6KoakOOakKyHgakH-FeF8akFAakPKGa"},
		{"map":"47115711311/3P17121111/77435333113/7535P53513/77245544254/7744753132/P4125523115/1732547112/71725577155/P775357717/17557455115","nc":6,"press":0,"shots":51,"s3":35,"s2":43,"sol":"akEiakJiakMgakO2akL4HqakNIKeakKUakDSCWQ4akP8akFKakLkNcLkKyakGQakJ2akImMqI6akKeakNSakJ2akLGN6B4"},
		{"map":"33572544456/3666777766/76366266363/63367g6366/b6666266667/266eg6f5f3/45c36g334c2/d333773332/5537373322d/5433743324/4633g522d45","nc":6,"press":0,"shots":49,"s3":34,"s2":42,"sol":"UeLGakUoakHqMgakMqakLaakVGakUoakV4akKUMgVGakRCakMgHqW0H-akJ2GuV4JORqLGL4GaFKN6"},
		{"map":"44411127422/444S13S227/14411122277/2227775553/222277S65S3/4224475553/5567134S144/5273436764/5153S33S641/6664443142/66644211127","nc":7,"press":0,"shots":56,"s3":39,"s2":48,"sol":"QuTiakN6RWakSmakXIakDIakRWakDSakDSJEakQ4JYakSwJEJYSwGuakNSakPyakISHMakOOLQakPeakNmakH-B4akDmLuRCN6"},
		{"map":"44677747444/4S77227g76/47722222374/77c6662277/5g22f662277/74266f6277/75S62622bS5/7774262757/44727275742/427S5d7S4d/34466345443","nc":6,"press":0,"shots":56,"s3":39,"s2":48,"sol":"DIS6akCqakJsakCMUAakOETOakPAakBaEYakGaEsLuG4akL4GkLkakMMakMMakMWakHWJOakGGakHWE2akDcakE2akFyOELGIw"},
		{"map":"45212344212/P5P31P4312/5P213245445/42P5553314/54451533422/4425353332/333222P1144/4311425214/33335511144","nc":5,"press":0,"shots":42,"s3":29,"s2":35,"sol":"akNmOYO2akOEakOOOOakPKakFKakLQakMMakKyKoDIC-akJEakJ2HWakH-akPUHWHMLuHW"},
		{"map":"55555275552/7652251115/42331371P64/6713277477/74745P44364/452444P553/52267775P34/2661574334/26715236452","nc":7,"press":14,"shots":62,"s3":43,"s2":53,"sol":"FKEEakIIEOakPUakNcP8akRqKKakRMLaakRqQaakMgakRWakJ2HgakIcJOIcakJOakJOIcJYakH0akHgakSwScakOsakPUakN6NmH0akTOEOEi"},
		{"map":"66625266556/666P666666/PPPb3122d16/523554555e/5c3552e2e5P/551224655P/P4dP44b4a44/d144442444/22P6a454c54/3323333531/66c233c633P","nc":6,"press":0,"shots":66,"s3":46,"s2":57,"sol":"LGakHqM0akLQLQakKKakISLaMgKAJOKKK8akEOakMCakMCakQuakDmakKKakKKakK8akKKPAakMgRqakNIakMMN6akOODISIXcDIXcGuMWN6HWH-"},
		{"map":"37744554435/74P2572123/7S355153SS7/4435PP3344/P15511PS127/2513SS2327/55S34322774/S7S332277S/113322S7S4S/1332277445/33222S71455","nc":6,"press":0,"shots":65,"s3":45,"s2":56,"sol":"UeUoV4akEiUeakOER0R0QuR0akBuQaakRgakMgakBuakKyOONwJsakKeakMqakMWakJsCgHWakSmFeakTONcOEakFeakFeakBkakH-J2akKeE2FK"},
		{"map":"31272423242/25P6P32P2f/447471777P4/477g67g734/334P4444436/33442444P3/5213aPa3255/54c3a13355/3f551312e76","nc":7,"press":14,"shots":66,"s3":46,"s2":57,"sol":"NmakSSakGuakQ4akJEMgH-akSmJYakLuakKoakISakLkKAG4HCHqakMgJsakOsakM-akOEKKakImakJsakKKakD6akJiMMakM-akDmKKPeD6akNmQuakPeEiOO"},
		{"map":"33257114422/3377e344bS/adc771771eS/53g7S24216/3P3g7b14423/3a77157245/16276S14425/4317c1cd22/cPc5313372b/337411d1b2/7436gP64S2b","nc":7,"press":0,"shots":74,"s3":52,"s2":64,"sol":"QuakN6akDIakMgISakFeKAakUeakL4akH-akRCakMgakLuakD6akUoakNmJsLuakJsakJ2V4akGaDwakKUakImakJEakGuI6akDSN6akQaakGkakFKakN6akKUakJ2akE2GkakBkakNcLuakFUImJE"},
		{"map":"77664431223/26644332P6/66131332337/6433332337/44137773336/4113773336/11333337664/1363333664/22337736P4P/2337763741/P3776644112","nc":6,"press":0,"shots":46,"s3":32,"s2":39,"sol":"EiakGQakS6akWWTEakEiakHgakCWakTiakS6TsTEUoDcakTiakS6akUeKyKoSSakSmFAPKKeRCB4"},
		{"map":"66622277444/6666277744/213336156f6/1117355266/322g7744a11/22257447a1/73355536222/3c34f66622/5714d4113c3/7776421ac3/d656c622777","nc":7,"press":0,"shots":51,"s3":35,"s2":43,"sol":"akOEPURgPAakGGHgGGJYakH-akRCDST2akPKakQGakTiakEOPUPUR0akTiScakScS6akKKakKyakM-N6DcXI"},
		{"map":"45535266353/1224356622/51415614241/5222621124/45652322221/2415125511/5226S225214/2321654552/32SS2622221/3655225616/65262221263","nc":6,"press":0,"shots":71,"s3":50,"s2":61,"sol":"GGIIakFyakFAOYP8akKoakO2akMCRgRqakRCakQQakNmakEiNmSIakTOOiakOEEYIIakQaakMWakTOakOiakCgakMCUKakHWPKFKakN6akTOakLuC0C0akH-akTOHMJ2Ke"},
		{"map":"31141636476/463133d331/d4333344173/6443476442/66444666644/7644667664/7766667g713/2g66772776/2S777722S47/14372bab24/31272611a24","nc":6,"press":0,"shots":58,"s3":41,"s2":50,"sol":"akDIakGGHgakJ2akB4UeDmIIakH-DSN6akMqakImIIakOYakO2akQQakOYO2akHMakQQakOsakPAPyakH-CgPoDcH-H-akE2akFKJ2Ke"},
		{"map":"13325242115/332514P122/55214152433/5544142P33/P441P124453/44P14P335P/11P1233552P/1122335554/22P31513P15","nc":5,"press":0,"shots":40,"s3":28,"s2":34,"sol":"akLkakNwKoakH-akOOakFoFoakGGQaakKKakF8akImakGGakDIPKGaI6ImakL4akOOE2FK"},
		{"map":"33522177176/2325252166/32712157176/1667212632/1213P667211/2117232525/32566111715/7757221176/77736225355","nc":6,"press":14,"shots":61,"s3":43,"s2":52,"sol":"IIJsFKakGGakEiDSakLuakQ4akPUakGkHWakRWH0GGakFeakQkIIakPKakPKakN6akPyPyakH0akIIakLGakIIakOiPySwBQakFeEsEEakNwakOsEY"},
		{"map":"42222242724/222b22b275/42555e55534/2655555622/c27e66ee354/b2566d6525/e7P5662b5b4/227e65e522/4P55e545Pb4/2bb72f2b52/42222d26224","nc":6,"press":0,"shots":60,"s3":42,"s2":51,"sol":"DIEYS6akWWQ4EiakQGakNcEEakH-T2akPyakFAakI6akFUQQakGaakFyakEOJ2akKeakFKakPUEOSmakQQakD6akGaEsakLuakFUQGPKFKN6"},
		{"map":"73126222117/721252S117/71422S22117/7112222117/55664473654/455443355P/S4543S22544/344337244S/23352S11332/233221133S/P22S112S223","nc":7,"press":0,"shots":63,"s3":44,"s2":54,"sol":"LGHqakMWDIakKoakKKGGF8EOGaakOYOOakNmOiakS6akGGakOsakUAakF8akOYakOiakQaQaGuakGGakRCDcDcHWakH-H-akCgJEakC0UKakIwKe"},
		{"map":"61566666666/65d566d45f/341746a4645/4655445376/P46575e5643/P154414734/74444664466/6566e65667/6a664114414","nc":6,"press":14,"shots":63,"s3":44,"s2":54,"sol":"akT2akScakTiakJsakDSNmakKoakJsakKoakT2akLuakEsakHWakKyHMakQQHMQuakEsEYUUakTYakKUakKKakSSakHqJEakFyakOEakGkakHMakGaOEakLaakJiKKIc"},
		{"map":"22211114222/24417S1a11/711644P4aab/1S64557PaS/a1g4SSS441a/1a45555g1P/1P424574441/11S424SP21/211174S1422/2b13441P22/fd226462b21","nc":7,"press":0,"shots":78,"s3":55,"s2":67,"sol":"UeakLGV4akEiakUeakGQakQuDwHWEYakRWHMakRWHCakOiHqH0HWHWakH0akHWHCHqakGkakRCakS6akQGakGQUATYakJEakEYakT2KeKAHWIIO2OiakH-LkakGuakOsRCakH-RCB4"},
		{"map":"22171232262/2517P23276/12173236P64/P717323P76/6635P656414/6764555641/563P5P51412/623456P141/P152517P231/1452517P23/115271732P6","nc":7,"press":0,"shots":50,"s3":35,"s2":43,"sol":"akLGMgMgL4DIakDSakEOakCWDmakNmakM-akJOFoakI6KoakKoakPAFKakHWKKakD6akF8akCWakISQaHWakH-E2FK"},
		{"map":"66566626666/656266f666/cb2b4222126/3222bb262b/5f333ac3323/1d32433c1c/d4123e5533e/231e355311/a1414243554/a662443354/66623135441","nc":6,"press":0,"shots":52,"s3":36,"s2":44,"sol":"QuakLGakOYN6akDIakDSakP8PyQaIIakTOVaakJEakVGakOiakOEN6RqakRCakCWakI6JOJEakPeB4akWqakLGKeGaLu"},
		{"map":"55712711662/5774211165/74245S46265/7444142255/444725S2545/4744242155/14441442555/1544242761/6274244S452/1224277445/2255766411S","nc":6,"press":0,"shots":57,"s3":40,"s2":49,"sol":"akDIakEYHgakHMH0LGGaakFyakS6akOsRWakScSmakMqakH-HCakRWRqakGaakG4GaakRqRqakNwakSwSIakRqHgakScH-ImE2FK"},
		{"map":"33344556632/346555f622/34455636121/465566261S/445566b2147/556622aS17/55f62214776/667225a7a3/66S21517753/6S2117g3S4/22411773344","nc":7,"press":0,"shots":57,"s3":40,"s2":49,"sol":"S6Q4akDIRWRgVQakR0akNwKoakMMRMakEEMgMMakRqSSEiakPeOiOiRqRCOYakD6akQQRqakRCOYakPeSSakMqakMqLQ"},
		{"map":"22413343112/2153341142/55234411225/1112251114/3322422115P/3441245553/41P11231335/41P2255534/122215114P1","nc":5,"press":0,"shots":40,"s3":28,"s2":34,"sol":"Q4akLkMgakBuakNcJOIIakLQakPyR0akNcakLGakNIE2akISakLaakKyLQakLaakH-akH-Ke"},
		{"map":"47226573755/2766743457/27267253342/2266763657/72P66573327/2P66774365/P2266573754/2266735355/42566773425","nc":6,"press":13,"shots":60,"s3":42,"s2":51,"sol":"FKakT2akLkQ4akOEakPUakRqRMakFyFoFoakRqakKyakFAGGGaakHqakCMTYakGGakUUakFyakFoR0akE2akQkGGFeJOPUakKKRCakPyGGGu"},
		{"map":"11256522331/7e54446cc7/e5P446f477d/344444P7d4/6P2aP111441/32111aa121/1111a72a765/3bP44441a5/3Pd424Pd456/6774551656/374de55537b","nc":7,"press":0,"shots":58,"s3":41,"s2":50,"sol":"LGMWakDIakNmakPKakM0akC0akHCGGJOakCgN6QQQaEOakKAakQaakPyLkPoRCOiakN6KKCMImJ2QaakV4RCLuNSImJE"},
		{"map":"46635322666/266S322261/31511144254/S55SS44P55/53322PS6333/3P34266633/P114445515S/111645P5S1/4246P633222/22656333S2/5P43551144P","nc":6,"press":0,"shots":53,"s3":37,"s2":45,"sol":"GGakIIQuTiakMWakKUakXIPyGGakK8akSIakKyKyRCakIwakGaakEiE2akEYHMakO2EEakKALkakFyKAakKUakJ2ImMqCM"},
		{"map":"53222434645/c2361262P2/15556616553/1136463556/644c4453162/513P422232/32352544b11/a6655e254d/34553361116","nc":6,"press":13,"shots":67,"s3":47,"s2":58,"sol":"JsNwakPoFKakGkakP8akRWakRCTsakMWakSwB4akKoEsakEOakPeQkakBkakUoOEHMakN6akPeWqakOiakPeakMWMCOOakCMakNwakPyakUeGGakEiakGuFyakGGJOJ2"},
		{"map":"73733266733/4g77746ag3/447334724g5/14d7441447/P7dPd171544/f1441SgP37/6SP2a66P666/3751f65f66/67f6e2S5166/75565142Pf/2315P2S4155","nc":7,"press":0,"shots":72,"s3":51,"s2":62,"sol":"QuakGGEiakH-akJEakUeakI6IwakV4EiakD6NmKeKAK8KePAQGakD6MqakO2akGuakKAIwakNmakMCImakQQakG4akHgakNcakJON6akKeakG4akGuGkakPeN6akFAakLGakKAakKe"},
		{"map":"44553767555/715533616P/6P713377P57/443756P354/P4174311531/P4317415P3/54677766436/4464474156/4444534P334/7544634554/34334433455","nc":6,"press":0,"shots":47,"s3":33,"s2":40,"sol":"OEakRCEiRWakR-akPUH0HgGuO2akOsLkKKS6akIcakH-G4akWqMCN6N6akLGakNIakLuakFoakKyKe"},
		{"map":"65641453514/6664546551/661d435561a/441556115e/447553a1447/4477561a47/55311673a31/557114g7e3/5561a477333/a16g753316/11477533566","nc":6,"press":0,"shots":52,"s3":36,"s2":44,"sol":"GGJsakLuakBaRWakH-akQGakISakK8M-HCakHCEEakQaakOsakPoDmSwOOakHWHMMgFoLaakHWakMqKeakLGE2FK"},
		{"map":"22447433116/2555445556/45255S55255/5225435225/45555S35552/755544S564/33226452225/6222442225/11222422247/4622441247/66522444763","nc":7,"press":0,"shots":50,"s3":35,"s2":43,"sol":"akS6akV4akGGJEHWakJOH-akWMakH-akFUImakJEI6akQ4akImakTOakJ2akVkEYakUAH-akGQFKPKKyOYRCHWH-"},
		{"map":"11133333114/4313334114/41133332114/41373c3114/172g5e33277/e775e33775/25557371755/355331a2S3/13331144331/1331142331/4111442211e","nc":6,"press":0,"shots":58,"s3":41,"s2":50,"sol":"DIakEYF8S6akCMK8MgLkakJYakK8akMgLkJYK8CCakLQakJYakH-akMWakPKakOOakNSUePKR0RCakR0akPeTiMgakMWakMWakE2akTY"},
		{"map":"53322251144/4335221P14/333P12111PP/1P13345534/11144452543/113P144453/55241322P12/2213332341/545P2321P32","nc":5,"press":0,"shots":38,"s3":26,"s2":32,"sol":"LkMWakSSakKeakLuMWakDSDcVuakM-JEakM-OiRqakHCRCakISImJOJ2Ke"},
		{"map":"52242233365/6571661735/26171713123/7277P77122/42131671222/224166112P/15126733225/5412312321/66622P265P5","nc":7,"press":13,"shots":59,"s3":42,"s2":51,"sol":"JsDSakKKNwakPoakJYakK8akMqFKakJYakF8GuFAakHMHgGkHMG4akEYXcakH0akGkISakISHqakEYakGuGGakDSakDcakSmakPeakH-EiE2"},
		{"map":"47455713717/44437435b1/4a47757c3P7/24aa132525/73321122155/P35a112225/17P5e43a454/22445344d4/bPP55534137/4147274744/44377P34511","nc":6,"press":0,"shots":62,"s3":44,"s2":53,"sol":"OEISakUeakBaakDIEYakRWEYEEEiDSakDSakLuKUakKAIwakGkakE2akDIJ2akHWakR0akN6akH-akNcB4HWakVkakFyakFeakPAakFyakEEakGaakLuakQQEs"},
		{"map":"11151111111/4171111S11/3666S66S666/3656616366/5533333S3SS/563333P363/54755554335/677555535S/77164461563/71S64SS555/1P76374S447","nc":6,"press":0,"shots":56,"s3":40,"s2":48,"sol":"OEKeakS6ISakBaakJ2DIakJ2akJ2akFUWWakUeVGUUakH-akB4akCMUoEsOOakKAMgakFeKKJsakHMakKKKAakGuakLaakHWH-Im"},
		{"map":"66666635267/365277a236/2P416355365/464P44d6dd/44741745727/5616455564/43226556144/4662317637/44464174521","nc":7,"press":13,"shots":61,"s3":43,"s2":52,"sol":"FKGkakQ4akIIakPUGGakF8akGaakRWakGaImIIakH-akNwakOsakH0NmDmakR0akNSN6akEYakKyakNmEsTOakCWSIEEakXIPyPoFyGGPKFU"},
		{"map":"11175553311/1g755e12b2/1g7ee6S252S/7731667S43/SS4P575gc34/5eaf523334/eS66g2cfS46/S712213441/65P2133P471/63b534PaSS/12531141573","nc":7,"press":0,"shots":70,"s3":50,"s2":60,"sol":"LGakOiakPeakRCakUeakKUH-akO2DIakEiDcN6akMgakGQakMgKeK8LaakISakLaakJOakLaakK8akMMLaMgakOiakMCakDSKyakKeJsakJsakFyGkakJ2akR0akISQ4akHgQkakF8"},
		{"map":"11171614333/1736141311/61161PP3111/6237717766/4462662P647/2126666644/31447414323/3344234437/227422223P2/3233223322/742P2232277","nc":6,"press":0,"shots":47,"s3":33,"s2":40,"sol":"akOEakDIISakPKLuakH-WMakWMakWgakRWF8akEsFyakJsakIwakPyakKoakHMHMMqakNSakHgakDmakSSakMWH-Im"},
		{"map":"14762117766/532411276f/5552616gg66/552211g766/5552ba5g7ff/4e22617766/55524117566/5e22117221/e5562317566/55226aggf6/55e22117766","nc":7,"press":0,"shots":48,"s3":34,"s2":41,"sol":"ISBaIcakEEakUeIwFyakGaImakGuakHWakE2akIcakVuakDcG4GuHMakGGQaH-IwI6akJ2akJ2akI6H-Im"},
		{"map":"15243364523/1353363226/55664514661/136616S641/33461S66165/3446416655/545S64S1552/465S366553/22661156314/4651656331/46655133445","nc":6,"press":0,"shots":56,"s3":40,"s2":48,"sol":"QuN6akRCRWSmGGPUakH-HqakDSakK8akRqakJEakHqakRgakHqGGLuakLuakKKakHMJ2akVkakImakJ2ImN6akImakFeakE2akFKH-Im"},
		{"map":"55577744554/5131744415/g31g5611c33/3334d33631/6d744455777/7gg1453577/4461114c66S/Sf65133366/144551g3434/4S4357574S/71131366117","nc":6,"press":0,"shots":57,"s3":41,"s2":49,"sol":"OEISakBaJ2akRCMgFAGQakJYJYakGuakHqDcDwSmakE2akJYakKKDmPyQaakKyGQQGakC0akSmNmNwNmNcakH0akFoE2FK"},
		{"map":"15334455224/4514555231/33313552311/3432242P23/5P232221225/42353342P2/52245P22223/541P552424/P5252P22542","nc":5,"press":0,"shots":36,"s3":25,"s2":30,"sol":"IIJsLuakMgakPoK8akQQakRCSmakQaakCMF8akHWKyakRCCgKyakH-KAKe"},
		{"map":"33672626656/2652567634/247527P7767/5376775476/527P7P56P74/3P55653652/36255773442/P27263P335/54333543633","nc":6,"press":13,"shots":56,"s3":40,"s2":48,"sol":"akPUUUUyakQGPAUKUeakFKakUAakGkGGGGakFAakEEakF8akF8akMqakPKakSmakHMakLuakKeP8akLGCMFAakKKakD6akOOEOEiFyGG"},
		{"map":"66711563337/6a17e53P22/1115563b722/111P3c752e/555c6g722ff/55c3772b6f/33P3g226fe3/117g25761P/P7762655a55/77526f115P/2P2661155f3","nc":6,"press":0,"shots":53,"s3":37,"s2":45,"sol":"OEakKeMqH-akO2PoS6UAakGGakB4akEiakNSS6akH-OiN6DSakJOakNmakDmSSDIakFUakDcImCqakH-ImLGE2FK"},
		{"map":"55533322244/5S53S322P4/5543362214S/P34227S416/S2622764566/3362214457/127SSP66PSP/227443S637/S2664566277/4P16P55727/46666S77411","nc":7,"press":0,"shots":63,"s3":45,"s2":54,"sol":"DIOEPUUeU8akMgakLkakUeMgH-akLkakJEakH-akJYakGGakH0FUNwakPoakPoakO2akNmakEsC0akCqakO2akMgSIakO2akOiakOOakPoakCWakGaakJsakLQLQakQ4"},
		{"map":"52524732223/5257527P54/ee77P473723/3345652625/77552334733/2b7363f244/3667f3247b3/22g342336P/6552b222P35","nc":6,"press":13,"shots":65,"s3":46,"s2":56,"sol":"LkNSMqakWWakNINwakMgO2NwNIakM-akJYakO2MgakL4akJsK8akLkakFeLQakLaakJYakBQEONwakJ2RCakO2akD6DcakKUakBkakGuakN6akEYPeakEsFyGG"},
		{"map":"24561111753/255a211457/3a611a1a551/6ed11135Pc/66SS1413273/57647g7P6d/77f47711a44/14414116S6/6717115Sg71/1g3f155621/51143543715","nc":7,"press":0,"shots":74,"s3":53,"s2":64,"sol":"akLGMgakS6akDIakISakEYOEakKoakOYakBaLGV4akKUakWMakN6akLQMgRCakLGakKAakC0akEiL4akKyakM-N6EYPUakPKakGuakUAakDIakLkakOiakISCgakKAakIwIIH-akJ2ImJ2H-Im"},
		{"map":"32663376432/3646667634/66124544366/P424445454/44244542244/422244PPP1/44444344644/6444644P46/P66376166P6/3P63333733/77432733337","nc":7,"press":0,"shots":45,"s3":32,"s2":38,"sol":"akISBaakSwS6akDITiTEDIH-GGakTiQaakSwUKakUyNmNwE2akOsEsakJ2KeImE2FKHW"},
		{"map":"15544544111/144361g451/4g715gg37a1/73333a7366/43g77473c44/1436767374/64637736344/5653733344/13546665411/314d743431/6114g115176","nc":6,"press":0,"shots":53,"s3":37,"s2":45,"sol":"V4EiakF8akHgCWS6Q4TOTsUyakGkLaakGaI6GGakIwakTEakJiJOHgakHWakMqakS6akO2akE2FULGPoakImLuakHW"},
		{"map":"34547737542/S754573754/335437345S3/2454353554/11323414223/1432341S35/11S31412351/123214123S/75771252173/S112S25417/351S1257175","nc":6,"press":0,"shots":59,"s3":42,"s2":51,"sol":"LGOYakS6TOakRWS6akOEQGakQGakWMWMEiakG4akLGakQaakLGLQMCakScakQaakLQakQaR0akSSUUakQuakFKE2akC0akFKakLGakKeakLGKAKe"},
		{"map":"76757777777/g57g177777/614b4111a17/6117111317/33666666f74/3666466666/3123133313f/422333311f/12554475763/4557S41673/55513267334","nc":7,"press":0,"shots":60,"s3":43,"s2":52,"sol":"akQuakN6RgakPUakRgakGGakRCRWakVkakTiakUoakB4akTsTiRWPoakVkHgDIMgakL4akN6akLkMqakKoDIakNSakMgakH-VuB4GuHWC0akImakJE"},
		{"map":"34444522311/212535211P/1415155P333/42P51PP13P/P3P53551123/5155553133/2P151424533/1335154521/113354P5254","nc":5,"press":0,"shots":40,"s3":28,"s2":34,"sol":"akGuISH0akGkakImakGQakFoGkQ4GkakGGakW0W0UUakKyQQakDmPeGGI6N6J2Ke"},
		{"map":"51425514666/3224434566/42544556661/2314523631/64445166316/455566P113/345563P4622/5556211236/53661113313","nc":6,"press":13,"shots":59,"s3":42,"s2":51,"sol":"akJsakFKakN6akNcakCWakOONSakPAakQuN6akSwakPKakR0PyQGRgakPeakPeakMqQuakNmakPKakM-akLaJsakKeakKyakLQJiakFyakKUakHWakGGJOKK"},
		{"map":"57721242343/5c7d146424/752bb111331/222511P331/2111452111e/1da5553364/66345551P17/52471115e5/14Paa457777/1333152772/336a55432eb","nc":7,"press":0,"shots":61,"s3":44,"s2":53,"sol":"UeakDIakQuakISHqakWqakMWakB4akTYakRCPoOYakQQQGakPKakRWakPUakHCI6akMCJ2IwJiakHMakISakQkakRCakPKakSSakJiGuE2KKakDcakGQEsL4"},
		{"map":"73664117473/S345311177/53355513475/35S411S6SS/333S5574S57/3615515S77/6S35P1S4675/3333166177/3735S434767/3755116S77/31537317373","nc":6,"press":0,"shots":63,"s3":45,"s2":54,"sol":"V4akDIakUoakOEakISakEiakNcakOsakMqakLQLkakGkakEOakEEakC0akH-akG4akPyakS6akTsakLaakLkakMMFoakFoakH0GuakGuakWMJOakISMqN6DcE2KAakKeFK"},
		{"map":"45374211212/777272211d/77237225b24/g235225dP5/441535e55eg/235225d357/c11212251a4/327a374423/1542b777142","nc":6,"press":13,"shots":64,"s3":46,"s2":55,"sol":"GuakQ4akLkakNSNICgVaakEiakHqakJYH-akVuakVuR0akQGS6akQuakHqakS6akISHgakQaRWQuakEOMqM-akM-GQakG4akRgEEakKKakISakMCakTiJOGuHM"},
		{"map":"74762233111/777b2333S1/b41f665P777/S5P3645577/664P33a1462/beP53Pa13d/376e5577724/4ffS537762/5231111S667/331714d446/1Pa7gSb2335","nc":7,"press":0,"shots":70,"s3":50,"s2":61,"sol":"akEiakF8QuakEiN6RgakHgD6akGGEYakEEakEiakJYakQkRWP8RMRqakH-akIwJEakM-J2akNIakOiOYakKeakGkSwSSPKIwakRCLGakLkKyPySSJENSI6H-Im"},
		{"map":"44667717723/2P7333P313/61363122334/37P3462334/733612P3446/3362234466/12333344267/PP37744667/22333666771/3637336133/334PP277112","nc":6,"press":0,"shots":49,"s3":35,"s2":42,"sol":"OEakRCPKakR0LGHqH-akVQRCakKUakT2QaakFoGGGaPKIIQaakPKakH-akRgakGkakM-akC0CgImPyakFKakN6"},
		{"map":"66277666677/d667664f6g/44f66444d66/5446d45646/554d4555544/555g554554/22555322255/37252b3225/33222333322/7332337332/773337777c3","nc":6,"press":0,"shots":48,"s3":34,"s2":41,"sol":"DIEYUeakGGF8akGaO2akFKOEakMgF8O2FeakGGakOEakMgakO2akOEF8akGaFeakIIakN6akH-MqImLGFK"},
		{"map":"12146555335/4555565555/226365675S7/11S3663553/6512766253S/4S43654516/1114S534515/754463457S/127S4647577/517344S7S2/11436711551","nc":7,"press":0,"shots":54,"s3":38,"s2":46,"sol":"DIGGHgOEakRCakHqakJ2EEFoakHCakO2CMakH0I6SmakLkCgakNSHWDIakSmakTiHCKoakISJ2akCqI6J2N6KeJE"},
		{"map":"52244455563/222d445553/27344655233/443357325S/S465S733466/4265323S46/5573g26f577/557c34625S/2g234S66377/7326667232/634f6577f22","nc":6,"press":0,"shots":58,"s3":42,"s2":50,"sol":"akDIakISKKakHqakUeakGuakOEakHqHCCMakPeakFeakGkakUoakHWGuakGuGkU8GQakUUakFeGkakN6DmakD6J2KeakEOEsFKN6LGJ2Ke"},
		{"map":"33314144223/3222512423/22321122342/25221125P2/5P1P2534215/5333113335/43PP3123544/4253154354/55331155141","nc":5,"press":0,"shots":37,"s3":26,"s2":31,"sol":"akJsakLuMgSSSmakG4HMGuakFyakFoakHWakSwakJ2QQakPAR0PyRCN6akBkH-"},
		{"map":"61144444116/4P14441116/65244242113/2214255652/7327P537277/5275133575/55453374675/3553544353/533P4411764","nc":7,"press":13,"shots":54,"s3":38,"s2":46,"sol":"NmakOYakNcakJYakNmNIakOONIT2akOOakScakMCOiakK8akMgM-akGuPAakDSakEYakEOakFoakJ2akQGakDwKKakPeakVkakEYB4JOKK"},
		{"map":"33435114566/65755e44P6/3335e56736P/dc46gP5gg1/d4cd6f77711/44d6661771/67g16133356/P773114335/77761133P55/3P35P514df/3c45f5f4416","nc":6,"press":0,"shots":60,"s3":43,"s2":52,"sol":"QuakOEakKeakRWEiakCWFyakFKRWakF8SwEsakFUUAakQGakPeakDcG4GGakGQGuakHgakDSakFyakFKH0F8akNwakImakGaakEEN6akImakPeakLaakII"},
		{"map":"55522226556/556S772SP6/7P277271225/2257S17625/21771117722/1S7P115721/22767677726/12S6P77127/5315S72P257/1511522S15/355S5775523","nc":6,"press":0,"shots":67,"s3":48,"s2":58,"sol":"OEKeakMqakDIakPKakLGakEYakF8akHqakMgakLGDcDwEiakEEKoakHqKKLaKKakGkakHqakGuJELaakLQDwDmDcKoCWakDmNSakUAJOFKMWakPURCFeB4"},
		{"map":"36152471266/6222672241/1e66g212226/125c3P2b16/2c44331P442/b413512146/e417gP15235/2553653335/46751721356","nc":7,"press":13,"shots":66,"s3":47,"s2":57,"sol":"NmLQakOYO2akQuakPKakQGakP8RCakTOFKakGkGaEOakV4akVkV4akUKakFUakScakP8akP8akV4IcScakO2NmJEOOC0akK8B4B4akGQakKUakKAHWLuJOJ2"},
		{"map":"33332333333/3333SSc3S3/c451d444443/14de444743/6d113131134/621a111134/25S7f1P6441/S77S6P6141/S722255411f/72b31541c6/23334f1a75S","nc":7,"press":0,"shots":66,"s3":47,"s2":57,"sol":"EiakCWakGaakEiakEYDSEiEsOEKeCMakDwakS6DwOYNcakKAakO2akRCakLkDwDmakNcakN6akRCOYakKoPeN6RCPeakH-akJEakMqakC-akKoakCCakLuHWH-"},
		{"map":"77777777777/7777377777/23253766777/PP44444444/42444444444/4P36777642/22222222222/2242222272/66774422522/4555555555/55555544555","nc":6,"press":0,"shots":52,"s3":37,"s2":45,"sol":"OEPUakRgQuakN6PURgakQuDIEYGkakJsF8K8akGaakGuakH-akJEK8MgI6akJEakH-H-FAI6akH-F8akGaImMM"},
		{"map":"53377562266/3715e432f6/c7g5522763d/73542b6644/7575b11f721/55226f4441/ee3b567d5e6/226f644113/2c66444a133/b66441c337/6642d14cc77","nc":7,"press":0,"shots":46,"s3":33,"s2":39,"sol":"akGGakB4OEKeakJiakJsakNSakCCakS6PyRMakOiP8akPoakKeakPyakPAakKKakEYakLaLQJ2NSFyKeakRqakB4"},
		{"map":"11141713161/3417131611/111715S67S1/7744444375/3S77777S733/3377777733/6651333S366/6633553366/576S5556655/556655S155/3455S555541","nc":6,"press":0,"shots":52,"s3":37,"s2":45,"sol":"EiOEakCWakV4akBuakRWF8IIakKoakKyakMWW-akHCakR0HWakEsakKUMMISakKyakB4akGuVkakOYFeakFyakNSakH-akImFKN6"},
		{"map":"33361256355/3113221656/33231464f55/c352236a5e/333S1a11655/15432266S3/44545226662/4625223555/3661S4564S5/3511636655/335114S36S3","nc":6,"press":0,"shots":53,"s3":38,"s2":46,"sol":"V4akS6akTOakDIakEYakUeTsakT2akDwakUAakUAakFeakJEakO2O2KUakMgakBaakJiImH-akHWakH-F8akTOLaGaakGaN6PeH-Im"},
		{"map":"22554351152/552442332P/55543135325/5433423335/44P35223335/413333P5P4/41332351445/1332243441/P3P25543343","nc":5,"press":0,"shots":37,"s3":26,"s2":31,"sol":"IIDwPUJsT2ScEOakK8akKUakLuEiakXIGQakKeakSSakG4akHWOYOEE2FK"},
		{"map":"54646341555/553464P166/64P65364222/2341116422/16611155664/6663154516/13P34424543/2325422231/11P55P66111","nc":6,"press":12,"shots":55,"s3":39,"s2":47,"sol":"akIIakKKLaKyQ4akDmGaakS6NmIwakEiakJsOsakIcakLGakMMakOsEiJYGkakJYCqOYakR-akLaE2akMMLaakLQH-akJiH-Ic"},
		{"map":"26447716172/322c71a12P/44221P23223/422a72b721/7g2222b3b6b/713b6bbcbg/a226bP2a247/4bg2443b71/622b122cb3a/d2b2b2b2b1/422b1d2227P","nc":6,"press":0,"shots":62,"s3":45,"s2":54,"sol":"akDIakISakEYakBaakDcakDIakJ2RWakO2akEYLaakGuIIakMCakOiKAImakHgFyRCSICWakPyP8akO2akO2akJ2akQGPKOOKeLGJ2KeE2PKRCB4"},
		{"map":"76611321317/2S312S2431/223132S2273/52S6225643/2516SS25722/655S544152/6655S2S1365/7665667264/746S1777766/P7767S4774/44747S44475","nc":7,"press":0,"shots":64,"s3":46,"s2":55,"sol":"LGHqO2akO2akOEPKakMqMgIIakHMH-akPAakPKakPAakP8akImakC0akFyakH-G4akG4akHWakJ2akDSakKeakPUakQQakI6PUakNwFeakNcakEOOOJ2akFAakLGE2FK"},
		{"map":"74117111354/447b1a4215/7771152753a/7714b2b453/171522734e1/152273321e/22577334237/b253334777/554c4177713","nc":6,"press":12,"shots":61,"s3":44,"s2":53,"sol":"T2ScakFKIIakJsakTiEOakF8akGQakGaakFeQGakPeakPyakHMakEiakHMBQakE2akEiFoakQkakPKP8akOYakEiMCakM-akO2akTiakQ4JOKKE2NSEOPK"},
		{"map":"45465633322/4d761P3322/4S2P6S335P6/P62331S2bg/66436a62477/f673452247/331225746P3/33P2277765/P3525S77c11/2b577f2a75/25d77611255","nc":7,"press":0,"shots":82,"s3":59,"s2":71,"sol":"DIakEYF8akBuakS6akQ4akTOB4akCWDIUeakEYEiEiakEEakGGLkM0akEYDIWWakV4akGGakJsKKKyakTEakKKFKEiakM-akPeakLQakQ4akISakBQakKKImakImakGuGuRqakQaQaQ4GuHWH-akFULuHW"},
		{"map":"16522322224/5P22227222/62335333336/22P1333322/3223744532P/23345P43P2/5231414332P/2333342321/17P533333P4/2552224224/62522222226","nc":7,"press":0,"shots":47,"s3":34,"s2":40,"sol":"ISakBaJsLkakR-akRCK8akLGakDIakNcakKeakMCakOOakOsakNwakOYakOsPKakTiakLQUUakFKLuakHWKeLGJ2Ke"},
		{"map":"65562222556/65522b75a6/6511b222554/65522b2516/1141g22b411/7711722117/771752e616g/b772255776/522455662b5/5224266555/f555f46d556","nc":6,"press":0,"shots":50,"s3":36,"s2":43,"sol":"DIakEYakF8akIIUeakLQakDwakF8akTETiUyUUakTEakDIakUKakCMakUeJ2akSmRqakScUeCMakUAakEOEYakEiakPyH-Im"},
		{"map":"52112267122/111111SS26/15565157551/5465555652/55665556655/S6666S6655/55555555554/1552115552/5111111S111/S21212S1S2/7552242S267","nc":6,"press":0,"shots":47,"s3":34,"s2":40,"sol":"akDICqakDwakB4akOEakV4akS6akGGGQKKEiakR0akPKRqE2NmOOakJOakHWakF8akPeakKeB4akGaakRCakLGJ2Ke"},
		{"map":"33311111233/S11S571a14/3135555511c/11554455a1/11eS4145511/1S53464511/175e54555a1/711e5551a1/63111511133/33S1111233/7333333c337","nc":7,"press":0,"shots":55,"s3":39,"s2":47,"sol":"akDIakEYF8akIIEsFKakGGEEFAFKEEakGGPAakGkakOYCCakBaakUAISH-HqQGakGkakH-HqH-TsakS6akGGLGakPKN6B4"},
		{"map":"55222314555/5523141252/55231412525/5313144255/42154232414/4315123P43/441P15P1P12/4534321141/53343151P32","nc":5,"press":0,"shots":40,"s3":28,"s2":34,"sol":"akFKakT2akScakGuakEOakEOJ2akRWakJ2akPUEsEsC-akTiakE2akM-akMWNIakVGakM-akFoB4Im"},
		{"map":"57771575315/57P5775716/46554356353/377P545675/311P5366717/316656P616/61733354515/1415374565/3475P566731","nc":6,"press":12,"shots":54,"s3":39,"s2":47,"sol":"IISSakJsakQ4akSmakKoHqakHqEEakFoakFeakEiakImakTsLuHqakLGakUUakFoakEiakEEE2akHCakHqC0akRCakQQPeO2QkPeE2NS"},
		{"map":"44777663612/672de61da4/57545661247/7P66e65244/6fg7e6613dP/65645f5d44/36e65bc54d4/c4665f57d4/f2565f64744/1ba6544e74/b255517gef3","nc":7,"press":0,"shots":60,"s3":44,"s2":52,"sol":"OEakRWakMgLaGQakV4akEiakCWakBaNmPoP8akGQakUeakRCakVkGGFKakTOakUKakPoVaakLuHCQQakOOQQPyQaakM-akScPAakKeakPeakRCFeakB4"},
		{"map":"77722475566/7325335577/72S755S6634/2234256645/436PS563445/S325664SS7/53552644772/S4665S4377/5524447PSPP/5262677S2P/66444S222S3","nc":6,"press":0,"shots":62,"s3":45,"s2":54,"sol":"GGakB4GQHqV4akEEakJsakCWC0CgUoakH-akJ2CgCgakCgUAUeakJiakPAQGakUoJOakOEPAakRqO2akDcTERqakDINmDmakOiakSwakC0GaLu"},
		{"map":"76254441755/f5g2612774/22Pd11575d6/5P2PP165e2/44556665462/451P7a5764/f174152b214/112556f522/15g56654451","nc":6,"press":12,"shots":63,"s3":46,"s2":55,"sol":"GuakEiakPUP8NcakP8akGuakN6akJOakPAakOsRqakFUR-MqakEsakScOOakM-akJYakO2akN6akQuakLuakTsakMqMgNmakImGaHMakHMakHMKyakOOakJiI6JEJ2"},
		{"map":"65677245513/a6ggS255P3/566S72PS732/267P255c43/f62P3425546/67S722e333/fS677S25532/654Pd23533/6667732SP33/f672b25412/6SS772S56P3","nc":7,"press":0,"shots":66,"s3":48,"s2":57,"sol":"akDIakEYV4akDcakS6akLGOYakRgC0akOYakWMV4akPeakQkakSwS6N6UeN6akRqakS6PoakSSQ4akSSakMgUKakKKakUyakOiakOiakGGakKyakLQJsJYakHWGaKAakKeLu"},
		{"map":"44116715334/411P777337/14677777774/17377775P1/16744444441/6544344441/54444444446/5537777166/337577776P5/3774141665/77431416553","nc":6,"press":0,"shots":44,"s3":32,"s2":38,"sol":"akS6DIGGIIakUoSIakVkakEEEOakTsKoLkPyQ4akKoB4FeGQakLaFyFeHWE2FKGaLu"},
		{"map":"22244433222/222d433c22/45511a77555/55e317775e/14433322444/d4d7322244/311777551a1/11a275555a/7337b247333/35352d4433/b7755e1a7ge","nc":6,"press":0,"shots":51,"s3":37,"s2":44,"sol":"UeWqakTOakGGJYVQMgakJiP8RWakN6OYGuH0akFUakImOYSmakWqLGakUAakNcakE2HWakGGakGuF8akHWakFeFoII"},
		{"map":"66742233114/1S5S553125/165554S1445/555521143S/2555214455S/5121776655/3S554S55667/5575355357/11555566772/3S5552S572/4453667526S","nc":7,"press":0,"shots":50,"s3":36,"s2":43,"sol":"ISakKUJEakMqakB4EEEiakDSakJ2JsakFUakJsFoakDSakISFUEOF8akEYakCgakKKNSD6QaEYakE2akFKLGKyC0"},
		{"map":"55666555546/45S655351f/S35553333e3/13554117c5/11373161f73/7S41111113/S7111777711/4771736471/447774S6437/744741641g/a7744S37645","nc":6,"press":0,"shots":51,"s3":37,"s2":44,"sol":"akS6akV4akWMakDIakQ4TOS6EYakVkTiakTiakF8akDIT2U8akTEakTOakM-HWQQakNSImFUakDmakQQEOakR0EOakN6FKN6"},
		{"map":"45551155555/3455P1P555/4421P122252/3P21P15552/42241441441/2P32213553/45451122554/2514114554/545141425PP","nc":5,"press":0,"shots":39,"s3":28,"s2":33,"sol":"SSakLkakQ4MgakU8akIIM-QQakJEakI6akH-akLkakLkakLQK8akFKW0akWgakKKDmakGaKAakKe"},
		{"map":"64422311135/P442221145/44622611515/225113P57P/22611355266/2261175541/22356766236/6155346623/11755465133","nc":7,"press":12,"shots":57,"s3":41,"s2":49,"sol":"akIIakNmakOYakGuakNmakSSPAakUeJ2akKKM-akJYMqakOEUeOOakG4akOsakNSakLGakHqLuakLaakEOC-akD6akRqakJOakDmakGuD6akPUakKKRCakBQ"},
		{"map":"66414433771/6P11dd1Pa6/P16171116a6/a667441661/b11114a171P/b3a746111d/3c611d6f642/3ff6d4616b/776664666b3/g661d46663/11664d223P7","nc":6,"press":0,"shots":57,"s3":41,"s2":49,"sol":"QuakN6V4akUoPURgU8akUeakEiakCCakL4H-akUeakCCakMWF8akGuGGakMCF8LaakKeLkakGuakLkakOiakQ4SSOYPKakLQakLaakPKakC0B4"},
		{"map":"22113113526/112P736322/1623353P12P/S211333255/S7531366637/1572161231/62723616S35/3115322713/2363P261335/S552P66112/3225S522275","nc":6,"press":0,"shots":61,"s3":45,"s2":53,"sol":"akLGakHqMgDIKoakHgGkBaakKoakGGakNcakF8V4akC0akNSakC0OEOsO2GGakFAakUeGaPoakE2akNmakLQakKeakGGDmakD6HWH-P8PKPeFKG4"},
		{"map":"76654211124/666554b716/6g62e7611ad/1114412223/175441d2413/a1154P2221/1PP7P3P1c66/222772777f/P22752677f6","nc":7,"press":12,"shots":64,"s3":47,"s2":56,"sol":"FKGkHqGkakLkakPUakHqakE2akN6akNSakEiakNIakRWakPAPoTOakPKRMT2akPyakQkO2akHgakO2HgakOONmakSIOiakIwHWO2O2akFeakEYakEiFyakGaJEJ2"},
		{"map":"33766662333/36665b66P3/36f7P775465/6fS7a17Pd6/63Pea117764/S6Pf151766/66777177766/SP67S776Pf/3P22SfS6f37/c164673S33/43333333756","nc":7,"press":0,"shots":69,"s3":50,"s2":60,"sol":"DIGGakDwV4akS6akQ4TOC0akEYF8akIIakFAakFAH-akRCakOsPoakCqO2akMWakGQakEiakPoUeakEYakScQGakIwRWFoakSSakTOakR0akI6FKakRMakFUakLkRCakJ2PeImJE"},
		{"map":"45422654566/4442625642/44422275566/5556666141/P5556677711/556666P771/7714P744422/7711111445/77P11244226/4442215556/7442P25556P","nc":6,"press":0,"shots":45,"s3":33,"s2":39,"sol":"DIakISakFeakJsHqakLQakFeDSakUeakC0akE2akMMakKAakKyPUakQ4Q4QaakNwPUakSmPeOYakRCakPeKeJE"},
		{"map":"22222222122/522222222b/76661646162/366f66666b/55333113326/57333c5356/77155ee56f3/g1155b5663/ad427776575/64427e6135/4422313355g","nc":7,"press":0,"shots":52,"s3":38,"s2":45,"sol":"S6akWWakEiakPUakRgakVQakGQHqHqDcakUeakPUakRgC-DSakNmCgakLGISJOakJEakJEJsH-IwakTiakKoakGQakHMKAN6B4"},
		{"map":"12111111111/S11S11S116/61237355111/6666666SS6/16761666665/666S511S63/33333333755/33333333S1/55116633233/225222222S/272222S6221","nc":6,"press":0,"shots":51,"s3":37,"s2":44,"sol":"DIEYakF8akIIV4akUoakEYakFKGGFAF8GuakH-LaakE2akMCakRCPASIakMMakNIakLaakHCFKLQGuNmakKeakLGKAKe"},
		{"map":"43233665577/433b665577/43462S47772/3666556722/366S4277S24/f755772444/665427S2444/3547722443/63742S74433/e777b433S6/772224463S6","nc":6,"press":0,"shots":55,"s3":40,"s2":48,"sol":"ISLQakDIakEEakNmakHqakI6I6FUakFKakHCakPAakCCakV4GGGkGGakGGG4FoGGakGGakNcPUIwakIcGGGGakEiFKFeakPeImJE"},
		{"map":"33323135133/3233353354/11222522211/1132222P1P/5P112111155/5211111155/445P54455P4/4453445544/22444144422","nc":5,"press":0,"shots":38,"s3":27,"s2":32,"sol":"akFKGkF8akGaMgNIFUHCH0Q4HWR0RCakH-EiakImakPUakSSakH-akImNSOE"},
		{"map":"46552631363/554316P242/51363143344/5433642263/55433612242/4251665244/1453P663255/2136662216/52613365243","nc":6,"press":12,"shots":57,"s3":41,"s2":49,"sol":"akJsakK8akFKGGakOOFeakGGakMCakLQEOakNmakL4NcakC-O2akNcOEMMOiakJ2akPAakPeO2NSakCMakOsEYPePKKKKyGuakHWJOKK"},
		{"map":"43224466557/4767f37f5g/d237f7gd367/6e767g5737/47272334773/PP27357373/327c3675644/4637777667/eb77g376572/5373b67d42/3743434522e","nc":6,"press":0,"shots":61,"s3":45,"s2":53,"sol":"S6akWWakVuakRgISakUeakBaakISOiRCRMQaakKKakHgakR0ScSIakMqJiakO2akNwakG4akQkakMqM-akJOKyakHgakKUKUKKakLaakJsakB4akCgKeakGaJE"},
		{"map":"11112725555/71S6622275/672S7654121/3336144471/76623255133/6744S55533/2474P311666/73S5P51162/42255535737/6251S33377/642P116S122","nc":7,"press":0,"shots":57,"s3":41,"s2":49,"sol":"akISakLQakUeV4akH-akVGRWakT2UeakHCakOYakUKakOOPAQGakOYakOOOOakLGakKUakIwakHgakGaakHMakSIakS6akTiakTEakFyakISIwDIakRqHWH-"},
		{"map":"33747755473/d457715271/5P221535253/1271222222/P4532223244/4b5775d14b/2222422ga17/52257c22e7/17224a23145","nc":6,"press":12,"shots":64,"s3":47,"s2":56,"sol":"JsQ4T2akS6akTiPUakDSKoJsakKoakVQE2CqakDmImakDcakEsMMLkJOVuakPUKoB4JsakIwQQakD6LuMqCgakISakQ4akQQLuO2EiE2HqII"},
		{"map":"22311244111/d57122d271/S4S22134b22/S442f4344e/34544P36514/533335736d/553331555P3/7551255S43/77e53657755/5775376775/6fS7P662677","nc":7,"press":0,"shots":65,"s3":48,"s2":57,"sol":"akGGQuN6JsakRgakGGakF8akPoakGaakGuakP8HWGGLkakEOakRCakGQGaF8akFAakRCFoLuakMqNSM-akFKakRqakN6akDcakLQMgNSIwakLaC0akKyJ2akLuImJE"},
		{"map":"62222117733/P24P317733/4P411745355/2517723355/1P111335557/1177335166/747575566P6/7733526P22/13355662244/3754622244/35161624451","nc":7,"press":0,"shots":45,"s3":33,"s2":39,"sol":"LGRgQaQaakGGakB4akHgakDIakR0akRMU8akGQQGakMqakRCakPyMqPeakKKakGkJ2DcakFeN6akO2KeG4"},
		{"map":"33555731177/3355654111/33714611374/5571a7751f/e5611c7756c/55f153175f/55d771fd134/1147751f6e/a33775f674d/47cf614473/g5566441633","nc":6,"press":0,"shots":46,"s3":34,"s2":40,"sol":"GGakJsakOsQkOYakNSakNcakPyakH-akLuFAGQEiLuakMgakMWakOiM-akUyUoakKKImDwNmDmLuHWFK"},
		{"map":"67477775774/1S77277777/5166566S272/6575662677/1766555651S/4757565677/2S665556662/576666S667/27666166672/774777776S/166757776S4","nc":6,"press":0,"shots":48,"s3":35,"s2":41,"sol":"ISBaakJsakJ2akPKDIakL4EYMgM-H-QQakPKakJOakLGakLuakMqakUAakKUakIwakImakIwakImLGKyE2PKRCB4"},
		{"map":"67733323776/6773333725/477c3533736/S773333Sb1/554e2711455/4552212542/22e21133522/2221133521/3a113c77113/111c377aa3/33334S6f337","nc":7,"press":0,"shots":55,"s3":40,"s2":48,"sol":"akISakBaakV4akOEakJ2akUoakISDIEYakFUEECWakKKakCqakDSakEYakDIDmDSakLaakHMakQQakGuakFeakPUakQ4akKAQQEOEiGaakLuE2FK"},
		{"map":"21414444424/41PP441113/P2111431111/1322312321/P212P312234/1131211221/41111411P14/4544454444/244P31343P3","nc":5,"press":0,"shots":40,"s3":29,"s2":34,"sol":"NmakQ4akPoOYakFKakNmakGkMgakD6akM-EsM-MCakMMakUUH-akPKPyakEiakPoH-J2KeakEs"},
		{"map":"42367766747/6676657246/24P32777762/4423344566/44754542356/6376645644/33377443462/5672726662/22326644566","nc":6,"press":12,"shots":55,"s3":40,"s2":48,"sol":"Q4akGuakPUakJsakRWakEiakUUHqDcakU8akM-akRgNSakQkCgakPoCqHMNSOiakC0akJ2JOakC0ImakUeJsH-ISakH-akHWakIIJOKK"},
		{"map":"75474555117/5641g5b5g1/67P12511573/76ac2P6Pg1/117271c1c46/16e31gf144/1a7P51fPPc5/3P2P6aP434/446e54f55b5/336e747452/4d675771gP1","nc":7,"press":0,"shots":67,"s3":49,"s2":58,"sol":"akEiakLGMqakO2akFyMgakDcakMqRCPyMqakO2MgNSakPKakP8QaakSmSSakPAN6akB4akTiakUeK8TsakTOCgMCakTsBkK8akK8akH-akKeISUUakKUakCgIcE2FK"},
		{"map":"11117512115/61S111111S/76621677514/6744S744S4/7742S266SS6/2567676411/57S72S7266S/S21527P121/S2155547112/214415S216/722476SS45S","nc":6,"press":0,"shots":59,"s3":43,"s2":51,"sol":"akDICqHqC0HqGaS6akC0akV4akQ4akHqakJOB4akHqEiakTOUoUUakFKTsakDSHCakUUakUKakOEakN6OOakNIakHWakH-M-akE2akNSBQFAakPKGa"},
		{"map":"66557631343/a5c747e446/51573774364/5576364361/77113g6c16e/7354c73663/153P5146P66/1677676556/44c3f65777a","nc":6,"press":12,"shots":58,"s3":42,"s2":50,"sol":"IIakDwFAakPUakH-akJEJOJYJOJEakP8akHMGGakO2akHgLaDcakE2akGGakHgLaakDcImakMgDwakR0akFeakEEM-C-M-akN6PKRCFyGG"},
		{"map":"47765333524/76f3335524/4f6SS553Sb5/31S3667514/63335P2P4S1/S3P522d641/33552444717/5522344117/55224d476PP/4S244P1776/2c4d114b746","nc":7,"press":0,"shots":66,"s3":49,"s2":58,"sol":"V4LGHqUeakTEKUakMgakKoJOKAUAVGUyakIIakQGakR0H-akIwHWJsNcOiLGakIIakLkakIIakJOakMMakISakOEMCakKoH0akFUFUakMqJ2O2akBkakHWJ2Ke"}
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

/* MES Bubble Burst page (mes.fm/bubble-burst; mes.fm/dyeburst until 2026-12-30, called MES Dyeburst until 2026-12-23; the API, the ids, storage keys and Hive id keep that name). Rules: lib.js (window.MESDye). Levels: levels.js (window.MESDyeLevels, written by make-levels.js).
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
	var API = "/api/dyeburst", IMG = "/bubble-burst/img/", SITE = "https://mes.fm/bubble-burst";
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
			var s = g.n <= L.s3 ? 3 : g.n <= L.s2 ? 2 : 1, was = S.stars[run.level] || 0, more = run.level < LV.length, gift = STAR * Math.max(0, s - was) + (!was && run.level % 10 === 0 ? TENTH : 0);
			if (gift) { S.purse += gift; g.coins = S.purse; S.st.coins += gift; }
			S.stars[run.level] = Math.max(was, s); if (!S.best[run.level] || g.n < S.best[run.level]) S.best[run.level] = g.n;
			if (more) S.lvl = run.level + 1;
			snd("win"); if (!S.calm) for (var i = 0; i < 5; i++) burstAt(4 + i * 3.5, 6 + (i % 2) * 4, 1 + i, 16);
			ov('<div class="db-stars" role="img" aria-label="' + plural(s, "star") + '">' + "★★★".slice(0, s) + "<i>" + "★★★".slice(s) + "</i></div><h3>Level " + run.level + ' done</h3><div class="db-res"><span><b>' + num(g.sc) + "</b> points</span><span><b>" + g.n + "</b> of " + g.lim + " shots</span></div>" +
				(gift ? '<p class="db-gift">＋' + gift + " coins" + " for " + (s > was ? plural(s - was, "new star") : "") + (!was && run.level % 10 === 0 ? " and level " + run.level : "") + "</p>" : "") + (s < 3 ? '<p class="s">Three stars: ' + L.s3 + " shots or fewer.</p>" : "") + (more ? "" : "<p>You have cleared the last level. Well played!</p>") + '<div class="db-bs">' + (more ? btn("next", "Next level ▶︎", 1) : "") + btn("retry", "↺ Again", !more) + btn("menu", "☰ Levels") + shareBtn() + "</div>");
		} else if (run.md === "l") {
			snd("lose");
			ov("<h3>" + (g.over === "shots" ? "Out of bubbles" : "The bubbles reached the line") + "</h3><p>" + plural(D.left(g), "coloured bubble") + " left. You have " + plural(g.coins, "coin") + '.</p><div class="db-bs">' +
				(g.over === "shots" && g.coins >= D.COST.more ? btn("more", "＋5 bubbles (" + D.COST.more + " coins)", 1) : "") + (g.over === "shots" && g.coins >= D.COST.more10 ? btn("more10", "＋10 bubbles (" + D.COST.more10 + " coins)", 1) : "") + (undo ? btn("undo", "Undo (" + D.COST.undo + " coins)") : "") + btn("retry", "↺ Try again", !(g.over === "shots" && g.coins >= D.COST.more)) + btn("demo", "Show me") + btn("menu", "☰ Levels") + "</div>");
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
			game: "dyeburst", name: "MES Bubble Burst", accent: "#7a3df0", icon: "/bubble-burst/img/logo.png", tag: "bubbleburst",
			url: "https://mes.fm/bubble-burst?" + (lv ? "level=" + run.level : "m=" + run.md),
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
	/* 250 levels are shown fifty at a time; "s" = the finished ones that still miss a star */
	var CH = 50, chap = 0, STAR = 5, TENTH = 30;
	function firstOpen() { for (var i = 1; i <= LV.length; i++) if (!S.stars[i]) return i; return LV.length; }
	function menu(keep) {
		keep = keep === 1; if (!keep) chap = Math.floor(((run.md === "l" ? run.level : firstOpen()) - 1) / CH);
		var go = firstOpen(), list = [], n = 0, i; for (i = 1; i <= LV.length; i++) n += S.stars[i] || 0;
		var h = "<h3>MES Bubble Burst</h3><div class=\"db-modes\">" +
			'<button type="button" data-o="d">Daily board<small>' + (S.days[today()] ? "Your best today: " + num(S.days[today()]) : "50 shots, same for everyone") + "</small></button>" +
			'<button type="button" data-o="e">∞ Endless<small>' + (S.top[0] ? "Best: " + num(S.top[0].sc) : "How long can you last?") + "</small></button>" +
			'<button type="button" data-o="z">Relax<small>No limits</small></button><button type="button" data-o="look">Bubble look<small>Paper, hearts, blocks, neon...</small></button></div>' +
			'<p style="display:flex;justify-content:space-between;margin:.2em 0 .5em"><b>Levels</b><span>★ ' + n + " / " + LV.length * 3 + "</span></p>" + (S.stars[go] || run.md === "l" && run.level === go ? "" : '<div class="db-bs">' + btn("goon", "▶︎ Go on with level " + go, 1) + "</div>") + '<div class="db-chs" role="group" aria-label="Which levels">';
		for (i = 0; i * CH < LV.length; i++) h += '<button type="button" class="db-ch" data-o="ch:' + i + '" aria-pressed="' + (chap === i) + '">' + (i * CH + 1) + "–" + Math.min(LV.length, (i + 1) * CH) + "</button>";
		h += '<button type="button" class="db-ch" data-o="ch:s" aria-pressed="' + (chap === "s") + '">Stars to win</button></div><div class="db-lvs">';
		for (i = 1; i <= LV.length; i++) if (chap === "s" ? S.stars[i] && S.stars[i] < 3 : Math.floor((i - 1) / CH) === chap) list.push(i);
		if (!list.length) h += '<p style="grid-column:1/-1;margin:.3em 0">' + (n ? "Three stars on every level you have finished. Well played!" : "Finish a level first.") + "</p>";
		list.forEach(function (i) { h += '<button type="button" class="db-lv' + (run.md === "l" && i === run.level ? " now" : "") + '" data-l="' + i + '"' + (open(i) ? "" : ' aria-disabled="true"') + ' aria-label="Level ' + i + (S.stars[i] ? ", " + plural(S.stars[i], "star") : open(i) ? "" : ", locked") + '">' + i + "<i>" + (S.stars[i] ? "★★★".slice(0, S.stars[i]) : open(i) ? "" : "🔒") + "</i></button>"; });
		h += '</div><div class="db-bs">' + btn("retry", "↺ Restart") + (run.md === "l" ? btn("demo", "Show me level " + run.level) : "") + btn("snd", S.snd ? "Sound: on" : "Sound: off") + btn("sym", S.sym ? "◆ Signs on" : "◇ Signs off") + btn("look", "Bubble look") + btn("any", S.any ? "Any level: on" : "Any level: off") + btn("full", S.full ? "Whole aim line: on" : "Whole aim line: off") + btn("calm", S.calm ? "Less movement: on" : "Less movement: off") + btn("lb", "Leaderboard") + btn("stats", "Statistics") + btn("how", "How to play") + (window.MESDyeAbout ? btn("about", "About") : "") + "</div>";
		ov(h, 1); if (keep) { var pr = ovEl.querySelector('.db-ch[aria-pressed="true"]'); if (pr) pr.focus({ preventScroll: true }); ovEl.scrollTop = Math.max(0, ovEl.querySelector(".db-chs").offsetTop - 60); return; }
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
		else if (o === "more10") doAct(A.more10);
		else if (o === "goon") start("l", { level: firstOpen() });
		else if (/^ch:/.test(o)) { chap = o.slice(3) === "s" ? "s" : +o.slice(3); menu(1); }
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
		$("db-hname").textContent = name; $("db-hsub").textContent = sub; $("db-hsub").classList.toggle("low", !!(g.lim && !run.demo && !g.over && g.lim - g.n <= 5)); $("db-hscore").textContent = num(g.sc);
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
