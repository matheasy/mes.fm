// node tool_apps_src/911-3d-tests.js : MES911 (the 9/11 3D page's model list and maths) + the served files exist
'use strict';
var L = require('./911-3d/lib.js'), fs = require('fs'), path = require('path'), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log('FAIL', m); } }
var ROOT = path.join(__dirname, '..', 'mes.fm', '911-3d');
ok(L.ofSide('before').length === 2 && L.ofSide('after').length === 4, 'model sides');
L.MODELS.forEach(function (m) {
	ok(fs.existsSync(path.join(ROOT, 'models', m.id + '.glb')), 'web model ' + m.id);
	for (var k in m.pr) { var f = path.join(ROOT, 'print', 'wtc-' + m.id + '.' + k); ok(fs.existsSync(f) && fs.statSync(f).size === m.pr[k], 'print file + size ' + m.id + '.' + k); }
	ok(m.desc.length > 40 && /^(Before|After): /.test(m.name), 'text ' + m.id);
});
ok(L.byId(L.DEF.before).side === 'before' && L.byId(L.DEF.after).side === 'after', 'defaults');
var s = L.cleanState({ b: 'lidar-zoom', a: 'full-before', mode: 'x', w: 5, u: 'yd' });
ok(s.b === L.DEF.before && s.a === L.DEF.after && s.mode === 'wipe' && s.w === 0.98 && s.u === 'm', 'cleanState refuses wrong sides / values');
var q = L.fromQuery(L.toQuery({ b: 'munson-before', a: 'full-after', mode: 'ghost' }));
ok(q.b === 'munson-before' && q.a === 'full-after' && q.mode === 'ghost', 'link round trip');
ok(L.fmtLen(417, 'm') === '417 m' && L.fmtLen(417, 'ft') === '1,368 ft' && L.fmtLen(12.34, 'm') === '12.3 m', 'lengths');
ok(L.floors(417) === 113 && L.floors(1) === 0, 'floors');
// wipe plane: camera at origin looking down -z, line in the middle of the screen = the plane x = 0, right side positive
var p = L.wipePlane([0, 0, 0], [0, 1, -1], [0, -1, -1]);
ok(Math.abs(Math.abs(p[0]) - 1) < 1e-9 && Math.abs(p[1]) < 1e-9 && Math.abs(p[3]) < 1e-9, 'wipe plane through the eye');
var c = fs.readdirSync(path.join(ROOT, 'photos')).filter(function (f) { return /^p\d\d\.jpg$/.test(f); }).length;
var html = fs.readFileSync(path.join(__dirname, '911-3d', 'content.html'), 'utf8');
ok(c === +(/data-n="(\d+)"/.exec(html) || [])[1], 'photo count matches data-n (' + c + ')');
console.log(bad ? bad + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
