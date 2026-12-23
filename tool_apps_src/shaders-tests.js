// node tool_apps_src/shaders-tests.js : checks for MESShaders (mes.fm/main_js/shader-art.js) and MESShx (mes.fm/shaders)
"use strict";
var fs = require("fs"), path = require("path"), M = require("../mes.fm/main_js/shader-art.js"), X = require("./shaders/lib.js"), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL: " + m); } }
function near(a, b, e, m) { ok(Math.abs(a - b) <= (e || 1e-9), m + " (" + a + " vs " + b + ")"); }
var dir = path.join(__dirname, "shaders/glsl"), files = fs.readdirSync(dir).filter(function (f) { return /\.glsl$/.test(f); }).map(function (f) { return f.slice(0, -5); }).sort();

// the list
ok(M.LIST.length >= 20 && M.LIST.length <= 30, "20 to 30 shaders");
ok(files.join() === M.LIST.map(function (s) { return s.id; }).sort().join(), "every glsl file is listed once, and the other way round");
ok(files.every(function (f) { return M.GLSL[f] === fs.readFileSync(path.join(dir, f + ".glsl"), "utf8").trim(); }), "shader-art.js is built from the glsl files (run tool_apps_src/shaders/build.mjs)");
ok(fs.readFileSync(path.join(__dirname, "../mes.fm/main_js/shader-art.js"), "utf8").replace(/var GLSL = \{[\s\S]*?\n\};/, "") === fs.readFileSync(path.join(__dirname, "shaders/shader-core.js"), "utf8").replace("var GLSL = /*@GLSL@*/{};", ""), "shader-art.js is built from shader-core.js");
var lic = fs.readFileSync(path.join(__dirname, "../mes.fm/shaders/LICENSE-glsl-studies.txt"), "utf8");
ok(/MIT License/.test(lic) && /Copyright \(c\) 2026 Gökay Aydoğan/.test(lic) && /shall be included in all/.test(lic), "licence text is on the site");
M.LIST.forEach(function (s) {
	ok(M.CATS.indexOf(s.cat) > 0, s.id + " has a known kind"); ok(s.loop >= 5 && s.c.length >= 2, s.id + " loop + colours");
	s.p.forEach(function (q) { ok(q.min < q.max && q.def >= q.min && q.def <= q.max && q.name, s.id + "." + q.k); });
	var src = M.source(s.id), g = M.GLSL[s.id];
	s.p.forEach(function (q) { ok(src.indexOf("uniform float " + q.k + ";") > 0 && new RegExp("\\b" + q.k + "\\b").test(s.by ? src : g), s.id + " uses " + q.k); });
	if (!s.by) s.c.forEach(function (q, i) { ok(new RegExp("\\bc" + (i + 1) + "\\b").test(g), s.id + " uses colour " + (i + 1)); });
	ok(!/shadertoy|quilez|hoskins|narkowicz|\.1031|2\.51/i.test(g), s.id + " has no code of another author");
	ok(!!s.by === /Copyright \(c\) 2026 Gokay Aydogan/.test(g), s.id + " credit line"); if (s.by) { ok(lic.indexOf(s.src.split("/main/")[1]) > 0, s.id + " is in the licence file"); ok(/github\.com\/gokayfem/.test(s.src), s.id + " source link"); }
	var code = M.source(s.id, M.fromId(s.id)); ok(!/uniform (float|vec3) (?!uPhase)/.test(code), s.id + ": the shown code has the settings written in"); ok(!s.by || /MIT licence/.test(code), s.id + ": the shown code has the credit");
	// time only comes in through uPhase, so preview and export are the same and every loop closes
	ok(/uPhase|uTime|\bl(vn|fbm)\(/.test(g) && !/iTime|uFrame/.test(g), s.id + " moves with uPhase only");
});

// looks
var L = M.clean({ id: "silk", sp: 99, zoom: "abc", p: { kFolds: -5, evil: 3 }, c: ["#FF0000", "red"], hue: 500 });
ok(L.sp === 3 && L.zoom === 1 && L.p.kFolds === 1 && !("evil" in L.p) && L.hue === 180, "clean() limits"); ok(L.c[0] === "#ff0000" && L.c[1] === "#7a2bd0" && L.c.length === 3, "clean() colours");
ok(M.clean(null).id === "silk" && M.clean({ id: "__proto__" }).id === "silk" && M.clean({ id: "constructor" }).id === "silk", "clean() junk");
M.LIST.forEach(function (s) { var a = M.fromId(s.id); a.sp = 1.5; a.hue = -40; a.p[s.p[0].k] = s.p[0].max; a.c[0] = "#123456"; a = M.clean(a); var e = M.encode(a); ok(JSON.stringify(M.decode("#" + e)) === JSON.stringify(a), s.id + " link round trip"); ok(M.encode(M.fromId(s.id)) === "s=" + s.id, s.id + " short link"); });
ok(M.decode("") === null && M.decode("s=nope") === null && M.decode("ar=9-16") === null, "decode() junk"); ok(M.decode("s=silk&ar=9-16&c=zz-1").c[0] === "#1b0b3b", "decode() bad colour");

// time
var k = M.fromId("rays"); near(M.phaseAt(k, 0), 0, 0, "start"); near(M.phaseAt(k, 10), 0, 1e-9, "one loop"); near(M.phaseAt(k, 2.5), .25, 1e-9, "quarter"); near(M.phaseAt(k, -2.5), .75, 1e-9, "before the start");
k.sp = 2; near(M.loopLen(k), 5, 0, "loop length"); near(M.phaseAt(k, 2.5), .5, 1e-9, "speed 2"); k.st = .75; near(M.phaseAt(k, 2.5), .25, 1e-9, "start moment");
var ls = M.loopSpeed(M.fromId("rays"), 15); near(ls.loops * 10 / ls.speed, 15, 1e-9, "loopSpeed fits"); ok(M.loopSpeed(M.fromId("starflight"), 2).ok === false, "loopSpeed: too short");
// clip plans
var P = X.clipPlan(14, "loop", 30, true); ok(P.frames === 420 && P.loops === 1 && P.rate === 1, "one loop"); near(X.phase(P, 0, .2), .2, 1e-9, "phase 0"); near(X.phase(P, 420, .2), .2, 1e-9, "closes");
P = X.clipPlan(14, "10", 30, true); ok(P.frames === 300 && P.loops === 1, "10 s, one loop"); near(P.rate, 1.4, 1e-9, "a little faster"); near(X.phase(P, 300, 0), 0, 1e-9, "10 s closes");
P = X.clipPlan(14, "10", 30, false); near(P.loops, 10 / 14, 1e-9, "not looped"); near(X.phase(P, 150, 0), 5 / 14, 1e-9, "real speed"); ok(X.clipPlan(7, "60", 25, true).loops === 9, "60 s of 7 s loops");
// sizes
ok(X.size("16:9", 1080).w === 1920 && X.size("9:16", 1080).h === 1920 && X.size("1:1", 1080).w === 1080 && X.size("1:1", 720).h === 720 && X.size("x", 0).w === 1920, "sizes");
var z = M.capSize(1920, 1080, 960); ok(z.w === 960 && z.h === 540, "capSize"); z = M.capSize(1081, 607, 4000); ok(z.w % 2 === 0 && z.h % 2 === 0, "even");
ok(X.avcCodec(1920, 1080, 30) === "avc1.64002a" || /^avc1\.6400/.test(X.avcCodec(1920, 1080, 30)), "codec"); ok(X.quality(1, 60) === .8 && X.quality(.5, 10) > .5 && X.quality(1, 10) === 1 && X.quality(.31, 90) === .3, "quality");
// search
ok(M.search("snow").length === 1 && M.search("SPACE star").length >= 1 && M.search("", "Fluids").length === 5 && M.search("xyzzy").length === 0 && M.search("", "All").length === M.LIST.length, "search");
// palettes
M.PALETTES.forEach(function (p) { ok(p.length === 5 && p.slice(1).every(function (c) { return /^#[0-9a-f]{6}$/.test(c); }), "palette " + p[0]); });
ok(M.applyPalette(M.fromId("aurora"), M.PALETTES[0]).p.uTint === .85 && M.applyPalette(M.fromId("silk"), M.PALETTES[0]).c.join() === "#2b1055,#d53369,#ffe29a", "applyPalette");
// flash counter: a 5 Hz square wave = 5 a second, a slow one is not
function wave(hz, lo, hi) { var a = []; for (var i = 0; i < 90; i++) a.push(Math.floor(i / 30 * hz * 2) % 2 ? hi : lo); return a; }
near(M.flashes(wave(5, 0, 1), 30), 5, .5, "5 Hz"); near(M.flashes(wave(1, 0, 1), 30), 1, .5, "1 Hz"); ok(M.flashes(wave(5, .5, .55), 30) === 0, "too small to count"); ok(M.flashes(wave(5, .85, 1), 30) <= .5, "bright to brighter does not count");
console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " checks passed"); process.exit(bad ? 1 : 0);
