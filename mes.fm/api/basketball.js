// MES Basketball online games (mes.fm/basketball, "Play online" tab). Guest play, no account. Same Upstash Redis as api/free-kick.js
// (UPSTASH_REDIS_REST_URL / _TOKEN), own prefixes bb: / bbh:; no new environment variable. Physics + scoring come from _basketball-lib.js,
// a byte-identical copy of tool_apps_src/basketball/lib.js (cp after editing; the tests check).
//
// A battle is a live race of 45 s. Both browsers send their throws about once a second; each player's run has its own key, so the two never
// overwrite each other. Points are never sent: the server replays every run. Whether a game runs or is over follows from the clock.
// GET  ?id=<id>                        -> {g, now}       GET ?lobby=1 -> {open: [...]}
// POST {act:"new", name, pub}          -> {g, key, seat, now}
// POST {act:"join", id, name}          -> {g, key, seat, now}   the battle starts START_MS later
// POST {act:"shots", id, key, round, r, end}   r = the whole run so far (run code); end = no more throws -> {g, now}
// POST {act:"leave"|"rematch"|"cancel", id, key}
//
// Hive runs live on the chain (lib.js B.hive, custom_json id mes_bball). This is only an index, filled after reading and replaying the run:
// POST {act:"hrun", acct, g}           GET ?htop=1 -> {top, recent, open}    GET ?hc=<acct>/<g> -> {run, answers}
// Abuse limits: JSON only, <= 3 KB, Origin https://mes.fm in production, per salted IP hash per hour: 30 new, 120 joins, 6,000 actions.
const crypto = require('crypto');
const B = require('./_basketball-lib.js');

const TTL = 3 * 3600, START_MS = 6000, GRACE_MS = 5000, LOBBY_MAX_AGE = 20 * 60 * 1000, H_TTL = 30 * 86400;
const LIM = { n: 30, j: 120, a: 6000 };
const ID_RE = /^[a-z0-9]{8}$/, KEY_RE = /^[A-Za-z0-9_-]{20,64}$/, ID_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
const ORIGINS = /^https:\/\/(www\.)?mes\.fm$/;
const HIVE_NODES = ['https://api.hive.blog', 'https://api.deathwing.me', 'https://api.openhive.network'];
const DUR = B.ROUNDS.B.dur * 10;

async function redis(commands) {
  const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  return res.json();
}
const val = (r, i) => (r[i] && r[i].result) || null;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const salt = () => process.env.RATING_SALT || sha('mes-bb|' + process.env.UPSTASH_REDIS_REST_TOKEN);
function clientIp(req) { return String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim().slice(0, 64); }
function newId() { const b = crypto.randomBytes(8); let s = ''; for (let i = 0; i < 8; i++) s += ID_ABC[b[i] % ID_ABC.length]; return s; }
const newKey = () => crypto.randomBytes(24).toString('base64url');
function name(v) {
  if (typeof v !== 'string') return 'Guest';
  return v.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Guest';
}
function send(res, code, obj) { res.setHeader('Cache-Control', 'no-store'); res.status(code).json(obj); }
async function limit(ip, kind) {
  const k = `bb:rl:${kind}:${sha(salt() + ip).slice(0, 24)}`;
  const r = await redis([['INCR', k], ['EXPIRE', k, 3600, 'NX']]);
  return (r[0] && r[0].result) > LIM[kind];
}
const gk = (id) => `bb:g:${id}`, rk = (g, seat) => `bb:r:${g.id}:${g.round}:${seat}`;
async function load(id) { const v = val(await redis([['GET', gk(id)]]), 0); return v ? JSON.parse(v) : null; }
const store = (g) => ['SET', gk(g.id), JSON.stringify(g), 'EX', TTL];
/* the public picture of a game: runs, points and whether it is over */
async function pub(g, now) {
  const o = { id: g.id, names: g.names, round: g.round, start: g.start, pub: g.pub, status: g.start ? 'play' : 'wait', runs: ['', ''], end: [false, false], pts: [0, 0], win: null, why: '' };
  if (!g.start) return o;
  const r = await redis([['MGET', rk(g, 0), rk(g, 1)]]), v = val(r, 0) || [];
  for (let s = 0; s < 2; s++) if (v[s]) { const x = JSON.parse(v[s]); o.runs[s] = x.r; o.end[s] = !!x.e; const k = B.run('B', B.dec(x.r) || []); o.pts[s] = k ? k.pts : 0; }
  if (g.left !== null && g.left !== undefined) { o.status = 'over'; o.win = 1 - g.left; o.why = 'left'; }
  else if ((o.end[0] && o.end[1]) || now > g.start + DUR + GRACE_MS) { o.status = 'over'; o.win = o.pts[0] === o.pts[1] ? -1 : o.pts[0] > o.pts[1] ? 0 : 1; o.why = 'score'; }
  return o;
}

async function hiveOps(acct) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'condenser_api.get_account_history', params: [acct, -1, 200, 262144, 0] });
  for (const node of HIVE_NODES) {
    try {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 6000);
      const r = await fetch(node, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ac.signal });
      clearTimeout(t);
      const j = await r.json();
      if (j && Array.isArray(j.result)) return B.hive.parse(j.result, acct);
    } catch (e) { /* next node */ }
  }
  return null;
}
async function hiveRun(res, b, now, ip) {
  const H = B.hive;
  if (!H.ACCT_RE.test(String(b.acct || '')) || !H.GID_RE.test(String(b.g || ''))) return send(res, 400, { error: 'Bad Hive run.' });
  if (await limit(ip, 'j')) return send(res, 429, { error: 'Too many requests from your network: try again later.' });
  const ops = await hiveOps(b.acct);
  if (!ops) return send(res, 502, { error: 'No Hive node answered: try again.' });
  const o = ops.find((x) => x.g === b.g);   // the first run with that id counts
  if (!o) return send(res, 404, { error: 'That run is not on the chain yet: wait a few seconds.' });
  const s = H.check(o);
  if (!s) return send(res, 422, { error: 'That run does not replay to the points it claims.' });
  // a run belongs to the account that posted it first: copying somebody else's code is refused
  const hk = `bbh:u:${sha(o.r).slice(0, 32)}`, me = `${o.acct}/${o.g}`;
  const own = await redis([['SET', hk, me, 'NX', 'EX', 400 * 86400], ['GET', hk]]);
  if (val(own, 1) !== me) return send(res, 409, { error: 'That run was already posted.' });
  const item = { acct: o.acct, g: o.g, r: o.r, p: o.p, m: s.made, n: s.n, ts: o.ts, trx: o.trx, to: o.to || null, h: o.h || null, c: o.c || null };
  const cmds = [['SET', `bbh:r:${me}`, JSON.stringify(item), 'EX', H_TTL], ['ZADD', 'bbh:top', 'GT', o.p, o.acct], ['ZREMRANGEBYRANK', 'bbh:top', 0, -201], ['ZADD', 'bbh:recent', o.ts || now, me], ['ZREMRANGEBYRANK', 'bbh:recent', 0, -61]];
  if (o.h && o.h !== o.acct) {
    const ch = val(await redis([['GET', `bbh:r:${o.h}/${o.c}`]]), 0), c = ch ? JSON.parse(ch) : null;
    if (c && (!c.to || c.to === o.acct)) cmds.push(['ZADD', `bbh:a:${o.h}/${o.c}`, 'GT', o.p, o.acct], ['EXPIRE', `bbh:a:${o.h}/${o.c}`, H_TTL]);
  }
  await redis(cmds);
  return send(res, 200, { ok: true, pts: o.p });
}
const pairs = (a) => { const o = []; for (let i = 0; i + 1 < (a || []).length; i += 2) o.push([a[i], +a[i + 1]]); return o; };

async function handler(req, res) {
  if (!process.env.UPSTASH_REDIS_REST_URL) return send(res, 503, { error: 'Online games are not set up yet.' });
  const now = Date.now();
  if (req.method === 'GET') {
    const q = req.query || {};
    if (q.lobby) {
      const ids = val(await redis([['ZREVRANGE', 'bb:lobby', 0, 39]]), 0) || [];
      if (!ids.length) return send(res, 200, { open: [] });
      const vals = val(await redis([['MGET', ...ids.map(gk)]]), 0) || [], open = [], stale = [];
      ids.forEach((id, i) => { const g = vals[i] && JSON.parse(vals[i]); if (!g || g.start || now - g.created > LOBBY_MAX_AGE || now - (g.seen || g.created) > 60000) { stale.push(id); return; } open.push({ id, name: g.names[0], age: now - g.created }); });
      if (stale.length) await redis([['ZREM', 'bb:lobby', ...stale]]);
      return send(res, 200, { open });
    }
    if (q.htop) {
      const r = await redis([['ZREVRANGE', 'bbh:top', 0, 19, 'WITHSCORES'], ['ZREVRANGE', 'bbh:recent', 0, 24]]), ids = val(r, 1) || [];
      const v = ids.length ? val(await redis([['MGET', ...ids.map((i) => `bbh:r:${i}`)]]), 0) || [] : [];
      const recent = v.filter(Boolean).map((x) => { const o = JSON.parse(x); return { acct: o.acct, g: o.g, p: o.p, m: o.m, n: o.n, to: o.to, h: o.h, c: o.c, trx: o.trx, age: now - o.ts }; });
      res.setHeader('Cache-Control', 'public, s-maxage=10');
      return res.status(200).json({ top: pairs(val(r, 0)).map(([acct, p]) => ({ acct, p })), recent });
    }
    if (q.hc) {
      const m = /^([a-z][a-z0-9.-]{2,15})\/([a-z0-9]{8})$/.exec(String(q.hc));
      if (!m) return send(res, 400, { error: 'Bad Hive run.' });
      const r = await redis([['GET', `bbh:r:${m[0]}`], ['ZREVRANGE', `bbh:a:${m[0]}`, 0, 19, 'WITHSCORES']]), o = val(r, 0) && JSON.parse(val(r, 0));
      if (!o) return send(res, 404, { error: 'That run is not listed (any more).' });
      return send(res, 200, { run: { acct: o.acct, g: o.g, r: o.r, p: o.p, to: o.to, trx: o.trx }, answers: pairs(val(r, 1)).map(([acct, p]) => ({ acct, p })) });
    }
    if (!ID_RE.test(String(q.id || ''))) return send(res, 400, { error: 'Bad game id.' });
    const g = await load(q.id);
    if (!g) return send(res, 404, { error: 'Game not found (it may have expired).' });
    return send(res, 200, { g: await pub(g, now), now });
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST only.' });
  if (process.env.VERCEL_ENV === 'production' && !ORIGINS.test(req.headers.origin || '')) return send(res, 403, { error: 'Not allowed from here.' });
  if (!/application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only.' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
  if (!b || typeof b !== 'object' || JSON.stringify(b).length > 3072) return send(res, 400, { error: 'Bad request.' });
  const ip = clientIp(req);
  if (b.act === 'hrun') return hiveRun(res, b, now, ip);

  if (b.act === 'new') {
    if (await limit(ip, 'n')) return send(res, 429, { error: 'Too many new games from your network: try again in an hour.' });
    const key = newKey(), g = { id: newId(), names: [name(b.name), null], tok: [sha(key), null], pub: b.pub !== false, round: 0, start: 0, left: null, created: now, seen: now };
    const cmds = [['SET', gk(g.id), JSON.stringify(g), 'EX', TTL, 'NX']];
    if (g.pub) cmds.push(['ZADD', 'bb:lobby', now, g.id], ['ZREMRANGEBYSCORE', 'bb:lobby', 0, now - LOBBY_MAX_AGE]);
    const r = await redis(cmds);
    if (val(r, 0) !== 'OK') return send(res, 500, { error: 'Could not make the game: try again.' });
    return send(res, 200, { g: await pub(g, now), key, seat: 0, now });
  }
  if (!ID_RE.test(String(b.id || ''))) return send(res, 400, { error: 'Bad game id.' });
  if (b.act === 'join') {
    if (await limit(ip, 'j')) return send(res, 429, { error: 'Too many joins from your network: try again later.' });
    const g = await load(b.id);
    if (!g) return send(res, 404, { error: 'Game not found (it may have expired).' });
    if (g.start) return send(res, 409, { error: 'Someone else already joined that game.' });
    if (val(await redis([['SET', `bb:join:${g.id}`, '1', 'NX', 'EX', TTL]]), 0) !== 'OK') return send(res, 409, { error: 'Someone else already joined that game.' });
    const key = newKey(); g.tok[1] = sha(key); g.names[1] = name(b.name); g.start = now + START_MS;
    await redis([store(g), ['ZREM', 'bb:lobby', g.id]]);
    return send(res, 200, { g: await pub(g, now), key, seat: 1, now });
  }

  if (await limit(ip, 'a')) return send(res, 429, { error: 'Too many requests from your network: slow down a little.' });
  if (!KEY_RE.test(String(b.key || ''))) return send(res, 403, { error: "That isn't your game." });
  const g = await load(b.id);
  if (!g) return send(res, 404, { error: 'Game not found (it may have expired).' });
  const seat = g.tok.indexOf(sha(b.key));
  if (seat < 0) return send(res, 403, { error: "That isn't your game." });

  if (b.act === 'here') {   // the host waits: keeps the game in the lobby (the join lock guards against overwriting a game that just started)
    if (!g.start && seat === 0) { const j = val(await redis([['GET', `bb:join:${g.id}`]]), 0); if (!j) { g.seen = now; await redis([['SET', gk(g.id), JSON.stringify(g), 'EX', TTL]]); } }
    const f = await load(b.id) || g;
    return send(res, 200, { g: await pub(f, now), now });
  }
  if (b.act === 'shots') {
    if (!g.start || (g.left !== null)) return send(res, 409, { error: "The game isn't running.", g: await pub(g, now), now });
    if (b.round !== g.round) return send(res, 409, { error: 'That round is over.', g: await pub(g, now), now });
    if (now > g.start + DUR + GRACE_MS) return send(res, 409, { error: 'Time is up.', g: await pub(g, now), now });
    const s = B.dec(b.r);
    if (!s || !B.valid('B', s)) return send(res, 400, { error: "Those throws aren't possible.", now });
    // nobody throws ahead of the clock (1.5 s of slack for clocks and network)
    if (s.length && s[s.length - 1].t * 10 > now - g.start + 1500) return send(res, 400, { error: 'Those throws are ahead of the clock.', now });
    const old = val(await redis([['GET', rk(g, seat)]]), 0), o = old ? JSON.parse(old) : { r: '', e: false };
    if (o.e || !b.r.startsWith(o.r)) { if (b.r.length > o.r.length || !o.r.startsWith(b.r)) return send(res, 409, { error: 'Throws cannot be changed afterwards.', g: await pub(g, now), now }); }
    else await redis([['SET', rk(g, seat), JSON.stringify({ r: b.r, e: !!b.end && now >= g.start + DUR - 1500 }), 'EX', TTL]]);
    return send(res, 200, { g: await pub(g, now), now });
  }
  if (b.act === 'leave') {
    const p = await pub(g, now);
    if (p.status === 'play') g.left = seat;
    g.gone = true; await redis([store(g), ['ZREM', 'bb:lobby', g.id]]);
    return send(res, 200, { g: await pub(g, now), now });
  }
  if (b.act === 'rematch') {
    if (b.round !== undefined && b.round < g.round) return send(res, 200, { g: await pub(g, now), now });   // the other player was quicker
    if ((await pub(g, now)).status !== 'over') return send(res, 409, { error: 'Finish this game first.', g: await pub(g, now), now });
    if (g.gone) return send(res, 409, { error: 'The other player has left.', g: await pub(g, now), now });
    if (val(await redis([['SET', `bb:re:${g.id}:${g.round}`, '1', 'NX', 'EX', TTL]]), 0) !== 'OK') { const f = await load(b.id) || g; return send(res, 200, { g: await pub(f, now), now }); }
    g.round++; g.start = now + START_MS; g.left = null;
    await redis([store(g)]);
    return send(res, 200, { g: await pub(g, now), now });
  }
  if (b.act === 'cancel') {
    if (g.start) return send(res, 409, { error: 'The game has started.', g: await pub(g, now), now });
    await redis([['DEL', gk(g.id)], ['ZREM', 'bb:lobby', g.id]]);
    return send(res, 200, { ok: true });
  }
  return send(res, 400, { error: 'Unknown action.' });
}
module.exports = handler;
module.exports._test = { name, START_MS, GRACE_MS, DUR };
