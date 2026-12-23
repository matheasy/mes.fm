/* node tool_apps_src/plants-tests.js : next check date, learning, symptom ranking, light, pots, calendar file, backup and the plant data */
"use strict";
const L = require("./plants/lib.js"), D = require("./plants/data.js"), A = require("assert");
let n = 0; const t = (name, f) => { try { f(); n++; } catch (e) { console.error("FAIL " + name + "\n  " + e.message); process.exitCode = 1; } };
const P = id => { const p = D.PLANTS.find(x => x.id === id); A(p, id); return p; };
const my = (o) => Object.assign({ id: "abcd", sp: "", name: "x", pot: "m", light: 3, k: 1, log: [] }, o);

t("days", () => { A.equal(L.addDays("2026-12-30", 3), "2027-01-02"); A.equal(L.addDays("2028-02-28", 1), "2028-02-29"); A.equal(L.diff("2026-03-01", "2026-04-01"), 31); A(isNaN(L.num("2026-02-30"))); A(isNaN(L.num("x"))); A.equal(L.iso(new Date(2026, 0, 5, 23, 59)), "2026-01-05"); });
t("rest season flips in the south", () => { A(L.resting("2026-12-22")); A(!L.resting("2026-12-22", true)); A(L.resting("2026-07-01", true)); A(!L.resting("2026-07-01")); });
t("never watered = look today", () => { const s = L.status(P("pothos"), my(), "2026-06-01"); A(s.due); A.equal(s.next, "2026-06-01"); A.equal(s.since, null); });
t("interval: drier plants wait longer, winter longer, small pot and sun shorter", () => {
	const g = (id, o, d) => L.interval(P(id), my(o), d || "2026-06-01");
	A(g("venus-flytrap") < g("boston-fern")); A(g("boston-fern") < g("rubber-plant")); A(g("rubber-plant") < g("pothos")); A(g("pothos") < g("jade-plant"));
	A(g("pothos", {}, "2026-01-05") > g("pothos")); A(g("pothos", { pot: "s" }) < g("pothos")); A(g("pothos", { pot: "l" }) > g("pothos")); A(g("pothos", { light: 1 }) > g("pothos")); A(g("pothos", { light: 4 }) < g("pothos"));
});
t("rhythm from the source is used as it is", () => { A.equal(L.interval(P("zz-plant"), my({ pot: "s" }), "2026-06-01"), 15); A.equal(L.interval(P("zz-plant"), my(), "2026-01-01"), 30); A.equal(L.interval(P("air-plant"), my(), "2026-01-01"), 7); });
t("cyclamen grows in winter", () => A(L.interval(P("cyclamen"), my(), "2026-01-01") < L.interval(P("cyclamen"), my(), "2026-07-01")));
t("own plant without a guide entry works", () => { A.equal(L.interval(null, my({ w: "bone" }), "2026-06-01"), 16); A.equal(L.interval(null, my(), "2026-06-01"), 7); });
t("watering sets the next check", () => { const p = L.record(P("rubber-plant"), my(), "", "2026-06-01"); const s = L.status(P("rubber-plant"), p, "2026-06-05"); A.equal(s.next, "2026-06-08"); A.equal(s.left, 3); A(!s.due); A.equal(s.since, 4); A.equal(L.status(P("rubber-plant"), p, "2026-06-10").late, 2); });
t("still wet: longer gap and a short snooze", () => {
	const sp = P("rubber-plant"); let p = L.record(sp, my(), "", "2026-06-01"); p = L.record(sp, p, "wet", "2026-06-08");
	A(p.k > 1.15); const s = L.status(sp, p, "2026-06-08"); A(!s.due); A(s.left >= 1 && s.left <= 3, "left " + s.left); A.equal(L.lastWater(p), "2026-06-01");
	const q = L.record(sp, p, "ok", "2026-06-11"); A(L.interval(sp, q, "2026-06-11") >= 8);
});
t("still wet the second time keeps moving on", () => { const sp = P("rubber-plant"); let p = L.record(sp, my(), "", "2026-06-01"); p = L.record(sp, p, "wet", "2026-06-08"); const n1 = L.next(sp, p, "2026-06-08"); p = L.record(sp, p, "wet", n1); A(L.diff(n1, L.next(sp, p, n1)) >= 1); });
t("bone dry: shorter gap", () => { const sp = P("rubber-plant"); let p = L.record(sp, my(), "", "2026-06-01"); p = L.record(sp, p, "dry", "2026-06-08"); A.equal(L.interval(sp, p, "2026-06-08"), 6); });
t("bone dry after a holiday teaches nothing", () => { const sp = P("rubber-plant"); let p = L.record(sp, my(), "", "2026-06-01"); p = L.record(sp, p, "dry", "2026-07-01"); A.equal(p.k, 1); });
t("just right a bit later moves half way", () => { const sp = P("rubber-plant"); let p = L.record(sp, my(), "", "2026-06-01"); p = L.record(sp, p, "ok", "2026-06-10"); A.equal(L.interval(sp, p, "2026-06-10"), 8); });
t("learning settles near the real gap", () => { const sp = P("rubber-plant"); let p = L.record(sp, my(), "", "2026-04-01"), day = "2026-04-01", real = 12; for (let i = 0; i < 12; i++) { let g = L.next(sp, p, day); while (L.diff(day, g) < real - 1) { p = L.record(sp, p, "wet", g); g = L.next(sp, p, g); } const el = L.diff(day, g); p = L.record(sp, p, el > real + 1 ? "dry" : "ok", g); day = g; } const iv = L.interval(sp, p, "2026-06-01"); A(iv >= 10 && iv <= 15, "got " + iv); });
t("factor stays in bounds", () => { const sp = P("rubber-plant"); let p = my(); let d = "2026-05-01"; for (let i = 0; i < 40; i++) { p = L.record(sp, p, "dry", d); d = L.addDays(d, 1); } A(p.k >= L.KMIN); p = L.record(sp, my(), "", "2026-04-01"); d = "2026-04-01"; for (let i = 0; i < 40; i++) { d = L.addDays(d, 5); p = L.record(sp, p, "wet", d); } A(p.k <= L.KMAX); });
t("undo gives back the plant as it was", () => { const sp = P("rubber-plant"), a = L.record(sp, my(), "", "2026-06-01"), b = L.record(sp, a, "wet", "2026-06-08"), c = L.undo(b); A.deepEqual(c.log, a.log); A.equal(c.k, a.k); A.equal(b.log.length, 2); A.equal(L.undo(my()).log.length, 0); });

t("symptoms: wet soil + yellow = too much water; dry = too little", () => {
	A.equal(L.rank(D, ["yellow"], { soil: "wet" })[0].id, "wet"); A.equal(L.rank(D, ["yellow"], { soil: "dry" })[0].id, "dry");
	A.equal(L.rank(D, ["droop"], { soil: "dry" })[0].id, "dry"); A(["wet", "rot"].includes(L.rank(D, ["droop"], { soil: "wet" })[0].id));
	A.equal(L.rank(D, ["mushy"], {})[0].id, "rot"); A.equal(L.rank(D, ["webs"], {})[0].id, "mites"); A.equal(L.rank(D, ["leggy"], {})[0].id, "dim"); A.equal(L.rank(D, ["bleach"], { light: "sun" })[0].id, "sun");
	A.equal(L.rank(D, ["yellow"], { where: "low" })[0].id, "old"); A.equal(L.rank(D, ["tips"], { crust: "yes" })[0].id, "salt"); A.equal(L.rank(D, [], { soil: "wet" }).length, 0);
});
t("symptoms: the plant changes the order", () => { const pos = (sp, c) => L.rank(D, ["tips"], {}, sp && P(sp)).findIndex(x => x.id === c); A(pos("spider-plant", "tap") < pos("rubber-plant", "tap")); A.equal(pos("jade-plant", "air"), -1); A.equal(L.rank(D, ["tips"], {}, P("calathea-orbifolia"))[0].id, "air"); });
t("answers never bring up a cause no picked picture has", () => A(!L.rank(D, ["leggy"], { soil: "wet", crust: "yes", light: "sun" }).some(x => x.id === "wet")));

t("light table", () => {
	const g = (d, f, s, b) => L.lightAt(d, f, s, b);
	A.equal(g("N", 1), 2); A.equal(g("N", 5), 1); A.equal(g("N", 12), 0); A.equal(g("E", 1), 3); A.equal(g("W", 3), 2); A.equal(g("E", 8), 1); A.equal(g("S", 1), 4); A.equal(g("S", 4), 3); A.equal(g("S", 9), 2); A.equal(g("S", 18), 1); A.equal(g("S", 25), 0);
	A.equal(g("N", 1, true), 4); A.equal(g("S", 1, true), 2); A.equal(g("S", 1, false, true), 3); A.equal(g("N", 20, false, true), 0);
	for (const d of "NESW") for (let f = 0.5; f < 25; f += 0.5) A(g(d, f) >= g(d, f + 0.5));
});
t("light fit", () => { A.equal(L.fit(P("peace-lily"), 4), "sun"); A.equal(L.fit(P("yucca"), 4), "good"); A.equal(L.fit(P("yucca"), 1), "dark"); A.equal(L.fit(P("pothos"), 1), "ok"); A.equal(L.fit(P("pothos"), 3), "good"); });
t("pots", () => { A.deepEqual(L.potUp(6), [7, 8]); A(L.waterMl(4) >= 100 && L.waterMl(4) <= 250, L.waterMl(4)); A(L.waterMl(6) > L.waterMl(4)); A(L.waterMl(12) < 8000); });
t("calendar file", () => {
	const s = L.ics([{ id: "ab12", title: "Check the soil: Fern, big; one", note: "Line 1\nLine 2 " + "x".repeat(120), day: "2026-06-08", every: 7 }], "08:30", "20260601T000000Z");
	A(s.includes("DTSTART:20260608T083000\r\n")); A(s.includes("RRULE:FREQ=DAILY;INTERVAL=7")); A(s.includes("Fern\\, big\\; one")); A(s.includes("\\nLine 2")); A(s.split("\r\n").every(l => l.length <= 75)); A(s.endsWith("END:VCALENDAR\r\n")); A.equal((s.match(/BEGIN:/g) || []).length, (s.match(/END:/g) || []).length); A(!/[^\r]\n/.test(s));
});
t("backup: round trip, rubbish dropped", () => {
	const p = L.record(P("pothos"), my({ sp: "pothos", room: "Hall", note: "n", pic: true, w: "top" }), "", "2026-06-01"); const c = L.cleanBackup(JSON.parse(JSON.stringify({ app: "mes-plants", plants: [p] })))[0];
	A.equal(c.name, "x"); A.deepEqual(c.log, p.log); A.equal(c.room, "Hall"); A.equal(L.cleanBackup({}), null); A.equal(L.cleanBackup(null), null);
	const bad = L.cleanBackup({ app: "mes-plants", plants: [null, { id: "<b>", name: 5, pot: "zz", light: 9, k: 999, log: [{ d: "nope", a: "water" }, { d: "2026-01-01", a: "eval" }] }] }); A.equal(bad.length, 1); A.equal(bad[0].pot, "m"); A.equal(bad[0].k, L.KMAX); A.equal(bad[0].log.length, 0); A(/^[a-z0-9]+$/.test(bad[0].id));
	A.deepEqual(L.merge([{ id: "a", n: 1 }, { id: "b" }], [{ id: "a", n: 2 }, { id: "c" }]).map(x => x.id + (x.n || "")), ["a2", "b", "c"]);
});
t("search", () => { const f = (q, o) => L.find(D.PLANTS, q, o).map(p => p.id); A.equal(f("swiss cheese")[0], "monstera"); A(f("sansev").includes("snake-plant")); A(f("palm").includes("areca-palm")); A.equal(f("mother in laws").length, 1); A(!f("", { pet: 1 }).includes("pothos")); A(f("", { pet: 1 }).includes("spider-plant")); A(!f("", { pet: 1 }).includes("air-plant")); A.equal(f("zzzz").length, 0); });

t("plant data: every plant is complete and sourced", () => {
	A.equal(D.PLANTS.length, 64); const ids = new Set();
	const keys = "id n s a l lt w wt win t min tt h ht p f x c d k kt dy grow nc nc2 as mb".split(" ");
	for (const p of D.PLANTS) {
		A(!ids.has(p.id), "twice " + p.id); ids.add(p.id); for (const k in p) A(keys.includes(k), p.id + " unknown field " + k);
		A(p.n && p.s && p.lt && p.wt, p.id + " text"); A(p.l.length === 2 && p.l[0] <= p.l[1] && p.l[0] >= 1 && p.l[1] <= 4, p.id + " light"); A(L.CLASS[p.w], p.id + " class");
		if (p.t) A(p.t[0] < p.t[1], p.id); if (p.t && p.min) A(p.min <= p.t[0], p.id + " min");
		const s = L.sources(p); A(s.length >= 1 && s.every(x => x[0] && /^https:\/\/(plants\.ces\.ncsu\.edu|www\.missouribotanicalgarden\.org|www\.aspca\.org)\/\S+$/.test(x[1])), p.id + " sources"); if (p.mb) A(/^\d{6}$/.test(p.mb), p.id + " mb " + p.mb);
		A((p.c === undefined) === (p.d === undefined), p.id + " cats and dogs"); if (p.as) A(p.c !== undefined, p.id + " has an ASPCA page but no pet answer");
		A(!/undefined|—|–/.test(JSON.stringify(p)), p.id + " dash");
	}
});
t("problem data: causes sourced, no loose ends", () => {
	const used = new Set(); for (const s of D.SYMPTOMS) { A(s.c.length); for (const [c, w] of s.c) { A(D.CAUSES[c], c); A(w > 0); used.add(c); } }
	for (const k in D.CAUSES) { const c = D.CAUSES[k]; A(used.has(k), "unused " + k); A(c.n && c.why && c.chk && c.fix.length && c.src.length, k); for (const s of c.src) A(D.SOURCES[s], k + " src " + s); }
	for (const q of D.QUESTIONS) for (const o of q.o) for (const k in o[2]) A(D.CAUSES[k], q.id + " " + k); for (const k in D.SOURCES) A(/^https:\/\//.test(D.SOURCES[k][1]));
});
console.log(n + " tests passed" + (process.exitCode ? ", some FAILED" : ""));
