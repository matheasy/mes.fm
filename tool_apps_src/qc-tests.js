// Tests for MES Quality Control: node tool_apps_src/qc-tests.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Q = require('./qc/lib.js');
const E = require('./edits/lib.js');
const api = require('../mes.fm/api/qc.js');
let n = 0;
const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.error('FAILED: ' + name); throw e; } };
const DAY = 864e5, NOW = Date.UTC(2026, 11, 28, 12);
const DATA = { sections: ['Tools', 'Memes'], p: [
  ['/', 'Home', 0, '2025-01-01', '2026-12-28', []], ['/draw', 'MES Draw', 0, '2026-11-10', '2026-12-20', ['mac', 'android']],
  ['/notes', 'MES Notes', 0, '2026-10-01', '2026-12-28', ['mac']], ['/memes/1', 'Café meme', 1, '2024-01-01', '2024-01-01', []]] };
const KNOWN = { '/': 'Home', '/draw': 'MES Draw', '/notes': 'MES Notes', '/memes/1': 'Café meme' };

(async () => {
  await t('server copy is identical', () => assert.strictEqual(fs.readFileSync(path.join(__dirname, 'qc/lib.js'), 'utf8'), fs.readFileSync(path.join(__dirname, '../mes.fm/api/_qc-lib.js'), 'utf8')));

  await t('addresses', () => {
    assert.strictEqual(Q.normPath('/draw/'), '/draw'); assert.strictEqual(Q.normPath('/draw/index.html?x=1'), '/draw'); assert.strictEqual(Q.normPath('/tools.html'), '/tools'); assert.strictEqual(Q.normPath('/'), '/');
    ['/', '/draw', '/memes/2-plus-2', "/a/b.c"].forEach((p) => assert.ok(Q.okPath(p), p));
    ['', 'draw', '/a b', '/<b>', '//x', '/x/', null].forEach((p) => assert.ok(!Q.okPath(p), String(p)));
  });

  await t('checking pages', () => {
    let r = Q.apply({}, { op: 'page', p: '/draw', ck: true, note: ' look at the eraser ' }, NOW);
    assert.deepStrictEqual(r.put, { '/draw': { ck: NOW, note: 'look at the eraser', u: NOW } });
    r = Q.apply(r.put, { op: 'page', p: '/draw', ck: 0 }, NOW + 1); assert.deepStrictEqual(r.put['/draw'], { note: 'look at the eraser', u: NOW + 1 });
    r = Q.apply({ '/draw': { ask: true, ck: 5 } }, { op: 'page', p: '/draw', cc: true }, NOW); assert.deepStrictEqual(r.put['/draw'], { ck: 5, cc: NOW, u: NOW });
    r = Q.apply({}, { op: 'page', p: ['/draw', '/notes'], skip: true }, NOW); assert.strictEqual(Object.keys(r.put).length, 2);
    for (const b of [null, { op: 'x' }, { op: 'page' }, { op: 'page', p: [] }, { op: 'page', p: 'draw' }, { op: 'page', p: ['/a', '/b'], note: 'x' }]) assert.strictEqual(Q.apply({}, b, NOW).status, 400);
  });

  await t('views: only mes.fm, spellings added up', () => assert.deepStrictEqual(Q.viewsOf(['mes.fm|/draw', '5', 'mes.fm|/draw/', '2', 'old.mes.fm|/draw', '9', 'mes.fm|/', '3'], 'mes.fm'), { '/draw': 7, '/': 3 }));

  await t('edits items carry the page and the place', () => {
    const it = E.apply({}, { op: 'add', k: 'qc', t: 'Eraser sticks', pg: 'https://mes.fm/draw/?x=1', pf: ['mac', 'web', 'toaster'] }, NOW).body.item;
    assert.strictEqual(it.pg, '/draw'); assert.deepStrictEqual(it.pf, ['web', 'mac']); assert.strictEqual(E.kindName('qc'), 'QC');
    assert.deepStrictEqual(E.itemTools(it), ['draw']);
    const m = { [it.id]: it };
    let u = E.apply(m, { op: 'update', id: it.id, st: 'doing' }, NOW).body.item; assert.strictEqual(u.pg, '/draw'); assert.deepStrictEqual(u.pf, ['web', 'mac']);
    u = E.apply(m, { op: 'update', id: it.id, pf: [], pg: null }, NOW).body.item; assert.ok(!('pf' in u) && !('pg' in u));
    assert.ok(!('pg' in E.apply({}, { op: 'add', t: 'x', pg: '/<script>' }).body.item));
    assert.strictEqual(E.apply({}, { op: 'import', items: [it] }).put[0].pg, '/draw');
    assert.ok(!('pg' in E.apply({}, { op: 'add', t: 'plain' }).body.item));
  });

  const mk = (o) => Object.assign({ id: 'x' + Math.random().toString(36).slice(2, 10), k: 'fix', t: '', st: 'todo', c: 1, rs: [] }, o);
  const items = [mk({ k: 'qc', pg: '/draw', pf: ['mac'], t: 'Eraser sticks', qo: 2, c: 5 }), mk({ t: 'fix /draw , very glitching', c: 4 }), mk({ t: 'see https://mes.fm/notes.', st: 'done', c: 3 }),
    mk({ t: 'and/or and /nowhere' }), mk({ k: 'qc', pg: '/notes', t: 'Zoom jumps', c: 9 })];

  await t('older items find their page', () => {
    const map = Q.byPage(items, KNOWN);
    assert.deepStrictEqual(map['/draw'].map((i) => i.c), [5, 4]); assert.strictEqual(map['/notes'].length, 2); assert.deepStrictEqual(Object.keys(map).sort(), ['/draw', '/notes']);
    assert.deepStrictEqual(Q.pagesOf(mk({ t: 'https://mes.fm/api/edits?img=1.jpg in /draw.' }), KNOWN), ['/draw']);
  });

  await t('rows, filters, sorting, next', () => {
    const st = { '/draw': { ck: NOW }, '/notes': { ck: NOW - 3 * DAY }, '/memes/1': { skip: true } };
    const L = Q.rows(DATA, st, Q.byPage(items, KNOWN), { all: { '/draw': 50, '/': 900 }, d30: { '/draw': 20, '/': 10 } });
    const of = (p) => L.find((r) => r.p === p);
    assert.strictEqual(of('/draw').changed, false); assert.strictEqual(of('/notes').changed, true); assert.strictEqual(of('/draw').open, 2); assert.strictEqual(of('/draw').queued, 1); assert.strictEqual(of('/notes').closed, 1);
    assert.deepStrictEqual(Q.filter(L, { st: 'todo' }).map((r) => r.p), ['/']);
    assert.deepStrictEqual(Q.filter(L, { st: 'all', sort: 'v30' }).slice(0, 2).map((r) => r.p), ['/draw', '/']);
    assert.deepStrictEqual(Q.filter(L, { st: 'all', q: 'cafe' }).map((r) => r.p), ['/memes/1']);
    assert.deepStrictEqual(Q.filter(L, { st: 'all', app: 'android' }).map((r) => r.p), ['/draw']);
    assert.strictEqual(Q.filter(L, { st: 'all', sort: 'name', rev: true })[0].p, '/notes');
    const c = Q.counts(L); assert.strictEqual(c.checked, 2); assert.strictEqual(c.changed, 1); assert.strictEqual(c.skip, 1); assert.strictEqual(c.all, 4);
    assert.strictEqual(Q.next(Q.filter(L, { st: 'all' }), '/draw'), '/'); assert.strictEqual(Q.next(Q.filter(L, { st: 'all' }), '/'), '/notes'); assert.strictEqual(Q.next([of('/draw')], '/draw'), '');
    const none = Q.rows(DATA, {}, {}, null)[0]; assert.strictEqual(none.v30, null);
  });

  await t('checked on the day it changed is not "changed since"', () => {
    const L = Q.rows(DATA, { '/notes': { ck: Date.UTC(2026, 11, 28, 1) } }, {}, null); assert.strictEqual(L[2].changed, false);
  });

  await t('all edits in one list', () => {
    assert.deepStrictEqual(Q.edits(items, { st: 'open' }, KNOWN).map((i) => i.t), ['Zoom jumps', 'Eraser sticks']);
    assert.strictEqual(Q.edits(items, { st: 'queued' }, KNOWN).length, 1); assert.strictEqual(Q.edits(items, { st: 'open', pf: 'mac' }, KNOWN).length, 1);
    assert.deepStrictEqual(Q.edits(items, { st: 'open', pf: 'web' }, KNOWN).map((i) => i.t), ['Zoom jumps']); assert.strictEqual(Q.edits(items, { st: 'open', q: 'mes notes' }, KNOWN).length, 1);
  });

  await t('api', async () => {
    const H = {}, run = async (cmds) => cmds.map((c) => {
      if (c[0] === 'HGETALL') return Object.entries(H).flat();
      if (c[0] === 'HMGET') return c.slice(2).map((k) => H[k] || null);
      if (c[0] === 'HSET') { for (let i = 2; i < c.length; i += 2) H[c[i]] = c[i + 1]; return 1; }
      if (c[0] === 'ZREVRANGE') return c[1] === 'pageviews:leaderboard' ? ['mes.fm|/draw', '50'] : ['mes.fm|/draw', '20'];
      if (c[0] === 'ZUNIONSTORE') { assert.strictEqual(+c[2], c.length - 3); return 1; }
      return 1;
    });
    const J = { method: 'POST', contentType: 'application/json' };
    let r = await api.respond({ ...J, body: { op: 'page', p: '/draw', ck: true } }, run, NOW); assert.strictEqual(r.status, 200);
    r = await api.respond({ ...J, body: '{"op":"page","p":"/draw","note":"hi"}' }, run, NOW + 5);
    assert.deepStrictEqual((await api.respond({ method: 'GET' }, run)).body, { pages: { '/draw': { ck: NOW, note: 'hi', u: NOW + 5 } } });
    assert.deepStrictEqual((await api.respond({ method: 'GET', views: true }, run)).body, { all: { '/draw': 50 }, d30: { '/draw': 20 } });
    assert.strictEqual((await api.respond({ ...J, origin: 'https://evil.example', body: {} }, run)).status, 403);
    assert.strictEqual((await api.respond({ method: 'POST', contentType: 'text/plain', body: '{}' }, run)).status, 415);
    assert.strictEqual((await api.respond({ ...J, body: '{' }, run)).status, 400); assert.strictEqual((await api.respond({ method: 'PUT' }, run)).status, 405);
  });

  await t('pages.json and the password', () => {
    const d = JSON.parse(fs.readFileSync(path.join(__dirname, '../mes.fm/qc/pages.json'), 'utf8'));
    assert.ok(d.p.length > 2000); assert.strictEqual(new Set(d.p.map((r) => r[0])).size, d.p.length);
    d.p.forEach((r) => { assert.ok(Q.okPath(r[0]), r[0]); assert.strictEqual(E.cleanPage(r[0]), r[0]); assert.strictEqual(Q.normPath(r[0]), r[0]); assert.ok(d.sections[r[2]]); });
    const mw = fs.readFileSync(path.join(__dirname, '../mes.fm/middleware.js'), 'utf8');
    for (const m of ["'/qc'", "'/qc/:path*'", "'/api/qc'"]) assert.ok(mw.includes(m), m + ' must be behind the password');
  });
  console.log('qc tests: ' + n + ' groups passed');
})().catch((e) => { console.error(e); process.exit(1); });
