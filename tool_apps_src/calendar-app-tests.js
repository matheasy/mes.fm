/* node tool_apps_src/calendar-app-tests.js : the reminders of MES Calendar (calendar-app/plan.js), and the phones' own code against it (needs javac and swiftc; skipped without) */
"use strict";
const { execFileSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
const CK = require("./clock/lib.js"), RM = require("./reminder/lib.js"), CP = require("../calendar-app/plan.js"), APP = path.join(__dirname, "..", "calendar-app");
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) { bad++; console.log("FAIL " + t, x === undefined ? "" : JSON.stringify(x)); } }, eq = (a, b, t) => ok(JSON.stringify(a) === JSON.stringify(b), t, [a, b]);
const at = s => Date.parse(s), iso = ms => new Date(ms).toISOString().slice(0, 16), V = "America/Los_Angeles", P = (items, o) => CP.plan(items, Object.assign({ here: V, now: at("2027-01-04T12:00Z") }, o));
const R = o => CP.clean(Object.assign({ id: "a", title: "T", t: "2027-01-05T09:00", tz: V, leads: [0] }, o));
const occ = (it, a, b, L) => CP.between([it], at(a), at(b), L || V).map(x => iso(x.ms));

/* occurrences and daylight saving (Los Angeles: forward 2027-03-14, back 2027-11-07) */
eq(occ(R({ rep: "daily" }), "2027-03-13T00:00Z", "2027-03-16T00:00Z"), ["2027-03-13T17:00", "2027-03-14T16:00", "2027-03-15T16:00"], "daily stays at 9 across the change in March");
eq(occ(R({ rep: "weekly" }), "2027-11-01T00:00Z", "2027-11-15T00:00Z"), ["2027-11-02T16:00", "2027-11-09T17:00"], "weekly stays at 9 across the change in November");
eq(occ(R({ rep: "weekdays", t: "2027-01-02T09:00" }), "2027-01-01T00:00Z", "2027-01-12T00:00Z").map(x => x.slice(8, 10)), ["04", "05", "06", "07", "08", "11"], "Monday to Friday, begun on a Saturday");
eq(occ(R({ rep: "weekly2" }), "2027-01-01T00:00Z", "2027-02-10T00:00Z").map(x => x.slice(5, 10)), ["01-05", "01-19", "02-02"], "every second week");
eq(occ(R({ rep: "monthly", t: "2027-01-31T09:00" }), "2027-01-01T00:00Z", "2027-06-01T00:00Z").map(x => x.slice(5, 10)), ["01-31", "02-28", "03-31", "04-30", "05-31"], "monthly on the 31st = the last day of short months, and back to 31");
eq(occ(R({ rep: "yearly", t: "2024-02-29T09:00" }), "2024-01-01T00:00Z", "2029-01-01T00:00Z").map(x => x.slice(0, 10)), ["2024-02-29", "2025-02-28", "2026-02-28", "2027-02-28", "2028-02-29"], "yearly on February 29");
eq(occ(R({ rep: "daily", until: "2027-01-07" }), "2027-01-01T00:00Z", "2027-02-01T00:00Z").length, 3, "until is the last day");
eq(occ(R({ rep: "daily", t: "2027-03-10T02:30" }), "2027-03-13T00:00Z", "2027-03-16T00:00Z"), ["2027-03-13T10:30", "2027-03-14T10:30", "2027-03-15T09:30"], "a time that is skipped moves an hour on that day");
eq(CP.between([R({ t: "2027-01-05T23:30", tz: "America/New_York" })], at("2027-01-01T00:00Z"), at("2027-02-01T00:00Z"), "Asia/Tokyo")[0].day, "2027-01-06", "shown on the day where the device is");
eq(occ(R({ all: 1 }), "2027-01-01T00:00Z", "2027-02-01T00:00Z", "Asia/Tokyo"), ["2027-01-05T00:00"], "a whole day follows the device's zone");
eq(iso(CP.next(R({ rep: "weekly" }), at("2027-01-05T17:30Z"), V).ms), "2027-01-05T17:00", "still running: shown until it ends"); eq(iso(CP.next(R({ rep: "weekly" }), at("2027-01-05T18:00Z"), V).ms), "2027-01-12T17:00", "then the next week");
ok(CP.next(R({}), at("2027-01-06T00:00Z"), V) === null, "a past reminder has no next time"); ok(CP.next(R({ t: "2036-01-05T09:00" }), at("2027-01-06T00:00Z"), V).ms > 0, "nine years ahead is found"); eq(iso(CP.next(R({ all: 1, t: "2027-01-05T09:00" }), at("2027-01-06T05:00Z"), V).ms), "2027-01-05T17:00", "a whole day lasts to midnight");
/* a slow, simple second opinion on every repeat: step through the days one by one */
["daily", "weekdays", "weekly", "weekly2", "monthly", "yearly"].forEach(rep => ["2026-01-31T01:30", "2026-10-25T02:30", "2027-02-28T23:45"].forEach(t => ["America/Los_Angeles", "Europe/London", "Australia/Lord_Howe", "Asia/Kolkata", "America/Vancouver"].forEach(tz => {
	const it = R({ rep, t, tz }), w = RM.parseWall(t), s = CP.dn(w), slow = []; for (let k = s; k < s + 1200; k++) { const x = CP.ofDn(k, w), wd = (k + 4) % 7, last = new Date(Date.UTC(x.y, x.mo, 0)).getUTCDate(); const hit = { daily: 1, weekdays: wd > 0 && wd < 6, weekly: (k - s) % 7 === 0, weekly2: (k - s) % 14 === 0, monthly: x.d === Math.min(w.d, last), yearly: x.mo === w.mo && x.d === Math.min(w.d, last) }[rep]; if (hit) slow.push(RM.wallToUtc(x, tz)); }
	const got = CP.between([it], 0, slow[slow.length - 1] + 1, tz, 5000).map(x => x.ms); eq(got, slow, rep + " " + t + " " + tz);
})));

/* alerts */
const A = (it, o) => P([it], o).list;
eq(A(R({ leads: [1440, 60, 0] })).map(x => [iso(x.at), x.body]), [["2027-01-04T17:00", "Tomorrow · 9:00 AM"], ["2027-01-05T16:00", "In 1 hour · 9:00 AM"], ["2027-01-05T17:00", "9:00 AM · Now"]], "leads and their words");
eq(iso(A(R({ t: "2027-03-14T09:00", leads: [1440] }))[0].at), "2027-03-13T17:00", "one day before = the same clock time, over the change (23 hours)"); eq(iso(A(R({ t: "2027-03-14T03:30", leads: [120] }))[0].at), "2027-03-14T08:30", "two hours before = two real hours, over the change");
eq(A(R({ leads: [2880, 0] })).length, 1, "an alert that has passed is left out"); eq(A(R({ off: 1 })).length, 0, "alerts off"); eq(A(R({ t: "2027-01-02T09:00" })).length, 0, "nothing for the past");
eq(A(R({ all: 1, leads: [0, 1440, 15] })).map(x => x.body), ["Tomorrow · Tue, Jan 5", "Today"], "a whole day: only day leads"); ok(/in New York/.test(A(R({ tz: "America/New_York" }))[0].body), "another zone is named");
const reps = l => l.filter(x => x.kind === "rep");
eq(A(R({ rep: "daily", t: "2027-01-04T09:00" })).map(x => [x.kind, x.h, x.m, x.tz]), [["rep", 9, 0, V]], "daily = one entry the phone repeats itself"); eq(A(R({ rep: "weekdays", t: "2027-01-01T00:10", leads: [30] })).map(x => x.wd).sort(), [0, 1, 2, 3, 4], "half an hour before 0:10 rings the evening before, on Sunday to Thursday");
eq(A(R({ rep: "yearly", t: "2026-01-03T09:00", leads: [10080] })).map(x => [x.kind, x.mo, x.d]), [["rep", 12, 27]], "a birthday, one week before");
eq(A(R({ rep: "daily", tz: "", all: 1, t: "2027-01-04T09:00" }))[0].tz, "", "whole days repeat on the phone's own clock");
[["starts later", { rep: "daily", t: "2027-02-05T09:00" }], ["has an end", { rep: "weekly", until: "2027-12-01" }], ["every second week", { rep: "weekly2" }], ["31st", { rep: "monthly", t: "2027-01-31T09:00" }], ["at a skipped time", { rep: "daily", t: "2027-01-01T02:30" }], ["at a repeated time", { rep: "daily", t: "2027-01-01T01:30" }], ["Feb 29", { rep: "yearly", t: "2024-02-29T09:00" }], ["ten days before March 5", { rep: "yearly", t: "2027-03-05T09:00", leads: [14400] }]].forEach(([t, o]) => { const l = A(R(o)); ok(l.length && !reps(l).length, "no pattern: " + t, l[0]); });
eq(iso(A(R({ rep: "daily", t: "2027-02-05T09:00" }))[0].at), "2027-02-05T17:00", "a repeat that starts later does not ring early");
{ const l = A(R({ rep: "daily", t: "2027-02-05T09:00" })); eq([l.length, l[30].id, l[30].at - l[29].at], [31, "more", 60000], "30 single alerts, then a note to open the app"); const a = P([R({ rep: "daily", t: "2027-02-05T09:00" })], { from: true, max: 300 }).list; eq([a.length, a[0].kind, iso(a[0].from), iso(a[0].at)], [1, "rep", "2027-02-05T17:00", "2027-02-05T17:00"], "Android holds the pattern back until its first day"); }
/* the limit of an iPhone: 64 */
const many = Array.from({ length: 80 }, (x, i) => R({ id: "m" + i, t: "2027-02-" + CK.pad(i % 28 + 1) + "T" + CK.pad(i % 24) + ":00" })), M = P(many); eq([M.list.length, M.dropped, M.list[59].id], [60, 21, "more"], "never more than 60, with a last note to open the app"); ok(M.list.every((x, i) => !i || x.at >= M.list[i - 1].at), "nearest first"); eq(P(many, { max: 300 }).dropped, 0, "Android has room for all");
/* patterns and single moments are the same reminders */
["daily", "weekdays", "weekly", "monthly", "yearly"].forEach(rep => ["America/New_York", "Europe/Berlin", "America/Vancouver", "Australia/Sydney", "Asia/Tokyo"].forEach(tz => [[0], [90], [1440], [45, 2880]].forEach(leads => {
	const it = R({ rep, tz, leads, t: "2026-12-10T07:15" }), now = at("2027-01-04T12:00Z"), pat = A(it), all = CP.plan([it], { here: V, now, patterns: false, max: 5000, per: 5000 }).list.map(x => x.at); ok(reps(pat).length === pat.length, "is a pattern: " + rep + tz + leads, pat[0]);
	const got = []; pat.forEach(p => CP.matches(p, p.tz, CP.dn(CK.partsIn(new Date(now), "UTC").mo ? { y: 2027, mo: 1, d: 2 } : 0), CP.dn({ y: 2028, mo: 3, d: 1 })).forEach(w => { const t = CP.utc(w, p.tz); if (t > now && t <= now + 400 * 864e5) got.push(t); })); eq(got.sort((a, b) => a - b), all, "same moments: " + rep + " " + tz + " " + leads);
})));
eq(P([R({ rep: "daily", tz: "America/Vancouver", t: "2027-01-01T09:00" })]).list[0].at, at("2027-01-04T16:00Z") + 0, "Vancouver is on UTC-7 all year (daily at 9:00 = 16:00 UTC)");
/* the pattern's zone is one the phone knows the right rule for */ ok(["America/Vancouver", "Etc/GMT+7"].includes(P([R({ rep: "daily", tz: "America/Vancouver", t: "2027-01-01T09:00" })]).list[0].tz), "zone handed to the phone");

/* links */
eq(CP.fromText("⏰ Get a reminder: https://mes.fm/r/abc1234 see you"), { short: "abc1234" }, "short link in a text"); eq(CP.fromText("mes.fm/reminder?r=abc1234"), { short: "abc1234" }, "short link, long form");
const L = CP.fromText("https://mes.fm/reminder?title=Stream+7&t=2027-10-25T11:00&tz=America/Vancouver&u=/x&r=weekly").item; eq([L.title, L.t, L.tz, L.u, L.rep], ["Stream 7", "2027-10-25T11:00", "America/Vancouver", "https://mes.fm/x", "weekly"], "long link"); ok(!CP.fromText("https://example.com/r/abc1234") && !CP.fromText("mes.fm/reminder?title=x") && !CP.fromText("https://evil.com/?mes=1"), "other links are refused");
eq(CP.fromText("https://mes.fm/reminder?" + RM.toQuery(CP.toEvent(L))).item.t, L.t, "there and back"); eq(CP.toEvent(R({ rep: "monthly" }), at("2027-02-10T00:00Z"), V).t, "2027-03-05T09:00", "a monthly one is shared as its next time"); eq(CP.fromText("https://mes.fm/reminder?t=2027-10-25T18:00Z&tz=Europe/Paris").item.t, "2027-10-25T20:00", "an absolute time");
ok(CP.clean({ t: "2027-02-30T09:00" }) === null && CP.clean({ t: "x" }) === null && CP.clean({ t: "2027-02-03T09:00", tz: "No/Where" }) === null, "nonsense is refused"); eq(CP.clean({ t: "2027-02-03T09:00", leads: ["15", 15, -3, 1e9, "x"] }).leads, [15], "leads are cleaned");

/* .ics */
const I = o => CP.ics([R(o)], at("2027-01-01T00:00Z")); ok(/DTSTART;TZID=America\/Los_Angeles:20270105T090000/.test(I({ rep: "weekly" })) && /RRULE:FREQ=WEEKLY\r/.test(I({ rep: "weekly" })), "weekly in its zone"); ok(/DTSTART:20270105T170000Z/.test(I({})), "once in UTC");
const al = I({ all: 1, leads: [0, 1440] }); ok(/DTSTART;VALUE=DATE:20270105\r\nDTEND;VALUE=DATE:20270106/.test(al) && /TRIGGER:PT9H/.test(al) && /TRIGGER:-PT15H/.test(al), "a whole day with its alerts at 9", al); ok(/TRIGGER:PT0M/.test(I({})) && /TRIGGER:-P1D\r/.test(I({ leads: [1440] })) && /TRIGGER:-PT1H30M/.test(I({ leads: [90] })), "alarm times");
ok(/RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1/.test(I({ rep: "monthly", t: "2027-01-31T09:00" })), "the last day of the month"); ok(/UNTIL=20270131T075900Z/.test(I({ rep: "daily", until: "2027-01-30" })), "until"); ok(/SUMMARY:a\\; b\\, c/.test(I({ title: "a; b, c" })), "signs with a meaning are escaped"); ok(I({ title: "ä€😀".repeat(20) }).split("\r\n").every(l => Buffer.byteLength(l) <= 75), "lines of at most 75 bytes");
ok(/SUMMARY:a\\; b/.test(RM.ics({ title: "a; b", t: "2027-01-05T09:00", tz: V })), "the web page escapes ; too"); ok(/DTSTART;TZID=America\/Los_Angeles:20270104T/.test(I({ rep: "weekdays", t: "2027-01-02T09:00" })), "Monday to Friday begins on a weekday");

/* the phones' own code */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mescal-")), run = (c, a, o) => execFileSync(c, a, Object.assign({ encoding: "utf8", maxBuffer: 1e8 }, o)), jdk = path.join(os.homedir(), "Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home/bin");
const real = Date.now(), items = []; ["America/New_York", "Europe/Berlin", "Australia/Sydney", "Asia/Kolkata", "America/Santiago", ""].forEach((tz, i) => ["daily", "weekdays", "weekly", "monthly", "yearly", "weekly2", ""].forEach((rep, j) => items.push(CP.clean({ id: "x" + i + j, title: "x", rep, tz, all: tz ? 0 : 1, t: new Date(real + (rep ? -40 : 20) * 864e5).toISOString().slice(0, 11) + CK.pad(4 + i * 3) + ":" + CK.pad(j * 7), leads: [1440, tz ? 90 : 0] }))));
const list = CP.plan(items, { max: 5000 }).list, pats = reps(list);
if (fs.existsSync(jdk + "/javac")) {
	run(jdk + "/javac", ["-d", tmp, path.join(APP, "native/ReminderTime.java"), path.join(APP, "tests/Run.java")]); const now = at("2027-01-04T12:00Z"), here = CP.here(), N = 12;
	const got = run(jdk + "/java", ["-cp", tmp, "Run"], { input: pats.map(p => [p.h, p.m, p.wd, p.d, p.mo, p.tz || "-", now, N].join(" ")).join("\n") }).trim().split("\n").map(l => l.split(",").map(Number));
	pats.forEach((p, i) => { const want = CP.matches(p, p.tz || here, CP.dn({ y: 2027, mo: 1, d: 1 }), CP.dn({ y: 2040, mo: 1, d: 1 })).slice(0, 4000).map(w => CP.utc(w, p.tz || here)).filter(t => t > now).slice(0, N); eq(got[i], want, "Android rings at the same moments: " + JSON.stringify(p)); });
} else console.log("no javac: Android's part not checked");
let sw = true; try { run("xcrun", ["--find", "swiftc"]); } catch (e) { sw = false; }
if (sw) { run("xcrun", ["swiftc", "-o", tmp + "/sw", path.join(APP, "native/ReminderTime.swift"), path.join(APP, "tests/main.swift")]); const got = run(tmp + "/sw", [], { input: JSON.stringify(list) }).trim().split("\n"); list.forEach((p, i) => ok(Math.abs(+got[i] - p.at) < 1500, "the iPhone rings at the same moment: " + p.kind + " " + p.tz + " " + p.id, [got[i], p.at, iso(p.at)])); } else console.log("no swiftc: the iPhone's part not checked");
fs.rmSync(tmp, { recursive: true });
console.log((n - bad) + " of " + n + " passed"); process.exit(bad ? 1 : 0);
