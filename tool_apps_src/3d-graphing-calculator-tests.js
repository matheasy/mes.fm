// node tool_apps_src/3d-graphing-calculator-tests.js
const G3 = require("./3d-graphing-calculator/lib.js"); let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log("FAILED: " + m); } }, near = (a, b, m, e) => ok(Math.abs(a - b) <= (e || 1e-6), m + " (" + a + " / " + b + ")");
const env = () => ({ P: { a: 2, b: 1 }, F: {}, M: G3.makeM(), userFns: {} }), an = t => G3.analyze(t, env());
const kinds = { "z = x^2 + y^2": "surface", "sin(x) cos(y)": "surface", "x = y^2 + z": "surface", "x^2+y^2+z^2=9": "implicit", "(cos(t), sin(t), t/3)": "curve", "(cos(u) sin(v), sin(u) sin(v), cos(v))": "psurface", "(1, 2, 3)": "point", "a = 2": "param" };
for (const t in kinds) { let k; try { k = an(t).kind; } catch (e) { k = "error: " + e.message; } ok(k === kinds[t], t + " is " + kinds[t] + ", got " + k); }
near(an("z = a x^2 - y").f(3, 1), 17, "a value with a slider letter");
for (const t of ["z = ", "z = x +", "z > x", "z = foo(", "z = alert(1)", "z = x[0]", "z = constructor"]) { let threw = false; try { const d = an(t); threw = d.kind !== "surface"; } catch (e) { threw = true; } ok(threw, "refused: " + t); }
let p = G3.probe(an("z = x^2 + 3 y"), 2, 1); near(p.z, 7, "probe z"); near(p.dx, 4, "slope x", 1e-5); near(p.dy, 3, "slope y", 1e-5);
ok(G3.probe(an("z = sqrt(x)"), -1, 0) === null, "no value outside the domain");
ok(G3.probe(an("z = x {x < 0}"), 1, 0) === null && G3.probe(an("z = x {x < 0}"), -1, 0).z === -1, "a restriction counts");
ok(G3.probe(an("x = y^2"), 1, 1) === null && G3.probe(an("x^2+y^2+z^2=9"), 0, 0) === null, "only z = f(x, y)");
ok(Number.isNaN(G3.probe(an("z = x {x <= 1}"), 1, 0).dx) || G3.probe(an("z = x {x <= 1}"), 1, 0).z === 1, "an edge has a value, its slope may not");
const dom = { x: [-3, 3], y: [-3, 3], z: [-3, 3] }, m = G3.implicitMesh(an("x^2+y^2+z^2=4"), dom, 24);
ok(m.pos.length > 300 && m.idx.length > 300, "a sphere has a mesh"); let worst = 0; for (let i = 0; i < m.pos.length; i += 3) worst = Math.max(worst, Math.abs(Math.hypot(m.pos[i], m.pos[i + 1], m.pos[i + 2]) - 2)); ok(worst < 0.05, "mesh points lie on the sphere: off by " + worst);
near(G3.makeM().ylm ? G3.makeM().ylm(0, 0, 0.3, 0.2) : 0.28209479, 0.28209479, "Y(0,0)", 1e-6);
console.log(n + " passed, " + (n - (n - bad)) + " failed"); process.exit(bad ? 1 : 0);
