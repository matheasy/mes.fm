// MES Hover Racer leaderboard (mes.fm/hover-racer, "Hive leaderboard"). Only Time attack runs saved on the Hive blockchain are listed,
// and only after this function has read the operation back from a Hive node and replayed the whole race with the shared physics.
// Same Upstash Redis as api/mines.js / api/blocks.js (UPSTASH_REDIS_REST_URL / _TOKEN); no new environment variable.
// The physics comes from _hover-lib.js, a byte-identical copy of tool_apps_src/hover-racer/lib.js (make-tables.js copies it; the tests check).
//
// GET  ?board=<track>|<track>:lap&n=<1-100> -> {top:[{acct, t, bl, sh, trx, ts}], count}   (<track> = 3-lap time, :lap = best lap)
// GET  ?mine=<acct>&track=<track>           -> {mine:{t:{rank, count, t, bl, sh, trx, ts}|null, lap:{...}|null}}  (that account's saved runs)
// POST {act:"submit", acct, trx}             -> {board, rank, count, best, lapRank, lapCount}
//   Reads acct's recent account history (custom_json only), finds the mes_hover operation of transaction trx signed with acct's posting
//   authority and runs MESHover.verify() on it: the stored inputs, replayed step by step on the track's stored physics table with the
//   saved ship, must finish the 3 laps at the saved step with exactly the saved time and best lap (to the millisecond).
//   An exact copy of someone else's inputs is refused. One entry per account per board: the best stays.
// Abuse limits: JSON only, <= 512 bytes, Origin https://mes.fm in production, per salted IP hash per hour 60 submits, 3,000 reads.
const crypto = require('crypto');
const H = require('./_hover-lib.js');

const LIM = { s: 60, r: 3000 };
const ORIGINS = /^https:\/\/(www\.)?mes\.fm$/;
const ACCT_RE = /^[a-z][a-z0-9.-]{2,15}$/;
const TRX_RE = /^[0-9a-f]{40}$/;
const BOARD_RE = new RegExp('^(' + H.TRACKS.map((d) => d.id).join('|') + ')(:lap)?$');
const HIVE_NODES = ['https://api.hive.blog', 'https://api.deathwing.me', 'https://api.openhive.network'];

async function redis(commands) {
  const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  return res.json();
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const salt = () => process.env.RATING_SALT || sha('mes-hover|' + process.env.UPSTASH_REDIS_REST_TOKEN);
function clientIp(req) { return String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim().slice(0, 64); }
function send(res, code, obj, cache) { res.setHeader('Cache-Control', cache || 'no-store'); res.status(code).json(obj); }
async function limit(ip, kind) {
  const k = `hover:rl:${kind}:${sha(salt() + ip).slice(0, 24)}`;
  const r = await redis([['INCR', k], ['EXPIRE', k, 3600, 'NX']]);
  return (r[0] && r[0].result) > LIM[kind];
}
async function history(acct) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'condenser_api.get_account_history', params: [acct, -1, 200, 262144, 0] });
  for (const node of HIVE_NODES) {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 6000);
      const r = await fetch(node, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ac.signal });
      clearTimeout(t);
      const j = await r.json();
      if (j && Array.isArray(j.result)) return H.parseHistory(j.result, acct);
    } catch (e) { /* next node */ }
  }
  return null;
}
function parseRow(s) { try { return JSON.parse(s); } catch (e) { return null; } }

async function handler(req, res) {
  if (!process.env.UPSTASH_REDIS_REST_URL) return send(res, 503, { error: 'The leaderboard is not set up yet.' });
  const ip = clientIp(req);
  if (req.method === 'GET') {
    const q = req.query || {};
    if (await limit(ip, 'r')) return send(res, 429, { error: 'Too many requests from your network: try again later.' });
    if (q.mine != null) {
      const acct = String(q.mine), tr = String(q.track || '');
      if (!ACCT_RE.test(acct) || !BOARD_RE.test(tr) || /:lap$/.test(tr)) return send(res, 400, { error: 'Bad account or track.' });
      const mine = {};
      for (const [name, key] of [['t', tr], ['lap', tr + ':lap']]) {
        const r = await redis([['ZRANK', `hover:lb:${key}`, acct], ['ZCARD', `hover:lb:${key}`], ['HMGET', `hover:r:${key}`, acct]]);
        const rk = r[0] && r[0].result, x = parseRow(((r[2] && r[2].result) || [])[0]);
        mine[name] = rk == null || !x ? null : { rank: (rk | 0) + 1, count: (r[1] && r[1].result) | 0, t: x.t, bl: x.bl, sh: x.sh, trx: x.trx, ts: x.ts };
      }
      return send(res, 200, { mine }, 'public, s-maxage=10');
    }
    const key = String(q.board || '');
    if (!BOARD_RE.test(key)) return send(res, 400, { error: 'Bad board.' });
    const n = Math.max(1, Math.min(100, parseInt(q.n, 10) || 25));
    const r = await redis([['ZRANGE', `hover:lb:${key}`, 0, n - 1], ['ZCARD', `hover:lb:${key}`]]);
    const accts = (r[0] && r[0].result) || [];
    let top = [];
    if (accts.length) {
      const d = await redis([['HMGET', `hover:r:${key}`, ...accts]]);
      const rows = (d[0] && d[0].result) || [];
      top = accts.map((a, i) => { const x = parseRow(rows[i]) || {}; return { acct: a, t: x.t, bl: x.bl, sh: x.sh, trx: x.trx, ts: x.ts }; }).filter((x) => typeof x.t === 'number');
    }
    return send(res, 200, { top, count: (r[1] && r[1].result) | 0 }, 'public, s-maxage=15');
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST only.' });
  if (process.env.VERCEL_ENV === 'production' && !ORIGINS.test(String(req.headers.origin || ''))) return send(res, 403, { error: 'Not allowed from here.' });
  if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only.' });
  const b = typeof req.body === 'string' ? parseRow(req.body) : req.body;
  if (!b || typeof b !== 'object' || JSON.stringify(b).length > 512 || b.act !== 'submit') return send(res, 400, { error: 'Bad request.' });
  const acct = String(b.acct || ''), trx = String(b.trx || '').toLowerCase();
  if (!ACCT_RE.test(acct)) return send(res, 400, { error: 'Bad account.' });
  if (!TRX_RE.test(trx)) return send(res, 400, { error: 'Bad transaction id.' });
  if (await limit(ip, 's')) return send(res, 429, { error: 'Too many saves from your network: try again in an hour.' });

  const ops = await history(acct);
  if (!ops) return send(res, 502, { error: 'No Hive node answered: try again.' });
  const op = ops.find((o) => o.trx === trx);
  if (!op) return send(res, 404, { error: 'That operation is not on the chain yet: wait a few seconds.' });
  const rec = op.rec, now = Date.now();
  const v = H.verify(rec);
  if (!v.ok) return send(res, 422, { error: v.why });

  const inKey = `hover:in:${sha(rec.tr + '|' + rec.sh + '|' + rec.in).slice(0, 32)}`;
  const own = await redis([['SET', inKey, acct, 'NX'], ['GET', inKey]]);
  const owner = own[1] && own[1].result;
  if (owner && owner !== acct) return send(res, 409, { error: 'That exact run was already saved by @' + owner + '.' });

  const row = JSON.stringify({ t: v.t, bl: v.bl, sh: rec.sh, trx, ts: op.ts || now });
  const out = { ok: true, board: v.board, t: v.t, bl: v.bl };
  for (const [key, score, name] of [[v.board, v.t, ''], [v.board + ':lap', v.bl, 'lap']]) {
    const zk = `hover:lb:${key}`, hk = `hover:r:${key}`;
    const cur = await redis([['ZSCORE', zk, acct]]);
    const old = cur[0] && cur[0].result != null ? +cur[0].result : null;
    const best = old == null || score < old;
    if (best) await redis([['ZADD', zk, score, acct], ['HSET', hk, acct, row]]);
    const r = await redis([['ZRANK', zk, acct], ['ZCARD', zk]]);
    out[name ? 'lapRank' : 'rank'] = ((r[0] && r[0].result) | 0) + 1;
    out[name ? 'lapCount' : 'count'] = (r[1] && r[1].result) | 0;
    out[name ? 'lapBest' : 'best'] = best;
  }
  return send(res, 200, out);
}
module.exports = handler;
