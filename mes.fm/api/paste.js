// MES Paste (mes.fm/paste; a paste's address is mes.fm/pb/<id>, rewritten to the ad-free, noindex page /paste-view).
// Same Upstash Redis as api/poll.js (UPSTASH_REDIS_REST_URL / _TOKEN). Rules in _paste-lib.js (= tool_apps_src/paste/lib.js, byte-identical).
//
// POST {act:"new", tm, hp, e, b, x, t, l}  or  {..., d, iv, z, kc, s?, i?}  -> {id, key}   (key = the maker's edit key; only its SHA-256 is stored)
// POST {act:"get", id, open?, kc?, key?}   -> {p}   a "burn after reading" paste answers {burn:true} first and is read AND deleted by open:true;
//                                                   a private one needs kc (made from the key in the link). The maker's key never burns it.
// POST {act:"save", id, key, ...as new}    /  {act:"del", id, key}
// POST {act:"report", id, vid, r}          -> {ok, hidden}   REPORT_HIDE different networks hide a paste until someone looks
// POST {act:"reported", admin} / {act:"mod", id, admin, do:"hide"|"ok"|"del"}   env PASTE_ADMIN_KEY (or POLL_ADMIN_KEY), >= 32 characters
// GET  ?raw=1&id=                          -> text/plain, open pastes only, and only for a browser window: scripts can't use mes.fm as a file host
//
// Limits: per network and hour LIM, plus NET_DAY bytes a day per network; every paste expires (<= 1 year); and all pastes together may take
// PASTE_MAX_MB (default 120) of the database the rest of mes.fm shares: `paste:all` (sorted by end date, member "<id>|<bytes>") gives back
// the space of expired ones. There is no public list of pastes anywhere.
const crypto = require('crypto');
const zlib = require('zlib');
const L = require('./_paste-lib.js');

const LIM = { n: 20, g: 600, w: 120, r: 30, a: 60 };
const NET_DAY = 6 * 1048576;
const REPORT_HIDE = 3;
const MIN_MS = 1200;
const ORIGINS = /^https:\/\/(www\.)?mes\.fm$/;
const ID_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
const REASONS = L.REASONS.map((r) => r[0]);

async function redis(commands) {
  const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  const out = await res.json();
  if (!Array.isArray(out)) throw new Error('storage');
  return out.map((x) => { if (x && x.error) throw new Error('storage'); return x ? x.result : null; });
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const salt = () => process.env.RATING_SALT || sha('mes-paste|' + process.env.UPSTASH_REDIS_REST_TOKEN);
function clientIp(req) { return String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim().slice(0, 64); }
function newId() { let s = ''; while (s.length < 8) { const b = crypto.randomBytes(1)[0]; if (b < 248) s += ID_ABC[b % 31]; } return s; }
function same(a, b) { return typeof a === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)); }
const maxBytes = () => (Number(process.env.PASTE_MAX_MB) || 120) * 1048576;

// readable text is stored deflated (about a third of the size)
function pack(r) { const o = Object.assign({}, r); if (o.x !== undefined) { const z = zlib.deflateRawSync(Buffer.from(o.x, 'utf8')).toString('base64'); if (z.length < Buffer.byteLength(o.x)) { delete o.x; o.xz = z; } } return JSON.stringify(o); }
function unpack(s) { if (!s) return null; const o = JSON.parse(s); if (o.xz !== undefined) { o.x = zlib.inflateRawSync(Buffer.from(o.xz, 'base64')).toString('utf8'); delete o.xz; } return o; }

async function limited(kind, ipH) {
  const k = `paste:rl:${kind}:${ipH}:${Math.floor(Date.now() / 3600000)}`;
  const [c] = await redis([['INCR', k], ['EXPIRE', k, 4000]]);
  return c > LIM[kind];
}
const K = (id) => 'paste:' + id;
const mem = (id, r) => id + '|' + (r.n || 0);
async function forget(id, r) {
  const [gone] = await redis([['ZREM', 'paste:all', mem(id, r)], ['DEL', K(id), K(id) + ':n', K(id) + ':r', K(id) + ':rip'], ['ZREM', 'paste:reported', id]]);
  if (gone) await redis([['DECRBY', 'paste:total', r.n || 0]]);
}
/** give back the space of expired pastes, then the bytes in use */
async function used(now) {
  const [old, tot] = await redis([['ZRANGEBYSCORE', 'paste:all', 0, now, 'LIMIT', 0, 200], ['GET', 'paste:total']]);
  if (!old || !old.length) return Math.max(0, Number(tot) || 0);
  const took = await redis(old.map((m) => ['ZREM', 'paste:all', m]));
  let free = 0; old.forEach((m, i) => { if (took[i]) free += Number(m.split('|')[1]) || 0; });
  if (!free) return Math.max(0, Number(tot) || 0);
  const [t] = await redis([['DECRBY', 'paste:total', free]]);
  return Math.max(0, Number(t) || 0);
}
/** what a reader gets */
function pub(id, r) {
  const o = { id, c: r.c, e: r.e, u: r.u || 0, b: r.b };
  if (r.d) { Object.assign(o, { d: r.d, iv: r.iv, z: r.z }); if (r.s) { o.s = r.s; o.i = r.i; } } else Object.assign(o, { x: r.x, t: r.t, l: r.l });
  return o;
}
const meta = (id, r) => ({ id, burn: true, private: !!r.d, pass: !!r.s, c: r.c, e: r.e });

async function raw(req, res, now) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Referrer-Policy', 'no-referrer');
  const id = String((req.query || {}).id || ''), h = req.headers;
  const win = h['sec-fetch-dest'] ? h['sec-fetch-dest'] === 'document' : /text\/html/.test(String(h.accept || ''));
  if (!win) { res.status(403).send('Open this address in a browser window: raw pastes are for reading, not for scripts.'); return; }
  if (await limited('g', sha(salt() + '|' + clientIp(req)).slice(0, 32))) { res.status(429).send('Too many requests from your network, try again later.'); return; }
  const r = L.ID_RE.test(id) ? unpack((await redis([['GET', K(id)]]))[0]) : null;
  if (!r || r.e <= now) { res.status(404).send('This paste does not exist or has ended.'); return; }
  if (r.hid) { res.status(410).send('This paste was hidden after reports.'); return; }
  if (r.d || r.b) { res.status(403).send('Private and burn-after-reading pastes have no raw address. Open the paste itself.'); return; }
  res.status(200).send(r.x);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  const bad = (code, error, more) => { res.status(code).json(Object.assign({ error }, more)); };
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return bad(503, 'not set up');
  try {
    const now = Date.now();
    if (req.method === 'GET') { if (!(req.query || {}).raw) return bad(405, 'method not allowed'); return await raw(req, res, now); }
    if (req.method !== 'POST') return bad(405, 'method not allowed');
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) return bad(415, 'json only');
    if (process.env.VERCEL_ENV === 'production' && !ORIGINS.test(String(req.headers.origin || ''))) return bad(403, 'not allowed');
    let b = req.body;
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = null; } }
    if (!b || typeof b !== 'object' || Array.isArray(b)) return bad(400, 'bad request');
    const ipH = sha(salt() + '|' + clientIp(req)).slice(0, 32), act = b.act;

    if (act === 'new' || act === 'save') {
      if (act === 'new') {
        if (b.hp) return res.status(200).json({ ok: true });            // honeypot: pretend it worked
        if (!(Number(b.tm) >= MIN_MS)) return bad(400, 'too fast, try again');
      }
      if (await limited(act === 'new' ? 'n' : 'w', ipH)) return bad(429, 'too many pastes from your network, try again in an hour');
      let id = '', old = null;
      if (act === 'save') {
        id = String(b.id || '');
        old = L.ID_RE.test(id) ? unpack((await redis([['GET', K(id)]]))[0]) : null;
        if (!old || old.e <= now) return bad(404, 'this paste does not exist or has ended');
        if (!L.HEX_RE.test(String(b.key || '')) || !same(sha('k|' + b.key), old.h)) return bad(403, 'only the person who made this paste can change it');
        if (old.hid) return bad(410, 'this paste was hidden after reports', { hidden: true });
      }
      const c = L.clean(b, now);
      if (c.error) return bad(400, c.error);
      const r = c.rec, key = act === 'new' ? crypto.randomBytes(16).toString('hex') : '';
      r.c = old ? old.c : now; if (old) r.u = now;
      r.h = old ? old.h : sha('k|' + key);
      r.n = pack(r).length;
      const grow = r.n - (old ? old.n || 0 : 0);
      const dk = `paste:day:${ipH}:${Math.floor(now / 86400000)}`;
      const [day] = await redis([['INCRBY', dk, r.n], ['EXPIRE', dk, 90000]]);
      if (day > NET_DAY) return bad(429, 'your network has saved a lot today, try again tomorrow');
      if ((await used(now)) + Math.max(0, grow) > maxBytes()) return bad(507, 'the paste storage is full right now: save it to your cloud or Hive, or try again later');
      const ex = Math.ceil(r.e / 1000), row = pack(r);
      if (old) {
        const [kept] = await redis([['SET', K(id), row, 'EXAT', ex, 'XX']]);      // XX: never bring back one that was burnt a moment ago
        if (kept !== 'OK') return bad(404, 'this paste does not exist or has ended');
        await redis([['ZREM', 'paste:all', mem(id, old)], ['ZADD', 'paste:all', r.e, mem(id, r)], ['INCRBY', 'paste:total', grow],
          ['EXPIREAT', K(id) + ':n', ex], ['EXPIREAT', K(id) + ':r', ex], ['EXPIREAT', K(id) + ':rip', ex]]);
        return res.status(200).json({ ok: true, id, e: r.e });
      }
      for (let i = 0; i < 4; i++) {
        id = newId();
        const [ok] = await redis([['SET', K(id), row, 'EXAT', ex, 'NX']]);
        if (ok === 'OK') { await redis([['ZADD', 'paste:all', r.e, mem(id, r)], ['INCRBY', 'paste:total', r.n]]); return res.status(200).json({ id, key, e: r.e }); }
      }
      return bad(502, 'could not save, try again');
    }

    if (act === 'reported' || act === 'mod') {
      const ak = process.env.PASTE_ADMIN_KEY || process.env.POLL_ADMIN_KEY || '';
      if (await limited('a', ipH)) return bad(429, 'too many requests, try again later');
      if (ak.length < 32 || !same(b.admin, ak)) return bad(403, ak.length < 32 ? 'the review key is not set up yet' : 'not allowed');
      if (act === 'reported') {
        const [z] = await redis([['ZREVRANGE', 'paste:reported', 0, 49, 'WITHSCORES']]);
        const arr = z || [], list = [];
        for (let i = 0; i + 1 < arr.length; i += 2) {
          const pid = arr[i], [row, rr] = await redis([['GET', K(pid)], ['HGETALL', K(pid) + ':r']]), r = unpack(row);
          if (!r) { await redis([['ZREM', 'paste:reported', pid]]); continue; }
          const why = {}, rv = rr || []; for (let j = 1; j < rv.length; j += 2) why[rv[j]] = (why[rv[j]] || 0) + 1;
          list.push({ id: pid, reports: Number(arr[i + 1]) || 0, why, hidden: !!r.hid, private: !!r.d, burn: !!r.b, t: r.t || '', x: r.d ? '' : r.x.slice(0, 3000), c: r.c, e: r.e, n: r.n });
        }
        return res.status(200).json({ pastes: list });
      }
    }

    const id = String(b.id || '');
    if (!L.ID_RE.test(id)) return bad(404, 'this paste does not exist or has ended');
    const load = async () => { const r = unpack((await redis([['GET', K(id)]]))[0]); return r && r.e > now ? r : null; };

    if (act === 'mod') {
      const r = await load(); if (!r) { await redis([['ZREM', 'paste:reported', id]]); return bad(404, 'this paste does not exist or has ended'); }
      if (b.do === 'del') { await forget(id, r); return res.status(200).json({ ok: true, deleted: true }); }
      if (b.do === 'hide') r.hid = r.hid || now; else if (b.do === 'ok') delete r.hid; else return bad(400, 'bad action');
      const cm = [['SET', K(id), pack(r), 'EXAT', Math.ceil(r.e / 1000), 'XX']];
      if (b.do === 'ok') cm.push(['DEL', K(id) + ':r', K(id) + ':rip'], ['ZREM', 'paste:reported', id]);
      await redis(cm);
      return res.status(200).json({ ok: true, hidden: !!r.hid });
    }

    if (act === 'get') {
      if (await limited('g', ipH)) return bad(429, 'too many requests from your network, try again later');
      let r = await load();
      if (!r) return bad(404, 'this paste does not exist or has ended');
      const mine = L.HEX_RE.test(String(b.key || '')) && same(sha('k|' + b.key), r.h);
      if (r.hid && !mine) return bad(410, 'this paste was hidden after reports', { hidden: true });
      if (r.d && !mine && !same(b.kc, r.kc)) return bad(403, 'this is a private paste: the link needs its key, the part after #', { needKey: true });
      if (mine) {
        const [n] = await redis([['GET', K(id) + ':n']]);
        return res.status(200).json({ p: Object.assign(pub(id, r), { mine: true, views: Number(n) || 0, hidden: !!r.hid }) });
      }
      if (r.b) {
        if (b.open !== true) return res.status(200).json(meta(id, r));
        r = unpack((await redis([['GETDEL', K(id)]]))[0]);               // read and delete in one step: only one person can win
        if (!r) return bad(404, 'someone already opened this paste, so it is gone');
        await forget(id, r);
        return res.status(200).json({ p: pub(id, r), burnt: true });
      }
      await redis([['INCR', K(id) + ':n'], ['EXPIREAT', K(id) + ':n', Math.ceil(r.e / 1000)]]);
      return res.status(200).json({ p: pub(id, r) });
    }

    if (act === 'del') {
      if (await limited('w', ipH)) return bad(429, 'too many requests, try again later');
      const r = await load(); if (!r) return bad(404, 'this paste does not exist or has ended');
      if (!L.HEX_RE.test(String(b.key || '')) || !same(sha('k|' + b.key), r.h)) return bad(403, 'only the person who made this paste can delete it');
      await forget(id, r);
      return res.status(200).json({ ok: true });
    }

    if (act === 'report') {
      if (b.hp) return res.status(200).json({ ok: true });
      if (!L.HEX_RE.test(String(b.vid || ''))) return bad(400, 'bad browser id');
      if (!REASONS.includes(b.r)) return bad(400, 'pick a reason');
      if (await limited('r', ipH)) return bad(429, 'too many reports from your network, try again later');
      const r = await load(); if (!r) return bad(404, 'this paste does not exist or has ended');
      if (r.d && !same(b.kc, r.kc)) return bad(403, 'open the paste first');
      const ex = Math.ceil(r.e / 1000), bid = sha('pv|' + b.vid).slice(0, 32);
      const [first] = await redis([['HSETNX', K(id) + ':r', bid, b.r]]);
      if (first !== 1) return res.status(200).json({ ok: true, again: true, hidden: !!r.hid });
      const out = await redis([['HINCRBY', K(id) + ':rip', ipH, 1], ['HLEN', K(id) + ':rip'], ['ZINCRBY', 'paste:reported', 1, id], ['EXPIREAT', K(id) + ':r', ex], ['EXPIREAT', K(id) + ':rip', ex]]);
      if (!r.hid && out[1] >= REPORT_HIDE) { r.hid = now; await redis([['SET', K(id), pack(r), 'EXAT', ex, 'XX']]); }
      return res.status(200).json({ ok: true, hidden: !!r.hid });
    }
    return bad(400, 'bad request');
  } catch (e) {
    return bad(502, 'the paste storage did not answer, try again');
  }
};
module.exports._t = { LIM, NET_DAY, REPORT_HIDE };
