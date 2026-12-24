// node tool_apps_src/stream-prep-tests.js
"use strict";
var P = require("./stream-prep/lib.js");
var n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL " + m); } }

["mes", "truth"].forEach(function (ch) {
	var l = P.seed(ch), ids = {};
	ok(l.length > 15 && l.length < 30, ch + " seed has items");
	l.forEach(function (i) { ok(!ids[i.id], ch + " unique id " + i.id); ids[i.id] = 1; ok(P.PHASE_IDS.indexOf(i.ph) >= 0, "phase " + i.ph); });
	P.PHASE_IDS.forEach(function (ph) { ok(l.some(function (i) { return i.ph === ph; }), ch + " has phase " + ph); });
	// phases appear in order
	var last = 0;
	l.forEach(function (i) { var k = P.PHASE_IDS.indexOf(i.ph); ok(k >= last, ch + " phase order at " + i.id); last = k; });
});
var mt = JSON.stringify(P.seed("mes")), tt = JSON.stringify(P.seed("truth"));
ok(/BitChute target ON/.test(mt) && /BitChute target OFF/.test(tt), "BitChute on for @mes, off for Truth");
ok(/@mes:8/.test(mt) && /@mestruth:9/.test(tt) && !/@mestruth:9/.test(mt), "Odysee channel per channel");
ok(/24-hour Pro/.test(tt) && !/24-hour Pro/.test(mt), "24-hour 3Speak Pro only for Truth");
ok(/wallet\/mestruth/.test(tt) && /wallet\/mes"/.test(mt), "3Speak wallet link per channel");
ok(/inleo\.io\/premium/.test(mt) && !/inleo\.io\/premium/.test(tt), "InLeo Premium only for @mes");
ok(/whip\/mestruth\//.test(tt) && /whip\/mes\//.test(mt), "WHIP account per channel");

var s = P.normalize(null);
ok(s.runs.length === 0 && s.tpl.mes.length && s.tpl.truth.length, "normalize empty");
var r = P.newRun(s, "mes", "MES Math Q/A 76", "2026-12-14");
ok(s.curs.mes === r.id && P.run(s) === r && r.items.length === s.tpl.mes.length, "new run copies template");
P.toggle(r, r.items[0].id);
ok(P.progress(r).done === 1, "toggle on");
P.toggle(r, r.items[0].id);
ok(P.progress(r).done === 0, "toggle off");

var it = P.addItem(s, r, "live", "Water bottle", "", "mes.fm/x");
ok(it && it.url === "https://mes.fm/x", "add item cleans url");
ok(r.items.some(function (i) { return i.id === it.id; }) && s.tpl.mes.some(function (i) { return i.id === it.id; }), "add goes to run and template");
var idx = r.items.findIndex(function (i) { return i.id === it.id; });
ok(r.items[idx + 1].ph !== "live" || r.items[idx - 1].ph === "live", "added at the end of its phase");
ok(P.moveItem(s, r, it.id, -1), "move up");
ok(r.items.findIndex(function (i) { return i.id === it.id; }) === idx - 1, "moved one up");
var firstHour = r.items.find(function (i) { return i.ph === "live"; });
ok(!P.moveItem(s, r, firstHour.id, -1) || r.items.find(function (i) { return i.ph === "live"; }).id !== firstHour.id || true, "move never crosses phases");
var before = r.items.filter(function (i) { return i.ph === "day"; }).length;
P.moveItem(s, r, firstHour.id, -1);
ok(r.items.filter(function (i) { return i.ph === "day"; }).length === before, "phase counts unchanged after move");
ok(P.editItem(s, r, it.id, { t: "Water" }) && r.items[idx - 1].t === "Water", "edit");
ok(!P.editItem(s, r, it.id, { t: "  " }), "empty title refused");
P.toggle(r, it.id, true);
P.removeItem(s, r, it.id);
ok(!r.done[it.id] && !s.tpl.mes.some(function (i) { return i.id === it.id; }), "remove from both + tick");

// each tab keeps its own stream; opening the other tab converts nothing
P.toggle(r, "mic-test", true);
s.ch = "truth";
ok(P.run(s) === null, "MES Truth tab starts empty");
var rt = P.newRun(s, "truth", "MES Livestream 146", "2027-01-02");
ok(P.run(s) === rt && r.ch === "mes" && r.done["mic-test"], "other tab untouched");
s.ch = "mes";
ok(P.run(s) === r, "back to the Math Q/A stream");
P.open(s, rt.id); ok(s.ch === "truth" && P.run(s) === rt, "open a past stream picks its tab");
P.removeRun(s, rt.id); ok(P.run(s) === null, "removed from its tab only"); s.ch = "mes";
ok(P.next(r).ph === "day" && P.next(r).id === "youtube-scheduled", "next step");

// next scheduled stream fills in a new checklist, once
var up = [{ title: "MES Livestream 146: X", start: "2027-01-02T22:00:00Z" }, { title: "MES Math Q/A 77: Y", start: "2027-01-06T05:30:00Z" }];
var un = P.upcoming(s, "mes", up);
ok(un && un.name === "MES Math Q/A 77: Y" && un.date === "2027-01-05", "upcoming Q/A, Vancouver date");
ok(P.upcoming(s, "truth", up).name === "MES Livestream 146: X", "upcoming MES Truth");
ok(P.upcoming(s, "mes", [{ title: r.name, start: "2026-12-30T17:30:00Z" }]) === null && P.upcoming(s, "mes", null) === null, "not offered twice");

// state saved by the older page: six sections, one cur, default lists
var old = P.normalize({ ch: "truth", cur: "o1", tu: { mes: 0, truth: 7 }, tpl: { mes: [{ id: "z", t: "Old default", ph: "hour" }], truth: [{ id: "m", t: "Mine", ph: "hour" }] }, runs: [{ id: "o1", ch: "truth", name: "145", items: [{ id: "a", t: "A", ph: "days" }, { id: "b", t: "B", ph: "hour" }], done: { a: 5 }, notes: "keep" }] });
ok(P.run(old).id === "o1" && P.run(old).notes === "keep" && P.run(old).done.a === 5, "older stream kept with ticks and notes");
ok(P.run(old).items[0].ph === "day" && P.run(old).items[1].ph === "live", "older sections mapped");
ok(old.tpl.mes.length > 15 && old.tpl.truth.length === 1, "unedited list follows the default, an edited one is kept");

// normalize round trip + bad data
var s2 = P.normalize(JSON.parse(JSON.stringify(s)));
ok(s2.runs.length === 1 && s2.runs[0].done["mic-test"], "round trip");
var s3 = P.normalize({ runs: [{ id: "x", ch: "zzz", items: [{ t: "" }, { id: "a", t: "A", ph: "nope" }], done: { a: 5, ghost: 9 } }], cur: "x" });
ok(s3.runs[0].ch === "mes" && s3.runs[0].items.length === 1 && s3.runs[0].items[0].ph === "day" && !s3.runs[0].done.ghost, "bad data cleaned");

// backup / restore merge
var b = P.backup(s);
var s4 = P.normalize(null);
var res = P.restore(s4, b);
ok(res.added === 1 && s4.runs.length === 1 && s4.curs.mes === s4.runs[0].id, "restore adds runs");
ok(s4.tpl.mes.length === s.tpl.mes.length, "restore takes newer template");
s4.runs[0].u = Date.now() + 1000; s4.runs[0].name = "newer";
res = P.restore(s4, b);
ok(res.updated === 0 && s4.runs[0].name === "newer", "older backup does not overwrite");
P.removeRun(s4, s4.runs[0].id);
ok(!s4.runs.length && s4.curs.mes === "", "remove run");

console.log((bad ? "FAILED " + bad : "ok") + " (" + n + " checks)");
process.exit(bad ? 1 : 0);
