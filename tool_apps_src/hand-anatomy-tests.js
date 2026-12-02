/* node tool_apps_src/hand-anatomy-tests.js */
const H = require("./hand-anatomy/lib.js");
let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log("FAIL:", m); } }
function near(a, b, tol, m) { ok(Math.abs(a - b) <= tol, m + " (got " + a + ", want " + b + " +-" + tol + ")"); }
const D = H.D2R;
const deg = (a) => a.map((x) => x * D);
function solveWith(mod) { const c = H.defaults(); if (mod) mod(c); return H.solve(c); }

/* geometry */
{ const P = H.pose([0, 0, 0, 0]); near(P.J[4][0], 10 + 68 + 40 + 23 + 18, 1e-9, "straight finger length"); near(P.J[4][1], 0, 1e-9, "straight finger lies on the x axis");
  const Q = H.pose(deg([0, 90, 0, 0])); ok(Q.J[2][1] < -39 && Math.abs(Q.J[2][0] - Q.J[1][0]) < 1e-6, "bending the knuckle 90 degrees points P1 towards the palm (-y)");
  const W = H.pose(deg([30, 0, 0, 0])); ok(W.J[1][1] > 0, "wrist extension tilts the hand to the back (+y)");
  const p = H.at(H.pose([0, 0, 0, 0]), 1, 10, -7); near(p[0], 88, 1e-9, "point on P1 x"); near(p[1], -7, 1e-9, "point on P1 y"); }

/* lever arms with intact pulleys: textbook values (An et al. 1983: MCP ~10, PIP ~7.5, DIP ~5 mm for FDP; FDS larger at the MCP, nothing at the DIP) */
{ const c = H.defaults(), a = deg([0, 0, 0, 0]);
  near(H.arm("fdp", a, c, 1), 9.5, 0.6, "FDP knuckle lever arm"); near(H.arm("fdp", a, c, 2), 7.5, 0.6, "FDP middle-joint lever arm"); near(H.arm("fdp", a, c, 3), 5, 0.6, "FDP end-joint lever arm");
  ok(H.arm("fds", a, c, 1) > H.arm("fdp", a, c, 1), "FDS has the bigger lever at the knuckle"); ok(H.arm("fds", a, c, 3) === 0, "FDS does not cross the end joint");
  for (const t of [0, 30, 60, 90]) { const r = H.arm("fdp", deg([0, t, t, Math.min(t, 75)]), c, 2); ok(r >= 7.5 - 1e-9 && r < 9, "intact pulleys keep the PIP lever arm near 7.5 mm at " + t + " degrees (" + r.toFixed(2) + ")"); } }

/* excursion: total FDP pull for a full fist 30-40 mm (Brand; Wehbe & Hunter 1985 measured about 32-40 mm) and it grows steadily */
{ const ex = H.excursionCurve("fdp", H.defaults(), 20), tot = ex[ex.length - 1].mm; ok(tot > 30 && tot < 42, "FDP excursion for a full fist (" + tot.toFixed(1) + " mm)");
  let mono = true; for (let i = 1; i < ex.length; i++) if (ex[i].mm < ex[i - 1].mm - 1e-9) mono = false; ok(mono, "excursion grows as the finger bends");
  const fds = H.excursionCurve("fds", H.defaults(), 20), tf = fds[fds.length - 1].mm; ok(tf < tot, "FDS needs less pull (does not cross the end joint): " + tf.toFixed(1));
  const exc = H.excursionNow("fdp", deg([0, 30, 0, 0]), H.defaults()); near(exc, 9.5 * 30 * D, 0.4, "30 degrees at the knuckle alone = lever arm x angle"); }

/* bowstringing: cut pulleys -> bigger lever arms when bent, same when straight; more pull needed for the same bend */
{ const c0 = H.defaults(), cA2 = H.conditionCfg("a2"), cA4 = H.conditionCfg("a4"), cNo = H.conditionCfg("none"), a = deg([0, 70, 90, 60]);
  near(H.arm("fdp", deg([0, 0, 0, 0]), cA2, 1), 9.5, 0.01, "A2 cut: no change when straight");
  ok(H.arm("fdp", a, cA2, 1) > 1.2 * H.arm("fdp", a, c0, 1), "A2 cut: knuckle lever arm grows when bent");
  ok(H.arm("fdp", a, cA4, 3) > 1.3 * H.arm("fdp", a, c0, 3), "A4 cut: end-joint lever arm grows when bent");
  ok(H.arm("fdp", a, cA4, 2) > H.arm("fdp", a, c0, 2), "A4 cut: middle-joint lever arm grows too");
  ok(H.arm("fdp", a, cNo, 1) > 2 * H.arm("fdp", a, c0, 1), "all pulleys cut: big bowstringing");
  ok(H.arm("fdp", a, cNo, 1) <= 24 + 1e-9, "the skin limits how far the tendon can lift");
  const a1 = H.conditionCfg("a1"); ok(H.arm("fdp", a, a1, 1) < H.arm("fdp", a, cA2, 1), "A1 cut matters less than A2 cut");
  const t0 = H.excursionCurve("fdp", c0, 10), t1 = H.excursionCurve("fdp", H.conditionCfg("a24"), 10); ok(t1[10].mm > t0[10].mm + 5, "A2 + A4 cut: a fist needs much more tendon pull");
  const cr = H.defaults(); cr.pulleys.C1 = false; near(H.arm("fdp", a, cr, 2), H.arm("fdp", a, c0, 2), 3, "a cruciate pulley alone changes little"); }

/* the balance solver */
{ const r = solveWith(); near(r.deg[1], H.REST[1], 3, "relaxed knuckle"); near(r.deg[2], H.REST[2], 3, "relaxed middle joint"); near(r.deg[3], H.REST[3], 4, "relaxed end joint");
  const f = solveWith((c) => { c.pull.fdp = 30; c.pull.fds = 28; }); ok(f.deg[1] > 80 && f.deg[2] > 95 && f.deg[3] > 50, "full pull makes a fist " + f.deg.map((x) => x.toFixed(0)));
  ok(f.T.fdp > 5 && f.T.fds > 5, "both flexors carry force in a fist");
  const p = solveWith((c) => { c.pull.fdp = 22; }); ok(p.deg[3] > 45 && p.deg[2] > 60, "FDP alone bends the end joint and the middle joint");
  const s = solveWith((c) => { c.pull.fds = 18; }); ok(s.deg[2] > 60 && s.deg[3] < 5, "FDS alone bends the middle joint but not the end joint");
  const e = solveWith((c) => { c.pull.edc = 10; c.pull.int = 4; }); ok(Math.abs(e.deg[1]) < 10 && e.deg[2] < 5, "extensor + small muscles straighten the finger");
  const t = solveWith((c) => { c.pull.edc = 3; c.pull.int = 14; }); ok(t.deg[1] > 35 && t.deg[2] < 5 && t.deg[3] < 5, "small muscles: tabletop (knuckle bent, finger joints straight)");
  /* energy really is at a minimum */
  const c = H.defaults(); c.pull.fdp = 20; c.pull.edc = 5; const q = H.balance(c), E0 = H.energy(q, 0, c); let low = true;
  for (let i = 0; i < 3; i++) for (const d of [-0.02, 0.02]) { const q2 = q.slice(); q2[i] += d; if (H.energy(q2, 0, c) < E0 - 1e-6) low = false; } ok(low, "solver finds an energy minimum");
  const j = solveWith((c2) => { c2.pull.fdp = 40; c2.pull.fds = 40; }); ok(j.deg[1] <= 95 && j.deg[2] <= 115 && j.deg[3] <= 85, "joint stops hold: " + j.deg.map((x) => x.toFixed(0))); }

/* cuts and conditions */
{ const fist = (id) => { const c = H.conditionCfg(id); c.pull.fdp = 30; c.pull.fds = 28; return H.solve(c); }, n = fist("normal");
  const p = fist("fdp"); ok(p.deg[3] < 5 && p.deg[2] > 80, "FDP cut: the end joint cannot bend, the middle joint still can");
  const s = fist("fds"); ok(s.deg[3] > 40 && s.deg[2] > 80, "FDS cut: FDP still makes a fist");
  const b = fist("both"); ok(b.deg[2] < 40 && b.deg[3] < 20, "both flexors cut: the finger joints stay almost straight");
  const a24 = fist("a24"); ok(a24.deg[1] + a24.deg[2] + a24.deg[3] < n.deg[1] + n.deg[2] + n.deg[3] - 40, "A2 + A4 cut: the same pull gives a weaker fist");
  const ml = H.solve(H.conditionCfg("mallet")); ok(ml.deg[3] > 30 && ml.deg[2] < 10, "mallet finger: the tip droops while the rest straightens");
  const bt = H.solve(H.conditionCfg("bout")); ok(bt.deg[2] > 45 && bt.deg[3] < 0, "boutonniere: middle joint bent, tip bent back");
  const cl = H.solve(H.conditionCfg("claw")); ok(cl.deg[1] < -10 && cl.deg[2] > 30, "claw: knuckle bent back, middle joint curled"); }

/* tenodesis: bend the wrist back -> fingers curl; bend it forward -> fingers open (muscles relaxed) */
{ const e = solveWith((c) => { c.wrist = 60 * D; }), f = solveWith((c) => { c.wrist = -60 * D; }), z = solveWith();
  ok(e.deg[1] + e.deg[2] + e.deg[3] > z.deg[1] + z.deg[2] + z.deg[3] + 50, "tenodesis: wrist back curls the fingers");
  ok(f.deg[1] + f.deg[2] + f.deg[3] < z.deg[1] + z.deg[2] + z.deg[3] - 30, "tenodesis: wrist forward opens the fingers"); }

/* pulley loads: a crimp loads the pulleys far more than an open hand for the same fingertip force */
{ const g1 = H.GRIPS.crimp, g2 = H.GRIPS.open, c = H.defaults();
  function load(g) { const a = deg(g.deg), F = H.gripForceDir(g, a).map((x) => x * 100), s = H.statics(a, c, F, g.seg, g.u, g.v); const L = H.pulleyLoads(a, c, { fdp: s.fdp, fds: s.fds }); return { s: s, L: L }; }
  const cr = load(g1), op = load(g2); ok(cr.s.ok && op.s.ok, "statics balance for crimp and open hand");
  const sum = (o) => Object.values(o).reduce((x, y) => x + y, 0); ok(sum(cr.L) > 1.5 * sum(op.L), "crimp loads the pulleys more than an open hand (" + sum(cr.L).toFixed(0) + " vs " + sum(op.L).toFixed(0) + " N)");
  ok((cr.L.A2 || 0) > 50 && (cr.L.A4 || 0) > 30, "crimp: A2 and A4 carry big loads"); }

/* statics: a tip pinch needs a flexor force several times the fingertip force; turning effects balance */
{ const g = H.GRIPS.tip, a = deg(g.deg), F = H.gripForceDir(g, a).map((x) => x * 10), c = H.defaults(), s = H.statics(a, c, F, g.seg, g.u, g.v);
  ok(s.ok, "tip pinch statics balance"); ok(s.fdp > 20 && s.fdp < 60, "FDP 2-6x the fingertip force in a tip pinch (" + s.fdp.toFixed(1) + " N for 10 N)");
  for (let j = 0; j < 3; j++) { let tq = 0; H.MUSCLE_KEYS.forEach((k, i) => { tq += s.arms[j][i] * s[k]; }); near(tq, s.need[j], 0.5, "torque balance at joint " + (j + 1)); }
  H.MUSCLE_KEYS.forEach((k) => ok(s[k] >= 0, k + " tension is not negative"));
  const s2 = H.statics(a, c, F.map((x) => x * 2), g.seg, g.u, g.v); near(s2.fdp, 2 * s.fdp, 0.01 + 0.01 * s.fdp, "twice the force, twice the tendon force");
  const cut = H.conditionCfg("a24"), s3 = H.statics(a, cut, F, g.seg, g.u, g.v); ok(s3.fdp < s.fdp, "bowstringing (bigger lever arm) needs less tendon force"); }

/* trigger finger hysteresis */
{ let st = null, seq = [0, 5, 8, 10, 12, 14, 16, 20, 25, 20, 12, 8, 5, 2, 0], out = [];
  for (const p of seq) { const r = H.trigger(st, p); st = r.st; out.push(r.p); }
  near(out[3], H.TRIG.catchAt, 1e-9, "pulling past the catch: the finger sticks"); near(out[5], H.TRIG.catchAt, 1e-9, "still stuck until enough extra force");
  ok(out[6] === 16 && out[7] === 20, "then it snaps through"); ok(out[11] === H.TRIG.catchAt, "letting go: it stays bent (stuck on the way back)");
  ok(out[13] === 2, "then snaps open"); ok(!st.past && !st.stuck, "back to the start state"); }

/* fingertip contact */
{ const a = H.contact(0.5), b = H.contact(5), c = H.contact(20); ok(a.area < b.area && b.area < c.area, "contact area grows with force"); ok(c.area < 141, "contact area levels off (about 1.4 cm2)");
  ok(c.mean > b.mean, "pressure keeps rising once the area stops growing"); near(b.peak / b.mean, 1.5, 1e-9, "peak = 1.5 x mean (Hertz)"); }

/* whole hand */
{ const st = H.handPreset("relaxed"), h = H.handPose(st); ok(h.fingers.length === 4 && h.thumb.pts.length === 4, "hand has four fingers and a thumb");
  const o = H.handPose(H.handPreset("open")), mid = o.fingers[1].pts; near(H.dist3(mid[0], mid[3]), 45 + 27 + 19, 1e-6, "straight middle finger length");
  const fist = H.handPose(H.handPreset("fist")), tip = fist.fingers[0].pts[3]; ok(tip[2] > 15, "fist: fingertips curl to the palm side (+z)");
  const pinch = H.handPose(H.handPreset("pinch")); const d = H.dist3(pinch.thumb.pts[3], pinch.fingers[0].pts[3]); ok(d < 8, "tip pinch: thumb meets index tip (" + d.toFixed(1) + " mm)");
  const okp = H.handPose(H.handPreset("ok")); ok(H.dist3(okp.thumb.pts[3], okp.fingers[0].pts[3]) < 10, "OK sign: thumb meets index"); }

/* MediaPipe landmarks -> angles (synthetic hand built from known angles) */
{ function lmFor(st) { const h = H.handPose(st), P = new Array(21); P[0] = [0, 0, 0];
    h.fingers.forEach((f, i) => { const b = 5 + i * 4; for (let k = 0; k < 4; k++) P[b + k] = f.pts[k]; });
    for (let k = 0; k < 4; k++) P[1 + k] = h.thumb.pts[k]; return P; }
  const st = H.handPreset("relaxed"); st.f = [[30, 45, 20, 0], [10, 60, 30, 0], [50, 20, 10, 0], [0, 0, 0, 0]];
  const A = H.anglesFromLandmarks(lmFor(st));
  for (let i = 0; i < 4; i++) { near(A.f[i][1], st.f[i][1], 2, "PIP from landmarks, finger " + i); near(A.f[i][2], st.f[i][2], 2, "DIP from landmarks, finger " + i); }
  ok(H.anglesFromLandmarks([]) === null, "too few landmarks -> null");
  const fr = H.fingerFromHand([120, -20, 30, 0]); ok(fr[1] === 90 && fr[2] === -5, "finger angles clamped to the joint stops"); }

/* 3D wrist: only the hand turns at the wrist (the forearm stays put), and bent back sends a fist's knuckles to the back of the hand (-z) */
{ const arm = [0, -95, 0], el = [7, -6, 0];
  ok(H.wristTilt(arm, 60) === arm && H.wristTilt(el, -50) === el, "forearm points do not move with the wrist");
  const fist = H.handPreset("fist"), knuck = H.handPose(fist).fingers[1].pts[0], tip = H.handPose(fist).fingers[1].pts[3];
  ok(H.wristTilt(knuck, 45)[2] < -10, "wrist bent back: knuckles tilt to the back of the hand");
  ok(H.wristTilt(knuck, -45)[2] > 10, "wrist bent forward: knuckles tilt to the palm side");
  near(H.dist3(H.wristTilt(knuck, 45), H.wristTilt(tip, 45)), H.dist3(knuck, tip), 1e-9, "the hand turns as one piece (no stretching)");
  near(H.wristTilt([0, H.WRIST_Y + 50, 0], 90)[2], -50, 1e-9, "90 deg back: a point 50 mm past the wrist ends 50 mm to the back"); }

/* norms table sanity */
{ ok(H.NORMS.every((r) => r[1] > r[2] && r[5] > r[3]), "norms: men > women grip, key pinch > tip pinch");
  const sh = H.GRIP_SHARE; near(sh.index + sh.middle + sh.ring + sh.little, 1, 1e-9, "grip shares add to 100%"); }

/* conditions list well formed */
{ H.CONDITIONS.forEach((c) => { const cfg = H.conditionCfg(c.id); ok(cfg && cfg.pulleys, "condition " + c.id); const r = H.solve(cfg); ok(r.deg.every(isFinite), "solves: " + c.id); }); }

console.log(pass + " passed, " + fail + " failed");
if (fail) process.exit(1);
