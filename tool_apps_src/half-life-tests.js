/* node tool_apps_src/half-life-tests.js */
const H = require("./half-life-simulator/lib.js"); let n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL " + m); } } function near(a, b, t, m) { ok(Math.abs(a - b) <= t * Math.max(Math.abs(b), 1e-300), m + ": " + a + " not " + b); }
near(H.frac(0, 5), 1, 0, "start"); near(H.frac(5, 5), 0.5, 1e-12, "one"); near(H.frac(15, 5), 0.125, 1e-12, "three"); near(H.frac(7, 5), Math.exp(-H.lambda(5) * 7), 1e-12, "same as e^-λt");
for (const T of [0.1, 8.02, 5730]) for (const f of [0.9, 0.5, 0.25, 0.01]) { near(H.frac(H.age(f, T), T), f, 1e-12, "age undoes frac"); near(H.halfFrom(1000, 1000 * f, H.age(f, T)), T, 1e-9, "half-life from two readings"); }
ok(H.age(0, 5) === Infinity, "nothing left"); near(H.age(0.7, 5730), 2948.5, 1e-3, "carbon with 70 % left");
/* known values: 1 g of radium-226 = 3.66e10 Bq (about one curie); caesium-137 3.2e12; tritium 3.57e14; uranium-238 12,400; cobalt-60 4.18e13 */
near(H.perGram("ra226"), 3.66e10, 0.01, "radium"); near(H.perGram("cs137"), 3.2e12, 0.015, "caesium"); near(H.perGram("h3"), 3.57e14, 0.01, "tritium"); near(H.perGram("u238"), 12440, 0.01, "uranium"); near(H.perGram("co60"), 4.18e13, 0.01, "cobalt"); near(H.perGram("i131"), 4.6e15, 0.01, "iodine"); near(H.perGram("c14"), 1.65e11, 0.01, "carbon-14");
/* random lives: a seeded run must follow the law within 4 standard deviations, at any age (no memory) */
let s = 12345; const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, L = H.lives(200000, r); for (const x of [0.25, 0.5, 1, 2, 3, 5]) ok(Math.abs(H.left(L, x) - 200000 * Math.pow(2, -x)) < 4 * H.spread(200000, x), "random at " + x);
const a = H.left(L, 1), b = H.left(L, 2); ok(Math.abs(b / a - 0.5) < 0.01, "no memory"); near(H.spread(400, 1), 10, 1e-12, "spread"); ok([...L].every(v => v >= 0 && isFinite(v)), "finite lives");
for (const k in H.ISO) { const i = H.ISO[k]; ok(i.length === 6 && i[1] > 0 && H.UNIT[i[2]] && i[3] > 1, "isotope " + k); const q = H.nice(i[1] * H.UNIT[i[2]]); near(q[0] * H.UNIT[q[1]], i[1] * H.UNIT[i[2]], 1e-12, "nice " + k); }
console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " passed"); process.exit(bad ? 1 : 0);
