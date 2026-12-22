/* node tool_apps_src/inflation-tests.js -- the inflation calculator's look-ahead + chart-drag maths (mes.fm/inflationcalculator/js/inflation.js is a hand-made page) */
const M = require('../mes.fm/inflationcalculator/js/inflation.js'), assert = require('assert');
const near = (a, b, e) => assert(Math.abs(a - b) <= (e || 1e-9), a + ' vs ' + b);
let o = M.ahead(100, 10, 2); near(o.price, 121); near(o.power, 100 / 1.21); o = M.ahead(50, 0, 30); near(o.price, 50); near(o.power, 50);
near(M.doubling(100), 1); near(M.doubling(2), 35.0028, 1e-3); assert.strictEqual(M.doubling(0), null);
const T = [], V = []; for (let y = 1990; y <= 2020; y++) { T.push(y); V.push(100 * Math.pow(1.03, y - 1990)); }
near(M.avgRate({ T, V }, 10), 3); near(M.avgRate({ T, V }, 30), 3); assert.strictEqual(M.avgRate({ T, V }, 50), null);
assert.strictEqual(M.grab(100, [90, 105], 8), 1); assert.strictEqual(M.grab(100, [80, 130], 8), -1); assert.strictEqual(M.grab(100, [96, 120], 24), 0);
// the published numbers it is quoted next to
const d = require('../mes.fm/inflationcalculator/data/inflation-data.json'); assert(d.sources && Object.keys(d.sources).length >= 3);
console.log('inflation: all passed');
