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
// "Share your result": a link to the same page is fine, any other link still waits for a look
ok(!C.cleanNew({ page: '/percentagecalculator', t: 'My calculation: https://mes.fm/percentagecalculator?s=1W1tbIjEwIl1dXQ\nnice' }).look, 'own share link shown');
ok(!C.cleanNew({ page: '/mortgagecalculator', t: 'My mortgage: https://www.mes.fm/mortgagecalculator?r=ca&p=650000&i=4.5' }).look, 'own query link shown');
ok(C.cleanNew({ page: '/percentagecalculator', t: 'see https://mes.fm/gradecalculator?s=1' }).look, 'other mes.fm page -> look');
ok(C.cleanNew({ page: '/percentagecalculator', t: 'see https://mes.fm/percentagecalculator.evil.com/x' }).look, 'look-alike host -> look');
ok(C.cleanNew({ page: '/percentagecalculator', t: 'see https://mes.fm/percentagecalculatorX?s=1' }).look, 'longer path -> look');
ok(C.cleanNew({ page: '/vatcalculator', t: 'https://mes.fm/vatcalculator?mode=net and https://spam.example' }).look, 'own link + spam link -> look');
ok(C.needsLook('https://mes.fm/x?s=1') && !C.needsLook('https://mes.fm/x?s=1', '/x'), 'needsLook without a page keeps the old rule');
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
// Hive sign-in rules
const D = C.day(Date.now()), SIG = 'f'.repeat(130);
ok(C.validHive('mes') && C.validHive('hive.blog') && !C.validHive('mes.fm') && !C.validHive('ab') && !C.validHive('Mes') && !C.validHive('a.b.c') && !C.validHive('1abc'), 'validHive');
ok(C.hiveMessage('mes', 5) === 'mes.fm comments: I am @mes (day 5)', 'hiveMessage');
ok(C.cleanHive({ acct: '@MES', day: D, sig: SIG }, Date.now()).acct === 'mes', 'cleanHive');
ok(C.cleanHive({ acct: 'mes', day: D - 1, sig: SIG }, Date.now()) && !C.cleanHive({ acct: 'mes', day: D - 2, sig: SIG }, Date.now()), 'yesterday ok, older refused');
ok(!C.cleanHive({ acct: 'mes', day: D, sig: 'abc' }, Date.now()) && !C.cleanHive({ acct: 'mes', day: D + 1, sig: SIG }, Date.now()), 'bad sig / future day');
ok(C.pub({ id: 'x', n: '@mes', t: 'hi', d: 1, h: 'mes', ih: 'z', k: 'z' }).h === 'mes' && !('ih' in C.pub({ id: 'x', h: 'mes', ih: 'z' })), 'pub keeps h only');
ok(C.filter([{ id: '1', n: '@ann', t: 'a', pg: '/x', d: 1, s: 'ok', h: 'ann' }, { id: '2', n: 'Bo', t: 'b', pg: '/x', d: 2, s: 'ok' }], { s: 'hive' }).length === 1, 'filter hive');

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
// fake Hive: @ann has posting key STM_ANN; a "signature" is valid when it is sha256(msg + key) padded to 130 hex
const crypto = require('crypto');
const fakeSig = (msg, key) => (crypto.createHash('sha256').update(msg + key).digest('hex') + '0'.repeat(130)).slice(0, 130);
let rpcCalls = 0;
api._t.deps.rpc = async (m, p) => { rpcCalls++; const a = p[0][0]; return a === 'ann' || a === 'bob' ? [{ name: a, posting: { key_auths: [['STM_' + a.toUpperCase(), 1]] } }] : []; };
api._t.deps.verify = (msg, sig, key) => fakeSig(msg, key) === sig;
const today = Math.floor(Date.now() / 86400000);
const annHive = { acct: 'ann', day: today, sig: fakeSig(C.hiveMessage('ann', today), 'STM_ANN') };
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
  r = await call(api, 'POST', { act: 'new', page: '/gradecalculator', t: 'My grades: https://mes.fm/gradecalculator?s=1abc_DEF-9', k: K2, ms: 5000 }, null, '9.9.9.8');
  ok(r.code === 200 && !r.body.held, 'own share link shown at once');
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
  // Hive sign-in
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', n: 'Fake Name', t: 'Signed with Hive!', k: K, ms: 5000, hive: annHive }, null, '8.8.8.1');
  ok(r.code === 200 && r.body.comment.h === 'ann' && r.body.comment.n === '@ann', 'hive comment: h + @name (typed name ignored)');
  const hid = r.body.comment.id;
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'Second signed one', k: K, ms: 5000, hive: annHive }, null, '8.8.8.1');
  ok(r.code === 200 && rpcCalls === 1, 'signature verdict cached');
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'pretending to be ann', k: K, ms: 5000, hive: { acct: 'ann', day: today, sig: 'e'.repeat(130) } }, null, '8.8.8.2');
  ok(r.code === 401 && r.body.resign, 'wrong signature refused');
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'ann as bob', k: K, ms: 5000, hive: { acct: 'bob', day: today, sig: annHive.sig } }, null, '8.8.8.2');
  ok(r.code === 401, "ann's signature does not work for bob");
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'old sign-in', k: K, ms: 5000, hive: { acct: 'ann', day: today - 3, sig: annHive.sig } }, null, '8.8.8.2');
  ok(r.code === 401 && r.body.resign, 'stale day -> sign again');
  r = await call(api, 'POST', { act: 'new', page: '/gpacalculator', t: 'hive spam www.spam.xyz', k: K, ms: 5000, hive: annHive }, null, '8.8.8.3');
  ok(r.body.held, 'hive comment with a link still held');
  // edit after the 15 minutes: guest key alone refused, Hive signature of the same account works, another account does not
  const stored = JSON.parse(db.get('cmt:c:' + hid)); stored.d -= 3600000; db.set('cmt:c:' + hid, JSON.stringify(stored));
  r = await call(api, 'POST', { act: 'edit', id: hid, k: K, t: 'late edit' });
  ok(r.code === 403, 'late edit without Hive refused');
  const bobHive = { acct: 'bob', day: today, sig: fakeSig(C.hiveMessage('bob', today), 'STM_BOB') };
  r = await call(api, 'POST', { act: 'edit', id: hid, k: K2, t: 'bob edits ann', hive: bobHive });
  ok(r.code === 403, 'another Hive account cannot edit');
  r = await call(api, 'POST', { act: 'edit', id: hid, k: K2, t: 'Signed with Hive (edited later)', hive: annHive });
  ok(r.code === 200 && r.body.comment.e && r.body.comment.h === 'ann', 'hive owner edits any time from any browser');
  r = await call(api, 'GET', null, '/api/comments?page=/gpacalculator');
  ok(r.body.comments.some((c) => c.h === 'ann' && c.n === '@ann'), 'GET shows h');
  r = await call(api, 'POST', { act: 'del', id: hid, k: K2, hive: annHive });
  ok(r.code === 200, 'hive owner deletes');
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
  // a page that moved (api/_moved.js) keeps its comments under the first name
  r = await call(admin, 'POST', { act: 'reply', page: '/bubble-burst', t: 'Hello there' });
  ok(r.body.comment.pg === '/bubble-burst', 'the owner sees the new address');
  for (const p of ['/bubble-burst', '/dyeburst']) { r = await call(api, 'GET', null, '/api/comments?page=' + p); ok(r.body.comments.length === 1, 'same comments at ' + p); }
  // archive index matches what the site expects
  const ix = JSON.parse(fs.readFileSync(path.join(ROOT, 'mes.fm/main_js/comments-archive/index.json'), 'utf8'));
  ok(Object.values(ix.p).every((e) => fs.existsSync(path.join(ROOT, 'mes.fm/main_js/comments-archive', e[0]))), 'archive files exist');
  console.log('comments tests: ' + n + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
