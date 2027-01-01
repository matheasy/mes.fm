/* node tool_apps_src/notes-tests.js */
"use strict";
var N = require("./notes/lib.js"), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + " got " + JSON.stringify(a) + " want " + JSON.stringify(b)); }
function near(a, b, e, m) { ok(Math.abs(a - b) <= (e || 1e-6), m + " got " + a + " want " + b); }

// library
var L = N.normalize(null); ok(L.books.length === 1 && L.secs.length === 1 && L.secs[0].book === L.books[0].id, "empty library");
var L2 = N.normalize({ books: [], secs: [{ id: "s1", book: "gone" }], pages: [{ id: "p1", sec: "nope", lv: 7 }] });
ok(L2.secs[0].book === L2.books[0].id, "orphan section moved"); ok(L2.pages[0].sec === "s1" && L2.pages[0].lv === 2, "orphan page + lv clamp");
var pg = [{ id: "a", o: 1, c: 1 }, { id: "b", o: 2, c: 1 }, { id: "c", o: 3, c: 1 }];
N.reorder(pg, "c", 0, 5); eq(pg.slice().sort(function (x, y) { return x.o - y.o; }).map(function (x) { return x.id; }), ["c", "a", "b"], "reorder");
eq(N.withSubpages([{ id: "a", lv: 0 }, { id: "b", lv: 1 }, { id: "c", lv: 2 }, { id: "d", lv: 1 }, { id: "e", lv: 0 }], "b").map(function (x) { return x.id; }), ["b", "c"], "subpages");

// page
var P = N.normPage({ blocks: [{ t: "text", html: "<b>Hi</b> there<br>world", x: 10, y: 20, w: 100 }, { t: "evil" }], ink: [{ p: [0, 0, 0.5, 10, 0, 0.5, 20, 0, 9], s: 2 }] });
ok(P.blocks.length === 1 && P.ink.length === 1 && P.ink[0].p[8] === 1, "normPage");
eq(N.htmlText(P.blocks[0].html), "Hi there\nworld", "htmlText");
var B = N.strokeBox(P.ink[0]); near(B.x, -2, 1e-9, "box x"); near(B.w, 24, 1e-9, "box w");
near(N.strokeDist(P.ink[0], 5, 3), 3, 1e-9, "stroke dist");
eq(N.eraseHits(P.ink, 15, 2.5, 2), [P.ink[0].id], "erase hit"); eq(N.eraseHits(P.ink, 15, 30, 2), [], "erase miss");
var bd = N.bounds(P, {}); ok(bd.w === 110 && bd.h >= 60, "bounds");
var sel = N.lassoPick(P, [-5, -5, 30, -5, 30, 5, -5, 5], {}); eq(sel.ink.length, 1, "lasso ink"); eq(sel.blocks.length, 0, "lasso no block");
eq(N.turnPts([10, 0, .5, 0, 0, 1], 0, 0, 90), [0, 10, .5, 0, 0, 1], "turn: a quarter to the right"); eq(N.turnPts(N.turnPts([3, 7, 1], 2, 2, -90), 2, 2, 90), [3, 7, 1], "turn: there and back");
eq([44, 46.9, 30.4, 179, -179, 270, 1].map(function (d) { return N.turnSnap(d); }), [44, 47, 30, 179, -179, -90, 1], "turn: every single degree, held nowhere"); eq([N.turnSnap(20, 15), N.turnSnap(-52, 15)], [15, -45], "turn: Shift = steps of 15");
{ const px = (v, n) => Array(n).fill([v, v, v, 255]).flat(), A = N.turnedBox(10, 20, 100, 40, 0, 60, 40, true), B = N.turnedBox(10, 20, 100, 40, Math.PI / 2, 60, 40, true), D = N.turnedBox(50, 30, 20, 10, 0, 60, 35, false);
	eq([N.isLight(px(255, 9).concat(px(0, 4))), N.isLight(px(30, 9).concat(px(255, 4))), N.isLight([])], [true, false, true], "a picture is light when most of it is"); eq([A.q, A.x, A.y, A.w, A.h], [[10, 20, 110, 20, 110, 60, 10, 60], 10, 20, 100, 40], "a picture's corners"); eq([B.x, B.y, B.w, B.h], [40, -10, 40, 100], "a turned picture's space");
	eq([N.lightAt([A], 12, 22), N.lightAt([A], 9, 22), N.lightAt([B], 12, 22), N.lightAt([B], 60, -5), N.lightAt([A, D], 60, 35), N.lightAt([A, D], 20, 35), N.lightAt([], 1, 1)], [true, false, false, true, false, true, false], "which points lie on a light picture"); }
eq(N.blockBox({ x: 0, y: 0, w: 100, h: 20, r: 90 }, 20), { x: 40, y: -40, w: 20, h: 100 }, "turn: the space a turned box takes"); eq(N.blockBox({ x: 5, y: 6, w: 100 }, 20), { x: 5, y: 6, w: 100, h: 20 }, "not turned: as it is");
N.moveItems(P, sel, 5, 5); eq(P.ink[0].p.slice(0, 2), [5, 5], "move");
eq(N.thin([0, 0, 1, 0.1, 0, 1, 0.2, 0, 1, 5, 0, 1, 6, 0, 1], 2), [0, 0, 1, 5, 0, 1, 6, 0, 1], "thin");
ok(N.widthAt(2, 0, true) === 2 && N.widthAt(2, 1, true) === 3 && N.widthAt(2, 1, false) === 2, "width");
var S = N.search({ pages: [{ id: "p", title: "Partial Derivatives" }, { id: "q", title: "Other" }] }, { q: "the chain rule for partial derivatives" }, "partial deriv");
eq(S.map(function (x) { return x.id; }), ["p", "q"], "search order");
ok(N.dateText(new Date(2026, 11, 6, 11, 19).getTime()).time === "11:19 AM", "date text");

// embeds
eq(N.embedFor("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s").src, "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&start=65", "youtube");
eq(N.embedFor("youtu.be/dQw4w9WgXcQ").kind, "youtube", "youtu.be");
eq(N.embedFor("https://youtube.com/shorts/dQw4w9WgXcQ").kind, "youtube", "shorts");
eq(N.embedFor("https://vimeo.com/123456789/abcdef1234").src, "https://player.vimeo.com/video/123456789?h=abcdef1234", "vimeo");
eq(N.embedFor("https://odysee.com/@mestruth:9/video:a?r=1").src, "https://odysee.com/$/embed/@mestruth:9/video:a", "odysee");
eq(N.embedFor("https://3speak.tv/watch?v=mes/abc").kind, "link", "3speak = link card");
eq(N.embedFor("javascript:alert(1)"), null, "no js links");

// multipart + InkML
var mp = "--b1\r\nContent-Type: text/html\r\n\r\n<html>x</html>\r\n--b1\r\nContent-Type: application/inkml+xml\r\n\r\n<ink/>\r\n--b1--";
var parts = N.parseMultipart(mp, 'multipart/mixed; boundary="b1"'); eq(parts.map(function (p) { return p.type; }), ["text/html", "application/inkml+xml"], "multipart types"); eq(parts[0].body, "<html>x</html>", "multipart body");
var ink = '<inkml:ink xmlns:inkml="http://www.w3.org/2003/InkML"><inkml:definitions><inkml:context xml:id="ctx0"><inkml:inkSource xml:id="s"><inkml:traceFormat><inkml:channel name="X" type="integer" max="32767" units="himetric"/><inkml:channel name="Y" type="integer" max="32767" units="himetric"/><inkml:channel name="F" type="integer" max="32767" units="dev"/></inkml:traceFormat></inkml:inkSource></inkml:context>' +
	'<inkml:brush xml:id="br0"><inkml:brushProperty name="width" value="0.05291" units="cm"/><inkml:brushProperty name="color" value="#FF0000"/></inkml:brush>' +
	'<inkml:brush xml:id="br1"><inkml:brushProperty name="width" value="0.3" units="cm"/><inkml:brushProperty name="color" value="#FFFF00"/><inkml:brushProperty name="transparency" value="128"/></inkml:brush></inkml:definitions>' +
	'<inkml:trace contextRef="#ctx0" brushRef="#br0">2540 2540 16383, \'2540\'0\'0, 0 0 0</inkml:trace><inkml:trace contextRef="#ctx0" brushRef="#br1">2540 5080 32767, \'0\'0\'0, "10"0"0, 0 0 0</inkml:trace></inkml:ink>';
var st = N.parseInkML(ink); eq(st.length, 2, "two traces");
eq(st[0].p.slice(0, 6), [96, 96, 0.5, 192, 96, 0.5], "first difference");
near(st[0].p[6], 192, 0.01, "first diff persists");
ok(st[0].c === "#ff0000" && st[0].k === "pen" && Math.abs(st[0].s - 2) < 0.01, "brush width/colour");
ok(st[1].k === "hl", "transparent brush = highlighter");
near(st[1].p[6], (2540 + 10) * 96 / 2540, 0.05, "second difference 1"); near(st[1].p[9], (2540 + 20) * 96 / 2540, 0.05, "second difference 2");
eq(N.absPos("position:absolute;left:48px;top:120px;width:624px"), { x: 48, y: 120, w: 624, h: null }, "absPos");

// merge
var a = N.normalize({ books: [{ id: "b", u: 1 }], secs: [{ id: "s", book: "b", u: 1 }], pages: [{ id: "p", sec: "s", title: "old", u: 1 }, { id: "x", sec: "s", u: 5 }], tomb: {} });
var b2 = N.normalize({ books: [{ id: "b", u: 1 }], secs: [{ id: "s", book: "b", u: 1 }], pages: [{ id: "p", sec: "s", title: "new", u: 3 }, { id: "y", sec: "s", u: 2 }], tomb: { x: 4 } });
var M = N.merge(a, b2, { p: { u: 1, blocks: [] }, x: { u: 5 } }, { p: { u: 3, blocks: [1] }, y: { u: 2 } });
eq(M.lib.pages.map(function (p) { return p.id + ":" + p.title; }).sort(), ["p:new", "x:", "y:"], "merge pages (x edited after delete stays)");
eq(M.pages.p.blocks, [1], "newer page content wins");
var M2 = N.merge(a, N.normalize({ books: a.books, secs: a.secs, pages: [], tomb: { p: 9 } }), {}, {}); ok(!N.find(M2.lib.pages, "p"), "tomb wins over older edit");
var bk = N.readBackup(JSON.stringify(N.backup(a, { p: { u: 1, blocks: [{ t: "img", key: "k1" }] } }))); eq(N.blobKeys(bk.pages), ["k1"], "backup + blob keys");
eq(N.blobKeys({ p: { blocks: [{ t: "img", key: "k1", okey: "o1", ekey: "e1" }, { t: "text", html: '<img data-key="k2" data-okey="o2" data-ekey="e2">' }] } }), ["k1", "o1", "e1", "k2", "o2", "e2"], "the original and the edits of a picture go with the notes");
{ const q = N.normPage({ id: "p", blocks: [{ id: "a", t: "img", x: 1, y: 2, w: 30, h: 20, key: "k", okey: "o", ekey: "e", r: -30 }] }).blocks[0]; eq([q.r, q.okey, q.ekey], [-30, "o", "e"], "a turned box stays turned, an edited picture keeps its original"); }
// table of contents
var TP = { blocks: [
	{ id: "c", t: "text", x: 50, y: 400, html: "<div>plain words here</div>" },
	{ id: "a", t: "text", x: 300, y: 100, html: "<h1>Chain rule</h1><div>x</div><h2>Example &amp; proof</h2>" },
	{ id: "i", t: "img", x: 40, y: 105, name: "graph.png" },
	{ id: "m", t: "math", x: 50, y: 600, tex: "\\int x\\,dx" }] };
var T1 = N.tocItems(TP);
eq(T1.map(function (x) { return x.id + x.n + ":" + x.t; }), ["a0:Chain rule", "a1:Example & proof"], "toc headings only when headings exist");
eq(T1.map(function (x) { return x.lv; }), [1, 2], "toc levels");
var T2 = N.tocItems(TP, true);
eq(T2.map(function (x) { return x.id; }), ["i", "a", "a", "c", "m"], "toc all, same row = left first");
eq(T2[3].t, "plain words here", "toc first line of a text box");
var T3 = N.tocItems({ blocks: [{ id: "z", t: "text", x: 0, y: 0, html: "only text" }] });
eq(T3.length === 1 && T3[0].lv === 4, true, "toc with no headings lists the boxes");
eq(N.tocItems(null), [], "toc empty page");

// auto-calculate (OneNote-style "=" then space), with the MES Calculator's safe evaluator
var MC = require("./calculator/lib.js"), ac = function (l) { var r = N.autoCalc(l, MC.evaluate, MC.fmt); return r ? r.text : null; };
eq(ac("4*5+sqrt(9) + sin(pi*3) ="), "23", "autocalc owner's example");
eq(ac("4*5="), "20", "autocalc no spaces"); eq(ac("2^10 ="), "1024", "power"); eq(ac("5! ="), "120", "factorial");
eq(ac("ln(e)+log(100) ="), "3", "ln log"); eq(ac("abs(-3)*round(2.6)="), "9", "abs round"); eq(ac("cos(pi) ="), "-1", "radians");
eq(ac("10% of 50 ="), "5", "percent of"); eq(ac("0.1+0.2="), "0.3", "float noise"); eq(ac("6÷3×2 ="), "4", "÷ ×");
eq(ac("Total: 4*5 ="), "20", "after a label"); eq(ac("Rent is 1200*12 ="), "14400", "after words"); eq(ac("sqrt(16) ="), "4", "function alone");
eq(ac("4*5 = "), "20", "trailing space (Enter)"); eq(ac("x ="), null, "a letter"); eq(ac("Year 2026 ="), null, "bare number");
eq(ac("a == b ="), null, "== text"); eq(ac("1/0 ="), null, "divide by zero"); eq(ac("hello world ="), null, "words");
eq(ac("x <="), null, "<="); eq(ac("no equals"), null, "no ="); eq(ac("e-mail ="), null, "e-mail");
eq(N.calcInsert("4*5=", "20"), "20", "insert no space"); eq(N.calcInsert("4*5 =", "20"), " 20", "insert copies space");
eq(N.calcInsert("4*5 = ", "20"), "20", "insert after typed space");
/* ---------- joining two copies, trash, versions, ink that moves with the text ---------- */
(function () {
	var D = 864e5, T = Date.now(), J = function (o) { return JSON.parse(JSON.stringify(o)); };
	function lib() { return N.normalize({ books: [{ id: "b", name: "Math", u: 1, c: 1 }], secs: [{ id: "s", book: "b", name: "Limits", color: "#111", u: 1, c: 1, o: 1 }, { id: "s2", book: "b", name: "Other", u: 1, c: 1, o: 2 }], pages: [{ id: "p1", sec: "s", title: "One", o: 1, u: 10, c: 1 }, { id: "p2", sec: "s", title: "Two", o: 2, u: 10, c: 1 }], tomb: {} }); }
	var A = lib(), B = lib(), ref = N.find(A.pages, "p1");
	ok(N.mergeInto(A, B) === false, "same libraries: nothing changed"); ok(N.sig(A) === N.sig(B), "same sig");
	N.find(B.pages, "p1").title = "One!"; N.find(B.pages, "p1").u = 20; B.pages.push({ id: "p3", sec: "s", title: "Three", lv: 0, o: 3, c: 5, u: 5 }); N.find(A.pages, "p2").title = "Two!"; N.find(A.pages, "p2").u = 30;
	ok(N.mergeInto(A, B), "changed"); ok(N.find(A.pages, "p1") === ref && ref.title === "One!", "same object, new title"); ok(N.find(A.pages, "p2").title === "Two!" && N.find(A.pages, "p3"), "both kept");
	N.mergeInto(B, A); ok(N.sig(A) === N.sig(B), "converged"); B.pages.reverse(); ok(N.sig(A) === N.sig(B), "sig does not mind the order"); ok(N.mergeInto(A, B) === false && N.mergeInto(B, A) === false, "no ping-pong");
	// trash
	N.trashPages(A, A.pages.filter(function (p) { return p.id !== "p3"; }), "Section x", T); ok(A.pages.length === 1 && N.trashList(A).length === 2 && A.trash[0].sn === "Limits" && A.trash[0].bn === "Math", "into the trash");
	ok(N.wanted(A).p1 === 1, "trash content is kept"); N.mergeInto(B, A); ok(B.pages.length === 1 && N.trashList(B).length === 2 && N.sig(A) === N.sig(B), "the trash travels");
	A.secs = A.secs.filter(function (s) { return s.id !== "s"; }); A.tomb.s = T; A.pages.forEach(function (p) { p.sec = "s2"; });
	var back = N.trashRestore(A, ["p1"], T + 5); ok(back.length === 1 && N.find(A.secs, "s").name === "Limits" && N.find(A.pages, "p1").title === "One!", "back, with its section");
	N.mergeInto(B, A); ok(N.find(B.pages, "p1") && N.trashList(B).length === 1, "back on the other side too"); N.mergeInto(A, B); ok(N.find(A.pages, "p1"), "and stays back");
	eq(N.trashPurge(A, ["p2"], T + 9), ["p2"], "purge"); ok(!N.trashList(A).length && !N.wanted(A).p2, "gone"); N.mergeInto(B, A); N.mergeInto(A, B); ok(!N.trashList(A).length && !N.trashList(B).length, "a purge is not undone by the other copy");
	var C = lib(); N.trashPages(C, [C.pages[0]], "", T - 31 * D); N.trashPages(C, [C.pages[0]], "", T - 29 * D); eq(N.trashPurge(C, null, T), ["p1"], "after 30 days"); ok(N.daysLeft(T - 29 * D, T) === 1, "days left");
	var O = lib(); O.tomb.p1 = T; O.pages.shift(); var E = lib(); N.mergeInto(E, O); ok(N.trashList(E).length === 1 && E.trash[0].sn === "Limits", "deleted by an older copy of the app: still in the trash");
	ok(N.normalize(J(A)).trash.length === A.trash.length, "trash survives saving"); var bk = N.backup(E, { p1: { u: 1 }, p2: { u: 1 }, junk: { u: 1 } }); eq(Object.keys(bk.pages).sort(), ["p1", "p2"], "the file holds pages + trash only");
	eq(Object.keys(N.readBackup(bk, function (id) { return id === "p2"; }).pages), ["p2"], "read only what is wanted");
	// one page in two tabs
	function st(id, y) { return { id: id, k: "pen", c: "auto", s: 2, p: [10, y, 0.5, 60, y, 0.5] }; } function tx(id, y, h, html) { return { id: id, t: "text", x: 40, y: y, w: 600, html: html || "x" }; }
	var P0 = { id: "p", u: 1, bg: "none", blocks: [tx("t", 100), tx("u", 900)], ink: [st("a", 10), st("b", 20), st("c", 30)] }, g = N.pageSigs(P0), me = J(P0), th = J(P0);
	me.u = 5; me.ink.push(st("mine", 40)); me.ink = me.ink.filter(function (s) { return s.id !== "a"; }); me.blocks[0].html = "mine"; th.u = 6; th.ink.push(st("theirs", 50)); th.ink = th.ink.filter(function (s) { return s.id !== "b"; }); th.blocks[1].html = "theirs"; th.bg = "grid";
	var r = N.mergePage(g, me, th); eq(r.ink.map(function (s) { return s.id; }), ["c", "mine", "theirs"], "ink of both, erasures of both"); eq(r.blocks.map(function (b) { return b.html; }), ["mine", "theirs"], "each box from who changed it"); ok(r.bg === "grid" && r.mine, "paper; still to be saved");
	eq(r.took.sort(), ["theirs", "u"], "what to draw again"); eq(r.gone, ["b"], "what to take away"); ok(!N.mergePage(g, J(P0), th).mine, "nothing of mine: nothing to save");
	th.blocks[0].html = "both"; ok(N.mergePage(g, me, th).blocks[0].html === "both" && N.mergePage(g, me, th, true).blocks[0].html === "mine", "changed on both sides: newer, or mine when asked");
	ok(N.cleanHtml('a\u200B<img src="blob:x" data-key="k"><img src="blob:y">') === 'a<img data-key="k"><img src="blob:y">', "cleanHtml");
	// versions
	var vs = []; for (var i = 0; i < 400; i++) vs.push({ k: "v" + i, t: T - i * 36e5 / 2 }); vs[300].star = 1; var dr = N.thinVersions(vs, T), left = vs.filter(function (v) { return dr.indexOf(v.k) < 0; });
	ok(left.filter(function (v) { return T - v.t < D; }).length === 48 && left.length === 61 && left.some(function (v) { return v.star; }), "thinning"); ok(!N.thinVersions(left, T).length, "thinning is stable");
	ok(N.bigLoss({ blocks: [], ink: new Array(40) }, { blocks: [], ink: new Array(10) }) && !N.bigLoss({ blocks: [], ink: new Array(40) }, { blocks: [], ink: new Array(39) }), "big loss");
	// ink that follows: box at y 100, 400 tall, 20 px lines; a two-stroke drawing at 300-340, an underline at 160, another box beside with its own ink
	var F = { blocks: [tx("t", 100), { id: "side", t: "text", x: 700, y: 100, w: 200 }, { id: "pic", t: "img", x: 40, y: 420, w: 100, h: 50 }, { id: "low", t: "text", x: 40, y: 600, w: 300 }], ink: [st("d1", 300), st("d2", 305), { id: "d3", k: "pen", c: "auto", s: 2, p: [10, 300, 0.5, 10, 340, 0.5] }, st("line", 160), { id: "s1", k: "pen", c: "auto", s: 2, p: [750, 320, 0.5, 760, 320, 0.5] }, st("lowink", 610)] }, h = { t: 400, side: 400, low: 60 };
	F.ink[5].p[0] = 50;
	var m = N.followMoves(F, h, "t", 220, 220, 20); eq(m.ink, { lowink: 20, d1: 20, d3: 20, d2: 20 }, "Enter at 220: drawing and lower box's ink move"); eq(m.blocks, { low: 20, pic: 20 }, "picture and lower box move");
	eq(N.followMoves(F, h, "t", 310, 310, 20).ink.d1, 20, "a drawing moves as one"); ok(!N.followMoves(F, h, "t", 330, 330, 20).ink.d1, "most of it above the line: stays"); ok(!N.followMoves(F, h, "t", 220, 220, 0).n, "no change");
	var u = N.followMoves(F, h, "t", 360, 280, -80); ok(u.ink.d1 === -18 && u.blocks.pic === -80 && !u.ink.line, "lines around a drawing removed: it closes up to the text, the rest moves fully");
})();
ok([0.1, 2.2, 80, 300, 5000].map(function (v) { return N.normPage({ ink: [{ p: [0, 0, 0.5, 9, 9, 0.5], s: v }] }).ink[0].s; }).join() === "0.1,2.2,80,300,800", "very thin and very thick strokes are kept");
// key names on a Mac: Mac keyboard, or a PC keyboard plugged into it
eq([N.keyText("Bold (Ctrl+B)", ""), N.keyText("Bold (Ctrl+B)", "mac"), N.keyText("New page (Ctrl+Alt+N)", "pc"), N.keyText("New page (Ctrl+Alt+N)", "mac")], ["Bold (Ctrl+B)", "Bold (Cmd+B)", "New page (Windows+Alt+N)", "New page (Cmd+Option+N)"], "page shortcuts");
eq(["F4", "Cmd+K", "Ctrl+Alt+Shift+Cmd+P", "Ctrl+P"].map(function (k) { return N.keyName(k, "pc"); }), ["F4", "Windows+K", "Windows+Ctrl+Alt+Shift+P", "Ctrl+P"], "pressed keys, PC keyboard");
eq([N.keyName("Ctrl+Alt+P", "mac"), N.keyName("Cmd+K", "mac"), N.keyName("Cmd+K", ""), N.keyName("", "pc")], ["Ctrl+Option+P", "Cmd+K", "Cmd+K", ""], "pressed keys, Mac keyboard");
eq([N.laserAlpha(0, 2500), N.laserAlpha(1800, 2500), N.laserAlpha(2150, 2500), N.laserAlpha(2500, 2500), N.laserAlpha(375, 500)], [1, 1, 0.5, 0, 0.5], "laser line: stays, then fades");
console.log((n - bad) + "/" + n + " passed"); if (bad) process.exit(1);
