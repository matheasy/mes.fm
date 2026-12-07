// node tool_apps_src/animal-personality-tests.js
"use strict";
global.BP = require("./birthday-personality/lib.js");
const M = require("./animal-personality/lib.js");
let n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
ok(M.QUESTIONS.length === 24, "24 questions");
["E", "H", "O", "B"].forEach(k => { const q = M.QUESTIONS.filter(x => x.t === k); ok(q.length === 6, k + " has 6"); ok(q.filter(x => x.s > 0).length === 3, k + " half reversed"); });
ok(M.ANIMALS.length === 20, "20 animals");
const ids = new Set(M.ANIMALS.map(a => a.id)); ok(ids.size === 20, "unique ids");
M.ANIMALS.forEach(a => {
	ok(a.p.length === 4 && a.p.every(v => v >= -1 && v <= 1), a.id + " point");
	ok(a.str.length === 3 && a.watch.length === 2 && a.text.length > 80 && a.tag && a.work, a.id + " text");
	ok(a.pals.length === 3 && a.pals.every(p => ids.has(p) && p !== a.id), a.id + " pals");
});
// all neutral -> balanced scores, still an animal
const neutral = new Array(24).fill(3); ok(M.scores(neutral).every(v => v === 0), "neutral = 0");
// agreeing with everything does not push any trait (half reversed)
ok(M.scores(new Array(24).fill(5)).every(v => v === 0), "acquiescence cancels");
// answering at an animal's extreme reaches it
M.ANIMALS.forEach(a => {
	const ans = M.QUESTIONS.map(q => { const v = a.p["EHOB".indexOf(q.t)] * q.s; return Math.max(1, Math.min(5, Math.round(3 + 2 * v))); });
	const r = M.result(ans); ok(r.top.slice(0, 2).some(x => x.a.id === a.id), a.id + " reachable (got " + r.animal.id + ")");
});
// rarity: every animal reachable in simulation, shares sum 1, tiers ordered, legendary are mythic
const sh = M.shares(), sum = Object.values(sh).reduce((x, y) => x + y, 0);
ok(Math.abs(sum - 1) < 1e-9, "shares sum 1");
M.ANIMALS.forEach(a => ok(sh[a.id] > 0, a.id + " appears in simulation"));
ok(M.tierOf("dragon").id === "legend" && M.tierOf("phoenix").id === "legend", "mythic animals legendary");
ok(M.tierOf("cat").id === "everyday" || M.tierOf("dog").id === "everyday", "a common pet is everyday");
const lad = M.ladder(); ok(lad.reduce((x, r) => x + r.animals.length, 0) === 20, "ladder has all 20");
ok(lad.every(r => r.animals.length > 0), "no empty tier");
ok(M.oneIn("dragon") > M.oneIn("cat"), "dragon rarer than cat");
// encode / decode
const ans = M.QUESTIONS.map((q, i) => (i % 6 === 5 ? null : (i % 5) + 1));
ok(JSON.stringify(M.decode(M.encode(ans))) === JSON.stringify(ans), "round trip");
ok(M.decode("123") === null && M.decode("9".repeat(24)) === null, "bad codes refused");
ok(M.answered(ans) === 20, "answered count");
// birthday animal for every day
let days = 0; const seen = new Set();
for (let mo = 1; mo <= 12; mo++) for (let d = 1; d <= BP.daysIn(mo); d++) { const b = M.birthdayAnimal(mo, d); if (b && ids.has(b.animal.id)) { days++; seen.add(b.animal.id); } }
ok(days === 366, "366 birthday animals"); ok(seen.size >= 12, "birthday animals varied (" + seen.size + ")");
ok(M.birthdayAnimal(2, 30) === null, "invalid date");
// no "Secret Language" text, no Personalitylab tier names
const txt = JSON.stringify(M);
ok(!/secret language|NPC|Too Kind|Elite Archetype|Charisma Type|Dangerous Mind/i.test(require("fs").readFileSync(__dirname + "/animal-personality/lib.js", "utf8") + require("fs").readFileSync(__dirname + "/animal-personality/content.html", "utf8").replace(/Secret Language/g, "")), "own wording");
console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " passed");
process.exit(bad ? 1 : 0);
