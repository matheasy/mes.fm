/* node tool_apps_src/multibody-simulator-tests.js */
const M = require("./multibody-simulator/lib.js");
let pass = 0, fail = 0;
function ok(c, m) { if (c) pass++; else { fail++; console.log("FAIL:", m); } }
function near(a, b, tol, m) { ok(Math.abs(a - b) <= tol, m + " (got " + a + ", want " + b + " +-" + tol + ")"); }
function run(S, sec, dt) { const n = Math.round(sec / dt); for (let i = 0; i < n; i++) S.step(dt); }

/* 1. free fall: no constraints, a = -g */
{ const md = M.base("fall"); M.body(md, { shape: "box", w: 0.2, h: 0.2, m: 2, x: 0, y: 10, vx: 3 }); const S = M.create(md); run(S, 1, 0.001); near(S.body(0).y, 10 - 9.81 / 2, 1e-9, "free fall height after 1 s"); near(S.body(0).x, 3, 1e-9, "free fall x"); }

/* 2. compound pendulum small swing period = 2 pi sqrt(I_pivot / (m g d)) */
{ const md = M.base("pend"), L = 1, th = 0.01; const b = M.bar(md, 0, 0, L * Math.sin(th), -L * Math.cos(th), 1, { w: 0.02 }); M.pin(md, -1, b, 0, 0); const S = M.create(md);
	const Ip = md.bodies[0].m * (L * L + 0.02 * 0.02) / 12 + md.bodies[0].m * L * L / 4, T = 2 * Math.PI * Math.sqrt(Ip / (9.81 * L / 2));
	/* find the time of the first return to max positive angle via zero crossings */
	let prev = S.body(0).w, t0 = null, cross = [];
	for (let i = 0; i < 6000; i++) { S.step(0.001); const w = S.body(0).w; if (prev > 0 && w <= 0) cross.push(S.t); prev = w; }
	near(cross[1] - cross[0], T, 2e-3, "pendulum period");
	S.evaluate(); const rx = S.reaction(0); ok(rx.F > 9.7 && rx.F < 9.9, "pin carries the weight at a small swing (got " + rx.F + ")"); }

/* 3. pendulum chain: energy kept and constraints kept over 20 s of chaos */
{ const md = M.PRESETS.chain({ n: 5 }), S = M.create(md), E0 = S.energy().total; let maxDrift = 0;
	for (let i = 0; i < 40000; i++) { S.step(0.0005); if (S.maxC() > maxDrift) maxDrift = S.maxC(); }
	near((S.energy().total - E0) / Math.abs(E0 || 1), 0, 2e-5, "chain energy after 20 s");
	ok(maxDrift < 1e-9, "chain constraint drift " + maxDrift); ok(M.dof(md) === 5, "chain has 5 degrees of freedom"); }

/* 4. slider-crank: piston follows x = r cos th + sqrt(l^2 - r^2 sin^2 th); motor torque from virtual work with tiny masses */
{ const md = M.PRESETS.crank({ r: 0.1, l: 0.35, rpm: 60, mc: 1e-4, mr: 1e-4, mp: 1e-4, g: 0, load: 100 }), S = M.create(md); S.assemble(true);
	ok(M.dof(md) === 0, "driven slider-crank has 0 free degrees");
	let worst = 0, worstT = 0;
	for (let i = 0; i < 700; i++) { S.step(0.001); const th = S.body(0).a, x = S.body(2).x; worst = Math.max(worst, Math.abs(x - M.crankPiston(0.1, 0.35, th)));
		S.evaluate(); const w = S.body(0).w, v = S.body(2).vx, T = S.reaction(4).T, want = -(-100 * Math.sign(v) * Math.abs(v) / (Math.abs(v) + 0.02)) * v / w; if (Math.abs(v) > 0.05) worstT = Math.max(worstT, Math.abs(T - want) / 100); }
	ok(worst < 1e-9, "piston position matches the formula (" + worst + ")"); ok(worstT < 0.01, "motor torque = load x dx/dtheta (" + worstT + ")"); }

/* 5. four-bar: Grashof crank-rocker turns all the way, loop stays closed */
{ ok(M.grashof(0.12, 0.38, 0.3, 0.4), "Grashof condition"); const md = M.PRESETS.fourbar({}), S = M.create(md); S.assemble(true); let th0 = S.body(0).a; run(S, 1.6, 0.001);
	ok(S.body(0).a - th0 > 2 * Math.PI, "crank made a full turn"); ok(S.maxC() < 1e-9, "four-bar loop closed"); }

/* 6. gear train ratios: gear flips direction, belt and chain keep it */
{ const md = M.PRESETS.gears({ brake: 0 }), S = M.create(md); S.assemble(true); run(S, 0.2, 0.001);
	const w1 = S.body(0).w, w2 = S.body(1).w, w3 = S.body(2).w, w4 = S.body(3).w;
	near(w2 / w1, -0.5, 1e-9, "gear ratio 0.1 / 0.2 opposite"); near(w3 / w2, 0.07 / 0.16, 1e-9, "belt ratio same direction"); near(w4 / w3, 0.5, 1e-9, "chain ratio same direction"); }

/* 7. planetary gear with the ring held: carrier = sun x rs / (rs + rr) */
{ const md = M.PRESETS.planet({}), S = M.create(md); S.assemble(true); run(S, 0.3, 0.001); const ws = S.body(0).w, wc = S.body(1).w; near(wc / ws, 0.1 / (0.1 + 0.22), 1e-9, "Willis: carrier speed"); ok(M.dof(md) === 0, "planetary is fully driven"); }

/* 8. vehicle settles on its tyres: total tyre force = total weight */
{ const md = M.PRESETS.car({ torque: 0 }), S = M.create(md); S.assemble(true); run(S, 3, 0.0005); S.evaluate();
	const W = md.bodies.reduce((s, b) => s + b.m, 0) * 9.81, Fn = S.contacts.reduce((s, c) => s + c.Fn, 0);
	near(Fn / W, 1, 0.01, "tyre forces carry the weight"); near(S.body(0).y, md.H, 0.05, "body near its design height (" + S.body(0).y + ")"); }

/* 9. vehicle drives forward with the motor */
{ const md = M.PRESETS.car({ road: "flat" }), S = M.create(md); S.assemble(true); run(S, 3, 0.0005); ok(S.body(0).vx > 2, "car accelerates (" + S.body(0).vx + ")"); }

/* 10. robot arm: servos hold a target from inverse kinematics */
{ const md = M.PRESETS.robot({}), S = M.create(md); S.assemble(true); const q = M.robotIK(md.robot, 0.6, 0.3); md.forces.forEach((f, i) => { f.target = q[i]; }); run(S, 4, 0.001);
	const tip = S.point(md.robot.links[2], md.bodies[md.robot.links[2]].L / 2, 0); near(Math.hypot(tip.x - 0.6, tip.y - 0.3), 0, 0.03, "arm reaches the target"); }

/* 11. Newton's cradle: one ball in, one ball out (elastic Hertz contact) */
{ const md = M.PRESETS.cradle({ n: 5, up: 1 }), S = M.create(md), E0 = S.energy().total; let best = 0;
	for (let i = 0; i < 9000; i++) { S.step(0.0001); const v4 = Math.hypot(S.body(4).vx, S.body(4).vy); if (v4 > best) best = v4; }
	const v0 = Math.sqrt(2 * 9.81 * 0.5 * (1 - Math.cos(0.6)));
	ok(best / v0 > 0.85, "last ball leaves with most of the speed (" + (best / v0).toFixed(3) + ")"); near((S.energy().total - E0) / E0, 0, 1e-3, "cradle energy"); }

/* 12. assemble pulls a loose drawing onto its joints */
{ const md = M.base("loose"); const a = M.bar(md, 0, 0, 1, 0, 1), b = M.bar(md, 1, 0, 2, 0, 1); M.pin(md, -1, a, 0, 0); M.pin(md, a, b, 1, 0); md.bodies[1].x += 0.2; md.bodies[1].a += 0.3; const S = M.create(md); const e = S.assemble(); ok(e < 1e-10, "assemble closes the joints (" + e + ")"); }

/* 13. every preset builds, steps and stays finite */
M.PRESET_LIST.forEach(([id]) => { const md = M.PRESETS[id]({}), S = M.create(md); S.assemble(true); run(S, 0.2, md.dt || 0.001); ok(S.y.every(Number.isFinite), "preset " + id + " finite"); });

/* 14. redundant constraints (a body pinned twice at the same spot) do not blow up */
{ const md = M.base("redundant"); const a = M.bar(md, 0, 0, 1, 0, 1); M.pin(md, -1, a, 0, 0); M.pin(md, -1, a, 0, 0); const S = M.create(md); run(S, 1, 0.001); ok(S.y.every(Number.isFinite) && S.maxC() < 1e-8, "redundant pins ok"); }

console.log(pass + " passed, " + fail + " failed"); if (fail) process.exit(1);
