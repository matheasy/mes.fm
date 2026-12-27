/* node tool_apps_src/notes-recs-tests.js : the recordings store's pure rules (sections, list changes, views, names, room left) */
"use strict";
var P = require("./notes/recs.js").pure, V = require("./video/lib.js"), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + "\n  got  " + JSON.stringify(a) + "\n  want " + JSON.stringify(b)); }

// sections
var a = P.secAdd([], 60000); eq(a, { list: [{ t: 60000, n: "" }], i: 0 }, "first mark");
a = P.secAdd(a.list, 30000.4, " Proof "); eq(a, { list: [{ t: 30000, n: "Proof" }, { t: 60000, n: "" }], i: 0 }, "earlier mark sorts in");
eq(P.secAdd(a.list, 60100), null, "a double press is one section"); eq(P.secAdd([], 200), null, "section 1 already starts at 0");
eq(P.secAdd([], NaN), null, "no time");
eq(P.secClean([{ t: 5000, n: "" }, { t: 5100, n: "B" }, { t: "x" }, 9000, { t: 99999 }], 20000), [{ t: 5000, n: "B" }, { t: 9000, n: "" }], "clean: near ones join, junk and past the end go");
var r = { ms: 90000, sc: a.list };
eq(P.spans(r).map(function (s) { return [s.i, s.t, s.end, s.ms, s.n, s.own]; }), [[0, 0, 30000, 30000, "Section 1", false], [1, 30000, 60000, 30000, "Proof", true], [2, 60000, 90000, 30000, "Section 3", false]], "spans");
eq(P.spans({ ms: 5000 }).length, 1, "a recording with no marks is one section"); eq(P.spans({ ms: 1000, s1: "Intro" })[0].n, "Intro", "name of section 1");
eq([0, 29000, 30000, 89000].map(function (t) { return P.spanAt(P.spans(r), t); }), [0, 0, 1, 2], "section at a time");
eq(P.info({ ms: 9000, pz: [4000, 0], sc: [] }), { pz: [4000], sc: [], s1: "" }, "info with only pauses"); eq(P.info({ ms: 9000 }), null, "nothing to tell");

// list changes
var L0 = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
function ids(l) { return l.map(function (x) { return x.id; }).join(""); }
eq(ids(P.apply(L0, { k: "add", rec: { id: "e" } })), "eabcd", "add on top"); eq(P.apply(L0, { k: "add", rec: { id: "b", x: 1 } })[1], { id: "b", x: 1 }, "add replaces in place");
eq(ids(P.apply(L0, { k: "order", ids: ["d", "b"] })), "adcb", "order: only the named ones swap places"); eq(ids(P.apply(L0, { k: "order", ids: ["c", "zz", "a", "c"] })), "cbad", "order: unknown and repeated ids ignored");
var tr = P.apply(L0, { k: "trash", ids: ["b"], at: 5 }); eq(ids(P.alive(tr)), "acd", "trash hides"); eq(ids(P.alive(P.apply(tr, { k: "restore", ids: ["b"] }))), "abcd", "restore puts it back in its place"); eq(ids(P.apply(tr, { k: "drop", ids: ["b"] })), "acd", "drop");
eq(P.apply(L0, { k: "patch", id: "c", set: { name: "x", gone: undefined } })[2], { id: "c", name: "x" }, "patch"); eq(P.apply(null, { k: "add", rec: { id: "q" } }), [{ id: "q" }], "from nothing");
// two tabs: each change is applied to what is stored, so neither is lost
eq(ids(P.apply(P.apply(L0, { k: "add", rec: { id: "e" } }), { k: "order", ids: ["b", "a"] })), "ebacd", "an order made without knowing a new recording keeps it");
eq(P.moveIds(["a", "b", "c", "d"], ["d", "a"], "b", true).join(""), "badc", "move several after one"); eq(P.moveIds(["a", "b", "c"], ["c"], "a", false).join(""), "cab", "move before"); eq(P.moveIds(["a", "b"], ["a"], "a", true).join(""), "ab", "onto itself");

// view
var lib = { books: [{ id: "B1", name: "Calculus" }, { id: "B2", name: "Physics" }], secs: [{ id: "S1", book: "B1", name: "Curves" }, { id: "S2", book: "B2", name: "Light" }], pages: [{ id: "P1", sec: "S1", title: "Arc length" }, { id: "P2", sec: "S2", title: "" }] };
var recs = [{ id: "1", name: "take 10", at: 3, ms: 5000, size: 9, page: "P1" }, { id: "2", name: "Take 2", at: 1, ms: 9000, size: 5, page: "P2" }, { id: "3", name: "gone", at: 2, ms: 1000, size: 7, page: "PX", sec: "S1", book: "B1", pt: "Old page", sc: [{ t: 500, n: "Torsion proof" }] }, { id: "4", name: "deleted", at: 9, del: 1 }];
eq(ids(P.view(recs, lib, {}).items), "123", "own order, deleted hidden"); eq(ids(P.view(recs, lib, { sort: "name" }).items), "321", "names count numbers"); eq(ids(P.view(recs, lib, { sort: "new" }).items), "132", "newest"); eq(ids(P.view(recs, lib, { sort: "long" }).items), "213", "longest"); eq(ids(P.view(recs, lib, { sort: "big" }).items), "132", "biggest");
eq(ids(P.view(recs, lib, { q: "torsion" }).items), "3", "search finds a section name"); eq(ids(P.view(recs, lib, { q: "calc -torsion" }).items), "1", "search: place, and -word"); eq(ids(P.view(recs, lib, { book: "B1" }).items), "13", "one notebook"); eq(ids(P.view(recs, lib, { page: "P2" }).items), "2", "one page");
var g = P.view(recs, lib, { group: "book" }); eq(g.groups.map(function (x) { return [x.name, ids(x.items)]; }), [["Calculus", "13"], ["Physics", "2"]], "groups"); eq(ids(g.items), "132", "items follow the groups as shown");
eq(P.place(recs[2], lib).page, "Old page (page deleted)", "deleted page keeps its title"); eq(P.place(recs[1], lib).page, "Untitled page", "untitled"); eq(P.place({ id: "x" }, null).book, "No notebook", "no library");
eq(P.total(recs.slice(0, 2)), { n: 2, ms: 14000, size: 14 }, "total");

// names and room
eq(P.fileName({ name: 'a/b: "c"?', file: "x.mp4" }), "a-b- -c-.mp4", "file name is safe"); eq(P.fileName({ name: "...", type: "video/webm" }), "Notes recording.webm", "empty name"); eq(P.fileName({ name: "Take 1.", file: "x.mp4" }), "Take 1.mp4", "no double dot");
eq(P.freeName("A.mp4", ["a.mp4", "a (2).mp4"]), "A (3).mp4", "never over an existing file, whatever its case");
var G = 1073741824; eq(P.room({ quota: 100 * G, usage: 10 * G }, 8e5).level, "", "plenty"); eq(P.room({ quota: 10 * G, usage: 9 * G }, 8e5).level, "low", "1 GB left"); eq(P.room({ quota: 10 * G, usage: 9.9 * G }, 8e5).level, "bad", "100 MB left"); eq(P.room({ quota: 10 * G, usage: 10 * G }, 8e5).left, 0, "full"); eq(P.room({ quota: 2 * G, usage: 8 * G }, 8e5), null, "more kept than allowed (Brave says 2 GB to every site): not known, no warning"); eq(P.room(null, 1), null, "no estimate");
eq([0.4, 45, 200, 2000].map(P.mins), ["under a minute", "45 min", "3 h 20 min", "33 h"], "minutes in words"); eq([0, 500, 2097152, 5 * G].map(P.bytes), ["0 KB", "1 KB", "2.0 MB", "5.0 GB"], "bytes");
eq(P.rate([{ id: "a", ms: 60000, size: 6e6 }]), 1e5, "rate from earlier recordings");

// the sections inside the file: found from its end, only a whole box counts, players' formats keep their own rules
var mr = { ms: 90000, sc: [{ t: 30000, n: "Prööf ⚑" }, { t: 60000, n: "" }], pz: [1000.4], s1: "Intro" };
["mp4", "webm"].forEach(function (x) {
	var u = P.markBox(mr, 5000, x), d = new DataView(u.buffer); eq(P.markLen(u), u.length, x + ": length at the end"); eq(P.markRead(u), { z: 5000, ms: 90000, pz: [1000], sc: mr.sc, s1: "Intro" }, x + ": read back");
	eq(x === "mp4" ? d.getUint32(0) : d.getUint32(5) + 9, u.length, x + ": its own size is right"); eq(P.markRead(u.slice(1)), null, x + ": a cut box is none"); var w = u.slice(); w[30] ^= 255; w[26] ^= 255; eq(P.markRead(w), null, x + ": broken JSON is none");
});
eq(P.markBox({ ms: 5000, sc: [], pz: [] }, 1, "mp4"), null, "nothing to tell, nothing added"); eq(P.markBox(mr, 1, "avi"), null, "only MP4 and WebM"); eq(P.markLen(new Uint8Array(100)), 0, "an ordinary file");

// the Video Editor's side
var c = { id: "c1", type: "video", media: "m", track: "v1", start: 10, in: 0, out: 90, speed: 1 }, sc = V.cleanSections([{ t: 60 }, { t: 30, n: "Proof" }, { t: 0 }, { t: "x" }]);
eq(sc, [{ t: 30, n: "Proof" }, { t: 60, n: "" }], "cleanSections"); eq(V.cleanSections([]), null, "none = null"); eq(V.cleanSections(undefined), null, "older projects");
eq(V.sectionTimes(c, sc), [{ t: 40, k: 2, n: "Proof" }, { t: 70, k: 3, n: "Section 3" }], "where sections start on the timeline");
eq(V.sectionTimes(Object.assign({}, c, { in: 40, out: 90, speed: 2 }), sc), [{ t: 20, k: 3, n: "Section 3" }], "trimmed + faster clip"); eq(V.sectionAt(sc, "Intro", 10), { k: 1, n: "Intro" }, "section 1 by name"); eq(V.sectionAt(sc, "", 30), { k: 2, n: "Proof" }, "at a mark");
var p = V.normalize({ v: 1, name: "t", w: 1920, h: 1080, fps: 30, tracks: [{ id: "v1", kind: "v", name: "1" }], clips: [c] }), m = { m: { sc: sc, s1: "Intro" } }, get = function (id) { return m[id]; };
eq(V.sectionList(p, get).map(function (s) { return [s.t, s.k, s.n]; }), [[10, 1, "Intro"], [40, 2, "Proof"], [70, 3, "Section 3"]], "section list");
V.splitAt(p, ["c1"], 40, function () { return "c" + (++n); }, 1 / 30); V.splitAt(p, ["c1"], 20, function () { return "d" + n; }, 1 / 30);
eq(V.sectionList(p, get).map(function (s) { return [s.t, s.k]; }), [[10, 1], [40, 2], [70, 3]], "splitting does not repeat or lose sections");
eq(V.sectionList(p, function () { return { pz: [5] }; }), [], "a recording with only pauses has no sections");
console.log((n - bad) + "/" + n + " passed"); if (bad) process.exit(1);
