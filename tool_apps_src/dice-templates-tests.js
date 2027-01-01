/* node tool_apps_src/dice-templates-tests.js */
const D = require('./dice-templates/lib.js'); let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const area = p => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2;
const faces = { cube: 6, tetra: 4, octa: 8, spindle5: 10, dodeca: 12, rhombic: 12, spindle7: 14, spindle8: 16, spindle9: 18, icosa: 20, deltoid24: 24, tetrakis: 24, rhombic30: 30, disdyakis48: 48, deltoid60: 60, disdyakis120: 120 };
for (const d of D.DICE) {
	const t0 = Date.now(), S = D.solid(d.solid), F = S.faces.length, E = S.faces.reduce((s, f) => s + f.v.length, 0) / 2;
	ok(d.barrel ? S.num.length === d.n && F === d.n * 3 : F === faces[d.solid], d.id + ' face count ' + F);
	ok(S.V.length - E + F === 2, d.id + ' Euler'); ok(S.faces.every(f => f.nb.every(Boolean)), d.id + ' neighbours');
	const ar = S.num.map(f => { const v = S.faces[f].v.map(i => S.V[i]); let s = [0, 0, 0]; for (let i = 2; i < v.length; i++) { const a = v[i - 1].map((x, k) => x - v[0][k]), b = v[i].map((x, k) => x - v[0][k]); s = [s[0] + a[1] * b[2] - a[2] * b[1], s[1] + a[2] * b[0] - a[0] * b[2], s[2] + a[0] * b[1] - a[1] * b[0]]; } return Math.hypot(...s) / 2; });
	ok(Math.max(...ar) - Math.min(...ar) < 1e-4, d.id + ' every numbered face has the same area (fair)');
	const val = D.order(d); ok([...val].sort((a, b) => a - b).every((v, i) => v === i + 1), d.id + ' each number once');
	if (!d.corner && !(d.barrel && d.n % 2)) S.num.forEach((f, i) => { const g = S.num.findIndex(x => D.dot(S.faces[x].n, S.faces[f].n) < -1 + 1e-6); ok(g >= 0 && val[i] + val[g] === S.num.length + 1, d.id + ' opposite sum at ' + i); });
	const nets = D.netsOf(d.solid); ok(nets.length > 0, d.id + ' has a net');
	nets.forEach((net, k) => { ok(net.length === F, d.id + ' net has every face'); for (let i = 0; i < F; i++) for (let j = i + 1; j < F; j++) if (D.overlap(net[i].p, net[j].p, 1e-3)) { ok(false, d.id + ' net ' + k + ' overlaps'); i = F; break; } });
	const res = [];
	for (const join of ['tabs', 'slots', 'none']) for (const split of [false, true]) {
		const L = D.layout({ solid: d.solid, join, split, net: 0, paper: D.paper('letter'), margin: 6, size: 'sheet', per: 1 });
		ok(L.height > 5 && isFinite(L.height), d.id + ' layout');
		for (const s of L.sheets) for (const it of s.items) { const T = D.TURN[it.t], b = D.box(it.piece.pts, T[0], T[1]); ok(b.x + it.x > -0.01 && b.y + it.y > -0.01 && b.x + it.x + b.w < 215.9 - 12 + 0.01 && b.y + it.y + b.h < 279.4 - 19 + 0.01, d.id + ' ' + join + ' inside the sheet'); }
		for (const p of L.pieces) { for (let i = 0; i < p.tabs.length; i++) { ok(!p.tabs.some((t, j) => j > i && D.overlap(t.p, p.tabs[i].p, 0.06)), d.id + ' tabs apart'); ok(!p.faces.some(f => f.f !== p.tabs[i].f && D.overlap(f.p, p.tabs[i].p, 0.06)), d.id + ' tab on a face'); ok(Math.abs(area(p.tabs[i].p)) > 0.1, 'tab area'); } }
		const cuts = L.pieces.reduce((s, p) => s + p.edges.length, 0) / 2, glue = new Set(L.pieces.flatMap(p => p.tabs.filter(t => t.k !== 'back').map(t => t.id))).size;
		if (!split) ok(cuts === E - (F - 1), d.id + ' cut edges'); if (join !== 'none') ok(glue + (join === 'tabs' ? L.tape : 0) >= cuts - L.tape, d.id + ' every seam has a tab or is counted');
		if (!split) res.push(join + ' ' + L.height.toFixed(0) + 'mm tape ' + L.tape + '/' + cuts);
	}
	console.log(d.id.padEnd(5), nets.length, 'nets |', res.join(' | '), (Date.now() - t0) + 'ms');
}
// giant dice on several sheets: every point of the net is on some sheet, neighbours overlap by LAP
for (const [id, mm] of [['d6', 300], ['d20', 400], ['d4', 250], ['d60', 300]]) {
	const d = D.die(id), pap = D.paper('a4'), L = D.layout({ solid: d.solid, join: 'tabs', split: false, net: 0, paper: pap, margin: 6, size: 'mm', mm }); ok(L.tiles && L.sheets.length > 1, id + ' is tiled'); ok(Math.abs(L.height - mm) < 1e-6, id + ' exact size');
	const pw = 198, ph = 278; for (const q of L.pieces[0].pts) ok(L.sheets.some(s => { const it = s.items[0], T = D.TURN[it.t], x = q[0] * T[0] - q[1] * T[1] + it.x, y = q[0] * T[1] + q[1] * T[0] + it.y; return x >= -0.01 && y >= -0.01 && x <= pw + 0.01 && y <= ph + 0.01; }), id + ' corner printed');
	console.log(id, mm + 'mm', L.sheets.length, 'sheets', L.cols + 'x' + L.rows);
}
for (const [c, r] of [[2, 1], [2, 2], [3, 3]]) { const L = D.layout({ solid: 'cube', join: 'tabs', net: 0, paper: D.paper('letter'), margin: 6, size: 'poster', cols: c, rows: r }); ok(L.cols === c && L.rows === r, 'poster grid'); console.log('d6 poster', c, r, L.height.toFixed(0) + 'mm', L.sheets.length); }
{ const L = D.layout({ solid: 'cube', join: 'tabs', net: 0, paper: D.paper('letter'), margin: 6, size: 'mm', mm: 16, copies: 10 }); ok(L.sheets.reduce((s, x) => s + x.items.length, 0) === 10, 'ten small dice'); ok(Math.abs(L.pieces[0].faces[0].p[1][0] - 16) < 1e-6, 'a 16 mm cube has 16 mm sides'); }
// standard die: 1 on top, 2 in front, 3 on the right (right-handed: 1, 2, 3 anticlockwise round their corner)
{ const S = D.solid('cube'), a = S.faces[0].n, b = S.faces[1].n, c = S.faces[2].n; ok(a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]) > 0, '1-2-3 anticlockwise'); }
ok(D.flips('6') && D.flips('9') && D.flips('68') && !D.flips('8') && !D.flips('11') && !D.flips('10'), '6 and 9 marked'); ok(!D.flips('16', 20) && D.flips('68', 120), '16 is clear on a d20');
ok(D.content(D.die('d100'), { mode: 'numbers' }).map(c => c.text).sort().join() === '00,10,20,30,40,50,60,70,80,90', 'd% faces');
ok(D.content(D.die('d3'), { mode: 'dots' }).map(c => c.n).sort().join() === '1,1,2,2,3,3', 'd3 twice'); ok(D.content(D.die('d5'), { mode: 'numbers' }).map(c => c.text).sort().join() === '1,1,2,2,3,3,4,4,5,5', 'd5 twice');
ok(D.content(D.die('d6'), { mode: 'list', list: ['a', 'b'] }).map(c => c.text).sort().join('') === 'aaabbb', 'short list repeats');
{ const P = [[0, 0], [20, 0], [20, 20], [0, 20]], t = D.fitText(P, 0.6); ok(Math.abs(t.x - 10) < 0.01 && t.h > 15, 'text fits a square'); }
{ const s = D.stl('icosa', 20), v = new DataView(s.buffer); ok(v.getUint32(80, true) === 20 && s.length === 84 + 1000, 'STL size'); let z0 = 9, z1 = -9; for (let i = 0; i < 20; i++) for (let k = 1; k < 4; k++) { const z = v.getFloat32(84 + i * 50 + k * 12 + 8, true); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } ok(Math.abs(z0) < 1e-4 && Math.abs(z1 - 20) < 1e-3, 'STL stands on the plate, 20 mm tall'); }
{ const p = Buffer.from(D.pdf([{ w: 210, h: 297, pw: 1, ph: 1, jpg: new Uint8Array([1, 2, 3]) }], 'x')).toString('latin1'), x = +/startxref\n(\d+)/.exec(p)[1]; ok(p.slice(x, x + 4) === 'xref', 'pdf xref'); ok(/MediaBox \[0 0 595\.276 841\.890\]/.test(p), 'pdf A4'); const o5 = +p.slice(x).split('\n')[2 + 5].slice(0, 10); ok(p.slice(o5, o5 + 7) === '5 0 obj', 'pdf offsets'); }
console.log(bad ? bad + ' of ' + n + ' FAILED' : n + ' checks passed'); process.exit(bad ? 1 : 0);
