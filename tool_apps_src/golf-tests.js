/* node tool_apps_src/golf-tests.js : physics, rules, codes, every hole can be played, caddie and computer */
const fs = require("fs"), path = require("path"), G = require("./golf/lib.js"), src = fs.readFileSync(path.join(__dirname, "golf/lib.js"), "utf8");
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log("FAIL", m); } }, near = (a, b, e, m) => ok(Math.abs(a - b) <= e, `${m}: ${a} not ${b}`), eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} not ${JSON.stringify(b)}`);
ok(fs.readFileSync(path.join(__dirname, "../mes.fm/api/_golf-lib.js"), "utf8") === src, "api copy is identical");
ok(!/Math\.(sin|cos|tan|pow|exp|log|hypot|atan|asin|acos|cbrt)/.test(src) && (src.match(/Math\["atan2"\]/g) || []).length === 1 && !/\*\*/.test(src), "only + - * / sqrt in the simulation");
for (let d = -720; d <= 720; d += 7.3) { near(G.sind(d), Math.sin(d * Math.PI / 180), 1e-9, "sin " + d); near(G.cosd(d), Math.cos(d * Math.PI / 180), 1e-9, "cos " + d); }
/* real distances of a good amateur (carry, metres) */
const RC = G.reach(), real = { D: 230, "3W": 215, "5i": 170, "7i": 145, PW: 102, SW: 76 }; for (const k in real) near(RC[G.CI[k]].carry, real[k], 9, "carry " + k);
for (let i = 1; i < 12; i++) ok(RC[i].carry < RC[i - 1].carry && RC[i].total < RC[i - 1].total, "clubs get shorter " + G.CLUBS[i].k); ok(RC[0].total - RC[0].carry < 32 && RC[0].total - RC[0].carry > 12, "driver roll"); ok(RC[9].total - RC[9].carry < 11, "a wedge stops soon"); near(RC[6].apex, 28, 5, "7-iron height");
/* holes */
const len = {};
for (const c in G.COURSES) G.COURSES[c].holes.forEach((d, i) => {
  const h = G.hole(c, i, 5, c === "m" ? 0 : 1), id = c + (i + 1); len[c] = (len[c] || 0) + h.length;
  if (h.full) {
    eq(h.surf(0, 0), "tee", id + " tee"); d.pins.forEach((p) => { eq(h.surf(h.green.x + p[0], h.green.y + p[1]), "green", id + " pin on the green"); const e = 0.3, x = h.green.x + p[0], y = h.green.y + p[1]; const gx = (h.z(x + e, y) - h.z(x - e, y)) / 2 / e, gy = (h.z(x, y + e) - h.z(x, y - e)) / 2 / e; ok(Math.hypot(gx, gy) < 0.05, id + " pin slope " + Math.hypot(gx, gy)); });
    ok(h.par === 3 ? h.length < 190 : h.par === 4 ? h.length > 260 && h.length < 420 : h.length > 450, id + " length " + h.length); h.trees.forEach((t) => ok(!["fairway", "green", "water", "sand", "tee"].includes(h.surf(t.x, t.y)), id + " tree in the way"));
  } else { ok(h.inside(...h.tee) && h.inside(...h.cup), id + " inside"); ok(G.field(h)(...h.tee) < 9, id + " there is a way"); let best = 9; for (let t = 0; t < 1200 && best > 2; t += 300) { const st = G.start({ k: "M", c: "m", n: 9, w: 0, h: 0, z: 0, s: 1 }); st.i = i; st.ball = h.tee.slice(); for (let k = 0; k < 3; k++) { const r = G.play(st, G.miniPlan(h, st.ball, t)); if (r.holed) { best = Math.min(best, k + 1); break; } if (r.over) break; } } ok(best <= h.par, id + " can be done in par: " + best); }
});
ok(len.p > 2700 && len.p < 3200 && len.l > 2700 && len.l < 3300, "course lengths " + JSON.stringify(len));
/* wind, shape, mishits */
const flat = { full: true, tee: [0, 0], cup: [0, 1e6], wx: 0, wy: 0, z: () => 0, surf: () => "fairway" }, shot = (h, o) => G.sim(Object.assign({}, flat, h), [0, 0], G.shot(6, 0, 1000, o && o.e, o && o.s));
const S0 = shot({}); near(S0.end[0], 0, 1e-6, "straight"); ok(shot({ wy: -6 }).carry < S0.carry - 8 && shot({ wy: 6 }).carry > S0.carry + 4, "head and tail wind"); ok(shot({ wx: 6 }).end[0] > 5, "side wind"); ok(shot({}, { e: 100 }).end[0] > 15 && shot({}, { e: -100 }).end[0] < -15, "a bad strike curves"); ok(shot({}, { s: 5 }).end[0] > 3 && shot({}, { s: -5 }).end[0] < -3, "fade and draw"); near(G.sim(flat, [0, 0], G.shot(6, 90, 1000)).end[1], 0, 1e-6, "aim 90 = right");
near(G.sim({ ...flat, surf: () => "green" }, [0, 0], G.shot(13, 0, 500)).end[1], 6.6, 0.6, "putter distance grows evenly"); ok(G.lie("sand", 10).v > G.lie("sand", 6).v && G.lie("deep", 3).v > G.lie("deep", 1).v, "lies");
/* the cup */
const cup = { ...flat, cup: [0, 3], surf: () => "green" }; eq(G.sim(cup, [0, 0], G.shot(12, 0, 900)).res, "in", "a putt drops"); eq(G.sim(cup, [0, 0], G.shot(14, 0, 1000)).res, "ok", "too fast flies over"); eq(G.sim(cup, [0, 0], G.shot(12, 2, 900)).res, "ok", "beside it");
/* rules */
const O = { k: "F", c: "p", n: 9, w: 0, h: 2, z: 1, s: 0 }; let st = G.start(O); st.i = 1; st.ball = [0, 0]; let r = G.play(st, G.shot(10, 0, 900)); eq([r.res, r.pen, st.n], ["water", 1, 2], "water costs a stroke"); ok(["rough", "tee", "fairway", "deep"].includes(G.cur(st).surf(...st.ball)) && st.ball[1] > 20 && st.ball[1] < 65, "drop on dry land before the pond"); eq(G.play(st, G.shot(0, 0, 900)), null, "driver only from the tee");
st = G.start(O); r = G.play(st, G.shot(0, 60, 1000)); eq([r.res, st.n, st.ball], ["ob", 2, [0, 0]], "out of bounds: again from the same place"); for (let k = 0; k < 9 && st.i === 0; k++) r = G.play(st, G.shot(1, 60, 1000)); ok(r.over && r.card.up && r.card.n === 10, "limit of strokes"); eq(G.play(st, { c: 1, a: 1.5, p: 5, e: 0, s: 0, t: 0 }), null, "whole numbers only");
eq([1, 2, 3, 4, 5, 6, 7, 8].map((k) => G.term(k, 5).k), ["ace", "alb", "eagle", "birdie", "par", "bogey", "dbl", "tri"], "names"); eq([G.toPar(0), G.toPar(3), G.toPar(-2)], ["E", "+3", "−2"], "to par");
/* codes */
ok(["Fp09121007", "Fa18121007", "Mm03001001", "Fl03200zzz"].every((c) => { const o = G.optParse(c); return o && G.optCode(o) === c; }), "option codes"); ok(["Fa09121007", "Mm18001001", "Mm09101001", "Fm09101001", "Fp9", "", null].every((c) => !G.optParse(c)), "bad option codes"); eq(G.holes({ ...O, n: 3, s: 99 }).length, 3, "3 holes"); for (let s = 0; s < 60; s++) eq(G.holes({ ...O, n: 3, s }).map(([c, i]) => G.COURSES[c].holes[i].par).join(""), "435", "one of each par");
for (const [c, lv, lo, hi] of [["p", "easy", 5, 22], ["l", "hard", -8, 4], ["m", "medium", -12, 8]]) { let sum = 0, N = 2; for (let g = 0; g < N; g++) { const o = { k: c === "m" ? "M" : "F", c, n: 9, w: c === "m" ? 0 : 1, h: 0, z: 0, s: 777 + g * 91 }, q = G.start(o), rnd = G.rng(g + 5); let k = 0; while (!q.done && k++ < 120) ok(G.play(q, G.cpu(q, lv, k * 131 % 1200, rnd)), "computer shot allowed"); const t = G.total(q.cards), code = G.enc(q.shots), z = G.run(o, G.dec(code)); sum += t.to; eq([z.n, z.done, z.cards], [t.n, true, q.cards], "replay is the same");
  const j = { a: "round", g: "abcdefgh", o: G.optCode(o), r: code, n: t.n }; ok(G.hive.check(G.hive.clean(j)), "hive round checks"); ok(!G.hive.check({ ...j, n: t.n - 1 }) && !G.hive.check({ ...j, r: code.slice(0, -11) }), "false claims refused"); } ok(sum / N >= lo && sum / N <= hi, `${c} ${lv} plays to ${sum / N}`); }
eq(G.dec("zz"), null, "bad run"); eq(G.dec("f000050005000"), null, "bad length"); eq(G.hive.clean({ a: "round", g: "abcdefgh", o: "Fp09121007", r: "", n: 1, to: "../x" }), null, "bad account");
/* advice: a caddie who is obeyed (easy swing, no mistakes) gets round in about par */
for (const c of ["p", "l"]) { const q = G.start({ ...O, c, s: 31, w: 1 }); let k = 0; while (!q.done && k++ < 90) { const a = G.advice(G.cur(q), q.ball, q.n === 0); ok(a, "advice"); G.play(q, G.shot(a.c, a.a, a.p, 0, 0)); } ok(G.total(q.cards).to <= 2, c + " with the caddie: " + G.total(q.cards).to); }
console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " passed"); process.exit(bad ? 1 : 0);
