// node tool_apps_src/pc-kit-tests.js -- the Percentage Calculator kit (mes.fm/percentagecalculator/js/pc-kit.js): safe sums and chart specs
const K = require('../mes.fm/percentagecalculator/js/pc-kit.js');
let n = 0, bad = 0;
function eq(got, want, what) {
  n++;
  const ok = typeof want === 'number' ? (isNaN(want) ? isNaN(got) : Math.abs(got - want) < 1e-9) : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { bad++; console.log('FAIL', what, 'got', got, 'want', want); }
}
const plain = t => { const s = String(t).replace(/,/g, ''); return /^-?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : NaN; };
[['13/5 + 4', 6.6], ['2(3+4)', 14], ['2^3^2', 512], ['(1+2)*3', 9], ['10 x 3', 30], ['3 ÷ 4', 0.75], ['1,200+5', 1205], ['.5+.5', 1],
 ['-3+1', -2], ['5-', NaN], ['1/0', NaN], ['abc', NaN], ['2+(3', NaN], ['15%+5', 20], ['$10*2', 20], ['7 − 2', 5], ['alert(1)', NaN], ['1e3', NaN]]
  .forEach(([t, v]) => eq(K.evalExpr(t, plain), v, 'evalExpr ' + t));
// mixed numbers and fraction characters (2026-12-11: "83 1/5" was read as 831/5 = 166.2)
[['83 1/5', 83.2], ['-1 3/4', -1.75], ['2½', 2.5], ['83 ½', 83.5], ['½', 0.5], ['2 1/2 + 1', 3.5], ['1 200 1/2', 1200.5], ['12 3/4%', 12.75],
 ['3\u20444', 0.75], ['2 1/2*2', 5], ['10 7/4', 107 / 4], ['5 1/0', NaN], ['1 1/2 1/2', NaN]]
  .forEach(([t, v]) => eq(K.evalExpr(t, plain), v, 'mixed ' + t));
[['83 1/5', true], ['2½', true], ['3\u20444', true]].forEach(([t, v]) => eq(K.isExpr(t), v, 'isExpr ' + t));
[['13/5+4', true], ['-3', false], ['12,5', false], ['5-2', true], ['(4)', true], ['', false], ['--2', false]].forEach(([t, v]) => eq(K.isExpr(t), v, 'isExpr ' + t));
// chart specs: the numbers drawn and what each handle writes back
let s = K.spec(2, [200, 10000]);
eq([s.kind, s.part, s.whole, s.pct], ['part', 20000, 10000, 200], 'spec 2');
eq(s.setWhole(5000, 100), [[1, 5000, 100]], 'eq2 whole handle -> B');
eq(s.setPart(5000, 100)[0][0], 0, 'eq2 part handle -> A (the percent)');
s = K.spec(1, [30, 50]); eq(s.setWhole(80, 1), [[1, 80, 1]], 'eq1 whole -> B'); eq(s.setPart(20, 1), [[0, 20, 1]], 'eq1 part -> A');
s = K.spec(7, [80, 15]); eq([s.part, s.whole], [12, 80], 'spec 7'); eq(s.setWhole(90, 1), [[0, 90, 1]], 'eq7 whole -> A');
s = K.spec(3, [30, 20]); eq([s.part, s.whole], [30, 150], 'spec 3'); eq(s.setPart(40, 1), [[0, 40, 1]], 'eq3 part -> A'); eq(s.setWhole(60, 1)[0][0], 1, 'eq3 whole -> B');
eq(K.spec(1, [30, 0]), null, 'no whole = no chart');
s = K.spec(11, [13, 24, 20.35]); eq([+s.part.toFixed(6), s.whole, +s.pct.toFixed(4)], [7.35, 11, 66.8182], 'spec 11 between'); eq(s.setPart(5, 1), [[2, 18, 1]], 'eq11 part -> C'); eq(s.setWhole(20, 1), [[1, 33, 1]], 'eq11 whole -> B'); eq(s.setPct(50)[0].slice(0, 2), [2, 18.5], 'eq11 pct -> C');
s = K.spec(11, [150, 120, 135]); eq([s.part, s.whole, s.pct], [15, 30, 50], 'spec 11 downwards'); eq(s.setPart(20, 1), [[2, 130, 1]], 'eq11 downwards part -> C');
eq(K.spec(11, [5, 5, 5]), null, 'spec 11: start = end'); eq(K.spec(11, [13, 24, 10]), null, 'spec 11: before the start, no pie');
eq(K.spec(4, [50, 65]).pct, 30, 'spec 4');
eq(K.spec(10, [80, 25]).b, 60, 'spec 10');
eq(K.spec(6, [1, 3, 4]).val, 1.75, 'spec 6');
console.log(n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
