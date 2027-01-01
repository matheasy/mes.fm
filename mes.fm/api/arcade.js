// The Hive-verified leaderboards of the arcade games: MES Clicker, MES Rock Rumble and MES Jet Ski Racing (one function for all three).
// Same Upstash Redis as api/blocks.js (UPSTASH_REDIS_REST_URL / _TOKEN); no new environment variable.
// The rules come from _<game>-lib.js, byte-identical copies of tool_apps_src/<slug>/lib.js (cp after editing; the tests check).
//
// GET  ?g=<game>&board=<key>&n=<1-100>    -> {top:[{acct, sc, n, trx, ts}], count}
// POST {act:"submit", g, acct, trx}       -> {ok, board, rank, count, best, sc}
//   Reads acct's recent account history (custom_json only), finds the game's operation of transaction trx signed with acct's posting
//   authority and runs the game's verify() on it: seed + every input must replay to exactly the claimed result.
//   Boards that start with "d:YYYY-MM-DD" (daily games) can be ranked on their day or the day after (UTC). An exact copy of someone
//   else's game is refused. One entry per account per board: the best stays (lib.LOW = 1: less is better, e.g. a race time).
//
// The boards with names (no account needed; /rock-rumble and /jet-ski-racing, page part: main_js/arcade-names.js):
// GET  ?g=<game>&board=<key>&names=1[&me=<m>] -> {top:[{m, name, sc, n, ts}], count, me: {rank, sc} | null}
// POST {act:"name", g, id, name, rec}     -> {ok, board, rank, count, best, sc, name, m}   rec = the whole game, replayed by verify()
// POST {act:"rename", id, name}           -> {ok, name}      the new name shows on every board at once
// POST {act:"forget", id}                 -> {ok, n}         takes every result of this player off the boards
//   id = 32 hex characters made by the browser (a secret); only m = a hash of it is stored or shown. Names pass the nickname filter of
//   main_js/avatar-kit.js (cleanName: no rude words, links or phone numbers). The best 200 of a board are kept.
// Limits: JSON only, <= 512 bytes (act "name": 9,000), Origin https://mes.fm or an MES app in production; per salted IP hash per hour 60 saves, 3,000 reads.
const crypto = require('crypto');
const GAMES = {
  clicker: require('./_clicker-lib.js'),
  'rock-rumble': require('./_rock-rumble-lib.js'),
  'jet-ski-racing': require('./_jet-ski-lib.js'),
};

const LIM = { s: 60, r: 3000, n: 80 };
const NAMED = ['rock-rumble', 'jet-ski-racing'], ID_RE = /^[0-9a-f]{32}$/, M_RE = /^[0-9a-f]{20}$/, TOPN = 200;
const ORIGINS = /^(https:\/\/(www\.)?mes\.fm|capacitor:\/\/localhost|https:\/\/localhost)$/;
const APP_ORIGINS = /^(capacitor:\/\/localhost|https:\/\/localhost)$/;
const ACCT_RE = /^[a-z][a-z0-9.-]{2,15}$/;
const TRX_RE = /^[0-9a-f]{40}$/;
const DAY = 86400000;
const KEEP = 400 * 86400;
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
const salt = () => process.env.RATING_SALT || sha('mes-arcade|' + process.env.UPSTASH_REDIS_REST_TOKEN);
function clientIp(req) { return String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim().slice(0, 64); }
function send(res, code, obj, cache) { res.setHeader('Cache-Control', cache || 'no-store'); res.status(code).json(obj); }
function parseJ(s) { try { return JSON.parse(s); } catch (e) { return null; } }
function game(g) { return typeof g === 'string' && Object.prototype.hasOwnProperty.call(GAMES, g) ? GAMES[g] : null; }
async function limit(ip, kind) {
  const k = `arc:rl:${kind}:${sha(salt() + ip).slice(0, 24)}`;
  const r = await redis([['INCR', k], ['EXPIRE', k, 3600, 'NX']]);
  return (r[0] && r[0].result) > LIM[kind];
}
async function history(L, acct) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'condenser_api.get_account_history', params: [acct, -1, 200, 262144, 0] });
  for (const node of HIVE_NODES) {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 6000);
      const r = await fetch(node, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ac.signal });
      clearTimeout(t);
      const j = await r.json();
      if (j && Array.isArray(j.result)) return L.parseHistory(j.result, acct);
    } catch (e) { /* next node */ }
  }
  return null;
}

async function submit(res, b, now, ip) {
  const L = game(b.g), acct = String(b.acct || ''), trx = String(b.trx || '').toLowerCase();
  if (!L) return send(res, 400, { error: 'Unknown game.' });
  if (!ACCT_RE.test(acct)) return send(res, 400, { error: 'Bad account.' });
  if (!TRX_RE.test(trx)) return send(res, 400, { error: 'Bad transaction id.' });
  if (await limit(ip, 's')) return send(res, 429, { error: 'Too many saves from your network: try again in an hour.' });
  const ops = await history(L, acct);
  if (!ops) return send(res, 502, { error: 'No Hive node answered: try again.' });
  const op = ops.find((o) => o.trx === trx);
  if (!op) return send(res, 404, { error: 'That operation is not on the chain yet: wait a few seconds.' });
  const v = L.verify(op.rec);
  if (!v.ok) return send(res, 422, { error: v.err });
  const daily = /^d:(\d{4}-\d\d-\d\d)/.exec(v.board);
  if (daily) {
    const day = Date.parse(daily[1] + 'T00:00:00Z'), today = Math.floor(now / DAY) * DAY;
    if (!(day <= today && day >= today - DAY)) return send(res, 422, { error: 'The daily game can only be ranked on its day (or the day after).' });
    if (op.ts && (op.ts < day || op.ts > day + 2 * DAY)) return send(res, 422, { error: 'That save is not from the day of the game.' });
  }
  const mvKey = `arc:mv:${sha(b.g + '|' + v.board + '|' + v.key).slice(0, 32)}`;
  const own = await redis([['SET', mvKey, acct, 'NX', 'EX', KEEP], ['GET', mvKey]]);
  const owner = own[1] && own[1].result;
  if (owner && owner !== acct) return send(res, 409, { error: 'That exact game was already saved by @' + owner + '.' });
  const zk = `arc:lb:${b.g}:${v.board}`, hk = `arc:r:${b.g}:${v.board}`;
  const cur = await redis([['ZSCORE', zk, acct]]);
  const old = cur[0] && cur[0].result != null ? +cur[0].result : null;
  const best = old == null || (L.LOW ? v.sc < old : v.sc > old);
  if (best) {
    const cmds = [['ZADD', zk, v.sc, acct], ['HSET', hk, acct, JSON.stringify({ sc: v.sc, n: v.n, trx, ts: op.ts || now })]];
    if (daily) cmds.push(['EXPIRE', zk, KEEP], ['EXPIRE', hk, KEEP]);
    await redis(cmds);
  }
  const r = await redis([[L.LOW ? 'ZRANK' : 'ZREVRANK', zk, acct], ['ZCARD', zk]]);
  return send(res, 200, { ok: true, board: v.board, rank: ((r[0] && r[0].result) | 0) + 1, count: (r[1] && r[1].result) | 0, best, sc: v.sc });
}

/* ---------- the boards with names ---------- */
const cleanName = (v) => (typeof v === 'string' && v.length <= 60 ? require('../main_js/avatar-kit.js').cleanName(v) : '');
const member = (id) => sha('arcade-player|' + id).slice(0, 20);
async function named(res, b, now, ip) {
  if (typeof b.id !== 'string' || !ID_RE.test(b.id)) return send(res, 400, { error: 'Bad player.' });
  const m = member(b.id), nk = `arc:nn:${m}`, sk = `arc:ns:${m}`;
  if (await limit(ip, 'n')) return send(res, 429, { error: 'Too many requests from your network: try again in an hour.' });
  if (b.act === 'forget') {
    const r = await redis([['SMEMBERS', sk]]), l = (r[0] && r[0].result) || [], cmds = [['DEL', nk, sk]];
    for (const k of l) cmds.push(['ZREM', `arc:nb:${k}`, m], ['HDEL', `arc:nr:${k}`, m]);
    await redis(cmds);
    return send(res, 200, { ok: true, n: l.length });
  }
  const name = cleanName(b.name);
  if (!name) return send(res, 422, { error: 'Please choose another name: letters and numbers, no rude words.', code: 'name' });
  if (b.act === 'rename') { await redis([['SET', nk, name, 'EX', KEEP]]); return send(res, 200, { ok: true, name }); }
  const L = NAMED.includes(b.g) ? game(b.g) : null;
  if (!L) return send(res, 400, { error: 'Unknown game.' });
  let v; try { v = L.verify(b.rec); } catch (e) { v = { ok: false, err: 'That game cannot be replayed.' }; }
  if (!v.ok) return send(res, 422, { error: v.err });
  const daily = /^d:(\d{4}-\d\d-\d\d)/.exec(v.board);
  if (daily) {
    const day = Date.parse(daily[1] + 'T00:00:00Z'), today = Math.floor(now / DAY) * DAY;
    if (!(day <= today && day >= today - DAY)) return send(res, 422, { error: 'The daily game can only be ranked on its day (or the day after).' });
  }
  const mvKey = `arc:nv:${sha(b.g + '|' + v.board + '|' + v.key).slice(0, 32)}`;
  const own = await redis([['SET', mvKey, m, 'NX', 'EX', KEEP], ['GET', mvKey]]), owner = own[1] && own[1].result;
  if (owner && owner !== m) return send(res, 409, { error: 'Somebody else has put that exact game on the leaderboard already.' });
  const bk = `${b.g}:${v.board}`, zk = `arc:nb:${bk}`, hk = `arc:nr:${bk}`;
  const cur = await redis([['ZSCORE', zk, m]]), old = cur[0] && cur[0].result != null ? +cur[0].result : null, best = old == null || (L.LOW ? v.sc < old : v.sc > old);
  const cmds = [['SET', nk, name, 'EX', KEEP]];
  if (best) {
    cmds.push(['ZADD', zk, v.sc, m], ['HSET', hk, m, JSON.stringify({ sc: v.sc, n: v.n, ts: now })], ['SADD', sk, bk], ['EXPIRE', sk, KEEP], ['ZREMRANGEBYRANK', zk, L.LOW ? TOPN : 0, L.LOW ? -1 : -TOPN - 1]);
    if (daily) cmds.push(['EXPIRE', zk, KEEP], ['EXPIRE', hk, KEEP]);
  }
  await redis(cmds);
  const r = await redis([[L.LOW ? 'ZRANK' : 'ZREVRANK', zk, m], ['ZCARD', zk]]), at = r[0] && r[0].result;
  return send(res, 200, { ok: true, board: v.board, rank: at == null ? 0 : +at + 1, count: (r[1] && r[1].result) | 0, best, sc: v.sc, name, m });
}
async function namedTop(res, q, L, key) {
  const zk = `arc:nb:${q.g}:${key}`, me = M_RE.test(String(q.me || '')) ? String(q.me) : '', n = Math.max(1, Math.min(100, parseInt(q.n, 10) || 50));
  const r = await redis([[L.LOW ? 'ZRANGE' : 'ZREVRANGE', zk, 0, n - 1], ['ZCARD', zk], ...(me ? [[L.LOW ? 'ZRANK' : 'ZREVRANK', zk, me], ['ZSCORE', zk, me]] : [])]);
  const ms = (r[0] && r[0].result) || [], my = me && r[2] && r[2].result != null ? { rank: +r[2].result + 1, sc: +r[3].result } : null;
  let top = [];
  if (ms.length) {
    const d = await redis([['HMGET', `arc:nr:${q.g}:${key}`, ...ms], ['MGET', ...ms.map((x) => `arc:nn:${x}`)]]), rows = (d[0] && d[0].result) || [], nm = (d[1] && d[1].result) || [];
    top = ms.map((m, i) => { const x = parseJ(rows[i]) || {}; return { m, name: nm[i] || 'Player', sc: x.sc, n: x.n, ts: x.ts }; }).filter((x) => typeof x.sc === 'number');
  }
  return send(res, 200, { top, count: (r[1] && r[1].result) | 0, me: my }, me ? 'no-store' : 'public, s-maxage=15');
}

module.exports = async function handler(req, res) {
  const og = String(req.headers.origin || '');
  if (APP_ORIGINS.test(og)) { res.setHeader('Access-Control-Allow-Origin', og); res.setHeader('Vary', 'Origin'); res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); res.setHeader('Access-Control-Max-Age', '86400'); }
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!process.env.UPSTASH_REDIS_REST_URL) return send(res, 503, { error: 'The leaderboard is not set up yet.' });
  const ip = clientIp(req), now = Date.now();
  if (req.method === 'GET') {
    const q = req.query || {}, L = game(q.g), key = String(q.board || '');
    if (!L) return send(res, 400, { error: 'Unknown game.' });
    if (!L.boardOk(key)) return send(res, 400, { error: 'Bad board.' });
    if (await limit(ip, 'r')) return send(res, 429, { error: 'Too many requests from your network: try again later.' });
    if (q.names) return NAMED.includes(q.g) ? namedTop(res, q, L, key) : send(res, 400, { error: 'Unknown game.' });
    const n = Math.max(1, Math.min(100, parseInt(q.n, 10) || 25)), zk = `arc:lb:${q.g}:${key}`;
    const r = await redis([[L.LOW ? 'ZRANGE' : 'ZREVRANGE', zk, 0, n - 1], ['ZCARD', zk]]);
    const accts = (r[0] && r[0].result) || [];
    let top = [];
    if (accts.length) {
      const d = await redis([['HMGET', `arc:r:${q.g}:${key}`, ...accts]]);
      const rows = (d[0] && d[0].result) || [];
      top = accts.map((a, i) => { const x = parseJ(rows[i]) || {}; return { acct: a, sc: x.sc, n: x.n, trx: x.trx, ts: x.ts }; }).filter((x) => typeof x.sc === 'number');
    }
    return send(res, 200, { top, count: (r[1] && r[1].result) | 0 }, 'public, s-maxage=15');
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST only.' });
  if (process.env.VERCEL_ENV === 'production' && !ORIGINS.test(og)) return send(res, 403, { error: 'Not allowed from here.' });
  if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only.' });
  const b = typeof req.body === 'string' ? parseJ(req.body) : req.body;
  if (!b || typeof b !== 'object' || JSON.stringify(b).length > (b.act === 'name' ? 9000 : 512)) return send(res, 400, { error: 'Bad request.' });
  if (b.act === 'submit') return submit(res, b, now, ip);
  if (b.act === 'name' || b.act === 'rename' || b.act === 'forget') return named(res, b, now, ip);
  return send(res, 400, { error: 'Unknown action.' });
};
