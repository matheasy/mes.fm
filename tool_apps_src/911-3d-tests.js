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
// display settings: defaults, bad values, link code, ready-made looks, sun, pixel cap, picture tone
var D = L.lookDef();
ok(L.encodeLook({}) === '' && L.encodeLook(D) === '' && JSON.stringify(L.cleanLook({})) === JSON.stringify(D), 'normal look = nothing in the link');
var bad1 = L.cleanLook({ cb: 'red;x', by: 'zz', top: 9999, ct: 7, hi: 40, lo: 90, ex: 'NaN', gnd: 'x', bgc: '#ABCDEF' });
ok(bad1.cb === D.cb && bad1.by === 'solid' && bad1.top === 420 && bad1.ct === 0 && bad1.hi === 40 && bad1.lo === 38 && bad1.ex === 100 && bad1.gnd === 0 && bad1.bgc === 'abcdef', 'bad display values are refused or clamped');
L.PRESETS.forEach(function (p) {
	var k = L.usePreset({ hi: 80, lo: 5, ex: 200, gop: 50, gw: 'after' }, p.id), z = L.fromQuery(L.toQuery({ b: 'munson-before', a: 'full-after', mode: 'wipe', k: k })).k;
	ok(JSON.stringify(z) === JSON.stringify(k), 'look link round trip ' + p.id); ok(L.presetOf(k) === p.id, 'look recognised ' + p.id); ok(k.hi === 80 && k.ex === 200 && k.gw === 'after', 'a ready-made look keeps the cuts ' + p.id);
	for (var n in p.k) ok(L.cleanLook(p.k)[n] === p.k[n], 'valid value ' + p.id + '.' + n);
});
ok(L.cleanState({}).k.cb === D.cb && L.cleanState({ k: { by: 'height' } }).k.by === 'height', 'the state carries the look');
for (var r in L.RAMPS) ok(L.RAMPS[r].length === 6 && L.LOOK.ramp[1].indexOf(r) >= 0, 'ramp ' + r);
var sd = L.sunDir(90, 0); ok(Math.abs(sd[0] - 1) < 1e-9 && Math.abs(sd[2]) < 1e-9 && L.sunDir(0, 0)[2] < -0.99 && L.sunDir(10, 90)[1] > 0.999, 'sun direction'); ok(L.compass(220) === 'SW' && L.compass(359) === 'N', 'compass');
ok(L.pixelRatio(1000, 600, 2, 11e6, 16384) === 2 && L.pixelRatio(5120, 1440, 1, 11e6, 16384) === 1, 'normal windows stay sharp');
var pr = L.pixelRatio(5120, 2880, 2, 11e6, 16384); ok(5120 * 2880 * pr * pr <= 11e6 + 1, 'huge high-DPI windows are capped'); ok(5120 * L.pixelRatio(5120, 300, 2, 11e6, 4096) <= 4096.001, 'never wider than the graphics card allows');
var t = L.toneLut(100, 100); ok(t[0] === 0 && t[128] === 128 && t[255] === 255 && L.toneLut(50, 100)[200] === 100 && L.toneLut(100, 200)[0] === 0, 'picture tone');
var css = fs.readFileSync(path.join(__dirname, '911-3d', 'app.js'), 'utf8'); ok(!/stage: stage/.test(css), 'Fill window does not use the shared side column (its picture must be a direct child: that was the black window)');
var c = fs.readdirSync(path.join(ROOT, 'photos')).filter(function (f) { return /^p\d\d\.jpg$/.test(f); }).length;
var html = fs.readFileSync(path.join(__dirname, '911-3d', 'content.html'), 'utf8');
ok(c === +(/data-n="(\d+)"/.exec(html) || [])[1], 'photo count matches data-n (' + c + ')');
console.log(bad ? bad + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
