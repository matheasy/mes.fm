/* node tool_apps_src/metronome-tests.js */
const T = require("./metronome/lib.js"); let ok = 0, bad = 0;
function is(n, c, x) { if (c) ok++; else { bad++; console.log("FAIL", n, x === undefined ? "" : JSON.stringify(x)); } }
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-9);
const S = o => Object.assign({ bpm: 120, accents: [3, 1, 1, 1], sub: "1", swing: 50, poly: 0, countIn: false }, o);
const run = (s, n, t0) => { const c = T.make(t0 || 0, s), a = []; for (let i = 0; i < n; i++) a.push(T.next(c, s)); return a; };
// steady for hours: click 100,000 falls exactly where it should
let a = run(S({ bpm: 137 }), 100000); is("no drift", near(a[99999].t, 99999 * 60 / 137, 1e-6), a[99999].t - 99999 * 60 / 137);
is("beats go round", a.slice(0, 5).map(e => e.beat).join() === "0,1,2,3,0"); is("bars count", a[4].bar === 1 && a[0].lv === 3 && a[1].lv === 1);
let gaps = a.slice(1, 5000).map((e, i) => e.t - a[i].t); is("even gaps", Math.max(...gaps) - Math.min(...gaps) < 1e-9);
for (const b of [20, 60.5, 300]) { a = run(S({ bpm: b }), 9); is("bpm " + b, near(a[8].t, 8 * 60 / b)); }
is("limits", T.bpm(5) === 20 && T.bpm(999) === 300 && T.bpm("x") === 20 && T.bpm(120.04) === 120);
// subdivisions, swing
a = run(S({ sub: "3" }), 6); is("triplets", near(a[1].t, 1 / 6) && near(a[2].t, 1 / 3) && near(a[3].t, 0.5) && a[1].kind === "sub");
a = run(S({ sub: "2", swing: 66.7 }), 3); is("swing", near(a[1].t, 0.667 * 0.5) && near(a[2].t, 0.5)); is("sixteenth swing", T.subTimes("4", 60).map(x => +x.toFixed(3)).join() === "0.3,0.5,0.8"); is("triplets never swing", T.subTimes("3", 70).length === 2 && near(T.subTimes("3", 70)[0], 1 / 3));
for (const s of T.SUBS) { const l = T.bar(S({ sub: s.id })); is("order " + s.id, l.every((e, i) => !i || e.f >= l[i - 1].f) && l.length === 4 * (1 + s.at.length)); }
a = run(S({ sub: "off" }), 4); is("off-beat", a[0].lv === 0 && a[1].lv === 1); a = run(S({ accents: [3, 0, 1, 1], sub: "2" }), 4); is("silent beat silences its parts", a[2].lv === 0 && a[3].lv === 0);
// second rhythm 3 over 4
a = T.bar(S({ poly: 3 })); is("3 against 4", a.filter(e => e.kind === "poly").map(e => +e.f.toFixed(4)).join() === "0,0.3333,0.6667" && a.length === 7);
// signatures
is("7/8 accents", T.accents("7-8").join("") === "3121211" && T.accents("7-8").length === 7, T.accents("7-8")); is("4/4", T.accents("4-4").join("") === "3111"); is("6/8 small", T.accents("6-8").join("") === "311211"); is("6/8 big", T.accents("6-8", true).join("") === "31" && T.beats("12-8", true) === 4); is("5/4", T.accents("5-4").join("") === "31121");
is("groups fill the bar", T.SIGS.every(s => T.accents(s.id).length === T.sig(s.id).n)); is("bad sig", !T.sig("4-3") && !T.sig("99-4") && !T.sig("x")); is("fit", T.fitAccents([3, 0], "4-4").join("") === "3111" && T.fitAccents([1, 0, 2, 3], "4-4").join("") === "1023");
is("one beat bar", T.accents("1-4").join() === "1");
// tempo change while running
{ const s = S(), c = T.make(10, s); T.next(c, s); T.next(c, s); s.bpm = 60; const e = T.next(c, s); is("change from here", near(e.t, 10 + 0.5 + 1), e.t); const f = T.next(c, s); is("then steady", near(f.t - e.t, 1)); const g = T.next(c, s); is("new bar", near(g.t - f.t, 1) && g.bar === 1 && g.beat === 0); }
{ const s = S(), c = T.make(0, s); T.next(c, s); T.next(c, s); s.sub = "2"; const e = T.next(c, s); is("add eighths mid bar", near(e.t, 0.75) && e.kind === "sub", e); s.sub = "1"; const f = T.next(c, s); is("take them out", near(f.t, 1) && f.beat === 2, f); }
{ const s = S(), c = T.make(0, s); for (let i = 0; i < 3; i++) T.next(c, s); s.accents = [3, 1, 1]; const e = T.next(c, s); is("shorter bar", near(e.t, 1.5) && e.beat === 0 && e.bar === 1, e); }
{ const s = S({ accents: [3, 1, 1] }), c = T.make(0, s); T.next(c, s); T.next(c, s); s.accents = [3, 1, 1, 1, 1]; const l = [0, 1, 2, 3].map(() => T.next(c, s)); is("longer bar", l.map(e => +e.t.toFixed(6)).join() === "1,1.5,2,2.5" && l[3].beat === 0, l); }
{ const s = S({ accents: [3, 1, 1, 1, 1, 1, 1] }), c = T.make(0, s); for (let i = 0; i < 6; i++) T.next(c, s); s.accents = [3, 1]; const e = T.next(c, s); is("much shorter bar", near(e.t, 3) && e.beat === 0 && e.bar === 1, e); }
// count-in, trainer, silent bars
a = run(S({ countIn: true, sub: "4", poly: 3 }), 6); is("count-in", a.slice(0, 4).every(e => e.count && e.bar === -1 && e.kind === "beat") && a[4].bar === 0 && near(a[4].t, 2));
const tr = { from: 60, to: 80, step: 5, every: 2 }; is("trainer", [0, 1, 2, 3, 4, 7, 8, 99].map(b => T.trainBpm(tr, b)).join() === "60,60,65,65,70,75,80,80" && T.trainBars(tr) === 8); is("trainer down", T.trainBpm({ from: 100, to: 90, step: 4, every: 1 }, 9) === 90);
a = run(S({ train: tr }), 12); is("trainer times", near(a[8].t, 8) && near(a[9].t - a[8].t, 60 / 65) && a[9].bpm === 65);
a = run(S({ gap: { play: 2, hush: 1 } }), 24); is("silent bars", [0, 1, 2, 3, 4, 5].map(b => +a[b * 4].hush).join("") === "001001");
// tap
is("tap", near(T.tap([0, 500, 1000, 1500]), 120)); is("tap restarts", near(T.tap([0, 500, 9000, 10000, 11000]), 60)); is("tap forgives one slip", near(T.tap([0, 500, 1000, 1700, 2200, 2700]), 120)); is("tap one", T.tap([5]) === null && T.tap([]) === null); is("tap limits", T.tap([0, 10, 20]) === 300);
is("names", T.tempoName(120).name === "Allegro" && T.tempoName(20).name === "Grave" && T.tempoName(300).name === "Prestissimo" && T.tempoName(90).name === "Andante");
// sounds: short, gentle, start and end at zero
for (const [k] of T.SOUNDS) for (const p of ["hi", "mid", "lo", "sub", "poly"]) { const b = T.sound(k, p, 44100); let m = 0; b.forEach(x => m = Math.max(m, Math.abs(x))); is("sound " + k + p, m > 0.2 && m <= 0.9 && b.every(isFinite) && Math.abs(b[0]) < 0.01 && Math.abs(b[b.length - 1]) < 0.01 && b.length < 44100 * 0.6, m); }
console.log(ok + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);
