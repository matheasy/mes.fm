// Shared settings board of mes.fm/world-war-odds ("What other people's settings give"): visitors publish a set of model settings
// (MESWW.model) and support the ones they agree with. Nothing here is a forecast: an entry is only a set of settings, the page works
// the percentages out from them. Same Upstash Redis as api/rating.js / api/poll.js (UPSTASH_REDIS_REST_URL / _TOKEN); no new env var.
// The rules come from _ww-lib.js, a byte-identical copy of tool_apps_src/world-war-odds/lib.js (cp after editing; the tests check).
//
// GET  ?list=1                        -> {hw, rows:[{id, s, n, by, hb, c, a, h}]}   s = settings code (MESWW.modelEncode), a / h = anonymous /
//                                         Hive supporters; the page sorts by a + hw x h (hw = MESWW.HIVE_W)
// POST {act:"pub",  s, n, vid, t, hp} -> {ok, id, row}     publish without an account (one entry per set of settings: the first name stays)
// POST {act:"vote", id, up, vid, t, hp} -> {ok, a, h, mine} support / take it back, one per browser per entry
// POST {act:"hpub"|"hvote", acct, trx} -> same answers, from a custom_json id mes_wwodds that acct signed with its posting key:
//   {v:1, a:"pub", s, n} or {v:1, a:"vote", id, up}. The function reads acct's account history from a Hive node, finds that transaction,
//   checks it is at most 2 hours old and not used before. One Hive vote per account per entry; a Hive vote weighs HIVE_W anonymous ones.
// Bot limits: JSON only, <= 600 bytes, Origin https://mes.fm in production, honeypot hp, >= 3 s on the page (t), browser id vid stored
// only as a hash, per salted IP hash per hour: 6 publishes, 60 anonymous votes, 40 Hive checks; at most 3 browsers per network per entry;
// names: <= 40 characters, no links / handles, no slurs; at most MAX entries.
const crypto = require('crypto');
const W = require('./_ww-lib.js');

const LIM = { pub: 6, vote: 60, hive: 40 };
const IP_ENTRY = 3, MAX = 400, MIN_MS = 3000, HIVE_AGE = 2 * 3600 * 1000;
const ORIGINS = /^https:\/\/(www\.)?mes\.fm$/;
const ACCT_RE = /^[a-z][a-z0-9.-]{2,15}$/, TRX_RE = /^[0-9a-f]{40}$/, VID_RE = /^[a-f0-9]{32}$/, ID_RE = /^m[0-9a-z]{1,8}$/;
const HIVE_NODES = ['https://api.hive.blog', 'https://api.deathwing.me', 'https://api.openhive.network'];
const KEEP = 800 * 86400;

async function redis(commands) {
  const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  return res.json();
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const salt = () => process.env.RATING_SALT || sha('mes-wwmodel|' + process.env.UPSTASH_REDIS_REST_TOKEN);
function clientIp(req) { return String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim().slice(0, 64); }
function send(res, code, obj, cache) { res.setHeader('Cache-Control', cache || 'no-store'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.status(code).json(obj); }
const val = (r) => r && r.result;
function parseRow(s) { try { return JSON.parse(s); } catch (e) { return null; } }
function hashObj(r) { const o = {}; if (Array.isArray(r)) for (let i = 0; i + 1 < r.length; i += 2) o[r[i]] = r[i + 1]; else if (r && typeof r === 'object') Object.assign(o, r); return o; }

async function over(ipH, kind) {
  const k = `wwm:rl:${kind}:${ipH}:${Math.floor(Date.now() / 3600000)}`;
  const r = await redis([['INCR', k], ['EXPIRE', k, 4000]]);
  return (val(r[0]) | 0) > LIM[kind];
}
async function history(acct) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'condenser_api.get_account_history', params: [acct, -1, 200, 262144, 0] });
  for (const node of HIVE_NODES) {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 6000);
      const r = await fetch(node, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ac.signal });
      clearTimeout(t);
      const j = await r.json();
      if (j && Array.isArray(j.result)) return W.parseHistory(j.result, acct);
    } catch (e) { /* next node */ }
  }
  return null;
}
async function counts(id) {
  const r = await redis([['HGET', 'wwm:a', id], ['HGET', 'wwm:h', id]]);
  return { a: Math.max(0, +val(r[0]) || 0), h: Math.max(0, +val(r[1]) || 0) };
}
async function getEntry(id) { const r = await redis([['HGET', 'wwm:e', id]]); return parseRow(val(r[0])); }

/** create the entry for settings code s (or return the existing one; a Hive publisher fills in `by` of an anonymous entry) */
async function publish(code, name, acct) {
  const s = W.modelDecode(code);
  if (!s) return [400, { error: 'Those settings are not valid.' }];
  const n = W.cleanName(name);
  if (n === null) return [400, { error: 'Names can\'t have links or @handles in them.' }];
  if (n && W.hasSlur(n)) return [400, { error: 'Please choose another name.' }];
  const id = W.entryId(s);
  let row = await getEntry(id);
  if (row) {
    if (acct && !row.by) { row.by = acct; row.hb = 1; await redis([['HSET', 'wwm:e', id, JSON.stringify(row)]]); }
  } else {
    const nE = val((await redis([['HLEN', 'wwm:e']]))[0]) | 0;
    if (nE >= MAX) return [507, { error: 'The board is full for now.' }];
    row = { s: W.modelEncode(s), n: n || '', by: acct || '', hb: acct ? 1 : 0, c: Date.now() };
    await redis([['HSET', 'wwm:e', id, JSON.stringify(row)]]);
  }
  return [200, Object.assign({ ok: true, id, row: Object.assign({ id }, row, await counts(id)) })];
}

async function handler(req, res) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return send(res, 503, { error: 'The settings board is not set up yet.' });
  try {
    if (req.method === 'GET') {
      const r = await redis([['HGETALL', 'wwm:e'], ['HGETALL', 'wwm:a'], ['HGETALL', 'wwm:h']]);
      const e = hashObj(val(r[0])), a = hashObj(val(r[1])), h = hashObj(val(r[2]));
      const rows = Object.keys(e).map((id) => { const x = parseRow(e[id]); return x && W.modelDecode(x.s) ? Object.assign({ id }, x, { a: Math.max(0, +a[id] || 0), h: Math.max(0, +h[id] || 0) }) : null; }).filter(Boolean);
      return send(res, 200, { hw: W.HIVE_W, rows }, 'public, s-maxage=20, stale-while-revalidate=120');
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST only.' });
    if (process.env.VERCEL_ENV === 'production' && !ORIGINS.test(String(req.headers.origin || ''))) return send(res, 403, { error: 'Not allowed from here.' });
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return send(res, 415, { error: 'JSON only.' });
    let b = req.body;
    if (typeof b === 'string') b = b.length > 600 ? null : parseRow(b);
    if (!b || typeof b !== 'object' || Array.isArray(b) || JSON.stringify(b).length > 600) return send(res, 400, { error: 'Bad request.' });
    const ipH = sha(salt() + '|' + clientIp(req)).slice(0, 32), act = b.act;

    if (act === 'pub' || act === 'vote') {
      if (b.hp) return send(res, 200, { ok: true });                         // honeypot: pretend it worked, store nothing
      if (!(Number(b.t) >= MIN_MS)) return send(res, 400, { error: 'Too fast: give it a few seconds.' });
      const vid = String(b.vid || '');
      if (!VID_RE.test(vid)) return send(res, 400, { error: 'Bad browser id.' });
      if (await over(ipH, act)) return send(res, 429, { error: 'Too many from your network: try again in an hour.' });
      if (act === 'pub') { const [code, out] = await publish(String(b.s || ''), b.n, ''); return send(res, code, out); }
      const id = String(b.id || '');
      if (!ID_RE.test(id) || !(await getEntry(id))) return send(res, 404, { error: 'No such entry.' });
      const bid = sha('b|' + vid).slice(0, 32), ipKey = 'wwm:ai:' + sha(ipH + '|' + id).slice(0, 32), up = b.up !== false && b.up !== 0;
      const [isM, nIp] = await redis([['SISMEMBER', 'wwm:av:' + id, bid], ['SCARD', ipKey]]);
      const mine = !!val(isM);
      if (up && !mine) {
        if ((val(nIp) | 0) >= IP_ENTRY) return send(res, 409, { error: 'This entry already has the most anonymous votes allowed from your network. A Hive vote still counts.' });
        await redis([['SADD', 'wwm:av:' + id, bid], ['HINCRBY', 'wwm:a', id, 1], ['SADD', ipKey, bid], ['EXPIRE', ipKey, KEEP]]);
      } else if (!up && mine) {
        await redis([['SREM', 'wwm:av:' + id, bid], ['HINCRBY', 'wwm:a', id, -1], ['SREM', ipKey, bid]]);
      }
      return send(res, 200, Object.assign({ ok: true, mine: up }, await counts(id)));
    }

    if (act === 'hpub' || act === 'hvote') {
      const acct = String(b.acct || ''), trx = String(b.trx || '').toLowerCase();
      if (!ACCT_RE.test(acct)) return send(res, 400, { error: 'Bad account.' });
      if (!TRX_RE.test(trx)) return send(res, 400, { error: 'Bad transaction id.' });
      if (await over(ipH, 'hive')) return send(res, 429, { error: 'Too many from your network: try again in an hour.' });
      const ops = await history(acct);
      if (!ops) return send(res, 502, { error: 'No Hive node answered: try again.' });
      const op = ops.find((o) => o.trx === trx);
      if (!op) return send(res, 404, { error: 'That operation is not on the chain yet: wait a few seconds.' });
      if (!op.ts || Date.now() - op.ts > HIVE_AGE) return send(res, 422, { error: 'That operation is too old to count.' });
      const j = op.j;
      if ((act === 'hpub') !== (j.a === 'pub') || (act === 'hvote' && j.a !== 'vote')) return send(res, 422, { error: 'That operation is not this kind.' });
      const fresh = await redis([['SET', 'wwm:trx:' + trx, acct, 'NX', 'EX', 3 * 86400]]);
      if (val(fresh[0]) !== 'OK') return send(res, 409, { error: 'That operation was already counted.' });
      if (act === 'hpub') { const [code, out] = await publish(String(j.s || ''), j.n, acct); return send(res, code, out); }
      const id = String(j.id || '');
      if (!ID_RE.test(id) || !(await getEntry(id))) return send(res, 404, { error: 'No such entry.' });
      const up = !!j.up;
      const r = await redis([[up ? 'SADD' : 'SREM', 'wwm:hv:' + id, acct]]);
      if ((val(r[0]) | 0) === 1) await redis([['HINCRBY', 'wwm:h', id, up ? 1 : -1]]);
      return send(res, 200, Object.assign({ ok: true, mine: up }, await counts(id)));
    }
    return send(res, 400, { error: 'Unknown action.' });
  } catch (e) {
    return send(res, 500, { error: 'error' });
  }
}
module.exports = handler;
module.exports._test = { LIM, IP_ENTRY, MAX, MIN_MS, HIVE_AGE };
