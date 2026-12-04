// node tool_apps_src/upscale-tests.js
"use strict";
var U = require("./upscale/lib.js"), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL " + m); } }
// sizes
var t = U.targetSize(500, 300, "scale", 4); ok(t.W === 2000 && t.H === 1200 && t.ok, "4x");
t = U.targetSize(500, 300, "width", 3840); ok(t.W === 3840 && t.H === 2304, "width target");
t = U.targetSize(5000, 5000, "scale", 4); ok(t.tooBig, "too big");
// plans
var p = U.plan(100, 50, 400, 200); ok(p.passes === 1 && p.steps.length === 1, "exact 4x one pass");
p = U.plan(100, 50, 200, 100); ok(p.passes === 1 && p.steps[1].type === "resize" && p.steps[1].w === 200, "2x = pass + resize down");
p = U.plan(100, 50, 800, 400); ok(p.passes === 2 && p.steps[1].w === 200 && p.steps[2].inW === 200 && p.steps.length === 3, "8x two passes, exact");
p = U.plan(100, 50, 768, 384); ok(p.passes === 2 && p.steps[1].w === 192 && p.steps.length === 3, "7.68x");
p = U.plan(100, 50, 50, 25); ok(p.passes === 0, "shrink = resize only");
// tiles cover every pixel exactly once (cores) and windows contain their cores
function cover(w, h, opt) {
	var tiles = U.tilePlan(w, h, opt), seen = new Uint8Array(w * h), good = true;
	tiles.forEach(function (q) {
		if (opt.fixed && (q.ww !== opt.fixed || q.wh !== opt.fixed)) good = false;
		var r = U.readRect(q, w, h); if (r.x < 0 || r.y < 0 || r.x + r.w > w || r.y + r.h > h || r.w < 1 || r.h < 1) good = false;
		if (q.cx < q.wx || q.cy < q.wy || q.cx + q.cw > q.wx + q.ww || q.cy + q.ch > q.wy + q.wh) good = false;
		if (q.cx + q.cw > r.x + r.w || q.cy + q.ch > r.y + r.h) good = false; // core must be real pixels
		for (var y = q.cy; y < q.cy + q.ch; y++) for (var x = q.cx; x < q.cx + q.cw; x++) seen[y * w + x]++;
	});
	for (var i = 0; i < seen.length; i++) if (seen[i] !== 1) good = false;
	return good;
}
[[1, 1], [37, 900], [256, 256], [500, 300], [1023, 77], [225, 225], [224, 449]].forEach(function (s) {
	ok(cover(s[0], s[1], { tile: 128, pad: 16 }), "dynamic cover " + s);
	ok(cover(s[0], s[1], { fixed: 256, pad: 16 }), "fixed cover " + s);
});
// context: interior tiles of a fixed plan have pad pixels around the core
var tl = U.tilePlan(1000, 1000, { fixed: 256, pad: 16 }); ok(tl[1].cx - tl[1].wx === 16, "fixed pad left"); ok(tl.length === Math.ceil(1000 / 224) * Math.ceil(1000 / 224), "fixed count");
// tensors
var rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 128, 255, 255]);
var f = U.toCHW(rgba, 2, 1, 3, 2); ok(f.length === 18 && f[0] === 1 && f[6] === 0 && Math.abs(f[7] - 128 / 255) < 1e-6 && f[2] === 0 && f[3] === 1, "toCHW + edge repeat");
var back = U.fromCHW(f, 3, 2); ok(back[0] === 255 && back[5] === 128 && back[6] === 255 && back[7] === 255, "fromCHW");
var cl = U.fromCHW(new Float32Array([-0.5, 2, 0.5]), 1, 1); ok(cl[0] === 0 && cl[1] === 255 && cl[2] === 128, "clamp");
// counts and names
ok(U.countTiles(256, 256, 1024, 1024, { tile: 256, pad: 16 }) === 1, "count 1");
ok(U.countTiles(100, 100, 800, 800, { tile: 256, pad: 16 }) === 2, "count 2 passes");
ok(U.outName("cat.photo.jpg", 4, "png", 0, 0, "scale") === "cat.photo-upscaled-4x.png", "name");
ok(U.outName("a.png", 7.68, "jpg", 3840, 2160, "width") === "a-upscaled-3840x2160.jpg", "name px");
ok(U.fmtFactor(2.5) === "2.5x", "factor");

// sharp text
var L = U.ocrLabels([{ text: "-35", confidence: 80, bbox: { x0: 20, y0: 10, x1: 60, y1: 34 } }, { text: "—", confidence: 90, bbox: { x0: 0, y0: 0, x1: 9, y1: 9 } },
	{ text: "35", confidence: 40, bbox: { x0: 100, y0: 10, x1: 140, y1: 34 } }, { text: "-35", confidence: 70, bbox: { x0: 21, y0: 11, x1: 59, y1: 33 } }, { text: "25", confidence: 91, bbox: { x0: 200, y0: 300, x1: 230, y1: 322 } }], { k: 2, w: 500, h: 400 });
ok(L.length === 2 && L[0].t === "-35" && L[0].x === 10 && L[0].h === 12 && L[1].t === "25" && L[0].id === 1, "ocrLabels: filters, dedupes, scales back");
ok(U.ocrLabels([{ text: "4−10", confidence: 99, bbox: { x0: 0, y0: 0, x1: 30, y1: 12 } }])[0].t === "4-10", "minus sign normalised");
(function () {   // a dark "letter" on a mid-grey band with a white line next to it: mask = the letter, erased back to grey, the line kept
	var w = 20, h = 12, d = new Uint8ClampedArray(w * h * 4);
	for (var i = 0; i < w * h; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 150; d[i * 4 + 3] = 255; }
	for (var y = 4; y < 8; y++) for (var x = 8; x < 12; x++) { var j = (y * w + x) * 4; d[j] = d[j + 1] = d[j + 2] = 20; }
	var r = U.inkMask(d, w, h, 6, 3, 8, 6);
	var cnt = 0; for (var q = 0; q < r.mask.length; q++) cnt += r.mask[q];
	ok(r.dark && cnt === 16 && r.color[0] === 20, "inkMask finds the 4x4 dark letter and its colour");
	U.inpaint(d, w, h, U.dilate(r.mask, w, h, 1));
	var worst = 0; for (var k = 0; k < w * h; k++) worst = Math.max(worst, Math.abs(d[k * 4] - 150));
	ok(worst < 1, "inpaint fills it from the background");
})();
ok(Math.round(U.fitSize({ w: 120, h: 70 }, { w: 30, h: 14 })) === 20, "fitSize by height");
ok(U.fitSize({ w: 400, h: 70 }, { w: 30, h: 14 }) < 20 * 0.8, "fitSize pulled down when far too wide");
var pt = U.placeText({ actualBoundingBoxLeft: 0, actualBoundingBoxRight: 20, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 0 }, { x: 0, y: 0, w: 40, h: 20 });
ok(pt.x === 10 && pt.y === 15, "placeText centres the ink");
(function () {   // two 10px "digits" side by side + a minus sign before them + a long line far below -> one word box with the minus
	var w = 80, h = 60, d = new Uint8ClampedArray(w * h * 4).fill(255);
	function dot(x, y) { var j = (y * w + x) * 4; d[j] = d[j + 1] = d[j + 2] = 0; }
	for (var y = 10; y < 20; y++) { dot(20, y); dot(26, y); dot(29, y); dot(35, y); } for (var x = 20; x <= 26; x++) { dot(x, 10); dot(x, 19); } for (x = 29; x <= 35; x++) { dot(x, 10); dot(x, 19); }
	for (x = 13; x <= 17; x++) dot(x, 15);
	for (x = 2; x < 78; x++) dot(x, 50);
	var bx = U.textBoxes(d, w, h, { minH: 6, maxH: 20 });
	ok(bx.length === 1 && bx[0].x === 13 && bx[0].w === 23 && bx[0].h === 10, "textBoxes: one word, minus joined, line ignored " + JSON.stringify(bx));
})();
(function () {
	var bb = function (i) { return { x0: i * 50, y0: 0, x1: i * 50 + 30, y1: 12 }; };
	var L = U.ocrLabels([{ text: "25.", confidence: 96 }, { text: "~25", confidence: 90 }, { text: "rd", confidence: 85 }, { text: "a5", confidence: 77 }, { text: "10", confidence: 90 }, { text: "Ocean", confidence: 80 }, { text: "AFRICA", confidence: 93 }].map(function (o, i) { o.bbox = bb(i); return o; }), { w: 1000, h: 500 });
	ok(L.map(function (l) { return l.t; }).join(" ") === "25 -25 10 AFRICA", "ocrLabels: cleans ends, drops scraps, number pictures keep only sure words: " + L.map(function (l) { return l.t; }).join(" "));
})();
(function () {
	var mkw = function (t, c, x, w, h) { return { text: t, confidence: c, bbox: { x0: x, y0: 100, x1: x + w, y1: 100 + h } }; };
	var L = U.ocrLabels([mkw("25", 96, 0, 20, 15), mkw("30", 94, 50, 20, 15), mkw("15", 92, 100, 20, 16), mkw("5", 95, 150, 9, 15), mkw("1", 88, 200, 5, 16), mkw("4", 88, 250, 6, 6), mkw("J", 92, 300, 8, 13), mkw("3", 70, 350, 8, 15)], { w: 1000, h: 500 });
	ok(L.map(function (l) { return l.t; }).join(" ") === "25 30 15 5", "number pictures: odd sizes, thin or unsure single digits dropped: " + L.map(function (l) { return l.t; }).join(" "));
})();
console.log(bad ? bad + " of " + n + " failed" : "all " + n + " passed"); process.exit(bad ? 1 : 0);
