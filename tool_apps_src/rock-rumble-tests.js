// node tool_apps_src/rock-rumble-tests.js : rules, levels, records of MES Rock Rumble
const fs = require('fs'), path = require('path'), L = require('./rock-rumble/lib.js');
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const src = fs.readFileSync(path.join(__dirname, 'rock-rumble/lib.js'), 'utf8'), code = src.replace(/\/\*[^]*?\*\//g, '');
ok(src === fs.readFileSync(path.join(__dirname, '../mes.fm/api/_rock-rumble-lib.js'), 'utf8'), 'api copy is identical: cp it');
ok(!/Math\.(sin|cos|tan|pow|exp|log|random|hypot|atan)|Date\.now|new Date|\*\*/.test(code), 'only exact arithmetic in the rules');
function run(o, look, wild) { const g = L.make(o); let inp = '', c = 31, k = 0; while (!g.over && !g.won && g.t < 40000) { if (g.t % 4 === 0) { if (wild) { if (k-- <= 0) { c = (g.t * 7919 + 13) % 64; k = 9; } } else c = L.bot(g, { look }); inp += L.AB[c]; L.tick(g, c); } else L.tick(g); g.ev.length = 0;
  if (g.t % 500 === 0) for (const r of g.rocks) if (!(r.x > -40 && r.x < g.W + 40 && r.y < g.gy && r.y > -60 && Number.isInteger(r.n))) { ok(false, 'rock out of the arena ' + JSON.stringify(r)); break; } } return [g, inp]; }
// levels: every one can be won in both arenas with what can be bought by then
for (const shape of [0, 1]) { let coins = 0, up = {}, worst = 0, secs = 0;
  for (let lv = 1; lv <= L.LEVELS; lv++) { let t = 0, g; do { t++; [g] = run({ mode: 'l', lv, shape, up }, 58 + t); coins += L.pay(g);
    for (;;) { let b = -1, bc = 1e9; L.UP.forEach((u, i) => { const k = L.upCost(i, up[u.id] || 0) * (i === 4 ? 3 : i === 5 ? 2 : 1); if (k > 0 && k < bc) { bc = k; b = i; } }); if (b < 0) break; const c = L.upCost(b, up[L.UP[b].id] || 0); if (c > coins) break; coins -= c; up[L.UP[b].id] = (up[L.UP[b].id] || 0) + 1; }
  } while (!g.won && t < 12); worst = Math.max(worst, t); secs += g.t / 60; ok(g.won, `level ${lv} shape ${shape} can be won`); ok(g.t / 60 > 6 && g.t / 60 < 120, `level ${lv} shape ${shape} length ${g.t / 60}`); }
  console.log(`arena ${shape}: all levels in ${Math.round(secs / 60)} minutes of play, at most ${worst} tries`); }
for (let lv = 1; lv <= L.LEVELS; lv++) { const p = L.plan(lv); ok(JSON.stringify(p) === JSON.stringify(L.plan(lv)), 'plan is fixed'); ok((lv % 10 === 0) === p.some((r) => r.k === 7), 'boss at every tenth level'); ok(p.every((r) => r.n > 0 && r.s <= 4), 'plan ' + lv); }
// ranked games replay exactly; every change is refused
const recs = []; for (const md of ['d', 'e']) for (const shape of [0, 1]) for (const s of [1, 2]) for (const wild of [0, 1]) { const [g, inp] = run({ mode: md, seed: md === 'd' ? '2027-01-0' + s : 'seed00' + s, shape }, 45, wild); const r = L.record(g, inp), v = L.verify(r); recs.push([r, g]); ok(v.ok && v.sc === g.sc && v.board === (md === 'd' ? 'd:2027-01-0' + s : 'e') + ':' + shape && L.boardOk(v.board), 'replay ' + md + shape + s + wild + ' ' + v.err); ok(JSON.stringify(r).length < 8000, 'record fits: ' + JSON.stringify(r).length); }
const r = recs[1][0]; const ch = (o) => L.verify(Object.assign({}, r, o));
ok(!ch({ sc: r.sc + 1 }).ok, 'other score'); ok(!ch({ i: r.i + 'AAAA' }).ok, 'moves after the end'); ok(!ch({ i: r.i.slice(0, -9) }).ok, 'cut'); ok(!ch({ w: 1 - r.w }).ok, 'other arena'); ok(!ch({ s: '2027-01-09' }).ok, 'other day'); ok(!ch({ v: 9 }).ok, 'version'); ok(!ch({ md: 'l' }).ok, 'levels are not ranked'); ok(!ch({ i: '<script>' + r.i }).ok, 'junk');
[null, 5, 'x', [], {}, { v: 1 }].forEach((x) => ok(!L.verify(x).ok, 'junk record')); ok(!L.boardOk('e') && !L.boardOk('d:2027-01-01:2') && !L.boardOk('__proto__'), 'boards');
const h = [[1, { trx_id: 'a', timestamp: '2027-01-01T00:00:00', op: ['custom_json', { id: L.ID, required_posting_auths: ['bob'], json: '{"v":1}' }] }], [2, { op: ['custom_json', { id: L.ID, required_posting_auths: ['eve'], json: '{}' }] }], [3, { op: ['custom_json', { id: L.ID, required_posting_auths: ['bob'], json: '{' }] }], [4, { op: ['vote', {}] }]];
ok(L.parseHistory(h, 'bob').length === 1, 'history');
// a player who stands still does not last
for (const shape of [0, 1]) { const g = L.make({ mode: 'e', seed: 'standstill', shape }); while (!g.over) { L.tick(g, 31); g.ev.length = 0; } ok(g.t < 60 * 120, 'standing still lasts ' + g.t / 60); }
console.log(bad ? bad + ' of ' + n + ' FAILED' : 'all ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
