/* MES Dyeburst (mes.fm/dyeburst): the rules, with no page code. window.MESDye / module.exports.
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
	/* what coins buy (coins are only ever earned by popping bubbles) */
	var COST = { dye: 10, brush: 12, bucket: 30, rainbow: 25, bomb: 35, fire: 50, aim: 15, undo: 20, hint: 10, more: 40 };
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
			k = u < 26 && c && colOf(row[c - 1]) ? colOf(row[c - 1]) : u < 46 && colOf(above) ? colOf(above) : v;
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
			for (var i = 0; i < (md === "z" ? 6 : 7); i++) push(g, newRow(g));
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
		if (!L) want = 6;
		else if (g.md === "e") {
			if (g.miss >= Math.max(2, 5 - Math.floor(g.n / 45))) { want = 1; g.miss = 0; }
			if (g.n % Math.max(3, 9 - Math.floor(g.n / 35)) === 0) want++;
		} else if (g.md === "d") { if (g.n % 6 === 0) want = 1; }
		if (g.md !== "z" || !L) while (want + lowest(g) + 1 < (g.md === "z" ? 6 : 5)) want++;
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
		var r = { v: 1, md: g.md, s: g.seed, sc: g.sc, n: g.n, a: encode(list) };
		if (g.md === "d") r.d = date;
		return r;
	}
	/* -> {ok, board, sc, n} | {ok: false, err} */
	function verify(r) {
		function no(e) { return { ok: false, err: e }; }
		if (!r || typeof r !== "object" || r.v !== 1) return no("Unknown record.");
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
		for (a = 0; a <= AMAX; a += step) { var c = trace(g, a).cell; if (c !== last) { close(a - step); last = c; a0 = a; } }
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

	var D = { COLS: COLS, ROWS: ROWS, DEAD: DEAD, H: H, W: W, N: N, SX: SX, SY: SY, STONE: STONE, PURSE: PURSE, STEEL: STEEL, ICE: ICE, RAINBOW: RAINBOW, BOMB: BOMB, FIRE: FIRE, MID: MID, AMAX: AMAX,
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
		{"map":"22422222222/2222224222/44444444444/4444443224","nc":3,"press":0,"shots":15,"s3":10,"s2":12,"sol":"NcakE2akN6ImImJE"},
		{"map":"44115114455/4455414455/44455154455/4455414444","nc":3,"press":0,"shots":15,"s3":10,"s2":12,"sol":"MgakJsakFKLaEiA8"},
		{"map":"43444455443/.54544544/..5455535/...5544/....335/....34","nc":3,"press":0,"shots":16,"s3":11,"s2":13,"sol":"QQakGuI6ImIcE2FK"},
		{"map":"13511113511/1531113351/13531113511/3155335513/33153335133","nc":3,"press":0,"shots":16,"s3":11,"s2":13,"sol":"akOEOYakPUakRqJ2CgKA"},
		{"map":"43311111134/P133113344/.4433133P4/.1P433441/...44344/....44","nc":3,"press":0,"shots":16,"s3":11,"s2":13,"sol":"akRCakSmakPyRCJ2akPeKe"},
		{"map":"..1451141/.44511114/14514411541/1454115511/..1451541/...5444/....111","nc":3,"press":0,"shots":20,"s3":13,"s2":16,"sol":"akHMFyakGaF8MqImakLGRCB4"},
		{"map":"33315553315/3115553311/31155331115/3135331155/155P331155P","nc":3,"press":0,"shots":18,"s3":12,"s2":15,"sol":"J2K8akKoIwakLaakE2E2FK"},
		{"map":"32332333323/.11111111/.311222111/1111232111/.221223112/..113311/....113/....33","nc":3,"press":0,"shots":19,"s3":13,"s2":16,"sol":"GaH-PKOOakEsKeakHMJ2Ke"},
		{"map":"33142243311/3342444311/33112243311/3312244311/33112243311/3314244311","nc":4,"press":0,"shots":19,"s3":13,"s2":16,"sol":"QGMgakKKakFeakKyakHCIIQaII"},
		{"map":"15533333551/15P3433551/15533333551/441....144/334.....433/533....335/553.....355","nc":4,"press":0,"shots":19,"s3":13,"s2":16,"sol":"EOPyPyLQMMakRCakCMISLG"},
		{"map":"44444444444/55545555P5/22242222222/3333333333/444444444P4/555PP5P555","nc":4,"press":0,"shots":21,"s3":14,"s2":17,"sol":"HCH0O2akQaakSwQaLQPUakISakMW"},
		{"map":"25511311553/2211111355/55112221155/3552322125/55112223155/3513311155/23551155131","nc":4,"press":0,"shots":22,"s3":15,"s2":18,"sol":"H-akImRCPyakImakRWakD6LuHWE2FK"},
		{"map":"44414115355/.41445551/..5355333/...5535/....331/..333115/.143314441/1311144544","nc":4,"press":0,"shots":22,"s3":15,"s2":18,"sol":"akF8GkakGkakIwIIHgNmQQFKakFeLu"},
		{"map":"41124111411/411445a441/2414544454d/544a544554/21552555b55/25222e5225","nc":4,"press":0,"shots":22,"s3":15,"s2":18,"sol":"KKFeO2akHCakHMakHCHWOsImH-Im"},
		{"map":"44253335244/d2253355b4/44253335244/34225e2245/33425552433/3422552243/5534b22435e","nc":4,"press":0,"shots":24,"s3":16,"s2":20,"sol":"akRCakPyRWakRqakQaOYakPKR0akMgUoakH-N6"},
		{"map":"33313332333/.24444244/.341444144/4411441144/44344444444/4114444114/.411113133/.44111134/....444","nc":4,"press":0,"shots":22,"s3":15,"s2":18,"sol":"UAP8akQaMgLGakPeKyakFyH-ImOE"},
		{"map":"33244352522/34P4445552/33.44.55.P2/44.55.22.3/42.45.P2.33/44.55.52.3/55.22.35.44","nc":4,"press":0,"shots":22,"s3":15,"s2":18,"sol":"akQQakMWakJsakNIakHMakFAISakLuakNSImJE"},
		{"map":"22233554422/2c55554453/23355445224/3455442233/35554432335/5554223c25/554d223cb53","nc":4,"press":0,"shots":25,"s3":17,"s2":21,"sol":"NSakN6NmakDmPyEOEiakSSakNcakMCK8akQQLG"},
		{"map":"13155455331/1133553311/41115533114/451S331144/..3413SS4/..451144/...34144/....44","nc":4,"press":0,"shots":27,"s3":19,"s2":22,"sol":"akHMHMImakGaakFeR0akE2F8FeH-akH-LuakPyHW"},
		{"map":"11122221111/1122222211/551222S2155/4444444444/54442S24441/1222222222/52222222225","nc":4,"press":0,"shots":24,"s3":16,"s2":20,"sol":"H-akJOKeMCNcakScakGGLaKUFeISLG"},
		{"map":"55444555544/3554553554/31555333355/3335331335/15333111133/4113114113/44111444411","nc":4,"press":12,"shots":27,"s3":19,"s2":22,"sol":"akGkH-HWakL4HCHqOOakGQakHgakIwN6akMqISE2"},
		{"map":"45555442441/555....424/..222.151/...4255/...P1211/.22221115/1111...P445/11......44","nc":4,"press":0,"shots":28,"s3":20,"s2":23,"sol":"PyQGO2akLaakSILaPKakRCE2PKLuJ2KeRCB4"},
		{"map":"44322511433/4332551443/443223114c3/4322552443/443b2511433/4332e51443/44322e1a433","nc":5,"press":0,"shots":22,"s3":15,"s2":18,"sol":"PyakNSakH-akTsN6NIakMWakLkDmakRqKe"},
		{"map":"44244444344/444441445S/.212522322/..3S2222/...5555S/...5552/....33S/....S3/.....S","nc":5,"press":0,"shots":26,"s3":18,"s2":22,"sol":"akGkakIcakE2akHWakH-akH-akPyImakFKakOOPKN6PeJE"},
		{"map":"44221224244/4222552224/44552455544/2411441122/22213431225/5353333555/55553335535","nc":5,"press":0,"shots":25,"s3":17,"s2":21,"sol":"KeakVaakLaKoDmNmakFeakN6FKakMgHWakFAH-"},
		{"map":"22255533442/42235333P4/.44.512.25/P1P.12.225/.55.134.11/555.51.411/.11.225.53/123.2P.533","nc":5,"press":0,"shots":28,"s3":20,"s2":23,"sol":"KKakVuKyKKakRCakSwFeakKyakGkakTOSSakH-N6E2FK"},
		{"map":"14452224441/4422322244/44223332244/4423333214/44223332244/4422222245/14442224441/1544444411","nc":5,"press":12,"shots":28,"s3":20,"s2":23,"sol":"akFASIakRCTsS6RCTsS6HCakH-akH-J2KKEiE2"},
		{"map":"55554555515/55e55555e5/33313334133/3333323333/22b22222224/22222222bb/d4d44444444/4442d44444","nc":5,"press":0,"shots":31,"s3":22,"s2":26,"sol":"F8H-akGaJYHqM-MgakFeM-MgHMakKoakImHWakH-FKN6"},
		{"map":"..4421554/.14211254/.545321523/S155351255/.214133251/.35221444/...55335/...3S14/....552","nc":5,"press":0,"shots":29,"s3":21,"s2":24,"sol":"FeRMakIwakEiakEiRqIwakRqOOGQakKyGGE2EYakN6CM"},
		{"map":"24222222222/.33533333/.cc3133343/33c5255133/.333555c33/3335552343/...3233d/...5c33/.....3","nc":5,"press":0,"shots":30,"s3":22,"s2":25,"sol":"QaSwRCakQGakHCSwakFKF8QaakQQKoMWakCqakKeakLGJ2Ke"},
		{"map":"35532551355/3553145335/13331333132/1141133113/41114111411/4114411441/24444445234/2442244224","nc":5,"press":11,"shots":30,"s3":22,"s2":25,"sol":"F8akGuH-akJYakMgOsLaHWH-akF8akImHCakO2akMCHqNSGG"},
		{"map":"41123211113/.22221SS1/..1112544/...1144/....445/...43S5/..S545433/.55554233/33333322222","nc":5,"press":0,"shots":30,"s3":22,"s2":25,"sol":"FKGkIIakFKakNmakO2QQakOOakSSIwPUakIwFKJ2KeHWH-"},
		{"map":"55553553534/235552b54e/524P3244422/5442c324de/54d151c144P/1352121141/11551115111/115a2d5415","nc":5,"press":0,"shots":30,"s3":22,"s2":25,"sol":"H-akEYakMCakHWG4akK8akFyakOiQQakOsakDIPUakFAE2akFKHWH-"},
		{"map":"12522222324/1442341445/23432412251/315....155/335.....543/233....133/531.....431/442....524/144.....341","nc":5,"press":12,"shots":30,"s3":22,"s2":25,"sol":"VuFKakLQEOakDmTYFoakPUQQFeJ2LGakLuKKLGE2N6"},
		{"map":"33244212454/3441312235/3441S222553/2415245433/41112225S34/3122553334/12S25332543/325S535421","nc":5,"press":0,"shots":33,"s3":24,"s2":28,"sol":"akSIMgakOORCakOiakFAakCCBkakMqNSakM-akJ2R0akAUFKQQEsImJE"},
		{"map":"11123255544/11abb3555a/13.21.55.d4/22.51.44.3/22.41.b4.33/bb.35.44.c/be.44.c3.11/55.43.33.1/55.4d.33.a1","nc":5,"press":0,"shots":33,"s3":24,"s2":28,"sol":"FKT2HqFUakMgakGkakHqHMakHWPKakQaTiOiF8HWakG4H-HWH-"},
		{"map":"11414555153/135....515/.3P53.1213/..333341/....334/..4P5323/.5444.25P1/444....222/12.......45","nc":5,"press":13,"shots":30,"s3":22,"s2":25,"sol":"akKeMgakHWE2akMMPyRCNwakRCC0akTOakHWHME2EiE2KK"},
		{"map":"33524442533/352244b253/3c5bS44be33/1355225551/11351225314/Sc5522e5S1/4413555314d/d133533c14","nc":5,"press":0,"shots":36,"s3":26,"s2":31,"sol":"SIS6akSISmakFAF8HqFKakRqakFyakK8FKLQJ2akGQGGakHWF8DmakEOFK"},
		{"map":"44144114354/.21c311d3/.341e32131/3314a35e33/33155c53c53/3453331313/.45d15353a/.3355e35e/....351","nc":5,"press":0,"shots":33,"s3":24,"s2":28,"sol":"akP8P8akRWGGH-akGaakJsakImImakHCakNwSIEOH-akRqRCakQQP8PU"},
		{"map":"44422425422/1412443413/11c4421312b/521c215115/1553a155e13/35514445e1/32515433325/23c3313135","nc":5,"press":12,"shots":38,"s3":28,"s2":33,"sol":"SIakS6SIakPAH-FAGGakHWakS6TEPeakPeP8akPoKAakEEakQuakT2akMqMgakTsPeRg"},
		{"map":"66441124466/6351111566/22411514522/2253511162/22235333126/2233533324/33631353131/3P34P33113","nc":6,"press":0,"shots":34,"s3":25,"s2":29,"sol":"F8RCakPoQQQ4akJYR0akGuakQaakQaakHqakNcakOOakHqCgakK8akC0akPeGaLu"},
		{"map":"33532156226/1371355356/33776356652/337S115122/73771155127/3761S32627/6S751316622/6371115622","nc":6,"press":0,"shots":37,"s3":27,"s2":32,"sol":"akH-akPoQQakF8GGakOEakPUakUKJiOOakMMakNcakDwNwHWMCA8SmImakA8akH-JE"},
		{"map":"67733335776/6247737726/2667g377e65/6566776355/.2566g36e5/..55f656/...55455/...2252/....222","nc":6,"press":0,"shots":35,"s3":26,"s2":30,"sol":"H0akR0akEsakQaLkEEH0akHgakImakHCakLkOiPUakHWakH-akHWEiImRCPeH-"},
		{"map":"17426244777/7772274SS5/.11.6S5.17/511.S5.5S1/.22.417.22/22S.47.722/.66.S51.66/666.11.166/.44.777.44","nc":6,"press":0,"shots":36,"s3":27,"s2":31,"sol":"akFeKADSakP8akF8akKKHCakHMImakTiPKakH-akIwakQGakH-G4GkEOSmakJ2akFoKe"},
		{"map":"45444444446/5333333333/22222222226/7772377777/55555555555/6666676666/47544444444/3333333333","nc":6,"press":11,"shots":35,"s3":26,"s2":30,"sol":"akF8GuJOGkH-akMgKKLGakN6akM-HgIcakJiakMgakNIakOOJEJsIIEiE2"},
		{"map":"44222212244/2225515212/4255d65e524/225f666322/2255666e522/2655662e12/422e5555224/4c22555222/45422a22444","nc":6,"press":0,"shots":35,"s3":26,"s2":30,"sol":"FKakGkakIIakQ4DSakEOakMWRgakGQakRqQaSwGQQaakRCQ4HCakQaakRgakRqKe"},
		{"map":"25222222262/2222224123/.P31616111/..P11131/...44644/...6144/....646/....56/.....5","nc":6,"press":11,"shots":36,"s3":27,"s2":31,"sol":"PySmGkakGuakFoEiE2KyNSakNwakSSakR-akDIP8akMWakN6BQakAUakPeakAUKKIw"},
		{"map":"..3651273/.c7b5a273/.7g2161277/6721363S77/.3321652a3/.c72S1b52/...772g7/...6773/....3a3","nc":6,"press":0,"shots":36,"s3":27,"s2":31,"sol":"R0akRMQQQaakR0akTEakFeakHMakRMakEiKKGQOiakOOakKyHMakLkakFyakKAakGaLGN6"},
		{"map":"41114116316/411641144S/74447414144/1547744744/57S15371S77/5775533557/6356S113651/6536455165/S67666663S4","nc":6,"press":0,"shots":41,"s3":31,"s2":36,"sol":"JsakLuakDSakFKPoOEakGGEEakEiJYPoOEQGLkakNIE2M-OiLuakCMImOOPKakDcFAFA"},
		{"map":"72226552222/7236136627/73331662327/7335762533/33555555533/2266162522/27156566162/2215555121/66112151122","nc":6,"press":13,"shots":36,"s3":27,"s2":31,"sol":"NmSSIIakDwJOakJ2akUAakQQakKyakH-akKKakJOHgQaakHgakG4akWMakTEakF8PUakGGIw"},
		{"map":"51233577777/.1131g7g7/..77236f6/...7766/....762/...7672/..5555b63/.55555333/333333325e2","nc":6,"press":12,"shots":31,"s3":23,"s2":27,"sol":"Q4akPUakVQRWakSSakFKQaakFyS6H-GuIwISakPKA8akOOISISIw"},
		{"map":"44411331355/411S337755/41a337g555S/113377Se22/a3S37755224/33S7452224/S3S15S2b4d1/7S555b4441/775e22244S1","nc":6,"press":0,"shots":37,"s3":28,"s2":32,"sol":"PUakFKakGGPyPyQ4akSmakR0akOOakVQLGakJOPeakQaakPUQ4akPeUKakT2akO2RqMqLG"},
		{"map":"53537554515/3331115P55/53.57.25.P1/37.53.13.2/57.55.11.12/77.55.44.1/42.72.24.74/5P.45.27.3/54.54.32.34","nc":6,"press":12,"shots":38,"s3":29,"s2":33,"sol":"akRWTsRWakFKakFUSSakFKIwHgSmJEakQaakQkakG4akMMakOiakMqakO2JsakKeIIakBGNSGG"},
		{"map":"44777444477/55S7445447/75644555544/3554553eS4/33555333355/S3353313de/11333111a3c/6a13a1f113/6611a6S6611","nc":6,"press":0,"shots":39,"s3":30,"s2":34,"sol":"FKakGkakIIakSSUATiakJsIIGGSSI6OOMgakO2akHCakHqakN6GkakH-akIIakEiMqakMqKeFK"},
		{"map":"33736662133/372P662273/3372666P633/P377227734/4437P227444/416725P134/55437253455/44346PP345/55767773455","nc":7,"press":0,"shots":39,"s3":30,"s2":34,"sol":"akSSJsTOK8MgakK8akL4akTYakQaakKeakJ2OOakJEakM-akNIakNcakC0HCakE2UAAUE2akO2N6B4"},
		{"map":"15551577676/517....652/.74S4.a1S5/..4d2d75/....1d4/..257477/.g667.2171/g57....111/7a.......77","nc":6,"press":0,"shots":40,"s3":31,"s2":35,"sol":"H-akKeakLQakIcFoakRCakOiakRqakHWakGuakGGHWGuakMCO2akDSakMWakFeakM-J2akHWHWakH0akFABkFK"},
		{"map":"44411111444/4441111744/4772111e77d/7g26666277/7776464677g/5464c43241/55744444556/353133335e/23315333333","nc":7,"press":0,"shots":41,"s3":32,"s2":36,"sol":"akFKakIIakJEakGkFeFKJsakDSakKKakJOakKeakPyRMRCRqRgRqGGakRqakJOakRgFeNwakPAakLQakKyH-"},
		{"map":"43361655226/3c3f55e556/.77.154.41/774.14.433/.66.652.57/663.5a.27d/.51.443.6f/111.43.366/.75.227.71","nc":7,"press":13,"shots":40,"s3":31,"s2":35,"sol":"P8PUakNmakQGakJEakOOK8LkakFeJEakGQakPKOOEEakM-akK8akISakFyN6akJEakEsHqakMMG4JiKK"},
		{"map":"67133413361/3136245333/3S544344436/23477712bc/324737147c3/3347gSd535/63344414a52/631344c316/36463S31663","nc":7,"press":0,"shots":45,"s3":35,"s2":40,"sol":"JsakFKGGFyakGGFoGGakJOakFyJiakFUW0FAakQ4S6GGakKyakSmOiDmakLGakC0akIIakLGJ2GaakKeakLuE2FK"},
		{"map":"67773617777/g7P444b737/gP22d422277/5224344b25/52244P442b5/2226666243/4446S645444/113231331g/1P333343c23","nc":7,"press":14,"shots":36,"s3":28,"s2":31,"sol":"PUPoFKGQFoTYakE2EYNmakM-akUKakNmRqMMakLuakB4akKeHCJiKKLuHCGG"}
	];
	if (typeof module !== "undefined" && module.exports) module.exports = L; else window.MESDyeLevels = L;
})();

/* MES Dyeburst page (mes.fm/dyeburst). Rules: lib.js (window.MESDye). Levels: levels.js (window.MESDyeLevels, written by make-levels.js).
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
	var S = { purse: 60, stars: {}, best: {}, lvl: 1, md: "l", snd: true, sym: true, calm: false, any: false, lbk: "d", g: {}, tips: {},
		st: { games: 0, shots: 0, pop: 0, drop: 0, coins: 0, spent: 0, big: 0, streak: 0 }, top: [], days: {} };
	try { var old = JSON.parse(localStorage.getItem(LS) || "{}"); Object.keys(S).forEach(function (k) { if (old[k] !== undefined && typeof old[k] === typeof S[k]) S[k] = old[k]; }); } catch (e) { /* first visit */ }
	if (!(S.purse >= 0 && S.purse < 1e9)) S.purse = 60;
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
				(g.over === "shots" && g.coins >= D.COST.more ? btn("more", "＋5 bubbles (" + D.COST.more + " coins)", 1) : "") + (undo ? btn("undo", "Undo (" + D.COST.undo + " coins)") : "") + btn("retry", "↺ Try again", !(g.over === "shots" && g.coins >= D.COST.more)) + btn("demo", "💡 Show me") + btn("menu", "☰ Levels") + "</div>");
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
			game: "dyeburst", name: "MES Dyeburst", accent: "#7a3df0", icon: "/dyeburst/img/logo.png", tag: "dyeburst",
			url: "https://mes.fm/dyeburst?" + (lv ? "level=" + run.level : "m=" + run.md),
			title: lv ? "Level " + run.level + " " + "★★★".slice(0, s) : num(g.sc), sub: lv ? "Cleared with " + plural(g.n, "shot") : run.md === "d" ? "points, daily board " + run.date : "points, endless",
			stats: [["Points", num(g.sc)], ["Shots", lv ? g.n + " of " + g.lim : g.n], ["Burst", num(g.popped)], ["Fell", num(g.dropped)], ["Biggest shot", g.best]],
			text: "🫧 " + (lv ? "I cleared level " + run.level + " with " + plural(g.n, "shot") + " and " + plural(s, "star") : "I scored " + num(g.sc) + " points " + (run.md === "d" ? "on today's daily board" : "in endless mode") + " with " + plural(g.n, "shot")) + " in MES Dyeburst!",
			board: { w: D.W, h: H1, draw: function (c) {   // a cleared level is empty, so its starting board is shown
				c.fillStyle = "#170c33"; c.fillRect(0, 0, D.W, H1);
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
		ovEl.innerHTML = '<div class="db-panel" role="dialog" aria-label="Dyeburst menu">' + (x ? '<button type="button" class="db-x" data-o="close" aria-label="Close">✕</button>' : "") + html + "</div>";
		if (ovEl.hidden) lastFocus = document.activeElement;
		ovEl.hidden = false; ovEl.scrollTop = 0; hideTip(); run.tool = null; pal(); tools();
		var f = ovEl.querySelector(".db-b--go") || ovEl.querySelector(".db-lv.now") || ovEl.querySelector("button"); if (f) try { f.focus({ preventScroll: true }); } catch (e) { /* old browser */ }
		dirty = true;
	}
	function closeOv() { if (ovEl.hidden) return; ovEl.hidden = true; ovEl.innerHTML = ""; try { (lastFocus && document.contains(lastFocus) && stage.contains(lastFocus) ? lastFocus : stage).focus({ preventScroll: true }); } catch (e) { /* fine */ } dirty = true; }
	function open(i) { return S.any || i === 1 || (run.md === "l" && i === run.level) || !!S.stars[i - 1] || !!S.stars[i]; }
	function menu() {
		var n = 0, i; for (i = 1; i <= LV.length; i++) n += S.stars[i] || 0;
		var h = "<h3>MES Dyeburst</h3><div class=\"db-modes\">" +
			'<button type="button" data-o="d">📅 Daily board<small>' + (S.days[today()] ? "Your best today: " + num(S.days[today()]) : "50 shots, same for everyone") + "</small></button>" +
			'<button type="button" data-o="e">∞ Endless<small>' + (S.top[0] ? "Best: " + num(S.top[0].sc) : "How long can you last?") + "</small></button>" +
			'<button type="button" data-o="z">🌙 Relax<small>No limits</small></button></div>' +
			'<p style="display:flex;justify-content:space-between;margin:.2em 0 .5em"><b>Levels</b><span>★ ' + n + " / " + LV.length * 3 + "</span></p><div class=\"db-lvs\">";
		for (i = 1; i <= LV.length; i++) h += '<button type="button" class="db-lv' + (run.md === "l" && i === run.level ? " now" : "") + '" data-l="' + i + '"' + (open(i) ? "" : ' aria-disabled="true"') + ' aria-label="Level ' + i + (S.stars[i] ? ", " + plural(S.stars[i], "star") : open(i) ? "" : ", locked") + '">' + i + "<i>" + (S.stars[i] ? "★★★".slice(0, S.stars[i]) : open(i) ? "" : "🔒") + "</i></button>";
		h += '</div><div class="db-bs">' + btn("retry", "↺ Restart") + (run.md === "l" ? btn("demo", "💡 Show me level " + run.level) : "") + btn("snd", S.snd ? "🔊 Sound on" : "🔇 Sound off") + btn("sym", S.sym ? "◆ Shapes on" : "◇ Shapes off") + btn("any", S.any ? "🔓 Any level: on" : "🔒 Any level: off") + btn("calm", S.calm ? "Less movement: on" : "Less movement: off") + btn("lb", "🏆 Leaderboard") + btn("stats", "📊 Statistics") + btn("how", "How to play") + (window.MESDyeAbout ? btn("about", "About") : "") + "</div>";
		ov(h, 1);
		var cur = ovEl.querySelector(".db-lv.now"); if (cur && cur.scrollIntoView && ovEl.scrollHeight > ovEl.clientHeight) ovEl.scrollTop = Math.max(0, cur.offsetTop - ovEl.clientHeight / 2);
	}
	function how() {
		ov("<h3>How to play</h3><p><b>Aim and shoot.</b> " + (COARSE ? "Drag to aim, let go to shoot. Slide back below the shooter to cancel." : "Move the mouse to aim, click to shoot. Or use ← → and Space.") + " Three or more touching bubbles of one colour burst, and whatever hung on them falls.</p><p><b>Earn coins.</b> 1 for each burst bubble, 2 for each that falls, 10 for a purse, more for a streak.</p><p><b>Spend them.</b> Dye changes the bubble in the shooter. Brush paints one bubble on the board, Bucket a whole group. There are also a rainbow, a bomb, a fireball, a longer aim line, undo and hints.</p><p><b>Swap.</b> " + (COARSE ? "Tap" : "Click") + " the shooter to use the small bubble next to it first.</p><p><b>Ice</b> melts when something bursts beside it. <b>Stones</b> never match: make them fall, or bomb them.</p><div class=\"db-bs\">" + btn("close", "Got it", 1) + "</div>", 1);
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
		else if (o === "next") start("l", { level: run.level + 1, fresh: 1 });
		else if (o === "retry" || o === "fresh") again();
		else if (o === "demo") start("l", { level: run.level, demo: 1 });
		else if (o === "more") doAct(A.more);
		else if (o === "undo") doAct(A.undo);
		else if (o === "d" || o === "e" || o === "z") start(o);
		else if (o === "snd") { sound(); menu(); }
		else if (o === "sym") { shapes(); menu(); }
		else if (o === "any") { S.any = !S.any; btns(); save(); menu(); }
		else if (o === "calm") { S.calm = !S.calm; btns(); save(); menu(); }
		else if (o === "lb" || o === "stats") { closeOv(); if (window.MESDyeAbout) tab(o); else { var cl = view.classList.contains("mes-pfill") && view.querySelector(".mes-pbtn"); if (cl) cl.click(); tab(o, 1); } }
		else if (o === "about") ov(window.MESDyeAbout, 1);
		else if (o === "hive") hiveBox();
		else if (o === "share") shareScore();
		else if (o === "copy") copy("MES Dyeburst, " + (run.md === "d" ? "daily board " + run.date : "endless") + ": " + num(run.g.sc) + " points in " + run.g.n + " shots. " + SITE + "?m=" + run.md);
	});
	function again() { if (run.md === "l") start("l", { level: run.level, fresh: 1 }); else start(run.md, { fresh: 1 }); }
	function copy(t) { var done = function () { toast("Copied."); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { prompt("Copy this:", t); }); else prompt("Copy this:", t); }

	/* ---------- HUD, power-ups, colour chooser ---------- */
	var NAMES = ["", "red", "yellow", "green", "blue", "violet", "turquoise", "pink"];
	var TOOLS = [["dye", "Dye", "dye.png", "Change the colour of the bubble in the shooter"], ["brush", "Brush", "brush.png", "Paint one bubble on the board"], ["bucket", "Bucket", "bucket.png", "Paint a whole group on the board"],
		["rainbow", "Rainbow", "rainbow.png", "Matches every group it touches"], ["bomb", "Bomb", "bomb.png", "Bursts everything within two bubbles"], ["fire", "Fireball", "fire.png", "Burns a straight path to the top"],
		["aim", "Long aim", "", "See the whole path for " + D.AIM_SHOTS + " shots"], ["undo", "Undo", "", "Take back your last shot"], ["hint", "Hint", "", "Show a good shot"]];
	var SVG = '<svg viewBox="0 0 28 28" fill="none" stroke="#f6f2ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
	var GLYPH = { aim: SVG + '<path stroke="#ffd34d" stroke-dasharray="0.1 5" stroke-width="3.6" d="M14 25 6 14 15 4"/><circle cx="18.5" cy="7" r="4.6"/></svg>', undo: SVG + '<path d="M9 5 4 10.5 9 16"/><path d="M4.5 10.5H17a6.5 6.5 0 0 1 0 13H9"/></svg>',
		hint: SVG + '<path fill="#ffd34d" stroke="#ffd34d" d="M14 3a8 8 0 0 0-4.6 14.5V20h9.2v-2.500A8 8 0 0 0 14 3z"/><path d="M10.500 24h7"/></svg>' };
	$("db-tools").innerHTML = TOOLS.map(function (t, i) {
		return '<button type="button" class="db-tool" data-tool="' + t[0] + '" title="' + t[3] + " (" + (i + 1) + ')" aria-label="' + t[1] + ", " + D.COST[t[0]] + " coins: " + t[3] + '">' + (t[2] ? '<img src="' + IMG + t[2] + '" alt="" width="28" height="28" draggable="false">' : '<span class="db-ti">' + GLYPH[t[0]] + "</span>") + '<span class="db-tn">' + t[1] + "</span><small>" + D.COST[t[0]] + "</small></button>";
	}).join("");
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
			var t = b.getAttribute("data-tool"), on = run.tool === t || (t === "aim" && g && g.aim > 0) || (g && g.sp && t === ["rainbow", "bomb", "fire"][g.sp - D.RAINBOW]);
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
	$("db-tools").addEventListener("click", function (e) { var b = e.target.closest("[data-tool]"); if (b) useTool(b.getAttribute("data-tool")); });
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
	var COACH = { 1: COARSE ? "Drag to aim, let go to shoot. Match three of a colour!" : "Move to aim, click to shoot. Match three of a colour!", 2: "Every burst pays coins. Wrong colour? Press the dye bottle and change it.", 3: (COARSE ? "Tap" : "Click") + " the shooter to swap your two bubbles", 5: "Gold purses hold 10 coins: burst something next to one", 6: "The brush paints a bubble on the board. Make your own matches!", 14: "Frozen bubbles melt when something bursts beside them", 19: "Stones never match: make them fall", 21: "The ceiling comes down as you shoot. Watch the counter!" };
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
	var COL = ["#fff", "#f2354a", "#ffc21a", "#2fb84f", "#2e6bf6", "#a04be8", "#1fd0dc", "#ff7fc4"];
	var DARK = ["#999", "#8e0f22", "#b46a00", "#0f6a2a", "#12328f", "#561c97", "#07707c", "#b72a78"];
	var pics = {}, bg = null;
	["dye", "brush", "bucket", "rainbow", "bomb", "fire", "coin", "purse", "stone"].forEach(function (n) { var i = new Image(); i.onload = function () { pics[n] = i; cache = {}; dirty = true; if (run.tool) pal(); }; i.src = IMG + n + ".png"; });
	(function () { var i = new Image(); i.onload = function () { bg = i; dirty = true; }; i.src = IMG + "bg.jpg"; })();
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
	function sprite(k, px) {
		px = Math.max(8, Math.round(px)); var id = k + "|" + px; if (cache[id]) return cache[id];
		var e = document.createElement("canvas"); e.width = e.height = px; var c = e.getContext("2d"), m = px / 2, R = px * 0.485, col = D.colOf(k), g;
		var pic = { 8: "stone", 9: "purse", 20: "rainbow", 21: "bomb", 22: "fire" }[k];
		if (pic && pics[pic]) { c.drawImage(pics[pic], 0, 0, px, px); return (cache[id] = e); }
		if (k === D.STEEL) { g = c.createLinearGradient(0, 0, 0, px); g.addColorStop(0, "#8d86a8"); g.addColorStop(0.5, "#5b5478"); g.addColorStop(1, "#38325a"); c.fillStyle = g; c.fillRect(0, px * 0.06, px, px * 0.88); c.fillStyle = "#c9c3e0"; c.beginPath(); c.arc(m, m, px * 0.1, 0, 7); c.fill(); return (cache[id] = e); }
		var A1 = COL[col] || "#8b93a5", A2 = DARK[col] || "#3a4050";
		g = c.createRadialGradient(m, m * 0.95, R * 0.1, m, m, R); g.addColorStop(0, A1); g.addColorStop(0.68, A1); g.addColorStop(1, A2);
		c.fillStyle = g; c.beginPath(); c.arc(m, m, R, 0, 7); c.fill();
		g = c.createRadialGradient(m, px * 0.92, 0, m, px * 0.92, R * 0.95); g.addColorStop(0, "rgba(255,255,255,0.42)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.beginPath(); c.arc(m, m, R, 0, 7); c.fill();   // light through the glass
		c.strokeStyle = "rgba(255,255,255,0.35)"; c.lineWidth = Math.max(1, px * 0.025); c.beginPath(); c.arc(m, m, R - c.lineWidth, 0, 7); c.stroke();
		if (S.sym && col) { shape(c, m, m * 1.06, R * 0.44, col); c.fillStyle = "rgba(255,255,255,0.88)"; c.fill(); c.strokeStyle = A2; c.globalAlpha = 0.55; c.lineWidth = Math.max(0.7, px * 0.025); c.stroke(); c.globalAlpha = 1; }
		g = c.createLinearGradient(0, px * 0.06, 0, px * 0.42); g.addColorStop(0, "rgba(255,255,255,0.85)"); g.addColorStop(1, "rgba(255,255,255,0.05)"); c.fillStyle = g; c.beginPath(); c.ellipse(m * 0.86, px * 0.2, R * 0.55, R * 0.27, -0.25, 0, 7); c.fill();
		if (k > D.ICE) {
			c.save(); c.beginPath(); c.arc(m, m, R, 0, 7); c.clip(); c.fillStyle = "rgba(214,240,255,0.5)"; c.fillRect(0, 0, px, px); c.strokeStyle = "rgba(255,255,255,0.95)"; c.lineWidth = Math.max(1, px * 0.045);
			[[0.1, 0.35, 0.5, 0.2], [0.5, 0.2, 0.62, 0.55], [0.62, 0.55, 0.95, 0.62], [0.62, 0.55, 0.4, 0.95], [0.5, 0.2, 0.8, 0.05]].forEach(function (l) { c.beginPath(); c.moveTo(l[0] * px, l[1] * px); c.lineTo(l[2] * px, l[3] * px); c.stroke(); }); c.restore();
			c.strokeStyle = "#e6f7ff"; c.lineWidth = Math.max(1.5, px * 0.06); c.beginPath(); c.arc(m, m, R - c.lineWidth / 2, 0, 7); c.stroke();
		}
		return (cache[id] = e);
	}
	function put(k, x, y, s, al) { var d = 2 * G.u * (s || 1), im = sprite(k, 2 * G.u * G.dpr); if (al != null) cx.globalAlpha = al; cx.drawImage(im, G.x + x * G.u - d / 2, G.y + y * G.u - d / 2, d, d); if (al != null) cx.globalAlpha = 1; }
	function burstAt(x, y, col, n) { if (S.calm) n = Math.min(n, 3); for (var i = 0; i < n; i++) { var a = Math.random() * 6.28, v = 4 + Math.random() * 13; bits.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4, c: COL[col] || "#aeb4c4", r: 0.12 + Math.random() * 0.24, t: 0, l: 0.45 + Math.random() * 0.35 }); } }
	function splash(cell, off, col, wait) { var r = (cell / D.COLS) | 0; burstAt(D.cx(off, r, cell % D.COLS), D.cy(r), col, 7); }

	function draw() {
		var g = run.g, d = G.dpr, u = G.u, i, x, y; if (!G.w) return;
		cx.setTransform(d, 0, 0, d, 0, 0); cx.clearRect(0, 0, G.w, G.h);
		if (bg) { var s = Math.max(G.w / bg.width, G.h / bg.height); cx.drawImage(bg, (G.w - bg.width * s) / 2, (G.h - bg.height * s) / 2, bg.width * s, bg.height * s); }
		if (shake > 0) cx.translate((Math.random() - 0.5) * shake * 26, (Math.random() - 0.5) * shake * 26);
		/* the board */
		cx.fillStyle = "rgba(14,8,34,0.62)"; cx.fillRect(G.x, G.y, u * D.W, u * UH);
		cx.strokeStyle = "rgba(190,170,255,0.4)"; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(G.x, G.y); cx.lineTo(G.x, G.y + u * UH); cx.moveTo(G.x + u * D.W, G.y); cx.lineTo(G.x + u * D.W, G.y + u * UH); cx.stroke();
		var low = -1; for (i = D.N - 1; i >= 0; i--) if (V.b[i]) { low = (i / D.COLS) | 0; break; }
		var ly = G.y + (D.cy(D.DEAD) - 1) * u, near = low >= D.DEAD - 3;
		cx.setLineDash([u * 0.5, u * 0.5]); cx.strokeStyle = near ? "rgba(255,95,110,0.95)" : "rgba(255,255,255,0.28)"; cx.lineWidth = near ? 2.5 : 1.5; cx.beginPath(); cx.moveTo(G.x, ly); cx.lineTo(G.x + u * D.W, ly); cx.stroke(); cx.setLineDash([]);
		cx.save(); cx.beginPath(); cx.rect(G.x, G.y, u * D.W, u * UH); cx.clip();
		for (i = 0; i < D.N; i++) if (V.b[i]) { var r = (i / D.COLS) | 0; put(V.b[i], D.cx(V.off, r, i % D.COLS), D.cy(r) + slide); }
		dying.forEach(function (o) { if (o.t < 0) put(o.k, o.x, o.y); else put(o.k, o.x, o.y, 1 + o.t * 3.4, Math.max(0, 1 - o.t * 7)); });
		falling.forEach(function (o) { put(o.k, o.x, o.y); });
		cx.restore();
		if (g) {
			if (run.tool && run.tool !== "dye" && !g.over) aimPaint(g);
			else if (!fly && !g.over && !run.demo && ovEl.hidden) guide(g);
			shooter(g);
		}
		if (fly) { var p = flyAt(); if (fly.ev.kind === D.FIRE) burstAt(p[0], p[1] + 0.6, 2, 1); put(fly.ev.kind, p[0], p[1], fly.ev.kind === D.FIRE ? 1.25 : 1); }
		bits.forEach(function (b) { cx.globalAlpha = Math.max(0, 1 - b.t / b.l); cx.fillStyle = b.c; cx.beginPath(); cx.arc(G.x + b.x * u, G.y + b.y * u, b.r * u, 0, 7); cx.fill(); }); cx.globalAlpha = 1;
		var hc = $("db-hcoin"), tx = hc.offsetLeft + $("db-hud").offsetLeft + 20, ty = hc.offsetTop + $("db-hud").offsetTop + hc.offsetHeight / 2;
		coins.forEach(function (c) { if (c.t < 0) return; var k = c.t / 0.6, e = k * k; x = (G.x + c.x * u) * (1 - e) + tx * e; y = (G.y + c.y * u) * (1 - e) + ty * e - Math.sin(k * 3.14) * 30; var z = 22; if (pics.coin) cx.drawImage(pics.coin, x - z / 2, y - z / 2, z, z); else { cx.fillStyle = "#ffd34d"; cx.beginPath(); cx.arc(x, y, 9, 0, 7); cx.fill(); } });
		cx.textAlign = "center"; cx.lineJoin = "round";
		texts.forEach(function (t) { var fs = Math.max(16, u * (t.big ? 1.9 : 1.25)); cx.font = "800 " + fs + "px system-ui, sans-serif"; cx.globalAlpha = Math.min(1, (1.2 - t.t) * 3); y = G.y + t.y * u - t.t * u * 2; x = Math.max(G.x + fs * 2.2, Math.min(G.x + u * D.W - fs * 2.2, G.x + t.x * u)); if (t.big) x = G.x + u * 11; cx.strokeStyle = "rgba(10,5,25,0.85)"; cx.lineWidth = fs * 0.22; cx.strokeText(t.s, x, y); cx.fillStyle = "#fff"; cx.fillText(t.s, x, y); cx.globalAlpha = 1; });
	}
	/* the dotted aim line: to the first wall and a little further; the whole way with long aim or a hint */
	function guide(g) {
		var tr = D.trace(g, run.aim, g.sp === D.FIRE), full = g.aim > 0, p = tr.pts, max = full ? 1e9 : 0, i, u = G.u, col = g.sp ? "#ffffff" : COL[g.load];
		var h = run.hint && !run.hint.swap && run.hint.a === run.aim || run.hint && run.hint.swap; if (h) { full = true; col = "#ffd34d"; }
		if (!full) max = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]) + (p.length > 2 ? 7 : 0);
		var len = 0, next = 2.1; cx.fillStyle = col;
		for (i = 1; i < p.length; i++) {
			var dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1], L = Math.hypot(dx, dy);
			while (next < len + L && next < max || (full && next < len + L)) { var k = (next - len) / L, X = G.x + (p[i - 1][0] + dx * k) * u, Y = G.y + (p[i - 1][1] + dy * k) * u; cx.globalAlpha = 0.95; cx.beginPath(); cx.arc(X, Y, Math.max(2, u * 0.17), 0, 7); cx.fill(); cx.strokeStyle = "rgba(255,255,255,0.7)"; cx.lineWidth = 0.8; cx.stroke(); next += 1.15; }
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
		cx.fillStyle = "rgba(120,90,220,0.35)"; cx.beginPath(); cx.arc(x, y, u * 1.55, 0, 7); cx.fill(); cx.strokeStyle = "rgba(220,205,255,0.7)"; cx.lineWidth = 2; cx.stroke();
		if (!g.over && !run.tool) { cx.fillStyle = "#fff"; cx.beginPath(); var tx = x + d[0] * u * 2.0, ty = y - d[1] * u * 2.0; cx.moveTo(tx, ty); cx.lineTo(x + d[0] * u * 1.6 - d[1] * u * 0.32, y - d[1] * u * 1.6 - d[0] * u * 0.32); cx.lineTo(x + d[0] * u * 1.6 + d[1] * u * 0.32, y - d[1] * u * 1.6 + d[0] * u * 0.32); cx.fill(); }
		if (g.over && !fly) return;
		var last = g.lim && g.n >= g.lim, hold = fly ? g.next : 0;
		if (!last || fly) { if (!fly) put(g.sp || g.load, D.SX, D.SY); }
		if (!(g.lim && g.lim - g.n < (fly ? 1 : 2)) || g.sp) put(fly ? g.load : g.sp ? g.load : g.next, D.SX - 3.7, D.SY + 0.45, 0.72);
		cx.fillStyle = "rgba(255,255,255,0.75)"; cx.font = "700 " + Math.max(12, u * 0.95) + "px system-ui, sans-serif"; cx.textAlign = "center"; cx.fillText("⇄", x - u * 2.2, y + u * 0.8);
		if (g.lim) { cx.font = "800 " + Math.max(13, u * 1.05) + "px system-ui, sans-serif"; cx.fillStyle = g.lim - g.n <= 5 ? "#ff9aa5" : "#fff"; cx.textAlign = "left"; cx.fillText("× " + Math.max(0, g.lim - g.n), x + u * 2.3, y + u * 0.8); }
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
	function pos(e) { var r = cv.getBoundingClientRect(); return [(e.clientX - r.left - G.x) / G.u, (e.clientY - r.top - G.y) / G.u]; }
	function aimAt(p) { var dx = p[0] - D.SX, dy = D.SY - p[1]; if (dy < 0.35) dy = 0.35; var a = Math.round(Math.atan2(dx, dy) * 1800 / Math.PI) + D.MID; run.aim = Math.max(0, Math.min(D.AMAX, a)); dirty = true; }
	function cellAt(p) { var best = -1, bd = 1.35, g = run.g; for (var i = 0; i < D.N; i++) if (g.b[i]) { var r = (i / D.COLS) | 0, d = Math.hypot(D.cx(g.off, r, i % D.COLS) - p[0], D.cy(r) - p[1]); if (d < bd) { bd = d; best = i; } } return best; }
	function onShooter(p) { return Math.hypot(p[0] - D.SX, p[1] - D.SY) < 1.7 || Math.hypot(p[0] - D.SX + 3.7, p[1] - D.SY - 0.45) < 1.6; }
	function shootNow() { if (fly || !run.g || run.g.over || run.demo || !ovEl.hidden) return; doAct(run.aim); }
	function swap() { if (run.demo || fly || run.g.over) return; if (run.g.sp) return toast("Shoot what is loaded first, or press it again to hand it back."); var h = run.hint; if (doAct(A.swap) && h && h.swap) { run.hint = { a: h.a, swap: false, tr: h.tr }; run.aim = h.a; } }
	cv.addEventListener("pointerdown", function (e) {
		if (e.button) return; e.preventDefault(); wake(); stage.focus({ preventScroll: true });
		if (run.demo) return toast("This is the computer playing. Press ☰ to stop it.");
		var p = pos(e); ptr = { id: e.pointerId, touch: e.pointerType !== "mouse", sh: onShooter(p), off: false };
		try { cv.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
		if (run.tool && run.tool !== "dye") { run.cursor = cellAt(p); dirty = true; return; }
		if (!ptr.sh) { run.hint = null; aimAt(p); }
	});
	cv.addEventListener("pointermove", function (e) {
		var p = pos(e);
		if (run.demo) return;
		if (run.tool && run.tool !== "dye") { var c = cellAt(p); if (c !== run.cursor) { run.cursor = c; dirty = true; } return; }
		if (ptr && ptr.id === e.pointerId) { if (ptr.sh && !onShooter(p) && p[1] < D.SY - 2) ptr.sh = false; if (!ptr.sh) aimAt(p); }
		else if (!ptr && e.pointerType === "mouse" && !run.hint && p[1] < D.SY - 0.5) aimAt(p);
	});
	cv.addEventListener("pointerup", function (e) {
		if (!ptr || ptr.id !== e.pointerId) return; var p = pos(e), was = ptr; ptr = null;
		if (run.tool && run.tool !== "dye") { paint(cellAt(p)); return; }
		if (was.sh) { if (onShooter(p)) swap(); return; }
		if (p[1] > D.SY + 0.2) { say("Shot cancelled."); return; }
		shootNow();
	});
	cv.addEventListener("pointercancel", function () { ptr = null; });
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
		if (k === "ArrowLeft" || k === "ArrowRight") { held[k] = 1; held.fine = e.shiftKey; if (!e.repeat) { heldT = 0; run.hint = null; run.aim = Math.max(0, Math.min(D.AMAX, run.aim + (k === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 2 : 10))); dirty = true; } }
		else if (k === " " || k === "ArrowUp" || k === "Enter") { if (!e.repeat) { wake(); shootNow(); } }
		else if (k === "ArrowDown" || l === "x") { if (!e.repeat) swap(); }
		else if (/^[1-9]$/.test(k)) useTool(TOOLS[+k - 1][0]);
		else if (l === "z" || l === "u") useTool("undo");
		else if (l === "h") useTool("hint");
		else if (l === "r") again();
		else if (l === "l") menu();
		else if (l === "m") sound();
		else if (l === "c") shapes();
		else if (l === "f") { var f = [].filter.call(view.querySelectorAll(".mes-pbtn"), function (b) { return /window/i.test(b.textContent); })[0]; if (f) f.click(); else return; }
		else return;
		e.preventDefault();
	}, true);
	document.addEventListener("keyup", function (e) { delete held[e.key]; });
	window.addEventListener("blur", function () { held = {}; });
	function keysHeld(dt) {
		var s = (held.ArrowRight ? 1 : 0) - (held.ArrowLeft ? 1 : 0); if (!s || run.demo || !ovEl.hidden || run.tool) return;
		heldT += dt; if (heldT < 0.18) return;
		run.aim = Math.max(0, Math.min(D.AMAX, run.aim + Math.round(s * Math.max(1, dt * (held.fine ? 60 : Math.min(900, 160 + heldT * 700)))))); dirty = true;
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
		if (x && ovEl.hidden && !run.demo) { run.aim = Math.max(0, Math.min(D.AMAX, Math.round(run.aim + x * Math.abs(x) * 900 * dt + Math.sign(x)))); dirty = true; }
		if (hit(0)) { wake(); if (ovEl.hidden) shootNow(); else if (ovEl.contains(document.activeElement)) document.activeElement.click(); }
		if (hit(2) && ovEl.hidden) swap(); if (hit(9)) { if (ovEl.hidden) menu(); else if (ovEl.querySelector(".db-x")) closeOv(); }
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
	function btns() { $("db-snd").setAttribute("aria-pressed", S.snd); $("db-snd").textContent = S.snd ? "🔊 Sound" : "🔇 Sound"; $("db-sym").setAttribute("aria-pressed", S.sym); $("db-any").checked = S.any; $("db-calm").checked = S.calm; }
	$("db-snd").addEventListener("click", sound); $("db-sym").addEventListener("click", shapes);
	$("db-menu").addEventListener("click", menu); $("db-hmenu").addEventListener("click", menu); $("db-again").addEventListener("click", again);
	$("db-any").addEventListener("change", function () { S.any = this.checked; save(); }); $("db-calm").addEventListener("change", function () { S.calm = this.checked; save(); });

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
				return new Promise(function (ok, no) { kc.requestCustomJson(u, D.ID, "Posting", JSON.stringify(rec), "Save a Dyeburst game (" + num(rec.sc) + " points)", function (r) { if (r && r.success) { var x = r.result || {}; ok(x.id || x.tx_id || x.trx_id || ""); } else no(new Error((r && (r.message || (r.error && (r.error.message || r.error)))) || "Cancelled in Keychain")); }); });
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
	function panel() { if (window.MESPanel && !view.__mesPanel) { window.MESPanel.add(view, { bar: $("db-vbar"), title: "MES Dyeburst", noTheme: true, onChange: function () { setTimeout(layout, 40); } }); } }
	(function wait(n) { if (window.MESPanel) panel(); else if (n < 200) setTimeout(function () { wait(n + 1); }, 50); })(0);   // panel-view.js loads after this file
	layout();
	(function () {
		var q = new URLSearchParams(location.search), m = q.get("m"), l = +q.get("level");
		if (l >= 1 && l <= LV.length) start("l", { level: l | 0 }); else start(m === "d" || m === "e" || m === "z" ? m : S.md === "e" || S.md === "d" || S.md === "z" ? S.md : "l");
	})();
	requestAnimationFrame(loop);
	window.MESDyeDebug = { run: run, S: S, G: G, V: V, closeOv: closeOv, cancel: function () { if (run.tool) { pickCol(0); return true; } return false; }, start: start, act: doAct, menu: menu, tab: tab, layout: layout, fly: function () { return fly; }, step: function (ms) { for (var t = 0; t < (ms || 16); t += 16) tick(0.016); draw(); } };
})();
