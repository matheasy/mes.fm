/* node tool_apps_src/audiobook-tests.js */
"use strict";
const B = require("./audiobook/lib.js"), fs = require("fs"), path = require("path"); let ok = 0, bad = 0;
function t(n, c, x) { if (c) ok++; else { bad++; console.log("FAIL " + n, x === undefined ? "" : JSON.stringify(x).slice(0, 400)); } }
const dir = path.join(__dirname, "../mes.fm/audiobook/books/"), files = fs.readdirSync(dir).filter(f => /\.txt$/.test(f));
t("five sample books", files.length === 5);
const want = { "alice.txt": 12, "sherlock.txt": 4, "time-machine.txt": 16, "peter-rabbit.txt": 1, "aesop.txt": 40 };
files.forEach(f => {
	const s = fs.readFileSync(dir + f, "utf8"), b = B.chapters(s); t(f + " chapters", b.chapters.length === want[f], b.chapters.map(c => c.title)); t(f + " title", b.title && b.author, [b.title, b.author]); t(f + " no Gutenberg name", !/gutenberg/i.test(s));
	b.chapters.forEach(c => {
		const ps = B.pieces(c.text); let last = -1, joined = ""; ps.forEach(p => { t(f + " piece order", p.a > last && p.b > p.a && p.b - p.a <= 231, p); last = p.a; joined += c.text.slice(p.a, p.b); });
		const sq = x => x.replace(/[^A-Za-z0-9]/g, ""); t(f + " nothing lost: " + c.title, sq(joined) === sq(c.text), [sq(joined).length, sq(c.text).length]);
		for (let i = 0; i < ps.length; i += 7) t("pieceAt", B.pieceAt(ps, ps[i].a) === i && B.pieceAt(ps, ps[i].b - 1) === i);
	});
});
// chapters
let r = B.chapters("CHAPTER I\n\nThe Start\n\nIt was a day. " + "Words here. ".repeat(20) + "\n\nCHAPTER II\n\nThe End\n\nIt was night.");
t("chapter + name line", r.chapters.length === 2 && r.chapters[0].title === "Chapter I: The Start", r.chapters.map(c => c.title));
r = B.chapters("Contents\n\nChapter 1\n\nChapter 2\n\nChapter 1\n\nHello there. " + "More of it. ".repeat(10) + "\n\nChapter 2\n\nBye."); t("a contents list is skipped", r.chapters.length === 2, r.chapters);
r = B.chapters("Just one text. ".repeat(5)); t("one text", r.chapters.length === 1);
r = B.chapters(("A long paragraph of words. ".repeat(40) + "\n\n").repeat(60)); t("long text is cut into parts", r.chapters.length > 2 && r.chapters[1].title === "Part 2", r.chapters.length);
r = B.chapters("He said chapter 5 was good.\n\nPart of it was bad."); t("no false chapters", r.chapters.length === 1);
t("empty", B.chapters("").chapters.length === 0);
t("nice", B.nice("CHAPTER IV: THE POOL") === "Chapter IV: The Pool", B.nice("CHAPTER IV: THE POOL"));
t("gutenberg notes go", B.stripGutenberg("x\n*** START OF THE PROJECT GUTENBERG EBOOK A ***\nHi\n*** END OF THE PROJECT") === "Hi");
const w = "This is a line of a book that has been cut at a fixed length of about\nseventy signs, so it has to be joined together again before it is read\nout loud.\n\n"; t("unwrap", B.unwrap(w.repeat(5)).split("\n\n")[0].indexOf("\n") < 0); t("verse keeps its lines", /\n/.test(B.unwrap("Roses are red\nViolets are blue\n\n".repeat(5)).split("\n\n")[0]));
// sentences
const pc = s => B.pieces(s, 60).map(p => s.slice(p.a, p.b)); t("Mr. is not an end", pc("Mr. Smith went to the very big old house. He sat down there quietly.").length === 2, pc("Mr. Smith went to the very big old house. He sat down there quietly.")); t("quoted question", pc("“Why?” she asked him in the garden at noon.").length === 1);
t("paragraphs", (x => x.length === 2 && x[1].p === 1)(B.pieces("One.\n\nTwo."))); t("spoken", B.spoken("their names were--\nFlopsy") === "their names were, Flopsy", B.spoken("their names were--\nFlopsy")); t("only signs are skipped", B.pieces("Hi.\n\n* * *\n\nBye.").length === 2);
// PDF
const L = (t, y, o) => Object.assign({ t, x: 50, y, w: 400, h: 10 }, o), pg = n => [L("My Book", 20, { w: 60 }), L("The quick " + "abcdef"[n] + "brown fox jumps over the lazy dog and the sleep-", 100), L("ing cat, which did not mind it at all, or so it seemed.", 112, { w: 300 }), L("Second paragraph starts here and it goes on for a while with", 124, { x: 65, w: 385 }), L("more words " + "uvwxyz"[n] + ".", 136, { w: 60 }), L(String(n), 700, { w: 10 })];
r = B.pdfText([1, 2, 3, 4, 5].map(pg)); t("pdf: no page number, no running head", !/My Book|\b[1-5]\b/.test(r), r); t("pdf: word joined, paragraphs", /sleeping cat/.test(r) && r.split("\n\n").length === 10, r);
// place, time
const bk = { kind: "text", title: "T", author: "A", chapters: [{ title: "a", text: "x".repeat(1000) }, { title: "b", text: "y".repeat(3000) }], pos: { c: 0, o: 0 } }; t("placeAt", (p => p.c === 1 && Math.abs(p.o - 1000) < 3)(B.placeAt(bk, 0.5)), B.placeAt(bk, 0.5)); t("share", Math.abs(B.share(bk, { c: 1, o: 1000 }) - 0.5) < 0.001); t("clock", B.clock(3725) === "1:02:05" && B.clock(65) === "1:05"); t("human", B.human(5400) === "1 h 30 min");
// recordings
let tr = B.addSeg(null, { dur: 10, from: 0, to: 100, marks: [[0, 0], [5, 50]] }); tr = B.addSeg(tr, { dur: 8, from: 50, to: 120, marks: [[0, 50]] }); t("a new take cuts the old one", tr.segs.length === 2 && tr.segs[0].cut === 5 && tr.segs[0].to === 50, tr); t("segAt", B.segAt(tr, 10) === 0 && B.segAt(tr, 60) === 1 && B.segAt(tr, 200) === -1); t("markAt / timeAt", B.markAt(tr.segs[0], 6) === 50 && B.timeAt({ dur: 10, from: 0, to: 100, marks: [] }, 50) === 5); t("recorded", B.recorded(tr, 240) === 0.5);
// reading a part again, or deleting it, never costs what was read before and after it
const heard = tr => { let o = ""; for (let i = 0; i < 100; i += 10) { const k = B.segAt(tr, i); o += k < 0 ? "-" : tr.segs[k].blob; } return o; }, tk = (blob, from, to, t) => ({ blob, from, to, t, dur: (to - from) / 10, marks: Array.from({ length: (to - from) / 10 }, (x, i) => [i, from + i * 10]) });
tr = B.addTake(null, tk("a", 0, 100, 1)); t("one take", heard(tr) === "aaaaaaaaaa"); tr = B.addTake(tr, tk("b", 30, 50, 2)); t("a part in the middle again: the rest stays", heard(tr) === "aaabbaaaaa", heard(tr));
const tail = tr.segs[2]; t("the second half plays from its own place in the file", tail.from === 50 && B.timeAt(tail, 50) === 5 && B.startOf(tail) === 5 && B.markAt(tail, 7.5) === 70 && B.startOf(tr.segs[0]) === 0 && tr.segs[0].cut === 3, tr.segs);
tr = B.addTake(tr, tk("c", 0, 20, 3)); t("the beginning again", heard(tr) === "ccabbaaaaa", heard(tr)); tr = B.addTake(tr, tk("d", 40, 60, 4)); t("over the edge of two", heard(tr) === "ccabddaaaa", heard(tr));
t("delete the newest: what it covered is back", heard(B.dropTake(tr, 4)) === "ccabbaaaaa"); t("delete one in between", heard(B.dropTake(tr, 2)) === "ccaaddaaaa", heard(B.dropTake(tr, 2))); t("delete the oldest: the others stay", heard(B.dropTake(tr, 1)) === "cc-bdd----", heard(B.dropTake(tr, 1)));
t("delete all one by one", B.dropTake(B.dropTake(B.dropTake(B.dropTake(tr, 1), 2), 3), 4) === null); t("recordings from before keep working", heard(B.addTake({ segs: [tk("x", 0, 50, 1)] }, tk("y", 50, 100, 2))) === "xxxxxyyyyy");
t("a real gap of one letter between sentences", (() => { const a = { blob: "a", t: 1, from: 0, to: 300, dur: 30, marks: [[0, 0], [10, 101], [20, 202]] }, x = B.addTake(B.addTake(null, a), { blob: "b", t: 2, from: 101, to: 201, dur: 9, marks: [[0, 101]] }); return x.segs.length === 3 && x.segs[2].from === 202 && B.timeAt(x.segs[2], 202) === 20; })());
// again / back while recording: cuts never overlap and only what was read twice goes
let ag = B.again([[0, 0], [4, 50], [9, 90]], [], 12); t("again", JSON.stringify(ag) === '{"marks":[[0,0],[4,50],[12,90]],"cut":[[9,12]]}', ag); ag = B.again(ag.marks, ag.cut, 15, true); t("back takes the sentence before too", JSON.stringify(ag) === '{"marks":[[0,0],[15,50]],"cut":[[4,15]]}', ag); ag = B.again(ag.marks, ag.cut, 15); t("again at once cuts nothing", ag.cut.length === 1);
// bookmarks
const m1 = B.mark(0, 10, "one"), m2 = B.mark(1, 5, "two"), a = { marks: [m1], pos: { c: 0, o: 1 }, posT: 1 }, b = { marks: [m2, m1], gone: { [m1.id]: 1 }, pos: { c: 1, o: 9 }, posT: 2 }; r = B.merge(a, b); t("merge", r.marks.length === 1 && r.marks[0].id === m2.id && r.pos.o === 9, r);
const al = B.chapters(fs.readFileSync(dir + "alice.txt", "utf8")), c1 = al.chapters[0].text; r = B.moments(c1); t("moments spread over the chapter", r.length >= 2 && r[r.length - 1].o > c1.length / 2 && r.every((x, i) => !i || x.o > r[i - 1].o), r);
r = B.aiMarks('Here you go:\n1. "There was nothing so very remarkable in that" = A talking white rabbit runs past\n- “Down, down, down. Would the fall never come” — Alice falls\n"not in the book at all, sorry about it" = x', c1); t("AI answer becomes bookmarks", r.length === 2 && r[0].note === "A talking white rabbit runs past" && c1.slice(r[1].o, r[1].o + 4) === "Down", r);
const bk2 = { title: al.title, author: al.author, chapters: al.chapters, pos: { c: 0, o: 500 } }; t("question to the AI stays short", B.aiAsk(bk2, 1, "marks").length < 10500 && B.aiAsk(bk2, 0, "recap").length < 1200 && B.aiAsk(bk2, 0, "recap").indexOf(c1.slice(600, 640)) < 0);
// audio tags
const tag = B.tag({ title: "Chapitre é", album: "Alice", artist: "Carroll", track: "1/12", chapters: [{ title: "One", from: 0, to: 60 }, { title: "Two", from: 60, to: 100.5 }] }), id = B.id3(tag); t("ID3 round trip", id.title === "Chapitre é" && id.album === "Alice" && id.track === "1/12" && id.chapters.length === 2 && id.chapters[1].title === "Two" && id.chapters[1].to === 100.5, id);
const box = (n, ...p) => { const l = Buffer.concat(p.map(x => Buffer.from(x))), h = Buffer.alloc(8); h.writeUInt32BE(l.length + 8); h.write(n, 4, "latin1"); return Buffer.concat([h, l]); }, be32 = n => { const x = Buffer.alloc(4); x.writeUInt32BE(n); return x; }, st = c => box("moov", box("mvhd", be32(0), be32(0), be32(0), be32(1000), be32(90000)), box("trak", box("mdia", box("minf", box("stbl", box("stsd", be32(0), be32(1), be32(40), Buffer.from(c), Buffer.alloc(32)))))), box("udta", box("chpl", [1, 0, 0, 0, 0, 0, 0, 0, 2], Buffer.alloc(8), [3], "One", be32(0), be32(300000000), [3], "Two")));
r = B.mp4(new Uint8Array(st("mp4a"))); t("m4b chapters", r.dur === 90 && !r.locked && r.chapters.length === 2 && r.chapters[1].from === 30 && r.chapters[1].title === "Two", r); t("protected file is seen", B.mp4(new Uint8Array(st("aavd"))).locked && B.lockedName("a.aax") && !B.lockedName("a.m4b"));
// file
const pk = B.pack({ book: bk }, [new Uint8Array([1, 2, 3]), new Uint8Array(0)]), un = B.unpack(pk); t("pack / unpack", un.head.book.chapters[1].text.length === 3000 && un.blobs[0][2] === 3 && un.blobs.length === 2); ["short", "x".repeat(40)].forEach(s => { let e = 0; try { B.unpack(new TextEncoder().encode(s)); } catch (x) { e = 1; } t("bad file is refused", e); }); let e = 0; try { B.unpack(pk.slice(0, pk.length - 2)); } catch (x) { e = 1; } t("cut file is refused", e);
t("language", B.lang(c1) === "en" && B.lang("El perro que vive en la casa por los campos con una vaca") === "es" && B.lang("Der Hund und die Katze, das ist nicht ein Pferd") === "de" && B.lang("Привет мир") === "ru" && B.lang("zzz") === ""); t("mp3 cut", B.mp3Cut(1) % 192 === 0 && B.mp3Secs(8000) === 1);
console.log(bad ? bad + " FAILED, " + ok + " passed" : "all " + ok + " passed"); process.exit(bad ? 1 : 0);
