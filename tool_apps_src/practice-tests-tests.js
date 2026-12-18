// node tool_apps_src/practice-tests-tests.js  -- MES Practice Tests (tool_apps_src/practice-tests/lib.js + passages.js)
"use strict";
const T = require("./practice-tests/lib.js"), P = require("./practice-tests/passages.js");
let n = 0, bad = 0;
const fails = {};
function ok(c, m) { n++; if (!c) { bad++; const k = m.replace(/\d+/g, "#"); fails[k] = (fails[k] || 0) + 1; if (fails[k] <= 3) console.log("FAIL", m); } }
const strip = s => String(s).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
const close = (a, b, t) => Math.abs(a - b) <= (t || 1e-9);
const SEEDS = +process.env.SEEDS || 400;

// ---------- parseNum ----------
[["1 245", 1245], ["1,245", 1245], ["$3.50", 3.5], ["3.5", 3.5], ["−8", -8], ["-8", -8], ["3/4", 0.75], ["1 1/2", 1.5], ["24 cm", 24], ["45°", 45], ["12%", 12], ["12 345", 12345], [".5", 0.5], ["7 square units", 7], ["35 minutes", 35], ["10 000", 10000], ["€", NaN], ["abc", NaN], ["", NaN]]
	.forEach(([s, v]) => ok(isNaN(v) ? isNaN(T.parseNum(s)) : close(T.parseNum(s), v), "parseNum " + s + " -> " + T.parseNum(s)));

// ---------- independent answers (recomputed from item.data, not from the generator's own maths) ----------
const gcd = (a, b) => b ? gcd(b, a % b) : Math.abs(a);
const fracVal = html => { const m = String(html).match(/<span>(\d+)<\/span><span>(\d+)<\/span>/); if (m) return (/^−/.test(strip(html)) ? -1 : 1) * m[1] / m[2]; return T.parseNum(strip(html)); };
const choiceVal = c => /pt-fr/.test(c) ? fracVal(c) : strip(c).endsWith("%") ? T.parseNum(strip(c)) / 100 : T.parseNum(strip(c));
const V = {
	"g4-place": (it, d) => it.q.includes("expanded") ? strip(it.choices[it.answer]).replace(/\s| /g, "").split("+").reduce((s, x) => s + +x, 0) === d.n : T.parseNum(strip(it.choices[it.answer])) === d.val && String(d.n).split("").filter(x => +x === d.d).length === 1,
	"g4-round": (it, d) => it.answer === Math.round(d.n / d.place) * d.place,
	"g4-compare": (it, d) => T.parseNum(strip(it.choices[it.answer])) === (d.most ? Math.max(...d.nums) : Math.min(...d.nums)),
	"g4-numline": (it, d) => close(it.answer, d.start + d.at * d.step, 1e-6),
	"g4-addsub": (it, d) => it.answer === (d.op === "as" ? d.a + d.b - d.c : d.op === "+" ? d.a + d.b : d.a - d.b) && it.answer >= 0,
	"g4-mult": (it, d) => it.type === "mc" ? strip(it.choices[it.answer]).endsWith("= " + d.a * d.b) : it.answer === d.a * d.b,
	"g4-div": (it, d) => it.answer === (d.kind === "share" || d.kind === "packs" ? Math.floor(d.n / d.b) : d.kind === "left" ? d.n % d.b : Math.ceil(d.n / d.b)),
	"g4-missing": (it, d) => { const s = d.s.replace("☐", "(" + it.answer + ")").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-"); const [l, r] = s.split("="); return close(eval(l), eval(r)); },
	"g4-fracshade": (it, d) => close(fracVal(it.choices[it.answer]), (d.not ? d.n - d.k : d.k) / d.n),
	"g4-fraceq": (it, d) => d.fs ? close(fracVal(it.choices[it.answer]), Math.max(...d.fs.map(f => f[0] / f[1]))) : close(fracVal(it.choices[it.answer]), d.b[0] / d.b[1]) && it.choices.filter(c => close(fracVal(c), d.b[0] / d.b[1])).length === 1,
	"g4-decimal": (it, d) => d.set ? T.parseNum(strip(it.choices[it.answer])) === Math.max(...d.set) : close(T.parseNum(strip(it.choices[it.answer])), d.k / (d.hund ? 100 : 10)),
	"g4-change": (it, d) => close(it.answer * 100, d.pay - d.costs.reduce((s, x) => s + x, 0), 1e-6) && it.answer > 0,
	"g4-coins": (it, d) => close(it.answer * 100, (d.price || 0) ? d.price - d.list.reduce((s, x) => s + x, 0) : d.list.reduce((s, x) => s + x, 0), 1e-6),
	"g4-clock": (it, d) => strip(it.choices[it.answer]) === d.h + ":" + String(d.m).padStart(2, "0"),
	"g4-elapsed": (it, d) => it.type === "num" ? it.answer === d.dur : strip(it.choices[it.answer]) === T.hm(d.start + d.dur),
	"g4-perimarea": (it, d) => it.answer === (d.W ? d.W * d.H - d.cw * d.ch : d.area ? d.w * d.h : 2 * (d.w + d.h)),
	"g4-convert": (it, d) => { const s = d.q.replace(/ /g, ""), F = { m: 100, cm: 1, mm: 0.1, km: 100000, kg: 1000, g: 1, L: 1000, mL: 1 }, m = s.match(/^([\d.]+) (\w+)(?: ([\d.]+) (\w+))? = ☐ (\w+)$/); if (!m) return false; const tot = m[1] * F[m[2]] + (m[3] ? m[3] * F[m[4]] : 0); return close(it.answer * F[m[5]], tot, 1e-6); },
	"g4-shapes": (it, d) => d.s ? it.answer === { cube: [6, 12, 8], "rectangular prism": [6, 12, 8], "triangular prism": [5, 9, 6], "square-based pyramid": [5, 8, 5], "triangular pyramid": [4, 6, 4], "pentagonal prism": [7, 15, 10] }[d.s][d.what === "faces" ? 0 : d.what === "edges" ? 1 : 2] : (it.choices[it.answer].match(/points="([^"]+)"/)[1].trim().split(" ").length === d.sides),
	"g4-symmetry": (it, d) => it.answer === { square: 4, rectangle: 2, "equilateral triangle": 3, hexagon: 6, pentagon: 5, "isosceles triangle": 1, "scalene triangle": 0, rhombus: 2, parallelogram: 0, "isosceles trapezoid": 1, octagon: 8 }[d.s],
	"g4-pattern": (it, d) => { const s = d.seq, d1 = s[1] - s[0], d2 = s[2] - s[1]; if (it.q.includes("10th")) return it.answer === s[0] + 9 * d1; if (d1 === d2) return it.answer === s[4] + d1; if (s.every((x, i) => !i || x === 2 * s[i - 1])) return it.answer === 2 * s[4]; return it.answer === s[4] + (s[4] - s[3]) + 1; },
	"g4-rule": (it, d) => it.type === "mc" ? strip(it.choices[it.answer]) === "Multiply by " + d.m && d.rows.every(r => r[1] === r[0] * d.m) : it.answer === d.m * d.x + d.b,
	"g4-bars": (it, d) => { const v = d.vals; if (it.q.includes("total")) return it.answer === v.reduce((s, x) => s + x, 0); if (it.q.includes("more")) { const nm = [...it.q.matchAll(/<b>([^<]+)<\/b>/g)].map(m => m[1]); return it.answer === v[d.cats.indexOf(nm[0])] - v[d.cats.indexOf(nm[1])] && it.answer > 0; } const nm = it.q.match(/<b>([^<]+)<\/b>/)[1]; return it.answer === v[d.cats.findIndex(c => c.toLowerCase() === nm.toLowerCase())]; },
	"g4-picto": (it, d) => it.answer === d.counts[d.d] * d.key && Number.isInteger(it.answer),
	"g4-chance": (it, d) => { if (d.e) { const w = d.n === 0 ? "Impossible" : d.n === d.tot ? "Certain" : 2 * d.n > d.tot ? "Likely" : "Unlikely"; return strip(it.choices[it.answer]) === w; } const t = d.most ? Math.max(...d.counts) : Math.min(...d.counts); return strip(it.choices[it.answer]).toLowerCase() === ["red", "blue", "green", "yellow"][d.counts.indexOf(t)] && d.counts.filter(x => x === t).length === 1; },
	"g7-int": (it, d) => d.q ? close(it.answer, eval(d.q.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-"))) : d.sub !== undefined ? it.answer === (d.sub ? d.a - d.b : d.a + d.b) : it.answer === d.a + d.b,
	"g7-intline": (it, d) => it.answer === d.start + d.at * d.step && d.start < 0,
	"g7-order": (it, d) => close(it.answer, eval(d.s.replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/(\d+)²/g, "($1*$1)"))),
	"g7-decimal": (it, d) => d.x ? close(it.answer * 100, d.x + d.y, 1e-6) : d.p ? close(it.answer * 100, d.p * d.n, 1e-6) : d.tot ? close(it.answer * 100 * d.m, d.tot, 1e-6) : close(it.answer, d.kg - d.kg2, 1e-9),
	"g7-percent": (it, d) => d.base ? close(it.answer, d.base * d.p / 100) : d.off ? close(it.answer, d.price * (100 - d.off) / 10000, 1e-6) : d.pr ? close(it.answer, d.pr * 1.12 / 100, 1e-6) && Number.isInteger(Math.round(d.pr * 12) / 100) : close(it.answer, (d.nw - d.old) / d.old * 100, 1e-6) && Number.isInteger(d.nw),
	"g7-fracops": (it, d) => close(fracVal(it.choices[it.answer]), d.sub ? d.a / d.b - d.c / d.d : d.a / d.b + d.c / d.d, 1e-9) && gcd(d.ans[0], d.ans[1]) === 1,
	"g7-fdp": (it, d) => d.vals ? close(choiceVal(it.choices[it.answer]), Math.max(...d.vals), 1e-6) : it.type === "num" ? close(it.answer, d.f[0] / d.f[1] * 100, 1e-6) : close(T.parseNum(strip(it.choices[it.answer])), d.f[0] / d.f[1], 1e-9),
	"g7-ratio": (it, d) => d.A ? (() => { const [x, y] = strip(it.choices[it.answer]).split(":").map(Number); return x * d.B === y * d.A && gcd(x, y) === 1; })() : it.q.includes("beach") ? it.answer === d.r2 * d.m : it.answer === d.r1 * d.m,
	"g7-rate": (it, d) => d.n ? close(it.answer * d.n * 100, d.tot, 1e-6) : d.p1 ? strip(it.choices[it.answer]).startsWith(d.p1 / d.n1 < d.p2 / d.n2 ? "Pack A" : "Pack B") && d.p1 / d.n1 !== d.p2 / d.n2 : close(it.answer * d.h, d.dist, 1e-9),
	"g7-eq": (it, d) => { const [l, r] = d.s.replace(/−/g, "-").split("="); const ev = e => eval(e.replace(/(\d)x/g, "$1*x").replace(/x/g, "(" + it.answer + ")")); return close(ev(l), ev(r)); },
	"g7-linear": (it, d) => it.type === "mc" ? (() => { const s = strip(it.choices[it.answer]).replace(/−/g, "-").replace(/\s/g, ""); const m = s.match(/^(\d*)n([+-]\d+)?$/); return m && (+(m[1] || 1)) === d.m && (+(m[2] || 0)) === d.b; })() : it.answer === d.m * d.x + d.b,
	"g7-area": (it, d) => close(it.answer, d.kind === "parallelogram" ? d.b * d.h : d.kind === "triangle" ? d.b * d.h / 2 : (d.a + d.b) * d.h / 2),
	"g7-circle": (it, d) => { const r = d.dia ? d.v / 2 : d.v; if (!it.tol) return it.answer === (d.dia ? r : 2 * r); return close(it.answer, d.area ? 3.14 * r * r : 6.28 * r, 0.006) && close(it.alts[0], d.area ? Math.PI * r * r : 2 * Math.PI * r, 0.006); },
	"g7-angles": (it, d) => { if (it.q.includes("straight")) return it.answer === 180 - d.a; if (it.q.includes("isosceles")) return 2 * it.answer + d.a === 180; return it.answer + d.a + d.b === 180 && it.answer > 0; },
	"g7-coords": (it, d) => strip(it.choices[it.answer]).replace(/−/g, "-") === "(" + (d.x + (d.dx || 0)) + ", " + (d.y + (d.dy || 0)) + ")",
	"g7-stats": (it, d) => { if (d.part) { return (d.part.reduce((s, x) => s + x, 0) + it.answer) / (d.part.length + 1) === d.target; } const a = d.data.slice().sort((x, y) => x - y); if (d.what === "range") return it.answer === a[a.length - 1] - a[0]; if (d.what === "median") return it.answer === a[(a.length - 1) / 2]; if (d.what === "mean") return it.answer === a.reduce((s, x) => s + x, 0) / a.length && Number.isInteger(it.answer); const c = {}; a.forEach(x => c[x] = (c[x] || 0) + 1); const mx = Math.max(...Object.values(c)); return c[it.answer] === mx && Object.values(c).filter(v => v === mx).length === 1; },
	"g7-prob": (it, d) => close(fracVal(it.choices[it.answer]) || T.parseNum(strip(it.choices[it.answer])), d.num / d.den)
};


// ---------- checks for the Grade 3 / 5 / 6 / 8 / 10 generators (2026-12-18) ----------
const mixVal = c => { const w = String(c).match(/pt-mix">(\d+)</), f = String(c).match(/<span>(\d+)<\/span><span>(\d+)<\/span>/); if (!w && !f) return T.parseNum(strip(c)); return (w ? +w[1] : 0) + (f ? f[1] / f[2] : 0); };
const ch = it => strip(it.choices[it.answer]);
const ev = (s, x) => eval(String(s).replace(/[−]/g, "-").replace(/×/g, "*").replace(/÷/g, "/").replace(/(\d)\(/g, "$1*(").replace(/(\d)([nx])/g, "$1*$2").replace(/[nx]/g, "(" + x + ")"));
const pairOf = c => strip(c).replace(/−/g, "-").replace(/[()\s]/g, "").split(",").map(Number);
const isPr = n => { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; };
const nFac = n => { let k = 0; for (let i = 1; i <= n; i++) if (n % i === 0) k++; return k; };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const triKind = a => Math.max(...a) === 90 ? "Right triangle" : Math.max(...a) > 90 ? "Obtuse triangle" : "Acute triangle";
const angKind = d => d < 90 ? "Acute" : d === 90 ? "Right" : d < 180 ? "Obtuse" : d === 180 ? "Straight" : "Reflex";
const pad = n => String(n).padStart(2, "0");
Object.assign(V, {
	"g3-place": (it, d) => d.H !== undefined ? it.answer === 100 * d.H + 10 * d.T + d.O : d.tens ? it.answer === Math.floor(d.n / 10) : (() => { const v = T.parseNum(ch(it)), s = String(d.n); return v === d.val && [+s[0] * 100, +s[1] * 10, +s[2]].includes(v) && v > 0; })(),
	"g3-addsub": (it, d) => it.answer === (d.add ? d.a + d.b : d.a - d.b) && it.answer >= 0 && it.answer <= 999,
	"g3-mult": (it, d) => d.missing ? it.answer * d.a === d.a * d.b && it.q.includes("= " + d.a * d.b) : it.answer === d.a * d.b,
	"g3-share": (it, d) => it.answer * d.d === d.n,
	"g3-fracset": (it, d) => it.answer === d.n / d.d * d.k && d.n % d.d === 0,
	"g3-calendar": (it, d) => d.w ? it.answer === 7 * d.w : d.len ? it.answer === d.len - d.d1 + d.d2 : ch(it) === DAYS[(d.d0 + d.k) % 7],
	"g3-skip": (it, d) => { const s = d.seq, st = s[1] - s[0]; return s.every((x, i) => !i || x - s[i - 1] === st) && it.answer === s[3] + st && it.answer >= 0; },
	"g3-measure": (it, d) => d.u ? ch(it) === d.u[1] : d.sides ? it.answer === d.sides.reduce((a, b) => a + b, 0) : it.answer === 2 * (d.w + d.h),
	"g3-tally": (it, d) => { const v = d.vals, bars = (it.html.match(/<td><span class="pt-tally">(.*?)<\/span><\/td>/g) || []).map(t => (t.match(/pt-tg/g) || []).length * 5 + (t.replace(/<span class="pt-tg">\|\|\|\|<\/span>/g, "").match(/\|/g) || []).length); if (bars.join() !== v.join()) return false; return d.kind === "one" ? it.answer === v[d.i] : d.kind === "more" ? it.answer === Math.max(...v) - Math.min(...v) : it.answer === v.reduce((a, b) => a + b, 0); },
	"g5-bignum": (it, d) => d.to ? close(it.answer, Math.round(Math.round(d.x * 1000) / (1000 / d.to)) / d.to, 1e-9) : d.place ? it.answer === Math.round(d.n / d.place) * d.place : T.parseNum(ch(it)) === d.val && +String(d.num)[String(d.num).length - 1 - d.pos] * Math.pow(10, d.pos) === d.val,
	"g5-mult2": (it, d) => it.answer === d.a * d.b,
	"g5-longdiv": (it, d) => it.answer === (d.kind === "vans" ? Math.ceil(d.n / d.b) : d.askR ? d.n % d.b : Math.floor(d.n / d.b)),
	"g5-factors": (it, d) => d.n ? d.n % T.parseNum(ch(it)) === 0 && it.choices.filter(c => d.n % T.parseNum(strip(c)) === 0).length === 1 : d.p ? isPr(T.parseNum(ch(it))) && it.choices.filter(c => isPr(T.parseNum(strip(c)))).length === 1 : it.answer === nFac(d.m),
	"g5-mixed": (it, d) => close(mixVal(it.choices[it.answer]), d.num / d.d) && it.choices.filter(c => close(mixVal(c), d.num / d.d)).length === 1,
	"g5-decops": (it, d) => d.items ? close(it.answer * 100, d.pay - d.items.reduce((a, b) => a + b, 0), 1e-6) && it.answer > 0 : close(it.answer, d.add ? d.a + d.b : d.a - d.b, 1e-9) && it.answer > 0,
	"g5-volume": (it, d) => d.V ? it.answer * d.l * d.w === d.V : it.answer === d.l * d.w * d.h,
	"g5-onestep": (it, d) => { const [l, r] = d.s.split("="); return close(ev(l, it.answer), ev(r, it.answer)); },
	"g5-move": (it, d) => { const [a, b] = pairOf(it.choices[it.answer]); return d.k !== undefined && d.dx === undefined ? a === 2 * d.k - d.x && b === d.y : a === d.x + d.dx && b === d.y + (d.dy || 0); },
	"g5-triangles": (it, d) => d.sides ? ch(it).toLowerCase() === (new Set(d.sides).size === 1 ? "equilateral" : new Set(d.sides).size === 2 ? "isosceles" : "scalene") && d.sides.reduce((a, b) => a + b) > 2 * Math.max(...d.sides) : d.ang ? ch(it) === triKind(d.ang) && d.ang.reduce((a, b) => a + b) === 180 && Math.min(...d.ang) > 0 : it.answer === 180 - d.a - d.b && it.answer > 0,
	"g5-survey": (it, d) => { const v = d.vals, t = v.reduce((a, b) => a + b, 0); return d.kind === "tot" ? it.answer === t : d.kind === "or" ? it.answer === v[d.i] + v[d.j] && d.i !== d.j : close(fracVal(it.choices[it.answer]), v[d.i] / t); },
	"g6-gcflcm": (it, d) => d.x ? it.answer === d.x * d.y / gcd(d.x, d.y) : d.kind === "cf" ? (() => { const v = T.parseNum(ch(it)); return d.a % v === 0 && d.b % v === 0 && it.choices.filter(c => { const u = T.parseNum(strip(c)); return d.a % u === 0 && d.b % u === 0; }).length === 1; })() : it.answer === gcd(d.a, d.b),
	"g6-decmul": (it, d) => close(it.answer, ev(d.s, 0), 1e-9),
	"g6-percent": (it, d) => d.kind === "grid" ? it.answer === (it.svg.match(/pt-s-fill/g) || []).length : d.kind === "of" ? close(it.answer, d.base * d.p / 100) : close(it.answer, d.part / d.whole * 100),
	"g6-fracof": (it, d) => d.w ? close(mixVal(it.choices[it.answer]), d.w * d.k / d.d) && it.choices.filter(c => close(mixVal(c), d.w * d.k / d.d)).length === 1 : it.answer === d.n / d.d * d.k,
	"g6-expr": (it, d) => d.right ? it.choices[it.answer] === d.right : d.c !== undefined ? it.answer === d.a * (d.n + d.b) - d.c && it.answer > 0 : it.answer === (d.br ? d.a * (d.n + d.b) : d.a * d.n + d.b),
	"g6-angletype": (it, d) => d.b ? it.answer === 360 * d.a / d.b : ch(it) === angKind(d.deg),
	"g6-time24": (it, d) => d.dur ? it.answer === d.e - d.s && d.e > d.s : d.to12 ? ch(it) === T.hm(d.h * 60 + d.m) : ch(it) === pad(d.h) + ":" + pad(d.m),
	"g8-roots": (it, d) => d.sq !== undefined ? it.answer === (d.sq ? d.n * d.n : d.n) : it.type === "mc" ? (() => { const [a, b] = ch(it).split(" and ").map(Number); return a * a < d.x && b * b > d.x && b === a + 1; })() : Math.abs(it.answer - Math.sqrt(d.x)) <= 0.05,
	"g8-pyth": (it, d) => d.find === "c" ? it.answer ** 2 === d.a ** 2 + d.b ** 2 : d.find === "b" ? it.answer ** 2 + d.a ** 2 === d.c ** 2 : Math.abs(it.answer - Math.hypot(d.w, d.h)) <= 0.05,
	"g8-fracmd": (it, d) => close(mixVal(it.choices[it.answer]), d.div ? d.a / d.b / (d.c / d.d) : d.a / d.b * d.c / d.d, 1e-9) && it.choices.filter(c => close(mixVal(c), d.div ? d.a * d.d / (d.b * d.c) : d.a * d.c / (d.b * d.d), 1e-9)).length === 1,
	"g8-percent": (it, d) => d.kind === "of" ? close(it.answer, d.base * d.p / 100, 1e-9) : d.kind === "chg" ? close(it.answer, Math.abs(d.nw - d.old) / d.old * 100, 1e-9) && Number.isInteger(d.nw) : close(it.answer, d.price * (1 - d.d1 / 100) * (1 - d.d2 / 100), 0.006),
	"g8-intmd": (it, d) => close(it.answer, ev(d.s, 0)) && Number.isInteger(it.answer),
	"g8-eq": (it, d) => { const [l, r] = d.s.split("="); return close(ev(l, it.answer), ev(r, it.answer)); },
	"g8-graphline": (it, d) => d.x1 !== undefined ? it.answer === (d.y2 - d.y1) / (d.x2 - d.x1) : d.x !== undefined ? it.answer === d.m * d.x + d.b : (() => { const m = ch(it).replace(/−/g, "-").replace(/\s/g, "").match(/^y=(-?\d*)x([+-]\d+)?$/); return m && +(m[1] === "" ? 1 : m[1] === "-" ? -1 : m[1]) === d.m && +(m[2] || 0) === d.b; })(),
	"g8-solids": (it, d) => d.kind === "sa" ? it.answer === 2 * (d.l * d.w + d.l * d.h + d.w * d.h) : d.kind === "tp" ? it.answer === d.b * d.h / 2 * d.L : Math.abs(it.answer - 3.14 * d.r * d.r * d.H) <= 0.006 && Math.abs(it.alts[0] - Math.PI * d.r * d.r * d.H) <= 0.006,
	"g8-prob2": (it, d) => d.n ? it.answer === d.n && d.n % 6 === 0 : close(fracVal(it.choices[it.answer]), d.num / d.den),
	"g10-pay": (it, d) => d.h ? close(it.answer, d.wage * d.h, 0.006) : d.H ? close(it.answer, d.wage * 40 + 1.5 * d.wage * (d.H - 40), 0.006) : it.answer * d.wage >= d.goal - 1e-9 && (it.answer - 1) * d.wage < d.goal,
	"g10-tax": (it, d) => d.kind === "tax" ? close(it.answer, d.price * 1.12, 0.006) : d.kind === "off" ? close(it.answer, d.price * (1 - d.off / 100) * 1.12, 0.011) : close(it.answer, d.bill * (1.05 + d.tip / 100), 0.021),
	"g10-interest": (it, d) => d.kind === "si" ? close(it.answer, d.P * d.r * d.t / 100, 0.006) : d.kind === "ci" ? close(it.answer, d.P * (1 + d.r / 100) ** d.t, 0.011) : close(it.answer, d.P * (1 + d.r / 100) ** d.t - d.P - d.P * d.r * d.t / 100, 0.021) && it.answer > 0,
	"g10-budget": (it, d) => { const sum = [...it.html.matchAll(/\$([\d\s ]+)</g)].reduce((s, m) => s + T.parseNum(m[1]), 0); if (sum !== d.spent) return false; return d.kind === "left" ? it.answer === d.inc - d.spent && it.answer > 0 : d.kind === "pct" ? close(it.answer, d.rent / d.inc * 100, 0.051) : it.answer === Math.ceil(d.goal / (d.inc - d.spent)); },
	"g10-exchange": (it, d) => d.kind === "to" ? close(it.answer, d.amt * d.rate, 0.006) : d.kind === "from" ? close(it.answer, d.amt / d.rate, 0.006) : close(it.answer, d.amt * d.rate * (1 - d.fee / 100), 0.006),
	"g10-unitprice": (it, d) => d.per ? close(it.answer, d.p / d.q * d.per, 0.006) : ch(it).startsWith(d.p1 / d.q1 < d.p2 / d.q2 ? "Size A" : "Size B"),
	"g10-scale": (it, d) => d.kind === "km" ? close(it.answer, d.sc * d.cm) : d.kind === "ratio" ? close(it.answer, d.d * d.S / 100000, 1e-9) : close(it.answer, d.km * 100000 / d.S, 1e-9),
	"g10-pctchange": (it, d) => d.kind === "new" ? close(it.answer, d.p * (1 + (d.up ? 1 : -1) * d.pc / 100), 1e-9) && Number.isInteger(it.answer) : d.kind === "chg" ? close(it.answer, (d.n - d.o) / d.o * 100, 0.051) : close(it.answer * (1 - d.off / 100), d.sale, 1e-9),
	"g10-convert": (it, d) => Math.abs(it.answer - d.v * d.f) <= 0.05,
	"g10-tank": (it, d) => d.l ? it.answer === d.l * d.w * d.h / 1000 : d.r ? Math.abs(it.answer - Math.PI * d.r * d.r * d.H / 1000) <= 0.06 : Math.abs(it.answer - d.vol / d.rate / 60) <= 0.0501,
	"g10-plans": (it, d) => d.fb === undefined ? close(it.answer, (d.fa * 100 + d.ra * d.g) / 100, 1e-9) : d.g !== undefined ? ch(it) === (d.fa * 100 + d.ra * d.g < d.fb * 100 + d.rb * d.g ? "Plan A" : "Plan B") : (d.fb * 100 + d.rb * it.answer < d.fa * 100 + d.ra * it.answer) && !(d.fb * 100 + d.rb * (it.answer - 1) < d.fa * 100 + d.ra * (it.answer - 1)),
	"g10-trip": (it, d) => d.dep === undefined ? Math.abs(it.answer - d.d / d.sp * 60) <= 0.5 : ch(it) === T.hm(d.dep + Math.round(d.d / d.sp * 60) + d.stop),
	"g10-ladder": (it, d) => d.a ? close(it.answer ** 2, d.a ** 2 + d.b ** 2, 1e-9) : d.L ? Math.abs(it.answer - Math.sqrt(d.L ** 2 - d.foot ** 2)) <= 0.05 : Math.abs(it.answer - Math.hypot(d.w, d.h) / 2.54) <= 0.05,
	"g10-paint": (it, d) => d.W ? close(it.answer, d.W * d.H - d.win, 0.011) && it.answer > 0 : it.answer === Math.ceil(d.area * 2 / d.cov - 1e-9),
	"g10-twoway": (it, d) => d.kind === "read" ? it.answer === d.c : d.kind === "pct" ? close(it.answer, (d.a + d.c) / (d.a + d.b + d.c + d.d) * 100, 0.051) : close(it.answer, d.a / (d.a + d.b) * 100, 0.051),
	"g10-average": (it, d) => { const s = d.marks.reduce((a, b) => a + b, 0); return d.kind === "mean" ? close(it.answer, s / d.marks.length, 0.051) : d.kind === "need" ? it.answer === d.target * (d.marks.length + 1) - s && it.answer <= 100 : close(it.answer, d.marks.reduce((a, m, i) => a + m * d.wts[i], 0) / 100, 0.051); }
});

// ---------- every generator, every difficulty, many seeds ----------
const inputFor = it => it.type === "mc" ? it.answer : it.type === "multi" ? it.answer : (it.prefix || "") + (it.money ? it.answer.toFixed(2) : T.fmt(it.answer));
T.GENS.forEach(g => {
	ok(V[g.id], "independent check exists for " + g.id);
	ok(T.TOPICS[g.grade].some(t => t[0] === g.topic), "known topic " + g.id);
	T.DIFFS.forEach(diff => {
		const keys = new Set();
		for (let s = 1; s <= SEEDS; s++) {
			const R = T.Rand(T.hashStr(g.id + diff) + s * 7919);
			let it;
			try { it = T.makeItem(g, R, diff, g.grade); } catch (e) { ok(false, g.id + " " + diff + " seed " + s + " threw " + e.message); continue; }
			const tag = g.id + " " + diff + " #" + s;
			keys.add(it.key);
			ok(["mc", "num", "multi"].includes(it.type), "type " + tag);
			ok(typeof it.key === "string" && it.key.length > 1, "key " + tag);
			const all = [it.q, it.svg || "", it.html || "", it.explain, (it.choices || []).join("|"), String(it.answer)].join(" ");
			ok(!/undefined|NaN|Infinity|\[object/.test(all), "no undefined/NaN " + tag + " :: " + all.slice(0, 200));
			ok((all.match(/<svg/g) || []).length === (all.match(/<\/svg>/g) || []).length, "svg tags balanced " + tag);
			ok(strip(it.explain).length > 20, "has explanation " + tag);
			if (it.type === "mc") {
				ok(it.choices.length === 4 || (it.choices.length >= 3 && g.id === "g7-rate"), "4 choices " + tag);
				ok(new Set(it.choices).size === it.choices.length, "unique choices " + tag + " " + it.choices.map(strip).join(" | "));
				ok(it.answer >= 0 && it.answer < it.choices.length, "answer index " + tag);
			} else {
				ok(isFinite(it.answer), "finite answer " + tag);
				ok(it.answer >= 0 || it.neg, "non-negative or flagged " + tag + " " + it.answer);
				ok(Math.abs(it.answer * 1e6 - Math.round(it.answer * 1e6)) < 1e-3, "tidy number " + tag + " " + it.answer);
			}
			ok(T.checkAnswer(it, inputFor(it)).score === 1, "correct answer scores 1 " + tag + " input " + inputFor(it));
			if (it.type === "num" && !(it.alts || []).some(x => Math.abs(x - it.answer - 1) <= (it.tol || 0))) ok(T.checkAnswer(it, String(it.answer + 1)).score === 0, "wrong answer scores 0 " + tag);
			if (it.type === "mc") ok(T.checkAnswer(it, (it.answer + 1) % it.choices.length).score === 0, "wrong choice scores 0 " + tag);
			ok(it.fit >= 2 && it.fit <= 11 && T.fitLabel(it.fit).includes("ages"), "fit label " + tag);
			if (V[g.id]) { let v = false; try { v = V[g.id](it, it.data || {}); } catch (e) { v = false; } ok(v, "independent answer check " + tag + " :: " + strip(it.q).slice(0, 120) + " => " + (it.type === "mc" ? strip(it.choices[it.answer]) : it.answer)); }
		}
		ok(keys.size >= Math.min(4, SEEDS / 20), "variety " + g.id + " " + diff + " (" + keys.size + " different items)");
	});
});

// ---------- passages ----------
const SK = T.SKILLS.map(s => s[0]);
const ids = new Set();
P.forEach(p => {
	ok(!ids.has(p.id), "unique passage id " + p.id); ids.add(p.id);
	ok([4, 7].includes(p.grade) && T.GENRES[p.genre], "grade / genre " + p.id);
	ok(strip(p.html).split(" ").length > (p.genre === "poem" ? 50 : 80), "passage long enough " + p.id);
	ok(p.qs.length >= 5, "5+ questions " + p.id);
	ok(p.qs.some(q => q.type === "written"), "has a written question " + p.id);
	p.qs.forEach((q, i) => {
		const tag = p.id + "#" + i;
		ok(SK.includes(q.skill), "known skill " + tag + " " + q.skill);
		ok(T.DIFFS.includes(q.diff), "diff " + tag);
		ok(q.q && strip(q.why || q.rubric || "").length > 15, "question + explanation " + tag);
		if (q.type === "mc") { ok(q.c.length === 4 && new Set(q.c).size === 4, "4 unique choices " + tag); }
		else if (q.type === "multi") { ok(q.c.length >= 4 && q.right.length === 2 && q.right.every(r => r < q.c.length) && /TWO/.test(q.q), "multi " + tag); }
		else if (q.type === "order") { ok(q.c.length >= 3 && new Set(q.c).size === q.c.length, "order " + tag); }
		else if (q.type === "written") {
			ok(q.model && q.keys.length >= q.need && q.rubric, "written fields " + tag);
			ok(T.writtenScore({ keys: q.keys, need: q.need }, q.model).score === 1, "model answer gets full marks " + tag + " hits " + T.writtenScore({ keys: q.keys, need: q.need }, q.model).hit);
			ok(T.writtenScore({ keys: q.keys, need: q.need }, "I don't know").score === 0, "empty-ish answer gets 0 " + tag);
		} else ok(false, "question type " + tag);
	});
});
[4, 7].forEach(g => Object.keys(T.GENRES).forEach(ge => { if (ge !== "opinion") ok(T.passagesFor(g).some(p => p.genre === ge) || (ge === "opinion"), "grade " + g + " has a " + ge); }));
[4, 7].forEach(g => SK.forEach(s => ok(T.passagesFor(g).some(p => p.qs.some(q => q.skill === s)), "grade " + g + " has skill " + s)));

// ---------- whole tests ----------
[3, 4, 5, 6, 7, 8, 10].forEach(grade => ["numeracy", "literacy"].filter(sj => sj === "numeracy" || grade === 4 || grade === 7).forEach(subject => ["full", "quick", "topic"].forEach(mode => ["mixed", "easy", "medium", "hard"].forEach(diff => {
	for (let s = 1; s <= 60; s++) {
		const topics = mode === "topic" ? [subject === "numeracy" ? T.TOPICS[grade][s % T.TOPICS[grade].length][0] : T.SKILLS[s % T.SKILLS.length][0]] : [];
		const cfg = { grade, subject, mode, diff, topics, seed: 1000 + s * 31 };
		const tag = [grade, subject, mode, diff, s].join(" ");
		const items = T.buildTest(cfg), again = T.buildTest(cfg);
		ok(items.length > 0, "items " + tag);
		ok(items.map(i => i.key).join() === again.map(i => i.key).join(), "same seed same test " + tag);
		ok(new Set(items.map(i => i.key)).size === items.length, "no repeated question " + tag);
		if (subject === "numeracy") {
			ok(items.length === T.LENGTH.numeracy[mode], "length " + tag);
			if (mode === "topic") ok(items.every(i => i.topic === topics[0]), "topic only " + tag);
			if (diff !== "mixed") ok(items.every(i => i.diff === diff), "difficulty only " + tag);
			if (mode === "full") ok(new Set(items.map(i => i.topic)).size === T.TOPICS[grade].length, "full test covers every topic " + tag);
		} else {
			if (mode === "topic") ok(items.every(i => i.topic === topics[0]) && items.length <= 10, "skill only " + tag);
			else { const ps = new Set(items.map(i => i.passage)); ok(ps.size === T.LENGTH.literacy[mode], "passages " + tag); if (mode === "full") ok(new Set([...ps].map(id => T.passageById(id).genre)).size >= 3, "mixed genres " + tag); }
			items.forEach(it => { if (it.type === "mc") ok(it.choices[it.answer] === P.find(p => p.id === it.passage).qs[+it.key.split("#")[1]].c[0], "shuffled answer still right " + tag);
				if (it.type === "order") ok(T.checkAnswer(it, it.answer).score === 1 && T.checkAnswer(it, it.start).score === 0, "order check " + tag);
				if (it.type === "multi") ok(T.checkAnswer(it, it.answer).score === 1 && T.checkAnswer(it, [it.answer[0]]).score === 0.5, "multi check " + tag); });
		}
		const sc = T.score(items, items.map(it => it.type === "written" ? { text: it.model } : it.type === "num" ? String(it.answer) : it.answer));
		ok(sc.got === items.length && sc.pct === 100, "all right = 100% " + tag + " got " + sc.got + "/" + items.length);
		ok(T.score(items, []).got === 0, "blank = 0 " + tag);
	}
}))));
// different seeds give different tests
const a = T.buildTest({ grade: 4, subject: "numeracy", mode: "full", diff: "mixed", seed: 1 }).map(i => i.key).join(), b = T.buildTest({ grade: 4, subject: "numeracy", mode: "full", diff: "mixed", seed: 2 }).map(i => i.key).join();
ok(a !== b, "different seeds differ");
ok(T.checkAnswer({ type: "written", keys: [["x"]], need: 1 }, { text: "anything at all here", mark: 0.5 }).score === 0.5, "self mark wins");

console.log((bad ? "FAILED " + bad + " of " : "ok, all ") + n + " checks");
process.exit(bad ? 1 : 0);
