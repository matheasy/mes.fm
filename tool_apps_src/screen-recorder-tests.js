// node tool_apps_src/screen-recorder-tests.js  -- pure helpers of MES Screen Recorder
var R = require("./screen-recorder/lib.js"), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL", m); } }
function near(a, b, e) { return Math.abs(a - b) <= (e || 1e-6); }

// sizes
ok(R.outSize("1280x720").w === 1280 && R.outSize("1280x720").h === 720, "preset size");
var a = R.outSize("auto", { w: 5120, h: 2880 }); ok(a.w === 3840 && a.h === 2160, "auto caps at 3840: " + JSON.stringify(a));
a = R.outSize("auto", { w: 1441, h: 901 }); ok(a.w % 2 === 0 && a.h % 2 === 0 && Math.abs(a.w - 1441) <= 1, "auto even: " + JSON.stringify(a));
ok(R.outSize("auto", null).w === 1920, "auto without source");

// fit
var f = R.fit(1600, 900, { x: 0, y: 0, w: 1000, h: 1000 }, "contain"); ok(near(f.w, 1000) && near(f.h, 562.5) && near(f.y, 218.75), "contain");
f = R.fit(1600, 900, { x: 0, y: 0, w: 1000, h: 1000 }, "cover"); ok(near(f.h, 1000) && f.w > 1000 && f.x < 0, "cover");

// layouts
var srcs = [{ kind: "screen", w: 1920, h: 1080 }, { kind: "camera", w: 640, h: 480 }];
var L = R.layout(srcs, 1920, 1080, "pip");
ok(near(L[0].w, 1920) && near(L[0].h, 1080), "pip main fills");
ok(L[1].w === L[1].h && L[1].x + L[1].w <= 1920 && L[1].y + L[1].h <= 1080 && L[1].x > 960, "pip camera square bottom right " + JSON.stringify(L[1]));
var many = []; for (var i = 0; i < 8; i++) many.push({ kind: i ? "camera" : "screen", w: 640, h: 480 });
L = R.layout(many, 1920, 1080, "pip"); ok(L.every(function (r) { return r.x >= 0 && r.x + r.w <= 1920 + 1e-6; }), "pip never runs off the edge");
L = R.layout(srcs.concat([{ kind: "screen", w: 1280, h: 720 }]), 1920, 1080, "side");
ok(L.length === 3 && L.every(function (r, k) { return r.x >= k * 640 - 1e-6 && r.x + r.w <= (k + 1) * 640 + 1e-6; }), "side: one per column");
L = R.layout(srcs, 1080, 1920, "side"); ok(L[1].y >= 960 - 1e-6, "side on upright picture stacks");
L = R.layout(many, 1920, 1080, "grid"); ok(L.every(function (r) { return r.x >= -1e-6 && r.y >= -1e-6 && r.x + r.w <= 1920 + 1e-6 && r.y + r.h <= 1080 + 1e-6; }), "grid inside");
L = R.layout([{ kind: "camera", w: 640, h: 480 }, { kind: "screen", w: 1920, h: 1080 }], 1920, 1080, "full"); ok(L[0].hide && !L[1].hide, "full shows the first screen");
ok(R.layout([], 100, 100, "pip").length === 0, "empty layout");

// hit / handles / move / resize / snap
var rs = [{ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 50, w: 20, h: 20 }, { x: 0, y: 0, w: 100, h: 100, hide: true }];
ok(R.hit(rs, 60, 60) === 1, "topmost visible"); ok(R.hit(rs, 10, 10) === 0, "lower"); ok(R.hit(rs, 300, 1) === -1, "none");
ok(R.handleAt({ x: 10, y: 10, w: 100, h: 50 }, 112, 58, 5) === "se", "se handle"); ok(R.handleAt({ x: 10, y: 10, w: 100, h: 50 }, 60, 30, 5) === null, "no handle");
var m = R.move({ x: 10, y: 10, w: 100, h: 50 }, -500, 0, 1000, 500, 24); ok(m.x === 24 - 100, "move keeps 24 px inside");
var r2 = R.resize({ x: 100, y: 100, w: 200, h: 100 }, "se", 100, 0); ok(near(r2.w, 300) && near(r2.h, 150) && r2.x === 100, "resize se keeps aspect");
r2 = R.resize({ x: 100, y: 100, w: 200, h: 100 }, "nw", 50, 0); ok(near(r2.w, 150) && near(r2.h, 75) && near(r2.x + r2.w, 300) && near(r2.y + r2.h, 200), "resize nw keeps opposite corner");
r2 = R.resize({ x: 0, y: 0, w: 200, h: 100 }, "se", -1000, 0); ok(r2.w >= 40 && r2.h >= 40 && near(r2.w / r2.h, 2), "min size keeps aspect");
r2 = R.resize({ x: 0, y: 0, w: 200, h: 100 }, "se", 10, 50, { free: true }); ok(near(r2.w, 210) && near(r2.h, 150), "free resize");
var sn = R.snap({ x: 6, y: 497, w: 100, h: 100 }, 1000, 600, 8); ok(sn.r.x === 0 && sn.r.y === 500 && sn.lines.length === 2, "snap to edges");
sn = R.snap({ x: 448, y: 200, w: 100, h: 100 }, 1000, 600, 8); ok(sn.r.x === 450, "snap to centre");

// crop
ok(R.cropFromDrag(0.5, 0.5, 0.505, 0.6) === null, "tiny crop = none");
var c = R.cropFromDrag(0.8, 0.9, 0.2, 1.4); ok(near(c.x, 0.2) && near(c.y, 0.9) && near(c.w, 0.6) && near(c.h, 0.1), "crop normalised + clamped");
var px = R.cropPx({ x: 0.25, y: 0.25, w: 0.333, h: 0.5 }, 1920, 1080); ok(px.w % 2 === 0 && px.h % 2 === 0 && px.x + px.w <= 1920 && px.y + px.h <= 1080, "crop px even inside");
ok(R.cropPx(null, 800, 600).w === 800, "no crop = whole");
var ce = R.cropEdit({ x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, "move", 0.5, 0); ok(near(ce.x, 0.6), "crop move clamps");
ce = R.cropEdit({ x: 0.5, y: 0.5, w: 0.4, h: 0.4 }, "nw", 0.6, 0); ok(ce.w >= 0.02 - 1e-9 && ce.x + ce.w <= 0.9 + 1e-9, "crop corner can't flip");

// timer with pauses
var T = new R.Timer(); T.start(1000); ok(T.elapsed(3000) === 2000, "timer runs"); T.pause(4000); ok(T.elapsed(9000) === 3000, "paused doesn't count");
T.resume(10000); ok(T.elapsed(11500) === 4500, "resumed"); ok(T.stop(12000) === 5000 && T.elapsed(99999) === 5000, "stop total");
T.pause(1); T.resume(2); ok(T.state === "idle", "pause/resume when idle do nothing");
ok(R.fmtTime(83500) === "1:23" && R.fmtTime(3723000) === "1:02:03" && R.fmtTime(-5) === "0:00" && R.fmtTime(9000) === "0:09", "fmtTime");

// formats
function sup(list) { return function (t) { return list.indexOf(t) >= 0; }; }
var p = R.pickType("mp4", true, sup(["video/webm;codecs=vp9,opus", "video/mp4"])); ok(p.type === "video/mp4" && p.ext === "mp4" && !p.fallback, "mp4 when supported");
p = R.pickType("mp4", true, sup(["video/webm;codecs=vp8,opus"])); ok(p.ext === "webm" && p.fallback, "fallback to webm");
p = R.pickType("webm", false, sup(["audio/webm;codecs=opus", "audio/mp4"])); ok(p.type === "audio/webm;codecs=opus", "audio webm");
p = R.pickType("mp4", false, sup(["audio/mp4"])); ok(p.ext === "m4a", "audio m4a");
ok(R.pickType("mp4", true, function () { return false; }) === null, "nothing supported");
ok(R.bitrate(1920, 1080, 30, 1) > 5e6 && R.bitrate(1920, 1080, 30, 1) < 8e6 && R.bitrate(100, 100, 30) === 1.5e6 && R.bitrate(7680, 4320, 60, 2) === 40e6, "bitrate range");

// names
var d = new Date(2026, 10, 20, 14, 5, 9); ok(R.fileName("Screen recording", d, "mp4") === "Screen recording 2026-11-20 at 14.05.09.mp4", "file name");
ok(R.unique("a.mp4", ["a.mp4", "a (2).mp4"]) === "a (3).mp4" && R.unique("b.mp4", ["a.mp4"]) === "b.mp4", "unique");

// meter / gain / caps
ok(R.meter(1) === 1 && R.meter(0) === 0 && near(R.meter(0.001), 0, 1e-9) && near(R.meter(0.1), 2 / 3), "meter");
ok(R.gain(100) === 1 && R.gain(250) === 2.5 && R.gain(-3) === 0, "gain");
var cp = R.caps({ userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/130", mediaDevices: { getDisplayMedia: 1, getUserMedia: 1 } }, { MediaRecorder: 1, showDirectoryPicker: 1 });
ok(cp.screen && cp.systemAudio && cp.tabAudio && cp.folder, "chrome windows caps");
cp = R.caps({ userAgent: "Mozilla/5.0 (Macintosh) Firefox/130", mediaDevices: { getDisplayMedia: 1, getUserMedia: 1 } }, { MediaRecorder: 1 });
ok(cp.screen && !cp.tabAudio && !cp.systemAudio && !cp.folder && cp.firefox, "firefox caps");
cp = R.caps({ userAgent: "Mozilla/5.0 (iPhone) Safari/605", mediaDevices: { getUserMedia: 1 } }, { MediaRecorder: 1 });
ok(!cp.screen && cp.cam && cp.mobile, "phone: camera only");

// regions (part of the screen)
var SW = 5120, SH = 2880;
var pr = R.presetRect(SW, SH, 1920, 1080); ok(pr.w === 1920 && pr.h === 1080 && pr.x === 1600 && pr.y === 900, "1080p centred on 5K " + JSON.stringify(pr));
pr = R.presetRect(1440, 900, 1920, 1080); ok(pr.w === 1440 && pr.h === 810 && pr.y === 45, "1080p shrinks on a small screen " + JSON.stringify(pr));
pr = R.presetRect(1920, 1080, 1080, 1920); ok(pr.h === 1080 && near(pr.w / pr.h, 9 / 16, 0.01) && pr.w % 2 === 0, "vertical fits by height " + JSON.stringify(pr));
pr = R.presetRect(SW, SH, 1920, 1080, 0, 0); ok(pr.x === 0 && pr.y === 0, "preset near a corner stays inside");
ok(R.regionRatio("1080") === 16 / 9 && R.regionRatio("custom") === 0 && R.regionRatio("full") === 0, "ratios");
var rg = { x: 1000, y: 1000, w: 1920, h: 1080 };
var e = R.regionEdit(rg, "move", -5000, 99999, SW, SH, 16 / 9); ok(e.x === 0 && e.y === SH - 1080 && e.w === 1920, "move clamps inside");
e = R.regionEdit(rg, "se", 320, 0, SW, SH, 16 / 9); ok(near(e.w, 2240) && near(e.h, 1260) && e.x === 1000 && e.y === 1000, "se keeps shape " + JSON.stringify(e));
e = R.regionEdit(rg, "nw", -320, 0, SW, SH, 16 / 9); ok(near(e.x + e.w, 2920) && near(e.y + e.h, 2080) && near(e.w / e.h, 16 / 9), "nw keeps the opposite corner");
e = R.regionEdit(rg, "se", 99999, 99999, SW, SH, 16 / 9); ok(e.x + e.w <= SW + 1e-6 && e.y + e.h <= SH + 1e-6 && near(e.w / e.h, 16 / 9), "se capped at the edge, same shape " + JSON.stringify(e));
e = R.regionEdit(rg, "e", 400, 0, SW, SH, 16 / 9); ok(near(e.w, 2320) && near(e.y + e.h / 2, 1540) && near(e.w / e.h, 16 / 9), "edge grows about the middle");
e = R.regionEdit(rg, "n", 0, -100, SW, SH, 0); ok(e.y === 900 && e.h === 1180 && e.w === 1920, "free edge");
e = R.regionEdit(rg, "w", 99999, 0, SW, SH, 0, 32); ok(e.w === 32, "free min size");
e = R.regionEdit(rg, "se", -99999, -99999, SW, SH, 16 / 9, 32); ok(e.h >= 32 - 1e-6 && near(e.w / e.h, 16 / 9), "locked min size keeps shape");
e = R.regionFromDrag(500, 500, 100, 100, SW, SH, 0); ok(e.x === 100 && e.y === 100 && e.w === 400 && e.h === 400, "drag up-left");
e = R.regionFromDrag(100, 100, 600, 150, SW, SH, 16 / 9); ok(near(e.w / e.h, 16 / 9) && near(e.w, 500) && e.x === 100, "drag with locked shape");
var rr2 = R.regionRound({ x: 10.4, y: -3, w: 1919.6, h: 1081 }, SW, SH); ok(rr2.w === 1920 && rr2.h % 2 === 0 && rr2.y === 0 && rr2.x === 10, "round " + JSON.stringify(rr2));
var cr = R.regionToCrop(pr = { x: 1600, y: 900, w: 1920, h: 1080 }, SW, SH), back = R.cropToRegion(cr, SW, SH);
ok(back.x === 1600 && back.y === 900 && back.w === 1920 && back.h === 1080, "region <-> crop exact " + JSON.stringify(back));
ok(R.regionToCrop({ x: 0, y: 0, w: SW, h: SH }, SW, SH) === null, "whole = no crop");
[[3456, 2234], [2560, 1440], [3840, 2160], [1512, 982]].forEach(function (s) {
	var p = R.presetRect(s[0], s[1], 1280, 720), b = R.cropToRegion(R.regionToCrop(p, s[0], s[1]), s[0], s[1]);
	ok(b.w === p.w && b.h === p.h, "crop round trip keeps the size on " + s.join("x"));
});
var pt0 = R.toSrc(150, 75, { left: 100, top: 50, width: 512, height: 288 }, SW, SH); ok(near(pt0.x, 500) && near(pt0.y, 250), "preview -> capture px");
ok(R.toSrc(-50, 9999, { left: 100, top: 50, width: 512, height: 288 }, SW, SH).y === SH, "toSrc clamps");
var sv = { p: "1080", r: { x: 1600, y: 900, w: 1920, h: 1080 }, sw: SW, sh: SH };
var rf = R.regionFor(sv, SW, SH); ok(rf.x === 1600 && rf.w === 1920, "same screen = same box");
rf = R.regionFor(sv, 2560, 1440); ok(rf.w === 1920 && rf.h === 1080 && near(rf.x + rf.w / 2, 1280, 2), "other screen: preset kept, same place " + JSON.stringify(rf));
rf = R.regionFor({ p: "custom", r: { x: 0, y: 0, w: 2560, h: 1440 }, sw: SW, sh: SH }, 2560, 1440); ok(rf.w === 1280 && rf.h === 720, "custom scales");
ok(R.regionFor({ p: "full", r: {}, sw: 1, sh: 1 }, SW, SH) === null && R.regionFor(null, SW, SH) === null, "full / nothing = whole");
ok(R.regionMatch({ x: 0, y: 0, w: 1280, h: 720 }, SW, SH) === "720" && R.regionMatch({ x: 0, y: 0, w: 1000, h: 720 }, SW, SH) === "custom" && R.regionMatch(null, SW, SH) === "full", "match preset");

// key names on a Mac
ok(R.keyName("p", "pc") === "P" && R.keyName("Cmd+Shift+F5", "pc") === "Windows+Shift+F5" && R.keyName("Ctrl+Alt+Cmd+p", "pc") === "Windows+Ctrl+Alt+P" && R.keyName("Alt+p", "mac") === "Option+P" && R.keyName("Cmd+p", "") === "Cmd+P" && R.keyName("Space", "pc") === "Space", "key names");
console.log(n - bad + "/" + n + " passed"); if (bad) process.exit(1);
