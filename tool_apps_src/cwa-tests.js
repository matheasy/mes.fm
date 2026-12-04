// node tool_apps_src/cwa-tests.js
const CW = require("./cwa-calculator/lib.js");
let f = 0, n = 0; function eq(a, b, m) { n++; const ok = typeof b === "number" ? Math.abs(a - b) < 1e-9 : JSON.stringify(a) === JSON.stringify(b); if (!ok) { f++; console.log("FAIL", m, a, b); } }
let R = CW.compute([{ m: "85", c: "6" }, { m: "72", c: "6" }, { m: "64", c: "12" }, { m: "", c: "" }]);
eq(R.cwa, (85 * 6 + 72 * 6 + 64 * 12) / 24, "cwa"); eq(R.all, R.cwa, "all = cwa without prior"); eq(R.used, 3, "used"); eq(R.sumC, 24, "credits"); eq(R.simple, (85 + 72 + 64) / 3, "simple");
eq(R.rows[2].share, 50, "share"); eq(R.rows[0].lift, R.all - (72 * 6 + 64 * 12) / 18, "lift");
eq(CW.compute([{ m: "80", c: "" }]).skipped, 1, "half row"); eq(CW.compute([{ m: "80", c: "0" }]).cwa, null, "zero credits"); eq(CW.compute([{ m: "80", c: "-6" }]).used, 0, "negative");
eq(CW.compute([{ m: "120", c: "6" }]).outside, 1, "outside 0-100");
let P = CW.compute([{ m: "90", c: "6" }], { cwa: "70", credits: "42" }); eq(P.all, (90 * 6 + 70 * 42) / 48, "with prior"); eq(P.cwa, 90, "list cwa"); eq(P.allC, 48, "total credits");
eq(CW.compute([], { cwa: "70", credits: "42" }).all, 70, "prior only");
eq(CW.band(85, "au").s, "HD", "HD at 85"); eq(CW.band(84.99, "au").s, "D", "D below 85"); eq(CW.band(49.9, "au").s, "F", "F"); eq(CW.band(65, "au").l, "Credit", "CR");
eq(CW.band(80, "h").s, "H1", "H1"); eq(CW.band(72, "h").s, "H2B", "H2B"); eq(CW.band(60, "uk").s, "2:1", "2:1"); eq(CW.band(39, "gh").s, "F", "gh fail"); eq(CW.band(70, "gh").l, "First Class", "gh first");
eq(CW.band(90, "nope").s, "HD", "unknown scheme = au"); eq(CW.band(null, "au"), null, "no mark");
eq(CW.need(70, 48, 75, 24), (75 * 72 - 70 * 48) / 24, "need"); eq(CW.need(70, 48, 75, 0), null, "no remaining");
eq(CW.range(70, 48, 24), { lo: 70 * 48 / 72, hi: (70 * 48 + 2400) / 72 }, "range");
let T = CW.needTable(70, 48, 24, "au"); eq(T.length, 4, "4 bands above F"); eq(T[0].st, "impossible", "HD impossible"); eq(T[3].st, "ok", "pass ok"); eq(CW.needTable(80, 48, 6, "au")[3].st, "secure", "pass secure"); eq(T[2].st, "ok", "credit ok");
eq(CW.parse("Calculus\t85\t6\nPhysics 72 6\n64, 12\nnothing here"), [{ n: "Calculus", m: "85", c: "6" }, { n: "Physics", m: "72", c: "6" }, { n: "", m: "64", c: "12" }], "parse");
const st = { title: "Year 1", scheme: "uk", pw: "68.5", pc: "120", rows: [{ n: "Maths ✓", m: "71", c: "20" }, CW.blankRow()], target: "70", rem: "60" };
const d = CW.decode(CW.encode(st)); eq(d.title, "Year 1", "title"); eq(d.scheme, "uk", "scheme"); eq(d.pw, "68.5", "prior"); eq(d.rows[0], { n: "Maths ✓", m: "71", c: "20" }, "row"); eq(d.rows.length, 5, "padded"); eq(d.rem, "60", "rem");
eq(CW.decode("junk"), null, "bad"); eq(CW.decode("1" + Buffer.from('["",1,"","",[["a","1","2"]],"",""]').toString("base64")).scheme, "au", "bad scheme -> au");
eq(CW.fromLists("85,72", "6,6,12")[2], { n: "", m: "", c: "12" }, "lists");
eq(CW.num("72,5"), 72.5, "decimal comma"); eq(CW.fix(70.666, 2), "70.67", "fix");
console.log(f ? f + " of " + n + " FAILED" : "all " + n + " passed"); process.exit(f ? 1 : 0);
