/* node tool_apps_src/app-screenshots-tests.js */
"use strict";
var S = require("./app-screenshots/lib.js"), n = 0, bad = 0;
function ok(c, msg) { n++; if (!c) { bad++; console.log("FAIL:", msg); } }
function near(a, b, e, msg) { ok(Math.abs(a - b) <= (e || 1e-6), msg + " (" + a + " vs " + b + ")"); }

/* fake text measure: 0.55 em per character, bold 0.6 em */
var measureAt = function (t, px, bold) { return String(t).length * px * (bold ? 0.6 : 0.55); };
var opts = { frame: "iphone", measureAt: measureAt };

/* sizes */
ok(S.sizeById("ios69").w === 1320 && S.sizeById("ios69").h === 2868, "6.9 inch size");
ok(S.sizeById("ios65").w === 1284 && S.sizeById("ios65").h === 2778, "6.5 inch size");
ok(S.sizeById("ipad13").w === 2064 && S.sizeById("ipad13").h === 2752, "iPad 13 size");
ok(S.sizeById("feature").w === 1024 && S.sizeById("feature").h === 500, "feature graphic");
ok(S.sizeById("play").h / S.sizeById("play").w <= 2, "Play phone ratio at most 2:1");
ok(S.sizeById("nope").id === "ios69", "unknown size falls back");

/* colour */
ok(S.rgbToHex(S.hexToRgb("#3B6FD8")) === "#3b6fd8", "hex round trip");
ok(S.hexToRgb("#abc").join() === "170,187,204", "3-digit hex");
ok(S.hexToRgb("zz") === null, "bad hex");
var hsl = S.rgbToHsl([255, 0, 0]); near(hsl[0], 0, 1e-9, "red hue"); near(hsl[1], 1, 1e-9, "red sat");
var back = S.hslToRgb(210, 0.6, 0.5); var h2 = S.rgbToHsl(back); near(h2[0], 210, 0.01, "hsl round trip hue");
near(S.contrast("#000000", "#ffffff"), 21, 0.01, "black on white = 21");
ok(S.readableOn("#ffffff") === "#111827" && S.readableOn("#111827") === "#ffffff", "readable text colour");

/* brand colour from pixels: mostly white with a magenta header */
function pixels(list) { var a = new Uint8ClampedArray(list.reduce(function (s, x) { return s + x[1]; }, 0) * 4), i = 0; list.forEach(function (x) { for (var k = 0; k < x[1]; k++) { a[i++] = x[0][0]; a[i++] = x[0][1]; a[i++] = x[0][2]; a[i++] = 255; } }); return a; }
var brand = S.pickBrand(pixels([[[255, 255, 255], 8000], [[179, 82, 157], 900], [[40, 40, 40], 600], [[30, 160, 60], 200]]));
var bh = S.rgbToHsl(S.hexToRgb(brand))[0];
ok(Math.abs(bh - S.rgbToHsl([179, 82, 157])[0]) < 8, "brand = the magenta (" + brand + ")");
ok(S.pickBrand(pixels([[[255, 255, 255], 5000], [[20, 20, 20], 5000]]), "#123456") === "#123456", "grey picture -> fallback");

/* palettes are readable */
["#b3529d", "#3b6fd8", "#f5c518", "#0d7c66", "#111111", "#ffffff"].forEach(function (b) {
	[false, true].forEach(function (dark) {
		var P = S.palette(b, dark);
		ok(S.contrast(P.head, P.bg1) >= 4.5, "headline readable " + b + (dark ? " dark" : " light") + " " + S.contrast(P.head, P.bg1).toFixed(2));
		ok(S.contrast(P.head, P.bg2) >= 3, "headline readable on bg2 " + b + (dark ? " dark" : ""));
		ok(S.contrast(P.pill, P.pillText) >= 4.5, "pill readable " + b + (dark ? " dark" : "") + " " + S.contrast(P.pill, P.pillText).toFixed(2));
		ok(dark ? S.lum(P.bg1) < 0.1 : S.lum(P.bg1) > 0.6, "background lightness " + b + (dark ? " dark" : ""));
	});
});
ok(JSON.stringify(S.blobs(3, 100, 200)) === JSON.stringify(S.blobs(3, 100, 200)), "blobs are seeded");

/* text */
var lines = S.wrap("See where you land on the chart", 200, function (t) { return t.length * 10; });
ok(lines.every(function (l) { return l.length * 10 <= 200 || l.indexOf(" ") < 0; }), "wrap keeps lines inside");
ok(lines.join(" ") === "See where you land on the chart", "wrap keeps every word");
ok(S.wrap("a\nb", 1000, function (t) { return t.length; }).length === 2, "new lines kept");
var f = S.fitText("A very long headline that will not fit on three lines at this size at all", 300, 60, 3, function (t, px) { return t.length * px * 0.6; });
ok(f.lines.length <= 3 || f.size <= 60 * 0.55 + 1e-9, "fitText shrinks to fit");
ok(f.size < 60, "fitText made it smaller");
var f2 = S.fitText("Short", 1000, 60, 3, function (t, px) { return t.length * px * 0.6; });
ok(f2.size === 60 && f2.lines.length === 1, "short text keeps its size");

/* frames */
["iphone", "android", "tablet", "none"].forEach(function (k) {
	var g = S.frameGeom(k, 1000, 2.17);
	near(g.sw + 2 * g.bez, 1000, 1e-6, k + " width adds up");
	near(g.sh / g.sw, 2.17, 1e-9, k + " screen keeps the screenshot's shape");
	near(g.h, g.sh + 2 * g.bez, 1e-6, k + " height adds up");
	var fw = S.fitFrame(k, 2.17, 900, 1500), g2 = S.frameGeom(k, fw, 2.17);
	ok(g2.w <= 900 + 1e-6 && g2.h <= 1500 + 1e-6, k + " fitFrame fits");
	ok(Math.abs(g2.w - 900) < 1e-6 || Math.abs(g2.h - 1500) < 1e-6, k + " fitFrame touches one side");
});

/* layouts stay sensible on every size */
var heads = ["MES BMI Calculator", "See where you land", "Read it your way, bigger text and dark mode for night owls"];
S.SIZES.forEach(function (size) {
	S.LAYOUTS.forEach(function (L) {
		heads.forEach(function (head, hi) {
			var s = { head: head, sub: hi ? "Gauge, range, and gap" : "", layout: L[0], aspect: 2.17 };
			var out = S.layout(s, size, opts);
			var c = out.cap, tag = size.id + " " + L[0] + " #" + hi;
			ok(c.x >= 0 && c.x + c.w <= size.w + 0.5, tag + " caption inside width");
			ok(c.y >= 0 && c.bottom <= size.h, tag + " caption inside height");
			ok(c.head.lines.length <= 3, tag + " headline at most 3 lines");
			c.head.lines.forEach(function (l) { ok(measureAt(l, c.head.size, true) <= c.w + 0.5 || l.indexOf(" ") < 0, tag + " headline line fits"); });
			if (c.sub) ok(c.sub.x >= c.x - 0.5 && c.sub.x + c.sub.w <= c.x + c.w + 0.5, tag + " pill inside the caption");
			ok(out.phones.length >= 1, tag + " has a phone");
			out.phones.forEach(function (p) {
				var b = S.rotBounds(p);
				ok(b.y >= c.bottom - 1 || L[0] === "bottom" || out.kind === "wide", tag + " phone below the caption");
				if (L[0] === "bottom" && out.kind !== "wide") ok(p.y + p.h <= c.y + 1, tag + " phone above the caption");
				ok(p.w > size.w * 0.2, tag + " phone not tiny");
				if (!p.spill && out.kind !== "wide" && L[0] !== "two" && L[0] !== "tilt") ok(b.x >= -1 && b.x + b.w <= size.w + 1, tag + " phone inside the width");
			});
		});
	});
});

/* tilted phones may run off the edge on purpose, but stay mostly on the slide */
S.SIZES.forEach(function (size) { var t = S.layout({ head: "x", layout: "tilt", aspect: 2.17 }, size, opts); var b = S.rotBounds(t.phones[0]); ok(b.x > -size.w * 0.12 && b.x + b.w < size.w * 1.12, size.id + " tilt mostly on the slide"); });

/* panorama: the phone spills into the next slide at the same place */
var size = S.sizeById("ios69"), slides = [{ head: "One", layout: "pano", aspect: 2.17 }, { head: "Two", layout: "top", aspect: 2.17 }];
var A = S.slideLayout(slides, 0, size, opts), B = S.slideLayout(slides, 1, size, opts);
var pa = A.phones[0], pb = B.phones.filter(function (p) { return p.from === 0; })[0];
ok(pa.spill && pa.x < size.w && pa.x + pa.w > size.w, "pano phone crosses the right edge");
ok(pb && Math.abs(pb.x - (pa.x - size.w)) < 1e-6 && pb.y === pa.y, "next slide draws the other half");
var own = B.phones.filter(function (p) { return p.from == null; })[0];
ok(own.x >= pb.x + pb.w - 1, "next slide's own phone moves out of the way");
ok(B.cap.x >= pb.x + pb.w, "next slide's caption moves out of the way");
var lone = S.slideLayout([{ head: "Last", layout: "pano", aspect: 2.17 }], 0, size, opts);
ok(lone.phones[0].x + lone.phones[0].w <= size.w, "a pano last slide keeps its phone on the slide");

near(S.screenAspect(2, true) - S.screenAspect(2, false), S.SB, 1e-12, "status bar adds its height");
ok(S.normalize({ style: { statusBar: 1 } }).style.statusBar === true, "status bar flag");

/* project */
var p = S.normalize({ name: "BMI", slides: [{ head: "Hi", layout: "weird", frame: "x", color: "#ff0000", aspect: 99 }], sizes: ["ios69", "bogus"], style: { headScale: 9, bg: "?" } });
ok(p.slides[0].layout === "top" && p.slides[0].frame === "" && p.slides[0].color === "#ff0000", "slide cleaned");
ok(p.slides[0].aspect === 5, "aspect clamped");
ok(p.sizes.join() === "ios69", "unknown sizes dropped");
ok(p.style.headScale === 1.6 && p.style.bg === "grad", "style cleaned");
ok(S.normalize(null).sizes.length > 0, "empty project");
ok(S.normalize({ slides: new Array(40).fill({}) }).slides.length === 20, "max 20 slides");
ok(S.fileName(0, { head: "See where you land!" }, size) === "01-see-where-you-land-1320x2868.png", "file name");
ok(S.folderName(size) === "app-store-iphone-6-9-1320x2868", "folder name " + S.folderName(size));
ok(S.folderName(S.sizeById("feature")) === "google-play-feature-graphic-1024x500", "feature folder " + S.folderName(S.sizeById("feature")));
ok(S.folderName(S.sizeById("play")) === "google-play-phone-1080x1920", "play folder");

console.log((bad ? "FAILED " + bad + " of " : "OK ") + n + " checks");
process.exit(bad ? 1 : 0);
