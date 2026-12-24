/* node tool_apps_src/tuner-tests.js : the detector against made tones, plus notes and tunings */
const M = require("./music-kit/lib.js"); globalThis.MESMusic = M; const U = require("./tuner/lib.js"); let ok = 0, bad = 0;
function is(n, c, x) { if (c) ok++; else { bad++; console.log("FAIL", n, x === undefined ? "" : JSON.stringify(x)); } }
let seed = 5; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2147483648 - 1; };
function make(f, sr, H, o = {}) { const n = 16384, a = new Float32Array(n), v = new Float64Array(n); H.forEach((amp, k) => { const h = k + 1, fh = f * h * Math.sqrt(1 + (o.stiff || 0) * h * h), w = 2 * Math.PI * fh / sr, p = rnd() * 3.14; if (!amp || fh > sr * 0.45) return; let s0 = Math.sin(p - w), s1 = Math.sin(p); const c = 2 * Math.cos(w); for (let i = 0; i < n; i++) { v[i] += amp * s1; const s = c * s1 - s0; s0 = s1; s1 = s; } }); for (let i = 0; i < n; i++) { a[i] = 0.2 * v[i] * Math.exp(-(o.decay || 0) * i / sr) + (o.noise || 0) * rnd() + (o.dc || 0) + (o.hum || 0) * Math.sin(2 * Math.PI * 50 * i / sr); } return a; }
const err = (a, f, sr) => { const r = U.listen(a, sr); return r ? 1200 * Math.log2(r.f / f) : 9999; };
const SETS = { sine: [1], guitar: [1, .7, .5, .35, .3, .2, .15, .1], weak: [.08, 1, .8, .5, .4, .3], missing: [0, 1, .8, .6, .5], clarinet: [1, 0, .75, 0, .5, 0, .3], bright: Array.from({ length: 20 }, (_, i) => 1 / (i + 1)) };
// every semitone of A0 to C8 and the quarter tones between, two sample rates, clean tones: within 1 cent
let worst = {}; for (const sr of [44100, 48000]) for (const k in SETS) { let w = 0, at = 0; for (let m = 28; m <= 103; m += 0.37) { const f = M.freq(m), e = Math.abs(err(make(f, sr, SETS[k]), f, sr)); if (e > w) { w = e; at = f; } } worst[k + sr] = [+w.toFixed(3), +at.toFixed(1)]; is("clean " + k + " " + sr, w < 1, worst[k + sr]); }
console.log("worst error in cents [cents, Hz]:", JSON.stringify(worst));
// low B of a 5-string bass, low E, piano A0
for (const f of [27.5, 30.868, 32.7, 41.203, 55]) for (const k of ["guitar", "weak", "bright"]) is("low " + f + k, Math.abs(err(make(f, 48000, SETS[k]), f, 48000)) < 1, err(make(f, 48000, SETS[k]), f, 48000));
// noise: 20 dB below the tone, then 12 dB
for (const [nz, lim] of [[0.02, 1.5], [0.05, 4]]) { let w = 0; for (let m = 33; m < 90; m += 1.7) { const f = M.freq(m); w = Math.max(w, Math.abs(err(make(f, 48000, SETS.guitar, { noise: nz }), f, 48000))); } is("noise " + nz, w < lim, w); }
is("offset and hum", Math.abs(err(make(110, 48000, SETS.guitar, { dc: 0.2 }), 110, 48000)) < 1 && Math.abs(err(make(329.6, 48000, SETS.guitar, { hum: 0.01 }), 329.6, 48000)) < 3);
is("dying note", Math.abs(err(make(196, 48000, SETS.guitar, { decay: 5 }), 196, 48000)) < 1); is("real stiff string", Math.abs(err(make(82.41, 48000, SETS.guitar, { stiff: 0.00006 }), 82.41, 48000)) < 4);
// nothing to hear
is("silence", U.listen(new Float32Array(16384), 48000) === null); { let h = 0; for (let i = 0; i < 30; i++) if (U.listen(make(100, 48000, [0], { noise: 0.2 }), 48000)) h++; is("hiss is no note", h <= 1, h); }
// our own reference sounds are in tune (the same check guards the instrument tones of /chords)
for (const [n, fn] of [["pluck", M.pluck], ["piano", M.piano], ["organ", M.organ]]) { let w = 0, at = 0, pk = 0; for (let m = 28; m <= 88; m += 3) { const f = M.freq(m), a = fn(f, 48000, 1.1), s = a.subarray(9600, 9600 + 16384), e = Math.abs(err(s, f, 48000)); a.forEach(x => { pk = Math.max(pk, Math.abs(x)); }); if (e > w) { w = e; at = m; } } is("tone " + n + " in tune", w < 2, [w, at]); is("tone " + n + " gentle", pk <= 0.86 && pk > 0.4, pk); }
// smoothing
{ const s = U.smooth(5); [440, 441, 439, 440].forEach(f => s.add(f)); is("one slip is ignored", Math.abs(s.add(880) - 440) < 1); s.add(440); s.add(330); is("new note after two", Math.abs(s.add(330.4) - 330.2) < 0.3); }
// notes, strings
is("nearest", M.nearest(442).midi === 69 && Math.abs(M.nearest(442).cents - 7.85) < 0.01 && Math.abs(M.nearest(442, 442).cents) < 1e-9); is("names", M.name(40, false, true) === "E2" && M.name(61, true) === "D♭" && M.name(60, false, true) === "C4");
is("parse", M.parse("Eb2").midi === 39 && M.parse("f#").pc === 6 && M.parse("B#3").midi === 60 && M.parse("Cb4").midi === 59 && !M.parse("H") && !M.parse("")); is("tuning text", M.parseTuning("E A D G B E").join() === "40,45,50,55,59,64" && M.parseTuning("D2 A2 D3").join() === "38,45,50" && M.parseTuning("E X") === null);
is("tunings", M.TUNINGS.every(t => t.midi.length >= 3 && t.midi.every(x => x > 20 && x < 90)) && M.tuning("gtr").midi.join() === "40,45,50,55,59,64" && new Set(M.TUNINGS.map(t => t.id)).size === M.TUNINGS.length && M.tuning("bass").midi[0] === 28 && M.tuning("uke").midi.join() === "67,60,64,69" && Math.abs(M.freq(28) - 41.203) < 0.001);
{ const g = M.tuning("gtr").midi; is("string", U.string(84, g, 440).i === 0 && U.string(150, g, 440).i === 2 && U.string(196, g, 440).i === 3); is("string holds", U.string(M.freq(42.6), g, 440, 0).i === 0 && U.string(M.freq(42.9), g, 440, 0).i === 1); }
is("words", U.say(0.5) === "In tune" && /tighten/.test(U.say(-20, true)) && /loosen/.test(U.say(20, true)) && /^A little high$/.test(U.say(5)));
console.log(ok + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);
