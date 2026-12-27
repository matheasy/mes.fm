// MES Golf online rounds (mes.fm/golf, "Play online" tab). Guest play, no account. Same Upstash Redis as api/basketball.js
// (UPSTASH_REDIS_REST_URL / _TOKEN), own prefixes gf: / gfh:; no new environment variable. Physics, courses and rules come from
// _golf-lib.js, a byte-identical copy of tool_apps_src/golf/lib.js (cp after editing; the tests check).
//
// Two to four people play the same holes with the same wind, everyone at their own pace. Every seat and every run has its own hash field,
// so players never overwrite each other. Strokes are never sent, only shots: the server plays them again.
// GET  ?id=<id> -> {g, now}            GET ?lobby=1 -> {open: [...]}
// POST {act:"new", name, o, pub}       -> {g, key, seat, now}      o = option code; the server draws the seed when the round starts
// POST {act:"join", id, name}          -> {g, key, seat, now}
// POST {act:"start", id, key}          the host starts (two players or more)
// POST {act:"shots", id, key, round, r}   r = the whole run so far -> {g, now}
// POST {act:"here"|"leave"|"rematch"|"cancel", id, key}
//
// Hive rounds live on the chain (lib.js G.hive, custom_json id mes_golf). This is only an index, filled after reading and replaying a round:
// POST {act:"hrun", acct, g}           GET ?htop=<board> -> {top, recent}    GET ?hc=<acct>/<g> -> {run, answers}
// Abuse limits: JSON only, <= 4 KB, Origin https://mes.fm in production, per salted IP hash per hour: 30 new, 120 joins, 6,000 actions.
const crypto = require('crypto');
const G = require('./_golf-lib.js');

const TTL = 6 * 3600, IDLE_MS = 10 * 60 * 1000, LOBBY_MAX_AGE = 30 * 60 * 1000, MAX = 4, H_TTL = 60 * 86400;
const LIM = { n: 30, j: 120, a: 6000 };
const ID_RE = /^[a-z0-9]{8}$/, KEY_RE = /^[A-Za-z0-9_-]{20,64}$/, ID_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
const ORIGINS = /^https:\/\/(www\.)?mes\.fm$/;
const HIVE_NODES = ['https://api.hive.blog', 'https://api.deathwing.me', 'https://api.openhive.network'];

async function redis(commands) {
  const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  return res.json();
}
const val = (r, i) => { const v = r[i] && r[i].result; return v === undefined ? null : v; };
const pairs = (a) => { const o = []; for (let i = 0; i + 1 < (a || []).length; i += 2) o.push([a[i], a[i + 1]]); return o; };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const salt = () => process.env.RATING_SALT || sha('mes-gf|' + process.env.UPSTASH_REDIS_REST_TOKEN);
function clientIp(req) { return String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim().slice(0, 64); }
function newId() { const b = crypto.randomBytes(8); let s = ''; for (let i = 0; i < 8; i++) s += ID_ABC[b[i] % ID_ABC.length]; return s; }
const newKey = () => crypto.randomBytes(24).toString('base64url');
const seed = () => crypto.randomBytes(2).readUInt16BE(0) % 46656;
function name(v) {
  if (typeof v !== 'string') return 'Guest';
  return v.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Guest';
}
function send(res, code, obj) { res.setHeader('Cache-Control', 'no-store'); res.status(code).json(obj); }
async function limit(ip, kind) {
  const k = `gf:rl:${kind}:${sha(salt() + ip).slice(0, 24)}`;
  const r = await redis([['INCR', k], ['EXPIRE', k, 3600, 'NX']]);
  return val(r, 0) > LIM[kind];
}
/* everything about one game: {m: fixed part, seats: [{n, k}], s: {round, start, o} | null, left: {seat: 1}, runs: {seat: {...}}} */
async function load(id) {
  const r = await redis([['GET', `gf:g:${id}`], ['HGETALL', `gf:p:${id}`], ['GET', `gf:s:${id}`], ['HGETALL', `gf:l:${id}`]]);
  if (!val(r, 0)) return null;
  const x = { m: JSON.parse(val(r, 0)), seats: [], s: val(r, 2) ? JSON.parse(val(r, 2)) : null, left: {}, runs: {} };
  for (const [k, v] of pairs(val(r, 1))) x.seats[+k] = JSON.parse(v);
  for (const [k] of pairs(val(r, 3))) x.left[k] = 1;
  if (x.s) for (const [k, v] of pairs(val(await redis([['HGETALL', `gf:r:${id}:${x.s.round}`]]), 0))) x.runs[k] = JSON.parse(v);
  return x;
}
/* the public picture. A player who left, or did nothing for ten minutes, no longer holds the others up */
function pub(x, now) {
  const g = { id: x.m.id, o: x.s ? x.s.o : x.m.o, pub: x.m.pub, round: x.s ? x.s.round : 0, start: x.s ? x.s.start : 0, status: x.s ? 'play' : 'wait', win: [], players: [] };
  x.seats.forEach((p, i) => {
    const r = x.runs[i] || { r: '', n: 0, to: 0, thru: 0, done: false, at: 0 }, last = Math.max(r.at, g.start);
    g.players.push({ name: p.n, r: r.r, n: r.n, to: r.to, thru: r.thru, done: r.done, left: !!x.left[i], idle: !!x.s && !r.done && !x.left[i] && now - last > IDLE_MS });
  });
  if (x.s) {
    const inn = g.players.filter((p) => !p.left && !p.idle), here = g.players.filter((p) => !p.left);
    if (!inn.length || inn.every((p) => p.done) || (here.length < 2 && g.players.length > 1)) {
      g.status = 'over';
      const d = g.players.filter((p) => p.done), best = Math.min(...d.map((p) => p.n));
      g.players.forEach((p, i) => { if (d.length ? p.done && p.n === best : inn.length === 1 && inn[0] === p) g.win.push(i); });
    }
  }
  return g;
}

async function hiveOps(acct) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'condenser_api.get_account_history', params: [acct, -1, 200, 262144, 0] });
  for (const node of HIVE_NODES) {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 6000);
      const r = await fetch(node, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ac.signal });
      clearTimeout(t);
      const j = await r.json();
      if (j && Array.isArray(j.result)) return G.hive.parse(j.result, acct);
    } catch (e) { /* next node */ }
  }
  return null;
}
async function hiveRun(res, b, now, ip) {
  const H = G.hive;
  if (!H.ACCT_RE.test(String(b.acct || '')) || !H.GID_RE.test(String(b.g || ''))) return send(res, 400, { error: 'Bad Hive round.' });
  if (await limit(ip, 'j')) return send(res, 429, { error: 'Too many requests from your network: try again later.' });
  const ops = await hiveOps(b.acct);
  if (!ops) return send(res, 502, { error: 'No Hive node answered: try again.' });
  const o = ops.find((x) => x.g === b.g);   // the first round with that id counts
  if (!o) return send(res, 404, { error: 'That round is not on the chain yet: wait a few seconds.' });
  const s = H.check(o);
  if (!s) return send(res, 422, { error: 'That round does not replay to the strokes it claims.' });
  // a round belongs to the account that posted it first: copying somebody else's code is refused
  const hk = `gfh:u:${sha(o.o + o.r).slice(0, 32)}`, me = `${o.acct}/${o.g}`;
  const own = await redis([['SET', hk, me, 'NX', 'EX', 400 * 86400], ['GET', hk]]);
  if (val(own, 1) !== me) return send(res, 409, { error: 'That round was already posted.' });
  const p = G.optParse(o.o), bd = G.board(p), board = `gfh:top:${bd}`;
  const item = { acct: o.acct, g: o.g, o: o.o, r: o.r, n: o.n, par: s.par, ts: o.ts, trx: o.trx, to: o.to || null, h: o.h || null, c: o.c || null };
  // lowest first; the option string of the best round is kept beside it, so the list can say how it was played
  const old = val(await redis([['ZSCORE', board, o.acct]]), 0), better = old === null || s.to < +old;
  const cmds = [['SET', `gfh:r:${me}`, JSON.stringify(item), 'EX', H_TTL], ['ZADD', 'gfh:recent', o.ts || now, me], ['ZREMRANGEBYRANK', 'gfh:recent', 0, -61]];
  if (better) cmds.push(['ZADD', board, s.to, o.acct], ['HSET', board + ':o', o.acct, `${o.g}.${o.n}.${o.o}`], ['ZREMRANGEBYRANK', board, 200, -1]);
  if (o.h && o.h !== o.acct) {
    const ch = val(await redis([['GET', `gfh:r:${o.h}/${o.c}`]]), 0), c = ch ? JSON.parse(ch) : null;
    // an answer counts only on the same holes with the same wind and the same rules
    if (c && c.o === o.o && (!c.to || c.to === o.acct)) cmds.push(['ZADD', `gfh:a:${o.h}/${o.c}`, 'LT', o.n, o.acct], ['EXPIRE', `gfh:a:${o.h}/${o.c}`, H_TTL]);
  }
  await redis(cmds);
  return send(res, 200, { ok: true, n: o.n });
}

async function handler(req, res) {
  if (!process.env.UPSTASH_REDIS_REST_URL) return send(res, 503, { error: 'Online games are not set up yet.' });
  const now = Date.now();
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q.lobby) {
      const ids = val(await redis([['ZREVRANGE', 'gf:lobby', 0, 29]]), 0) || [];
      if (!ids.length) return send(res, 200, { open: [] });
      const r = await redis([['MGET', ...ids.map((i) => `gf:g:${i}`)], ['MGET', ...ids.map((i) => `gf:s:${i}`)], ['MGET', ...ids.map((i) => `gf:h:${i}`)], ...ids.map((i) => ['HLEN', `gf:p:${i}`])]);
      const open = [], stale = [];
      ids.forEach((id, i) => {
        const m = val(r, 0)[i] && JSON.parse(val(r, 0)[i]), n = +val(r, 3 + i) || 0;
        if (!m || val(r, 1)[i] || !val(r, 2)[i] || now - m.created > LOBBY_MAX_AGE) { stale.push(id); return; }
        if (n < MAX) open.push({ id, name: m.host, o: m.o, players: n, age: now - m.created });
      });
      if (stale.length) await redis([['ZREM', 'gf:lobby', ...stale]]);
      return send(res, 200, { open });
    }
    if (q.htop) {
      const bd = String(q.htop);
      if (!Object.prototype.hasOwnProperty.call(G.BOARDS, bd)) return send(res, 400, { error: 'Unknown list.' });
      const r = await redis([['ZRANGE', `gfh:top:${bd}`, 0, 19, 'WITHSCORES'], ['HGETALL', `gfh:top:${bd}:o`], ['ZREVRANGE', 'gfh:recent', 0, 24]]), ids = val(r, 2) || [], info = {};
      for (const [k, v] of pairs(val(r, 1))) info[k] = String(v).split('.');
      const v = ids.length ? val(await redis([['MGET', ...ids.map((i) => `gfh:r:${i}`)]]), 0) || [] : [];
      const recent = v.filter(Boolean).map((x) => { const o = JSON.parse(x); return { acct: o.acct, g: o.g, o: o.o, n: o.n, par: o.par, to: o.to, h: o.h, c: o.c, trx: o.trx, age: now - o.ts }; });
      res.setHeader('Cache-Control', 'public, s-maxage=10');
      return res.status(200).json({ top: pairs(val(r, 0)).map(([acct, to]) => { const i = info[acct] || []; return { acct, to: +to, g: i[0] || '', n: +i[1] || 0, o: i[2] || '' }; }), recent });
    }
    if (q.hc) {
      const m = /^([a-z][a-z0-9.-]{2,15})\/([a-z0-9]{8})$/.exec(String(q.hc));
      if (!m) return send(res, 400, { error: 'Bad Hive round.' });
      const r = await redis([['GET', `gfh:r:${m[0]}`], ['ZRANGE', `gfh:a:${m[0]}`, 0, 19, 'WITHSCORES']]), o = val(r, 0) && JSON.parse(val(r, 0));
      if (!o) return send(res, 404, { error: 'That round is not listed (any more).' });
      return send(res, 200, { run: { acct: o.acct, g: o.g, o: o.o, r: o.r, n: o.n, to: o.to, trx: o.trx }, answers: pairs(val(r, 1)).map(([acct, n]) => ({ acct, n: +n })) });
    }
    if (!ID_RE.test(String(q.id || ''))) return send(res, 400, { error: 'Bad game id.' });
    const x = await load(q.id);
    if (!x) return send(res, 404, { error: 'Game not found (it may have expired).' });
    return send(res, 200, { g: pub(x, now), now });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST only.' });
  if (process.env.VERCEL_ENV === 'production' && !ORIGINS.test(req.headers.origin || '')) return send(res, 403, { error: 'Not allowed from here.' });
  if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only.' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object' || JSON.stringify(b).length > 4096) return send(res, 400, { error: 'Bad request.' });
  const ip = clientIp(req);
  if (b.act === 'hrun') return hiveRun(res, b, now, ip);

  if (b.act === 'new') {
    const o = G.optParse(b.o);
    if (!o) return send(res, 400, { error: 'Bad game options.' });
    if (await limit(ip, 'n')) return send(res, 429, { error: 'Too many new games from your network: try again in an hour.' });
    o.s = 0;
    const key = newKey(), id = newId(), m = { id, host: name(b.name), o: G.optCode(o), pub: b.pub !== false, created: now };
    if (val(await redis([['SET', `gf:g:${id}`, JSON.stringify(m), 'EX', TTL, 'NX']]), 0) !== 'OK') return send(res, 500, { error: 'Could not make the game: try again.' });
    const cmds = [['HSET', `gf:p:${id}`, '0', JSON.stringify({ n: m.host, k: sha(key) })], ['EXPIRE', `gf:p:${id}`, TTL], ['SET', `gf:h:${id}`, '1', 'EX', 60]];
    if (m.pub) cmds.push(['ZADD', 'gf:lobby', now, id], ['ZREMRANGEBYSCORE', 'gf:lobby', 0, now - LOBBY_MAX_AGE]);
    await redis(cmds);
    return send(res, 200, { g: pub(await load(id), now), key, seat: 0, now });
  }
  if (!ID_RE.test(String(b.id || ''))) return send(res, 400, { error: 'Bad game id.' });
  if (b.act === 'join') {
    if (await limit(ip, 'j')) return send(res, 429, { error: 'Too many joins from your network: try again later.' });
    const x = await load(b.id);
    if (!x) return send(res, 404, { error: 'Game not found (it may have expired).' });
    if (x.s) return send(res, 409, { error: 'That game has started already.' });
    const key = newKey(), me = JSON.stringify({ n: name(b.name), k: sha(key) });
    for (let seat = 1; seat < MAX; seat++) {
      if (val(await redis([['HSETNX', `gf:p:${b.id}`, String(seat), me]]), 0) === 1) {
        const y = await load(b.id);
        if (y.s && y.s.n <= seat) { await redis([['HDEL', `gf:p:${b.id}`, String(seat)]]); return send(res, 409, { error: 'That game has started already.' }); }
        return send(res, 200, { g: pub(y, now), key, seat, now });
      }
    }
    return send(res, 409, { error: 'That game is full.' });
  }

  if (await limit(ip, 'a')) return send(res, 429, { error: 'Too many requests from your network: slow down a little.' });
  if (!KEY_RE.test(String(b.key || ''))) return send(res, 403, { error: "That isn't your game." });
  const x = await load(b.id);
  if (!x) return send(res, 404, { error: 'Game not found (it may have expired).' });
  const kh = sha(b.key), seat = x.seats.findIndex((p) => p && p.k === kh), id = b.id;
  if (seat < 0) return send(res, 403, { error: "That isn't your game." });
  const again = async (code, error) => { const y = await load(id); return send(res, code, y ? Object.assign({ g: pub(y, now), now }, error ? { error } : {}) : { error: 'Game not found (it may have expired).' }); };

  if (b.act === 'here') { if (!x.s && seat === 0) await redis([['SET', `gf:h:${id}`, '1', 'EX', 60]]); return send(res, 200, { g: pub(x, now), now }); }
  if (b.act === 'start') {
    if (seat !== 0) return send(res, 403, { error: 'Only the person who made the game can start it.' });
    if (x.s) return again(200);
    if (x.seats.filter((p, i) => !x.left[i]).length < 2) return send(res, 409, { error: 'Nobody has joined yet.' });
    const o = G.optParse(x.m.o); o.s = seed();
    await redis([['SET', `gf:s:${id}`, JSON.stringify({ round: 1, start: now, o: G.optCode(o), n: x.seats.length }), 'NX', 'EX', TTL], ['ZREM', 'gf:lobby', id]]);
    return again(200);
  }
  if (b.act === 'shots') {
    if (!x.s || b.round !== x.s.round) return again(409, "That round isn't running.");
    if (x.left[seat]) return again(409, 'You have left this game.');
    const s = G.dec(b.r), o = G.optParse(x.s.o), old = x.runs[seat] || { r: '' };
    if (!s) return send(res, 400, { error: "Those shots aren't possible.", now });
    if (!b.r.startsWith(old.r)) return old.r.startsWith(b.r) ? again(200) : again(409, 'Shots cannot be changed afterwards.');
    if (b.r === old.r) return send(res, 200, { g: pub(x, now), now });
    const r = G.run(o, s);
    if (!r) return send(res, 400, { error: "Those shots aren't possible.", now });
    await redis([['HSET', `gf:r:${id}:${x.s.round}`, String(seat), JSON.stringify({ r: b.r, n: r.n, to: r.to, thru: r.thru, done: r.done, at: now })], ['EXPIRE', `gf:r:${id}:${x.s.round}`, TTL]]);
    return again(200);
  }
  if (b.act === 'leave') { await redis([['HSET', `gf:l:${id}`, String(seat), '1'], ['EXPIRE', `gf:l:${id}`, TTL]]); return again(200); }
  if (b.act === 'rematch') {
    if (!x.s || (b.round !== undefined && b.round < x.s.round)) return send(res, 200, { g: pub(x, now), now });   // somebody else was quicker
    if (pub(x, now).status !== 'over') return send(res, 409, { error: 'Finish this round first.', g: pub(x, now), now });
    if (x.seats.filter((p, i) => !x.left[i]).length < 2) return send(res, 409, { error: 'The others have left.', g: pub(x, now), now });
    if (val(await redis([['SET', `gf:re:${id}:${x.s.round}`, '1', 'NX', 'EX', TTL]]), 0) === 'OK') {
      const o = G.optParse(x.s.o); o.s = seed();
      await redis([['SET', `gf:s:${id}`, JSON.stringify({ round: x.s.round + 1, start: now, o: G.optCode(o), n: x.seats.length }), 'EX', TTL]]);
    }
    return again(200);
  }
  if (b.act === 'cancel') {
    if (x.s || seat !== 0) return send(res, 409, { error: 'The game has started.', g: pub(x, now), now });
    await redis([['DEL', `gf:g:${id}`, `gf:p:${id}`, `gf:h:${id}`], ['ZREM', 'gf:lobby', id]]);
    return send(res, 200, { ok: true });
  }
  return send(res, 400, { error: 'Unknown action.' });
}
module.exports = handler;
module.exports._test = { name, IDLE_MS, MAX };
