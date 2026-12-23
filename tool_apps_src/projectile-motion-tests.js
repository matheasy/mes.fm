/* node tool_apps_src/projectile-motion-tests.js */
const P = require("./projectile-motion-simulator/lib.js"), K = require("./school-physics-kit/lib.js");
let f = 0, n = 0; function near(a, b, t, m) { n++; if (!(Math.abs(a - b) <= t * Math.max(Math.abs(b), 1e-12))) { f++; console.log("FAIL", m, a, "expected", b); } } function is(c, m) { n++; if (!c) { f++; console.log("FAIL", m); } }
const D = Math.PI / 180;
// kit formatting
is(K.sig(9.81) === "9.81", "sig"); is(K.sig(-0.5) === "−0.5", "sig minus"); is(K.sig(1.6e-19, 2) === "1.6 × 10⁻¹⁹", "sig power " + K.sig(1.6e-19, 2)); is(K.sig(12345) === "12,345", "sig thousands"); is(K.si(0.0021, "A") === "2.1 mA", "si"); is(K.si(4700, "Ω") === "4.7 kΩ", "si k"); is(K.num("1,234.5") === 1234.5 && K.num("2,5") === 2.5 && K.num("−3") === -3, "num");
// textbook: 20 m/s at 30 deg, g 9.81
let v = P.vacuum(20, 30, 9.81, 0); near(v.T, 2 * 20 * 0.5 / 9.81, 1e-12, "time"); near(v.R, 400 * Math.sin(60 * D) / 9.81, 1e-12, "range formula"); near(v.H, 100 / 19.62, 1e-12, "height"); near(v.vEnd, 20, 1e-12, "same speed on landing"); near(v.angEnd, 30, 1e-9, "same angle on landing");
// horizontal throw from 45 m: t = sqrt(2h/g)
v = P.vacuum(15, 0, 9.81, 45); near(v.T, Math.sqrt(90 / 9.81), 1e-12, "drop time"); near(v.R, 15 * v.T, 1e-12, "drop range"); near(v.H, 45, 1e-12, "top is the cliff");
// complementary angles, best angle
near(P.vacuum(25, 20, 9.81, 0).R, P.vacuum(25, 70, 9.81, 0).R, 1e-12, "20 and 70 deg same range"); near(P.bestAngleVac(25, 9.81, 0), 45, 1e-12, "45 best on the flat");
{ const b = P.bestAngleVac(12, 9.81, 2); is(b < 45, "from a height less than 45"); const R = P.vacuum(12, b, 9.81, 2).R; is(R > P.vacuum(12, b - 0.5, 9.81, 2).R && R > P.vacuum(12, b + 0.5, 9.81, 2).R, "best is a maximum"); }
// target angles
for (const [vv, h, X, Y] of [[20, 0, 25, 0], [20, 2, 30, 5], [40, 10, 60, 1]]) { const a = P.hitVac(vv, 9.81, h, X, Y); is(a.length === 2, "two angles"); for (const d of a) { const q = P.vacuum(vv, d, 9.81, h), t = X / q.vx; near(q.at(t).y, Y, 1e-9 + (Y ? 0 : 1), "hits target"); is(Math.abs(q.at(t).y - Y) < 1e-8, "hits exactly"); } }
is(P.hitVac(10, 9.81, 0, 50, 0).length === 0, "out of reach");
// drag solver with k = tiny equals the formulas
let a = P.fly({ v: 30, deg: 40, g: 9.81, h: 1.5, k: 1e-12 }), b = P.vacuum(30, 40, 9.81, 1.5); near(a.R, b.R, 1e-8, "k->0 range"); near(a.H, b.H, 1e-8, "k->0 height"); near(a.T, b.T, 1e-8, "k->0 time"); near(a.tH, b.tH, 1e-7, "k->0 time of top");
// vertical with quadratic drag: exact H = ln(1 + k v^2/g)/(2k), t_up = atan(v/vt)/sqrt(g k), landing speed = v/sqrt(1+v^2/vt^2)
for (const k of [0.002, 0.02, 0.3]) for (const u of [5, 30, 90]) { const g = 9.81, q = P.fly({ v: u, deg: 90, g, h: 0, k }), vt = P.terminal(g, k); near(q.H, Math.log(1 + k * u * u / g) / (2 * k), 1e-6, "vertical height k=" + k + " v=" + u); near(q.tH, Math.atan(u / vt) / Math.sqrt(g * k), 1e-6, "time up"); near(q.vEnd, u / Math.sqrt(1 + u * u / vt / vt), 1e-6, "landing speed"); near(q.T - q.tH, Math.acosh(Math.exp(k * q.H)) / Math.sqrt(g * k), 1e-5, "time down"); }
// drop from high up reaches terminal speed
{ const k = 0.01, q = P.fly({ v: 0.001, deg: 0, g: 9.81, h: 2000, k }); near(q.vEnd, P.terminal(9.81, k), 1e-6, "terminal speed"); }
// drag always shortens the flight; energy only falls; path steeper on the way down
for (const w of P.WORLDS) for (const th of P.THINGS) { const k = P.dragK({ rho: w.rho, cd: th.cd, d: th.d, m: th.m }), q = P.fly({ v: 25, deg: 45, g: w.g, h: 1, k }), z = P.vacuum(25, 45, w.g, 1); is(q.R <= z.R * (1 + 1e-9) && q.H <= z.H * (1 + 1e-9) && isFinite(q.T), w.id + "/" + th.id + " shorter"); let ok = true, e0 = Infinity; for (const p of q.pts) { const e = (p.vx * p.vx + p.vy * p.vy) / 2 + w.g * p.y; if (e > e0 + 1e-6 * Math.abs(e0)) ok = false; e0 = e; } is(ok, w.id + "/" + th.id + " energy never grows"); is(q.pts.length < 60000, "steps"); if (k > 0) is(q.angEnd > z.angEnd - 1e-6, "steeper landing"); }
// known: tennis ball terminal speed about 22-23 m/s, table tennis 9 m/s, shuttlecock about 6-7 m/s
{ const vt = id => { const t = P.by(P.THINGS, id); return P.terminal(9.81, P.dragK({ rho: 1.225, cd: t.cd, d: t.d, m: t.m })); }; near(vt("tennis"), 21.9, 0.05, "tennis terminal"); near(vt("pingpong"), 8.6, 0.05, "ping-pong terminal"); near(vt("shuttle"), 6.35, 0.08, "shuttlecock terminal"); }
// interpolation, height at x, hit with air, best angle with air
{ const o = { v: 30, deg: 50, g: 9.81, h: 1, k: 0.01 }, q = P.fly(o); const fine = P.heightAt(q, q.R * 0.6); is(fine > 0 && fine < q.H, "height at x"); near(q.at(q.T / 2).t, q.T / 2, 1e-12, "at"); const X = 20, Y = 3, ang = P.hit(o, X, Y); is(ang.length === 2, "two angles with air: " + ang); for (const d of ang) is(Math.abs(P.heightAt(P.fly({ ...o, deg: d }), X) - Y) < 0.01, "air hit"); const ba = P.bestAngle(o); is(ba < 45 && ba > 25, "best with air below 45: " + ba); const R = d => P.fly({ ...o, deg: d }).R; is(R(ba) >= R(ba - 1) && R(ba) >= R(ba + 1), "best with air is a maximum"); }
console.log(f ? f + " of " + n + " FAILED" : "all " + n + " passed"); process.exit(f ? 1 : 0);
