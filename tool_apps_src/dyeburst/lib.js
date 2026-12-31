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
