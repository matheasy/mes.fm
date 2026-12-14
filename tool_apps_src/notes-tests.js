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
console.log((n - bad) + "/" + n + " passed"); if (bad) process.exit(1);
