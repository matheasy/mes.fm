/* Tests for MES Droplet (mes.fm/droplet): node tool_apps_src/droplet-tests.js
   Every level must parse, its scripted solution must reach the seed with every snowflake inside par, and the solver must find a route. */
"use strict";
var D = require("./droplet/lib.js");
var pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log("FAIL: " + m); } }
function lvl(rows, extra) { var o = { id: 0, name: "t", map: rows }; for (var k in extra || {}) o[k] = extra[k]; return D.parse(o); }
function run(L, acts) { var s = D.start(L); D.decode(acts).forEach(function (a) { s = D.step(L, s, a); }); return s; }

/* run-length */
ok(D.encode(["r", "r", "r", ".", "j"]) === "r3.j", "encode");
ok(D.decode("r3.2j").join("") === "rrr..j", "decode");
ok(D.encode(D.decode("l12b3.2")) === "l12b3.2", "round trip");

/* water: walks, hops one square, falls */
var L = lvl(["#######", "#.....#", "#@.#..#", "#######"]);
var s = run(L, "r"); ok(s.x === 2 && s.y === 2, "walk right");
s = run(L, "rr"); ok(s.x === 2, "wall blocks");
s = run(L, "rb"); ok(s.x === 3 && s.y === 1, "hop onto a one-square block");
s = run(L, "rbr."); ok(s.x === 4 && s.y === 2, "hop over and land");
L = lvl(["#####", "#@..#", "#...#", "#..##", "#####"]);
s = run(L, ".."); ok(s.y === 3, "water falls one square a tick");

/* grates: water drips through, ice stands on them */
L = lvl(["#####", "#@..#", "#=###", "#...#", "#####"]);
s = run(L, ".."); ok(s.y === 3, "water through a grate");
L = lvl(["#####", "#@..#", "#=###", "#...#", "#####"], { form: "i" });
s = run(L, ".."); ok(s.y === 1, "ice stands on a grate");

/* heater, cooler */
L = lvl(["######", "#....#", "#@...#", "##H###", "######"]);
s = run(L, "r"); ok(s.f === "s", "heater boils water");
s = run(L, "r."); ok(s.f === "s" && s.y === 1, "steam rises");
L = lvl(["######", "#@...#", "##C###", "######"]);
s = run(L, "r"); ok(s.f === "i", "cooler freezes water");
L = lvl(["###C##", "#....#", "#@...#", "######"], { form: "s" });
s = run(L, "r.r"); ok(s.f === "w", "steam under a cooler condenses");
L = lvl(["######", "#@...#", "##H###", "######"], { form: "i" });
s = run(L, "r"); ok(s.f === "w", "ice melts on a heater");

/* ice slides until it bumps, breaks cracked floor, rides over drains */
L = lvl(["########", "#@.....#", "########"], { form: "i" });
s = run(L, "r....."); ok(s.x === 6 && s.vx === 0, "ice slides to the wall");
s = run(L, "rl"); ok(s.x === 3, "ice cannot steer while sliding");
L = lvl(["#####", "#@..#", "#~###", "#...#", "#####"], { form: "i" });
s = run(L, "...."); ok(s.y === 3, "ice breaks a cracked floor");
L = lvl(["#####", "#@..#", "#~###", "#...#", "#####"]);
s = run(L, "...."); ok(s.y === 1, "water does not break it");
L = lvl(["######", "#@...#", "##oo##", "######"]);
s = run(L, "r"); ok(s.dead === "drain", "drains swallow water");
L = lvl(["######", "#@...#", "##oo##", "######"], { form: "i" });
s = run(L, "r.."); ok(!s.dead && s.x === 4, "ice slides over drains");

/* latch and doors */
L = lvl(["#######", "#@..D.#", "##L####", "#######"], { form: "i" });
ok(D.solid(L, D.start(L), 4, 1, "w"), "door starts shut");
s = run(L, "r"); ok(s.open && s.lat, "ice on a latch opens the doors");
s = run(L, "r.."); ok(s.open, "the latch keeps them open");
L = lvl(["#######", "#@..D.#", "##L####", "#######"]);
s = run(L, "r"); ok(!s.open, "water is too light for the latch");

/* pipes, wind, shifts */
L = lvl(["#######", "#@.1..#", "#####.#", "#1....#", "#######"]);
s = run(L, "rr"); ok(s.x === 1 && s.y === 3, "pipe carries water");
L = lvl(["#######", "#@.1..#", "#####.#", "#1....#", "#######"], { form: "i" });
s = run(L, "r."); ok(s.x === 2, "ice does not fit a pipe");
L = lvl(["#######", ">.....#", "#.....#", "#@....#", "#######"], { form: "s" });
s = run(L, "...."); ok(s.y === 1 && s.x === 3, "wind carries steam");
L = lvl(["#######", "#@....#", "#######"], { shifts: 1 });
s = run(L, "I"); ok(s.f === "i" && s.ch === 0, "a crystal changes form");
s = run(L, "IS"); ok(s.f === "i", "no crystals left");
L = lvl(["#######", "#@|...#", "#######"]);
s = run(L, "r"); ok(s.x === 2, "water slips through bars");
L = lvl(["#######", "#@|...#", "#######"], { form: "i" });
s = run(L, "r"); ok(s.x === 1, "ice cannot pass bars");

/* every level: parses, the scripted solution wins with all snowflakes inside par, the solver agrees */
ok(D.LEVELS.length >= 15 && D.LEVELS.length <= 20, "15-20 levels (" + D.LEVELS.length + ")");
var ids = {};
D.LEVELS.forEach(function (lv, i) {
	ok(!ids[lv.id] && lv.id === i + 1, "level ids in order: " + lv.id); ids[lv.id] = 1;
	var L = D.parse(lv), w = lv.map[0].length;
	lv.map.forEach(function (r, y) { ok(r.length === w, "level " + lv.id + " row " + y + " width"); });
	ok(L.g.indexOf("G") >= 0, "level " + lv.id + " has a seed");
	ok(lv.hint && lv.hint.length > 10, "level " + lv.id + " has a hint");
	var s = D.replay(L, lv.sol);
	ok(s.won, "level " + lv.id + " scripted solution wins");
	ok(s.flk === (1 << L.flakes.length) - 1, "level " + lv.id + " solution takes every snowflake");
	ok(s.t <= lv.par, "level " + lv.id + " solution inside par");
	ok(D.stars(L, s) === 3, "level " + lv.id + " three stars");
	var any = D.solve(L, false, 600000);
	ok(any && any.length <= s.t, "level " + lv.id + " solver finds a route");
});

console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
