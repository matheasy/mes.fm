/* node tool_apps_src/music-app-tests.js : the phone app's own metronome (music-app/beat-plan.js, native/BeatCore.java and .swift).
   The page's clock (MESMetro.next) is the truth; the plan and both phone engines must give the same clicks. Needs javac and swiftc (skipped when missing). */
"use strict";
var fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process"), T = require("./metronome/lib.js"), APP = path.join(__dirname, "..", "music-app"), B = require(path.join(APP, "beat-plan.js"));
var bad = 0, n = 0; function ok(c, t, x) { n++; if (!c) { bad++; console.log("FAIL " + t, x === undefined ? "" : JSON.stringify(x).slice(0, 600)); } }
var seed = 7; function rnd(k) { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % k; }
function pick(a) { return a[rnd(a.length)]; }
function settings() {
	var sig = pick(T.SIGS).id, big = T.canBig(sig) && rnd(2), acc = T.accents(sig, big); if (rnd(3) === 0) acc = acc.map(function () { return rnd(4); });
	var L = { bpm: 20 + rnd(2810) / 10, accents: acc, sub: pick(T.SUBS).id, swing: 50 + rnd(26), poly: rnd(3) ? 0 : 2 + rnd(8), countIn: !rnd(3) };
	if (!rnd(3)) L.train = { from: 60 + rnd(60), to: 60 + rnd(180), step: 1 + rnd(30), every: 1 + rnd(4) }; if (!rnd(3)) L.gap = { play: 1 + rnd(3), hush: 1 + rnd(3) }; return L;
}
/* the page's own way: clicks until `far`; a change of settings takes effect after the last click given out before `at` + the head start */
function session(changes, total, end) {
	var L = changes[0].L, cur = T.make(0.12, L), given = -1, truth = [], plans = [{ at: 0, plan: B.make(T, cur, L, end, given) }], i;
	for (i = 1; i <= changes.length; i++) {
		var far = i < changes.length ? changes[i].at + 0.25 : total, g = 0, since = i > 1 ? changes[i - 1].at : -1;   // a much faster tempo can put clicks into the past: page and phone leave those out
		while (++g < 1e6) { var snap = JSON.stringify(cur), e = T.next(cur, L); if (e.t > far) { cur = JSON.parse(snap); break; } given = e.t; if (e.lv && !e.hush && e.t >= Math.floor(since * 100) / 100 - 0.004 && !(end && e.t >= end)) truth.push([Math.max(e.t, Math.floor(since * 100) / 100), B.PART[T.part(e)]]); }
		if (i < changes.length) { L = changes[i].L; plans.push({ at: changes[i].at, plan: B.make(T, cur, L, end, given) }); }
	}
	return { truth: truth.filter(function (x) { return x[0] < total; }), plans: plans };
}
function text(s, total) { return s.plans.map(function (p) { var q = p.plan; return "add " + p.at + " " + q.from + " " + q.end + " " + q.segs.length + "\n" + q.segs.map(function (g) { return ["seg", g.t, g.len, g.bars, g.play, g.hush, g.bar0, g.ev.length].concat(g.ev.map(function (e) { return e[0] + " " + e[1]; })).join(" "); }).join("\n"); }).join("\n") + "\nrun " + total + "\n"; }

/* 1. one plan, read by walk() */
var k, L, s, w, e, i, off;
for (k = 0; k < 400; k++) {
	L = settings(); s = session([{ L: L }], 90); w = B.walk(s.plans[0].plan); off = 0;
	for (i = 0; i < s.truth.length; i++) { e = w.next(); if (!e || Math.abs(e.t - s.truth[i][0]) > 1e-6 || e.part !== s.truth[i][1]) { off = [i, e, s.truth[i]]; break; } }
	ok(!off, "plan = page", [L, off]);
}
/* 2. both phone engines, with changes while it plays */
var dir = fs.mkdtempSync(path.join(os.tmpdir(), "beat-")), runs = [];
function has(c) { return !cp.spawnSync("which", [c]).status; }
function jdk() { if (process.env.JAVA_HOME) return process.env.JAVA_HOME + "/bin/"; var a = "/Applications/Android Studio.app/Contents/jbr/Contents/Home/bin/"; return fs.existsSync(a + "javac") ? a : has("javac") ? "" : null; }
var J = jdk(); if (J !== null) { var jb = cp.spawnSync(J + "javac", ["-d", dir, APP + "/native/BeatCore.java", APP + "/tests/Run.java"], { encoding: "utf8" }); ok(!jb.status, "BeatCore.java builds", jb.stderr); runs.push(["Java", J + "java", ["-cp", dir, "Run"]]); } else console.log("note: no javac, the Java engine was not tested");
if (has("swiftc")) { var sb = cp.spawnSync("swiftc", ["-O", "-o", dir + "/beat", APP + "/native/BeatCore.swift", APP + "/tests/main.swift"], { encoding: "utf8" }); ok(!sb.status, "BeatCore.swift builds", sb.stderr); runs.push(["Swift", dir + "/beat", []]); } else console.log("note: no swiftc, the Swift engine was not tested");
/* four engines at a time: jobs are collected first and run at the end */
var jobs = [];
function engine(s, total, check) { runs.forEach(function (r) { jobs.push(function (done) { var f = path.join(dir, "plan" + jobs.made++ + ".txt"); fs.writeFileSync(f, text(s, total)); cp.execFile(r[1], r[2].concat(f), { maxBuffer: 1 << 28 }, function (e, out, err) { check(r[0], String(out).trim().split("\n"), String(err)); done(); }); }); }); } jobs.made = 0;
function play(s, total, name) {
	/* clicks that fall on the same moment (or, by rounding, one sample apart) add up in the sound */
	function join(l) { return l.reduce(function (a, x) { var z = a[a.length - 1]; if (z && x[0] - z[0] <= 1) z[1] += x[1]; else a.push(x.slice()); return a; }, []); }
	var want = {}; s.truth.forEach(function (x) { var q = Math.round(x[0] * 48000); want[q] = (want[q] || 0) + 10 * (x[1] + 1); }); var W = join(Object.keys(want).map(function (q) { return [+q, want[q]]; }).sort(function (a, b) { return a[0] - b[0]; }));
	engine(s, total, function (who, l, err) {
		var over = l.pop(), got = join(l.filter(Boolean).map(function (x) { return x.split(" ").map(Number); })), wrong = null;
		if (got.length !== W.length) { var G = {}; got.forEach(function (x) { G[x[0]] = G[x[0] + 1] = G[x[0] - 1] = 1; }); wrong = ["count", got.length, W.length, "missing", W.filter(function (x) { return !G[x[0]]; }).slice(0, 5)]; }
		for (var i = 0; i < W.length && !wrong; i++) if (Math.abs(got[i][0] - W[i][0]) > 1 || Math.abs(got[i][1] - W[i][1]) > 1) wrong = [i, got[i], W[i]];
		ok(!wrong, who + ": " + name, [wrong, err]); if (name === "stops by itself") ok(over === "over true", who + " says it is over", over);
	});
}
for (k = 0; k < 40; k++) { var ch = [{ at: 0, L: settings() }], t = 0; for (i = 0; i < 6; i++) { t += 0.4 + rnd(900) / 100; L = rnd(2) ? Object.assign({}, ch[ch.length - 1].L, { bpm: 20 + rnd(2810) / 10, train: undefined }) : settings(); L.countIn = ch[0].L.countIn; ch.push({ at: Math.round(t * 1000) / 1000, L: L }); } play(session(ch, 60), 60, "changes while it plays " + k); }
L = { bpm: 133.7, accents: [3, 1, 1], sub: "3", swing: 50, poly: 0 }; play(session([{ L: L }], 5400), 5400, "an hour and a half without drift"); play(session([{ L: L }], 80, 60), 80, "stops by itself");
/* 3. a plan that comes too late does not play the past in one burst */
s = { truth: [], plans: [{ at: 0, plan: { from: -1, end: 0, segs: [{ t: 0, len: 1, bars: 0, ev: [], play: 0, hush: 0, bar0: 0 }] } }, { at: 20, plan: B.make(T, T.make(0.12, L), L, 0, 0) }] }; engine(s, 25, function (who, l) { ok(l.length - 1 > 5 && l.length - 1 < 40 && +l[0].split(" ")[0] >= 20 * 48000 - 1, who + ": a late plan starts in the middle", l.length); });
(function next(running) {
	var left = jobs.length, busy = 0; if (!left) end();
	(function fill() { while (busy < 4 && jobs.length) { busy++; jobs.shift()(function () { busy--; if (!--left) end(); else fill(); }); } })();
})();
function end() { fs.rmSync(dir, { recursive: true, force: true }); console.log(bad ? bad + " of " + n + " failed" : "all " + n + " passed"); process.exit(bad ? 1 : 0); }
