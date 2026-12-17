// node tool_apps_src/pet-lookalike-tests.js
"use strict";
var L = require("./pet-lookalike/lib.js"), fs = require("fs"), path = require("path");
var n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL:", m); } }

// rounds
var rnd = L.rng("t1");
ok(L.PAIRS.length >= 12, "enough pairs: " + L.PAIRS.length);
var ids = {}; L.PAIRS.forEach(function (p) { ok(!ids[p.id], "unique id " + p.id); ids[p.id] = 1; ok(p.pet && p.t, "pair fields " + p.id);
	["o", "p"].forEach(function (k) { ok(fs.existsSync(path.join(__dirname, "..", "mes.fm", "pet-lookalike", "img", "pairs", p.id + "-" + k + ".jpg")), "picture " + p.id + k); });
	ok(Array.isArray(p.eo) && p.eo.length === 2 && Array.isArray(p.ep) && p.ep.length === 2, "eyes " + p.id); });
for (var t = 0; t < 300; t++) {
	var r = L.round(L.PAIRS, "pick", 2, rnd);
	ok(r.pets.length === 2 && r.pets.indexOf(r.owners[0]) >= 0 && r.pets[0] !== r.pets[1], "pick round");
	var o = L.PAIRS.filter(function (p) { return p.id === r.owners[0]; })[0], f = L.PAIRS.filter(function (p) { return p.id === r.pets[0] || p.id === r.pets[1]; });
	var same = L.PAIRS.some(function (p) { return p.id !== o.id && p.pet === o.pet; });
	if (same) ok(f[0].pet === f[1].pet, "foil is the same kind of pet");
	var m = L.round(L.PAIRS, "match", 4, rnd);
	ok(m.owners.length === 4 && m.pets.slice().sort().join() === m.owners.slice().sort().join(), "match has the same pets");
	ok(m.pets.every(function (x, i) { return x !== m.owners[i]; }), "deranged");
	var right = {}; m.owners.forEach(function (x) { right[x] = x; });
	ok(L.check(m, right).right === 4, "all right");
	ok(L.check(r, r.owners[0]).right === 1 && L.check(r, "nope").right === 0, "pick check");
}
var a1 = L.round(L.PAIRS, "match", 3, L.rng(7)), a2 = L.round(L.PAIRS, "match", 3, L.rng(7));
ok(JSON.stringify(a1) === JSON.stringify(a2), "seeded");
// chance maths
ok(Math.abs(L.binomTail(0, 10, 0.5) - 1) < 1e-12, "tail 0");
ok(Math.abs(L.binomTail(10, 10, 0.5) - 1 / 1024) < 1e-12, "tail all");
ok(Math.abs(L.binomTail(8, 10, 0.5) - 56 / 1024) < 1e-12, "tail 8/10");
ok(L.verdict(16, 20, 0.5).k === "good" && L.verdict(10, 20, 0.5).k === "low" && L.verdict(1, 2, 0.5).k === "few", "verdicts");
ok(L.chance("match", 4) === 0.25 && L.chance("pick") === 0.5, "chance");
// colour
var w = L.lab(255, 255, 255), k = L.lab(0, 0, 0);
ok(Math.abs(w[0] - 100) < 0.01 && Math.abs(k[0]) < 0.01, "lab ends");
ok(L.hex([255, 0, 16]) === "#ff0010", "hex");

// synthetic pictures: grey background, a "subject" disc of one colour, eye dots
function pic(col, eyeDark, stripes) {
	var W = 120, H = 120, d = new Uint8ClampedArray(W * H * 4);
	for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
		var i = (y * W + x) * 4, c = [200, 200, 200], dx = x - 60, dy = y - 62;
		if (dx * dx / 1600 + dy * dy / 2200 < 1) { c = col.slice(); if (stripes && (x >> 2) % 2) c = c.map(function (v) { return v * 0.7; }); }
		[[46, 50], [74, 50]].forEach(function (e) { if ((x - e[0]) * (x - e[0]) + (y - e[1]) * (y - e[1]) < 16) c = [eyeDark, eyeDark, eyeDark]; });
		d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
	}
	return { w: W, h: H, d: d };
}
var eyes = [[46 / 120, 50 / 120], [74 / 120, 50 / 120]];
var gold = L.analyse(pic([214, 168, 90], 30), eyes), gold2 = L.analyse(pic([205, 160, 88], 35), eyes), blk = L.analyse(pic([28, 26, 30], 200, true), eyes);
ok(gold.palette.length >= 1 && gold.palette[0].w > 0.4, "palette found");
ok(L.dE(gold.hair.lab, L.lab(214, 168, 90)) < 12, "hair colour = subject colour");
ok(gold.fgShare > 0.3 && gold.fgShare < 0.95, "background removed: " + gold.fgShare.toFixed(2));
var same2 = L.compare(gold, gold2), diff = L.compare(gold, blk), self = L.compare(gold, gold);
ok(self.total > 0.95, "self score " + self.total.toFixed(3));
ok(same2.total > diff.total + 0.25, "alike beats unlike: " + same2.total.toFixed(2) + " vs " + diff.total.toFixed(2));
Object.keys(L.WEIGHTS).forEach(function (key) { ok(same2[key] >= 0 && same2[key] <= 1 && diff[key] >= 0 && diff[key] <= 1, "score range " + key); ok(L.LABELS[key], "label " + key); });
ok(blk.texture > gold.texture, "stripes look busier");
ok(L.band(0.9) === "Twins" && L.band(0.1) === "Opposites attract", "bands");
// eye strip: level, symmetric
var G = L.grey(pic([214, 168, 90], 30)), S = L.eyeStrip(G, eyes);
ok(S.w === 48 && S.h === 16, "strip size");
var e = L.eyeLook(S); ok(e.contrast > 0.3, "dark eyes found: " + e.contrast.toFixed(2));
var Sflip = L.eyeStrip(G, [eyes[1], eyes[0]]); ok(L.cos(L.hog(S), L.hog(Sflip)) > 0.999, "eye order does not matter");
// scores
var st = L.addScore(null, "pick", 1, 1); L.addScore(st, "pick", 0, 1); ok(st.pick.r === 1 && st.pick.n === 2 && st.pick.rounds === 2, "addScore");

console.log(bad ? bad + " of " + n + " checks FAILED" : "All " + n + " checks passed");
process.exit(bad ? 1 : 0);
