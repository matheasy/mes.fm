// node tool_apps_src/bible-tests.js  -- MES Bible (mes.fm/bible): references, search, topics, cross references, data files
const fs = require("fs"), path = require("path");
const B = require("./bible/lib.js");
const D = path.join(__dirname, "..", "mes.fm", "bible", "data");
const index = JSON.parse(fs.readFileSync(path.join(D, "index.json"), "utf8"));
B.setIndex(index);
let n = 0, bad = 0;
function ok(c, msg) { n++; if (!c) { bad++; console.log("FAIL", msg); } }
function eq(a, b, msg) { ok(JSON.stringify(a) === JSON.stringify(b), msg + " got " + JSON.stringify(a) + " want " + JSON.stringify(b)); }

// ---- data ----
eq(index.books.length, 66, "66 books");
const V = {};
index.versions.forEach(v => {
  V[v.id] = JSON.parse(fs.readFileSync(path.join(D, v.id + ".json"), "utf8"));
  eq(V[v.id].length, 66, v.id + " has 66 books");
  let verses = 0; V[v.id].forEach(b => b.forEach(c => verses += c.filter(Boolean).length));
  ok(verses > 31000, v.id + " verses " + verses);
});
ok(/God so loved the world/.test(V.kjv[42][2][15]), "KJV John 3:16");
ok(/only born Son/.test(V.web[42][2][15]), "WEB John 3:16");
eq(index.books[18].v.length, 150, "150 psalms");
eq(index.books[18].v[118], 176, "Psalm 119 has 176 verses");

// ---- references ----
const one = t => { const r = B.parseRefs(t); return r && r.map(x => B.refText(x)); };
eq(one("John 3:16"), ["John 3:16"], "John 3:16");
eq(one("jn 3:16-18"), ["John 3:16-18"], "jn range");
eq(one("1 cor 13:4-7"), ["1 Corinthians 13:4-7"], "1 cor");
eq(one("1co 13"), ["1 Corinthians 13"], "1co chapter");
eq(one("first john 4:8"), ["1 John 4:8"], "first john");
eq(one("Ps 23"), ["Psalm 23"], "Ps 23");
eq(one("psalm 119:105"), ["Psalm 119:105"], "psalm verse");
eq(one("Jude 5"), ["Jude 5"], "single chapter book");
eq(one("Gen 1:1-2:3"), ["Genesis 1:1-2:3"], "cross chapter");
eq(one("Rom 8:28, 31"), ["Romans 8:28", "Romans 8:31"], "comma verses");
eq(one("John 3:16; Rom 5:8"), ["John 3:16", "Romans 5:8"], "two refs");
eq(one("john 3 16"), ["John 3:16"], "spoken form");
eq(one("Song of Songs 2:4"), ["Song of Solomon 2:4"], "song of songs");
eq(one("Revelation 22:21"), ["Revelation 22:21"], "last verse");
eq(B.parseRefs("John 22:1"), null, "no John 22");
eq(B.parseRefs("love your enemies"), null, "words are not refs");
eq(B.parseRefs("verses about anxiety"), null, "topic not ref");
eq(B.expand(B.parseRefs("Gen 1:30-2:2")[0]).map(x => x.join(".")), ["0.1.30", "0.1.31", "0.2.1", "0.2.2"], "expand across chapter");
eq(B.expand(B.parseRefs("Ps 117")[0]).length, 2, "Psalm 117 has 2 verses");

// every topic and verse-of-the-day reference must exist
B.TOPICS.forEach(t => {
  const r = B.parseRefs(t.r);
  ok(r && r.length === t.r.split(";").length, "topic refs " + t.id + " " + t.r);
  if (r) r.forEach(x => B.expand(x).forEach(([b, c, v]) => ok(!!V.kjv[b][c - 1][v - 1], "verse exists " + B.refText(x))));
});
B.VOTD.forEach(s => ok(!!B.parseRefs(s), "votd " + s));
ok(!!B.parseRefs(B.votd(new Date(2026, 11, 15))), "votd today");
const ids = {}; B.TOPICS.forEach(t => { ok(!ids[t.id], "topic id unique " + t.id); ids[t.id] = 1; });

// ---- understanding ----
let u = B.understand("verses about anxiety"); eq([u.kind, u.topic && u.topic.id], ["topic", "anxiety"], "verses about anxiety");
u = B.understand("Give me verses that have to do with forgiveness"); eq([u.kind, u.topic && u.topic.id], ["topic", "forgiveness"], "friend's phrasing");
u = B.understand("what does the bible say about money"); eq(u.topic && u.topic.id, "money", "what does the bible say");
u = B.understand("I am feeling lonely"); eq(u.topic && u.topic.id, "loneliness", "feeling lonely");
u = B.understand("worry"); eq(u.topic && u.topic.id, "anxiety", "single word synonym");
u = B.understand("love your enemies"); eq(u.kind, "words", "plain words");
u = B.understand("\"the lord is my shepherd\""); eq(u.phrases, ["the lord is my shepherd"], "phrase");
u = B.understand("faith -works in the new testament"); eq([u.scope, u.not.length > 0], ["nt", true], "scope + not");
u = B.understand("shepherd in psalms"); eq(u.scope, "b18", "book scope");

// ---- search ----
const S = new B.Searcher(V.kjv);
let res = S.search(B.understand("\"lord is my shepherd\""));
ok(res.hits.some(h => h.b === 18 && h.c === 23 && h.v === 1), "phrase finds Psalm 23:1");
res = S.search(B.understand("love enemies"));
ok(res.hits.slice(0, 5).some(h => h.b === 39 && h.c === 5 && h.v === 44), "love enemies -> Matt 5:44 near top");
res = S.search(B.understand("believeth everlasting"));
ok(res.hits.some(h => h.b === 42 && h.c === 3 && h.v === 16), "stems find John 3:16");
res = S.search(B.understand("shepherd in psalms")); ok(res.hits.every(h => h.b === 18) && res.total > 0, "scope filter");
res = S.search(B.understand("faith -works")); ok(res.total > 100 && !res.hits.some(h => /\bworks\b/i.test(V.kjv[h.b][h.c - 1][h.v - 1])), "not filter");
res = S.search({ words: ["afraid", "dismayed"] }, { any: true }); ok(res.total > 5, "any words");
ok(B.stem("believeth") === B.stem("believe") && B.stem("loved") === B.stem("love") && B.stem("sinned") === B.stem("sin"), "stems");
const BS = new B.Searcher(V.bsb); res = BS.search(B.understand("anxious")); ok(res.hits.some(h => h.b === 49 && h.c === 4 && h.v === 6), "BSB Phil 4:6 anxious");

// ---- marks ----
const mk = B.marks("And the earth was without form, and void; and darkness [was] upon", [B.stem("earth")]);
ok(mk.some(x => x.t === "earth" && x.hit), "mark hit");
ok(mk.some(x => x.t === "was" && x.i), "kjv italics");
ok(!mk.some(x => /[\[\]]/.test(x.t)), "brackets removed");

// ---- cross references ----
const X = JSON.parse(fs.readFileSync(path.join(D, "x", "42.json"), "utf8"));
const xr = B.xrefs(X[2][15]); ok(xr.length > 5 && xr.every(r => index.books[r.b] && r.c >= 1), "John 3:16 xrefs");
eq(B.xrefs("44.5.8-10;0.1.1-2.3").map(r => B.refText(r)), ["Romans 5:8-10", "Genesis 1:1-2:3"], "xref decode");
for (let b = 0; b < 66; b++) ok(fs.existsSync(path.join(D, "x", b + ".json")), "xref file " + b);

// ---- AI answer references ----
eq(B.aiRefs("Read John 3:16 and also (Rom. 8:28). Then 1 Corinthians 13:4-7 and Psalm 23.").map(r => B.refText(r)),
  ["John 3:16", "Romans 8:28", "1 Corinthians 13:4-7", "Psalm 23"], "aiRefs");
eq(B.aiRefs("In the beginning... nothing here 12:3").length, 0, "no false refs");
ok(/Explain John 3:16/.test(B.promptExplain("John 3:16", "x", "KJV")), "prompt");

// ---- the name of God (YHWH) / Jesus ----
const nt = (v, b, c, n, g, j, say) => B.nameText(V[v][b][c - 1][n - 1], v, g, j, say);
eq(nt("kjv", 18, 23, 1, "yhwh"), "A Psalm of David. YHWH [is] my shepherd; I shall not want.", "Ps 23:1 YHWH (the dropped)");
eq(nt("kjv", 18, 23, 1, "heb"), "A Psalm of David. יהוה [is] my shepherd; I shall not want.", "Ps 23:1 Hebrew");
ok(/Lord YHVH, what wilt/.test(nt("kjv", 0, 15, 2, "yhvh")), "Gen 15:2 Lord GOD -> Lord YHVH (Adonai kept)");
ok(/the LORD/.test(nt("kjv", 18, 23, 1, "lord")) || /LORD \[is\]/.test(nt("kjv", 18, 23, 1, "lord")), "lord option keeps LORD");
ok(/KING OF KINGS, AND LORD OF LORDS/.test(nt("kjv", 65, 19, 16, "yhwh")), "Rev 19:16 title untouched");
ok(/UNKNOWN GOD/.test(nt("kjv", 43, 17, 23, "yhwh")), "Acts 17:23 untouched");
ok(/YHWH THY GOD/.test(nt("kjv", 4, 28, 58, "yhwh")), "Deut 28:58 GOD = Elohim kept");
ok(/YAH YHWH/.test(nt("kjv", 22, 12, 2, "yhwh")), "Isa 12:2 LORD JEHOVAH = Yah YHWH");
ok(/Yahweh God of your fathers/.test(nt("kjv", 1, 3, 15, "yahweh")), "Ex 3:15 Yahweh");
ok(/Jehovah God of your fathers/.test(nt("bsb", 1, 3, 15, "jehovah")) || /Jehovah, the God of your fathers/.test(nt("bsb", 1, 3, 15, "jehovah")), "BSB Ex 3:15 Jehovah");
ok(/YHWH/.test(nt("web", 1, 3, 15, "yhwh")) && !/Yahweh/.test(nt("web", 1, 3, 15, "yhwh")), "WEB Yahweh -> YHWH");
ok(/I AM/.test(nt("asv", 18, 23, 1, "iam")) && !/Jehovah/.test(nt("asv", 18, 23, 1, "iam")), "ASV Jehovah -> I AM");
ok(/to YAH, his name/.test(nt("web", 18, 68, 4, "yhwh")), "WEB Ps 68:4 Yah short form");
ok(/Jah/.test(nt("ylt", 18, 68, 4, "jehovah")), "YLT short form -> Jah");
ok(/Yeshua/.test(nt("kjv", 42, 11, 35, "", "yeshua")), "John 11:35 Yeshua");
ok(/THIS IS YESHUA THE KING/.test(nt("kjv", 39, 27, 37, "", "yeshua")), "all-caps JESUS -> YESHUA");
ok(/ישוע/.test(nt("kjv", 42, 11, 35, "", "heb")), "Jesus Hebrew");
eq(nt("kjv", 18, 23, 1, "heb", "", true), "A Psalm of David. Yahweh [is] my shepherd; I shall not want.", "spoken form of Hebrew");
eq(nt("kjv", 18, 23, 1, "", ""), V.kjv[18][22][0], "no choice = unchanged");
ok(!/Lord God|LORD/.test(nt("kjv", 0, 1, 1, "yhwh")), "Gen 1:1 has no name");
const cnt = {}; ["kjv", "bsb", "web", "asv", "ylt", "dby"].forEach(v => cnt[v] = B.nameCounts(V[v], v));
eq([cnt.kjv.god, cnt.kjv.godShort, cnt.kjv.jesus], [6882, 3, 983], "KJV name counts");
eq(cnt.kjv.byWord.JEHOVAH, 4, "KJV prints JEHOVAH 4 times");
eq([cnt.web.god, cnt.web.godShort], [6836, 48], "WEB Yahweh / Yah counts");
["kjv", "bsb", "web", "asv", "ylt", "dby"].forEach(v => ok(cnt[v].god > 6700 && cnt[v].god < 6950, v + " about 6,800 names " + cnt[v].god));

console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " checks passed");
process.exit(bad ? 1 : 0);
