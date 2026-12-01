// node tool_apps_src/hover-racer-tests.js : checks the tracks, the physics, the computer racers, ghosts and records of MES Hover Racer.
"use strict";
var H = require("./hover-racer/lib.js");
var fails = 0, n = 0;
function ok(c, msg) { n++; if (!c) { fails++; console.log("FAIL:", msg); } }
function near(a, b, tol, msg) { ok(Math.abs(a - b) <= tol, msg + " (" + a + " vs " + b + ")"); }
var V = H.vec;

/* tracks */
H.TRACKS.forEach(function (d) {
	var t = H.build(d);
	ok(t.L > 3000 && t.L < 7000, d.id + " length " + t.L.toFixed(0));
	ok(Math.abs(t.ds - 2) < 0.1, d.id + " sample spacing");
	var maxGap = 0, maxDU = 0, minDot = 1, bad = 0;
	for (var i = 0; i < t.N; i++) {
		var j = (i + 1) % t.N;
		var gap = Math.hypot(t.P[j * 3] - t.P[i * 3], t.P[j * 3 + 1] - t.P[i * 3 + 1], t.P[j * 3 + 2] - t.P[i * 3 + 2]);
		maxGap = Math.max(maxGap, gap);
		var u = [t.U[i * 3], t.U[i * 3 + 1], t.U[i * 3 + 2]], u2 = [t.U[j * 3], t.U[j * 3 + 1], t.U[j * 3 + 2]], T = [t.T[i * 3], t.T[i * 3 + 1], t.T[i * 3 + 2]], R = [t.R[i * 3], t.R[i * 3 + 1], t.R[i * 3 + 2]];
		maxDU = Math.max(maxDU, V.len(V.sub(u, u2)));
		if (Math.abs(V.dot(u, T)) > 1e-6 || Math.abs(V.len(u) - 1) > 1e-6 || V.len(V.sub(V.cross(T, u), R)) > 1e-6) bad++;
		minDot = Math.min(minDot, V.dot([t.T[j * 3], t.T[j * 3 + 1], t.T[j * 3 + 2]], T));
	}
	ok(maxGap < 2.3, d.id + " closed and evenly spaced (largest gap " + maxGap.toFixed(2) + ")");
	ok(maxDU < 0.11, d.id + " up vector turns smoothly, also across the start line (" + maxDU.toFixed(3) + ")");
	ok(bad === 0, d.id + " every frame is orthonormal");
	ok(minDot > 0.97, d.id + " no kinks (" + minDot.toFixed(4) + ")");
	// clearance: parts of the track that are far apart along it must not overlap in space
	var md = 1e9;
	for (i = 0; i < t.N; i += 2) for (var k = i + 1; k < t.N; k += 2) {
		var along = Math.min(k - i, t.N - (k - i)) * t.ds; if (along < 70) continue;
		md = Math.min(md, Math.hypot(t.P[i * 3] - t.P[k * 3], t.P[i * 3 + 1] - t.P[k * 3 + 1], t.P[i * 3 + 2] - t.P[k * 3 + 2]));
	}
	ok(md > t.width, d.id + " track never runs into itself (closest " + md.toFixed(1) + " m)");
	var maxK = 0; for (i = 0; i < t.N; i++) maxK = Math.max(maxK, Math.abs(t.kR[i]));
	ok(1 / maxK > 60, d.id + " no sideways bend tighter than 60 m (" + (1 / maxK).toFixed(0) + " m)");
	ok(t.pads.length >= 3, d.id + " has boost pads");
	t.pads.forEach(function (p) { ok(Math.abs(p.x) + p.w / 2 < t.width / 2, d.id + " pad inside the track"); });
	var fr = H.frame(t, t.L * 0.37);
	ok(Math.abs(V.len(fr.U) - 1) < 1e-9 && Math.abs(V.dot(fr.U, fr.T)) < 1e-9, d.id + " interpolated frame orthonormal");
	ok(H.build(d.id) === t, d.id + " cached");
});
// loops really go upside down
["orbit", "aurora"].forEach(function (id) {
	var t = H.build(id), minUy = 1; for (var i = 0; i < t.N; i++) minUy = Math.min(minUy, t.U[i * 3 + 1]);
	ok(minUy < -0.95, id + " has a loop where the track is upside down (" + minUy.toFixed(2) + ")");
});
// corkscrews roll the track over too
(function () { var t = H.build("coil"), minUy = 1; for (var i = 0; i < t.N; i++) minUy = Math.min(minUy, t.U[i * 3 + 1]); ok(minUy < -0.9, "coil corkscrew turns the track over"); })();
ok(H.track("nope").id === "mesa", "unknown track falls back to the first");

/* straight-line physics: top speed and boost */
(function () {
	var race = H.newRace({ track: "mesa", ship: "comet", mode: "trial", count: 0 }), me = race.me;
	me.inp.th = 1; var top = 0, t = 0;
	H.step(race, 1 / 120);
	for (var i = 0; i < 120 * 12; i++) { me.s = 100; me.x = 0; me.boost = 0; me.slip = 0; H.step(race, 1 / 120); top = me.v; t += 1 / 120; if (me.v > 0.98 * H.PHYS.VMAX && !me.t98) me.t98 = t; }
	near(H.kmh(top), 425, 6, "top speed about 425 km/h");
	ok(me.t98 > 4 && me.t98 < 11, "takes a few seconds to reach top speed (" + (me.t98 || 0).toFixed(1) + " s)");
	me.boost = H.PHYS.BOOST_T; for (i = 0; i < 100; i++) { me.s = 100; me.x = 0; me.boost = Math.max(me.boost, 0.5); H.step(race, 1 / 120); }
	ok(H.kmh(me.v) > 460, "a boost pad pushes past 460 km/h (" + H.kmh(me.v) + ")");
	me.inp.th = 0; me.inp.br = 1; for (i = 0; i < 120 * 6; i++) { me.s = 100; H.step(race, 1 / 120); }
	ok(me.v === 0, "the brake stops the ship and it never goes backwards");
})();
/* walls keep the ship on the track */
(function () {
	var race = H.newRace({ track: "mesa", ship: "comet", mode: "trial", count: 0 }), me = race.me; me.v = 100; me.inp.th = 1; me.inp.st = 1; me.inp.abR = 1;
	var maxX = 0, hits = 0;
	for (var i = 0; i < 120 * 6; i++) { H.step(race, 1 / 120); maxX = Math.max(maxX, Math.abs(me.x)); race.events.forEach(function (e) { if (e.e === "wall") hits++; }); }
	ok(maxX <= race.tr.width / 2, "never leaves the track (" + maxX.toFixed(2) + ")");
	ok(hits >= 1, "hitting the wall is reported");
	ok(me.v < 100, "hitting the wall costs speed");
})();
/* boost pad pick-up */
(function () {
	var race = H.newRace({ track: "mesa", ship: "comet", mode: "trial", count: 0 }), me = race.me, pd = race.tr.pads[1];
	me.s = pd.s - 30; me.x = pd.x; me.v = 80; me.inp.th = 1; var got = false;
	for (var i = 0; i < 120; i++) { H.step(race, 1 / 120); race.events.forEach(function (e) { if (e.e === "boost") got = true; }); me.x = pd.x; me.vx = 0; }
	ok(got && me.boost > 0, "driving over a pad starts a boost");
})();
/* computer racers finish every track at every level; Ace beats Easy */
var times = {};
H.TRACKS.forEach(function (d) {
	["easy", "ace"].forEach(function (lv) {
		var race = H.newRace({ track: d.id, ship: "comet", level: lv, rivals: 5, count: 0 });
		race.me.ai = true; race.me.lvl = H.LEVELS[lv]; race.me.skill = H.LEVELS[lv].skill;  // let the computer drive "you" too
		var walls = 0, steps = 0, lim = 120 * 60 * 4;
		while (race.finished < race.ships.length && steps < lim) { H.step(race, 1 / 120); steps++; walls += race.ships.reduce(function (a, s) { return a + (s.hit > 3 ? 1 : 0); }, 0); }
		ok(race.finished === race.ships.length, d.id + " " + lv + ": all six ships finish 3 laps (" + race.finished + ")");
		var best = Math.min.apply(null, race.ships.map(function (s) { return s.finishT || 1e9; }));
		times[d.id + lv] = best;
		var avg = d.def ? 0 : 0; void avg;
		var lapAvg = best / 3, vavg = race.tr.L / lapAvg * 3.6;
		ok(vavg > (lv === "ace" ? 300 : 250), d.id + " " + lv + ": average speed " + vavg.toFixed(0) + " km/h");
		ok(walls < 400, d.id + " " + lv + ": computer ships mostly stay off the walls (" + walls + " hard hits)");
		race.ships.forEach(function (s) { ok(s.laps.length === 3 && s.laps.every(function (x) { return x > 10 && x < 120; }), d.id + " " + lv + " " + s.name + " lap times sensible " + s.laps.map(H.fmt).join(" ")); });
		var places = race.ships.map(function (s) { return s.place; }).sort();
		ok(places.join() === "1,2,3,4,5,6", d.id + " " + lv + ": places 1-6");
	});
	ok(times[d.id + "ace"] < times[d.id + "easy"], d.id + ": Ace is faster than Easy (" + H.fmt(times[d.id + "ace"]) + " vs " + H.fmt(times[d.id + "easy"]) + ")");
});
console.log("winning race times:", Object.keys(times).map(function (k) { return k + " " + H.fmt(times[k]); }).join(", "));

/* lap timing: a ship crossing the line counts laps and the race ends after the last */
(function () {
	var race = H.newRace({ track: "mesa", ship: "hornet", mode: "race", rivals: 0, laps: 2, count: 0.5 });
	var me = race.me, evs = [];
	me.ai = true; me.lvl = H.LEVELS.hard; me.skill = 0.96;
	for (var i = 0; i < 120 * 200 && race.phase !== "done"; i++) { H.step(race, 1 / 120); evs = evs.concat(race.events.map(function (e) { return e.e; })); }
	ok(evs[0] === "go", "countdown ends with go");
	ok(evs.filter(function (e) { return e === "lap"; }).length === 2, "two laps reported");
	ok(evs.indexOf("finish") >= 0 && race.phase === "done", "finish reported");
	near(me.finishT, me.laps[0] + me.laps[1] + (me.laps.length ? (me.lapStart - me.laps[0] - me.laps[1]) : 0), 0.05, "finish time = start of lap 1 + lap times");
})();

/* ghosts */
(function () {
	var t = H.build("mesa"), g = { t: 3 * 20 * H.GHOST_DT, s: [], x: [] };
	for (var i = 0; i < 60; i++) { g.s.push((t.L - 50 + i * 4) % t.L); g.x.push(i * 0.1); }
	g.t = 60 * H.GHOST_DT;
	var a = H.ghostAt(t, g, 10.5 * H.GHOST_DT);
	near(a.x, 1.05, 1e-9, "ghost interpolates sideways");
	near(H.wrapD(t, a.s - (t.L - 50 + 42)), 0, 1e-6, "ghost interpolates across the start line");
	ok(H.ghostAt(t, g, 99).end, "ghost past its end says so");
	var p = H.packGhost({ t: 12.34567, s: [1.234, 2.345], x: [0.1234, 0.5678] });
	ok(p.t === 12.346 && p.s[1] === 2.3 && p.x[0] === 0.12, "ghost packing rounds");
	ok(!H.ghostOk(t, { t: 3, s: [1], x: [1] }), "short ghost refused");
	var gg = { t: 200 * H.GHOST_DT, s: [], x: [] }; for (i = 0; i < 200; i++) { gg.s.push(i); gg.x.push(0); }
	ok(H.ghostOk(t, gg), "good ghost accepted");
	gg.x[5] = 999; ok(!H.ghostOk(t, gg), "ghost off the track refused");
})();

/* records + formatting */
(function () {
	var l = []; [30, 12, 50, 12.5, 40, 1, 2, 3, 4, 5, 6, 7].forEach(function (t, i) { l = H.addBest(l, { t: t, d: i }); });
	ok(l.length === 10 && l[0].t === 1 && l[9].t === 30, "best list keeps the 10 fastest, sorted");
	ok(H.fmt(83.4567) === "1:23.457" && H.fmt(5.05) === "0:05.050" && H.fmt(NaN) === "--:--.---", "time format");
	ok(H.ordinal(1) === "1st" && H.ordinal(2) === "2nd" && H.ordinal(3) === "3rd" && H.ordinal(4) === "4th" && H.ordinal(11) === "11th" && H.ordinal(22) === "22nd", "ordinals");
	ok(H.kmh(118) === 425, "km/h");
	var t = H.build("coil"), m = H.mapPoints(t, 200, 120, 8), p = m.map(t.P[0], t.P[2]);
	ok(p[0] >= 0 && p[0] <= 200 && p[1] >= 0 && p[1] <= 120, "minimap points fit the box");
})();


/* ranked runs: stored tables, input codes, exact replay, tampering */
var fs = require("fs");
ok(fs.readFileSync(__dirname + "/hover-racer/lib.js", "utf8") === fs.readFileSync(__dirname + "/../mes.fm/api/_hover-lib.js", "utf8"), "mes.fm/api/_hover-lib.js is a byte-identical copy of lib.js (cp after editing)");
H.TRACKS.forEach(function (d) {
	var t = H.build(d.id), raw = H.buildRaw(d.id);
	ok(t.fixed, d.id + " uses its stored physics table (run make-tables.js --apply if this fails)");
	var md = 0; for (var i = 0; i < t.N; i++) md = Math.max(md, Math.abs(t.kR[i] - raw.kR[i]), Math.abs(t.ty[i] - raw.ty[i]));
	ok(md < 1e-5 && Math.abs(t.L - raw.L) < 1e-5, d.id + " stored table matches the built track (" + md + ")");
	ok(H.tableOf(raw) === H.TABLES[d.id], d.id + " stored table is up to date");
});
(function () {
	var vals = [0, 1, -1, 127, 128, -129, 99999999, -123456789, 2e9];
	ok(JSON.stringify(H.varints.dec(H.varints.enc(vals))) === JSON.stringify(vals), "varint coding round trip");
	ok(H.varints.dec("**") === null, "bad varint text refused");
	for (var c = 0; c < 1024; c++) { if ((c & 15) > 8) continue; ok(H.inpCode(H.inpOf(c)) === c, "input code " + c); }
	var q = H.inpOf(H.inpCode({ st: 0.37, th: 1, br: 0.2, abL: 1, abR: 0 }));
	ok(q.st === 0.25 && q.th === 1 && q.br === 1 / 3 && q.abL === 1 && q.abR === 0, "inputs are rounded to quarters / thirds");
	var ch = [[0, 20], [5, 4], [400, 776], [401, 20]];
	ok(JSON.stringify(H.decRun(H.encRun(ch))) === JSON.stringify(ch), "run coding round trip");
})();
function aiRun(track, ship, lvl, jitter) {
	var race = H.newAttack(track, ship), me = race.me, ch = [], last = -1;
	me.lvl = H.LEVELS[lvl]; me.skill = H.LEVELS[lvl].skill;
	for (var n = 0; n < H.MAX_STEPS; n++) {
		if (race.phase === "go") H.aiDrive(race, me, 1 / 120); else me.inp.th = 1;
		if (jitter && n % 97 === 0) me.inp.st += 0.3;
		var c = H.inpCode(me.inp); H.inpOf(c, me.inp);
		if (c !== last) { ch.push([n, c]); last = c; }
		H.step(race, 1 / 120);
		if (me.done) return { ch: ch, res: { done: true, n: n + 1, t: me.finishT, bl: me.best } };
	}
	return null;
}
var recs = {};
H.TRACKS.forEach(function (d, k) {
	var ship = H.SHIPS[k % H.SHIPS.length].id, run = aiRun(d.id, ship, "hard", k % 2);
	ok(run && run.res.done, d.id + " a computer-driven time attack finishes 3 laps");
	var rec = H.record(d.id, ship, run.ch, run.res);
	ok(rec && rec.in.length <= H.MAX_IN, d.id + " the run fits in one Hive custom_json (" + (rec && rec.in.length) + " chars)");
	ok(Buffer.byteLength(H.json(rec)) < 8192, d.id + " custom_json under 8,192 bytes");
	var v = H.verify(JSON.parse(H.json(rec)));
	ok(v.ok && v.t === rec.t && v.board === d.id, d.id + " replay gives exactly the same time " + H.fmt(rec.t / 1000) + (v.ok ? "" : " (" + v.why + ")"));
	recs[d.id] = rec;
});
(function () {
	var r = recs.mesa, bad;
	function tamper(f) { var c = JSON.parse(JSON.stringify(r)); f(c); return H.verify(c); }
	ok(!tamper(function (c) { c.t -= 1; }).ok, "a faster claimed time is refused");
	ok(!tamper(function (c) { c.bl -= 1; }).ok, "a faster claimed best lap is refused");
	ok(!tamper(function (c) { c.n -= 1; }).ok, "a different finishing step is refused");
	ok(!tamper(function (c) { c.sh = c.sh === "ember" ? "comet" : "ember"; }).ok, "the same inputs with another ship do not give the same time");
	ok(!tamper(function (c) { c.tr = "orbit"; }).ok, "the same inputs on another track are refused");
	var ch = H.decRun(r.in); ch[Math.floor(ch.length / 2)][1] ^= 256; bad = JSON.parse(JSON.stringify(r)); bad.in = H.encRun(ch);
	ok(!H.verify(bad).ok, "changing one input changes the result");
	ok(!tamper(function (c) { c.in = "!!"; }).ok && !tamper(function (c) { c.v = 2; }).ok && !tamper(function (c) { c.tr = "nope"; }).ok, "junk refused");
	ok(!tamper(function (c) { c.in = c.in + new Array(H.MAX_IN).join("A"); }).ok, "too long refused");
	var hist = [[1, { trx_id: "ab".repeat(20), block: 5, timestamp: "2026-11-30T10:00:00", op: ["custom_json", { id: "mes_hover", required_posting_auths: ["alice"], required_auths: [], json: H.json(r) }] }],
		[2, { trx_id: "cd".repeat(20), op: ["custom_json", { id: "mes_hover", required_posting_auths: ["bob"], required_auths: [], json: H.json(r) }] }],
		[3, { trx_id: "ef".repeat(20), op: ["custom_json", { id: "other", required_posting_auths: ["alice"], required_auths: [], json: "{}" }] }]];
	var ph = H.parseHistory(hist, "alice");
	ok(ph.length === 1 && ph[0].trx === "ab".repeat(20) && ph[0].rec.t === r.t, "history parsing keeps only the account's own mes_hover operations");
})();
module.exports.recs = recs;

console.log(fails ? fails + " of " + n + " checks FAILED" : "all " + n + " checks passed");
if (require.main === module) process.exit(fails ? 1 : 0); else if (fails) throw new Error("hover-racer-tests failed");
