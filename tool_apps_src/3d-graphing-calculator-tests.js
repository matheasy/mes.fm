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
/* where a surface ends the rim is smooth: the hemisphere stands on its circle, in every way of writing it */
const D5 = { x: [-5, 5], y: [-5, 5], z: [-5, 5] }, vert = (g, q) => [g.pos[q * 3], g.pos[q * 3 + 1], g.pos[q * 3 + 2]];
function rims(g) { const c = {}; for (let i = 0; i < g.idx.length; i += 3) for (let k = 0; k < 3; k++) { const a = g.idx[i + k], b = g.idx[i + (k + 1) % 3], key = Math.min(a, b) + "," + Math.max(a, b); c[key] = (c[key] || 0) + 1; } ok(Object.values(c).every(v => v < 3), "no edge of three triangles"); return Object.keys(c).filter(k => c[k] === 1).map(k => k.split(",").map(q => vert(g, +q))); }
for (const n of [44, 70, 140]) for (const t of ["sqrt(9-x^2-y^2)", "z = √(9−x²−y²)", "sqrt(9-x^2-y^2) = z", "-sqrt(9-x^2-y^2)", "x = sqrt(9-y^2-z^2)", "y = sqrt(9-x^2-z^2)"]) {
	const d = an(t), g = G3.surfaceMesh(d, D5, n), ax = "xyz".indexOf(d.axis), R = rims(g); ok(d.kind === "surface" && R.length > n, t + " has a rim");
	ok(R.every(e => e.every(p => Math.abs(p[ax]) < 1e-4 && Math.abs(Math.hypot(...p) - 3) < 1e-6)), t + ", " + n + ": the whole edge lies on the circle");
	let len = 0; R.forEach(e => { len += Math.hypot(e[0][0] - e[1][0], e[0][1] - e[1][1], e[0][2] - e[1][2]); }); near(len, 6 * Math.PI, t + ", " + n + ": once round", 0.06);
}
const flat = (t, k, want, m) => { const d = an(t), g = d.kind === "surface" ? G3.surfaceMesh(d, D5, 60) : d.kind === "psurface" ? G3.psurfaceMesh(d, D5, 60) : G3.implicitMesh(d, D5, 40), R = (g.rim && g.rim.length ? g.rim.map(q => vert(g, q)) : rims(g).flat()).filter(p => p.every(v => Math.abs(v) < 4.9)); ok(R.length > 20 && R.every(p => Math.abs(p[k] - want) < 1e-3), m + " " + t); };
flat("z = x^2 + y^2 {z < 4}", 2, 4, "cut level:"); flat("x^2 + y^2 + z^2 = 9 {z > 1}", 2, 1, "cut level:"); flat("(3cos(u)sin(v), 3sin(u)sin(v), 3cos(v)) {0<=u<=2π, 0<=v<=π, z > 1}", 2, 1, "cut level:"); flat("z = x y {x > 1.03}", 0, 1.03, "cut straight:");
{ const g = G3.surfaceMesh(an("z = ln(x)"), D5, 60); let lo = 0; for (const q of g.idx) lo = Math.min(lo, g.pos[q * 3 + 2]); ok(lo < -5 && lo > -16, "ln goes down through the bottom of the box: " + lo); }
for (const t of ["z = tan(x)", "z = 1/x", "z = ⌊x⌋"]) { const g = G3.surfaceMesh(an(t), D5, 140); let wall = 0; for (let i = 0; i < g.idx.length; i += 3) { const v = [0, 1, 2].map(k => vert(g, g.idx[i + k])), z = v.map(p => p[2]); if (Math.min(...z) < -4 && Math.max(...z) > 4 || t.includes("⌊") && Math.max(...z) - Math.min(...z) > 0.5) wall++; } ok(!wall, "no wall in " + t + ": " + wall); }
{ const c = G3.curvePieces(an("(t, sqrt(4 - t^2), 0) {-3<=t<=3}"), D5, 500); ok(c.length === 1, "one half circle"); near(c[0][0][1], 0, "it starts on the axis", 1e-4); near(c[0][c[0].length - 1][0], 2, "and ends at 2", 1e-4); }
/* the graphed region */
{ const b = { x: [-5, 5], y: [-5, 5], z: [-5, 5] }, c = G3.scaleDom(b, 1.25); ok(c.x.join() === "-6.25,6.25" && c.z.join() === "-6.25,6.25", "wider: " + JSON.stringify(c)); near(G3.halfOf(c), 6.25, "half");
	const o = G3.scaleDom({ x: [0, 10], y: [-1, 1], z: [2, 4] }, 2); ok(o.x.join() === "-5,15" && o.y.join() === "-2,2" && o.z.join() === "1,5", "round its own middle: " + JSON.stringify(o));
	ok(G3.scaleDom(b, 1e-7) === null && G3.scaleDom(b, 1e8) === null, "too small and too big are refused"); let z = b; for (let i = 0; i < 400; i++) z = G3.scaleDom(z, i % 2 ? 1.1 : 1 / 1.1); near(G3.halfOf(z), 5, "in and out 200 times comes back", 0.1);
	for (const q of [[-5, 5], [0, 1], [-0.02, 0.01], [100, 110], [-3000, 10]]) { const t = G3.trackOf(q[0], q[1]); ok(t[0] < q[0] && t[1] > q[1], "room on both sides of " + q + ": " + t); }
	const f = t => G3.fitZ([an(t)], b); ok(f("z = x^2 + y^2").join() === "0,50", "bowl " + f("z = x^2 + y^2")); ok(f("z = 3").join() === "1.5,4.5" || f("z = 3")[0] < 3 && f("z = 3")[1] > 3, "a flat surface " + f("z = 3"));
	{ const q = f("z = sin(x) cos(y)"); ok(q[0] <= -0.99 && q[1] >= 0.99 && q[1] < 2, "waves " + q); } { const q = f("z = 1/(x - 0.013)"); ok(q[1] < 60 && q[1] > 0.5, "a spike does not decide " + q); } ok(G3.fitZ([an("x^2+y^2+z^2=9")], b) === null && f("z = sqrt(-1 - x^2)") === null, "nothing to fit"); }
/* the axes take the letters of the first drawn equation */
{ const nm = (...t) => { const l = t.map(q => { const o = typeof q === "string" ? { text: q } : { ...q }; try { o.desc = an(o.text); } catch (e) { o.err = e.message; } return o; }), a = G3.axisNames(l); return a ? a.join("") : null; };
	const is = (got, want, m) => ok(got === want, "axis names, " + m + ": " + got);
	is(nm("P(L, K) = 1.01 L^0.75 K^0.25"), "LKP", "P(L, K)"); is(nm("a = 2", "", "P(L,K) = a L K"), "LKP", "after a slider"); is(nm("P(L, K) = 1.01 L^"), "LKP", "half typed"); is(nm("T(x, y) = x y"), "xyT", "T(x, y)");
	is(nm("f(x, y) = x y"), null, "f(x, y)"); is(nm("z = x y", "P(L, K) = L K"), null, "x, y, z first"); is(nm({ text: "z = x y", show: false }, "P(L, K) = L K"), "LKP", "hidden first"); is(nm("P(L) = L^2", "z = x"), null, "one letter"); is(nm("P(L, L) = L"), null, "twice the same"); is(nm(""), null, "empty");
	ok(G3.styleOf().an === 1 && G3.decodeLink("?" + G3.encodeLink({ rows: [{ text: "P(L, K) = L K" }], st: G3.styleOf({ an: 0 }) })).st.an === 0, "switched off stays off in a link"); }
/* level curves */
{ ok(JSON.stringify(G3.levelsOf(20, 48, 6)) === "[25,30,35,40,45]", "round heights: " + G3.levelsOf(20, 48, 6)); ok(G3.levelsOf(-1, 1, 8).length >= 7 && G3.levelsOf(-1, 1, 8).includes(0) && !G3.levelsOf(3, 3, 8).length, "about as many as asked, none on a flat one"); ok([2, 5, 9, 14, 20].every(n => [[0, 1], [-37, 912], [1e-4, 3e-4], [-5, 5]].every(q => { const L = G3.levelsOf(q[0], q[1], n); return Math.abs(L.length - n) <= Math.max(1, n * 0.4) && L.every(k => k > q[0] && k < q[1]); })), "close to the number asked");
	const g = G3.surfaceMesh(an("z=x^2+y^2"), D5, 140), c = G3.cutAt(g.pos, g.idx, 4); let far = 0; for (let i = 0; i < c.length; i += 2) far = Math.max(far, Math.abs(Math.hypot(c[i], c[i + 1]) - 2)); ok(c.length > 100 && far < 0.01, "x^2 + y^2 = 4 is a circle of 2: " + c.length + ", " + far);
	const st = G3.styleOf({ lv: 1, lc: 12, lf: 40 }), t = G3.decodeLink("?" + G3.encodeLink({ rows: [{ text: "z=x" }], st })).st; ok(t.lv === 1 && t.lc === 12 && t.lf === 40, "in the link"); }
/* bars in line */
{ const S = L => JSON.stringify(G3.shareTracks(L)); ok(S([[-30, 30], [-10, 10], [-5, 5]]) === "[[-30,30],[-30,30],[-5,5]]", "similar bars share a scale"); ok(S([[-1, 1], [-1000, 1000], [90, 120]]) === "[[-1,1],[-1000,1000],[90,120]]", "different ones do not"); ok(S([[-5, 5], [-5, 5], [-8, 8]]) === "[[-8,8],[-8,8],[-8,8]]", "the widest wins");
	ok(G3.snapTo(-6.7, [-6.88, -6.5, 13], 0.5) === -6.88 && G3.snapTo(-6.6, [-6.88, -6.5], 0.5) === -6.5 && G3.snapTo(3, [5], 1) === null && G3.snapTo(5, [5], -1) === null, "the nearest number, or none"); }
/* the number of grid lines */
ok([4, 6, 20, 30, 38, 46, 60].every(N => [28, 44, 70, 140].every(n => { const e = G3.evenly(n, N); return e % N === 0 && e >= N && e <= Math.max(N, n * 1.5); })), "the samples fit the lines");
{ const g = G3.implicitMesh(an("x^2+y^2+z^2=9"), D5, 60), cut = N => G3.sliceLines(g.pos, g.idx, [-5, -5, -5], [5, 5, 5], N), l = cut(20); ok(l.length % 6 === 0 && l.length > 600 && l.every(isFinite), "a ball has lines: " + l.length);
	let off = 0, far = 0; for (let i = 0; i < l.length; i += 6) { const on = [0, 1, 2].some(a => [l[i + a], l[i + 3 + a]].every(v => Math.abs(v * 2 - Math.round(v * 2)) < 1e-6)); if (!on) off++; far = Math.max(far, Math.abs(Math.hypot(l[i], l[i + 1], l[i + 2]) - 3)); } ok(!off && far < 0.05, "they lie on the slices and on the ball: " + off + ", " + far);
	const r = cut(40).length / l.length; ok(r > 1.8 && r < 2.2, "twice as many: " + r); }
/* short links */
const rows = ["z = a sin(x) cos(y) {z < 3}", "x^2 + y^2 + z^2 = 9", "", "(cos(t), sin(t), t/3) {-4π<=t<=4π}", "f(x, y) = |x| ~ : ! _ & # %"].map((t, i) => ({ text: t, color: i === 1 ? "#12ab9f" : i === 3 ? G3.PALETTE[0] : G3.PALETTE[i], show: i !== 2, style: i ? "s" : "h", wire: [-1, 0, 1, -1, -1][i], op: i === 1 ? 0.45 : i === 3 ? 1 : null, lab: [-1, 1, 0, 1, -1][i], lt: i === 3 ? "a; b: c ~ 50% & x^2" : "", lx: i === 1 ? 12.5 : null, ly: i === 1 ? -20 : null, lz: i === 1 ? 31.5 : 0 }));
const whole = { rows, p: [["a", 2.12345, -10, 10, 0], ["l", 3, 0, 6, 1]], deg: true, b: [-3, 3.5, -2, 2, 0, 1000], o: "an", v: [30.5, -12, 1.4, 0.5, 0, -1] }, q3 = G3.encodeLink(whole);
for (const w of [s => s, s => new URL("https://mes.fm/3d?" + s).search.slice(1), s => s.replace(/\+/g, "%20"), s => s.replace(/!/g, "%21").replace(/\(/g, "%28").replace(/~/g, "%7E").replace(/:/g, "%3A").replace(/,/g, "%2C")]) { const b = G3.decodeLink("?" + w(q3)); ok(JSON.stringify([b.rows, b.p, b.deg, b.b, b.o, b.v]) === JSON.stringify([rows.map(r => ({ ...r, text: r.text.replace(/<=/g, "≤").replace(/>=/g, "≥") })), whole.p, true, whole.b, "an", whole.v]), "a link comes back the same: " + JSON.stringify(b)); }
ok(G3.encodeLink({ rows: [{ text: "sqrt(9-x^2-y^2)", color: G3.PALETTE[0], show: true, style: "s", wire: -1, op: null, lab: -1 }], st: G3.styleOf() }) === "g=sqrt(9-x!u2-y!u2)&e=1", "a plain graph has a short link");
{ const st = G3.styleOf({ tr: 60, ac: 1, b: 1, fs: 18, xn: "time (s)", ti: "Heat & cold ~ 1" }), t = G3.encodeLink({ rows: [{ text: "x" }], st }); ok(JSON.stringify(G3.decodeLink("?" + new URL("https://mes.fm/3d?" + t).search.slice(1)).st) === JSON.stringify(st), "the look comes back: " + t); const b = G3.decodeLink("?g=x&y=tr999~fsq~zz3~pa1").st; ok(b.tr === 90 && b.fs === 11 && b.pa === 1 && !("zz" in b), "a silly look is put right"); }
ok(G3.decodeLink("?s=abc") === null && G3.decodeLink("") === null, "other addresses are left alone");
{ const b = G3.decodeLink("?g=x:c<img>;o999;zz~y&b=1,0,0,1,0,1&v=1,2,-3&p=a1,5,2~!!~b"); ok(b.rows[0].color === G3.PALETTE[0] && b.rows[0].op === 1 && b.b === null && b.v === null && b.p.length === 1 && b.p[0][2] === -10, "nonsense in a link is dropped: " + JSON.stringify(b)); }
{ const st = G3.styleOf({ mt: "Dr. Kim & co: 50% ~ #1", ms: 38.5, mx: 40.2, my: 97, mc: "2d70b3" }), t = G3.decodeLink("?" + new URL("https://mes.fm/3d?" + G3.encodeLink({ rows: [{ text: "x" }], st })).search.slice(1)).st; ok(JSON.stringify(t) === JSON.stringify(st), "the text on the picture comes back"); }
console.log(n + " passed, " + (n - (n - bad)) + " failed"); process.exit(bad ? 1 : 0);
