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

/* MES Droplet page (mes.fm/droplet). Rules and levels: lib.js (window.MESDroplet). The world steps every D.TICK ms; this file reads
   the keys / touch buttons / gamepad, steps it, and draws between ticks on one canvas. Progress (stars, best times) is kept in
   localStorage "mes-droplet:v1". Debug: window.MESDropletDebug (load(i), tick(n) for a hidden pane where rAF does not run, state()). */
(function () {
	"use strict";
	var D = window.MESDroplet;
	var root = document.getElementById("dp");
	if (!D || !root) return;
	var $ = function (id) { return document.getElementById(id); };
	var COARSE = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
	var LS = "mes-droplet:v1";
	var S = { best: {}, stars: {}, cur: 0, snd: true, any: false, touch: null };
	try { var sv = JSON.parse(localStorage.getItem(LS) || "null"); if (sv && typeof sv === "object") for (var k in S) if (sv[k] !== undefined) S[k] = sv[k]; } catch (e) {}
	function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) {} }
	var toastT;
	function toast(m) { var t = $("dp-toast"); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 3200); }
	function now() { return performance.now(); }

	/* ---------- sound: tiny synth, no files ---------- */
	var AC = null, master = null;
	function audio() {
		if (AC) { if (AC.state === "suspended") AC.resume(); return AC; }
		var C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
		AC = new C(); master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination); return AC;
	}
	function tone(f, dur, type, vol, f2, when) {
		if (!S.snd || !AC) return;
		var t = AC.currentTime + (when || 0), o = AC.createOscillator(), g = AC.createGain();
		o.type = type || "sine"; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
		g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
		o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
	}
	function noise(dur, vol, hp) {
		if (!S.snd || !AC) return;
		var n = Math.floor(AC.sampleRate * dur), b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
		for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
		var src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
		f.type = "highpass"; f.frequency.value = hp || 1200; g.gain.value = vol || 0.15;
		src.buffer = b; src.connect(f); f.connect(g); g.connect(master); src.start();
	}
	var SND = {
		hop: function () { tone(520, 0.12, "sine", 0.18, 900); },
		plip: function () { tone(900, 0.06, "sine", 0.12, 500); },
		thud: function () { tone(140, 0.12, "triangle", 0.3, 70); },
		slide: function () {},
		bump: function () { tone(180, 0.08, "square", 0.08, 120); },
		boil: function () { noise(0.4, 0.12, 2000); tone(300, 0.3, "sine", 0.08, 700); },
		melt: function () { tone(700, 0.25, "sine", 0.12, 350); },
		freeze: function () { tone(1600, 0.1, "triangle", 0.1, 2400); tone(2200, 0.12, "triangle", 0.08, 3000, 0.06); },
		condense: function () { tone(1200, 0.08, "sine", 0.12, 600); tone(900, 0.08, "sine", 0.1, 450, 0.08); },
		crack: function () { noise(0.25, 0.3, 300); tone(90, 0.2, "sawtooth", 0.12, 50); },
		flake: function () { tone(1320, 0.12, "sine", 0.14); tone(1760, 0.18, "sine", 0.12, null, 0.08); },
		pipe: function () { tone(260, 0.25, "sine", 0.16, 520); },
		"door-open": function () { tone(330, 0.15, "square", 0.08, 660); },
		"door-shut": function () { tone(330, 0.15, "square", 0.06, 165); },
		lost: function () { tone(400, 0.5, "sine", 0.2, 80); },
		win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.25, "triangle", 0.16, null, i * 0.1); }); },
		nope: function () { tone(160, 0.12, "square", 0.08); },
		"shift-w": function () { SND.melt(); }, "shift-i": function () { SND.freeze(); }, "shift-s": function () { SND.boil(); }
	};

	/* ---------- game ---------- */
	var G = { i: 0, L: null, s: null, p: null, acc: 0, last: 0, state: "intro", demo: null, fx: [], shown: 0, flash: 0 };
	var IN = { l: false, r: false, tapL: 0, tapR: 0, jump: false, shift: null };
	function lvAt(i) { return D.LEVELS[Math.max(0, Math.min(D.LEVELS.length - 1, i))]; }
	function unlocked(i) { return S.any || i === 0 || !!S.stars[D.LEVELS[i - 1].id] || !!S.stars[D.LEVELS[i].id]; }
	function load(i, opts) {
		opts = opts || {};
		G.i = Math.max(0, Math.min(D.LEVELS.length - 1, i)); S.cur = G.i; save();
		G.L = D.parse(lvAt(G.i)); G.s = D.start(G.L); G.p = G.s; G.acc = 0; G.fx = []; G.demo = null;
		IN.jump = false; IN.shift = null; IN.tapL = IN.tapR = 0;
		var lv = lvAt(G.i);
		$("dp-lvname").textContent = (G.i + 1) + ". " + lv.name;
		$("dp-touch").classList.toggle("dp-noform", !G.L.shifts);
		layout(); renderPick();
		if (opts.demo) { G.demo = { acts: D.decode(lv.sol), n: 0 }; G.state = "play"; hideOv(); status("Showing a solution. Press R to try it yourself."); }
		else if (opts.go) { G.state = "play"; hideOv(); status(lv.hint); }
		else intro();
		draw(0);
	}
	function intro() {
		var lv = lvAt(G.i), b = S.best[lv.id];
		G.state = "intro";
		showOv("<small>Level " + (G.i + 1) + " of " + D.LEVELS.length + "</small><b>" + esc(lv.name) + "</b><p>" + esc(lv.hint) + "</p>" +
			(G.L.shifts ? "<p class='dp-ovsub'>Crystals: " + G.L.shifts + " (press 1, 2 or 3)</p>" : "") +
			"<p class='dp-ovsub'>Par " + D.fmt(G.L.par) + (b ? " · your best " + D.fmt(b) + " " + starTxt(S.stars[lv.id] || 0) : "") + "</p>" +
			"<div class='dp-ovbtns'><button type='button' class='dp-ovbtn' data-a='go'>▶ Play</button><button type='button' class='dp-ovbtn dp-ovbtn--ghost' data-a='levels'>☰ Levels</button></div>");
		status(lv.hint);
	}
	function starTxt(n) { return "★★★".slice(0, n) + "☆☆☆".slice(0, 3 - n); }
	function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function status(t) { $("dp-status").textContent = t || ""; }
	function showOv(html) { var o = $("dp-ov"); o.innerHTML = html; o.hidden = false; var b = o.querySelector(".dp-ovbtn"); if (b && !COARSE) setTimeout(function () { b.focus({ preventScroll: true }); }, 30); }
	function hideOv() { $("dp-ov").hidden = true; $("dp-stage").focus({ preventScroll: true }); }
	$("dp-ov").addEventListener("click", function (e) {
		var b = e.target.closest("[data-a]"); if (!b) return; audio();
		var a = b.getAttribute("data-a");
		if (a === "go") { G.state = "play"; hideOv(); }
		else if (a === "resume") { G.state = "play"; hideOv(); }
		else if (a === "retry") load(G.i, { go: true });
		else if (a === "next") load(G.i + 1);
		else if (a === "show") load(G.i, { demo: true });
		else if (a === "levels") openPick();
		else if (a === "share") shareScore();
	});
	function pause(on) {
		if (on && G.state === "play") { G.state = "pause"; showOv("<b>Paused</b><div class='dp-ovbtns'><button type='button' class='dp-ovbtn' data-a='resume'>▶ Resume</button><button type='button' class='dp-ovbtn dp-ovbtn--ghost' data-a='retry'>↺ Restart</button><button type='button' class='dp-ovbtn dp-ovbtn--ghost' data-a='levels'>☰ Levels</button></div>"); }
		else if (!on && G.state === "pause") { G.state = "play"; hideOv(); }
	}

	function actionNow() {
		var dir = (IN.l || IN.tapL > 0) && !(IN.r || IN.tapR > 0) ? -1 : (IN.r || IN.tapR > 0) && !(IN.l || IN.tapL > 0) ? 1 : 0;
		if (IN.tapL > 0) IN.tapL--; if (IN.tapR > 0) IN.tapR--;
		if (IN.shift && G.s.ch > 0) { var c = IN.shift; IN.shift = null; return c; }
		IN.shift = null;
		if (IN.jump) { IN.jump = false; return dir < 0 ? "a" : dir > 0 ? "b" : "j"; }
		return dir < 0 ? "l" : dir > 0 ? "r" : ".";
	}
	function tick() {
		var a = G.demo ? (G.demo.acts[G.demo.n++] || ".") : actionNow();
		G.p = G.s; G.s = D.step(G.L, G.s, a);
		G.s.ev.forEach(function (e) { if (SND[e]) SND[e](); effect(e); });
		if (G.s.won) finish();
		else if (G.s.dead) lost();
	}
	function finish() {
		G.state = "won";
		var lv = lvAt(G.i), st = D.stars(G.L, G.s), demo = !!G.demo, nb = false;
		if (!demo) {
			if (!S.best[lv.id] || G.s.t < S.best[lv.id]) { S.best[lv.id] = G.s.t; nb = true; }
			if (st > (S.stars[lv.id] || 0)) S.stars[lv.id] = st;
			save(); renderPick();
		}
		var nf = 0; for (var i = 0; i < G.L.flakes.length; i++) if (G.s.flk & (1 << i)) nf++;
		var last = G.i >= D.LEVELS.length - 1;
		setTimeout(function () {
			if (G.state !== "won") return;
			showOv("<b>" + (demo ? "That's one way" : last ? "You did it all!" : "The seed drinks!") + "</b><p class='dp-stars'>" + starTxt(demo ? 0 : st) + "</p>" +
				"<p>Time " + D.fmt(G.s.t) + " (par " + D.fmt(G.L.par) + ") · snowflakes " + nf + " / " + G.L.flakes.length + (nb && !demo ? " · <span class='dp-newbest'>new best</span>" : "") + "</p>" +
				(demo ? "<p class='dp-ovsub'>A watched solution doesn't count. Now you try.</p>" : "") +
				"<div class='dp-ovbtns'>" + (!last ? "<button type='button' class='dp-ovbtn' data-a='" + (demo ? "retry" : "next") + "'>" + (demo ? "▶ My turn" : "▶ Next level") + "</button>" : "") +
				"<button type='button' class='dp-ovbtn dp-ovbtn--ghost' data-a='retry'>↺ Again</button><button type='button' class='dp-ovbtn dp-ovbtn--ghost' data-a='levels'>☰ Levels</button>" + (!demo && window.MESScoreShare ? "<button type='button' class='dp-ovbtn dp-ovbtn--ghost' data-a='share'>" + MESScoreShare.label() + "</button>" : "") + "</div>");
		}, 700);
	}
	/* the picture + text for "Share my score" (main_js/score-share.js) */
	function shareScore() {
		var lv = lvAt(G.i), st = D.stars(G.L, G.s), nf = 0, x = OX, y = OY, w = TS * G.L.W, h = TS * G.L.H; for (var i = 0; i < G.L.flakes.length; i++) if (G.s.flk & (1 << i)) nf++;
		var shot = document.createElement("canvas"); shot.width = cv.width; shot.height = cv.height; shot.getContext("2d").drawImage(cv, 0, 0);
		MESScoreShare.open({
			game: "droplet", name: "MES Droplet", accent: "#0b6fb8", icon: "/droplet/img/logo.png", tag: "droplet", url: "https://mes.fm/droplet?level=" + (G.i + 1),
			title: "★★★".slice(0, st) + "☆☆☆".slice(st), sub: "Level " + (G.i + 1) + ": " + lv.name,
			stats: [["Time", D.fmt(G.s.t)], ["Par", D.fmt(G.L.par)]].concat(G.L.flakes.length ? [["Snowflakes", nf + " / " + G.L.flakes.length]] : []),
			text: "💧 I finished level " + (G.i + 1) + " (" + lv.name + ") in " + D.fmt(G.s.t) + " with " + st + " star" + (st === 1 ? "" : "s") + " in MES Droplet!",
			board: { w: w, h: h, draw: function (c) { c.drawImage(shot, x * DPR, y * DPR, w * DPR, h * DPR, 0, 0, w, h); } }
		});
	}
	function lost() {
		G.state = "lost";
		setTimeout(function () {
			showOv("<b>Down the drain</b><p>Water can't cross a drain. Ice can slide over one.</p><div class='dp-ovbtns'><button type='button' class='dp-ovbtn' data-a='retry'>↺ Try again</button><button type='button' class='dp-ovbtn dp-ovbtn--ghost' data-a='show'>💡 Show me</button></div>");
		}, 500);
	}

	/* ---------- effects (particles) ---------- */
	function effect(e) {
		var x = G.s.x + 0.5, y = G.s.y + 0.5, n, c;
		var mk = function (n, col, sp, up, life) { for (var i = 0; i < n; i++) G.fx.push({ x: x, y: y, vx: (Math.random() - 0.5) * sp, vy: (Math.random() - 0.5) * sp - up, life: life, t: 0, c: col, r: 0.05 + Math.random() * 0.07 }); };
		if (e === "boil" || e === "shift-s") mk(14, "#ffffff", 3, 2, 0.8);
		else if (e === "freeze" || e === "shift-i") mk(14, "#c8f1ff", 4, 0, 0.6);
		else if (e === "melt" || e === "condense" || e === "shift-w") mk(10, "#5ab4ff", 3, -1, 0.6);
		else if (e === "crack") { y += 1; mk(16, "#8a6d4b", 5, 1, 0.9); }
		else if (e === "flake") mk(16, "#ffffff", 5, 0, 0.7);
		else if (e === "plip") { y += 0.4; mk(6, "#7cc4ff", 3, 1.5, 0.4); }
		else if (e === "win") { mk(30, "#7ed957", 6, 3, 1.4); mk(16, "#ffd43b", 6, 3, 1.4); }
		else if (e === "lost") mk(20, "#2b6cb0", 2, -2, 0.8);
		if (e === "crack" || e === "thud") G.flash = 0.18;
	}

	/* ---------- input ---------- */
	var KEYS = { ArrowLeft: "L", KeyA: "L", ArrowRight: "R", KeyD: "R", ArrowUp: "J", KeyW: "J", Space: "J", KeyZ: "J", Digit1: "W", Numpad1: "W", Digit2: "I", Numpad2: "I", Digit3: "S", Numpad3: "S" };
	function press(k, down) {
		if (k === "L") { if (down && !IN.l) IN.tapL = 1; IN.l = down; }
		else if (k === "R") { if (down && !IN.r) IN.tapR = 1; IN.r = down; }
		else if (k === "J") { if (down) IN.jump = true; }
		else if (down && (k === "W" || k === "I" || k === "S")) { if (G.L && !G.L.shifts) { status("This level has no crystals: use heaters and coolers to change form."); SND.nope(); } else IN.shift = k; }
	}
	function inGame(e) { var t = e.target; return !(t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable)); }
	function gameOnScreen() { var r = $("dp-stage").getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; }
	document.addEventListener("keydown", function (e) {
		if (!inGame(e) || e.ctrlKey || e.metaKey || e.altKey) return;
		if (!gameOnScreen()) return;
		var k = KEYS[e.code];
		if (k) {
			audio();
			if (G.state === "intro" && (k === "J" || e.code === "Space")) { G.state = "play"; hideOv(); e.preventDefault(); return; }
			if (G.state === "play" && !G.demo) press(k, true);
			e.preventDefault(); return;
		}
		if (e.code === "KeyR") { audio(); load(G.i, { go: true }); e.preventDefault(); }
		else if (e.code === "KeyP" || e.code === "Escape") { if (G.state === "play") pause(true); else if (G.state === "pause") pause(false); }
		else if (e.code === "KeyN") { if (S.any || S.stars[lvAt(G.i).id]) load(G.i + 1); }
		else if (e.code === "KeyL") openPick();
		else if (e.code === "KeyM") setSnd(!S.snd);
		else if (e.code === "Enter" && G.state === "intro") { G.state = "play"; hideOv(); e.preventDefault(); }
	});
	document.addEventListener("keyup", function (e) { var k = KEYS[e.code]; if (k === "L" || k === "R") press(k, false); });
	window.addEventListener("blur", function () { IN.l = IN.r = false; if (G.state === "play" && !G.demo) pause(true); });
	document.addEventListener("visibilitychange", function () { if (document.hidden) { IN.l = IN.r = false; if (G.state === "play" && !G.demo) pause(true); } });
	[].forEach.call(document.querySelectorAll("#dp-touch button"), function (b) {
		var k = b.getAttribute("data-k");
		function dn(e) { e.preventDefault(); audio(); b.classList.add("on"); if (G.state === "intro") { G.state = "play"; hideOv(); } if (G.state === "play" && !G.demo) press(k, true); try { b.setPointerCapture(e.pointerId); } catch (x) {} }
		function up(e) { b.classList.remove("on"); press(k, false); }
		b.addEventListener("pointerdown", dn); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); b.addEventListener("lostpointercapture", up);
		b.addEventListener("contextmenu", function (e) { e.preventDefault(); });
	});
	var PAD = { l: false, r: false, a: false, x: false, y: false, b: false, st: false, bk: false };
	function pollPad() {
		var ps = navigator.getGamepads ? navigator.getGamepads() : [], p = null;
		for (var i = 0; i < ps.length; i++) if (ps[i] && ps[i].connected) { p = ps[i]; break; }
		if (!p) return;
		var bt = function (n) { return !!(p.buttons[n] && p.buttons[n].pressed); }, ax = p.axes[0] || 0;
		var l = bt(14) || ax < -0.45, r = bt(15) || ax > 0.45;
		if (l !== PAD.l) { if (G.state === "play" && !G.demo) press("L", l); PAD.l = l; }
		if (r !== PAD.r) { if (G.state === "play" && !G.demo) press("R", r); PAD.r = r; }
		[["a", 0, "J"], ["x", 2, "W"], ["y", 3, "I"], ["b", 1, "S"], ["up", 12, "J"]].forEach(function (m) {
			var on = bt(m[1]);
			if (on && !PAD[m[0]]) { audio(); if (G.state === "intro" && m[2] === "J") { G.state = "play"; hideOv(); } else if (G.state === "play" && !G.demo) press(m[2], true); }
			PAD[m[0]] = on;
		});
		var st = bt(9), bk = bt(8);
		if (st && !PAD.st) { if (G.state === "play") pause(true); else if (G.state === "pause") pause(false); else if (G.state === "intro") { G.state = "play"; hideOv(); } else if (G.state === "won") load(G.i + 1); }
		if (bk && !PAD.bk) load(G.i, { go: true });
		PAD.st = st; PAD.bk = bk;
	}

	/* ---------- buttons ---------- */
	$("dp-restart").addEventListener("click", function () { audio(); load(G.i, { go: true }); });
	$("dp-pause").addEventListener("click", function () { if (G.state === "play") pause(true); else if (G.state === "pause") pause(false); });
	$("dp-show").addEventListener("click", function () { audio(); load(G.i, { demo: true }); });
	function setSnd(on) { S.snd = on; save(); var b = $("dp-snd"); b.setAttribute("aria-pressed", on ? "true" : "false"); b.textContent = on ? "🔊 Sound" : "🔇 Sound"; if (on) audio(); }
	$("dp-snd").addEventListener("click", function () { setSnd(!S.snd); });
	setSnd(S.snd);
	$("dp-levels").addEventListener("click", openPick);
	function openPick() { if (G.state === "play" && !G.demo) pause(true); var p = $("dp-pick"); p.scrollIntoView({ behavior: "smooth", block: "start" }); var b = p.querySelector(".dp-lv.cur") || p.querySelector(".dp-lv"); if (b) setTimeout(function () { b.focus({ preventScroll: true }); }, 400); }
	function renderPick() {
		var html = "", tot = 0;
		D.LEVELS.forEach(function (lv, i) {
			var st = S.stars[lv.id] || 0, ok = unlocked(i), b = S.best[lv.id]; tot += st;
			html += "<button type='button' class='dp-lv" + (i === G.i ? " cur" : "") + (st ? " done" : "") + "' data-i='" + i + "'" + (ok ? "" : " disabled") + ">" +
				"<span class='dp-lvn'>" + (i + 1) + "</span><span class='dp-lvt'>" + esc(lv.name) + "</span><span class='dp-lvs' aria-label='" + st + " stars'>" + (ok ? starTxt(st) : "🔒") + "</span>" +
				"<span class='dp-lvb'>" + (b ? D.fmt(b) : ok ? "par " + D.fmt(D.parse(lv).par) : "") + "</span></button>";
		});
		$("dp-grid").innerHTML = html;
		$("dp-total").textContent = "★ " + tot + " / " + D.LEVELS.length * 3;
	}
	$("dp-grid").addEventListener("click", function (e) {
		var b = e.target.closest(".dp-lv"); if (!b || b.disabled) return; audio();
		load(+b.getAttribute("data-i"));
		$("dp-view").scrollIntoView({ behavior: "smooth", block: "start" });
	});
	$("dp-any").checked = !!S.any;
	$("dp-any").addEventListener("change", function () { S.any = this.checked; save(); renderPick(); });
	function touchOn() { return S.touch === null ? COARSE : !!S.touch; }
	function applyTouch() { $("dp-touch").hidden = !touchOn(); $("dp-touchon").checked = touchOn(); layout(); }
	$("dp-touchon").addEventListener("change", function () { S.touch = this.checked; save(); applyTouch(); });
	$("dp-reset").addEventListener("click", function () {
		if (!confirm("Forget all your stars and best times in this browser?")) return;
		S.best = {}; S.stars = {}; save(); renderPick(); toast("Stars and times forgotten.");
	});

	/* ---------- drawing ---------- */
	var view = $("dp-view");
	var cv = $("dp-cv"), ctx = cv.getContext("2d"), stage = $("dp-stage"), VW = 0, VH = 0, DPR = 1, TS = 32, OX = 0, OY = 0;
	/* outside Fill window, the board is only as tall as the level needs at this width (a wide level on a phone leaves no empty sky) */
	function fitHeight() {
		if (!G.L) return;
		var w = stage.clientWidth, want = Math.round(34 + 14 + w / G.L.W * G.L.H), max = Math.min(innerHeight * 0.72, 640);
		stage.style.setProperty("--dp-fit", Math.max(300, Math.min(max, want)) + "px");
	}
	function layout() {
		fitHeight();
		var r = stage.getBoundingClientRect(); DPR = Math.min(2, window.devicePixelRatio || 1);
		VW = Math.max(1, r.width); VH = Math.max(1, r.height);
		cv.width = Math.round(VW * DPR); cv.height = Math.round(VH * DPR);
		if (G.L) { var top = 34; TS = Math.floor(Math.min(VW / G.L.W, (VH - top - 6) / G.L.H)); TS = Math.max(8, TS); OX = Math.floor((VW - TS * G.L.W) / 2); OY = top + Math.floor((VH - top - TS * G.L.H) / 2); }
	}
	function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
	function wallAt(x, y) { var c = D.tile(G.L, x, y); return c === "#"; }
	function drawTile(c, x, y, t, s) {
		var px = OX + x * TS, py = OY + y * TS, T = TS;
		switch (c) {
			case "#": {
				var g = ctx.createLinearGradient(px, py, px, py + T); g.addColorStop(0, "#5b6b84"); g.addColorStop(1, "#46546b");
				ctx.fillStyle = g; ctx.fillRect(px, py, T + 0.5, T + 0.5);
				if (!wallAt(x, y - 1)) { ctx.fillStyle = "#6fb36a"; ctx.fillRect(px, py, T + 0.5, Math.max(2, T * 0.16)); ctx.fillStyle = "#5c9a58"; ctx.fillRect(px, py + T * 0.16, T + 0.5, Math.max(1, T * 0.05)); }
				ctx.fillStyle = "rgba(0,0,0,0.12)"; if ((x * 7 + y * 3) % 5 === 0) ctx.fillRect(px + T * 0.2, py + T * 0.5, T * 0.25, T * 0.12);
				if ((x * 5 + y * 11) % 7 === 0) ctx.fillRect(px + T * 0.6, py + T * 0.7, T * 0.18, T * 0.1);
				break;
			}
			case "=": ctx.fillStyle = "#8d99ad"; for (var i = 0; i < 4; i++) ctx.fillRect(px + T * (0.06 + i * 0.25), py + T * 0.05, T * 0.12, T * 0.3); ctx.fillRect(px, py + T * 0.05, T, T * 0.07); break;
			case "|": ctx.fillStyle = "#8d99ad"; for (var j = 0; j < 4; j++) ctx.fillRect(px + T * 0.08, py + T * (0.06 + j * 0.25), T * 0.84, T * 0.1); ctx.fillRect(px + T * 0.04, py, T * 0.08, T); ctx.fillRect(px + T * 0.88, py, T * 0.08, T); break;
			case "~": {
				var broke = s.brk & (1 << G.L.idx[y * G.L.W + x]); if (broke) break;
				ctx.fillStyle = "#b08a5a"; ctx.fillRect(px, py, T, T * 0.45); ctx.strokeStyle = "#5b4128"; ctx.lineWidth = Math.max(1, T * 0.05);
				ctx.beginPath(); ctx.moveTo(px + T * 0.3, py); ctx.lineTo(px + T * 0.45, py + T * 0.2); ctx.lineTo(px + T * 0.35, py + T * 0.45); ctx.moveTo(px + T * 0.45, py + T * 0.2); ctx.lineTo(px + T * 0.7, py + T * 0.28); ctx.stroke(); break;
			}
			case "H": {
				ctx.fillStyle = "#7a2e1d"; rr(px + 1, py + 1, T - 2, T - 2, T * 0.12); ctx.fill();
				var hg = 0.6 + 0.4 * Math.sin(t * 4 + x); ctx.strokeStyle = "rgba(255," + Math.round(120 + 80 * hg) + ",40,1)"; ctx.lineWidth = Math.max(1.5, T * 0.09);
				ctx.beginPath(); for (var q = 0; q <= 8; q++) { var xx = px + T * (0.15 + q * 0.0875), yy = py + T * (q % 2 ? 0.35 : 0.65); if (q) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy); } ctx.stroke();
				ctx.fillStyle = "rgba(255,140,60," + (0.12 + 0.1 * hg) + ")"; for (var w = 0; w < 3; w++) { var wy = py - ((t * 0.7 + w / 3) % 1) * T * 0.9; ctx.fillRect(px + T * (0.25 + w * 0.22), wy, T * 0.06, T * 0.25); }
				break;
			}
			case "C": {
				ctx.fillStyle = "#cdeefc"; rr(px + 1, py + 1, T - 2, T - 2, T * 0.12); ctx.fill(); ctx.strokeStyle = "#4aa3d8"; ctx.lineWidth = Math.max(1, T * 0.06);
				var cx = px + T / 2, cy = py + T / 2; ctx.beginPath(); for (var a = 0; a < 3; a++) { var an = a * Math.PI / 3; ctx.moveTo(cx - Math.cos(an) * T * 0.3, cy - Math.sin(an) * T * 0.3); ctx.lineTo(cx + Math.cos(an) * T * 0.3, cy + Math.sin(an) * T * 0.3); } ctx.stroke(); break;
			}
			case "o": {
				ctx.fillStyle = "#2a3242"; ctx.fillRect(px, py, T, T); ctx.fillStyle = "#0b0f18"; ctx.beginPath(); ctx.ellipse(px + T / 2, py + T * 0.22, T * 0.4, T * 0.16, 0, 0, 7); ctx.fill();
				ctx.strokeStyle = "#5a6b85"; ctx.lineWidth = Math.max(1, T * 0.05); ctx.beginPath(); ctx.arc(px + T / 2, py + T * 0.22, T * 0.22, t * 3, t * 3 + 4); ctx.stroke(); break;
			}
			case "L": ctx.fillStyle = "#46546b"; ctx.fillRect(px, py, T, T); ctx.fillStyle = s.lat ? "#3ad16f" : "#e0a330"; ctx.fillRect(px + T * 0.12, py + (s.lat ? T * 0.1 : -T * 0.04), T * 0.76, T * 0.16); break;
			case "D": {
				if (s.open) { ctx.strokeStyle = "rgba(160,170,190,0.35)"; ctx.lineWidth = 1; ctx.strokeRect(px + 2, py + 2, T - 4, T - 4); break; }
				ctx.fillStyle = "#3b3f4c"; ctx.fillRect(px + T * 0.08, py, T * 0.84, T); ctx.fillStyle = "#e0a330"; for (var dd = 0; dd < 3; dd++) ctx.fillRect(px + T * (0.18 + dd * 0.25), py, T * 0.1, T); break;
			}
			case ">": case "<": case "v": {
				ctx.fillStyle = "#394357"; ctx.fillRect(px, py, T, T); ctx.save(); ctx.translate(px + T / 2, py + T / 2); ctx.rotate(t * 12); ctx.fillStyle = "#b9c4d6";
				for (var bl = 0; bl < 3; bl++) { ctx.rotate(Math.PI * 2 / 3); ctx.beginPath(); ctx.ellipse(T * 0.18, 0, T * 0.2, T * 0.08, 0, 0, 7); ctx.fill(); } ctx.restore(); break;
			}
			case "1": case "2": case "3": case "4": {
				ctx.fillStyle = "#2f8f6e"; rr(px + T * 0.05, py + T * 0.05, T * 0.9, T * 0.9, T * 0.25); ctx.fill(); ctx.fillStyle = "#0e2e23"; ctx.beginPath(); ctx.arc(px + T / 2, py + T / 2, T * 0.3, 0, 7); ctx.fill();
				ctx.fillStyle = "#d8ffe9"; ctx.font = "700 " + Math.round(T * 0.38) + "px system-ui,sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(c, px + T / 2, py + T / 2 + 1); break;
			}
			case "G": {
				var won = G.s && G.s.won, gr = won ? Math.min(1, (t - G.winT) * 1.5) : 0;
				ctx.fillStyle = "#8b5a35"; ctx.beginPath(); ctx.moveTo(px + T * 0.18, py + T * 0.62); ctx.lineTo(px + T * 0.82, py + T * 0.62); ctx.lineTo(px + T * 0.72, py + T); ctx.lineTo(px + T * 0.28, py + T); ctx.fill();
				ctx.fillStyle = "#6b4226"; ctx.fillRect(px + T * 0.14, py + T * 0.58, T * 0.72, T * 0.1);
				ctx.strokeStyle = "#4caf50"; ctx.lineWidth = Math.max(1.5, T * 0.07); var stem = T * (0.22 + 0.3 * gr), droop = won ? 0 : 0.18 + 0.04 * Math.sin(t * 2);
				ctx.beginPath(); ctx.moveTo(px + T / 2, py + T * 0.6); ctx.quadraticCurveTo(px + T / 2, py + T * 0.6 - stem, px + T * (0.5 + droop), py + T * 0.6 - stem + T * droop * 0.6); ctx.stroke();
				ctx.fillStyle = won ? "#66d36e" : "#9bbf5a"; var tx = px + T * (0.5 + droop), ty = py + T * 0.6 - stem + T * droop * 0.6;
				ctx.beginPath(); ctx.ellipse(tx - T * 0.1, ty, T * 0.12, T * 0.06, -0.5, 0, 7); ctx.ellipse(tx + T * 0.1, ty, T * 0.12, T * 0.06, 0.5, 0, 7); ctx.fill();
				if (gr > 0.6) { ctx.fillStyle = "#ffd43b"; ctx.beginPath(); ctx.arc(px + T / 2, py + T * 0.6 - stem - T * 0.05, T * 0.09 * (gr - 0.5) * 2, 0, 7); ctx.fill(); }
				break;
			}
			case "*": {
				var fi = G.L.idx[y * G.L.W + x]; if (s.flk & (1 << fi)) break;
				ctx.save(); ctx.translate(px + T / 2, py + T / 2 + Math.sin(t * 2 + x) * T * 0.06); ctx.rotate(t * 0.8); ctx.strokeStyle = "#ffffff"; ctx.shadowColor = "#9fe0ff"; ctx.shadowBlur = T * 0.3; ctx.lineWidth = Math.max(1.5, T * 0.07);
				ctx.beginPath(); for (var f = 0; f < 6; f++) { ctx.rotate(Math.PI / 3); ctx.moveTo(0, 0); ctx.lineTo(0, T * 0.3); ctx.moveTo(0, T * 0.18); ctx.lineTo(T * 0.08, T * 0.26); ctx.moveTo(0, T * 0.18); ctx.lineTo(-T * 0.08, T * 0.26); } ctx.stroke(); ctx.restore(); break;
			}
		}
	}
	function drawWind(t, s) {
		ctx.strokeStyle = "rgba(255,255,255,0.28)"; ctx.lineWidth = Math.max(1, TS * 0.04);
		G.L.fans.forEach(function (f, n) {
			var cx = f[0] + f[2], cy = f[1] + f[3], k = 0;
			while (k++ < 64 && !D.solid(G.L, s, cx, cy, "s")) {
				var ph = ((t * 2.2 + k * 0.37 + n) % 1);
				var px = OX + (cx + 0.5 + f[2] * (ph - 0.5)) * TS, py = OY + (cy + 0.5 + f[3] * (ph - 0.5)) * TS;
				ctx.beginPath(); ctx.moveTo(px - f[2] * TS * 0.18 + f[3] * TS * 0.2, py - f[3] * TS * 0.18 + f[2] * TS * 0.2); ctx.lineTo(px + f[3] * TS * 0.2, py + f[2] * TS * 0.2); ctx.stroke();
				cx += f[2]; cy += f[3];
			}
		});
	}
	function drawPlayer(t, a) {
		var s = G.s, p = G.p, T = TS;
		var x = p.x + (s.x - p.x) * a, y = p.y + (s.y - p.y) * a;
		if (Math.abs(s.x - p.x) + Math.abs(s.y - p.y) > 2) { x = s.x; y = s.y; }
		var px = OX + (x + 0.5) * T, py = OY + (y + 0.5) * T, f = s.f, mv = s.x - p.x, fall = s.y - p.y;
		if (s.dead) { ctx.globalAlpha = Math.max(0, 1 - (t - G.deadT) * 2); py += (t - G.deadT) * T * 2; }
		ctx.save(); ctx.translate(px, py);
		if (f === "w") {
			var wob = Math.sin(t * 9) * 0.04, sq = fall > 0 ? 0.12 : fall < 0 ? -0.1 : 0;
			var w = T * (0.42 + wob - sq * 0.5), h = T * (0.4 - wob + sq);
			var g = ctx.createRadialGradient(-T * 0.12, -T * 0.12, T * 0.05, 0, 0, T * 0.5); g.addColorStop(0, "#9fdcff"); g.addColorStop(1, "#1e7fd8");
			ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, T * 0.5 - h * 2 - T * 0.08);
			ctx.bezierCurveTo(w * 0.6, -h * 0.6, w * 1.05, T * 0.1, w * 0.9, T * 0.3); ctx.bezierCurveTo(w * 0.7, T * 0.52, -w * 0.7, T * 0.52, -w * 0.9, T * 0.3);
			ctx.bezierCurveTo(-w * 1.05, T * 0.1, -w * 0.6, -h * 0.6, 0, T * 0.5 - h * 2 - T * 0.08); ctx.fill();
			ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.beginPath(); ctx.ellipse(-w * 0.45, -T * 0.02, T * 0.06, T * 0.1, -0.4, 0, 7); ctx.fill();
			eyes(T, mv, T * 0.16, "#0d2c4a");
		} else if (f === "i") {
			var gi = ctx.createLinearGradient(-T * 0.4, -T * 0.4, T * 0.4, T * 0.4); gi.addColorStop(0, "#f2fcff"); gi.addColorStop(1, "#8fd3f4");
			ctx.fillStyle = gi; rr(-T * 0.44, -T * 0.44, T * 0.88, T * 0.88, T * 0.14); ctx.fill(); ctx.strokeStyle = "#5bb6e3"; ctx.lineWidth = Math.max(1, T * 0.05); ctx.stroke();
			ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.fillRect(-T * 0.32, -T * 0.34, T * 0.26, T * 0.07); ctx.fillRect(-T * 0.32, -T * 0.34, T * 0.07, T * 0.22);
			eyes(T, mv, T * 0.08, "#164a6b");
		} else {
			var ph = t * 2.5;
			ctx.fillStyle = "rgba(245,248,252,0.92)";
			[[0, 0, 0.3], [-0.22, 0.08, 0.2], [0.22, 0.06, 0.22], [-0.08, -0.18, 0.2], [0.14, -0.16, 0.18]].forEach(function (c, i) {
				ctx.beginPath(); ctx.arc(T * (c[0] + Math.sin(ph + i) * 0.03), T * (c[1] + Math.cos(ph * 1.3 + i) * 0.03), T * c[2], 0, 7); ctx.fill();
			});
			eyes(T, mv, T * 0.02, "#5a6578");
		}
		ctx.restore(); ctx.globalAlpha = 1;
	}
	function eyes(T, mv, y, col) {
		var lk = (mv || G.face || 0) * T * 0.05; if (mv) G.face = mv;
		var blink = (Math.floor(performance.now() / 120) % 32 === 0) ? 0.25 : 1;
		ctx.fillStyle = "#fff"; [-1, 1].forEach(function (d) { ctx.beginPath(); ctx.ellipse(d * T * 0.12 + lk, y, T * 0.075, T * 0.09 * blink, 0, 0, 7); ctx.fill(); });
		ctx.fillStyle = col; [-1, 1].forEach(function (d) { ctx.beginPath(); ctx.arc(d * T * 0.12 + lk * 1.5, y + T * 0.01, T * 0.04 * blink, 0, 7); ctx.fill(); });
	}
	function hud(s) {
		ctx.fillStyle = "rgba(10,18,32,0.55)"; ctx.fillRect(0, 0, VW, 30);
		ctx.font = "600 14px system-ui,-apple-system,Segoe UI,sans-serif"; ctx.textBaseline = "middle"; ctx.fillStyle = "#eef4ff"; ctx.textAlign = "left";
		var nf = 0; for (var i = 0; i < G.L.flakes.length; i++) if (s.flk & (1 << i)) nf++;
		var form = s.f === "w" ? "💧 Water" : s.f === "i" ? "🧊 Ice" : "☁️ Steam";
		var txt = form + "   ❄ " + nf + "/" + G.L.flakes.length + (G.L.shifts ? "   💎 " + s.ch : "");
		ctx.fillText(txt, 10, 15);
		ctx.textAlign = "right"; ctx.fillStyle = s.t > G.L.par ? "#ffb3b3" : "#eef4ff";
		ctx.fillText((G.demo ? "💡 " : "") + "⏱ " + D.fmt(s.t) + "  /  par " + D.fmt(G.L.par), VW - 10, 15);
	}
	function draw(a) {
		if (!G.L) return;
		var t = now() / 1000, s = G.s;
		ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
		var bg = ctx.createLinearGradient(0, 0, 0, VH); bg.addColorStop(0, "#9ad0f5"); bg.addColorStop(1, "#e7f5ff");
		ctx.fillStyle = bg; ctx.fillRect(0, 0, VW, VH);
		ctx.fillStyle = "rgba(255,255,255,0.55)";
		for (var c = 0; c < 4; c++) { var cx = ((t * 6 + c * 260) % (VW + 200)) - 100, cy = 60 + c * 37 % 120; ctx.beginPath(); ctx.ellipse(cx, cy, 46, 14, 0, 0, 7); ctx.ellipse(cx + 26, cy - 8, 30, 14, 0, 0, 7); ctx.fill(); }
		ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(OX, OY, TS * G.L.W, TS * G.L.H);
		drawWind(t, s);
		for (var y = 0; y < G.L.H; y++) for (var x = 0; x < G.L.W; x++) { var ch = G.L.g[y * G.L.W + x]; if (ch !== ".") drawTile(ch, x, y, t, s); }
		drawPlayer(t, a);
		var dt = 1 / 60;
		G.fx = G.fx.filter(function (p) {
			p.t += dt; if (p.t > p.life) return false; p.vy += 4 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
			ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(OX + p.x * TS, OY + p.y * TS, p.r * TS, 0, 7); ctx.fill(); return true;
		});
		ctx.globalAlpha = 1;
		if (G.flash > 0) { ctx.fillStyle = "rgba(255,255,255," + G.flash + ")"; ctx.fillRect(0, 0, VW, VH); G.flash -= 0.03; }
		hud(s);
	}

	/* ---------- loop ---------- */
	function frame(ts) {
		pollPad();
		var n = now(), dt = Math.min(250, n - (G.last || n)); G.last = n;
		if (G.state === "play") {
			G.acc += dt; var guard = 0;
			while (G.acc >= D.TICK && guard++ < 4 && G.state === "play") { G.acc -= D.TICK; tick(); }
			if (G.s.won && !G.winT) G.winT = n / 1000;
			if (G.s.dead && !G.deadT) G.deadT = n / 1000;
		}
		if (!G.s.won) G.winT = 0; if (!G.s.dead) G.deadT = 0;
		var a = G.state === "play" ? Math.min(1, G.acc / D.TICK) : 1;
		draw(a);
		requestAnimationFrame(frame);
	}

	/* ---------- view: Fill window ---------- */
	function addPanel() { if (window.MESPanel && !view.__mesPanel) window.MESPanel.add(view, { bar: $("dp-vbar"), stage: stage, onChange: function () { setTimeout(layout, 40); } }); }
	if (window.MESPanel) addPanel(); else window.addEventListener("load", addPanel);
	if (window.ResizeObserver) new ResizeObserver(function () { layout(); draw(1); }).observe(stage); else window.addEventListener("resize", layout);
	document.addEventListener("keydown", function (e) { if (e.code === "KeyF" && inGame(e) && !e.ctrlKey && !e.metaKey && gameOnScreen()) { var b = view.querySelector("[data-mes-fill], .mes-pbtn"); if (b) b.click(); } });

	(function fromQuery() { var q = new URLSearchParams(location.search), l = +q.get("level"); if (l >= 1 && l <= D.LEVELS.length && (S.any || unlocked(l - 1))) S.cur = l - 1; })();
	applyTouch();
	load(Math.min(S.cur || 0, D.LEVELS.length - 1));
	requestAnimationFrame(frame);

	window.MESDropletDebug = {
		load: function (i, o) { load(i, o); }, state: function () { return { lv: G.i, st: G.state, s: G.s }; },
		tick: function (n) { for (var i = 0; i < (n || 1); i++) if (G.state === "play") tick(); draw(1); return G.s; },
		press: press, go: function () { G.state = "play"; hideOv(); }
	};
})();
