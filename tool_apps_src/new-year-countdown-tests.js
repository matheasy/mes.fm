/* node tool_apps_src/new-year-countdown-tests.js */
const NY = require("./new-year-countdown/lib.js"), CK = require("./clock/lib.js"); let n = 0, f = 0;
function is(a, b, m) { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { f++; console.log("FAIL", m, "got", a, "expected", b); } }
const U = Date.UTC;
// midnight in known zones (standard offsets; Vancouver, Calgary, Winnipeg, Havana after their 2026 changes)
for (const [tz, h] of [["Europe/London", 0], ["America/New_York", 5], ["America/Vancouver", 7], ["America/Edmonton", 6], ["America/Winnipeg", 5], ["America/Los_Angeles", 8], ["Asia/Tokyo", -9], ["Asia/Kolkata", -5.5], ["Pacific/Kiritimati", -14], ["Pacific/Chatham", -13.75], ["Australia/Sydney", -11], ["America/St_Johns", 3.5], ["Pacific/Pago_Pago", 11]])
	is(NY.newYearMs(2027, tz), U(2027, 0, 1) + h * 36e5, tz);
for (const y of [2026, 2027, 2028, 2035, 2050]) for (const c of NY.CITIES) { const p = CK.partsIn(new Date(NY.newYearMs(y, c[2])), c[2]), q = CK.partsIn(new Date(NY.newYearMs(y, c[2]) - 1000), c[2]); is([p.y, p.mo, p.d, p.h, p.m, p.s, q.y, q.s], [y, 1, 1, 0, 0, 0, y - 1, 59], c[0] + " " + y); }
// before, at and after midnight
const L = NY.newYearMs(2027, "Europe/London"); is(NY.state("Europe/London", L - 1).next, 2027, "before"); is(NY.state("Europe/London", L).next, 2028, "at"); is(NY.state("Europe/London", L + 5000).since, 5000, "since");
is(NY.split(0).total, 0, "zero"); is(NY.split(1).s, 1, "last second"); is(NY.split(4 * 864e5 + 3 * 36e5 + 2 * 6e4 + 1000), { d: 4, h: 3, m: 2, s: 1, total: 356521 }, "split");
// the world
const g = NY.groups(2027); is(NY.CITIES[g[0].cities[0]][0], "Kiritimati", "first"); is(NY.CITIES[g[g.length - 1].cities[0]][0], "Pago Pago", "last"); is((g[g.length - 1].ms - g[0].ms) / 36e5, 25, "25 hours from first to last inhabited place");
is(g.reduce((s, x) => s + x.cities.length, 0), NY.CITIES.length, "all"); is(NY.world(U(2026, 11, 31, 9, 59)).done, 0, "none yet"); is(NY.world(U(2026, 11, 31, 10)).done, 1, "one"); is(NY.world(U(2027, 0, 1, 11)).next, null, "all there"); is(NY.world(U(2027, 0, 1, 11)).year, 2027, "still 2027"); is(NY.world(U(2027, 0, 1, 12)).year, 2028, "on to 2028"); is(NY.world(U(2026, 11, 27)).year, 2027, "four days before");
// published dates of the other New Years
const day = (id, y) => NY.occurrence(id, "UTC", U(y, 0, 1, 1)).day.join("-");
for (const [y, d] of [[2025, "2025-1-29"], [2026, "2026-2-17"], [2027, "2027-2-6"], [2028, "2028-1-26"], [2029, "2029-2-13"], [2030, "2030-2-3"]]) is(day("lunar", y), d, "lunar " + y);
for (const [y, d] of [[2025, "2025-9-23"], [2026, "2026-9-12"], [2027, "2027-10-2"], [2028, "2028-9-21"]]) is(day("rosh", y), d, "rosh " + y);
is(day("islamic", 2026), "2026-6-16", "islamic 2026"); is(day("islamic", 2027), "2027-6-6", "islamic 2027");
is(day("enkutatash", 2027), "2027-9-12", "before a leap year"); is(day("enkutatash", 2026), "2026-9-11", "enkutatash"); is(NY.event("enkutatash").label(2026), "Ethiopian year 2019", "eth year");
const nz = NY.occurrence("nowruz", "UTC", U(2027, 0, 2)); is(Math.abs(nz.ms - U(2027, 2, 20, 20, 25)) < 12e4, true, "equinox 2027 20:25 UTC"); is(nz.label, "Persian year 1406", "persian");
is(NY.event("rosh").label(2026), "Jewish year 5787", "hebrew year"); is(NY.event("lunar").label(2027), "Year of the Goat", "goat");
{ const o = NY.occurrence("rosh", "America/New_York", U(2027, 0, 2)); const p = CK.partsIn(new Date(o.ms), "America/New_York"); is([p.mo, p.d, p.h], [10, 1, 18], "eve at 6 pm"); }
is(NY.occurrence("ny", "UTC", U(2027, 0, 1, 0, 30), 36e5).y, 2027, "kept for an hour"); is(NY.occurrence("ny", "UTC", U(2027, 0, 1, 1), 36e5).y, 2028, "then the next");
is(NY.words(4 * 864e5 + 36e5 + 6e4), "4 days, 1 hour and 1 minute", "words"); is(NY.words(9e5), "15 minutes", "no zero seconds"); is(NY.words(5000), "5 seconds", "words s");
is(/DTSTART:20270101T070000Z/.test(NY.ics("a, b", NY.newYearMs(2027, "America/Vancouver"), "https://mes.fm")), true, "ics");
NY.CITIES.forEach((c, i) => { is(NY.cityBySlug(NY.slug(c[0])), i, "slug " + c[0]); is(CK.valid(c[2]), true, c[2]); });
console.log(f ? f + " FAILED of " + n : n + " checks pass"); process.exit(f ? 1 : 0);
