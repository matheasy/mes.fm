/* node tool_apps_src/eq-view-tests.js : the typeset view of what is typed on /2d and /3d says the same as the graph */
"use strict";
const fs = require("fs"), path = require("path"), E = require("../mes.fm/main_js/eq-view.js"); let n = 0, bad = 0;
const is = (t, want, o) => { const g = E.tex(t, o), x = (g && g.one || String(g)).replace(/\\left|\\right/g, "").replace(/ /g, ""); if (x === want.replace(/ /g, "")) n++; else { bad++; console.log("FAIL " + t + "\n  got  " + x + "\n  want " + want); } }, ok = (c, m) => { if (c) n++; else { bad++; console.log("FAIL " + m); } };
is("sqrt(9-x^2-y^2)", "\\sqrt{9-{x}^{2}-{y}^{2}}"); is("√(9−x²)", "\\sqrt{9-{x}^{2}}");
is("z = (x^2 + y^2)/4 - 3", "z=\\frac{{x}^{2}+{y}^{2}}{4}-3");
is("1/2x", "\\frac{1}{2}x"); is("a b/c d", "\\frac{ab}{c}d"); is("1/(2x)", "\\frac{1}{2x}"); is("-x/2", "-\\frac{x}{2}"); is("a/b/c", "\\frac{\\frac{a}{b}}{c}");
is("x^-2", "{x}^{-2}"); is("x^2^3", "{x}^{{2}^{3}}"); is("(x+1)^2", "{(x+1)}^{2}"); is("(-2)^2", "{(-2)}^{2}"); is("-2^2", "-{2}^{2}"); is("x^2y", "{x}^{2}y"); is("(1/2)^x", "{(\\frac{1}{2})}^{x}"); is("exp(x)^2", "{(e^{x})}^{2}");
is("2*3", "2\\cdot3"); is("x 2", "x\\cdot2"); is("2*x", "2x"); is("x*-y", "x(-y)"); is("a--b", "a-(-b)");
is("sin^2(x)", "\\sin^{2}(x)"); is("sin(x)^2", "\\sin^{2}(x)"); is("sin x", "\\sin(x)"); is("2sin(x) cos(y)", "2\\,\\sin(x)\\,\\cos(y)"); is("asin(x)", "\\arcsin(x)"); is("log(x,2)", "\\log_{2}(x)"); is("log2(x)", "\\log_{2}(x)"); is("root(3,x)", "\\sqrt[3]{x}"); is("ylm(l,m,v,u)", "Y_{l,m}(v,u)");
is("|x-2|-1", "|x-2|-1"); is("⌊x⌋+⌈x⌉", "\\lfloor x\\rfloor+\\lceil x\\rceil"); is("floor(x)", "\\lfloor x\\rfloor"); is("x!", "x!"); is("1.5e3x", "1.5\\cdot10^{3}x");
is("r = θ/2 {0<=θ<=6π}", "r=\\frac{\\theta}{2}\\quad\\{0\\le\\theta\\le6\\pi\\}"); is("0 < x < 3", "0<x<3"); is("(cos(t), sin(t), t/3)", "(\\cos(t),\\sin(t),\\frac{t}{3})");
is("f(x, y) = x y", "f(x,y)=xy", { fns: { f: true } }); is("z = f(x)^2", "z={(f(x))}^{2}", { fns: { f: true } }); is("a(x-h)^2+k", "a{(x-h)}^{2}+k");
is("sqrt(9-x", "\\sqrt{9-x}"); is("x +", "x+\\square"); is("z = ", "z=\\square"); is("sqrt(", "\\sqrt{\\square}"); is("1/", "\\frac{1}{\\square}"); is("x^", "{x}^{\\square}");
for (const t of ["", "graph a sphere", "x & y", "\\input{x}", "x)", "a]"]) ok(E.tex(t) === null, "left as typed: " + t);
ok(E.tex("(x, y, z) {0<=u<=1}").many.split("\\\\").length === 4, "a triple on lines of its own");
/* every example of both pages can be read, and what lib.js reads this reads too */
for (const p of ["2d", "3d"]) { const src = fs.readFileSync(path.join(__dirname, p + "-graphing-calculator/app.js"), "utf8"), ex = src.slice(src.indexOf("var EXAMPLES"), src.indexOf("var DEFAULT_ROWS")), all = [...ex.matchAll(/'([^']*[=(][^']*)'/g)].map(m => m[1]).filter(t => !/^[A-Z]|Spher|Torus|Tang|sliders/.test(t)); ok(all.length > 15, p + " examples found"); all.forEach(t => ok(E.tex(t, { fns: { f: true } }), p + ": " + t)); }
console.log(n + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);
