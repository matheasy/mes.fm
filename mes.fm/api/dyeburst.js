// MES Bubble Burst (mes.fm/bubble-burst): the Hive-verified leaderboard, for the daily board and endless games.
// Same Upstash Redis as api/blocks.js (UPSTASH_REDIS_REST_URL / _TOKEN); no new environment variable.
// The rules come from _dyeburst-lib.js, a byte-identical copy of tool_apps_src/dyeburst/lib.js (cp after editing; the tests check).
//
// GET  ?board=<key>&n=<1-100>    -> {top:[{acct, sc, n, trx, ts}], count}    key = "e" (endless) or "d:YYYY-MM-DD" (that day's board)
// GET  ?daily=YYYY-MM-DD         -> {count}
// POST {act:"submit", acct, trx} -> {ok, board, rank, count, best, sc}
//   Reads acct's recent account history (custom_json only), finds the mes_dyeburst operation of transaction trx signed with acct's
//   posting authority and runs MESDye.verify() on it: seed + every shot and every coin spent must replay to exactly the claimed score.
//   Daily: today or yesterday (UTC). An exact copy of someone else's game is refused. One entry per account per board: the best stays.
// Limits: JSON only, <= 512 bytes, Origin https://mes.fm or the app in production; per salted IP hash per hour 60 saves, 3,000 reads.
const crypto = require('crypto');
const B = require('./_dyeburst-lib.js');

const LIM = { s: 60, r: 3000 };
const ORIGINS = /^(https:\/\/(www\.)?mes\.fm|capacitor:\/\/localhost|https:\/\/localhost)$/;   // the site + the MES Bubble Burst app (iOS / Android WebView)
const APP_ORIGINS = /^(capacitor:\/\/localhost|https:\/\/localhost)$/;
const ACCT_RE = /^[a-z][a-z0-9.-]{2,15}$/;
const TRX_RE = /^[0-9a-f]{40}$/;
const BOARD_RE = /^(e|d:\d{4}-\d\d-\d\d)$/;
const DAY = 86400000;
const KEEP_DAILY = 400 * 86400;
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
const salt = () => process.env.RATING_SALT || sha('mes-dyeburst|' + process.env.UPSTASH_REDIS_REST_TOKEN);
function clientIp(req) { return String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim().slice(0, 64); }
function send(res, code, obj, cache) { res.setHeader('Cache-Control', cache || 'no-store'); res.status(code).json(obj); }
function parseJ(s) { try { return JSON.parse(s); } catch (e) { return null; } }
async function limit(ip, kind) {
  const k = `dye:rl:${kind}:${sha(salt() + ip).slice(0, 24)}`;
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
      if (j && Array.isArray(j.result)) return B.parseHistory(j.result, acct);
    } catch (e) { /* next node */ }
  }
  return null;
}

async function submit(res, b, now, ip) {
  const acct = String(b.acct || ''), trx = String(b.trx || '').toLowerCase();
  if (!ACCT_RE.test(acct)) return send(res, 400, { error: 'Bad account.' });
  if (!TRX_RE.test(trx)) return send(res, 400, { error: 'Bad transaction id.' });
  if (await limit(ip, 's')) return send(res, 429, { error: 'Too many saves from your network: try again in an hour.' });
  const ops = await history(acct);
  if (!ops) return send(res, 502, { error: 'No Hive node answered: try again.' });
  const op = ops.find((o) => o.trx === trx);
  if (!op) return send(res, 404, { error: 'That operation is not on the chain yet: wait a few seconds.' });
  const v = B.verify(op.rec);
  if (!v.ok) return send(res, 422, { error: v.err });
  if (v.board !== 'e') {
    const day = Date.parse(op.rec.d + 'T00:00:00Z'), today = Date.parse(B.utcDate(now) + 'T00:00:00Z');
    if (!(day <= today && day >= today - DAY)) return send(res, 422, { error: 'The daily board can only be ranked on its day (or the day after).' });
    if (op.ts && (op.ts < day || op.ts > day + 2 * DAY)) return send(res, 422, { error: 'That save is not from the day of the board.' });
  }
  const mvKey = `dye:mv:${sha(op.rec.s + '|' + op.rec.md + '|' + op.rec.a).slice(0, 32)}`;
  const own = await redis([['SET', mvKey, acct, 'NX', 'EX', KEEP_DAILY], ['GET', mvKey]]);
  const owner = own[1] && own[1].result;
  if (owner && owner !== acct) return send(res, 409, { error: 'That exact game was already saved by @' + owner + '.' });
  const zk = `dye:lb:${v.board}`, hk = `dye:r:${v.board}`;
  const cur = await redis([['ZSCORE', zk, acct]]);
  const old = cur[0] && cur[0].result != null ? +cur[0].result : null;
  const best = old == null || v.sc > old;
  if (best) {
    const cmds = [['ZADD', zk, v.sc, acct], ['HSET', hk, acct, JSON.stringify({ sc: v.sc, n: v.n, trx, ts: op.ts || now })]];
    if (v.board !== 'e') cmds.push(['EXPIRE', zk, KEEP_DAILY], ['EXPIRE', hk, KEEP_DAILY]);
    await redis(cmds);
  }
  const r = await redis([['ZREVRANK', zk, acct], ['ZCARD', zk]]);
  return send(res, 200, { ok: true, board: v.board, rank: ((r[0] && r[0].result) | 0) + 1, count: (r[1] && r[1].result) | 0, best, sc: v.sc });
}

module.exports = async function handler(req, res) {
  const og = String(req.headers.origin || '');
  if (APP_ORIGINS.test(og)) { res.setHeader('Access-Control-Allow-Origin', og); res.setHeader('Vary', 'Origin'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); res.setHeader('Access-Control-Max-Age', '86400'); }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!process.env.UPSTASH_REDIS_REST_URL) return send(res, 503, { error: 'The leaderboard is not set up yet.' });
  const ip = clientIp(req), now = Date.now();
  if (req.method === 'GET') {
    const q = req.query || {};
    if (await limit(ip, 'r')) return send(res, 429, { error: 'Too many requests from your network: try again later.' });
    if (q.daily) {
      if (!/^\d{4}-\d\d-\d\d$/.test(String(q.daily))) return send(res, 400, { error: 'Bad date.' });
      const r = await redis([['ZCARD', `dye:lb:d:${q.daily}`]]);
      return send(res, 200, { count: (r[0] && r[0].result) | 0 }, 'public, s-maxage=30');
    }
    const key = String(q.board || '');
    if (!BOARD_RE.test(key)) return send(res, 400, { error: 'Bad board.' });
    const n = Math.max(1, Math.min(100, parseInt(q.n, 10) || 25));
    const r = await redis([['ZREVRANGE', `dye:lb:${key}`, 0, n - 1], ['ZCARD', `dye:lb:${key}`]]);
    const accts = (r[0] && r[0].result) || [];
    let top = [];
    if (accts.length) {
      const d = await redis([['HMGET', `dye:r:${key}`, ...accts]]);
      const rows = (d[0] && d[0].result) || [];
      top = accts.map((a, i) => { const x = parseJ(rows[i]) || {}; return { acct: a, sc: x.sc, n: x.n, trx: x.trx, ts: x.ts }; }).filter((x) => typeof x.sc === 'number');
    }
    return send(res, 200, { top, count: (r[1] && r[1].result) | 0 }, 'public, s-maxage=15');
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST only.' });
  if (process.env.VERCEL_ENV === 'production' && !ORIGINS.test(og)) return send(res, 403, { error: 'Not allowed from here.' });
  if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only.' });
  const b = typeof req.body === 'string' ? parseJ(req.body) : req.body;
  if (!b || typeof b !== 'object' || JSON.stringify(b).length > 512) return send(res, 400, { error: 'Bad request.' });
  if (b.act === 'submit') return submit(res, b, now, ip);
  return send(res, 400, { error: 'Unknown action.' });
};
