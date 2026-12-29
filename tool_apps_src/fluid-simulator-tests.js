/* node tool_apps_src/fluid-simulator-tests.js -- solver checks: no NaN, divergence removed, Taylor-Green decay, vortex shedding behind a cylinder, box + tunnel sanity */
const F = require("./fluid-simulator/lib.js");
let fails = 0, n = 0;
function ok(c, msg) { n++; if (!c) { fails++; console.log("FAIL", msg); } else console.log("ok  ", msg); }
function setup(id, H) {
	const P = F.BYID[id], ny = H, nx = Math.round(H * P.aspect), f = new F.Fluid(nx, ny);
	f.mode = P.mode; f.U = P.U; f.lidU = P.lid ? P.U : 0; f.beta = P.beta || 0; f.vort = P.vort || 0;
	if (P.shape) f.setShape(P.shape); else f.rebuild();
	f.nu = F.nuFor(P.U, P.lref * ny, P.Re);
	if (P.probe && P.shape) { const D = P.shape.size * ny; f.probe = { x: P.shape.cx * nx + P.probe[0] * D - 0.0, y: P.probe[1] * ny + 0.7 * D * 0.5 }; }
	f.clearFields();
	return { f, P, nx, ny };
}
function finite(f) { for (const a of [f.u, f.v, f.r, f.g, f.b, f.T, f.q]) for (let k = 0; k < a.length; k++) if (!isFinite(a[k])) return false; return true; }

// 1. Taylor-Green: energy decay vs exact exp(-4 nu k^2 t)
{
	const { f, nx } = setup("taylor", 64); f.initTaylorGreen(0.3); f.U = 0.3; f.nu = 0.05;
	const e0 = f.stats().ke; let steps = 0; const nu = f.nu;
	for (; steps < 900; steps++) f.step();
	const ratio = f.stats().ke / e0, exact = F.taylorEnergy(nu, nx, steps);
	console.log("   TGV nu", nu.toFixed(4), "sim", ratio.toFixed(4), "exact", exact.toFixed(4));
	ok(finite(f), "taylor-green stays finite");
	ok(Math.abs(ratio - exact) / exact < 0.35, "taylor-green energy within 35% of the exact decay (numerical diffusion adds a little)");
	ok(f.stats().divmax < 0.1, "taylor-green divergence small (" + f.stats().divmax.toExponential(2) + ")");
}
// 1b. inviscid smooth flow must not gain energy
{
	const f = new F.Fluid(64, 64); f.mode = "periodic"; f.nu = 0; f.rebuild(); f.initTaylorGreen(0.3); const e0 = f.stats().ke;
	for (let s = 0; s < 1500; s++) f.step();
	ok(f.stats().ke <= e0 * 1.02, "inviscid Taylor-Green does not gain energy (" + (f.stats().ke / e0).toFixed(2) + "x)");
}
// 2. projection removes divergence in a box
{
	const { f } = setup("cavity", 48); f.U = 1.2; f.lidU = 1.2; f.bndVel();
	for (let s = 0; s < 120; s++) f.step();
	const st = f.stats();
	ok(finite(f), "cavity stays finite"); ok(st.divmax < 0.25, "cavity divergence small (" + st.divmax.toExponential(2) + ")");
	ok(st.vmax > 0.2 && st.vmax < 3, "cavity speeds sensible (" + st.vmax.toFixed(2) + ")");
	// lid drives a clockwise eddy: u near the top positive, near the bottom negative
	const S = f.S, top = f.u[(48 - 3) * S + 24], bot = f.u[4 * S + 24];
	ok(top > 0.1 && bot < 0, "cavity: flow goes with the lid at the top (" + top.toFixed(2) + ") and back along the bottom (" + bot.toFixed(2) + ")");
}
// 3. cylinder: wake sheds vortices at a Strouhal number near 0.2
{
	const { f, P, ny } = setup("cylinder", 64), D = P.shape.size * ny;
	f.initUniform(P.U, 0.05);
	for (let s = 0; s < 2600; s++) f.step();
	const per = f.period(), St = per ? D / (P.U * per) : 0;
	console.log("   cylinder: period", per.toFixed(1), "steps, St", St.toFixed(3), "crossings", f.cross.length);
	ok(finite(f), "cylinder stays finite");
	ok(per > 0, "cylinder: a steady shedding period is found");
	ok(St > 0.12 && St < 0.27, "cylinder: Strouhal number plausible (" + St.toFixed(3) + ")");
	ok(f.stats().divmax < 0.3, "cylinder divergence small (" + f.stats().divmax.toExponential(2) + ")");
}
// 4. solid cells stay at rest, box mode keeps dye bounded
{
	const { f } = setup("tunnel", 48); f.paintSolid(30, 24, 5, true); f.initUniform(1.4, 0);
	for (let s = 0; s < 150; s++) f.step();
	let bad = 0; for (let k = 0; k < f.N; k++) if (f.solid[k] && (f.u[k] !== 0 || f.v[k] !== 0)) bad++;
	ok(bad === 0, "velocity is zero inside drawn walls"); ok(finite(f), "drawn wall stays finite");
}
{
	const { f } = setup("plume", 48); f.rebuild();
	for (let s = 0; s < 200; s++) { f.splat(24, 4, 0, 0, 3, [0.3, 0.3, 0.3], 0.5); f.step(); }
	ok(finite(f), "plume stays finite"); ok(f.stats().vmax > 0.05, "plume rises (speed " + f.stats().vmax.toFixed(2) + ")");
}
{
	const { f } = setup("shear", 48); f.initShear(1.0);
	for (let s = 0; s < 400; s++) f.step();
	ok(finite(f), "shear layer stays finite");
}
{
	const { f } = setup("merge", 48); f.initVortices(40, 0.28);
	for (let s = 0; s < 400; s++) f.step();
	ok(finite(f), "vortex merger stays finite");
}
// 5. non-Newtonian fluids: the law
const R = require("./fluid-simulator/rheo.js"), near = (a, b, t, m) => ok(Math.abs(a - b) <= t, m + " (" + a.toFixed(4) + ", expected " + b.toFixed(4) + ")");
near(R.ratio(7, 1, 0), 1, 0, "Newtonian: same viscosity at any shear rate"); near(R.ratio(10, 0.5, 0), 1 / Math.sqrt(10), 1e-12, "n = 0.5 thins by sqrt(10) at 10 times the shear"); near(R.ratio(10, 1.8, 0), Math.pow(10, 0.8), 1e-12, "n = 1.8 thickens"); near(R.stress(2, 0.4, 1), 1 + Math.pow(2, 0.4), 1e-6, "Herschel-Bulkley stress above the yield point"); ok(R.ratio(1e-9, 0.6, 4) === R.HI && R.ratio(1e9, 0.4, 0) === R.LO, "the viscosity stays between its limits");
ok(R.FLUIDS.map((f) => R.kind(f.n, f.Y)).join() === "newton,newton,thin,yield,yield,thick", "the six fluids are of the right kind");
near(R.channel(0, 2, 1, 0), 1, 1e-12, "exact channel, Newtonian: peak = T / 2"); near(R.channel(0.5, 2, 1, 0), 0.75, 1e-12, "exact channel, Newtonian: a parabola"); near(R.channel(0, 5, 0.6, 4), R.channel(0.79, 5, 0.6, 4), 1e-12, "exact channel, yield stress: flat plug out to T|y| = Y"); ok(R.channel(0, 3, 0.6, 4) === 0, "below the yield stress nothing moves"); near(R.channel(0, R.channelT(0.7, 0.4, 1), 0.4, 1), 0.7, 1e-6, "channelT inverts it");
{ let worst = 0; for (const f of R.FLUIDS) for (const s of [0.2, 0.6, 0.95]) { const T = f.Y + 2, N = 4000; let u = 0; for (let i = 0; i < N; i++) { const y = s + (1 - s) * (i + 0.5) / N; u += Math.pow(Math.max(0, T * y - f.Y), 1 / f.n) * (1 - s) / N; } worst = Math.max(worst, Math.abs(u - R.channel(s, T, f.n, f.Y))); } ok(worst < 1e-4, "the exact channel formula equals the integral of the law (" + worst.toExponential(1) + ")"); }
// 6. the solver against the exact channel, 32 rows (toothpaste's sheared layer is only 4 cells thick there)
for (const [id, tol] of [["water", 0.01], ["paint", 0.03], ["oobleck", 0.01], ["ketchup", 0.15]]) {
	const fl = R.BYID[id], ny = 32, f = new F.Fluid(12, ny); f.mode = "periodic"; f.nu = F.nuFor(1, ny, 40); f.setFluid(fl.n, fl.Y, 4 / ny); f.initChannel(1); for (let s = 0; s < 2600; s++) f.step();
	let e = 0; for (let j = 2; j < ny; j++) e += Math.pow(f.u[j * f.S + 6] - f.channelExact(j), 2); e = Math.sqrt(e / (ny - 2)); ok(e < tol, id + " between two plates: off by " + (100 * e).toFixed(1) + "% of the peak speed");
}
// 7. stir a tank, let go: ketchup stops dead, water swirls on, oobleck resists the spoon; the drag on nothing makes no energy
{
	const run = (id) => { const fl = R.BYID[id], f = new F.Fluid(48, 48); f.mode = "box"; f.lidU = 0; f.U = 1.2; f.rebuild(); f.nu = F.nuFor(1.2, 48, 60); f.setFluid(fl.n, fl.Y, 1.2 / 48); f.clearFields(); for (let i = 0; i < 120; i++) { const a = i * 0.15; f.splat(24 + 10 * Math.cos(a), 24 + 10 * Math.sin(a), -4 * Math.sin(a), 4 * Math.cos(a), 2.4, null, 0); f.step(); } const a = f.stats().ke; for (let i = 0; i < 160; i++) f.step(); return { a, b: f.stats().ke, ok: finite(f), div: f.stats().divmax }; };
	const w = run("water"), k = run("ketchup"), t = run("toothpaste"), o = run("oobleck"); ok(w.ok && k.ok && t.ok && o.ok, "stirred tanks stay finite"); ok(k.b < 1e-9 && t.b < 1e-9, "ketchup and toothpaste come to a full stop (" + k.b.toExponential(1) + ", " + t.b.toExponential(1) + ")"); ok(w.b > 1e-5, "a Newtonian fluid of the same thickness still moves (" + w.b.toExponential(1) + ")"); ok(o.a < 0.5 * k.a, "the same stirring moves oobleck far less than ketchup (" + o.a.toFixed(3) + " against " + k.a.toFixed(3) + ")");
	const f = new F.Fluid(32, 32); f.mode = "box"; f.nu = 1; f.setFluid(0.5, 0, 0.1); f.rebuild(); f.splat(16, 16, 1, 0, 3, null, 0); f.step(); const r = f.shearRange(); ok(r[0] <= r[1] && r[1] <= r[2] && r[2] > 0, "shear range in order"); f.setFluid(1, 0, 1); ok(f.vis === null, "back to Newtonian uses the plain viscosity again");
}
console.log(fails ? fails + " of " + n + " FAILED" : "all " + n + " passed"); process.exit(fails ? 1 : 0);
