// node tool_apps_src/sfx-tests.js : MES Sound Effect Maker synth checks
"use strict";
var S = require("./sfx/lib.js");
var pass = 0, fail = 0;
function ok(c, msg) { if (c) pass++; else { fail++; console.log("FAIL: " + msg); } }

// every preset, many seeds: finite, not silent, not too long
Object.keys(S.PRESETS).forEach(function (k) {
  for (var seed = 1; seed <= 40; seed++) {
    var p = S.PRESETS[k](seed), r = S.synth(p, { seed: seed }), st = S.stats(r.samples);
    ok(st.bad === 0, k + " seed " + seed + " finite");
    ok(st.peak > 0.005, k + " seed " + seed + " not silent (peak " + st.peak + ")");
    ok(st.peak <= 1, k + " seed " + seed + " peak <= 1");
    ok(r.samples.length > 100 && st.seconds <= 10, k + " seed " + seed + " length " + st.seconds);
    S.KEYS.forEach(function (key) { ok(isFinite(p[key]), k + " param " + key); });
  }
});

// deterministic for a seed
var a = S.synth(S.PRESETS.explosion(7), { seed: 3 }).samples, b = S.synth(S.PRESETS.explosion(7), { seed: 3 }).samples;
var same = a.length === b.length; for (var i = 0; same && i < a.length; i++) if (a[i] !== b[i]) same = false;
ok(same, "same seed gives the same samples");
var c = S.synth(S.PRESETS.explosion(8), { seed: 3 }).samples;
ok(c.length !== a.length || c[1000] !== a[1000], "another seed gives another sound");
ok(S.encode(S.PRESETS.laser(5)) === S.encode(S.PRESETS.laser(5)), "preset deterministic");

// share code round trip
var p = S.PRESETS.random(11), back = S.decode(S.encode(p));
ok(back && S.KEYS.every(function (k) { return Math.abs(back[k] - p[k]) < 0.0006; }), "encode / decode round trip");
ok(S.decode("x") === null && S.decode("1_2") === null, "bad codes refused");
ok(S.clean({ freq: 9, slide: -9, wave: 7 }).freq === 1 && S.clean({ slide: -9 }).slide === -1 && S.clean({ wave: 7 }).wave === 4, "clean clamps");

// mutate stays in range and changes something
var m = S.mutate(S.defaults(), 4);
ok(S.KEYS.some(function (k) { return m[k] !== S.defaults()[k]; }), "mutate changes something");
ok(S.KEYS.every(function (k) { var d = S.PARAMS[S.KEYS.indexOf(k)]; return m[k] >= (d[3] ? -1 : 0) && m[k] <= (k === "wave" ? 4 : 1); }), "mutate in range");

// every wave type makes sound
for (var w = 0; w <= 4; w++) { var d = S.defaults(); d.wave = w; ok(S.stats(S.synth(d).samples).peak > 0.01, "wave " + w + " sounds"); }

// WAV header
function rd(u, o, n) { var s = ""; for (var j = 0; j < n; j++) s += String.fromCharCode(u[o + j]); return s; }
[[16, 44100], [8, 44100], [16, 22050], [8, 22050]].forEach(function (f) {
  var smp = S.synth(S.PRESETS.pickup(2)).samples, wv = S.wav(smp, f[0], f[1]), dv = new DataView(wv.buffer);
  var n = f[1] === 22050 ? Math.floor(smp.length / 2) : smp.length, bps = f[0] / 8;
  ok(rd(wv, 0, 4) === "RIFF" && rd(wv, 8, 4) === "WAVE" && rd(wv, 12, 4) === "fmt " && rd(wv, 36, 4) === "data", f + " tags");
  ok(dv.getUint32(4, true) === 36 + n * bps, f + " RIFF size");
  ok(dv.getUint16(20, true) === 1 && dv.getUint16(22, true) === 1, f + " PCM mono");
  ok(dv.getUint32(24, true) === f[1] && dv.getUint32(28, true) === f[1] * bps && dv.getUint16(32, true) === bps && dv.getUint16(34, true) === f[0], f + " rate / bits");
  ok(dv.getUint32(40, true) === n * bps && wv.length === 44 + n * bps, f + " data size");
});
var silent = S.wav(new Float32Array(4), 8, 44100);
ok(silent[44] === 128, "8-bit silence = 128");

console.log((fail ? "FAILED " : "OK ") + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
