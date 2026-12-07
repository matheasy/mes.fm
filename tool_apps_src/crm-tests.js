// node tool_apps_src/crm-tests.js  (MES CRM pure logic)
"use strict";
var M = require("./crm/lib.js");
var n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL:", m); } }
function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + " — got " + JSON.stringify(a) + ", want " + JSON.stringify(b)); }

// cleaning
var c = M.cleanContact({ name: "  Ann  ", emails: "A@X.COM, bad, b@y.org", phones: "12, +1 604 555 0101", tags: "vip, #VIP, lead" }, 5);
eq(c.name, "Ann", "name trimmed"); eq(c.emails, ["a@x.com", "b@y.org"], "emails cleaned"); eq(c.phones, ["+1 604 555 0101"], "short phone dropped"); eq(c.tags, ["vip", "lead"], "tags de-duplicated, # dropped");
eq(M.cleanContact({ emails: ["z@z.z"] }).name, "z@z.z", "nameless contact named by email");
eq(M.cleanDeal({ val: "$1,250.50", stage: "nope" }, 1, M.DEFAULT_STAGES).stage, "lead", "unknown stage -> first");
eq(M.cleanDeal({ val: "$1,250.50" }).val, 1250.5, "money parsed");
eq(M.cleanAct({ k: "weird", due: "2026-13" }).k, "note", "unknown activity kind -> note");
eq(M.cleanAct({ due: "2026-13" }).due, "", "bad date dropped");
eq(M.cleanStages([{ id: "a", name: "A", p: 150 }, { id: "a" }]).length, 1, "duplicate stage ids dropped");
eq(M.cleanStages([{ id: "a", p: 150 }])[0].p, 100, "chance capped at 100");

// put / remove / links
var db = M.empty();
var co = M.ensureCompany(db, "Acme", 10);
eq(M.ensureCompany(db, "acme", 11), co, "company found by name, any case");
var p = M.put(db, "contacts", { name: "Bo", co: co }, 20);
var d = M.put(db, "deals", { title: "Big", ct: p.id, co: co, val: 100 }, 30);
var a = M.put(db, "acts", { k: "call", ct: p.id, dl: d.id, t: "hi" }, 40);
M.put(db, "contacts", Object.assign({}, p, { title: "CEO" }), 50);
eq(db.contacts.length, 1, "put with the same id updates"); eq(db.contacts[0].c, 20, "created time kept"); eq(db.contacts[0].u, 50, "updated time set");
ok(M.remove(db, "contacts", p.id, 60), "remove"); eq(db.deals[0].ct, "", "deal unlinked from removed contact"); eq(db.acts[0].ct, "", "activity unlinked"); eq(db.tomb[p.id], 60, "tombstone");
ok(!M.remove(db, "contacts", "nope", 61), "removing a missing id");
M.remove(db, "companies", co, 70); eq(db.deals[0].co, "", "deal unlinked from removed company");

// moveDeal
var db2 = M.empty();
var x = M.put(db2, "deals", { title: "x", stage: "lead" }, 1), y = M.put(db2, "deals", { title: "y", stage: "lead" }, 2), z = M.put(db2, "deals", { title: "z", stage: "won" }, 3);
M.moveDeal(db2, x.id, "lead", null, 5); eq(M.pipeline(db2).cols[0].deals.map(function (q) { return q.title; }), ["y", "x"], "move to the end of a column");
M.moveDeal(db2, z.id, "lead", y.id, 6); eq(M.pipeline(db2).cols[0].deals.map(function (q) { return q.title; }), ["z", "y", "x"], "move before a card in another column");
eq(z.stage, "lead", "stage changed");
M.put(db2, "deals", Object.assign({}, x, { val: 200 }), 7); M.put(db2, "deals", Object.assign({}, y, { val: 100 }), 7);
var pl = M.pipeline(db2); eq(pl.open, 300, "open total"); eq(pl.forecast, 30, "weighted forecast (lead 10%)"); eq(pl.nOpen, 3, "open count");

// merge (realistic times: tombstones older than 400 days are pruned)
var T0 = Date.now() - 864e5;
var A = M.empty(), B;
var ca = M.put(A, "contacts", { name: "One" }, T0 + 100), cb = M.put(A, "contacts", { name: "Two" }, T0 + 100);
B = JSON.parse(JSON.stringify(A));
M.put(A, "contacts", Object.assign({}, ca, { title: "Old edit" }), T0 + 200);
M.put(B, "contacts", Object.assign({}, ca, { title: "New edit" }), T0 + 300);
M.remove(B, "contacts", cb.id, T0 + 250);
M.put(B, "contacts", { name: "Three" }, T0 + 260);
var r = M.merge(A, B);
eq(r.db.contacts.length, 2, "merge: delete travels, new one added");
eq(M.byId(r.db, "contacts", ca.id).title, "New edit", "merge: newer edit wins");
eq([r.added, r.updated, r.removed], [1, 1, 1], "merge counts");
var r2 = M.merge(r.db, A); eq(r2.db.contacts.length, 2, "merge is stable: the deleted one stays deleted");
var C = JSON.parse(JSON.stringify(r.db)); M.put(C, "contacts", Object.assign({}, M.byId(C, "contacts", ca.id), { title: "Later still" }), 9e12);
eq(M.merge(r.db, C).db.contacts.length, 2, "merge with a later edit");
eq(M.sig(M.merge(A, B).db), M.sig(M.merge(A, B).db), "sig is stable");
var S1 = M.empty(); S1.stages = M.cleanStages([{ id: "s1", name: "S1" }]); S1.su = 5; eq(M.merge(M.empty(), S1).db.stages[0].id, "s1", "newer stage list wins");

// backup
var bk = JSON.stringify(M.backup(r.db));
eq(M.readBackup(bk).contacts.length, 2, "backup round trip");
var thrown = false; try { M.readBackup("{\"x\":1}"); } catch (e) { thrown = true; } ok(thrown, "not a backup -> error");
thrown = false; try { M.readBackup("nope"); } catch (e) { thrown = true; } ok(thrown, "not JSON -> error");

// search
var E = M.example(Date.UTC(2026, 11, 7, 12));
eq(M.find(E, "contacts", "maria").length, 1, "find by name");
eq(M.find(E, "contacts", "northwind").length, 1, "find by company name");
eq(M.find(E, "contacts", "6045550177").length, 1, "find by phone digits");
eq(M.find(E, "contacts", "lead -referral").length, 1, "minus word");
eq(M.find(E, "contacts", "", { tag: "LEAD" }).length, 2, "tag filter, any case");
eq(M.find(E, "contacts", "jose").length, 0, "no match");
eq(M.matches(M.fold("José"), "jose"), true, "accents ignored");
eq(M.allTags(E, "contacts")[0].tag, "lead", "most used tag first");
eq(M.find(E, "deals", "", { sort: "val" })[0].val, 4800, "sort by value");

// follow-ups
var fu = M.followups(E, M.today(new Date(Date.UTC(2026, 11, 7, 12))));
eq([fu.overdue.length, fu.today.length, fu.soon.length], [1, 1, 1], "overdue / today / this week");
M.put(E, "acts", Object.assign({}, fu.overdue[0], { done: Date.now() }));
eq(M.followups(E, M.today(new Date(Date.UTC(2026, 11, 7, 12)))).overdue.length, 0, "done follow-ups drop out");
eq(M.daysBetween("2026-02-27", "2026-03-01"), 2, "days between across February");
eq(M.addDays("2026-12-31", 1), "2027-01-01", "add days across a year");
ok(M.timeline(E, { ct: E.contacts[0].id }).length >= 1, "timeline of a contact");

// CSV
eq(M.parseCSV('a,b\n"x, y","he said ""hi"""\n\n1,2'), [["a", "b"], ["x, y", 'he said "hi"'], ["1", "2"]], "CSV quotes, blank lines");
eq(M.parseCSV("a;b\r\n1;2"), [["a", "b"], ["1", "2"]], "semicolon CSV");
eq(M.parseCSV("﻿a\tb\n1\t2"), [["a", "b"], ["1", "2"]], "tab + BOM");
eq(M.parseCSV('a,b\n"line1\nline2",3'), [["a", "b"], ["line1\nline2", "3"]], "newline inside quotes");
var google = 'First Name,Middle Name,Last Name,Organization Name,Organization Title,E-mail 1 - Label,E-mail 1 - Value,E-mail 2 - Value,Phone 1 - Label,Phone 1 - Value,Labels,Notes\n' +
	'Ann,,Lee,Acme,CEO,* Work,ann@acme.com ::: ann@lee.me,,Mobile,+1 555 123 4567,* myContacts ::: Clients,Met in May\n,,,,,,,,,,,';
var g = M.contactsFromCSV(google);
eq(g.format, "google", "Google format detected");
eq(g.list.length, 1, "empty row skipped");
eq([g.list[0].name, g.list[0].company, g.list[0].title, g.list[0].emails, g.list[0].phones, g.list[0].tags, g.list[0].notes], ["Ann Lee", "Acme", "CEO", ["ann@acme.com", "ann@lee.me"], ["+1 555 123 4567"], ["Clients"], "Met in May"], "Google row");
var oldg = "Name,Given Name,Family Name,Group Membership,E-mail 1 - Type,E-mail 1 - Value,Phone 1 - Type,Phone 1 - Value,Organization 1 - Name,Organization 1 - Title\nBob Ray,Bob,Ray,* myContacts ::: Friends,* Home,bob@ray.net,Mobile,555-0100,Ray Co,Boss";
var og = M.contactsFromCSV(oldg).list[0];
eq([og.name, og.company, og.title, og.emails, og.phones, og.tags], ["Bob Ray", "Ray Co", "Boss", ["bob@ray.net"], ["555-0100"], ["Friends"]], "old Google format");
var outlook = "First Name,Last Name,Company,Job Title,E-mail Address,Mobile Phone,Business Phone,Categories,Notes\nCy,Day,DayCo,Owner,cy@day.co,555 0101,555 0102,Vendors;Local,Hi";
var ol = M.contactsFromCSV(outlook);
eq(ol.format, "outlook", "Outlook format detected");
eq([ol.list[0].name, ol.list[0].phones.length, ol.list[0].tags], ["Cy Day", 2, ["Vendors", "Local"]], "Outlook row");
var plain = M.contactsFromCSV("name,email,phone,company,tags\nDee,dee@x.io,555-0199,X Inc,a,b");
eq([plain.list[0].name, plain.list[0].emails, plain.list[0].company], ["Dee", ["dee@x.io"], "X Inc"], "plain columns");
// export -> import round trip
var R = M.contactsFromCSV(M.contactsCSV(E, null, "google")).list;
eq(R.length, E.contacts.length, "Google CSV round trip: count");
ok(R.some(function (q) { return q.name === "Maria Lopez" && q.company === "Northwind Bakery" && q.tags.indexOf("vip") >= 0; }), "Google CSV round trip: fields");
var RO = M.contactsFromCSV(M.contactsCSV(E, null, "outlook")).list;
ok(RO.some(function (q) { return q.name === "Priya Shah" && q.phones[0] === "+44 20 7946 0958"; }), "Outlook CSV round trip");
ok(/Website for the third shop/.test(M.dealsCSV(E)), "deals CSV");
eq(M.toCSV([["a,b", "c\"d"]]), '"a,b","c""d"\r\n', "CSV escaping");

// vCard
var vc = "BEGIN:VCARD\r\nVERSION:3.0\r\nN:Doe;Jane;Q.;Dr.;\r\nFN:Jane Doe\r\nORG:Doe Labs;R&D\r\nTITLE:Chief\\, Science\r\nEMAIL;TYPE=INTERNET:JANE@doe.org\r\nTEL;TYPE=CELL:+1 555 0000\r\nNOTE:Line one\\nLine two\r\n that continues\r\nCATEGORIES:Science,Friends\r\nEND:VCARD\r\nBEGIN:VCARD\nVERSION:2.1\nN;ENCODING=QUOTED-PRINTABLE;CHARSET=UTF-8:M=C3=BCller;J=C3=B6rg\nTEL:999 888\nEND:VCARD\n";
var v = M.parseVCard(vc);
eq(v.length, 2, "two cards");
eq([v[0].name, v[0].company, v[0].title, v[0].emails, v[0].phones, v[0].tags, v[0].notes], ["Jane Doe", "Doe Labs", "Chief, Science", ["jane@doe.org"], ["+1 555 0000"], ["Science", "Friends"], "Line one\nLine twothat continues"], "vCard 3 fields + folding");
eq(v[1].name, "Jörg Müller", "vCard 2.1 quoted-printable N");
var V2 = M.parseVCard(M.toVCard(E));
eq(V2.length, E.contacts.length, "vCard round trip count");
ok(V2.some(function (q) { return q.name === "Maria Lopez" && q.company === "Northwind Bakery" && q.notes.indexOf("third") > 0; }), "vCard round trip fields");

// import with duplicates
var I = M.empty();
var res = M.importContacts(I, [{ name: "Ann Lee", company: "Acme", emails: ["ann@acme.com"], tags: ["a"] }, { name: "Ann L.", emails: ["ANN@acme.com".toLowerCase(), "x@y.z"], phones: ["555 123 4567"], tags: ["b"] }, { name: "Ben", phones: ["(555) 123-4567"] }]);
eq([res.added, res.merged], [1, 2], "duplicates by email and phone merged");
eq(I.contacts[0].emails, ["ann@acme.com", "x@y.z"], "emails merged"); eq(I.contacts[0].tags, ["a", "b"], "tags merged"); eq(I.companies.length, 1, "company made once");

// normalize keeps tombstones out
var Nd = M.empty(); var q1 = M.put(Nd, "contacts", { name: "Q" }, 10); Nd.tomb[q1.id] = 20;
eq(M.normalize(Nd).contacts.length, 0, "normalize drops a record older than its tombstone");
eq(M.normalize({ contacts: [{ id: "bad id!", name: "W" }] }).contacts[0].id.length, 12, "bad id replaced");
ok(/\d/.test(M.money(1234, "USD", "en-US")), "money format");
eq(M.money(5, "ZZZ1"), "ZZZ1 5", "bad currency falls back");

console.log(bad ? bad + " of " + n + " checks FAILED" : "All " + n + " checks passed");
process.exit(bad ? 1 : 0);
