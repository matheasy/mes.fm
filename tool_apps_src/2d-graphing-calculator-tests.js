/* node tool_apps_src/2d-graphing-calculator-tests.js : short links, labels, π steps, and that the compiler still reads the usual rows */
"use strict";
const GC = require("./2d-graphing-calculator/lib.js"); let n = 0, bad = 0;
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) n++; else { bad++; console.log("FAIL " + m + "\n  got  " + x + "\n  want " + y); } };
const row = (text, o) => GC.rowOf(Object.assign({ text, color: "#c74440" }, o)), back = s => GC.decodeLink("?" + s);
const own = GC.encodeLink({ rows: [row("x+y+1≥0"), row("x=1", { color: "#2d70b3" })], v: [1.874, 0.4727, 4, 3] });
eq(own, "g=x+y+1!g0~x=1&v=1.874,.4727,4,3", "the owner's own graph is short"); eq(back(own).rows.map(r => r.text + r.color), ["x+y+1≥0#c74440", "x=1#2d70b3"], "and comes back");
const all = ["y = a sin(b x) {-2 <= x <= 2}", "(x^2 + y^2 - 1)^3 = x^2 y^3", "y = |x| + ⌊x⌋ - ⌈x⌉", "r = θ/2 {0<=θ<=6π}", "y = √(x) ~ : ! _ & # % \" '", "", "é ∑ 😀"];
const st = GC.styleOf({ b: 1, fs: 18.5, ax: 3, xn: "time (s)", yn: "a:b~c;d", ti: "50% & more", gr: 0 });
const rows = all.map((t, i) => row(t, { color: GC.PALETTE[i], w: i ? 0 : 4, d: i % 3, f: i === 1 ? 0 : null, show: i !== 2, lab: i < 2, lx: i ? null : -1.5, ly: i ? null : 2.25, lz: i < 2 ? 20 + i : 0, lt: i === 1 ? "Heart; t:1 ~ é" : "" }));
for (const wrap of [s => s, s => new URL("https://mes.fm/2d?" + s).search.slice(1), s => s.replace(/\+/g, "%20"), s => s.replace(/!/g, "%21").replace(/\(/g, "%28").replace(/~/g, "%7E").replace(/:/g, "%3A")]) {
	const r = back(wrap(GC.encodeLink({ rows, p: [["a", 2.5, -10, 10], ["b", 1, 0, 5], ["θ", 3, -10, 10]], deg: true, st, v: [0, 1, 5, 4, 2] })));
	eq(r.rows.map(x => x.text), all.map(t => t.replace(/>=/g, "≥").replace(/<=/g, "≤")), "every kind of row survives"); eq(r.rows.map(x => Object.assign({}, x, { text: 0 })), rows.map(x => Object.assign({}, x, { text: 0 })), "row choices");
	eq([r.p, r.deg, r.st, r.v], [[["a", 2.5, -10, 10], ["b", 1, 0, 5], ["θ", 3, -10, 10]], true, st, [0, 1, 5, 4, 2]], "sliders, angle, style, view");
}
const evil = back('g=x:c"><img src=x onerror=1>;w1e9;f-5;lNaN,2&y=fs9999~axx~zz1~b7&v=0,0,-1,NaN&p=a1,"><b>,2');
eq(evil.rows[0].color, "#c74440", "a colour that is not one"); eq([evil.rows[0].w, evil.rows[0].f, evil.rows[0].lx, evil.st.fs, evil.st.ax, evil.st.b, evil.v, evil.p], [12, 0, null, 40, 1.5, 1, null, [["a", 1, -10, 10]]], "numbers stay in range");
eq(/\)$/.test(GC.encodeLink({ rows: [row("y=sin(x)")] })), false, "never ends in a bracket"); eq(GC.decodeLink("?s=abc"), null, "an old link is not ours"); eq(back("g=%E0%A4%A").rows.length, 1, "a broken link does not throw");
eq(GC.pretty("y = x^2 >= e^(-x/2) * sqrt(3)").map(r => (r.up ? "^" : "") + r.t), ["y = x", "^2", " ≥ e", "^−x/2", "·√(3)"], "written nicely"); eq(GC.pretty("x^").length, 1, "an unfinished power");
eq([1, 2, 3, 6, -1, 4].map(i => GC.piLabel(i, 1 / 6)), ["π/6", "π/3", "π/2", "π", "−π/6", "2π/3"], "π steps"); eq([GC.piLabel(3, 2), GC.piStep(1.4), GC.piStep(0.001)], ["6π", 0.5, null], "large and tiny π steps");
const env = { P: { a: 2, b: 1 }, F: {}, M: GC.makeM(), userFns: {} };
eq(["y=x^2-3", "x=2", "x^2+y^2=9", "y>x^2", "(cos(t),sin(t))", "r=1+cos(θ)", "a=2", "(2,3)"].map(t => GC.analyze(t, env).kind), ["func", "xfunc", "implicit", "ineq", "parametric", "polar", "param", "point"], "kinds of rows");
eq(+GC.analyze("y = a x^2 + sin(0)", env).f(3).toFixed(6), 18, "a value");
eq([GC.tableXs(-2, 2, 1), GC.tableXs(2, 0, 0.5), GC.tableXs(0, 0.3, 0.1)], [[-2, -1, 0, 1, 2], [0, 0.5, 1, 1.5, 2], [0, 0.1, 0.2, 0.3]], "table steps, no rounding dust");
eq([GC.tableXs(0, 1e6, 1).length <= 501, GC.tableXs(0, 10, 0).length > 5, GC.tableXs(NaN, 2, 1), GC.tableXs(3, 3, 1)], [true, true, [], [3]], "table: huge range, bad step, nothing, one line");
{ const nm = (...t) => GC.axisNames(t.map(q => { const o = typeof q === "string" ? { text: q } : { ...q }; try { o.desc = GC.analyze(o.text, env); } catch (e) { o.err = e.message; } return o; }));
	eq([nm("s(t) = 5t^2"), nm("a = 2", "", "C(q) = a q"), nm("s(t) = 5t^"), nm("C(x) = 2x"), nm("x(t) = t^2"), nm({ text: "y = x", show: false }, "s(t) = t")], [["t", "s"], ["q", "C"], ["t", "s"], ["x", "C"], ["t", "x"], ["t", "s"]], "the axes take the letters of the first equation");
	eq([nm("f(x) = x^2"), nm("y = x", "s(t) = t"), nm("y(x) = x"), nm("(cos(t), sin(t))"), nm("")], [null, null, null, null, null], "the usual x and y"); eq(back(GC.encodeLink({ rows: [row("s(t) = t")], st: GC.styleOf({ an: 0 }) })).st.an, 0, "switched off stays off in a link"); }
{ const st = GC.styleOf({ mt: "Dr. Kim & co: 50% ~ #1", ms: 38.5, mx: 40.2, my: 97, mc: "2d70b3" }), t = GC.decodeLink("?" + new URL("https://mes.fm/2d?" + GC.encodeLink({ rows: [row("x")], st })).search.slice(1)).st; eq(t, st, "the text on the picture comes back"); }
console.log(n + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);
