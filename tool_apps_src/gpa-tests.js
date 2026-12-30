// node tool_apps_src/gpa-tests.js
const GP = require("./gpacalculator/lib.js");
let f = 0, n = 0; function eq(a, b, m) { n++; const ok = typeof b === "number" ? Math.abs(a - b) < 1e-9 : JSON.stringify(a) === JSON.stringify(b); if (!ok) { f++; console.log("FAIL", m, JSON.stringify(a), JSON.stringify(b)); } }
// parsing
eq(GP.parseGrade("A-", "4").pts, 3.7, "A- 4.0"); eq(GP.parseGrade("a+", "433").pts, 4.33, "A+ 4.33"); eq(GP.parseGrade("A+", "4").pts, 4.0, "A+ 4.0"); eq(GP.parseGrade("b +", "4").pts, 3.3, "B + spaced");
eq(GP.parseGrade("93", "4").pts, 4.0, "93"); eq(GP.parseGrade("92.6", "4").pts, 4.0, "rounds 92.6->93"); eq(GP.parseGrade("92.4", "4").pts, 3.7, "92.4->92"); eq(GP.parseGrade("90", "433").pts, 4.33, "90 on 433");
eq(GP.parseGrade("64", "4").pts, 0, "64 fails"); eq(GP.parseGrade("65", "4").pts, 1.0, "65"); eq(GP.parseGrade("49", "433").pts, 0, "49 on 433"); eq(GP.parseGrade("50", "433").pts, 1.0, "50 on 433");
eq(GP.parseGrade("Z", "4"), null, "Z"); eq(GP.parseGrade("", "4"), null, "empty"); eq(GP.parseGrade("150", "4"), null, "150"); eq(GP.parseGrade("F-", "4").label, "F", "F-");
// term GPA: A (3 cr) + B (4 cr) + 85% (3 cr, 3.0 on 4.0) = (12 + 12 + 9) / 10
let T = GP.term([{ g: "A", c: "3" }, { g: "B", c: "4" }, { g: "85", c: "3" }, { g: "", c: "" }], "4", false);
eq(T.gpa, 3.3, "term gpa"); eq(T.credits, 10, "credits"); eq(T.used, 3, "used");
eq(GP.term([{ g: "A" }], "4", false).credits, 1, "blank credits = 1"); eq(GP.term([{ g: "Q", c: "3" }], "4", false).skipped, 1, "skipped bad grade"); eq(GP.term([{ g: "A", c: "-2" }], "4", false).skipped, 1, "negative credits");
// weighting: honors +0.5, AP +1.0, but not on an F
T = GP.term([{ g: "A", c: "1", l: "a" }, { g: "B", c: "1", l: "h" }, { g: "F", c: "1", l: "a" }], "4", true); eq(T.gpa, (5 + 3.5 + 0) / 3, "weighted");
eq(GP.term([{ g: "A", c: "1", l: "a" }], "4", false).gpa, 4, "unweighted ignores level");
// overall with prior + 2 terms
let ws = GP.blankWs(); ws.prior = { gpa: "3.5", credits: "30" }; ws.terms = [{ name: "a", courses: [{ g: "A", c: "3" }] }, { name: "b", courses: [{ g: "C", c: "3" }] }];
let O = GP.overall(ws); eq(O.credits, 36, "overall credits"); eq(O.gpa, (3.5 * 30 + 12 + 6) / 36, "overall gpa");
// planner: prior 3.5 x 30 credits, want 3.6 over 15 more -> (3.6*45 - 105)/15 = 3.8
ws = GP.blankWs(); ws.prior = { gpa: "3.5", credits: "30" }; O = GP.overall(ws); let P = GP.planNeeded(O, "4", "3.6", "15"); eq(P.need, 3.8, "plan need"); eq(P.status, "ok", "plan ok");
eq(GP.planNeeded(O, "4", "3.9", "5").status, "impossible", "plan impossible"); eq(GP.planNeeded(O, "4", "2.0", "15").status, "secure", "plan secure"); eq(GP.planNeeded(O, "4", "", "15"), null, "plan blank");
// letterFor
eq(GP.letterFor(3.5, "4"), "B+", "3.5 -> B+"); eq(GP.letterFor(4.0, "4"), "A", "4.0 -> A"); eq(GP.letterFor(4.2, "433"), "A", "4.2 on 433 -> A"); eq(GP.letterFor(4.33, "433"), "A+", "4.33 -> A+"); eq(GP.letterFor(0, "4"), "F", "0 -> F"); eq(GP.letterFor(3.7, "4"), "A-", "3.7");
// share round trip
ws = GP.blankWs(); ws.scale = "433"; ws.weighted = true; ws.prior = { gpa: "3.2", credits: "45" }; ws.terms = [GP.blankTerm("Fall ✓"), GP.blankTerm("Spring")]; ws.terms[0].courses[0] = { n: "Calc", g: "A-", c: "4", l: "a" }; ws.cur = 1; ws.plan = { target: "3.5", credits: "15" };
let d = GP.decode(GP.encode(ws)); eq(d.scale, "433", "scale"); eq(d.weighted, true, "weighted"); eq(d.prior, { gpa: "3.2", credits: "45" }, "prior"); eq(d.terms.length, 2, "terms"); eq(d.terms[0].name, "Fall ✓", "unicode"); eq(d.terms[0].courses[0], { n: "Calc", g: "A-", c: "4", l: "a" }, "course"); eq(d.cur, 1, "cur"); eq(d.plan, { target: "3.5", credits: "15" }, "plan");
d = GP.decode(GP.encode(ws, true)); eq(d.terms.length, 1, "only current"); eq(d.terms[0].name, "Spring", "only name"); eq(GP.decode("junk"), null, "bad");
// old shares
let o = GP.fromOldShare({ type: "percentage", scale: "4", grades: [["93", "3"], ["85", "4"]] }); eq(o.terms[0].courses[0], { n: "", g: "93", c: "3", l: "r" }, "old pct"); eq(GP.term(o.terms[0].courses, "4", false).used, 2, "old computes");
o = GP.fromOldShare({ type: "letter", scale: "4", grades: [["3.70", "3"], ["4.00", "4"], ["0.00", "2"]] }); eq(o.terms[0].courses.slice(0, 3).map(c => c.g), ["A-", "A", "F"], "old letters 4.0");
o = GP.fromOldShare({ type: "letter", scale: "433", grades: [["4.33", "3"], ["3.67", "3"]] }); eq(o.scale, "433", "old scale"); eq(o.terms[0].courses.slice(0, 2).map(c => c.g), ["A+", "A-"], "old letters 4.33");
eq(GP.fromOldShare({}), null, "old empty");
// more scales
eq(GP.parseGrade("o", "10").pts, 10, "O on 10"); eq(GP.parseGrade("A+", "10").pts, 9, "A+ 10"); eq(GP.parseGrade("p", "10").pts, 4, "P 10"); eq(GP.parseGrade("85", "10").pts, 9, "85 on 10"); eq(GP.parseGrade("39", "10").label, "F", "39 on 10");
eq(GP.parseGrade("E", "5").pts, 1, "E on 5"); eq(GP.parseGrade("72", "5").pts, 5, "72 on 5"); eq(GP.parseGrade("E", "4"), null, "E not on 4.0"); eq(GP.letterFor(4.0, "4"), "A", "4.0 = A"); eq(GP.letterFor(9.4, "10"), "A+", "9.4 = A+");
// custom scale
GP.setCustom({ letters: [["A", "4"], ["B", "3"], ["c", 2], ["F", 0], ["", 3], ["A", 1]], pct: [[95, 4], [85, 3], [75, 2]] });
eq(GP.SCALES.c.letters.length, 4, "custom letters deduped"); eq(GP.parseGrade("94", "c").pts, 3, "custom 94"); eq(GP.parseGrade("70", "c").pts, 0, "custom adds 0 row"); eq(GP.parseGrade("C", "c").pts, 2, "custom c");
let w = GP.blankWs(); w.scale = "c"; w.custom = GP.cleanCustom({ letters: [["A", 4], ["F", 0]], pct: [[80, 4]] }); w.terms[0].courses[0] = { n: "x", g: "85", c: "3", l: "r" };
let dd = GP.decode(GP.encode(w)); eq(dd.scale, "c", "custom scale in link"); eq(dd.custom.pct, [[80, 4], [0, 0]], "custom cutoffs in link");
// bands, rows, lift, letters, trend, curve
let B = GP.bands("4"); eq(B[0].from, 0, "bands start at 0"); eq(B[B.length - 1].to, 100, "bands end at 100"); eq(B[B.length - 1].label, "A", "top band A");
let R = GP.rows([{ n: "a", g: "A", c: "3" }, { n: "b", g: "C", c: "1" }], "4", false); eq(R[1].lift, (12 + 2) / 4 - 4, "C pulls down"); eq(R[0].lift, 3.5 - 2, "A lifts");
eq(GP.rows([{ g: "A", c: "3" }], "4", false)[0].lift, null, "single course no lift");
eq(GP.byLetter(R, "4").map(x => x.label), ["A", "C"], "byLetter order"); eq(GP.byLetter(R, "4")[0].credits, 3, "byLetter credits");
w = GP.blankWs(); w.prior = { gpa: "3", credits: "10" }; w.terms = [{ name: "T", courses: [{ g: "A", c: "10" }] }];
eq(GP.trend(w)[0].cum, 3.5, "trend cum"); eq(GP.needCurve(GP.overall(w), "4", "3.6", 5)[4][1], (3.6 * 25 - 70) / 5, "need curve");
// 4.2 + Bangladesh SSC / HSC scales, meaning tiers
eq(GP.parseGrade("97", "42").pts, 4.2, "97 on 4.2"); eq(GP.parseGrade("96", "42").pts, 4.0, "96 on 4.2"); eq(GP.parseGrade("A+", "42").pts, 4.2, "A+ 4.2"); eq(GP.letterFor(4.2, "42"), "A+", "4.2 = A+");
eq(GP.parseGrade("80", "bd").pts, 5, "80 SSC"); eq(GP.parseGrade("79", "bd").pts, 4, "79 SSC"); eq(GP.parseGrade("65", "bd").pts, 3.5, "65 SSC"); eq(GP.parseGrade("55", "bd").pts, 3, "55 SSC");
eq(GP.parseGrade("45", "bd").pts, 2, "45 SSC"); eq(GP.parseGrade("33", "bd").pts, 1, "33 SSC"); eq(GP.parseGrade("32", "bd").pts, 0, "32 SSC"); eq(GP.parseGrade("A-", "bd").pts, 3.5, "A- SSC"); eq(GP.letterFor(3.5, "bd"), "A-", "3.5 SSC = A-");
eq(GP.noWeight("bd"), true, "no weight SSC"); eq(GP.noWeight("42"), false, "weight 4.2");
ws = GP.blankWs(); ws.scale = "bd"; eq(GP.decode(GP.encode(ws)).scale, "bd", "bd in link"); ws.scale = "42"; eq(GP.decode(GP.encode(ws)).scale, "42", "42 in link");
eq(GP.meaning(3.36, "4"), { sys: "us", tier: 1 }, "3.36 = B+ tier"); eq(GP.meaning(3.1, "4").tier, 2, "3.1 B"); eq(GP.meaning(3.7, "4"), { sys: "us", tier: 0 }, "3.7 top"); eq(GP.meaning(1.9, "4").tier, 5, "1.9 low"); eq(GP.meaning(3.995, "433").tier, 0, "rounds");
eq(GP.meaning(5, "bd").tier, 0, "GPA-5"); eq(GP.meaning(4.94, "bd").tier, 1, "4.94 SSC"); eq(GP.meaning(4.6, "5"), { sys: "ng", tier: 0 }, "first class"); eq(GP.meaning(7, "10"), { sys: "in", tier: 2 }, "7 CGPA"); eq(GP.meaning(null, "4"), null, "no gpa");
/* quick box */
let Q = GP.quick("92 85 78", "4"); eq(GP.fix(Q.gpa, 2), "3.00", "92 85 78 = 3.0"); eq(GP.fix(Q.avg, 1), "85.0", "average"); eq(GP.quick("92, 85,78%", "4").items.length, 3, "commas and %");
eq(GP.fix(GP.quick("92x4 85x3", "4").gpa, 3), "3.400", "credits with x"); eq(GP.quick("92 % x 4", "4").items.map(x => [x.t, x.c]), [["92", "4"]], "spaces round % and x"); eq(GP.quick("92,5 85", "4").items.map(x => x.t), ["92.5", "85"], "decimal comma");
eq(GP.quick("89.6", "4").gpa, 3.7, "89.6 rounds to 90"); eq(GP.quick("B+ 90", "4").avg, null, "no average with letters"); eq(GP.quick("B+ 90", "433").items.map(x => x.g.pts), [3.33, 4.33], "4.33 scale"); eq(GP.quick("hello 80", "4").bad, ["hello"], "bad word named"); eq(GP.quick("", "4").gpa, null, "empty");
console.log(f ? f + " of " + n + " FAILED" : "all " + n + " passed"); process.exit(f ? 1 : 0);
