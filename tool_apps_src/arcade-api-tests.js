// node tool_apps_src/arcade-api-tests.js : mes.fm/api/arcade.js with a fake Redis and a fake Hive node (nothing leaves this computer)
process.env.UPSTASH_REDIS_REST_URL = 'http://redis.test'; process.env.UPSTASH_REDIS_REST_TOKEN = 't'; process.env.VERCEL_ENV = 'production';
const H = require('../mes.fm/api/arcade.js'), J = require('./jet-ski-racing/lib.js'), R = require('./rock-rumble/lib.js');
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const kv = {}, z = {}, h = {}, chain = {}; let nodeUp = true;
const sorted = (k, rev) => Object.entries(z[k] || {}).sort((a, b) => (rev ? b[1] - a[1] : a[1] - b[1])).map((e) => e[0]);
const cmd = ([c, k, ...a]) => { switch (c) {
  case 'INCR': return (kv[k] = (kv[k] || 0) + 1); case 'EXPIRE': return 1; case 'GET': return kv[k] === undefined ? null : kv[k]; case 'SET': if (a.includes('NX') && kv[k] !== undefined) return null; kv[k] = a[0]; return 'OK';
  case 'ZSCORE': return z[k] && z[k][a[0]] !== undefined ? String(z[k][a[0]]) : null; case 'ZADD': (z[k] = z[k] || {})[a[1]] = +a[0]; return 1; case 'ZCARD': return Object.keys(z[k] || {}).length; case 'ZRANK': return sorted(k).indexOf(a[0]); case 'ZREVRANK': return sorted(k, 1).indexOf(a[0]); case 'ZRANGE': return sorted(k).slice(a[0], a[1] + 1); case 'ZREVRANGE': return sorted(k, 1).slice(a[0], a[1] + 1);
  case 'HSET': (h[k] = h[k] || {})[a[0]] = a[1]; return 1; case 'HMGET': return a.map((f) => (h[k] || {})[f] || null); } throw new Error('fake Redis does not know ' + c); };
global.fetch = async (u, o) => { const b = JSON.parse(o.body); if (u.startsWith('http://redis.test')) return { json: async () => b.map((c) => ({ result: cmd(c) })) }; if (!nodeUp) throw new Error('down'); return { json: async () => ({ result: chain[b.params[0]] || [] }) }; };
async function call(method, q, body, hd) { let code = 0, out; const res = { setHeader() {}, status(c) { code = c; return this; }, json(o) { out = o; return this; }, end() { return this; } }; await H({ method, query: q || {}, body, headers: Object.assign({ origin: 'https://mes.fm', 'content-type': 'application/json', 'x-forwarded-for': '1.2.3.4' }, hd), socket: {} }, res); return [code, out]; }
let tn = 0; const put = (acct, id, rec, ts) => { const trx = (++tn).toString(16).padStart(40, '0'); (chain[acct] = chain[acct] || []).push([tn, { trx_id: trx, timestamp: (ts || new Date()).toISOString().slice(0, 19), op: ['custom_json', { id, required_posting_auths: [acct], json: JSON.stringify(rec) }] }]); return trx; };
const sub = (g, acct, trx, hd) => call('POST', {}, { act: 'submit', g, acct, trx }, hd);
function jet(craft) { const g = J.race({ course: 'palm', craft, mode: 'time' }), a = { f: 1, base: 1, line: 0.7, off: 0, sk: 0.9, save: 0.4, use: 0, trick: 1 }; let i = '', c = { s: 0, g: 0, b: 0 }; while (!g.over) { if (g.go <= 0 && g.t % J.EVERY === 0) { g.me.ai = a; c = J.drive(g.T, g.me, g.wt, g.ks); g.me.ai = null; i += J.code(c); } J.tick(g, c); g.ev.length = 0; } return J.record(g, i); }
function rock(seed, md) { const g = R.make({ mode: md, seed, shape: 0 }); let i = '', c = 31; while (!g.over && g.t < 40000) { if (g.t % 4 === 0) { c = R.bot(g, { look: 45 }); i += R.AB[c]; R.tick(g, c); } else R.tick(g); g.ev.length = 0; } return R.record(g, i); }
(async () => {
  let r; const a = jet(0), b = jet(1), slow = a.sc > b.sc ? a : b, fast = slow === a ? b : a;
  r = await sub('jet-ski-racing', 'alice', put('alice', J.ID, slow)); ok(r[0] === 200 && r[1].rank === 1 && r[1].sc === slow.sc, 'first save ' + JSON.stringify(r));
  r = await sub('jet-ski-racing', 'bobby', put('bobby', J.ID, slow)); ok(r[0] === 409, 'a copy is refused ' + r[0]);
  r = await sub('jet-ski-racing', 'bobby', put('bobby', J.ID, fast)); ok(r[0] === 200 && r[1].rank === 1 && r[1].count === 2, 'less time is first ' + JSON.stringify(r));
  r = await call('GET', { g: 'jet-ski-racing', board: 'palm' }); ok(r[0] === 200 && r[1].top.length === 2 && r[1].top[0].acct === 'bobby' && r[1].top[0].sc === fast.sc && r[1].top[0].n === fast.k, 'board ' + JSON.stringify(r));
  r = await sub('jet-ski-racing', 'carol', put('carol', J.ID, Object.assign({}, fast, { sc: fast.sc - 1000 }))); ok(r[0] === 422, 'a changed time is refused ' + r[0]);
  const e1 = rock('seed0001', 'e'), day = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
  r = await sub('rock-rumble', 'alice', put('alice', R.ID, e1)); ok(r[0] === 200 && r[1].sc === e1.sc, 'rock ' + JSON.stringify(r));
  r = await sub('rock-rumble', 'alice', put('alice', R.ID, rock(day(0), 'd'))); ok(r[0] === 200 && r[1].board.startsWith('d:' + day(0)), 'daily today ' + JSON.stringify(r));
  r = await sub('rock-rumble', 'alice', put('alice', R.ID, rock(day(5), 'd'))); ok(r[0] === 422, 'an old daily game is refused ' + r[0]);
  r = await sub('clicker', 'alice', put('alice', 'mes_clicker', { v: 1 })); ok(r[0] === 422, 'junk clicker record ' + r[0]);
  r = await sub('jet-ski-racing', 'alice', 'f'.repeat(40)); ok(r[0] === 404, 'not on the chain'); r = await sub('nope', 'alice', 'f'.repeat(40)); ok(r[0] === 400, 'no such game'); r = await sub('__proto__', 'alice', 'f'.repeat(40)); ok(r[0] === 400, 'prototype'); r = await sub('clicker', 'A b', 'f'.repeat(40)); ok(r[0] === 400, 'bad account'); r = await sub('clicker', 'alice', 'zz'); ok(r[0] === 400, 'bad transaction');
  r = await sub('clicker', 'alice', 'f'.repeat(40), { origin: 'https://evil.example' }); ok(r[0] === 403, 'other site'); r = await sub('clicker', 'alice', 'f'.repeat(40), { 'content-type': 'text/plain' }); ok(r[0] === 415, 'not JSON'); r = await call('POST', {}, { act: 'x' }); ok(r[0] === 400, 'unknown act'); r = await call('POST', {}, { act: 'submit', x: 'y'.repeat(600) }); ok(r[0] === 400, 'too long'); r = await call('PUT'); ok(r[0] === 405, 'PUT'); r = await call('GET', { g: 'jet-ski-racing', board: 'x' }); ok(r[0] === 400, 'bad board'); r = await call('GET', { g: 'rock-rumble', board: 'e:1' }); ok(r[0] === 200 && r[1].top.length === 0, 'empty board');
  nodeUp = false; r = await sub('jet-ski-racing', 'alice', 'f'.repeat(40)); ok(r[0] === 502, 'no node'); nodeUp = true; for (let i = 0; i < 61; i++) r = await sub('jet-ski-racing', 'alice', 'f'.repeat(40), { 'x-forwarded-for': '9.9.9.9' }); ok(r[0] === 429, 'limit');
  console.log(bad ? bad + ' of ' + n + ' FAILED' : 'all ' + n + ' checks passed'); process.exit(bad ? 1 : 0);
})();
