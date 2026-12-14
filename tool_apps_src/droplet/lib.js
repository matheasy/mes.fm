/* MES Droplet (mes.fm/droplet): rules, levels and solver of the water / ice / steam puzzle platformer. Pure, no DOM: runs in node too
   (tests: node tool_apps_src/droplet-tests.js). The world is a grid stepped at a fixed tick (D.TICK ms); the page draws between ticks.
   An input per tick is one character: "." nothing, "l" / "r" move, "j" hop, "a" hop + left, "b" hop + right, "W" / "I" / "S" = turn into
   water / ice / steam (uses a shift charge). Every level carries a scripted solution (run-length: "r5j.3" = r r r r r j . . .) that the
   tests replay; D.solve() is the breadth-first solver that found them.

   Tiles: "#" wall, "." empty, "@" start, "G" the seed (water must reach it), "*" snowflake, "=" grate / "|" bars (water and steam pass,
   ice does not), "~" cracked floor (breaks under ice), "H" heater (stand on it: ice -> water -> steam), "C" cooler (stand on it: water ->
   ice; steam under it or beside it -> water), "o" drain (swallows water standing on it), "_" plate (pressed by ice: doors open while it is),
   "L" latch plate (once pressed, the doors stay open), "D" door, ">" "<" "v" fans (blow steam that way), "1"-"4" pipe ends (water only,
   two of the same digit are joined). */
(function (root) {
	"use strict";
	var D = {};
	D.TICK = 125;
	D.FORMS = { w: "water", i: "ice", s: "steam" };

	/* ---------- levels ---------- */
	D.LEVELS = [
	{ id: 1, name: "First Drop", par: 37, sol: "r2brbr8",
		hint: "Walk with ← →, hop with ↑. Water hops one square. Reach the thirsty seed.",
		map: [
			"################",
			"#..............#",
			"#..............#",
			"#........*.....#",
			"#.......###....#",
			"#@..##..###...G#",
			"################"] },
	{ id: 2, name: "Drip", par: 48, sol: "r5.l4r3br10",
		hint: "Water drips through grates.",
		map: [
			"##################",
			"#@...............#",
			"######====########",
			"#................#",
			"#............##..#",
			"#.*...##........G#",
			"##################"] },
	{ id: 3, name: "Boil", par: 43, sol: "rb.2r8lr2.r3",
		hint: "Stand on a heater to turn into steam. Steam rises through grates; a cooler turns it back into water.",
		map: [
			"###########C########",
			"#..................#",
			"#.........*........#",
			"#..=########.#######",
			"#..........#.......#",
			"#@.H.......#...G...#",
			"####################"] },
	{ id: 4, name: "Heavy", par: 55, sol: "r3.7l.6r.9r4",
		hint: "A cooler freezes you. Ice slides, and it is heavy enough to press a switch.",
		map: [
			"####################",
			"#@.................#",
			"###CC##.############",
			"#.........#........#",
			"#.........#........#",
			"#.*.......D....G...#",
			"#######L###H########",
			"####################"] },
	{ id: 5, name: "Cracks", par: 48, sol: "r2.6l.l2rbr10",
		hint: "Cracked floors hold water but break under ice. Hop over a heater if you want to stay water.",
		map: [
			"##################",
			"#@...............#",
			"##CC##~~~#########",
			"#................#",
			"#.*...........G..#",
			"####H#############",
			"##################"] },
	{ id: 6, name: "Over the Drain", par: 40, sol: "r2.11r3",
		hint: "Drains swallow water. Ice slides right over them.",
		map: [
			"####################",
			"#..................#",
			"#@....*..........G.#",
			"##C#oooooooo##H#####",
			"####################"] },
	{ id: 7, name: "Pipe Dream", par: 38, sol: "r7brbr3.",
		hint: "Water flows into a pipe and comes out of the other end with the same number.",
		map: [
			"####################",
			"#@.....#...........#",
			"####1###...........#",
			"#......#.......*...#",
			"#......#......###..#",
			"#......1.....#...G.#",
			"####################"] },
	{ id: 8, name: "Tailwind", par: 45, sol: "rb.13r3br2",
		hint: "Fans blow steam along.",
		map: [
			"######################",
			"############C#########",
			">....*...............#",
			"###=########.#########",
			"#..........#.........#",
			"#@.H.......#....#.G..#",
			"######################"] },
	{ id: 9, name: "Change of State", shifts: 1, par: 47, sol: "r5I.3l.2r11",
		hint: "Press 1, 2 or 3 to become water, ice or steam. Each change uses one crystal.",
		map: [
			"##################",
			"#@...............#",
			"######~~##########",
			"#................#",
			"#.........*...G..#",
			"###H##############",
			"##################"] },
	{ id: 10, name: "Down Draft", par: 47, sol: "r.4r12.4r2",
		hint: "A fan in the ceiling blows steam down. You can still drift sideways.",
		map: [
			"##############v#####",
			"#..........*.......#",
			"#.=###########=#####",
			"#..#.........#.....#",
			"#..#.........#.....#",
			"#@.#.........C..G..#",
			"##H#################"] },
	{ id: 11, name: "Two Floors", par: 59, sol: "r3.3r5l3al2br9.3r5",
		hint: "Heat, cool, heat again.",
		map: [
			"#################C##",
			"#.................G#",
			"#########C###=######",
			"#..................#",
			"#..*...............#",
			"####=########H######",
			"#..................#",
			"#@.................#",
			"####H###############"] },
	{ id: 12, name: "Cold Chain", par: 63, sol: "r2.16l.5l.2l11b",
		hint: "Freeze, slide, press, fall, melt, flow.",
		map: [
			"########################",
			"#@...........*.....#.G.#",
			"##CC#ooooooooo#D##L#1###",
			"#..................#####",
			"#1.................#####",
			"############H###########"] },
	{ id: 13, name: "Crosswind", par: 52, sol: ".23l2alr",
		hint: "Where two winds meet, the one from the ceiling wins.",
		map: [
			"#####v################",
			"#....................<",
			"#####=#############=##",
			"#.......#.........#..#",
			"#*......#.........#..#",
			"#.G...C.#.........#@.#",
			"###################H##"] },
	{ id: 14, name: "Behind Bars", par: 63, sol: "r2.8l.9rbr4br12",
		hint: "Water and steam slip between bars. Ice is too big.",
		map: [
			"######################",
			"#.......*.......#....#",
			"#.@.........|...D...G#",
			"#H#CC######L##########",
			"######################"] },
	{ id: 15, name: "Two Crystals", shifts: 2, par: 57, sol: "jSr10l5I.4lr10",
		hint: "Two changes. Choose where you spend them.",
		map: [
			"####################",
			"#..........*.......#",
			"#..................#",
			"#=####~~~###########",
			"#@.#...............#",
			"####...............#",
			"####...........G...#",
			"#####H##############",
			"####################"] },
	{ id: 16, name: "Boiler Room", par: 44, sol: "r14.2br3",
		hint: "A hop clears two heaters. Three is too many for water.",
		map: [
			"###############C#####",
			"#...................#",
			"#....*..............#",
			"#@.................G#",
			"####HH#HH#HHHH##HH###",
			"#####################"] },
	{ id: 17, name: "Weather Machine", par: 90, sol: "l.28r.7l.4r.5r8",
		hint: "Rise, blow, rain, freeze, fall, melt.",
		map: [
			"#C#######################",
			"#.......*...............<",
			"#.####################=##",
			"#.####################..#",
			"#..........###########..#",
			"#C####~###############.@#",
			"##........#.........##H##",
			"##*.......D.....G...#####",
			"######L#H################",
			"#########################"] },
	{ id: 18, name: "Full Cycle", form: "i", par: 104, sol: "r.7l.5r.7r9br6br8.16l2",
		hint: "You start frozen. Everything you have learned, once more.",
		map: [
			"###################v######",
			"#@.....#.............*...<",
			"######~############=###.##",
			"#.......#....####....##.##",
			"#.*.....D...1####....##.##",
			"######L##H#######G..C##.##",
			"#######################.##",
			"#######################=##",
			"#........*..............##",
			"#1......................##",
			"########oo#####oo######H##",
			"##########################"] }
	];

	/* ---------- parsing ---------- */
	D.parse = function (lv) {
		var rows = lv.map.slice(), H = rows.length, W = 0, i, x, y;
		for (i = 0; i < H; i++) W = Math.max(W, rows[i].length);
		var g = [], L = { id: lv.id, name: lv.name, W: W, H: H, g: g, flakes: [], frag: [], pipes: {}, fans: [], doors: 0, sx: 1, sy: 1,
			shifts: lv.shifts || 0, form: lv.form || "w", par: lv.par || 0, idx: {} };
		for (y = 0; y < H; y++) {
			for (x = 0; x < W; x++) {
				var c = rows[y].charAt(x) || "#";
				if (c === " ") c = ".";
				if (c === "@") { L.sx = x; L.sy = y; c = "."; }
				if (c === "*") { L.idx[y * W + x] = L.flakes.length; L.flakes.push([x, y]); }
				if (c === "~") { L.idx[y * W + x] = L.frag.length; L.frag.push([x, y]); }
				if (c === "D") L.doors++;
				if (/[1-4]/.test(c)) (L.pipes[c] = L.pipes[c] || []).push([x, y]);
				if (c === ">" || c === "<" || c === "v") L.fans.push([x, y, c === ">" ? 1 : c === "<" ? -1 : 0, c === "v" ? 1 : 0]);
				g.push(c);
			}
		}
		L.partner = {};
		for (var k in L.pipes) {
			var p = L.pipes[k];
			if (p.length !== 2) throw new Error("level " + lv.id + ": pipe " + k + " needs two ends");
			L.partner[p[0][1] * W + p[0][0]] = p[1]; L.partner[p[1][1] * W + p[1][0]] = p[0];
		}
		return L;
	};
	function T(L, x, y) { return (x < 0 || y < 0 || x >= L.W || y >= L.H) ? "#" : L.g[y * L.W + x]; }
	D.tile = T;

	/* Is (x, y) closed to this form, in state s? */
	function solid(L, s, x, y, f) {
		var c = T(L, x, y);
		switch (c) {
			case "#": case "H": case "C": case "o": case "_": case "L": case ">": case "<": case "v": return true;
			case "~": return !(s.brk & (1 << L.idx[y * L.W + x]));
			case "D": return !s.open;
			case "=": case "|": return f === "i";
			case "1": case "2": case "3": case "4": return f !== "w";
			default: return false;
		}
	}
	D.solid = solid;
	/* wind at (x, y): [dx, dy] of the first fan whose air reaches the cell (air stops at anything closed to steam) */
	function wind(L, s, x, y) {
		for (var i = 0; i < L.fans.length; i++) {
			var f = L.fans[i], cx = f[0] + f[2], cy = f[1] + f[3], n = 0;
			while (n++ < 64 && !solid(L, s, cx, cy, "s")) {
				if (cx === x && cy === y) return [f[2], f[3]];
				cx += f[2]; cy += f[3];
			}
		}
		return null;
	}
	D.wind = wind;

	D.start = function (L) {
		var s = { x: L.sx, y: L.sy, f: L.form, vx: 0, hang: 0, lock: -1, ch: L.shifts, flk: 0, brk: 0, lat: 0, open: false, t: 0, won: false, dead: "", ev: [], fall: 0 };
		return s;
	};
	function clone(s) {
		return { x: s.x, y: s.y, f: s.f, vx: s.vx, hang: s.hang, lock: s.lock, ch: s.ch, flk: s.flk, brk: s.brk, lat: s.lat, open: s.open, t: s.t,
			won: s.won, dead: s.dead, ev: [], fall: s.fall };
	}
	D.clone = clone;
	D.key = function (s) { return s.x + "," + s.y + s.f + s.vx + "," + s.hang + "," + s.lock + "," + s.ch + "," + s.flk + "," + s.brk + "," + s.lat + (s.open ? 1 : 0); };
	D.actions = function (s) { return s.ch > 0 ? [".", "l", "r", "j", "a", "b", "W", "I", "S"] : [".", "l", "r", "j", "a", "b"]; };

	/* one tick */
	D.step = function (L, s0, a) {
		var s = clone(s0); s.t++;
		if (s.won || s.dead) return s;
		var dir = (a === "l" || a === "a") ? -1 : (a === "r" || a === "b") ? 1 : 0;
		var jump = a === "j" || a === "a" || a === "b";
		var want = a === "W" ? "w" : a === "I" ? "i" : a === "S" ? "s" : null;
		if (want && want !== s.f && s.ch > 0) {
			if (solid(L, s, s.x, s.y, want)) s.ev.push("nope");
			else { s.f = want; s.ch--; s.vx = 0; s.hang = 0; s.ev.push("shift-" + want); }
		}
		var x0 = s.x, y0 = s.y;
		if (s.f === "w") {
			var jumped = false;
			if (jump && s.hang === 0 && solid(L, s, s.x, s.y + 1, "w") && !solid(L, s, s.x, s.y - 1, "w")) { s.y--; s.hang = 1; jumped = true; s.ev.push("hop"); }
			if (dir && !solid(L, s, s.x + dir, s.y, "w")) s.x += dir;
			if (!jumped) {
				if (s.hang > 0) s.hang--;
				else if (!solid(L, s, s.x, s.y + 1, "w")) { s.y++; s.fall++; }
			}
		} else if (s.f === "i") {
			if (!solid(L, s, s.x, s.y + 1, "i")) { s.y++; s.vx = 0; s.fall++; }
			else {
				if (s.vx === 0 && dir) s.vx = dir;
				if (s.vx) { if (!solid(L, s, s.x + s.vx, s.y, "i")) { s.x += s.vx; s.ev.push("slide"); } else { s.vx = 0; s.ev.push("bump"); } }
			}
		} else {
			var w = wind(L, s, s.x, s.y);
			if (w) {
				if (!solid(L, s, s.x + w[0], s.y + w[1], "s")) { s.x += w[0]; s.y += w[1]; }
				if (w[0] === 0 && dir && !solid(L, s, s.x + dir, s.y, "s")) s.x += dir;
			}
			else {
				if (dir && !solid(L, s, s.x + dir, s.y, "s")) s.x += dir;
				if (!solid(L, s, s.x, s.y - 1, "s")) s.y--;
			}
		}
		/* landing */
		if (s.y === y0 && s.fall && s.f !== "s") { if (s.fall > 0) s.ev.push(s.f === "i" ? "thud" : "plip"); s.fall = 0; }
		else if (s.y === y0) s.fall = 0;
		/* pipes */
		var here = T(L, s.x, s.y), id = s.y * L.W + s.x;
		if (s.f === "w" && /[1-4]/.test(here)) {
			if (s.lock !== id) { var p = L.partner[id]; s.x = p[0]; s.y = p[1]; s.lock = p[1] * L.W + p[0]; s.ev.push("pipe"); s.hang = 0; }
		} else s.lock = -1;
		here = T(L, s.x, s.y);
		/* effects of where it stands */
		if (here === "*") { var fi = L.idx[s.y * L.W + s.x]; if (!(s.flk & (1 << fi))) { s.flk |= 1 << fi; s.ev.push("flake"); } }
		if (s.f === "w" && here === "G") { s.won = true; s.ev.push("win"); return s; }
		var below = T(L, s.x, s.y + 1), above = T(L, s.x, s.y - 1);
		var grounded = s.f !== "s" && solid(L, s, s.x, s.y + 1, s.f);
		if (grounded && s.f === "w" && below === "o") { s.dead = "drain"; s.ev.push("lost"); return s; }
		if (grounded && s.f === "i" && below === "~") { s.brk |= 1 << L.idx[(s.y + 1) * L.W + s.x]; s.ev.push("crack"); }
		if (grounded && s.f === "i" && below === "L") s.lat = 1;
		if (grounded && below === "H") {
			if (s.f === "i") { s.f = "w"; s.vx = 0; s.ev.push("melt"); }
			else if (s.f === "w") { s.f = "s"; s.hang = 0; s.ev.push("boil"); }
		} else if (s.f === "s" && (above === "C" || T(L, s.x - 1, s.y) === "C" || T(L, s.x + 1, s.y) === "C")) { s.f = "w"; s.ev.push("condense"); }
		else if (grounded && s.f === "w" && below === "C") { s.f = "i"; s.vx = 0; s.ev.push("freeze"); }
		/* doors */
		var pressed = s.f === "i" && solid(L, s, s.x, s.y + 1, "i") && (below === "_" || below === "L");
		var was = s.open;
		s.open = !!(pressed || s.lat || (s.open && T(L, s.x, s.y) === "D"));
		if (L.doors && was !== s.open) s.ev.push(s.open ? "door-open" : "door-shut");
		return s;
	};

	/* ---------- run-length solutions ---------- */
	D.encode = function (acts) {
		var out = "", i = 0;
		while (i < acts.length) { var c = acts[i], n = 1; while (acts[i + n] === c) n++; out += c + (n > 1 ? n : ""); i += n; }
		return out;
	};
	D.decode = function (str) {
		var out = [], re = /([.lrjabWIS])(\d*)/g, m;
		while ((m = re.exec(str))) { var n = m[2] ? +m[2] : 1; for (var i = 0; i < n; i++) out.push(m[1]); }
		return out;
	};
	D.replay = function (L, sol) {
		var s = D.start(L), acts = D.decode(sol);
		for (var i = 0; i < acts.length && !s.won && !s.dead; i++) s = D.step(L, s, acts[i]);
		return s;
	};

	/* Breadth-first solver: the fewest ticks to the seed (all snowflakes too when all = true). */
	D.solve = function (L, all, maxStates) {
		var need = (1 << L.flakes.length) - 1, s0 = D.start(L), seen = {}, q = [s0], prev = [null], act = [null], head = 0;
		seen[D.key(s0)] = 1; maxStates = maxStates || 400000;
		while (head < q.length && q.length < maxStates) {
			var s = q[head], acts = D.actions(s);
			for (var i = 0; i < acts.length; i++) {
				var n = D.step(L, s, acts[i]);
				if (n.dead) continue;
				if (n.won) {
					if (all && n.flk !== need) continue;
					var path = [acts[i]], k = head;
					while (prev[k] !== null) { path.push(act[k]); k = prev[k]; }
					return path.reverse();
				}
				var key = D.key(n);
				if (seen[key]) continue;
				seen[key] = 1; q.push(n); prev.push(head); act.push(acts[i]);
			}
			head++;
		}
		return null;
	};

	/* ---------- stars and times ---------- */
	D.stars = function (L, s) {
		if (!s.won) return 0;
		var n = 1;
		if (s.flk === (1 << L.flakes.length) - 1) n++;
		if (s.t <= L.par) n++;
		return n;
	};
	D.fmt = function (ticks) {
		var ms = ticks * D.TICK, sec = Math.floor(ms / 1000), m = Math.floor(sec / 60);
		return m + ":" + String(sec % 60).padStart(2, "0") + "." + Math.floor((ms % 1000) / 100);
	};

	if (typeof module !== "undefined" && module.exports) module.exports = D;
	else root.MESDroplet = D;
})(this);
