// node tool_apps_src/brick-builder-tests.js
var M = require('./brick-builder/lib.js'), EX = require('./brick-builder/templates.js'), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log('FAIL', m); } }
// rotation keeps the footprint inside its rotated size and is a bijection
M.PARTS.forEach(function (d) { for (var r = 0; r < 4; r++) { var sz = M.size(d, r), seen = {}; for (var i = 0; i < d.w; i++) for (var j = 0; j < d.d; j++) { var o = M.rot(d, r, i, j); ok(o[0] >= 0 && o[1] >= 0 && o[0] < sz[0] && o[1] < sz[1], d.id + ' rot ' + r); seen[o] = 1; } ok(Object.keys(seen).length === d.w * d.d, d.id + ' bijection ' + r); } });
ok(Math.abs(M.BY.b2x4.mass - 2.4) < 0.01, 'brick mass');
ok(M.BY.a1x4.vox.length === 3 + 3 + 2, 'arch 1x4 voxels: legs full, middle top only');
// gravity stacking
var w = new M.World(16);
w.add({ t: 'b2x4', x: 2, y: w.dropY('b2x4', 0, 2, 2), z: 2, r: 0, c: 0 });
ok(w.dropY('b2x2', 0, 3, 2) === 3, 'drops onto a brick');
ok(w.dropY('p1x1', 0, 9, 9) === 0, 'drops to the floor');
ok(w.placeY('b1x1', 0, 0, 0, 5) === 0, 'floating placement falls');
var hang = w.placeY('b1x1', 0, 2, 2, 0); ok(hang === 3, 'occupied falls on top');
// tipping and grip
var a = new M.World(32);
a.add({ t: 'b2x2', x: 10, y: 0, z: 10, r: 0, c: 0 });
var arm = a.add({ t: 'p1x8', x: 10, y: 3, z: 10, r: 0, c: 0 });
var r1 = M.analyze(a, { anchored: true, loads: {} });
ok(r1.stress[arm.u] > 0 && r1.stress[arm.u] < 1, 'cantilever arm small stress ' + r1.stress[arm.u]);
var r2 = M.analyze(a, { anchored: true, loads: (function () { var L = {}; L[arm.u] = 2000; return L; })() });
ok(r2.max >= 1, '2 kg on a cantilever fails ' + r2.max);
var r3 = M.analyze(a, { anchored: true, clutch: 0, loads: {} });
ok(r3.max === Infinity || r3.max >= 1, 'no grip: overhanging plate falls');
// deeper decks are stiffer
var t = EX.filter(function (e) { return e.id === 'thin-thick'; })[0].make(), tw = new M.World(32); tw.load(t.parts);
var L = {}; t.loads.forEach(function (x) { L[tw.parts[x[0]].u] = x[1]; });
var rt = M.analyze(tw, { loads: L }), thin = tw.parts[t.loads[0][0]].u, bottomThick = tw.parts[t.loads[1][0] - 4].u;
ok(rt.stress[thin] > 3 * rt.stress[bottomThick], 'thick deck stiffer: ' + rt.stress[thin].toFixed(3) + ' vs ' + rt.stress[bottomThick].toFixed(3));
// every example loads completely, stands, nothing floats
EX.forEach(function (e) {
	var m = e.make(), ww = new M.World(32); ww.load(m.parts);
	ok(ww.parts.length === m.parts.length && m.parts.length > 3, e.id + ' parts ' + m.parts.length);
	var LL = {}; (m.loads || []).forEach(function (x) { LL[ww.parts[x[0]].u] = x[1]; });
	var res = M.analyze(ww, { anchored: m.anchored !== false, clutch: M.CLUTCH[m.grip || 'normal'], loads: LL });
	ok(!res.floating.length, e.id + ' floating ' + res.floating.length);
	ok(res.max < 1 && !res.tips, e.id + ' stands: max ' + res.max.toFixed(2) + (res.tips ? ' TIPS' : '') + ' ' + (res.why[res.weakest] || ''));
	ok(M.decode(M.encode(m.parts)).length === m.parts.length, e.id + ' save code');
	if (m.test != null) { var bl = M.breakLoad(ww, ww.parts[m.test].u, { anchored: m.anchored !== false, clutch: M.CLUTCH[m.grip || 'normal'], loads: LL }); console.log('  ', e.id, 'breaks at', M.fmtG(bl.g), bl.why || ''); }
});

// crash: faster crashes break more joints; a flimsy car breaks before a sturdy one
function crash(id, kmh, cap) {
	var m = EX.filter(function (e) { return e.id === id; })[0].make(), cw = new M.World(64); cw.load(M.normList(m.parts));
	var maxx = 0; cw.parts.forEach(function (p) { M.cellsOf(p).forEach(function (c) { maxx = Math.max(maxx, c[0]); }); });
	var root = cw.parts.filter(function (p) { return M.cellsOf(p).some(function (c) { return c[0] === maxx; }); }).map(function (p) { return { u: p.u, push: true }; });
	var a = kmh / 3.6 / 0.0015;
	return M.crashSplit(cw, { dir: [1, 0, 0], cap: cap || 1.5, root: root, load: function (u) { return M.BY[cw.byU[u].t].mass / 1000 * a; } });
}
var slow = crash('flimsy-car', 3), fast = crash('flimsy-car', 30);
ok(fast.groups.length > slow.groups.length, 'faster crash breaks more: ' + slow.groups.length + ' -> ' + fast.groups.length);
ok(crash('sturdy-car', 15).groups.length < crash('flimsy-car', 15).groups.length, 'sturdy car holds together better: ' + crash('sturdy-car', 15).groups.length + ' vs ' + crash('flimsy-car', 15).groups.length);
ok(crash('flimsy-car', 15, 0.5).groups.length >= crash('flimsy-car', 15, 5).groups.length, 'loose studs break more');
ok(crash('flimsy-car', 1).groups.length === 1, 'a gentle bump breaks nothing');
ok(fast.groups.some(function (g) { return g.held; }), 'the front stays against the wall');
// turning a build keeps every cell (four turns = back where it started)
var car = M.normList(EX[1].make().parts), r4 = M.normList(M.rotList(M.rotList(M.rotList(M.rotList(car)))));
ok(JSON.stringify(r4) === JSON.stringify(car), 'four quarter turns are the identity');
var w1 = new M.World(64), w2 = new M.World(64); w1.load(car); w2.load(M.normList(M.rotList(car)));
ok(w1.grid.size === w2.grid.size && w2.parts.every(function (p) { return w2.fits(p); }), 'a turned build has no overlaps');
ok(M.decode('1:zzz,1,1,1,1,1;b1x1,1,2,3,0,0').length === 1, 'decode skips bad parts');
ok(M.decode('nope') === null, 'decode rejects');
// "Build it yourself" (2026-12-30): every kids' example can be followed in its own order (each brick touches the ground or something already there), and the new models are one piece
EX.filter(function (e) { return e.cat === 'kids'; }).forEach(function (e) {
	var ww = new M.World(32), late = [];
	e.make().parts.forEach(function (p, i) { ww.add(p); if (M.analyze(ww, { anchored: true, loads: {} }).floating.length) late.push(i + 1); });
	ok(!late.length, e.id + ' build order: a brick hangs in the air at step ' + late.join(', '));
});
['cat', 'xmas', 'cake', 'heli', 'firetruck'].forEach(function (id) {
	var ww = new M.World(32); ww.load(EX.filter(function (e) { return e.id === id; })[0].make().parts);
	var g = M.groups(ww); ok((g.list || g).length === 1, id + ' is one piece: ' + (g.list || g).length);
});
// mirror: the twin covers the mirrored cells, twice = the same part, and a part on the middle line has none
M.PARTS.forEach(function (d) { for (var r = 0; r < 4; r++) {
	var p = { t: d.id, x: 3, y: 0, z: 5, r: r, c: 1 }, q = M.mirrorPart(p, 64), k = function (l, f) { return l.map(function (c) { return [f ? 63 - c[0] : c[0], c[1], c[2]].join(); }).sort().join(' '); };
	ok(q && JSON.stringify(M.mirrorPart(q, 64)) === JSON.stringify(p), d.id + ' mirrored twice');
	ok(k(M.cellsOf(p), 1) === k(M.cellsOf(q)), d.id + ' r' + r + ' mirrored cells');
} });
ok(M.mirrorPart({ t: 'b2x2', x: 15, y: 0, z: 5, r: 0, c: 1 }, 32) === null, 'a brick on the middle line has no twin');
console.log(n - bad + '/' + n + ' passed'); if (bad) process.exit(1);
