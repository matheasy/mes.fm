/* node tool_apps_src/random-generators-tests.js */
const assert = require("assert"), R = require("./random/lib.js");
global.MESRand = R; const D = require("./random-generators/data.js"), L = require("./random-generators/lib.js");
let n = 0; const ok = (c, m) => { n++; assert(c, m); };
// every generator: defaults and every example work, same seed = same result, no repeats, the count is right
for (const g of L.G) {
  const sets = [["default", {}]].concat(g.ex);
  ok(g.ex.length >= 1 && g.use.length >= 1, g.id + " has examples");
  for (const [label, o] of sets) {
    for (const k of Object.keys(o)) ok(k === "n" || g.opts.some((x) => x.k === k), g.id + ": example option " + k);
    const co = L.clean(g, o); for (const k of Object.keys(o)) ok(String(co[k]) === String(o[k]), `${g.id} "${label}": ${k} is a valid value`);
    for (let s = 0; s < 25; s++) {
      const st = [{ s: "seed" + s, k: [] }], a = L.run(g.id, o, st), b = L.run(g.id, o, st);
      ok(!a.err, `${g.id} ${label}: ${a.err}`); assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b))); n++;
      ok(L.textOf(g.id, a, co).trim().length > 0, g.id + " text"); ok(!/undefined|null|NaN/.test(JSON.stringify(a.items || a.one.teams || "")), g.id + " no holes: " + JSON.stringify(a).slice(0, 200));
      if (a.items) { ok(a.items.length === co.n || a.short, g.id + " count"); if (!g.dup) ok(new Set(a.items.map((i) => i.key != null ? i.key : i.t)).size === a.items.length, g.id + " no repeats"); }
    }
    // link round trip
    const d = L.decode(L.encode(g.id, co, [{ s: "abcd2345", k: [] }, { s: "wxyz2345", k: [0] }], true).replace(/#.*/, ""), (L.encode(g.id, co, [], true).match(/#.*/) || [""])[0]);
    if (!("q" in co)) assert.deepStrictEqual(d.o, co); n++; ok(d.steps.length === (g.secret ? 0 : 2), "steps");
  }
  ok(!L.encode(g.id, L.defaults(g), [{ s: "abcd2345", k: [] }], false).includes("#"), "no list in the link unless asked");
}
// locks: kept places stay, the rest changes, and the link replays it
{ const a = L.run("words", { n: 8 }, [{ s: "aaaa1", k: [] }]), b = L.run("words", { n: 8 }, [{ s: "aaaa1", k: [] }, { s: "bbbb1", k: [1, 5] }]);
  ok(a.items[1].t === b.items[1].t && a.items[5].t === b.items[5].t && a.items[0].t !== b.items[0].t, "locks"); }
// filters
ok(L.words({ type: "any", start: "s", min: 3, max: 4 }).every((x) => /^s/.test(x.w) && x.w.length >= 3 && x.w.length <= 4), "word filter");
ok(L.run("words", { start: "zzz" }, [{ s: "aaaa" }]).err, "empty filter says so"); ok(L.wordPool("any").length > 1700, "words " + L.wordPool("any").length);
{ const w = L.wordPool("noun").map((x) => x.w); ok(new Set(w).size === w.length, "no noun twice"); ok(L.pics().every((p) => p.e && /^[a-z]+$/.test(p.w)), "pictures"); }
// fair: each of 8 items about equally often (chi-square, 7 df, p > 0.0001 = 29.9), the wheel by its weights
{ const c = {}, N = 8000, it = L.parseWheel("a\nb\nc\nd\ne\nf\ng\nh"), r = R.seeded("fair"); for (let i = 0; i < N; i++) { const x = L.spin(r, it).i; c[x] = (c[x] || 0) + 1; } let q = 0; for (let i = 0; i < 8; i++) q += (c[i] - 1000) ** 2 / 1000; ok(q < 29.9, "wheel fair " + q); }
{ const it = L.parseWheel("Ann x3\nBen"), r = R.seeded("w"); ok(it[0].w === 3 && it[0].n === "Ann", "weights"); let a = 0; for (let i = 0; i < 8000; i++) { const s = L.spin(r, it); if (!s.i) a++; ok(s.i ? s.frac > 0.75 && s.frac < 1 : s.frac < 0.75, "the pointer is inside the winner's slice"); } ok(Math.abs(a / 8000 - 0.75) < 0.02, "3 of 4"); }
// teams: everybody once, sizes differ by one at most, balance beats luck
for (let s = 0; s < 200; s++) { const r = R.seeded("t" + s), p = [...Array(3 + s % 20)].map((_, i) => ({ n: "p" + i, w: 1 + (i * 7) % 5 })), k = 1 + s % 5, T = L.teams(r, p, k, s % 2 === 1), z = T.map((t) => t.length);
  ok(T.flat().length === p.length && new Set(T.flat().map((x) => x.n)).size === p.length, "all once"); ok(Math.max(...z) - Math.min(...z) <= 1, "even sizes"); }
{ const T = L.teams(R.seeded("b"), L.parsePeople("a 5\nb 3\nc 4\nd 2\ne 5\nf 1\ng 3\nh 4").map((x) => x), 2, true).map((t) => t.reduce((s, p) => s + p.w, 0)); ok(Math.abs(T[0] - T[1]) <= 1, "balanced " + T); }
ok(L.parsePeople("Ann 4\nBen\nMary Jane (2.5)")[2].n === "Mary Jane", "names with a skill");
// gifts: one ring, nobody themselves, pairs kept apart
for (let s = 0; s < 300; s++) { const g = L.gifts(R.seeded("g" + s), ["a", "b", "c", "d", "e"], [["a", "b"]]); ok(g.length === 5 && g.every(([x, y]) => x !== y && !(x + y === "ab" || x + y === "ba")), "gifts"); ok(new Set(g.map((x) => x[1])).size === 5, "everybody gets one"); let at = "a", c = 0; const m = new Map(g); do { at = m.get(at); c++; } while (at !== "a"); ok(c === 5, "one ring"); }
ok(L.gifts(R.seeded("x"), ["a", "b", "c"], [["a", "b"]]) === null, "impossible is said");
// colours, dates, times, places, codes
for (let h = 0; h < 360; h += 7) { const c = L.hsl2rgb(h, 60, 50), b = L.rgb2hsl(c); ok(Math.abs(b[0] - h) <= 1 || Math.abs(b[0] - h) >= 359, "hsl " + h); }
for (let i = 0; i < 500; i++) { const c = L.run("colors", { n: 1 }, [{ s: "col" + i }]).items[0]; ok(L.contrast(c.rgb, c.ink === "#ffffff" ? [255, 255, 255] : [17, 17, 17]) >= 4.2, "text on a colour can be read"); }
ok(L.run("dates", { from: "2024-02-29", to: "2024-02-29", n: 5 }, [{ s: "a1b2" }]).items[0].s === "2024-02-29", "leap day"); ok(L.dayNo("2023-02-29") === null, "no such day");
ok(L.run("dates", { days: "we", n: 50 }, [{ s: "a1b2" }]).items.every((d) => /Saturday|Sunday/.test(d.wd)), "weekends"); ok(L.run("dates", { from: "2026-12-21", to: "2026-12-23", days: "we" }, [{ s: "abcd" }]).err, "no weekend in range");
ok(L.tm({ from: "22:00", to: "02:00", step: "60" }).n === 5, "over midnight");
{ let north = 0, N = 6000, hi = 0; for (let i = 0; i < N; i += 20) L.run("places", { land: false, n: 20 }, [{ s: "pl" + i }]).items.forEach((p) => { if (p.lat > 0) north++; if (Math.abs(p.lat) > 30) hi++; }); ok(Math.abs(north / N - 0.5) < 0.03 && Math.abs(hi / N - 0.5) < 0.03, "even on the sphere: half of the area is beyond 30 degrees"); }
ok(L.whereIs([{ n: "Box", p: [[[[0, 0], [10, 0], [10, 10], [0, 10]], [[4, 4], [6, 4], [6, 6], [4, 6]]]] }], 5, 5) === "" && L.whereIs([{ n: "Box", p: [[[[0, 0], [10, 0], [10, 10], [0, 10]]]] }], 5, 5) === "Box", "point in country, holes");
{ const geo = L.readGeo(JSON.parse(require("fs").readFileSync(__dirname + "/../mes.fm/maps/data/countries-110m.json"))), at = (la, lo) => L.whereIs(geo, lo, la);
  for (const [la, lo, n] of [[55.7, 37.6, "Russia"], [66, -174, "Russia"], [-17.8, 178, "Fiji"], [-19, 30, "Zimbabwe"], [-17.8, -30, ""], [-85, 10, "Antarctica"], [-85, -170, "Antarctica"], [0, -30, ""], [45, -100, "United States of America"], [-25, 135, "Australia"]]) ok(at(la, lo) === n, la + "," + lo + " is " + n + ", not " + at(la, lo));
  const p = L.run("places", { land: true, n: 20 }, [{ s: "land" }], { geo }).items; ok(p.every((x) => x.s && x.s !== "Sea"), "land only"); let sea = 0; for (let i = 0; i < 60; i++) sea += L.run("places", { land: false, n: 20 }, [{ s: "se" + i }], { geo }).items.filter((x) => x.s === "Sea").length; ok(Math.abs(sea / 1200 - 0.71) < 0.05, "71% sea, got " + sea / 1200); }
ok(L.run("codes", { kind: "uuid", n: 50 }, [{ s: "uuid" }]).items.every((u) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(u.t)), "uuid v4"); ok(!/s=/.test(L.encode("codes", {}, [{ s: "abcd" }])), "codes never in a link");
{ const w = L.world(); ok(w.length === 195 && new Set(w.map((c) => c.c)).size === 195 && w.every((c) => D.cont[c.k] && c.cap), "195 countries"); const N = {}; w.forEach((c) => N[c.k] = (N[c.k] || 0) + 1); assert.deepStrictEqual(N, { AS: 47, EU: 45, AF: 54, NA: 23, OC: 14, SA: 12 }, JSON.stringify(N)); }
ok(L.csv([["a", 'x"y', "1,2"]]) === 'a,"x""y","1,2"\r\n', "csv"); ok(L.G.every((g) => new Set(g.opts.map((o) => o.k)).size === g.opts.length), "option names"); ok(new Set(L.newSeed()).size > 4 && /^[a-z0-9]{12}$/.test(L.newSeed()), "seed");
console.log("random-generators: " + n + " checks passed, " + L.G.length + " generators, " + L.wordPool("any").length + " words");
