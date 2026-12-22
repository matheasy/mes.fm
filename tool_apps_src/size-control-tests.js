/* node tool_apps_src/size-control-tests.js : pure parts of the size control + its copy in mes.fm/main_js/photo-prep.js */
var Z = require("./size-control/size.js"), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
[[0.3, 500], [1, 800], [0, 500], [2, 2000], [0.1, 300], [0.5, 1000]].forEach(function (L) {
	var lo = L[0], hi = L[1], last = -1, name = lo + ".." + hi;
	ok(Z.fromPos(0, lo, hi) === lo && Z.fromPos(1000, lo, hi) === hi, name + " ends");
	for (var p = 0; p <= 1000; p++) { var v = Z.fromPos(p, lo, hi); if (!(v >= last && v >= lo && v <= hi)) { ok(false, name + " not rising at " + p + ": " + last + " -> " + v); break; } last = v; }
	[1, 2, 3, 5, 8, 14, 40, 120, 250].forEach(function (v) { if (v < lo || v > hi) return; var b = Z.fromPos(Z.toPos(v, lo, hi), lo, hi); ok(Math.abs(b - v) <= Math.max(0.1, v * 0.02), name + " round trip " + v + " -> " + b); });
	var v2 = Math.max(lo, 0.5), k = 0; while (v2 < hi && k++ < 500) { var w = Z.step(v2, 1, lo, hi); if (w <= v2) { ok(false, name + " step up stuck at " + v2); break; } v2 = w; } ok(v2 === hi, name + " steps reach the top");
	k = 0; while (v2 > lo && k++ < 500) { var q = Z.step(v2, -1, lo, hi); if (q >= v2) { ok(false, name + " step down stuck at " + v2); break; } v2 = q; } ok(v2 === lo, name + " steps reach the bottom");
});
ok(Z.toPos(10, 0.3, 500) > 400, "half the slider is for sizes up to about 12 px");
ok(Z.toPos(0, 0, 500) === 0 && Z.fromPos(5, 0, 500) === 0 && Z.fromPos(30, 0, 500) > 0, "0 = no line");
ok(Z.step(5, 1, 0.3, 500) === 5.5 && Z.step(5, -1, 0.3, 500) === 4.5 && Z.step(100, 1, 0.3, 500) === 105 && Z.step(0.5, -1, 0.3, 500) === 0.4, "steps");
ok(Z.parse("2,5", 0.3, 500) === 2.5 && Z.parse(" 12 px ", 0.3, 500) === 12 && Z.parse(".5", 0.3, 500) === 0.5 && Z.parse("9999", 0.3, 500) === 500 && Z.parse("0", 0.3, 500) === 0.3, "parse");
ok(Z.parse("", 0, 5) === null && Z.parse("abc", 0, 5) === null && Z.parse("-3", 0, 5) === null && Z.parse("1e3x!", 0, 5) === null, "parse refuses");
ok(Z.fmt(0.30000000000000004) === "0.3" && Z.fmt(12) === "12", "fmt");
var r = require("child_process").spawnSync(process.execPath, [require("path").join(__dirname, "size-control/sync.js"), "--check"], { encoding: "utf8" }); ok(r.status === 0, "photo-prep.js copy: " + r.stdout.trim());
console.log(n - bad + "/" + n + " passed"); if (bad) process.exit(1);
