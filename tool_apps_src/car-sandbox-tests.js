/* node tool_apps_src/car-sandbox-tests.js : checks the pure parts of MES Car Sandbox (lib.js = MESCar) */
"use strict";
var C = require("./car-sandbox/lib.js"), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log("FAIL:", m); } }
function near(a, b, e, m) { ok(Math.abs(a - b) <= e, m + " (" + a + " vs " + b + ")"); }
// worlds + cars are complete
C.WORLD_ORDER.forEach(function (w) { var W = C.WORLDS[w]; ok(W && W.g >= 0 && W.size > 100 && W.n > 10 && C.CARS[W.car], "world " + w); });
C.CAR_ORDER.forEach(function (k) { var c = C.CARS[k]; ok(c.mass > 0 && c.wr > 0 && c.wf > c.wb && c.F > 0 && c.vmax > 0 && c.l > c.wf - c.wb, "car " + k); ok(c.wx * 2 <= c.w + c.ww + 0.8, "track fits " + k); });
// track: continuous, closed, distance 0 on the line
var L = C.trackLength(), prev = C.trackPoint(0), maxStep = 0;
for (var s = 1; s <= L; s += 1) { var p = C.trackPoint(s); maxStep = Math.max(maxStep, Math.hypot(p.x - prev.x, p.z - prev.z)); prev = p; near(C.trackDist(p.x, p.z), 0, 1e-6, "on line at " + s); }
ok(maxStep < 1.01, "track continuous " + maxStep);
near(Math.hypot(C.trackPoint(L).x - C.trackPoint(0).x, C.trackPoint(L).z - C.trackPoint(0).z), 0, 1e-6, "track closed");
// direction matches movement
for (s = 5; s < L; s += 37) { var a = C.trackPoint(s), b = C.trackPoint(s + 0.5); near(C.wrap(C.yawOf(b.x - a.x, b.z - a.z) - a.dir), 0, 0.02, "dir at " + s); }
// terrain: deterministic, flat on the track, start areas flat
C.WORLD_ORDER.forEach(function (w) {
	var T = C.makeTerrain(w), T2 = C.makeTerrain(w);
	ok(T.height(13.3, -27.1) === T2.height(13.3, -27.1), "deterministic " + w);
	ok(Math.abs(T.height(0, 0)) < 0.6 && Math.abs(T.height(3, 2)) < 0.8, "start flat " + w + " " + T.height(0, 0));
	var H = C.heightGrid(T), mx = -1e9, mn = 1e9; for (var i = 0; i < H.length; i++) { mx = Math.max(mx, H[i]); mn = Math.min(mn, H[i]); ok(isFinite(H[i]), "finite"); if (!isFinite(H[i])) break; }
	ok(mx - mn > 3 && mx < 400, "relief " + w + " " + mn.toFixed(1) + ".." + mx.toFixed(1));
	near(C.gridHeight(T, H, -T.size / 2, -T.size / 2), H[0], 1e-6, "grid corner " + w);
	var step = T.size / T.n; near(C.gridHeight(T, H, -T.size / 2 + step * 3, -T.size / 2 + step * 5), H[3 * (T.n + 1) + 5], 1e-5, "grid node " + w);
});
var TE = C.makeTerrain("earth");
for (s = 0; s < L; s += 23) { var q = C.trackPoint(s); ok(Math.abs(TE.height(q.x, q.z)) < 0.05, "track flat at " + s); }
// craters stay off the start
C.craters("moon").forEach(function (c) { ok(Math.hypot(c.x, c.z) >= 30 + c.R, "crater clear"); });
ok(C.craters("moon").length > 30, "moon has craters");
// stunt pieces + planks
C.WORLD_ORDER.forEach(function (w) { C.statics(w).forEach(function (st) { ok(["ramp", "loop", "block", "pipe"].indexOf(st.t) >= 0 && isFinite(st.x + st.z + st.yaw), "static " + w); }); });
var lp = C.loopPlanks(9, 7, 40); ok(lp.length === 40, "loop planks"); near(Math.max.apply(null, lp.map(function (p) { return p.y; })), 18, 0.1, "loop height");
ok(lp[39].x > lp[0].x + 7, "loop corkscrew offset");
ok(C.rampPoints(4, 10, 2).length === 18, "ramp points");
// layouts
Object.keys(C.LAYOUTS).forEach(function (k) { var l = C.layout(k, C.rng(3)); ok(l.length > 3, "layout " + k); l.forEach(function (o) { ok(o.k === "brick" || C.OBJECTS[o.k], "obj kind " + o.k); ok(o.y > 0, "above ground"); }); });
// AI: target dead ahead -> straight + throttle; to the left (+x when facing +z) -> positive steer
var d = C.aiDrive({ x: 0, z: 0, yaw: 0, v: 0 }, 0, 50, { vmax: 20 }); near(d.steer, 0, 1e-9, "ai straight"); ok(d.throttle > 0, "ai goes");
ok(C.aiDrive({ x: 0, z: 0, yaw: 0, v: 5 }, 20, 20, {}).steer > 0, "ai turns left towards +x");
ok(C.aiDrive({ x: 0, z: 0, yaw: 0, v: 5 }, -20, 20, {}).steer < 0, "ai turns right");
ok(C.aiDrive({ x: 0, z: 0, yaw: 0, v: 30 }, 0, 50, { vmax: 20 }).brake > 0, "ai brakes when too fast");
var ct = C.cruiseTarget("earth", 0, C.TRACK.cz + C.TRACK.r, 0, 18); near(ct.x, 18, 1e-6, "cruise ahead x"); near(ct.z, C.TRACK.cz + C.TRACK.r, 1e-6, "cruise ahead z");
var ct2 = C.cruiseTarget("moon", 70, 0, 0, 10); near(Math.hypot(ct2.x, ct2.z), 70, 1e-6, "cruise circle");
// physics helpers
near(C.feltG(0, 0, 0, -9.80665), 1, 1e-9, "1 g at rest"); near(C.feltG(0, -9.80665, 0, -9.80665), 0, 1e-9, "free fall 0 g");
var j = C.jump(20, Math.PI / 4, 9.81), jm = C.jump(20, Math.PI / 4, 1.62); near(j.range, 400 / 9.81, 1e-9, "range"); near(jm.range / j.range, 9.81 / 1.62, 1e-9, "moon jump 6x");
ok(C.jump(10, 0.3, 0).range === Infinity, "zero g never lands");
near(C.stopDist(20, 1, 9.81), 400 / 19.62, 1e-9, "stop dist");
ok(C.engineForce(1000, 0, 50) === 1000 && C.engineForce(1000, 50, 50) === 0 && C.engineForce(1000, 25, 50) < 1000, "engine taper");
ok(C.engineForce(1000, 50, 50, true) > 0, "boost passes top speed");
near(C.dragForce(1.225, 0.62, 30), 0.5 * 1.225 * 0.62 * 900, 1e-9, "drag"); ok(C.dragForce(0, 1, 30) === 0, "no air no drag");
ok(C.fmtSpeed(27.7778) === "100 km/h" && C.fmtSpeed(26.8224, "mph") === "60 mph", "speed format");
ok(C.gName(1.62) === "Moon" && C.gName(5) === null, "g names");
// links
var qs = C.query({ world: "moon", car: "rover", g: 3.71, traffic: 4, ai: "chase" }), back = C.parseQuery(qs);
ok(back.world === "moon" && back.car === "rover" && back.g === 3.71 && back.traffic === 4 && back.ai === "chase", "query round trip " + qs);
ok(!C.parseQuery("w=nope&car=x&g=-1&cars=99").world && C.parseQuery("w=nope&g=-1&cars=99").g === undefined, "bad query ignored");
ok(C.query({ world: "earth", car: "sports", g: 9.81 }).indexOf("g=") < 0, "default g left out");
ok(C.query({ world: "earth", car: null, g: null }) === "w=earth", "no car = left out");
// track nearest point: inverse of trackPoint, also a little off the line
for (s = 0; s < L; s += 7.3) { var tp = C.trackPoint(s), nr = C.trackNearest(tp.x, tp.z); near(Math.min(Math.abs(nr.s - s), L - Math.abs(nr.s - s)), 0, 1e-6, "nearest s at " + s); near(nr.d, 0, 1e-6, "nearest d"); var off = C.trackNearest(tp.x + Math.cos(tp.dir) * 4, tp.z - Math.sin(tp.dir) * 4); near(Math.min(Math.abs(off.s - s), L - Math.abs(off.s - s)), 0, 0.2, "offset s at " + s); near(off.d, 4, 1e-6, "offset d"); }
// laps: drive two laps along the line
var st = C.lapNew(), evs = [], tt = 0;
for (s = -20; s < 2 * L + 10; s += 2) { tt += 0.1; var q2 = C.trackPoint(s), nn = C.trackNearest(q2.x, q2.z); C.lapStep(st, nn.s, nn.d, tt).forEach(function (e) { evs.push(e); }); }
var kinds = evs.map(function (e) { return e.t; }).join(",");
ok(kinds === "start,sector,sector,sector,lap,sector,sector,sector,lap", "lap events " + kinds);
var lap1 = evs.filter(function (e) { return e.t === "lap"; })[0]; near(lap1.time, L / 2 * 0.1, 0.11, "lap time"); ok(lap1.splits.length === 4 && lap1.splits[3] === lap1.time, "splits");
// shortcut across the infield (skip a quarter) does not count
var st2 = C.lapNew(), ev2 = [], t2 = 0;
[ -5, 2, 40, 500, 700, 760, L - 3, 3 ].forEach(function (sv) { t2 += 5; var p3 = C.trackPoint(sv), n3 = C.trackNearest(p3.x, p3.z); C.lapStep(st2, n3.s, n3.d, t2).forEach(function (e) { ev2.push(e.t); }); });
ok(ev2.indexOf("lap") < 0, "shortcut lap rejected " + ev2.join(","));
// driving the wrong way says so
var st3 = C.lapNew(), ev3 = []; [10, 5, L - 5, L - 10].forEach(function (sv, i) { var p4 = C.trackPoint(sv), n4 = C.trackNearest(p4.x, p4.z); C.lapStep(st3, n4.s, n4.d, i).forEach(function (e) { ev3.push(e.t); }); });
ok(ev3.indexOf("wrong") >= 0, "wrong way");
ok(C.fmtLap(61.234) === "1:01.23" && C.fmtLap(9.5) === "0:09.50", "lap format");
// ghost poses
var gh = [C.ghostSample(0, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }), C.ghostSample(1, { x: 10, y: 2, z: -4 }, { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 })];
var gp = C.ghostPose(gh, 0.5); near(gp.x, 5, 1e-9, "ghost x"); near(gp.z, -2, 1e-9, "ghost z"); near(Math.hypot.apply(null, gp.q), 1, 1e-9, "ghost q unit");
ok(C.ghostPose(gh, 1.5) === null && C.ghostPose([], 0) === null, "ghost out of range");
// stunts
ok(C.stuntName(-2 * Math.PI, 0, 0).name === "backflip", "backflip " + C.stuntName(-2 * Math.PI, 0, 0).name);
ok(C.stuntName(4.1 * Math.PI, 0, 0).name === "Double front flip", "double front flip");
ok(C.stuntName(0, 0, 2.1 * Math.PI).name === "barrel roll", "barrel roll");
ok(C.stuntName(0, 2 * Math.PI, 0).name === "360° spin", "360");
ok(C.stuntName(0.5, 0.4, 0.3).name === "", "no stunt for wobbles");
ok(C.stuntName(-6.4, 3.3, 0).name === "backflip + 180", "flip + 180");
// weather
C.WORLD_ORDER.forEach(function (w) { var l = C.weatherFor(w); ok(l[0] === "clear" && l.every(function (k) { return C.WEATHER[k]; }), "weather list " + w); });
ok(C.weatherFor("moon").length === 1 && C.weatherFor("ceres").length === 1, "no weather without air");
ok(C.weatherFor("mars").indexOf("dust") >= 0 && C.weatherFor("earth").indexOf("rain") >= 0, "weather per world");
Object.keys(C.WEATHER).forEach(function (k) { var x = C.WEATHER[k]; ok(x.grip > 0 && x.grip <= 1 && x.fog > 0 && x.fog <= 1, "weather " + k); });
near(C.stopDist(27.78, C.WEATHER.snow.grip, 9.81) / C.stopDist(27.78, 1, 9.81), 1 / 0.32, 1e-9, "snow stops 3x longer");
ok(C.parseQuery("w=earth&wx=snow").weather === "snow" && C.parseQuery("wx=nope").weather === undefined, "wx query");
ok(C.query({ world: "earth", weather: "rain" }).indexOf("wx=rain") >= 0 && C.query({ world: "moon", weather: "rain" }).indexOf("wx") < 0, "wx in links only where possible");
// time of day
var base = C.WORLDS.earth.sun;
ok(C.sunAt(12, base).elev > 0.85 && C.sunAt(12, base).day === 1 && C.sunAt(12, base).sunK === 1, "noon is full day");
ok(C.sunAt(0, base).elev < -0.85 && C.sunAt(0, base).day === 0 && C.sunAt(0, base).moonK === 1, "midnight is night");
near(C.sunAt(6, base).elev, 0, 1e-9, "sunrise at 6"); near(C.sunAt(18, base).elev, 0, 1e-9, "sunset at 18");
ok(C.sunAt(18.05, base).dusk > 0.8 && C.sunAt(12, base).dusk === 0 && C.sunAt(2, base).dusk === 0, "dusk colours only near sunset");
var d1 = C.sunAt(9, base).dir, d2 = C.sunAt(15, base).dir; ok(Math.abs(d1[0] - d2[0]) + Math.abs(d1[2] - d2[2]) > 0.5, "sun moves across the sky");
for (var hh = 0; hh < 24; hh += 0.37) { var sa = C.sunAt(hh, base); near(Math.hypot(sa.dir[0], sa.dir[1], sa.dir[2]), 1, 1e-9, "sun dir unit"); ok(sa.day >= 0 && sa.day <= 1 && !(sa.sunK > 0 && sa.moonK > 0), "sun / moon light never both at " + hh); }
ok(C.fmtTime(13.5) === "13:30" && C.fmtTime(24.25) === "00:15" && C.fmtTime(-1) === "23:00", "time format");
ok(C.timeName(12) === "Midday" && C.timeName(18) === "Sunset" && C.timeName(23) === "Night", "time names");
ok(C.parseQuery("t=19.5").tod === 19.5 && C.parseQuery("t=30").tod === undefined, "t query");
ok(C.query({ world: "earth", tod: 19.5 }).indexOf("t=19.5") >= 0 && C.query({ world: "earth", tod: 13 }).indexOf("t=") < 0, "t in links");
// game speed + driving feel in links
ok(C.parseQuery("spd=2").speed === 2 && C.parseQuery("spd=7").speed === undefined && C.parseQuery("dr=arcade").drive === "arcade" && C.parseQuery("dr=x").drive === undefined, "speed / drive query");
ok(C.query({ world: "earth", speed: 1.5, drive: "real" }).indexOf("spd=1.5") >= 0 && C.query({ world: "earth", speed: 1, drive: "fast" }).indexOf("spd") < 0 && C.query({ world: "earth", drive: "real" }).indexOf("dr=real") >= 0, "speed / drive in links");
ok(C.DRIVE_ORDER.every(function (k) { var D = C.DRIVE[k]; return D.F >= 1 && D.v >= 1 && D.grip >= 1; }), "driving feels never weaker than real");
// map pieces
C.PIECE_ORDER.forEach(function (k) {
	var p = C.newPiece(k, 12, -7, 0.7), R = C.pieceRect(p), cs = C.pieceCorners(p);
	ok(p.t && C.SHAPE_PARAMS[p.t], "piece shape " + k);
	ok(C.pieceHit(p, (cs[0][0] + cs[2][0]) / 2, (cs[0][1] + cs[2][1]) / 2) && !C.pieceHit(p, 12 + 500, -7), "piece hit " + k);
	var w = C.toWorld(p, 3, -2), l = C.toLocal(p, w[0], w[1]); near(l[0], 3, 1e-9, "local x " + k); near(l[1], -2, 1e-9, "local z " + k);
	near(Math.hypot(cs[0][0] - cs[1][0], cs[0][1] - cs[1][1]), 2 * R.hx, 1e-9, "rect width " + k);
	C.prismParts(p).forEach(function (pt) { ok(pt.prof.length >= 3 && pt.prof.every(function (q) { return q[1] >= 0 && isFinite(q[0]); }), "prism profile " + k); });
	var bad2 = Object.assign({}, p); (C.SHAPE_PARAMS[p.t] || []).forEach(function (q) { bad2[q] = 1e9; }); C.clampPiece(bad2); ok((C.SHAPE_PARAMS[p.t] || []).every(function (q) { return bad2[q] <= C.PARAMS[q][2]; }), "clamp " + k);
});
near(C.toWorld({ x: 0, z: 0, yaw: Math.PI / 2 }, 0, 10)[0], 10, 1e-9, "yaw 90° faces +x");
ok(C.prismParts(C.newPiece("whoops", 0, 0, 0)).length === 6 && C.prismParts(C.newPiece("gap", 0, 0, 0))[1].flip === true, "whoops count / gap landing");
// roads
var sq = C.roadPath([[0, 0], [100, 0], [100, 100], [0, 100]], true, 2);
ok(sq.L > 380 && sq.L < 460 && sq.closed, "closed road length " + sq.L);
var pp = C.pathPoint(sq, 50), nn = C.pathNearest(sq, pp.x, pp.z); near(nn.s, 50, 1.5, "nearest = point"); ok(nn.d < 0.5, "on the road");
near(C.pathPoint(sq, sq.L + 10).x, C.pathPoint(sq, 10).x, 1e-6, "closed road wraps");
var op = C.roadPath([[0, 0], [50, 0]], false, 2); near(op.L, 50, 0.01, "straight open road"); near(C.pathPoint(op, 25).x, 25, 0.01, "midpoint");
var lp = C.lapNew(), evs = [], tt = 0; for (var round = 0; round < 3.3; round += 0.01) { var ss = (round * sq.L) % sq.L; C.lapStep(lp, ss, 0, tt += 0.1, sq.L, 10).forEach(function (e) { evs.push(e.t); }); }
ok(lp.laps === 2 && evs.indexOf("lap") >= 0, "laps on a drawn circuit: " + lp.laps);
// layouts + map links
["earth", "moon", "mars"].forEach(function (w) {
	C.MAP_PRESETS.forEach(function (pr) {
		var m = C.mapPreset(pr[0], w), d = C.mapDecode(C.mapEncode(m));
		ok(d && d.p.length === m.p.length && d.r.length === m.r.length && d.oval === (m.oval !== false), "map link round trip " + w + " " + pr[0]);
		d.p.forEach(function (p, i) { near(p.x, m.p[i].x, 0.06, "piece x"); near(p.yaw, m.p[i].yaw, 0.01, "piece yaw"); ok(p.t === m.p[i].t, "piece shape kept"); });
		var half = C.WORLDS[w].size / 2 - 30; ok(m.p.every(function (p) { return Math.abs(p.x) < half && Math.abs(p.z) < half; }), "layout inside the world " + w + " " + pr[0]);
	});
});
ok(C.mapPreset("race", "earth").oval === false && C.mapPreset("race", "earth").r[0].closed, "race layout = closed road, oval off");
ok(C.mapDecode("!!!") === null && C.mapDecode("e30") === null, "bad map links ignored");
ok(C.lapKey("earth", "sports", 9.81, "dr:fast") === "earth|sports|9.81|dr:fast" && C.lapKey("earth", "sports", 9.81) === "earth|sports|9.81", "lap keys");
// pads
var spr = C.newPiece("spring", 0, 0, 0), lpd = C.newPiece("launchpad", 0, 0, 0), bst = C.newPiece("boost", 0, 0, Math.PI / 2);
ok(C.padLaunch(spr, { x: 3, y: -1, z: 0 }, false, 1).y === spr.v, "spring throws up by itself");
ok(C.padLaunch(spr, { x: 0, y: 0, z: 0 }, false, -1).y === -spr.v, "spring follows flipped gravity");
ok(C.padLaunch(lpd, { x: 0, y: 0, z: 0 }, false, 1) === null && C.padLaunch(lpd, { x: 0, y: 0, z: 0 }, true, 1).y === lpd.v, "launch pad waits for the button");
var bv = C.padLaunch(bst, { x: 5, y: 0, z: 0 }, false, 1); near(bv.x, bst.v, 1e-9, "boost along its direction"); ok(C.padLaunch(bst, { x: 60, y: 0, z: 0 }, false, 1) === null, "boost never slows");
near(C.springHeight(20, 9.81), 400 / 19.62, 1e-9, "spring height");
ok(C.mapDecode(C.mapEncode({ p: [spr, lpd, bst], r: [] })).p.map(function (p) { return p.pad; }).join() === "spring,press,boost", "pads survive a map link");
// ---------- aircraft ----------
C.PLANE_ORDER.forEach(function (k) {
	var P = C.CARS[k], A = P.fly; ok(C.isPlane(k) && !C.isPlane("sports"), "isPlane " + k);
	ok(P.wf > P.wb && P.wb < 0 && P.wf > 0, k + ": nose wheel ahead of the centre of mass, main wheels just behind it (tricycle)");
	// lift curve: continuous at the stall, biggest at the stall angle, falls after it
	[0, 1, 2].forEach(function (f) {
		var aP = A.aS + A.flap[f][2], a = C.liftCoef(A, aP - 1e-6, f), b = C.liftCoef(A, aP + 1e-6, f), c = C.liftCoef(A, aP + 0.15, f);
		near(a.CL, b.CL, 1e-4, k + " lift continuous at the stall, flaps " + f); ok(c.CL < a.CL * 0.85 && c.s > 0.5, k + " lift falls after the stall, flaps " + f);
		ok(C.liftCoef(A, 0.05, f).s === 0, k + " not stalled at 3 degrees");
	});
	ok(C.liftCoef(A, 0.1, 2).CL > C.liftCoef(A, 0.1, 0).CL, k + " flaps add lift");
	ok(C.dragCoef(A, 0.1, 2, 0.8, 0) > C.dragCoef(A, 0.1, 0, 0.8, 0), k + " flaps add drag");
	ok(C.dragCoef(A, 0.1, 0, 1.2, 0) > C.dragCoef(A, 0.1, 0, 0.4, 0), k + " more lift = more induced drag");
	// no air: no lift, no control, only the engine
	var m = C.aero(A, { x: 0, y: -3, z: 40 }, { x: 0.3, y: 0.2, z: 0.4 }, { elev: 1, ail: 1, rud: 1, flap: 0, thr: 1 }, 0);
	ok(m.F.y === 0 && m.F.x === 0 && m.T.x === 0 && m.T.y === 0 && m.T.z === 0 && m.F.z > 0, k + " on the Moon only thrust, no lift or control");
	ok(C.stallSpeed(A, P.mass, 1.62, 0, 0) === Infinity, k + " Moon: can never fly");
	// level flight is symmetric
	var e = C.aero(A, { x: 0, y: 0, z: 60 }, { x: 0, y: 0, z: 0 }, { elev: 0, ail: 0, rud: 0, flap: 0, thr: 0.5 }, 1.225);
	ok(Math.abs(e.T.y) < 1e-9 && Math.abs(e.T.z) < 1e-9 && Math.abs(e.F.x) < 1e-9, k + " no roll / yaw / side force when flying straight");
	ok(e.F.y > 0, k + " lift is up at a positive wing setting");
	// controls push the right way; damping opposes turns; weathervane turns the nose into the airflow
	var base = { elev: 0, ail: 0, rud: 0, flap: 0, thr: 0.5 }, vb = { x: 0, y: 0, z: 60 }, w0 = { x: 0, y: 0, z: 0 };
	ok(C.aero(A, vb, w0, Object.assign({}, base, { elev: 1 }), 1.225).T.x < e.T.x, k + " stick back = nose up (-X torque)");
	ok(C.aero(A, vb, w0, Object.assign({}, base, { ail: 1 }), 1.225).T.z > 0, k + " right aileron = roll right (+Z torque)");
	ok(C.aero(A, vb, w0, Object.assign({}, base, { rud: 1 }), 1.225).T.y < 0, k + " right rudder = nose right (-Y torque)");
	ok(C.aero(A, vb, { x: 0, y: 0, z: 1 }, base, 1.225).T.z < 0, k + " roll damping");
	ok(C.aero(A, vb, { x: -1, y: 0, z: 0 }, base, 1.225).T.x > e.T.x, k + " pitch damping");
	ok(C.aero(A, { x: 6, y: 0, z: 60 }, w0, base, 1.225).T.y > 0, k + " sliding left turns the nose left (weathervane)");
	ok(C.aero(A, { x: 6, y: 0, z: 60 }, w0, base, 1.225).T.z > 0, k + " dihedral rolls away from a slide");
	// pitch is statically stable: more angle of attack = more nose-down moment
	var lo = C.aero(A, { x: 0, y: -2, z: 60 }, w0, base, 1.225), hi = C.aero(A, { x: 0, y: -8, z: 60 }, w0, base, 1.225);
	ok(hi.T.x > lo.T.x && hi.alpha > lo.alpha, k + " stable in pitch");
	// damping cap: one step can never reverse a fast roll
	var unc = C.aero(A, { x: 0, y: 0, z: 200 }, { x: 0, y: 0, z: 5 }, base, 1.225), cap = C.aero(A, { x: 0, y: 0, z: 200 }, { x: 0, y: 0, z: 5 }, base, 1.225, 1 / 60, A.I);
	ok(Math.abs(cap.T.z) <= Math.abs(unc.T.z) + 1e-9 && Math.abs(cap.T.z) / A.I[2] / 60 <= 5 * 0.8 + 1e-6, k + " damping capped so one step never reverses a roll");
	// speeds on Earth, Mars, Jupiter-g
	var vsE = C.stallSpeed(A, P.mass, 9.81, 1.225, 0), vsF = C.stallSpeed(A, P.mass, 9.81, 1.225, 2), vsM = C.stallSpeed(A, P.mass, 3.71, 0.02, 0);
	ok(vsF < vsE, k + " flaps lower the stall speed");
	near(vsM / vsE, Math.sqrt((3.71 / 0.02) / (9.81 / 1.225)), 1e-9, k + " Mars stall speed ratio = sqrt((g/rho) ratio)");
	ok(C.topSpeed(A, P.mass, 9.81, 1.225) > vsE * 1.6, k + " flies well above its stall speed on Earth");
});
var LP = C.CARS.plane.fly, JT = C.CARS.jet.fly;
near(C.stallSpeed(LP, 1100, 9.81, 1.225, 0) * 3.6, 92, 8, "light plane stalls near 90 km/h clean (Cessna 172: ~87)");
near(C.topSpeed(LP, 1100, 9.81, 1.225) * 3.6, 225, 25, "light plane tops out near 225 km/h (Cessna 172: ~226)");
ok(C.topSpeed(LP, 1100, 24.79, 1.225) === 0, "light plane cannot hold itself up at Jupiter's gravity");
ok(C.topSpeed(JT, 4800, 24.79, 1.225) > C.stallSpeed(JT, 4800, 24.79, 1.225, 0), "the jet can fly at Jupiter's gravity");
ok(C.stallSpeed(LP, 1100, 3.71, 0.02, 0) * 3.6 > 400, "Mars: the light plane would need over 400 km/h");
near(C.thrust(LP, 0, 1), LP.T0, 1e-9, "static thrust"); near(C.thrust(LP, 60, 1), LP.eta * LP.P / 60, 1e-9, "propeller thrust = eta P / v");
ok(C.thrust(LP, 30, 0.5) === C.thrust(LP, 30, 1) / 2 && C.thrust(LP, 30, -1) === 0, "throttle scales thrust");
// a 2-D longitudinal flight: take-off roll distance + a stable climb
function fly2d(A, mass, secs, ctlf) {
	var st = { x: 0, y: 0, vx: 0, vy: 0, th: 0, q: 0, air: false, rotX: null, liftX: null }, dt = 1 / 240, g = 9.81, maxH = 0;
	for (var i = 0; i < secs / dt; i++) {
		var t = i * dt, ctl = ctlf(st, t), f = [Math.cos(st.th), Math.sin(st.th)], u = [-Math.sin(st.th), Math.cos(st.th)];
		var vb = { x: 0, y: st.vx * u[0] + st.vy * u[1], z: st.vx * f[0] + st.vy * f[1] }, o = C.aero(A, vb, { x: -st.q, y: 0, z: 0 }, ctl, 1.225, dt, A.I);
		var Fx = o.F.z * f[0] + o.F.y * u[0], Fy = o.F.z * f[1] + o.F.y * u[1] - mass * g, M = -o.T.x;
		if (st.y <= 0) { var N = Math.max(0, -Fy); Fy += N; Fx -= 0.02 * N; if (st.vy < 0) st.vy = 0; if (st.th < 0) { st.th = 0; st.q = Math.max(0, st.q); } M = Math.max(M, 0) - (st.th <= 0 ? 0 : 0); }
		st.vx += Fx / mass * dt; st.vy += Fy / mass * dt; st.q += M / A.I[0] * dt; st.q *= st.y <= 0 ? 0.9 : 1; st.th += st.q * dt; st.x += st.vx * dt; st.y = Math.max(0, st.y + st.vy * dt);
		if (st.y > 0.5 && st.liftX == null) st.liftX = st.x;
		maxH = Math.max(maxH, st.y);
	}
	st.maxH = maxH; return st;
}
var to = fly2d(LP, 1100, 40, function (s) { var v = Math.hypot(s.vx, s.vy); return { thr: 1, flap: 1, elev: v > 27 ? Math.max(-0.4, Math.min(0.6, (0.14 - s.th) * 3 - s.q)) : 0 }; });
ok(to.liftX != null && to.liftX > 120 && to.liftX < 400, "light plane lifts off in a few hundred metres (" + Math.round(to.liftX) + " m)");
ok(to.y > 60 && to.th > 0 && to.th < 0.5, "and climbs steadily (" + Math.round(to.y) + " m after 40 s)");
// attitude
var at = C.attitude({ x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 }); near(at.pitch, 0, 1e-9, "level pitch"); near(at.bank, 0, 1e-9, "level bank");
var r = 0.5, bk = C.attitude({ x: 0, y: 0, z: 1 }, { x: -Math.sin(r), y: Math.cos(r), z: 0 }); near(bk.bank, r, 1e-9, "bank right = + (up vector leans right = -X)");
near(C.attitude({ x: 0, y: Math.sin(0.3), z: Math.cos(0.3) }, { x: 0, y: Math.cos(0.3), z: -Math.sin(0.3) }).pitch, 0.3, 1e-9, "nose up = +");
ok(C.landingRate(0.5).indexOf("Butter") === 0 && C.landingRate(5) === "Hard landing" && C.landingRate(9) === "Crash landing", "landing grades");
ok(C.onRunway(C.RUNWAY.x + 200, C.RUNWAY.z) && !C.onRunway(0, 0), "runway area");
var terE = C.makeTerrain("earth"), h0 = terE.height(C.RUNWAY.x - 200, C.RUNWAY.z), h1 = terE.height(C.RUNWAY.x + 200, C.RUNWAY.z + 10);
near(h0, 0, 1e-9, "runway flat (west end)"); near(h1, 0, 1e-9, "runway flat (east end)");
ok(C.parseQuery("w=earth&car=plane").car === "plane", "plane in a link");
// ---------- online: codes, packets, interpolation, events ----------
var rr = 0.123; function rnd() { rr = (rr * 9301 + 49297) % 233280 / 233280; return rr; }
for (var ci = 0; ci < 50; ci++) { var cd = C.netCode(rnd); ok(C.netCodeOk(cd), "room code " + cd); ok(C.netPeerOk(C.netPeerId(rnd)), "peer id"); }
ok(!C.netCodeOk("abcde1") && !C.netCodeOk("ABCDEF") && !C.netCodeOk("abcdefg"), "bad room codes refused (1, capitals, length)");
ok(C.netParseCode("https://mes.fm/car-sandbox?room=k7m2pq") === "k7m2pq" && C.netParseCode(" K7M-2PQ ") === "k7m2pq" && C.netParseCode("hello") === null, "codes from links / typed");
ok(C.netName("  <b>Bob</b>‮  ") === "bBob/b" && C.netName("") === "Driver" && C.netName("x".repeat(40)).length === 20, "names cleaned");
var st0 = { slot: 3, seq: 70000, t: 123456.7, type: "jet", brake: true, boost: false, air: true, thr: 0.6, flap: 2, p: [12.5, -3.25, 4000.125], q: [0.1, 0.7, -0.2, 0.67], v: [30, -2, 5], w: [[0.31, 0.2, 7.5], [-0.1, -0.33, -1], [0, 0, 3.14], [0.2, 0, 0]] };
var pk = C.netEncode(st0); ok(pk.byteLength === C.NET.LEN, "packet is " + C.NET.LEN + " bytes");
var de = C.netDecode(pk);
ok(de && de.slot === 3 && de.seq === 70000 - 65536 && de.t === 123457 && de.type === "jet" && de.brake && !de.boost && de.air && de.flap === 2, "packet header round trip");
near(de.thr, 0.6, 0.003, "throttle"); near(de.p[2], 4000.125, 1e-3, "position"); near(de.v[0], 30, 1e-4, "velocity");
var qn0 = Math.hypot.apply(null, st0.q); for (var qi = 0; qi < 4; qi++) near(de.q[qi], st0.q[qi] / qn0, 1e-4, "quaternion " + qi);
near(de.w[0][0], 0.31, 1e-3, "wheel height"); near(de.w[1][1], -0.33, 1e-4, "steer"); near(Math.cos(de.w[0][2]), Math.cos(7.5), 1e-3, "wheel turn kept modulo 2 pi");
ok(C.netDecode(new ArrayBuffer(10)) === null && C.netDecode(new ArrayBuffer(C.NET.LEN)) === null, "junk packets refused");
var bad1 = C.netEncode(st0); new DataView(bad1).setUint8(8, 200); ok(C.netDecode(bad1) === null, "unknown vehicle refused");
var bad2 = C.netEncode(st0); new DataView(bad2).setFloat32(12, NaN); ok(C.netDecode(bad2) === null, "NaN refused");
ok(C.netDecode(C.netSetSlot(pk, 5)).slot === 5 && C.netDecode(pk).slot === 3, "host rewrites the slot on a copy");
// clock offset follows the fastest packet
var est = {}; C.netClock(est, 1000, 5100); C.netClock(est, 1100, 5180); ok(est.off === 4080, "clock takes the fastest packet");
C.netClock(est, 1200, 5400); ok(est.off > 4080 && est.off < 4081, "clock creeps up slowly " + est.off);
// buffer: order, duplicates, length
var bf = []; [100, 300, 200, 300].forEach(function (t) { C.netPush(bf, { t: t }); }); ok(bf.map(function (x) { return x.t; }).join() === "100,200,300", "buffer sorted, duplicate dropped");
for (var bi = 0; bi < 60; bi++) C.netPush(bf, { t: 400 + bi }); ok(bf.length === 40, "buffer capped");
// interpolation
function snap(t, x, yaw, vx) { return { t: t, p: [x, 1, 0], q: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], v: [vx || 0, 0, 0], w: [[0.2, 0, 0], [0.2, 0, 0], [0.2, 0, 0], [0.2, 0, 6]], type: "sports" }; }
var ib = [snap(0, 0, 0, 10), snap(100, 1, 0.4, 10), snap(200, 2, 0.8, 10)];
var sm = C.netSample(ib, 150); near(sm.p[0], 1.5, 1e-9, "lerp position"); near(2 * Math.atan2(sm.q[1], sm.q[3]), 0.6, 1e-3, "nlerp turn"); ok(sm.k === "lerp", "lerp kind");
var se = C.netSample(ib, 300); near(se.p[0], 3, 1e-9, "extrapolates along velocity"); ok(se.k === "extra", "extra kind");
var sl = C.netSample(ib, 1000); near(sl.p[0], 2 + 10 * C.NET.EXTRA / 1000, 1e-9, "extrapolation capped"); ok(sl.k === "late", "late kind");
near(C.netSample(ib, -50).p[0], 0, 1e-9, "before the first = first"); ok(C.netSample([], 5) === null, "empty buffer");
var wb = [snap(0, 0, 0), snap(100, 0, 0)]; wb[0].w[0][2] = 3.0; wb[1].w[0][2] = -3.0; near(Math.abs(C.netSample(wb, 50).w[0][2]), Math.PI, 0.02, "wheel angle takes the short way round");
var jb = [snap(0, 0, 0), snap(100, 500, 0)]; near(C.netSample(jb, 20).p[0], 500, 1e-9, "a reset jumps instead of sliding");
var fq = [snap(0, 0, 0), snap(100, 0, 0)]; fq[1].q = fq[1].q.map(function (x) { return -x; }); near(Math.abs(C.netSample(fq, 50).q[3]), 1, 1e-9, "same turn with a flipped quaternion sign");
// events
ok(C.netClean({ t: "chat", txt: "  hi\u0000 there " }).txt === "hi there", "chat cleaned"); ok(C.netClean({ t: "chat", txt: "" }) === null, "empty chat dropped");
ok(C.netClean({ t: "eval", x: 1 }) === null && C.netClean(null) === null && C.netClean({ t: 5 }) === null, "unknown events dropped");
var he = C.netClean({ t: "hello", name: "Sam", car: "nope", color: "red", extra: 1 }); ok(he.car === "sports" && he.color === "#d9480f" && he.extra === undefined, "hello cleaned");
ok(C.netClean({ t: "room", room: { w: "mars", g: 999 } }).room.g === C.WORLDS.mars.g && C.netClean({ t: "room", room: { w: "pluto" } }) === null, "room cleaned");
ok(C.netClean({ t: "room", room: { w: "earth", g: 3, map: "bad map!" } }).room.map === undefined, "bad map string dropped");
ok(C.netClean({ t: "lap", n: 2, time: 41.2, total: 80 }).n === 2 && C.netClean({ t: "lap", n: 2, time: -1, total: 80 }) === null, "lap events checked");
ok(C.netClean({ t: "race", laps: 50, cd: 1 }).laps === 10 && C.netClean({ t: "race", laps: 50, cd: 1 }).cd === 3, "race limits");
// grid + results
var g0 = C.netGrid(0), g1 = C.netGrid(1), g2 = C.netGrid(2); ok(g0.s === g1.s && g0.lane === -g1.lane && g2.s < g0.s && g0.s < 0, "grid: two lanes behind the line");
var ro = C.raceOrder([{ name: "a", n: 2, total: 90 }, { name: "b", fin: true, n: 3, total: 130 }, { name: "c", fin: true, n: 3, total: 120 }, { name: "d", n: 2, total: 85 }, { name: "e" }]);
ok(ro.map(function (x) { return x.name; }).join("") === "cbdae", "race order " + ro.map(function (x) { return x.name; }).join(""));
// ---------- dogfight ----------
(function () {
	var q0 = [0, 0, 0, 1], qy = [0, Math.sin(Math.PI / 4), 0, Math.cos(Math.PI / 4)]; /* 90 degrees about Y: +Z -> +X */
	var r = C.qRot(qy, [0, 0, 1]); near(r[0], 1, 1e-9, "qRot turns +Z to +X"); near(r[2], 0, 1e-9, "qRot z");
	var back = C.qRot(C.qInv(qy), r); near(back[2], 1, 1e-9, "qInv undoes it");
	var D = C.CARS.jet, boxes = C.dfBoxes(D); ok(boxes.length === D.fly.cols.length + 2, "jet boxes: fuselage parts + wing + tail");
	var T = { p: [0, 100, 0], q: q0, boxes: boxes };
	/* a bullet flying along the plane's length from behind hits the body; one passing 10 m above misses; a wing tip shot hits the wing */
	var h = C.dfHit([0, 100.05, -30], [0, 100.05, 30], T); ok(h && (h.part === "body" || h.part === "tail"), "shot down the length hits the fuselage");
	ok(h && h.t > 0.3 && h.t < 0.6, "enters near the tail end " + (h && h.t));
	ok(C.dfHit([0, 110, -30], [0, 110, 30], T) === null, "10 m above misses");
	ok(C.dfHit([-30, 100, 0], [-20, 100, 0], T) === null, "a segment that stops short misses");
	var hw = C.dfHit([4.2, 90, -0.8], [4.2, 110, -0.8], T); ok(hw && hw.part === "wing", "vertical shot through the wing tip hits the wing");
	ok(C.dfHit([6, 90, -0.8], [6, 110, -0.8], T) === null, "past the wing tip misses");
	/* turned target: the same world segment hits only when the plane is turned along it */
	var Tx = { p: [0, 100, 0], q: qy, boxes: boxes }; ok(C.dfHit([-30, 100.05, 0], [30, 100.05, 0], Tx) && !C.dfHit([-30, 100.05, 5], [30, 100.05, 5], Tx), "turned target hit along X, miss 5 m off");
	/* bullets: muzzle velocity on top of the plane's, gravity drop */
	var rnd = C.rng(3), b = C.dfMuzzle(D, { p: [0, 0, 0], q: q0, v: [0, 0, 100] }, rnd);
	near(b.v[2], 100 + C.DF.GUN.mv, 5, "bullet speed = plane + muzzle"); near(b.p[2], D.l / 2 + 0.6, 1e-6, "fired from the nose");
	var seg = C.dfFly(b, 1, 9.81); near(b.v[1] - seg[0][1] * 0, b.v[1], 0, ""); near(seg[1][1] - seg[0][1], 1 * (b.v[1] + 9.81) - 4.905, 0.5, "falls 4.9 m in the first second");
	/* lead: a target crossing at right angles is met where the bullet path crosses it */
	var ld = C.dfLead([0, 0, 0], [0, 0, 0], [0, 0, 500], [100, 0, 0], 880, 0);
	ok(ld && ld.t > 0.5 && ld.t < 0.6, "lead time ~0.57 s " + (ld && ld.t));
	near(Math.hypot(ld.aim[0], ld.aim[1], ld.aim[2]), 880 * ld.t, 1e-6, "aim point is exactly a bullet's flight away");
	near(ld.aim[0], 100 * ld.t, 1e-6, "aim point = where the target will be");
	ok(C.dfLead([0, 0, 0], [0, 0, 0], [0, 0, 500], [0, 0, 1000], 880, 0) === null, "can't catch a target running away faster than the bullets");
	var ldg = C.dfLead([0, 0, 0], [0, 0, 0], [0, 0, 500], [0, 0, 0], 880, 9.81); ok(ldg.aim[1] > 0.5 && ldg.aim[1] < 2, "aims a little high for the drop " + ldg.aim[1]);
	/* damage: about 10 hits down a plane */
	ok(C.DF.HP / C.dfDamage("body") > 7 && C.DF.HP / C.dfDamage("wing") < 16, "about 8-14 hits to down a plane");
	/* the computer pilot: target on the right = turn right; above = climb; low = pull up; close behind = fires */
	var me = { p: [0, 300, 0], v: [0, 0, 120], f: [0, 0, 1], agl: 300 }, tr = C.rng(5);
	ok(C.dfAi(me, { p: [-600, 300, 400], v: [0, 0, 100] }, "normal", tr).turn > 0.5, "target on the right (-X) = turn right");
	ok(C.dfAi(me, { p: [600, 300, 400], v: [0, 0, 100] }, "normal", tr).turn < -0.5, "target on the left = turn left");
	ok(C.dfAi(me, { p: [0, 500, 600], v: [0, 0, 100] }, "normal", tr).climb > 0.5, "target above = climb");
	ok(C.dfAi(me, { p: [0, 150, 600], v: [0, 0, 100] }, "normal", tr).climb < 0, "target below = dive");
	var low = C.dfAi({ p: [0, 30, 0], v: [0, -20, 100], f: [0, -0.2, 1], agl: 30 }, { p: [0, 0, 300], v: [0, 0, 0] }, "ace", tr); ok(low.mode === "pullup" && low.climb === 1, "too low = pull up");
	var fires = 0; for (var i = 0; i < 50; i++) if (C.dfAi(me, { p: [0, 300, 300], v: [0, 0, 120] }, "ace", tr).fire) fires++; ok(fires > 40, "ace fires at a target dead ahead " + fires);
	var easyF = 0; for (i = 0; i < 50; i++) if (C.dfAi(me, { p: [400, 300, 300], v: [0, 0, 120] }, "easy", tr).fire) easyF++; ok(easyF === 0, "nobody fires at a target 50 degrees off the nose");
	ok(C.dfAi(me, { p: [0, 300, 50], v: [0, 0, -100] }, "normal", tr).mode === "break", "head-on and close = break off");
	/* a toy chase: a pursuer (turn rate from 'turn', climb from 'climb') closes on a target flying a slow circle and gets it in its sights */
	["easy", "normal", "ace"].forEach(function (lv) {
		var P = { p: [0, 400, -800], v: [0, 0, 120], hd: 0, gm: 0 }, Tg = { p: [200, 420, 200], hd: 1.0 }, rr = C.rng(11), inCone = 0, shots = 0;
		for (var k = 0; k < 60 * 40; k++) {
			var dt = 1 / 60; Tg.hd += 0.05 * dt; Tg.v = [Math.sin(Tg.hd) * 90, 0, Math.cos(Tg.hd) * 90]; Tg.p = Tg.p.map(function (x, j) { return x + Tg.v[j] * dt; });
			var f = [Math.sin(P.hd) * Math.cos(P.gm), Math.sin(P.gm), Math.cos(P.hd) * Math.cos(P.gm)];
			var o = C.dfAi({ p: P.p, v: f.map(function (x) { return x * 120; }), f: f, agl: P.p[1] }, { p: Tg.p, v: Tg.v }, lv, rr);
			var bank = o.turn * o.bankMax * Math.PI / 180, wr = 9.81 * Math.tan(bank) / 120; P.hd -= wr * dt; /* right turn = heading down */
			var gT = o.climb > 0 ? o.climb * 14 * Math.PI / 180 : o.climb * 20 * Math.PI / 180; P.gm += Math.max(-0.3, Math.min(0.3, (gT - P.gm) * 2)) * dt;
			P.p = P.p.map(function (x, j) { return x + f[j] * 120 * dt; });
			if (k > 60 * 15) { if (C.dfOffAngle(P.p, f, Tg.p) < 10 * Math.PI / 180) inCone++; if (o.fire) shots++; }
		}
		ok(inCone > 60 * (lv === "easy" ? 0.5 : 4), lv + " pilot gets the target in its sights (" + (inCone / 60).toFixed(1) + " s)"); ok(shots > 0, lv + " pilot shoots (" + shots + ")");
	});
	/* the computer pilot's hands */
	var q00 = [0, 0, 0, 1], ps = { q: q00, p: [0, 300, 0], V: 120, vs: 0, agl: 300, p_r: 0, q_r: 0, alpha: 0.05, aLim: 0.3, vs0: 50 };
	ok(C.dfPilot(ps, [-300, 300, 300], "normal").ail > 0.5, "aim point to the right = roll right");
	ok(C.dfPilot(ps, [300, 300, 300], "normal").ail < -0.5, "aim point to the left = roll left");
	var pu = C.dfPilot(ps, [0, 500, 300], "normal"); ok(pu.elev > 0.5 && Math.abs(pu.ail) < 0.1, "aim point above = pull, wings stay");
	var pa = C.dfPilot(ps, [-3, 302, 400], "normal"); ok(pa.mode === "aim" && pa.rud > 0 && pa.elev > 0, "nearly lined up: rudder right, nose up a touch");
	var rb = { q: [0, 0, Math.sin(-Math.PI / 6), Math.cos(-Math.PI / 6)], p: [0, 40, 0], V: 120, vs: -10, agl: 40, p_r: 0, q_r: 0, alpha: 0.05, aLim: 0.3, vs0: 50 };
	var pg = C.dfPilot(rb, [0, 0, 300], "ace"); ok(pg.mode === "pullup", "low and sinking = pull up"); ok(Math.abs(pg.ail) > 0.3, "levels the wings first");
	ok(C.dfPilot(Object.assign({}, ps, { alpha: 0.35 }), [0, 500, 300], "normal").elev < 0.5, "won't pull into a stall");
	/* scores */
	var B = C.dfBoard(); C.dfKill(B, "a", "b"); C.dfKill(B, "a", "c"); C.dfKill(B, "c", "a"); C.dfKill(B, -1, "b");
	ok(B.rows.a.k === 2 && B.rows.a.d === 1 && B.rows.b.d === 2 && B.rows.b.k === 0 && B.rows.c.k === 1, "kills and deaths counted");
	ok(C.dfOrder(B).map(function (x) { return x.id; }).join("") === "acb", "board: most kills first, then fewest deaths");
	C.dfKill(B, "b", "b"); ok(B.rows.b.k === 0 && B.rows.b.d === 3, "crashing into yourself is a death, not a kill"); ok(B.feed.length === 5 && B.feed[0].v === "b", "kill feed newest first");
	ok(C.dfClock(299.2) === "5:00" && C.dfClock(61) === "1:01" && C.dfClock(-3) === "0:00", "round clock");
	/* spawn spots: inside the world, high enough */
	var sr = C.rng(9); for (i = 0; i < 50; i++) { var sp = C.dfSpawn(sr, 2400, function () { return 40; }); ok(Math.abs(sp.x) <= 720 && Math.abs(sp.z) <= 720 && sp.y >= 290 && sp.y <= 490, "spawn " + i); }
	/* gun heat */
	var hs = { h: 0, jam: false }; for (i = 0; i < 60 * 3; i++) hs = C.dfHeat(hs.h, true, 1 / 60, hs.jam); ok(hs.jam, "holding the trigger 3 s jams the gun");
	for (i = 0; i < 30; i++) hs = C.dfHeat(hs.h, true, 1 / 60, hs.jam); ok(hs.jam, "still jammed while it cools");
	for (i = 0; i < 60 * 2; i++) hs = C.dfHeat(hs.h, false, 1 / 60, hs.jam); ok(!hs.jam, "cools down and works again");
	/* online: fire / down flags ride in spare bits of the same 68-byte packet; events cleaned */
	var pk2 = C.netDecode(C.netEncode({ slot: 2, seq: 1, t: 5, type: "jet", fire: true, down: false, thr: 1, flap: 0, p: [1, 2, 3], q: [0, 0, 0, 1], v: [0, 0, 0], w: [] }));
	ok(pk2.fire && !pk2.down && pk2.type === "jet", "fire flag in the packet"); ok(C.netEncode({ slot: 0, seq: 0, t: 0, type: "jet", p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0] }).byteLength === 68, "packet still 68 bytes");
	var old = C.netDecode(C.netEncode({ slot: 0, seq: 0, t: 0, type: "sports", brake: true, p: [0, 0, 0], q: [0, 0, 0, 1], v: [0, 0, 0] })); ok(old.brake && !old.fire && !old.down, "old packets read as not firing");
	ok(C.netClean({ t: "hit", v: 3, n: 500 }).n === C.DF.GUN.dmg * 2, "hit damage capped"); ok(C.netClean({ t: "hit", v: 3, n: 0 }) === null, "zero hit dropped");
	var dfe = C.netClean({ t: "df", on: 1, sec: 99999, left: 120, id: "a b!c" }); ok(dfe.on && dfe.sec === 1800 && dfe.id === "abc", "round event cleaned");
	var bb = C.netClean({ t: "dfb", rows: [{ s: 99, k: -4, d: 2 }], kf: { k: 1, v: 2 } }); ok(bb.rows[0].s === 15 && bb.rows[0].k === 0 && bb.kf.v === 2, "board event cleaned");
	ok(C.netClean({ t: "down", k: null }).k === -1, "down with no killer = crash");
})();
// ---------- fly through rings ----------
(function () {
	var g = { x: 0, y: 50, z: 0, nx: 0, ny: 0, nz: 1, r: 10 };
	var a = C.ringCross(g, [0, 50, -5], [0, 50, 5]); ok(a && a.pass && a.d < 1e-9 && Math.abs(a.t - 0.5) < 1e-9, "straight through the middle");
	ok(C.ringCross(g, [0, 50, 5], [0, 50, -5]) === null, "backwards through a ring does not count");
	ok(C.ringCross(g, [0, 50, -5], [0, 50, -1]) === null, "not there yet");
	var e = C.ringCross(g, [9.9, 50, -1], [9.9, 50, 1]); ok(e && e.pass, "just inside the rim"); var o = C.ringCross(g, [10.5, 50, -1], [10.5, 50, 1]); ok(o && !o.pass, "just outside = a miss");
	ok(C.ringCross(g, [400, 50, -1], [400, 50, 1]) === null, "crossing the plane far away is ignored");
	var tilt = { x: 0, y: 0, z: 0, nx: 0, ny: Math.SQRT1_2, nz: Math.SQRT1_2, r: 5 }, ti = C.ringCross(tilt, [0, -1, -1], [0, 1, 1]); ok(ti && ti.pass && ti.d < 1e-9, "a tilted ring");
	var p1 = C.ringPoints(0, 10, 0), p2 = C.ringPoints(9, 10, 0), p3 = C.ringPoints(0, 10, 4), p4 = C.ringPoints(0, 10, 50);
	ok(p1.pts === 250 && p1.bull, "dead centre = 100 + 100 + 50 bullseye"); ok(p2.pts === 110 && !p2.bull, "near the rim = 110"); ok(p3.pts === 500 && p3.mult === 2, "combo of 4 doubles it"); ok(p4.mult === 3, "combo stops at x3");
	// courses: every course on every world with air is inside the world, above the ground, with flyable turns and climbs
	/* the worlds with air (rings need it; on the Moon and Ceres the page refuses to start a course): the full checks; airless ones only stay inside */
	["moon", "ceres"].forEach(function (w) { var T = C.makeTerrain(w), lim = T.size / 2 - 160; C.RING_ORDER.forEach(function (id, ix) { C.ringCourse(id, T, 99 + ix).rings.forEach(function (r, k) { ok(Math.abs(r.x) <= lim && Math.abs(r.z) <= lim, "ring inside a small world " + w + id + k); }); }); });
	["earth", "mars", "jupiter"].forEach(function (w) {
		var T = C.makeTerrain(w), lim = T.size / 2 - 160;
		C.RING_ORDER.forEach(function (id, ix) {
			var R = C.RINGS[id], c = C.ringCourse(id, T, 1234 + ix), rs = c.rings;
			ok(rs.length >= R.n, "course " + w + " " + id + " has its rings");
			var c2 = C.ringCourse(id, T, 1234 + ix); ok(JSON.stringify(c2.rings) === JSON.stringify(rs), "same seed, same course " + w + " " + id);
			rs.forEach(function (r, k) {
				ok(isFinite(r.x + r.y + r.z + r.nx + r.ny + r.nz) && Math.abs(Math.hypot(r.nx, r.ny, r.nz) - 1) < 1e-9, "ring finite " + w + id + k);
				ok(Math.abs(r.x) <= lim && Math.abs(r.z) <= lim, "ring inside the world " + w + id + k);
				ok(r.y - T.height(r.x, r.z) >= R.clear - 0.01, "ring clears the ground " + w + id + k);
				if (k) {
					var p = rs[k - 1], dd = Math.hypot(r.x - p.x, r.z - p.z);
					ok((r.y - p.y) / dd <= R.up + 0.02, "climb flyable " + w + id + k);
					/* under the line between two rings: at least 60% of the clearance */
					for (var q = 1; q < 8; q++) { var f = q / 8, gx = p.x + (r.x - p.x) * f, gz = p.z + (r.z - p.z) * f; if (T.height(gx, gz) > p.y + (r.y - p.y) * f - R.clear * 0.5 - 0.01) { ok(false, "line clear " + w + id + k); break; } }
					if (k > 1 && R.mode !== "loop") { var a0 = Math.atan2(p.x - rs[k - 2].x, p.z - rs[k - 2].z), a1 = Math.atan2(r.x - p.x, r.z - p.z); ok(Math.abs(C.wrap(a1 - a0)) <= ((R.mode === "endless" ? 32 : R.mode === "slalom" ? Math.max(R.turn, 26) : R.turn) + 1) * Math.PI / 180, "turn flyable " + w + id + k); }
				}
			});
		});
	});
	// a run: fly straight down a line of rings
	var T2 = C.makeTerrain("earth"), line = { id: "easy", endless: false, rings: [0, 1, 2, 3].map(function (k) { return { x: 0, y: 60, z: k * 100, nx: 0, ny: 0, nz: 1, r: 10 }; }) };
	var st = C.ringNew(line), ev = [], t = 0;
	function fly(x, y, z0, z1) { for (var z = z0; z < z1; z += 5) { ev = ev.concat(C.ringStep(st, line, [x, y, z], [x, y, z + 5], t, t + 0.1)); t += 0.1; } }
	fly(0, 60, -20, 150); /* through rings 0 and 1 dead centre */
	ok(st.i === 2 && st.pass === 2 && st.combo === 2 && st.t0 != null && ev[0].t === "start", "two rings flown, clock started at ring 1");
	near(st.score, 250 + 313, 1, "score with a combo");
	fly(30, 60, 150, 250); /* past ring 2 off to the side (outside the rim, within FAR) */
	ok(st.miss === 1 && st.combo === 0 && st.i === 3, "missed ring counted, combo reset");
	fly(0, 60, 250, 320);
	ok(st.done && ev[ev.length - 1].t === "finish", "course finished");
	near(C.ringTime(st), 3 * 2 + C.RING.PEN, 0.2, "time = first to last ring + 5 s per miss");
	// skipping a ring: going through ring 2 straight after ring 0 counts ring 1 as missed
	var st2 = C.ringNew(line); t = 0;
	C.ringStep(st2, line, [0, 60, -1], [0, 60, 1], 0, 0.1); C.ringStep(st2, line, [0, 60, 199], [0, 60, 201], 2, 2.1);
	ok(st2.i === 3 && st2.miss === 1 && st2.pass === 2, "skipped ring = a miss, the far one still counts");
	// endless: rings keep coming, 3 misses ends it
	var ce = C.ringCourse("endless", T2, 99), n0 = ce.rings.length; ok(n0 >= C.RINGS.endless.n + C.RING.AHEAD, "endless starts with rings ahead");
	var y0 = ce.rings.slice(0, 5).map(function (r) { return r.y; }).join();
	ok(C.ringExtend(ce, T2, 5, n0 + 10) === 10 && ce.rings.length === n0 + 10, "endless adds rings"); ok(ce.rings.slice(0, 5).map(function (r) { return r.y; }).join() === y0, "flown rings never move");
	ok(ce.rings[ce.rings.length - 1].r < ce.rings[0].r, "endless rings shrink");
	var tw = function (rs, k) { return Math.abs(C.wrap(Math.atan2(rs[k].x - rs[k - 1].x, rs[k].z - rs[k - 1].z) - Math.atan2(rs[k - 1].x - rs[k - 2].x, rs[k - 1].z - rs[k - 2].z))); };
	ok(Math.max(tw(ce.rings, 2), tw(ce.rings, 3), tw(ce.rings, 4)) <= 17 * Math.PI / 180, "endless starts gentle");
	var se = C.ringNew(ce); ok(se.lives === 3, "3 lives");
	for (var k = 0; k < 3; k++) { var rr = ce.rings[k]; C.ringStep(se, ce, [rr.x - rr.nx * 2 + rr.nz * (rr.r + 5), rr.y - rr.ny * 2, rr.z - rr.nz * 2 - rr.nx * (rr.r + 5)], [rr.x + rr.nx * 2 + rr.nz * (rr.r + 5), rr.y + rr.ny * 2, rr.z + rr.nz * 2 - rr.nx * (rr.r + 5)], k, k + 0.1); }
	ok(se.done && se.miss === 3, "3 misses ends endless");
	// records: faster wins on a timed course, score on endless
	ok(C.ringBetter("easy", { t: 50, s: 10 }, { t: 51, s: 900 }) && !C.ringBetter("easy", { t: 52, s: 9999 }, { t: 51, s: 1 }), "timed course: faster is better");
	ok(C.ringBetter("endless", { t: 1, s: 900 }, { t: 99, s: 800 }) && C.ringBetter("easy", { t: 1, s: 1 }, null), "endless: more points is better");
	ok(C.ringKey("low", "earth", "jet", true) === "rings|low|earth|jet|e", "records key");
	// online ring races: events cleaned, board order, start spots
	var rr = C.netClean({ t: "rgr", on: true, c: "valley", seed: 123.7, cd: 99, pl: "x", id: "ab c!1" }); ok(rr && rr.c === "valley" && rr.seed === 123 && rr.cd === 10 && rr.pl === "" && rr.id === "abc1", "ring race start cleaned");
	ok(C.netClean({ t: "rgr", on: true, c: "nope", id: "a" }) === null, "unknown course refused"); ok(C.netClean({ t: "rgr", on: false, id: "a" }).on === false, "ring race stop");
	var rp = C.netClean({ t: "rgp", id: "a", i: 5000, p: -3, m: 2, sc: 1e9, tm: 99999, fin: 1 }); ok(rp.i === 999 && rp.p === 0 && rp.sc === 1e7 && rp.tm === 36000 && rp.fin, "ring progress clamped");
	var ro = C.ringRaceOrder([{ s: 0, i: 5, tm: 30 }, { s: 1, i: 12, fin: true, tm: 80 }, { s: 2, i: 12, fin: true, tm: 70 }, { s: 3, i: 7, tm: 40 }, { s: 4, i: 3, fin: true, out: true, tm: 20 }]);
	ok(ro.map(function (r) { return r.s; }).join("") === "21304", "ring race board: finished fastest first, then furthest");
	ok(C.ringRaceOrder([{ s: 0, sc: 100, i: 9 }, { s: 1, sc: 900, i: 3, out: true }], true)[0].s === 1, "endless race: most points first");
	ok(C.ringRaceSpot(0).back === 0 && C.ringRaceSpot(2).back === 160 && C.ringRaceSpot(2).up === 20, "start spots in a line behind ring 1");
	// easy flying: low down in a ring race it does not slow down for a landing
	var es = { pitch: 0, bank: 0, V: 45, vs: 0, alpha: 0.05, q: 0, p: 0, beta: 0, agl: 12, aglA: 12, y: 20, ground: false, vs0: 25, vRot: 28, top: 70, aLim: 0.26 };
	var land = C.easyPilot({}, es, { climb: 0, turn: 0, spd: 0.6 }, 1 / 60), race = C.easyPilot({}, es, { climb: 0, turn: 0, spd: 0.6, race: true }, 1 / 60);
	ok(race.thr > land.thr && race.flap !== 2, "race flag keeps the speed low down");
})();

// ---- 2026-12-14: fighter + airliner, the long airport runway, missions ----
(function () {
	var F = C.CARS.fighter, AL = C.CARS.airliner;
	ok(C.PLANE_ORDER.slice(0, 2).join() === "plane,jet" && C.PLANE_ORDER.indexOf("fighter") > 1 && C.PLANE_ORDER.indexOf("airliner") > 1, "new planes at the end of the plane list");
	["sports", "kart", "plane", "jet", "sedan", "fire"].forEach(function (k, i) { ok(C.NET.TYPES.indexOf(k) === [0, 7, 8, 9, 10, 20][i], "online type index of " + k + " unchanged"); });
	ok(C.NET.TYPES.indexOf("fighter") === 21 && C.NET.TYPES.indexOf("airliner") === 22, "new planes on the end of the online list");
	var pk = C.netDecode(C.netEncode({ slot: 1, seq: 2, t: 3, type: "airliner", thr: 0.5, flap: 1, p: [1, 2, 3], q: [0, 0, 0, 1], v: [0, 0, 0], w: [] })); ok(pk && pk.type === "airliner", "airliner goes over the wire");
	// afterburner: dry thrust up to 85% throttle, the rest lights it
	near(C.thrust(F.fly, 0, C.AB), F.fly.T0, 1e-6, "dry thrust at 85%"); near(C.thrust(F.fly, 0, 1), F.fly.Tab, 1e-6, "afterburner thrust at 100%");
	ok(!C.afterburner(F.fly, 0.8) && C.afterburner(F.fly, 0.95) && !C.afterburner(C.CARS.jet.fly, 1), "afterburner only on the fighter, only at full throttle");
	// the drag rise near the speed of sound
	ok(C.waveDrag(250) === 0 && C.waveDrag(330) > 0.005 && C.waveDrag(400) > C.waveDrag(340), "wave drag grows through Mach 1");
	near(C.stallSpeed(AL.fly, AL.mass, 9.81, 1.225, 2) * 3.6, 205, 25, "airliner stalls near 205 km/h with landing flaps (737: ~200)");
	near(C.stallSpeed(F.fly, F.mass, 9.81, 1.225, 0) * 3.6, 245, 35, "fighter stalls near 245 km/h clean");
	var tf = C.topSpeed(F.fly, F.mass, 9.81, 1.225); ok(tf > 335 && tf < 420, "fighter goes faster than sound at sea level, but not much (" + Math.round(tf * 3.6) + " km/h)");
	ok(C.topSpeed(AL.fly, AL.mass, 9.81, 1.225) > C.stallSpeed(AL.fly, AL.mass, 9.81, 1.225, 0) * 2, "airliner cruises well above its stall speed");
	ok(C.stallSpeed(AL.fly, AL.mass, 3.71, 0.02, 0) * 3.6 > 1000, "Mars: the airliner would need over 1,000 km/h");
	ok(AL.fly.I[0] / C.CARS.plane.fly.I[0] > 1000, "the airliner is heavy to pitch");
	// both get off the ground well inside the airport runway (2-D take-off roll)
	[["fighter", F], ["airliner", AL]].forEach(function (q) {
		var A = q[1].fly, r = fly2d(A, q[1].mass, 60, function (s) { var v = Math.hypot(s.vx, s.vy); return { thr: 1, flap: 1, elev: v > A.vRot ? Math.max(-0.4, Math.min(0.6, (0.14 - s.th) * 3 - s.q)) : 0 }; });
		ok(r.liftX != null && r.liftX < C.AIRPORT.len - 250, q[0] + " lifts off inside the airport runway (" + Math.round(r.liftX) + " m of " + C.AIRPORT.len + ")");
		ok(r.y > 100, q[0] + " climbs away (" + Math.round(r.y) + " m after 60 s)");
	});
	// two runways: both flat, the airport valley open from edge to edge
	var T = C.makeTerrain("earth");
	[-0.49, -0.25, 0, 0.25, 0.49].forEach(function (f) { near(T.height(C.AIRPORT.x + f * C.AIRPORT.len, C.AIRPORT.z + 10), 0, 1e-9, "airport runway flat at " + f); });
	ok(Math.abs(T.height(-1100, C.AIRPORT.z)) < 12 && Math.abs(T.height(1150, C.AIRPORT.z)) < 15, "the valley runs out to both map edges");
	ok(C.onRunway(C.AIRPORT.x + 800, C.AIRPORT.z) === C.AIRPORT && C.onRunway(C.RUNWAY.x, C.RUNWAY.z) === C.RUNWAY && !C.onRunway(0, 0), "which runway");
	ok(C.runwayFor("airliner") === C.AIRPORT && C.runwayFor("fighter") === C.AIRPORT && C.runwayFor("plane") === C.RUNWAY, "big planes start on the long runway");
	// missions: every one plans, has a real vehicle + world, and its points are where cars can get
	var ids = {};
	C.MISSIONS.forEach(function (m) {
		ok(!ids[m.id] && C.CARS[m.car] && C.WORLDS[m.world] && m.limit > 0 && m.stars && C.MISSION_CH.some(function (c) { return c[0] === m.ch; }), "mission " + m.id + " is complete"); ids[m.id] = 1;
		var ter = C.makeTerrain(m.world), pl = C.missionPlan(m, ter);
		ok(pl.steps.length || pl.coins || m.chase || m.goals || m.dogfight, "mission " + m.id + " has something to do");
		pl.steps.forEach(function (s, i) {
			if (s.x == null) return;
			ok(Math.abs(s.x) < ter.size / 2 - 60 && Math.abs(s.z) < ter.size / 2 - 60, m.id + " step " + i + " on the map");
			if (s.ground && !C.isPlane(m.car)) { var h = ter.height(s.x, s.z), sl = 0; for (var a = 0; a < 6.3; a += 0.5) sl = Math.max(sl, Math.abs(ter.height(s.x + 8 * Math.cos(a), s.z + 8 * Math.sin(a)) - h)); ok(sl < 3.5, m.id + " step " + i + " on gentle ground (" + sl.toFixed(1) + " m in 8 m)"); }
			if (!s.ground && s.t === "go") ok(s.y > ter.height(s.x, s.z) + 20 && s.nx != null, m.id + " air gate " + i + " is in the air and faces somewhere");
		});
		if (pl.coins) { ok(pl.coins.length === m.coins.n, m.id + " has all its coins"); ok(JSON.stringify(C.missionPlan(m, ter).coins) === JSON.stringify(pl.coins), m.id + " coins are the same every time"); }
	});
	ok(C.MISSIONS.length >= 15 && C.mission("oval") && !C.mission("nope"), "mission lookup");
	// playing a ground mission: two stops, cargo, time stars
	var bm = C.mission("bread"), bp = C.missionPlan(bm, null), bs = C.missionNew(bm, bp), t = 0, ev;
	function tick(s) { t += 0.1; s.t = t; s.dt = 0.1; return C.missionStep(bs, bm, bp, s); }
	ev = tick({ p: [0, 0, 0], v: 10, ground: true, g: 1 }); ok(ev[0].t === "start" && bs.i === 0, "mission clock starts");
	var b0 = bp.steps[0];
	for (var k = 0; k < 25; k++) ev = tick({ p: [b0.x, 0, b0.z], v: 0.5, ground: true, g: 1 });
	ok(bs.i === 1 && bs.loaded, "stopped long enough at the bakery: loaded");
	ev = tick({ p: [0, 0, 0], v: 20, ground: true, g: 4.5 }); ok(bs.fail && /cargo/.test(bs.fail), "a hard knock with cargo fails it");
	bs = C.missionNew(bm, bp); t = 0; tick({ p: [0, 0, 0], v: 0, ground: true, g: 1 });
	bp.steps.forEach(function (s) { for (var j = 0; j < 30 && !bs.done; j++) tick({ p: [s.x, 0, s.z], v: 0, ground: true, g: 1 }); });
	ok(bs.done && bs.stars === 3, "quick delivery = 3 stars (" + bs.stars + ")");
	near(C.missionStars(bm, { time: 70 }), 2, 0, "70 s = 2 stars"); near(C.missionStars(bm, { time: 170 }), 1, 0, "slow = 1 star");
	// the forklift: lift speed and limits, what it can carry, the warehouse mission
	{ var F = C.CARS.forklift, st = { h: 0.2, v: 0, tilt: 0 }, n = 0; while (st.h < F.fork.max && n < 2000) { C.forkStep(st, F.fork, 1, 1 / 60); n++; } ok(st.h === F.fork.max && n / 60 > 3.5 && n / 60 < 6, "up to the top in a few seconds: " + n / 60);
		for (n = 0; n < 60; n++) C.forkStep(st, F.fork, 0, 1 / 60); ok(st.h === F.fork.max && st.v === 0 && st.on && st.tilt > 0.05, "stays up, tilted back");
		for (n = 0; n < 600; n++) C.forkStep(st, F.fork, -1, 1 / 60); ok(st.h === F.fork.low && !st.on && st.tilt < 0.01, "all the way down: prongs let go"); C.forkStep(st, F.fork, 1, 1 / 60); ok(st.on, "solid again as soon as they rise");
		ok(C.forkLimit(F, 1.5) > 1700 && C.forkLimit(F, 1.5) < C.CARS.bus.mass && C.forkLimit(F, 2) < C.forkLimit(F, 1), "a car yes, a bus no");
		var wm = C.mission("forklift"), wp = C.missionPlan(wm, T), ws = C.missionNew(wm, wp), z = wp.steps[0]; ok(wm.cargo.length === z.n && wm.cargo.every(function (q) { return Math.hypot(q[0] - z.x, q[1] - z.z) > z.r + 5; }), "the pallets start outside the circle");
		var W1 = function (tt, c) { return C.missionStep(ws, wm, wp, { t: tt, dt: 0.1, p: [0, 0, 0], v: 0, ground: true, g: 1, cargo: c }); }; W1(0, 0); var e1 = W1(1, 1); ok(e1.some(function (e) { return e.t === "cargo" && e.n === 1; }) && /1 \/ 3/.test(C.missionGoalText(wm, wp, ws)), "one delivered"); W1(2, 0); ok(ws.n === 0, "taken out again: not counted"); for (n = 0; n < 8; n++) W1(60 + n * 0.1, 3); ok(ws.done && ws.stars === 3, "all three: done"); }
	Object.keys(C.OBJECTS).forEach(function (k) { var o = C.OBJECTS[k]; if (o.shape === "multi") o.cols.forEach(function (b) { [0, 1, 2].forEach(function (i) { ok(Math.abs(b[i + 3]) + b[i] <= o.size[i] / 2 + 0.36, k + " box inside its size"); }); }); });
	// flying through an air gate: the closest point of the move counts
	// the parking test: the spaces fit the car, no parked car stands in one, sloppy or unfinished parking does not count, pushing a car fails
	var pm = C.mission("parking"), pp0 = C.missionPlan(pm, T), ps = C.missionNew(pm, pp0), ptt = 0, pd = C.CARS[pm.car];
	var pk = function (x, z, yaw, push, v) { ptt += 0.2; return C.missionStep(ps, pm, pp0, { t: ptt, dt: 0.2, p: [x, 0, z], v: v || 0, ground: true, g: 1, yaw: yaw, push: push || 0 }); };
	pp0.steps.forEach(function (g, i) {
		ok(g.len > pd.l + 1 && g.wid > pd.w + 0.6, "space " + i + " is big enough"); pm.parked.forEach(function (q) { var d = C.CARS[q[0]], al = Math.abs(Math.sin(q[4])) > 0.5, hx = (al ? d.l : d.w) / 2, hz = (al ? d.w : d.l) / 2, gl = Math.abs(Math.sin(g.yaw)) > 0.5, gx = (gl ? g.len : g.wid) / 2, gz = (gl ? g.wid : g.len) / 2; ok(Math.abs(q[2] - g.x) >= hx + gx - 0.01 || Math.abs(q[3] - g.z) >= hz + gz - 0.01, "parked " + q[0] + " is not in space " + i); });
		for (var a = 0; a < 6; a++) pk(g.x, g.z, g.yaw + 0.5); ok(ps.i === i, "crooked does not count"); for (a = 0; a < 6; a++) pk(g.x, g.z, g.yaw, 0, 2); ok(ps.i === i, "rolling through does not count");
		for (a = 0; a < 6 && ps.i === i; a++) pk(g.x, g.z, g.yaw + (i % 2 ? Math.PI : 0)); ok(ps.i === i + 1, "parked in space " + i);
	}); ok(ps.done && ps.stars === 3, "parking test done");
	ps = C.missionNew(pm, pp0); pk(0, 0, 0); pk(0, 0, 0, 0.9); ok(/pushed/.test(ps.fail), "pushing a parked car fails");
	var um = C.mission("busround"), pax = 0; um.steps.forEach(function (q) { pax += (q.on || 0) - (q.off || 0); ok(pax >= 0, "nobody gets off an empty bus"); }); ok(pax === 0, "everybody got off the bus");
	ok(C.MISSIONS.every(function (q) { return typeof q.start === "string" || q.start.at || q.start.air; }), "every mission has a start");
	var fm = C.mission("first"), fp = C.missionPlan(fm, T), fs = C.missionNew(fm, fp), g0 = fp.steps[0];
	C.missionStep(fs, fm, fp, { t: 0, p: [g0.x - 50, g0.y, g0.z], ground: false });
	C.missionStep(fs, fm, fp, { t: 1, pp: [g0.x - 20, g0.y + 5, g0.z], p: [g0.x + 20, g0.y + 5, g0.z], ground: false });
	ok(fs.i === 1, "flew through gate 1 between two ticks");
	C.missionStep(fs, fm, fp, { t: 2, pp: [0, 300, 0], p: [10, 300, 0], ground: false }); ok(fs.i === 1, "far away: still on gate 2");
	// landing: soft touchdown on the right runway, roll to a stop = stars by the sink rate
	var lm = C.mission("glide"), lp = C.missionPlan(lm, T), ls = C.missionNew(lm, lp), R = C.RUNWAY;
	C.missionStep(ls, lm, lp, { t: 0, p: [R.x - 400, 50, R.z], ground: false, agl: 50 });
	C.missionStep(ls, lm, lp, { t: 20, p: [R.x - 100, 1, R.z], ground: true, v: 30, touch: { sink: 0.8, rw: R } });
	ok(!ls.done && ls.sink === 0.8, "touched down, still rolling");
	C.missionStep(ls, lm, lp, { t: 30, p: [R.x + 80, 1, R.z], ground: true, v: 3 }); ok(ls.done && ls.stars === 3, "a butter landing = 3 stars");
	var l2 = C.missionNew(lm, lp); C.missionStep(l2, lm, lp, { t: 0, p: [0, 0, 0] }); C.missionStep(l2, lm, lp, { t: 5, p: [R.x, 1, R.z + 60], ground: true, v: 20, touch: { sink: 1, rw: null } }); ok(l2.sink == null, "landing on the grass does not count");
	ok(C.missionStars(lm, { sink: 2 }) === 2 && C.missionStars(lm, { sink: 4 }) === 1 && C.missionStars(lm, { sink: 7 }) === 0, "landing stars");
	// coins, chase, stunts, dogfight
	var cm = C.mission("coins"), cp = C.missionPlan(cm, T), cs = C.missionNew(cm, cp);
	cp.coins.forEach(function (q, k) { C.missionStep(cs, cm, cp, { t: k, p: [q.x + 1, q.y, q.z], ground: true }); }); ok(cs.done && cs.n === cm.coins.n, "all coins picked up");
	var hm = C.mission("chase"), hp = C.missionPlan(hm, T), hs = C.missionNew(hm, hp);
	for (var j = 0; j < 400 && !hs.done; j++) C.missionStep(hs, hm, hp, { t: j * 0.1, dt: 0.1, p: [0, 0, 0], chaseD: j % 2 ? 10 : 40 }); ok(hs.done && hs.near >= hm.chase.need, "chase: close for long enough in total");
	var sm = C.mission("stunt"), sp = C.missionPlan(sm, T), ss = C.missionNew(sm, sp);
	C.missionStep(ss, sm, sp, { t: 0, p: [0, 0, 0] }); C.missionStep(ss, sm, sp, { t: 5, p: [0, 0, 0], air: { t: 3, dist: 40, flip: false } });
	ok(ss.n === 2 && !ss.done, "a long jump ticks two tricks"); C.missionStep(ss, sm, sp, { t: 200, p: [0, 0, 0] }); ok(ss.done && ss.stars === 2, "time up with 2 tricks = 2 stars");
	var dm = C.mission("bandits"), ds = C.missionNew(dm, C.missionPlan(dm, T)); ok(C.missionDogfight(ds, dm, 3) === 2 && ds.done, "3 kills = 2 stars");
	ok(C.missionDogfight(C.missionNew(dm, {}), dm, 0) === 0, "no kills = failed");
	// crash fails, time limit fails
	var w = C.missionNew(bm, bp); C.missionStep(w, bm, bp, { t: 0, p: [0, 0, 0], wreck: true }); ok(w.fail, "wrecked = failed");
	var tl = C.missionNew(bm, bp); C.missionStep(tl, bm, bp, { t: 0, p: [0, 0, 0] }); C.missionStep(tl, bm, bp, { t: bm.limit + 1, p: [0, 0, 0] }); ok(/Time/.test(tl.fail), "time up = failed");
	// saved progress + chapters
	var P = {}; ok(!C.missionUnlocked(P, "air") && C.missionUnlocked(P, "road") && C.missionUnlocked(P, "space", true), "chapters start locked");
	ok(C.missionSave(P, bm, { stars: 2, time: 80 }) && P.bread.s === 2, "first result saved");
	ok(!C.missionSave(P, bm, { stars: 1, time: 60 }) && P.bread.s === 2, "fewer stars never replace more");
	ok(C.missionSave(P, bm, { stars: 2, time: 75 }) && P.bread.t === 75, "same stars, faster time saved");
	P.oval = { s: 3 }; P.coins = { s: 1 }; ok(C.missionTotal(P) === 6 && C.missionUnlocked(P, "air"), "6 stars open the air chapter");
})();
// ---------- helicopter (2026-12-15) ----------
(function () {
	var d = C.CARS.heli, A = d.fly, H = A.heli, m = d.mass;
	ok(C.isPlane("heli") && C.isHeli("heli") && !C.isHeli("plane"), "heli is an aircraft with a rotor");
	ok(C.NET.TYPES.indexOf("heli") === 23 && C.NET.TYPES[C.NET.TYPES.length - 1] === "forklift" && C.NET.TYPES.indexOf("fighter") === 21 && C.NET.TYPES.indexOf("airliner") === 22, "new vehicles on the end of the network types, old indexes kept");
	ok(C.runwayFor("heli") === C.RUNWAY, "heli starts at the small runway");
	ok(C.stallSpeed(A, m, 9.81, 1.225, 0) === 0 && C.topSpeed(A, m, 9.81, 1.225) === H.vMax, "needs no speed to fly, tops out near " + H.vMax + " m/s");
	near(C.heliHover(H, m, 9.81, 1.225, 99), 0.57, 0.03, "hover takes about 57% collective at sea level");
	ok(C.heliHover(H, m, 9.81, 1.225, 1) < C.heliHover(H, m, 9.81, 1.225, 99), "ground effect: easier to hover low");
	ok(C.stallSpeed(A, m, 1.62, 0, 0) === Infinity && C.topSpeed(A, m, 3.71, 0.02) === 0, "no hover on the Moon or Mars");
	var o = C.heliAir(H, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { coll: 0.5, cp: 1 }, 0, 50); ok(o.F.y === 0 && o.T.x === 0, "no air = no thrust, no control");
	o = C.heliAir(H, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { coll: 0, cp: -1 }, 1.225, 50); ok(o.T.x > 0, "cyclic forward tips the nose down");
	o = C.heliAir(H, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { coll: 0, cr: 1 }, 1.225, 50); ok(o.T.z > 0, "cyclic right rolls right");
	o = C.heliAir(H, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { coll: 0.6 }, 1.225, 50); ok(o.T.y < 0, "the main rotor twists the cabin (the tail rotor has to cancel it)");
	// a rigid-body sim flown by the easy pilot: take off, hover, fly forward, turn, stop, land
	function qm(a, b) { return [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]]; }
	function rot(q, v) { var p = qm(qm(q, [0, v[0], v[1], v[2]]), [q[0], -q[1], -q[2], -q[3]]); return [p[1], p[2], p[3]]; }
	function inv(q, v) { return rot([q[0], -q[1], -q[2], -q[3]], v); }
	var q = [1, 0, 0, 0], p = [0, 0.5, 0], v = [0, 0, 0], w = [0, 0, 0], P = {}, dt = 1 / 120, g = 9.81, last = null, maxTilt = 0;
	function step(inp) {
		var vb = inv(q, v), wb = inv(q, w), f = rot(q, [0, 0, 1]), u = rot(q, [0, 1, 0]), at = C.attitude({ x: f[0], y: f[1], z: f[2] }, { x: u[0], y: u[1], z: u[2] });
		var h = Math.atan2(f[0], f[2]), vf = v[0] * Math.sin(h) + v[2] * Math.cos(h), vr = -(v[0] * Math.cos(h) - v[2] * Math.sin(h)), ground = p[1] <= 0.5 && v[1] <= 0.01;
		var st = { pitch: at.pitch, bank: at.bank, q: -wb[0], p: wb[2], r: -wb[1], hdg: h, vf: vf, vr: vr, vs: v[1], y: p[1], agl: p[1], ground: ground, hov: C.heliHover(H, m, g, 1.225, p[1]) };
		var c = inp.real ? inp.real(st) : C.heliPilot(P, st, inp, H, dt);
		var o = C.heliAir(H, { x: vb[0], y: vb[1], z: vb[2] }, { x: wb[0], y: wb[1], z: wb[2] }, c, 1.225, p[1]), F = rot(q, [o.F.x, o.F.y, o.F.z]);
		v[0] += F[0] / m * dt; v[1] += (F[1] / m - g) * dt; v[2] += F[2] / m * dt;
		wb[0] += o.T.x / A.I[0] * dt; wb[1] += o.T.y / A.I[1] * dt; wb[2] += o.T.z / A.I[2] * dt;
		if (ground) { wb = [0, 0, 0]; v[0] *= 0.9; v[2] *= 0.9; }
		w = rot(q, wb); for (var i = 0; i < 3; i++) p[i] += v[i] * dt; if (p[1] < 0.5) { p[1] = 0.5; if (v[1] < 0) v[1] = 0; }
		var a = Math.hypot(w[0], w[1], w[2]) * dt; if (a > 0) { var n0 = Math.hypot(w[0], w[1], w[2]), dq = [Math.cos(a / 2), w[0] / n0 * Math.sin(a / 2), w[1] / n0 * Math.sin(a / 2), w[2] / n0 * Math.sin(a / 2)]; q = qm(dq, q); var nq = Math.hypot(q[0], q[1], q[2], q[3]); q = q.map(function (x) { return x / nq; }); }
		maxTilt = Math.max(maxTilt, Math.abs(at.bank)); last = { vf: vf, vr: vr, h: h, at: at, c: c };
	}
	function run(s, inp) { for (var k = 0; k < s / dt; k++) step(inp); }
	run(2, {}); ok(p[1] === 0.5 && last.c.coll === 0, "sits still on the skids with nothing pressed");
	run(8, { up: 1 }); ok(p[1] > 40 && Math.abs(v[1] - 7) < 1, "climbs at about 7 m/s (" + p[1].toFixed(1) + " m)");
	run(6, {}); var y0 = p[1]; run(4, {}); ok(Math.abs(p[1] - y0) < 1.5 && Math.hypot(v[0], v[2]) < 0.5, "lets go = holds its height and hovers");
	run(20, { fwd: 1 }); ok(last.vf > 45 && last.vf < H.vMax + 3 && Math.abs(p[1] - y0) < 5, "forward flight near " + last.vf.toFixed(0) + " m/s holding height");
	var h0 = last.h; run(8, { fwd: 1, turn: 1 }); var dh = Math.atan2(Math.sin(last.h - h0), Math.cos(last.h - h0)); ok(dh < -0.5 && last.at.bank > 0.2, "turning right banks right and swings the nose round (" + (dh * 57.3).toFixed(0) + "°)");
	run(15, {}); ok(Math.hypot(v[0], v[2]) < 3, "stops by itself and hovers");
	h0 = last.h; run(3, { turn: -1 }); dh = Math.atan2(Math.sin(last.h - h0), Math.cos(last.h - h0)); ok(dh > 1, "spins on the spot in a hover");
	run(5, { side: 1 }); ok(last.vr > 8, "slides sideways");
	run(6, { fwd: -1 }); ok(last.vf < -10, "flies backwards");
	run(30, { up: -1 }); ok(p[1] === 0.5 && last.c.coll === 0, "comes down and settles on the skids");
	ok(maxTilt < 1.0, "never banks past 57 degrees");
	// realistic flying (2026-12-15, /edits baab87720cef): power from the keys eases back when let go, and the stick levels itself
	ok(C.heliPower(0.5, 1, 0.57, 1) > 0.9 && C.heliPower(0.5, -1, 0.57, 1) < 0.1, "holding power up / down moves it");
	ok(Math.abs(C.heliPower(1, 0, 0.57, 10) - (0.57 - C.HELI_IDLE)) < 1e-9, "let go of full power: it eases back to a little under a hover");
	ok(C.heliPower(0.2, 0, 0.57, 5) === 0.2, "let go of low power: it does not creep back up");
	ok(C.heliPower(0.8, 0, Infinity, 10) === 0, "no air (no hover possible): the power runs down to nothing");
	var hv = C.heliHover(H, m, 9.81, 1.225, 99);
	var as = C.heliAssist({ pitch: -0.3, bank: 0.2, q: 0, p: 0, r: 0 }, {}, H, hv); ok(as.cp > 0 && as.cr < 0 && as.ped < 0, "stick let go: it pulls the nose up, rolls back level and the tail rotor cancels the twist");
	as = C.heliAssist({ pitch: 0, bank: 0, q: 0, p: 0, r: 0 }, { cp: -1, cr: 1, ped: 1 }, H, hv); ok(as.cp < -0.5 && as.cr > 0.5 && as.ped > 0, "pushing the stick leans it that way");
	as = C.heliAssist({ pitch: -0.6, bank: 0.8, q: 0, p: 0, r: 0 }, { cp: -1, cr: 1 }, H, hv); ok(as.cp > 0 && as.cr < 0, "leaning past the limit: it stops leaning further even with the stick held");
	o = C.heliAir(H, { x: 0, y: 5, z: 0 }, { x: 0, y: 0, z: 0 }, { coll: hv }, 1.225, 50); var o0 = C.heliAir(H, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { coll: hv }, 1.225, 50); ok(o.F.y < o0.F.y - 3000, "climbing through the disc takes lift away (no rocket climbs)");
	q = [1, 0, 0, 0]; p = [0, 0.5, 0]; v = [0, 0, 0]; w = [0, 0, 0]; maxTilt = 0;
	var thr = 0, key = 0, cyc = { cp: 0, cr: 0, ped: 0 };
	function real(st) { thr = C.heliPower(thr, key, st.hov, dt); if (st.ground && thr < st.hov) return { coll: thr, cp: 0, cr: 0, ped: 0 }; var a = C.heliAssist(st, cyc, H, thr); a.coll = thr; return a; }
	key = 1; run(4, { real: real }); var vsMax = 0; key = 1; for (var k2 = 0; k2 < 4 / dt; k2++) { step({ real: real }); vsMax = Math.max(vsMax, v[1]); }
	ok(p[1] > 20 && vsMax < 16, "full power climbs, but not like a rocket (top climb " + vsMax.toFixed(1) + " m/s)");
	key = 0; run(6, { real: real }); ok(v[1] < -0.5 && v[1] > -4, "let go of power: it slowly loses height (" + v[1].toFixed(1) + " m/s)");
	ok(Math.abs(last.at.pitch) < 0.1 && Math.abs(last.at.bank) < 0.1 && Math.abs(w[1]) < 0.15, "hands off: it stays level and the nose does not spin");
	key = 1; run(2.5, { real: real }); key = 0; thr = last.c.coll; cyc = { cp: -1, cr: 0, ped: 0 }; run(2, { real: real }); var spd = Math.hypot(v[0], v[2]);
	ok(spd > 3, "push the stick forward: it tilts and speeds up (" + spd.toFixed(1) + " m/s)");
	ok(Math.abs(last.at.pitch) < 0.55, "full stick forward: it leans to about 25 degrees, never flips (" + (last.at.pitch * 57.3).toFixed(0) + "°)");
	run(6, { real: real }); ok(Math.abs(last.at.pitch) < 0.55 && p[1] > 3, "still holding the stick: steady lean, still flying");
	spd = Math.hypot(v[0], v[2]);
	cyc = { cp: 0, cr: 0, ped: 0 }; run(10, { real: real }); ok(Math.hypot(v[0], v[2]) < spd * 0.5 && Math.abs(last.at.pitch) < 0.2, "let go of the stick: it levels and slows to a stop (" + Math.hypot(v[0], v[2]).toFixed(1) + " m/s)");
	run(60, { real: real }); ok(p[1] === 0.5, "power left alone: it comes back down to the ground");
})();
console.log(bad ? bad + " of " + n + " checks failed" : "all " + n + " checks passed"); process.exit(bad ? 1 : 0);
