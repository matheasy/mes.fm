// node tool_apps_src/comments-tests.js : MES Comments rules (lib.js) + api/comments.js + api/comments-admin.js with a fake Redis
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
let n = 0;
function ok(cond, msg) { assert.ok(cond, msg); n++; }

assert.strictEqual(fs.readFileSync(path.join(__dirname, 'comments/lib.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'mes.fm/api/_comments-lib.js'), 'utf8'),
  'api/_comments-lib.js must be a byte-identical copy of tool_apps_src/comments/lib.js'); n++;
const C = require('./comments/lib.js');

// rules
ok(C.norm('/gpacalculator/index.html') === '/gpacalculator' && C.norm('/x.html') === '/x' && C.norm('/a/') === '/a' && C.norm('') === '/', 'norm');
ok(C.validPath('/puzzles/find-the-hidden-8') && !C.validPath('/a/../b') && !C.validPath('//evil.com') && !C.validPath('http://x'), 'validPath');
ok(C.cleanNew({ page: '/x', n: '', t: 'Nice calculator, thanks!' }).c.n === 'Anonymous', 'blank name = Anonymous');
ok(C.cleanNew({ page: '/x', t: 'hi there', n: 'MES' }).error, 'MES name reserved');
ok(C.cleanNew({ page: '/x', t: 'you n1gg3r' }).error, 'slur refused');
ok(C.cleanNew({ page: '/x', t: 'x'.repeat(2001) }).error, 'too long');
ok(C.cleanNew({ page: '/x', t: 'see https://spam.example now' }).look, 'link -> look');
ok(C.cleanNew({ page: '/x', t: 'mail me at a.b@gmail.com' }).look, 'email -> look');
ok(C.cleanNew({ page: '/x', t: 'whatsapp +1 555 123 4567' }).look, 'phone -> look');
ok(!C.cleanNew({ page: '/x', t: 'I got a 3.5 GPA, is that good?' }).look, 'normal text shown');
ok(C.cleanNew({ page: '/x', t: 'ok then', p: 'oqpLJV3wh5xH' }).c.p === 'oqpLJV3wh5xH', 'reply to an archived id');
ok(C.cleanNew({ page: '/x', t: 'ok then', p: '<script>' }).error, 'bad parent');
const th = C.thread([{ id: 'a', d: 1 }, { id: 'b', d: 3 }, { id: 'c', p: 'a', d: 5 }, { id: 'd', p: 'a', d: 4 }, { id: 'e', p: 'zz', d: 2 }]);
ok(th.map((x) => x.c.id).join() === 'b,e,a' && th[2].kids.map((x) => x.c.id).join() === 'd,c', 'thread order');
const L = [{ id: '1', n: 'Ann', t: 'GPA question', pg: '/gpa', d: 1, s: 'ok' }, { id: '2', n: 'Bob', t: 'spam', pg: '/x', d: 2, s: 'spam' },
  { id: '3', n: 'Cy', t: 'old one', pg: '/gpa', d: 0, s: 'ok', arch: 1 }, { id: '4', n: 'Di', t: 'hmm', pg: '/x', d: 3, s: 'ok', r: 2 }];
ok(C.filter(L, { s: 'spam' }).length === 1 && C.filter(L, { s: 'archived' }).length === 1 && C.filter(L, { s: 'reported' }).length === 1, 'filter status');
ok(C.filter(L, { q: 'gpa' }).map((c) => c.id).join() === '1,3', 'filter search');
const t = C.tally(L, 10);
ok(t.live === 3 && t.arch === 1 && t.spam === 1 && t.reported === 1, 'tally');

// APIs with a fake Upstash
const db = new Map();
function z(k) { if (!db.has(k)) db.set(k, new Map()); return db.get(k); }
function s(k) { if (!db.has(k)) db.set(k, new Set()); return db.get(k); }
function run(c) {
  const [op, k, ...a] = c;
  switch (op) {
    case 'GET': return db.has(k) ? db.get(k) : null;
    case 'SET': {
      if (a.includes('NX') && db.has(k)) return null;
      db.set(k, a[0]); return 'OK';
    }
    case 'DEL': { let r = 0; [k, ...a].forEach((x) => { if (db.delete(x)) r++; }); return r; }
    case 'INCR': { const v = Number(db.get(k) || 0) + 1; db.set(k, String(v)); return v; }
    case 'EXPIRE': return 1;
    case 'ZADD': z(k).set(a[1], Number(a[0])); return 1;
    case 'ZREM': return z(k).delete(a[0]) ? 1 : 0;
    case 'ZRANGE': return [...z(k).entries()].sort((x, y) => x[1] - y[1]).map((e) => e[0]);
    case 'MGET': return [k, ...a].map((x) => (db.has(x) ? db.get(x) : null));
    case 'SADD': return s(k).has(a[0]) ? 0 : (s(k).add(a[0]), 1);
    case 'SREM': return s(k).delete(a[0]) ? 1 : 0;
    case 'SCARD': return s(k).size;
    case 'SMEMBERS': return [...s(k)];
    default: throw new Error('fake redis: ' + op);
  }
}
global.fetch = async (url, opt) => ({ ok: true, json: async () => JSON.parse(opt.body).map((c) => ({ result: run(c) })) });
process.env.UPSTASH_REDIS_REST_URL = 'https://fake';
process.env.UPSTASH_REDIS_REST_TOKEN = 'tok';
const api = require(path.join(ROOT, 'mes.fm/api/comments.js'));
const admin = require(path.join(ROOT, 'mes.fm/api/comments-admin.js'));
function call(h, method, body, url, ip) {
  return new Promise((resolve) => {
    const req = { method, url: url || '/api/comments', headers: { 'x-forwarded-for': ip || '1.2.3.4', origin: 'https://mes.fm' }, body };
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { resolve({ code: this.statusCode, body: JSON.parse(b), headers: this.headers }); } };
    h(req, res);
  });
}
const K = 'a'.repeat(32), K2 = 'b'.repeat(32);
(async () => {
  let r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', n: 'Ann', t: 'Is 3.5 good?', k: K, ms: 5000 });
  ok(r.code === 200 && r.body.comment && !r.body.held, 'new comment shown');
  const id1 = r.body.comment.id;
  ok(/^[a-z0-9]{10}$/.test(id1), 'id shape');
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'too fast here', k: K, ms: 200 });
  ok(r.code === 400, 'too fast refused');
  r = await call(api, 'POST', { act: 'new', page: '/no-such-page-xyz', t: 'hello there', k: K, ms: 5000 });
  ok(r.code === 400, 'unknown page refused');
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'Is 3.5 good?', k: K2, ms: 5000 }, null, '9.9.9.9');
  ok(r.code === 409, 'duplicate text refused');
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'cheap SEO at www.spam.xyz', k: K2, ms: 5000 }, null, '9.9.9.9');
  ok(r.body.held, 'link held');
  const heldId = r.body.comment.id;
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'Yes it is!', p: id1, k: K2, ms: 5000 }, null, '9.9.9.9');
  ok(r.code === 200 && r.body.comment.p === id1, 'reply');
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'bot text', hp: 'http://x', k: K2, ms: 5000 });
  ok(r.code === 200 && r.body.comment === null, 'honeypot silently dropped');
  r = await call(api, 'GET', null, '/api/comments?page=/gpacalculator');
  ok(r.body.comments.length === 2 && !r.body.comments.some((c) => c.id === heldId), 'GET shows only ok comments');
  ok(!('ih' in r.body.comments[0]) && !('k' in r.body.comments[0]), 'no private fields');
  r = await call(api, 'GET', null, '/api/comments?page=/gpacalculator&count=1');
  ok(r.body.n === 2, 'count');
  // edit / delete with the right key only
  r = await call(api, 'POST', { act: 'edit', id: id1, k: K2, t: 'changed' });
  ok(r.code === 403, 'edit with another key refused');
  r = await call(api, 'POST', { act: 'edit', id: id1, k: K, t: 'Is a 3.5 GPA good?' });
  ok(r.code === 200 && r.body.comment.e, 'edit own');
  // reports from 3 networks hold it
  for (const ip of ['5.5.5.1', '5.5.5.2', '5.5.5.3']) await call(api, 'POST', { act: 'report', id: id1, k: K2 }, null, ip);
  r = await call(api, 'GET', null, '/api/comments?page=/gpacalculator');
  ok(!r.body.comments.some((c) => c.id === id1), '3 reports -> held');
  // rate limit: 6 an hour
  let last;
  for (let i = 0; i < 7; i++) last = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'comment number ' + i, k: K, ms: 5000 }, null, '7.7.7.7');
  ok(last.code === 429, 'rate limit');
  // admin
  r = await call(admin, 'GET');
  ok(r.body.comments.length >= 4 && !r.body.comments.some((c) => c.ih || c.k), 'admin list without private fields');
  r = await call(admin, 'POST', { act: 'set', id: id1, s: 'ok' });
  ok(r.body.comment.s === 'ok' && r.body.comment.r === 0, 'admin show clears reports');
  r = await call(admin, 'POST', { act: 'set', id: heldId, s: 'spam' });
  ok(r.body.comment.s === 'spam', 'admin spam');
  r = await call(admin, 'POST', { act: 'reply', page: '/gpacalculator', p: 'oqpLJV3wh5xH', t: 'Thanks!' });
  ok(r.body.comment.a === 1 && r.body.comment.n === 'MES', 'admin reply');
  r = await call(admin, 'POST', { act: 'arch', id: 'oqpLJV3wh5xH', hide: true });
  r = await call(api, 'GET', null, '/api/comments?page=/gpacalculator');
  ok(r.body.hide.includes('oqpLJV3wh5xH'), 'archived comment hidden');
  r = await call(admin, 'POST', { act: 'del', id: id1 });
  r = await call(api, 'GET', null, '/api/comments?page=/gpacalculator');
  ok(!r.body.comments.some((c) => c.id === id1), 'admin delete');
  // archive index matches what the site expects
  const ix = JSON.parse(fs.readFileSync(path.join(ROOT, 'mes.fm/main_js/comments-archive/index.json'), 'utf8'));
  ok(Object.values(ix.p).every((e) => fs.existsSync(path.join(ROOT, 'mes.fm/main_js/comments-archive', e[0]))), 'archive files exist');
  console.log('comments tests: ' + n + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
