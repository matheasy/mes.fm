// node tool_apps_src/spook-calculator-tests.js
"use strict";
var S = require("./spook-calculator/lib.js"), fs = require("fs"), path = require("path");
var n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }

// The chart: 10,000 followers, 70% spooks, 5% chat, 99% of chat spooks.
var a = S.audience({ followers: 10000, active: 5, spookFollow: 70, spookChat: 99 });
ok(a.spookFollowers === 7000 && a.realFollowers === 3000, "followers split");
ok(a.chatters === 500 && a.spookChatters === 495 && a.realChatters === 5, "chat split");
ok(Math.abs(a.realPer100 - 1) < 1e-9, "1 real per 100");
ok(a.quiet === 9500 && a.spookQuiet === 6505 && a.realQuiet === 2995, "quiet followers");
ok(a.warn.length === 0, "no warning");
ok(a.lean > 40 && a.lean < 45, "spooks ~42x as likely to chat: " + a.lean);
ok(S.realIn(300, a) === 3, "3 real in 300 comments");
// Impossible mix warns.
var w = S.audience({ followers: 1000, active: 90, spookFollow: 10, spookChat: 90 });
ok(w.warn.length >= 1, "warns when chatters hold more spooks than followers");
ok(S.audience({ followers: "12,345", active: "200", spookFollow: -5, spookChat: 50 }).active === 100, "clamps and parses");
ok(S.audience({ followers: 0, active: 5, spookFollow: 70, spookChat: 99 }).realPer100 === 0, "zero followers");
// Score.
ok(S.score([]).score === 0 && S.score([]).level.id === "clear", "no signs");
var all = S.SIGNS.map(function (s) { return s.id; });
ok(S.score(all).score === 100 && S.score(all).level.id === "spook", "all signs");
var d = S.score(["djw", "avoid", "hangout"]);
ok(d.score > 40 && d.level.id !== "clear", "three big signs: " + d.score + " " + d.level.id);
ok(d.groups[0] === "media" || d.groups[0] === "truth" || d.groups[0] === "ae911", "groups ranked");
ok(S.score({ spam: true, ai: false }).ticked.join() === "spam", "object form");
ok(S.score(["nope"]).score === 0, "unknown id ignored");
// Signs point to real groups; ids unique.
var db = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "mes.fm", "911spooks-database", "spooks.json"), "utf8"));
var ids = {}; S.SIGNS.forEach(function (s) { ok(db.groups[s.g], "group " + s.g); ok(!ids[s.id], "unique " + s.id); ids[s.id] = 1; ok(s.w >= 1 && s.w <= 3, "weight"); });
S.SIGNS.forEach(function (s) { ok(S.examples(db.people, s.g, 4).length > 0, "examples for " + s.g); });
// Lookup.
ok(S.findPerson("Richard Gage", db.people)[0].p.name === "Richard Gage", "exact");
ok(S.findPerson("ae911truth", db.people)[0].p.name === "Richard Gage", "alias");
ok(S.findPerson("dallas gier", db.people)[0].id === "fully-charged-zone", "alias to slug");
ok(S.findPerson("greenyer", db.people)[0].p.name === "Bob Greenyer", "last name");
ok(S.findPerson("@valued-customer", db.people)[0].p.name === "valued-customer", "hive name");
ok(S.findPerson("zzqx", db.people).length === 0, "no match");
ok(S.findPerson("a", db.people).length === 0, "too short");
// Slugs match the database page's ids.
var page = fs.readFileSync(path.join(__dirname, "..", "mes.fm", "911spooks-database", "index.html"), "utf8");
db.people.forEach(function (p) { ok(page.indexOf('id="' + S.slug(p.name) + '"') >= 0, "page id for " + p.name); });
// Links round trip.
var q = S.toQuery({ followers: 10000, active: 5, spookFollow: 70, spookChat: 99, name: "Some One", ticked: ["djw", "spam"] });
var b = S.fromQuery(q);
ok(b.followers === 10000 && b.active === 5 && b.spookFollow === 70 && b.spookChat === 99 && b.name === "Some One" && b.ticked.join() === "djw,spam", "query round trip " + q);
ok(S.fromQuery("?x=1") === null, "no params");
ok(S.fromQuery("?k=djw.evil").ticked.join() === "djw", "bad sign dropped");
ok(S.fmt(1234567) === "1,234,567" && S.pct(5) === "5%" && S.pct(2.25) === "2.3%", "formatting");
S.PRESETS.forEach(function (p) { var x = S.audience({ followers: p[2], active: p[3], spookFollow: p[4], spookChat: p[5] }); ok(!x.warn.length, "preset " + p[0] + " consistent"); });

console.log(bad ? bad + " of " + n + " FAILED" : "all " + n + " checks passed");
process.exit(bad ? 1 : 0);
