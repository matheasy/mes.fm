/* node tool_apps_src/midterm-grade-calculator-tests.js */
"use strict";
var MT = require("./midterm-grade-calculator/lib.js");
var n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
function near(a, b, m) { ok(a != null && Math.abs(a - b) < 1e-6, m + " (" + a + " vs " + b + ")"); }

// need
var r = MT.need({ cur: "82", w: "25", target: "85" });
near(r.needed, 94, "need 82/25/85 -> 94"); ok(r.status === "ok", "status ok");
near(r.base, 61.5, "base"); near(r.max, 86.5, "max");
ok(MT.need({ cur: "95", w: "20", target: "70" }).status === "secure", "secure");
ok(MT.need({ cur: "50", w: "20", target: "90" }).status === "impossible", "impossible");
ok(MT.need({ cur: "80", w: "0", target: "90" }).status === "bad", "zero weight bad");
ok(MT.need({ cur: "80", w: "", target: "90" }).status === "incomplete", "incomplete");
near(MT.need({ cur: "70", w: "100", target: "88" }).needed, 88, "weight 100 = target");
near(MT.need({ cur: "78,5", w: "30", target: "80" }).needed, (80 - 78.5 * 0.7) / 0.3, "decimal comma");

// after
var a = MT.after({ cur: "82", w: "25", score: "70" });
near(a.grade, 79, "after 82/25/70 -> 79"); near(a.change, -3, "change");
a = MT.after({ cur: "82", w: "25", score: "70", fw: "40", target: "80" });
near(a.finalNeeded, (80 - 79 * 0.6) / 40 * 100, "final needed chained"); ok(a.finalStatus === "ok", "final ok");
ok(MT.after({ cur: "82", w: "25" }).status === "incomplete", "after incomplete");
ok(MT.after({ cur: "82", w: "120", score: "5" }).status === "bad", "after bad weight");

// hs
var h = MT.hs([{ g: "88", w: "40" }, { g: "92", w: "40" }, { g: "80", w: "20" }], "");
near(h.grade, 88, "hs done 88"); ok(h.status === "done", "hs done");
h = MT.hs([{ g: "85", w: "40" }, { g: "88", w: "40" }, { g: "", w: "20" }], "90");
near(h.needed, (90 * 100 - 85 * 40 - 88 * 40) / 20, "hs needed"); ok(h.status === "impossible", "hs 98 > 100? " + h.needed);
h = MT.hs([{ g: "85", w: "40" }, { g: "88", w: "40" }, { g: "", w: "20" }], "85");
near(h.needed, 79, "hs needed 79"); ok(h.status === "ok", "hs ok"); ok(h.missing === 2, "missing idx");
h = MT.hs([{ g: "80", w: "45" }, { g: "90", w: "45" }, { g: "70", w: "12" }], "");
near(h.grade, (80 * 45 + 90 * 45 + 70 * 12) / 102, "weights normalised");
ok(MT.hs([{ g: "", w: "40" }, { g: "", w: "40" }, { g: "", w: "20" }], "80").status === "incomplete", "two missing");
MT.SPLITS.forEach(function (s) { near(s[0] + s[1] + s[2], 100, "split sums 100"); });

// query
var q = MT.fromQuery("?m=after&cur=82&w=25&s=70&hacker=<x>");
ok(q.m === "after" && q.p.cur === "82" && q.p.s === "70" && !q.p.hacker, "fromQuery");
ok(MT.fromQuery("") === null, "empty query");
ok(MT.toQuery("need", { cur: "78", w: "25", t: "80", x: "1" }) === "?m=need&cur=78&w=25&t=80", "toQuery");
ok(MT.letter(91) === "A-", "letter");

// saved courses + ?c= links
var cs = [MT.clean({ name: "Biology ✓", m: "after", acur: "82", aw: "25", as: "70" }), MT.clean({ name: "Math", cur: "78", w: "40", t: "50" }), MT.blank("Empty")];
var enc = MT.encodeCourses(cs, 1), dec = MT.decodeCourses(enc);
ok(/^[A-Za-z0-9_-]+$/.test(enc), "encoded is url-safe");
ok(dec && dec.cur === 1 && dec.courses.length === 3, "decode count + cur");
ok(dec.courses[0].name === "Biology ✓" && dec.courses[0].m === "after" && dec.courses[0].as === "70", "decode course 1");
ok(dec.courses[1].t === "50" && dec.courses[1].m === "need", "decode course 2");
ok(dec.courses[2].w1 === "40" && MT.isBlank(dec.courses[2]), "blank course keeps default split");
ok(MT.decodeCourses("garbage!!") === null && MT.decodeCourses("") === null, "bad links");
ok(MT.isBlank(MT.blank()) && !MT.isBlank(cs[1]), "isBlank");
ok(MT.clean({ m: "evil", cur: "1234567890123456" }).m === "need" && MT.clean({ cur: "1234567890123456" }).cur.length === 12, "clean");

console.log(bad ? bad + " of " + n + " checks FAILED" : "all " + n + " checks passed");
process.exit(bad ? 1 : 0);
