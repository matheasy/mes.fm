/* node tool_apps_src/math-keys-tests.js : plain typing -> LaTeX (mes.fm/main_js/math-keys.js) */
var M = require("../mes.fm/main_js/math-keys.js"), bad = 0, n = 0;
function eq(a, b) { n++; var g = M.plain(a); if (g !== b) { bad++; console.log("FAIL " + a + "\n  got  " + g + "\n  want " + b); } }
eq("sqrt(x+1)/2", "\\frac{\\sqrt{x+1}}{2}");
eq("(a+b)/(c+d)", "\\frac{a+b}{c+d}");
eq("x^2 + y^2 = r^2", "x^{2} + y^{2} = r^{2}");
eq("x^(n+1)", "x^{n+1}");
eq("x^-1", "x^{-1}");
eq("x_10", "x_{10}");
eq("a+b/c", "a+\\frac{b}{c}");
eq("dy/dx", "\\frac{dy}{dx}");
eq("2x/3", "\\frac{2x}{3}");
eq("sin(x)/x", "\\frac{\\sin(x)}{x}");
eq("sin x", "\\sin x");
eq("2pi r", "2\\pi r");
eq("theta <= pi/2", "\\theta \\leq \\frac{\\pi}{2}");
eq("a*b", "a\\cdot b");
eq("x != 3", "x \\neq 3");
eq("x -> infinity", "x \\to \\infty");
eq("lim x->0 sin(x)/x", "\\lim_{x \\to 0} \\frac{\\sin(x)}{x}");
eq("sum from n=1 to infinity 1/n^2", "\\sum_{n=1}^{\\infty} \\frac{1}{n^{2}}");
eq("int from 0 to 1 x^2 dx", "\\int_{0}^{1} x^{2} dx");
eq("abs(x-1)", "\\left|x-1\\right|");
eq("cbrt(8)", "\\sqrt[3]{8}");
eq("root(4)(x)", "\\sqrt[4]{x}");
eq("vec(v)", "\\vec{v}");
eq('"if" x > 0', "\\text{if} x > 0");
eq("[[1,2],[3,4]]", "\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}");
eq("(x/2)^2", "\\left(\\frac{x}{2}\\right)^{2}");
eq("(-b +- sqrt(b^2-4ac))/(2a)", "\\frac{-b \\pm \\sqrt{b^{2}-4ac}}{2a}");
eq("1/2/3", "\\frac{\\frac{1}{2}}{3}");
eq("f(x,y)=xln(y^2-x)", "f(x,y)=x\\ln(y^{2}-x)");
/* LaTeX that is there already stays as it is */
["\\frac{a}{b}", "\\frac{\\partial f}{\\partial x} = 2xy", "\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}", "\\int_{0}^{1} x\\,dx", "a\\quad b", "\\hspace{.5cm} f(x,y)", "\\left(\\frac{a}{b}\\right)", "\\text{if } x \\ge 0", "\\sum_{n=1}^{\\infty} a_{n}"].forEach(function (t) { eq(t, t); });
eq("", ""); eq("(", "("); eq("x^", "x^"); eq("/", "/"); eq("a/", "a/"); eq("sqrt(", "sqrt(");
M.GROUPS.forEach(function (g) { g[1].forEach(function (k) { n++; if (!k[0] || !k[1] || !k[2]) { bad++; console.log("FAIL button", g[0], k); } }); });
console.log(n + " checks, " + bad + " failed"); process.exit(bad ? 1 : 0);
