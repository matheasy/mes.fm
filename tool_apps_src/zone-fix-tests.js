/* node tool_apps_src/zone-fix-tests.js : the shared list of places that stopped changing their clocks in 2026 (mes.fm/main_js/zone-fix.js), checked with this
 * node's own data AND with a stand-in Intl that already has the new rules; plus everything that uses it (clock, reminder, words box, days, party, gta, gps camera). */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm"), SITE = path.join(__dirname, "../mes.fm");
const Z = require("../mes.fm/main_js/zone-fix.js"), CK = require("./clock/lib.js");
let n = 0, bad = 0; function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL " + m); } } function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + ": got " + JSON.stringify(a) + ", want " + JSON.stringify(b)); }
const U = Date.UTC, H = 36e5, off = (tz, ms) => CK.offsetMin(new Date(ms), tz);

// what each place's clock shows, hours from UTC: [before, first moment of the old change - 1 s, just after it, January 2027, July 2027]   (tz database 2026f)
[["America/Vancouver", U(2026, 10, 1, 9), -7], ["America/Edmonton", U(2026, 10, 1, 8), -6], ["America/Yellowknife", U(2026, 10, 1, 8), -6], ["America/Inuvik", U(2026, 10, 1, 8), -6], ["America/Winnipeg", U(2026, 10, 1, 7), -5], ["America/Havana", U(2026, 10, 1, 5), -4]].forEach(([tz, t, h]) => {
  for (const ms of [U(2026, 6, 1), t - 1000, t, t + H, U(2026, 11, 24), U(2027, 0, 15), U(2027, 2, 14, 12), U(2027, 6, 1)]) eq(off(tz, ms), h * 60, tz + " at " + new Date(ms).toISOString());
  eq(off(tz, U(2026, 0, 15)), h * 60 - 60, tz + " was an hour behind in January 2026"); eq(off(tz, U(2024, 0, 15)), h * 60 - 60, tz + " winter 2024");
});
for (const tz of ["Africa/Casablanca", "Africa/El_Aaiun"]) { eq(off(tz, U(2026, 8, 20, 1)), 60, tz + " hour before"); for (const ms of [U(2026, 8, 20, 2), U(2026, 11, 24), U(2027, 1, 20), U(2027, 6, 1), U(2030, 3, 1)]) eq(off(tz, ms), 0, tz + " UTC+0 for good " + new Date(ms).toISOString()); }
eq(off("America/Havana", U(2027, 10, 7, 4)), -240, "Cuba before 7 Nov 2027"); eq(off("America/Havana", U(2027, 10, 7, 6)), -300, "Cuba falls back on 7 Nov 2027"); eq(off("America/Havana", U(2028, 6, 1)), -240, "Cuba summer 2028");
// neighbours keep their rules
[["America/Los_Angeles", -8], ["America/Denver", -7], ["America/Chicago", -6], ["America/New_York", -5], ["America/Toronto", -5], ["Europe/London", 0], ["Asia/Tokyo", 9]].forEach(([tz, h]) => { eq(off(tz, U(2027, 0, 15)), h * 60, tz); eq(Z.at(tz, U(2027, 0, 15)), tz, tz + " untouched"); eq(Z.name(tz, U(2027, 0, 15)), "", tz + " no special name"); });
eq(Z.name("America/Vancouver", U(2027, 0, 1)), "PCT", "B.C. = PCT"); eq(Z.name("America/Vancouver", U(2026, 5, 1)), "PCT", "PCT since the last change in March 2026"); eq(Z.name("America/Vancouver", U(2026, 1, 1)), "", "PST before"); eq(Z.name("America/Vancouver", U(2027, 0, 1), "long"), "Pacific Time", "long name");
ok(/PCT$/.test(Z.text(U(2027, 0, 1), "America/Vancouver", { hour: "numeric", timeZoneName: "short" }, "en-US")), "text() PCT"); ok(/^5\D*PM UTC-6$/.test(Z.text(U(2027, 0, 1, 23), "America/Edmonton", { hour: "numeric", timeZoneName: "short" }, "en-US")), "text() Alberta " + Z.text(U(2027, 0, 1, 23), "America/Edmonton", { hour: "numeric", timeZoneName: "short" }, "en-US"));
eq(Z.at("", NaN), Z.own(), "no date"); eq(Z.at("toString", U(2027, 0, 1)), "toString", "odd names");

// a device with new data: a stand-in Intl whose zones already follow the new rules -> nothing is swapped, the time is the same
const src = fs.readFileSync(path.join(SITE, "main_js/zone-fix.js"), "utf8"), R = Intl.DateTimeFormat;
function world(rule) {   // rule(tz, ms) -> the zone to really use
  function F(loc, o) { if (!(this instanceof F)) return new F(loc, o); this.o = Object.assign({}, o); this.loc = loc; const f = (d) => new R(loc, Object.assign({}, this.o, { timeZone: rule(this.o.timeZone || "UTC", +d) })); this.format = (d) => f(d).format(d); this.formatToParts = (d) => f(d).formatToParts(d); this.resolvedOptions = () => ({ timeZone: this.o.timeZone || "UTC" }); }
  const g = { Intl: { DateTimeFormat: F }, Date, Math, Object, console }; g.globalThis = g; vm.runInNewContext(src, g); return g.MESZone;
}
const NEW = (tz, ms) => { const f = Z.PLACES[tz]; return f && ms >= f[0] && (!f[1] || ms < f[1]) ? f[2] : tz; }, zNew = world(NEW);
// old data is put together by hand too, so this file still tests something once node itself has the new rules
const OLDZ = { "America/Vancouver": "America/Los_Angeles", "America/Edmonton": "America/Denver", "America/Inuvik": "America/Denver", "America/Yellowknife": "America/Denver", "America/Winnipeg": "America/Chicago", "America/Havana": "America/New_York", "Africa/Casablanca": "Etc/GMT-1", "Africa/El_Aaiun": "Etc/GMT-1" }, zOld = world((tz) => OLDZ[tz] || tz);
Object.keys(OLDZ).forEach((tz) => { const w = U(2027, 0, 15), s = U(2026, 6, 15); eq(zNew.at(tz, w), tz, tz + ": new data is left alone"); eq(zOld.at(tz, w), Z.PLACES[tz][2], tz + ": old data is corrected"); eq(zOld.at(tz, s), tz, tz + ": nothing before the change"); });
// rules that changed again later are not overridden either
eq(world((tz, ms) => (tz === "America/Edmonton" && ms > U(2026, 10, 1) ? "Etc/GMT+5" : tz)).at("America/Edmonton", U(2027, 0, 15)), "America/Edmonton", "a later rule wins");

// every page library that turns a wall-clock time into a moment, for each place on the list: 2027-01-15 10:00 there
const W = require("../mes.fm/main_js/when-parse.js"), DC = require("./days-between-dates-calculator/lib.js"), PA = require("./party/lib.js"), G = require("./gta/lib.js"), RM = require("./reminder/lib.js"), GC = require("./gps-camera/lib.js");
[["America/Vancouver", -7], ["America/Edmonton", -6], ["America/Inuvik", -6], ["America/Winnipeg", -5], ["America/Havana", -4], ["Africa/Casablanca", 0]].forEach(([tz, h]) => {
  const t = U(2027, 0, 15, 10 - h);
  eq(W.toInstant(2027, 1, 15, 10, 0, tz), t, "words box " + tz); eq(DC.wallToUtc(U(2027, 0, 15, 10), tz), t, "days between dates " + tz); eq(PA.fromLocal("2027-01-15", "10:00", tz), t, "party " + tz);
  eq(PA.toLocal(t, tz), { date: "2027-01-15", time: "10:00" }, "party back " + tz); eq(G.midnight(tz, "2027-01-15"), t - 10 * H, "gta " + tz); eq(RM.nextStart({ title: "x", t: "2027-01-15T10:00", tz, len: 60 }, U(2027, 0, 1)), t, "reminder " + tz);
  eq(GC.zoneParts(new Date(t), tz).h, 10, "gps camera " + tz);
});
eq(W.parse("Jan 15 2027 10 am Calgary", { now: U(2026, 11, 23), zone: "America/Vancouver", order: "mdy" }).ms, U(2027, 0, 15, 16), "typed: 10 am Calgary");
// the server's copy of the libraries sees the list as well
eq(typeof globalThis.MESZone.at, "function", "MESZone is global in node");

// every built page that loads something which needs the list, loads the list first
const pages = []; (function walk(d, k) { for (const f of fs.readdirSync(d, { withFileTypes: true })) if (f.isDirectory() && k < 1) walk(path.join(d, f.name), k + 1); else if (f.name === "index.html") pages.push(path.join(d, f.name)); })(SITE, 0);
let users = 0; pages.forEach((p) => {
  const h = fs.readFileSync(p, "utf8"), need = /\/(when-parse|timezone|moon-dash|season-embed|moon-sky|moon-weather)\.js\?/.test(h) || [...h.matchAll(/<script src="\/([\w\/-]+\/js\/[\w-]+\.js)\?v=/g)].some((m) => { try { return fs.readFileSync(path.join(SITE, m[1]), "utf8").includes("MESZone"); } catch (e) { return false; } });
  if (!need) return; users++; ok(/src="\/main_js\/zone-fix\.js\?v=\d+"/.test(h), path.relative(SITE, p) + " does not load main_js/zone-fix.js");
});
ok(users >= 20, "pages that use the list: " + users);
console.log("zone-fix: " + n + " checks, " + bad + " failed (" + users + " pages, node tz data " + process.versions.tz + ")"); process.exit(bad ? 1 : 0);
