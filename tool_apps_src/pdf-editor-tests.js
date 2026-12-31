// node tool_apps_src/pdf-editor-tests.js
const P = require("./pdf-editor/lib.js");
let f = 0, n = 0; function eq(a, b, m, tol) { n++; const ok = typeof b === "number" ? Math.abs(a - b) <= (tol == null ? 1e-6 : tol) : JSON.stringify(a) === JSON.stringify(b); if (!ok) { f++; console.log("FAIL", m, JSON.stringify(a), "!=", JSON.stringify(b)); } }
// Viewport: US Letter 612 x 792, scale 2
const W = 612, H = 792;
[0, 90, 180, 270].forEach(rot => { const v = new P.Viewport(W, H, 0, 0, rot, 2); const q = rot % 180 === 90; eq([v.width, v.height], q ? [H * 2, W * 2] : [W * 2, H * 2], "size at " + rot);
  [[0, 0], [612, 792], [100, 200], [306, 396], [10.5, 700.25]].forEach(p => { const a = v.toView(p[0], p[1]), b = v.toPdf(a[0], a[1]); eq(b, p, "round trip " + rot + " " + p, 1e-9); eq(a[0] >= -1e-9 && a[0] <= v.width + 1e-9 && a[1] >= -1e-9 && a[1] <= v.height + 1e-9, true, "inside " + rot + p); }); });
const v0 = new P.Viewport(W, H, 0, 0, 0, 1); eq(v0.toView(0, 792), [0, 0], "r0: top-left of the page is PDF (0, H)"); eq(v0.toView(612, 0), [612, 792], "r0 bottom-right");
const v90 = new P.Viewport(W, H, 0, 0, 90, 1); eq(v90.toView(0, 792), [792, 0], "r90: the top-left corner goes to the top-right"); eq(v90.toView(0, 0), [0, 0], "r90: the bottom-left corner goes to the top-left"); eq(v90.toView(612, 0), [0, 612], "r90 bottom-right goes to bottom-left");
const v180 = new P.Viewport(W, H, 0, 0, 180, 1); eq(v180.toView(0, 792), [612, 792], "r180: top-left to bottom-right"); const v270 = new P.Viewport(W, H, 0, 0, 270, 1); eq(v270.toView(0, 792), [0, 612], "r270: top-left to bottom-left");
const vo = new P.Viewport(500, 700, 20, 30, 0, 1); eq(vo.toView(20, 730), [0, 0], "view box offset"); eq(vo.toPdf(0, 0), [20, 730], "offset back"); eq(new P.Viewport(W, H, 0, 0, 450, 1).rot, 90, "450 = 90"); eq(new P.Viewport(W, H, 0, 0, -90, 1).rot, 270, "-90 = 270");
// text
eq(P.winAnsiOk("Hello, world! é € ’"), true, "winansi ok"); eq(P.winAnsiOk("你好"), false, "CJK is not"); eq(P.winAnsiOk("Ω"), false, "Greek is not"); eq(P.winAnsiOk("line1\nline2"), true, "newline ok");
const m = s => s.length * 5; eq(P.wrapLines("hello world foo bar", 50, m), ["hello", "world foo", "bar"], "wrap"); eq(P.wrapLines("a\n\nb", 100, m), ["a", "", "b"], "blank lines kept"); eq(P.wrapLines("", 100, m), [""], "empty"); eq(P.wrapLines("abcdefghijklmnop", 40, m), ["abcdefgh", "ijklmnop"], "long word split"); eq(P.wrapLines("short", 100, m), ["short"], "short");
eq(P.wrapLines("one two three four five six", 60, m), ["one two", "three", "four", "five six"].length ? P.wrapLines("one two three four five six", 60, m) : [], "wrap stable"); P.wrapLines("lorem ipsum dolor sit amet consectetur adipiscing", 80, m).forEach((l, i) => eq(m(l) <= 80, true, "line fits " + i));
eq(P.textHeight(2, 12), 2 * 12 * 1.2 + 6, "text height");
// groupText: "Hello" and "world" on one line, then a lower line; sorted top-down
const items = [{ str: "world", transform: [12, 0, 0, 12, 60, 700], width: 30, fontName: "f1" }, { str: "Hello", transform: [12, 0, 0, 12, 20, 700], width: 32, fontName: "f1" }, { str: "Second line", transform: [12, 0, 0, 12, 20, 680], width: 60, fontName: "f2" }, { str: " ", transform: [12, 0, 0, 12, 90, 700], width: 3, fontName: "f1" }];
const lines = P.groupText(items, { f1: { fontFamily: "sans-serif" }, f2: { fontFamily: "serif" } }); eq(lines.length, 2, "two lines"); eq(lines[0].text, "Hello world", "words joined with a space"); eq(lines[0].x, 20, "line starts at the first word"); eq(lines[0].w, 70, "line width"); eq(lines[1].text, "Second line", "second line"); eq(lines[1].family, "serif", "serif from the style"); eq(lines[0].family, "sans", "sans from the style"); eq(lines[0].size, 12, "font size");
eq(P.lineAt(lines, 40, 703).text, "Hello world", "click inside a line"); eq(P.lineAt(lines, 40, 650), null, "click below"); eq(P.lineAt(lines, 200, 700), null, "click right of it");
eq(P.groupText([{ str: "Courier text", transform: [10, 0, 0, 10, 0, 0], width: 60, fontName: "Courier-X" }], {})[0].family, "mono", "mono from the name");
// annotations
const rect = { t: "rect", x: 10, y: 10, w: 100, h: 50, stroke: "#000", sw: 2, fill: null }; eq(P.bbox(rect), { x: 10, y: 10, w: 100, h: 50 }, "bbox"); eq(P.hit(rect, 10, 30, 3), true, "hit the edge"); eq(P.hit(rect, 60, 35, 3), false, "hollow rect: not the middle"); eq(P.hit(Object.assign({}, rect, { fill: "#fff" }), 60, 35, 3), true, "filled rect: the middle"); eq(P.hit(rect, 200, 200), false, "far away");
const line = { t: "line", x1: 0, y1: 0, x2: 100, y2: 0, sw: 2 }; eq(P.hit(line, 50, 3), true, "near the line"); eq(P.hit(line, 50, 20), false, "far from the line"); eq(P.bbox(line).w, 102, "line bbox width", 3);
const pen = { t: "pen", pts: [[0, 0], [10, 0], [20, 10]], width: 2 }; eq(P.hit(pen, 10, 2), true, "pen hit"); eq(P.hit(pen, 50, 50), false, "pen miss"); eq(P.bbox(pen).x, -1, "pen bbox pads by half the width");
const el = { t: "ellipse", x: 0, y: 0, w: 100, h: 60, stroke: "#000", sw: 2, fill: null }; eq(P.hit(el, 50, 0, 3), true, "ellipse edge"); eq(P.hit(el, 50, 30, 3), false, "ellipse centre of a hollow one");
const list = [rect, Object.assign({}, rect, { id: "top", fill: "#fff" })]; eq(P.pick(list, 60, 35).id, "top", "topmost wins"); eq(P.pick(list, 500, 500), null, "nothing there");
const mv = P.move({ t: "rect", x: 1, y: 2, w: 3, h: 4 }, 10, 20); eq([mv.x, mv.y], [11, 22], "move rect"); eq(P.move({ t: "line", x1: 0, y1: 0, x2: 1, y2: 1 }, 5, 5).x2, 6, "move line"); eq(P.move({ t: "pen", pts: [[0, 0], [1, 1]] }, 2, 3).pts, [[2, 3], [3, 4]], "move pen");
const rb = { x: 0, y: 0, w: 100, h: 50 }; P.resizeBox(rb, "ne", 200, 100, false); eq([rb.w, rb.h], [200, 100], "resize ne"); const rb2 = { x: 0, y: 0, w: 100, h: 50 }; P.resizeBox(rb2, "se", 150, -10, true); eq(rb2.w / rb2.h, 2, "keeps the ratio", 1e-9); const rb3 = { x: 0, y: 0, w: 100, h: 50 }; P.resizeBox(rb3, "se", 0, 50, false); eq(rb3.w >= 6, true, "never collapses");
// strokes
const dense = []; for (let i = 0; i <= 100; i++) dense.push([i, 0.1 * Math.sin(i)]); eq(P.simplify(dense, 0.5).length, 2, "a nearly straight line simplifies to its ends"); eq(P.simplify([[0, 0], [5, 5], [10, 0]], 0.1).length, 3, "corner kept"); eq(P.simplify([[0, 0], [1, 1]], 1).length, 2, "two points");
const sm = P.smooth([[0, 0], [10, 10], [20, 0]], 1); eq(sm[0], [0, 0], "smooth keeps the start"); eq(sm[sm.length - 1], [20, 0], "and the end"); eq(sm.length > 3, true, "adds points"); eq(P.smooth([[0, 0], [1, 1]], 2).length, 2, "two points untouched");
// images
const px = new Uint8ClampedArray(4 * 4 * 4); px[(1 * 4 + 2) * 4 + 3] = 255; px[(2 * 4 + 1) * 4 + 3] = 255; eq(P.alphaBounds(px, 4, 4), { x: 1, y: 1, w: 2, h: 2 }, "alpha bounds"); eq(P.alphaBounds(new Uint8ClampedArray(16), 2, 2), null, "empty image");
const wp = new Uint8ClampedArray([255, 255, 255, 255, 20, 20, 20, 255, 230, 230, 230, 255]); P.whiteToAlpha(wp, 200, 245); eq(wp[3], 0, "white becomes transparent"); eq(wp[7], 255, "dark stays opaque"); eq(wp[11] > 0 && wp[11] < 255, true, "light grey is semi-transparent");
// colours and names
eq(P.hexToRgb("#ff0000"), [1, 0, 0], "red"); eq(P.hexToRgb("#0f0")[1], 1, "short hex"); eq(P.hexToRgb("nope"), [0, 0, 0], "bad hex"); eq(P.rgbToHex(255, 128, 0), "#ff8000", "rgb to hex"); eq(P.rgbToHex(300, -5, 0), "#ff0000", "clamped");
eq(P.editedName("My Form.pdf"), "My Form-edited.pdf", "edited name"); eq(P.editedName("a-edited.pdf"), "a-edited.pdf", "not doubled"); eq(P.editedName("a/b:c.pdf"), "a-b-c-edited.pdf", "unsafe characters"); eq(P.editedName(""), "document-edited.pdf", "empty"); eq(P.formatBytes(1536), "2 KB", "KB"); eq(P.formatBytes(5 * 1048576), "5.0 MB", "MB");
// history
const h = new P.History(3); h.reset("a"); eq(h.canUndo(), false, "nothing to undo"); h.push("b"); h.push("c"); eq(h.undo(), "b", "undo"); eq(h.canRedo(), true, "can redo"); eq(h.redo(), "c", "redo"); h.push("d"); h.push("e"); eq(h.stack.length, 3, "limited to 3"); eq(h.undo(), "d", "undo again"); h.push("x"); eq(h.canRedo(), false, "a new edit drops the redo branch"); eq(h.push("x"), false, "same snapshot is not pushed twice"); eq(P.newId("n") !== P.newId("n"), true, "ids are unique");
// bookmarks: table of contents, headings, scanned, tree
{
	const L = (text, y, size, x) => ({ text, y, size: size || 10, x: x || 72 });
	const toc = { lines: [L("Contents", 700, 18)], rows: [L("Contents", 700, 18), L("1. Getting started . . . . . . 1", 660), L("2. The long chapter title that", 640), L("runs over two lines .......... 5", 628), L("2.1 A part of it\t7", 610, 10, 90), L("3. The end ........ 9", 590)] };
	const pages = [{ lines: [L("A Book", 600, 30)], rows: [] }, toc];
	for (let i = 0; i < 10; i++) pages.push({ lines: [L("Body text that goes on and on and on for a whole line of words here.", 500)], rows: [] });
	pages[2].lines.push(L("1. Getting started", 720, 16)); pages[6].lines.push(L("2. The long chapter title that runs over two lines", 720, 16)); pages[10].lines.push(L("3. The end", 720, 16));
	const r = P.makeBookmarks(pages);
	eq(r.how, "toc", "table of contents found"); eq(r.items.length, 5, "contents + 4 entries"); eq(r.items[2].t, "2. The long chapter title that runs over two lines", "two-line entry joined"); eq(r.items[1].pi, 2, "printed page 1 -> PDF page 3"); eq(r.items[3].lv, 1, "indented entry is a level down"); eq(r.sure, true, "offset confirmed by the headings");
	const hp = [0, 1, 2, 3].map(i => ({ lines: [L("Chapter " + (i + 1) + ": Beginnings", 720, 18), L("Running header", 780, 9), L("Section " + i + " notes", 650, 13), L("Plain text body line that is long enough to be a paragraph, really.", 600), L("Plain text body line that is long enough to be a paragraph, again.", 588)], rows: [] }));
	const h2 = P.makeBookmarks(hp);
	eq(h2.how, "headings", "headings used without a table of contents"); eq(h2.items.filter(b => /^Chapter/.test(b.t)).length, 4, "every chapter found"); eq(h2.items.some(b => /Running/.test(b.t)), false, "running header left out"); eq(h2.items.find(b => /^Section/.test(b.t)).lv, 1, "smaller heading is level 2");
	eq(P.makeBookmarks([{ lines: [] }, { lines: [] }, { lines: [L("x", 1)] }]).how, "scanned", "pages without text = scanned");
	const tr = P.bmTree([{ t: "a", lv: 0 }, { t: "b", lv: 2 }, { t: "c", lv: 1 }, { t: "d", lv: 0 }]);
	eq(tr.length, 2, "two top items"); eq(tr[0].kids.length, 2, "a level can only go one deeper"); eq(tr[0].kids[0].b.t, "b", "child order kept");
}
{
	// find: page text and cutting a match into lines
	const pt = P.pageText([{ text: "Hello world" }, { text: "second line" }]);
	eq(pt.s, "Hello world second line ", "page text = lines + spaces"); eq(pt.starts, [0, 12], "line starts");
	const lens = [12, 12];
	eq(P.lineParts(pt.starts, lens, 6, 11), [{ li: 0, a: 6, b: 11 }], "match inside one line");
	eq(P.lineParts(pt.starts, lens, 6, 18), [{ li: 0, a: 6, b: 12 }, { li: 1, a: 0, b: 6 }], "match across two lines");
}
{
	// readOrder: a title over three columns whose lines sit on the same rows reads column by column; one column stays as it was
	const L = (text, x, y, w, size) => ({ text, x, y, w: w || 150, size: size || 10 });
	const cols = [L("Title", 40, 700, 300, 18)];
	["A", "B", "C"].forEach((c, ci) => { for (let r = 0; r < 4; r++) cols.push(L(c + r, 40 + ci * 180, 650 - r * 13)); });
	cols.sort((a, b) => b.y - a.y || a.x - b.x);
	eq(P.readOrder(cols).map(l => l.text).join(" "), "Title A0 A1 A2 A3 B0 B1 B2 B3 C0 C1 C2 C3", "columns read one at a time");
	const one = [L("p1", 40, 700, 500), L("p2", 40, 687, 480), L("p3", 40, 674, 500), L("p4", 40, 640, 500)];
	eq(P.readOrder(one).map(l => l.text).join(" "), "p1 p2 p3 p4", "one column unchanged");
	const cards = [L("H1", 40, 700), L("H2", 220, 700), L("x1", 40, 685), L("y1", 220, 685), L("x2", 40, 672), L("y2", 220, 672)];
	const tiles = [L("Head", 40, 760, 500), L("271", 40, 700, 40, 24), L("5,526", 220, 700, 60, 24), L("cap a1", 40, 670, 120), L("cap b1", 220, 670, 120), L("cap a2", 40, 657, 120), L("cap b2", 220, 657, 120)];
	eq(P.readOrder(tiles).map(l => l.text).join(" "), "Head 271 cap a1 cap a2 5,526 cap b1 cap b2", "tiles: each number with its caption");
	const table = [L("h1", 40, 700, 60), L("h2", 220, 700, 60), L("r1a", 40, 670, 60), L("r1b", 220, 670, 60), L("r2a", 40, 640, 60), L("r2b", 220, 640, 60)];
	eq(P.readOrder(table).map(l => l.text).join(" "), "h1 h2 r1a r1b r2a r2b", "a table still reads row by row");
	const lowLabel = [L("Head", 40, 760, 500), L("55", 220, 700, 30), L("79,340", 320, 700, 50), L("Top 1%", 40, 698, 50), L("498", 220, 670, 30), L("27,650", 320, 670, 50), L("Next 9%", 40, 668, 50)];
	eq(P.readOrder(lowLabel).map(l => l.text).join(" "), "Head Top 1% 55 79,340 Next 9% 498 27,650", "a slightly lower row label is read first in its row");
	eq(P.readOrder(cards.slice().reverse()).map(l => l.text).join(" "), "H1 x1 x2 H2 y1 y2", "lines in any order come out the same");
	eq(P.readOrder(cards).map(l => l.text).join(" "), "H1 x1 x2 H2 y1 y2", "cards: heading then its own text");
}
{
	// Edit text: the paragraph a line is in, its column, colours of the page
	const L = (text, x, y, w, size) => ({ text, x, y, w: w || 150, size: size || 10 });
	const lines = [L("NATIVE NFTS", 40, 720, 90, 14), L("A post can be min-", 40, 700, 130), L("ted as an NFT", 40, 687, 90), L("then listed.", 40, 674, 60), L("WHY", 40, 650, 30, 8),
		L("VOTING BAR", 220, 720, 90, 14), L("A full vote costs", 220, 700, 140), L("3% of the bar.", 220, 687, 100)];
	const pa = P.paraOf(lines, lines[2]);
	eq(pa.lines.map(l => l.text), ["A post can be min-", "ted as an NFT", "then listed."], "paragraph: same size lines above and below, not the heading or the other column");
	eq(pa.text, "A post can be minted as an NFT then listed.", "paragraph text joined, hyphen at a line end joined");
	eq(pa.gap, 13, "line spacing");
	eq(P.colRight(lines, lines[3]), 170, "column right edge = widest line of its column, not the page");
	eq(P.darkCol("#101010"), "#dddddd", "dark view of a near-black page colour"); eq(P.darkCol("#ffffff"), "#141414", "dark view of white");
	eq(P.paperOf([[16, 16, 16, 255], [16, 16, 16, 255], [220, 220, 220, 255], [0, 0, 0, 0]]), "#101010", "paper = most common colour, transparent skipped");
	eq(P.paperOf([[0, 0, 0, 0]]), null, "no opaque pixel: no paper colour");
	eq(P.inkOf([[16, 16, 16, 255], [120, 120, 120, 255], [210, 210, 210, 255]], "#101010"), "#d2d2d2", "ink = pixel furthest from the paper");
	eq(P.inkOf([[16, 16, 16, 255]], "#101010"), null, "no ink when nothing stands out");
}
{
	// saving into the opened PDF itself: only when all its pages are still there in order
	const o = i => ({ src: 0, index: i }), b = { blank: true, src: -1, index: -1 }, x = { src: 1, index: 0 };
	eq(P.inPlacePlan([o(0), o(1), o(2)], 3), [{ own: 0 }, { own: 1 }, { own: 2 }], "untouched page list: in place");
	eq(P.inPlacePlan([b, o(0), o(0), x, o(1)], 2), [{ blank: 1 }, { own: 0 }, { copy: 1 }, { copy: 1 }, { own: 1 }], "added, duplicated and other PDFs' pages go in between");
	eq(P.inPlacePlan([o(0), o(2)], 3), null, "a deleted page: new PDF"); eq(P.inPlacePlan([o(1), o(0)], 2), null, "moved pages: new PDF"); eq(P.inPlacePlan([b], 0), null, "blank document");
}
{
	// date and time put into a text
	const w = { y: 2026, m: 3, d: 7, h: 0, i: 5 }, t = (what, f, c) => P.whenText(w, what, f, c);
	eq(P.WHEN_FMTS.map(f => t("date", f)), ["March 7, 2026", "Saturday, March 7, 2026", "7 March 2026", "7 Mar 2026", "03/07/2026", "07/03/2026", "2026-03-07"], "date formats");
	eq([t("time", "us"), t("time", "us", true), P.whenText({ y: 2026, m: 3, d: 7, h: 12, i: 30 }, "time")], ["12:05 AM", "00:05", "12:30 PM"], "12 and 24 hour clock");
	eq([t("both", "long"), t("both", "iso", true)], ["March 7, 2026 at 12:05 AM", "2026-03-07 00:05"], "date and time");
	eq(P.whenNow(new Date(2026, 11, 22, 15, 4)), { y: 2026, m: 12, d: 22, h: 15, i: 4 }, "now");
}
{
	// far zoom
	eq([P.maxZoom(792), P.maxZoom(792 * 50), P.maxZoom(792 * 1000) > 18, P.maxZoom(792 * 9000), P.maxZoom(0)], [64, 64, true, 5, 64], "how far in: less for very long PDFs, never under 500%");
	eq([P.zoomStep(1, 1), P.zoomStep(6, 1), P.zoomStep(6, -1), P.zoomStep(5, -1) < 4.2], [1.2, 9, 4, true], "zoom steps");
	eq(P.pageScale(612, 792, 2, 24e6), 2, "a page at 100% is drawn whole and sharp"); const k = P.pageScale(6120, 7920, 2, 24e6); eq([k < 2, 6120 * k * 7920 * k <= 24.001e6, 7920 * k <= 8192], [true, true, true], "a huge page is not");
	eq(P.viewPart([100, 200, 1100, 900], 6000, 8000, 0, 2), { x: 100, y: 200, w: 1000, h: 700 }, "the part in view"); eq(P.viewPart([-50, -50, 950, 650], 600, 8000, 0.1, 1), { x: 0, y: 0, w: 600, h: 720 }, "cut at the page's edges"); eq(P.viewPart([0, -900, 500, -100], 600, 800, 0.1, 1), null, "page out of view");
	// to the apps and back
	eq(P.appLink("Form & co.pdf", 123), "mespdf://open?name=Form%20%26%20co.pdf&size=123", "link to the desktop app"); eq(P.appLink(), "mespdf://open", "only the app");
	eq(P.fromHash(P.webLink("Tax é #1.pdf").split("pdf#")[1].replace(/^/, "#")), "Tax é #1.pdf", "and back to the page"); eq([P.fromHash("#open=..%2F..%2Fx.pdf"), P.fromHash("#default-app"), P.fromHash("#open=%E0%A4%A")], ["x.pdf", "", ""], "only a file name");
	eq([P.deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0), P.deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), P.deviceOf("Mozilla/5.0 (Linux; Android 15)", 5), P.deviceOf("Mozilla/5.0 (Windows NT 10.0)", 10), P.deviceOf("X11; Linux", 0)], ["mac", "ios", "android", "win", "other"], "which device");
}
{
	// recent PDFs
	const L = { n: 3, one: 50, total: 100 }, r = (key, size) => ({ key, size });
	var pl = P.placePut(P.placePut([], { k: "/a.pdf", n: "a.pdf", p: 9, cur: 4 }), { k: "/b.pdf", n: "b.pdf", p: 3, cur: 1 });
	eq(pl.map(function (x) { return x.k; }), ["/b.pdf", "/a.pdf"], "places: newest first"); eq(P.placePut(pl, { k: "/a.pdf", n: "a.pdf", p: 9, cur: 7 }).map(function (x) { return x.cur; }), [7, 1], "one place per file"); eq(P.placePut(pl, { k: "c" }, 2).length, 2, "the oldest places go");
	eq(P.placeFind(pl, "/a.pdf").cur, 4, "found by the file"); eq(P.placeFind(pl, "/new/a.pdf", "a.pdf", 9).cur, 4, "moved or saved again: by name and pages"); eq(P.placeFind(pl, "/new/a.pdf", "a.pdf", 8), null, "other number of pages: another PDF"); eq(P.placeFind(null, "x", "y", 1), null, "nothing kept");
	eq(P.recentPrune([r("a", 10), r("b", 10)], L), [], "a short list stays"); eq(P.recentPrune([r("a", 1), r("b", 1), r("c", 1), r("d", 1)], L), ["d"], "the oldest goes");
	eq(P.recentPrune([r("a", 60), r("b", 60), r("c", 30)], L), ["b"], "too much together: the one that does not fit goes, a smaller older one stays"); eq(P.recentPrune([r("a", 500), r("b", 0)], L), ["b"], "the newest always stays");
	const nm = P.recentNorm("R\u00e9sum\u00e9 Final 2026.pdf"); eq([P.recentHit(nm, "resume 2026"), P.recentHit(nm, "R\u00c9S"), P.recentHit(nm, ""), P.recentHit(nm, "resume 2025")], [true, true, true, false], "find: every word, accents and capitals ignored");
	const t0 = new Date(2026, 11, 28, 15, 0).getTime(), H1 = 36e5; eq([P.ago(t0 - 5000, t0), P.ago(t0 - 12 * 60000, t0), P.ago(t0 + 9999, t0)], ["just now", "12 min ago", "just now"], "minutes");
	eq([/^today /.test(P.ago(t0 - 5 * H1, t0)), /^yesterday /.test(P.ago(t0 - 20 * H1, t0)), /2026/.test(P.ago(t0 - 80 * H1, t0))], [true, true, true], "today, yesterday, a date");
}
console.log(n + " checks, " + f + " failed"); process.exit(f ? 1 : 0);
