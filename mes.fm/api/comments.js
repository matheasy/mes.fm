// MES Comments (2026-12-06): mes.fm's own comments, replacing FastComments. Same Upstash Redis as api/poll.js.
// The site widget is main_js/mes-comments.js; the owner's moderation page is mes.fm/comments (api/comments-admin.js, behind the
// middleware.js password). Rules shared with that page: api/_comments-lib.js (= tool_apps_src/comments/lib.js).
//
// GET  ?page=/path            -> {comments:[{id,p,n,t,d,a?,e?}], hide:[archived ids the owner hid]}   (shown comments only)
// GET  ?page=/path&count=1    -> {n}  (shown comments; the Comments bar adds the archived ones itself)
// POST {act:"new", page, n, t, p?, k, ms, hp} -> {comment, held}  k = random 32-hex browser key (only its SHA-256 is stored;
//                                              it lets that browser edit / delete the comment for 15 minutes)
// POST {act:"edit", id, k, t, hive?}  /  {act:"del", id, k, hive?}
//      hive = {acct, day, sig} (optional, on "new" too): a Keychain posting-key signature of C.hiveMessage(acct, day), day = today or
//      yesterday (UTC). Checked against the account's posting keys (api/ai.js hiveVerify); the verdict is cached in cmt:hv:<hash> for 2 days.
//      A signed comment is stored with h = account and n = "@account" (shown with the Hive avatar), and its writer can edit / delete it
//      at any time with a fresh signature. Same rules otherwise (slurs, links held, rate limits).
// POST {act:"report", id, k}  -> {ok}      one report per network; REPORT_HOLD networks put the comment on hold
//
// No accounts: a name (optional) and the comment. Slurs are refused; anything with a link, an e-mail address, a phone number or a
// typical spam word is held until the owner looks (the writer sees it as "waiting for a look"). Limits per salted IP hash:
// 6 comments an hour, 25 a day, 60 reports an hour; the same text twice in a day is refused; >= 3 s on the page; honeypot hp.
//
// Redis: cmt:c:<id> = comment JSON, cmt:p:<page> ZSET of ids (score = ms), cmt:all ZSET of every id, cmt:ah SET of archived
// (old FastComments) comment ids the owner hid, cmt:rep:<id> SET of reporting IP hashes, cmt:rl:* rate-limit counters,
// cmt:dup:<hash> = same-text guard.
const crypto = require('crypto');
const C = require('./_comments-lib.js');
const MOVED = require('./_moved.js');   // a page that moved keeps its comments under its first name

const ORIGINS = /^https:\/\/(www\.)?mes\.fm$/;
const LIM = { h: 6, d: 25, r: 60 };
const ID_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
let PAGES = null;
try { PAGES = new Set(require('./_rating-pages.json').p); } catch (e) { PAGES = null; }
let ARCH = null;
try { ARCH = new Set(Object.keys(require('../main_js/comments-archive/index.json').p)); } catch (e) { ARCH = null; }

async function redis(commands) {
  const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  if (!res.ok) throw new Error('redis ' + res.status);
  return res.json();
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const salt = () => process.env.RATING_SALT || sha('mes-comments|' + process.env.UPSTASH_REDIS_REST_TOKEN);
function clientIp(req) { return String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim().slice(0, 64); }
function newId() { const b = crypto.randomBytes(10); let s = ''; for (let i = 0; i < 10; i++) s += ID_ABC[b[i] % ID_ABC.length]; return s; }
const knownPage = (p) => !PAGES || PAGES.has(p) || (ARCH && ARCH.has(p));
function send(res, code, obj, cache) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cache || 'no-store');
  res.end(JSON.stringify(obj));
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = typeof req.body === 'string' ? req.body : '';
  if (!raw) for await (const ch of req) { raw += ch; if (raw.length > 8000) throw new Error('too big'); }
  if (raw.length > 8000) throw new Error('too big');
  return JSON.parse(raw || '{}');
}
// overridable in tests: signature check + Hive RPC
const deps = {
  verify: (msg, sig, key) => require('./ai').hiveVerify(msg, sig, key),
  rpc: (m, p) => require('./premium').rpc(m, p),
};
async function hiveOk(h) {
  const ck = 'cmt:hv:' + sha(h.acct + '|' + h.day + '|' + h.sig).slice(0, 32);
  const r = await redis([['GET', ck]]);
  if (r[0] && r[0].result === '1') return true;
  let accts;
  try { accts = await deps.rpc('condenser_api.get_accounts', [[h.acct]]); } catch (e) { throw new Error('hive nodes'); }
  const a = Array.isArray(accts) && accts[0];
  if (!a || a.name !== h.acct || !a.posting) return false;
  const msg = C.hiveMessage(h.acct, h.day);
  const ok = (a.posting.key_auths || []).some((ka) => { try { return deps.verify(msg, h.sig, ka[0]); } catch (e) { return false; } });
  if (ok) await redis([['SET', ck, '1', 'EX', 172800]]);
  return ok;
}
/** null = no Hive part; {acct} = proved; {error, code} otherwise */
async function checkHive(b, now) {
  if (b.hive == null) return null;
  const h = C.cleanHive(b.hive, now);
  if (!h) return { error: 'the Hive sign-in has expired: sign in again', code: 401 };
  let ok;
  try { ok = await hiveOk(h); } catch (e) { return { error: 'could not reach Hive to check your sign-in; try again', code: 502 }; }
  return ok ? { acct: h.acct } : { error: 'Hive could not confirm the signature for @' + h.acct, code: 401 };
}

async function getComment(id) {
  const r = await redis([['GET', 'cmt:c:' + id]]);
  try { return r[0].result ? JSON.parse(r[0].result) : null; } catch (e) { return null; }
}

async function list(pg) {
  const r = await redis([['ZRANGE', 'cmt:p:' + pg, 0, -1], ['SMEMBERS', 'cmt:ah']]);
  const ids = (r[0] && r[0].result) || [];
  const hide = (r[1] && r[1].result) || [];
  let comments = [];
  if (ids.length) {
    const got = await redis([['MGET'].concat(ids.slice(-1000).map((i) => 'cmt:c:' + i))]);
    comments = (got[0].result || []).map((s) => { try { return JSON.parse(s); } catch (e) { return null; } })
      .filter((c) => c && c.s === 'ok').map(C.pub);
  }
  return { comments, hide };
}

async function handler(req, res) {
  if (!process.env.UPSTASH_REDIS_REST_URL) return send(res, 503, { error: 'not set up' });
  try {
    if (req.method === 'GET') {
      const url = new URL(req.url, 'https://mes.fm');
      const pg = C.norm(url.searchParams.get('page') || '');
      if (!C.validPath(pg)) return send(res, 400, { error: 'bad page' });
      const out = await list(MOVED.stored(pg));
      if (url.searchParams.get('count')) return send(res, 200, { n: out.comments.length }, 'public, s-maxage=30, stale-while-revalidate=300');
      return send(res, 200, out, 'public, s-maxage=5, stale-while-revalidate=60');
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST' });
    const origin = req.headers.origin || '';
    if (process.env.VERCEL_ENV === 'production' && !ORIGINS.test(origin)) return send(res, 403, { error: 'bad origin' });
    let b;
    try { b = await readBody(req); } catch (e) { return send(res, 400, { error: 'bad request' }); }
    if (!b || typeof b !== 'object') return send(res, 400, { error: 'bad request' });
    const ih = sha(salt() + '|' + clientIp(req)).slice(0, 24);
    const now = Date.now();

    if (b.act === 'new') {
      if (b.hp) return send(res, 200, { comment: null, held: true });   // honeypot: say nothing useful
      if (!C.KEY_RE.test(String(b.k || ''))) return send(res, 400, { error: 'bad key' });
      if (!(Number(b.ms) >= C.MIN_MS)) return send(res, 400, { error: 'please take a moment before posting' });
      const hv = await checkHive(b, now);
      if (hv && hv.error) return send(res, hv.code, { error: hv.error, resign: true });
      const v = C.cleanNew(hv ? Object.assign({}, b, { n: '' }) : b);
      if (v.error) return send(res, 400, { error: v.error });
      if (hv) v.c.n = '@' + hv.acct;
      if (!knownPage(MOVED.shown(v.c.pg))) return send(res, 400, { error: 'comments are not open on this page' });
      v.c.pg = MOVED.stored(v.c.pg);
      const hour = Math.floor(now / 3600000), day = Math.floor(now / 86400000);
      const dupKey = 'cmt:dup:' + sha(v.c.t.toLowerCase().replace(/\s+/g, ' ')).slice(0, 24);
      const lim = await redis([
        ['INCR', `cmt:rl:h:${hour}:${ih}`], ['EXPIRE', `cmt:rl:h:${hour}:${ih}`, 3700],
        ['INCR', `cmt:rl:d:${day}:${ih}`], ['EXPIRE', `cmt:rl:d:${day}:${ih}`, 90000],
        ['SET', dupKey, '1', 'NX', 'EX', 86400],
      ]);
      if (lim[0].result > LIM.h || lim[2].result > LIM.d) return send(res, 429, { error: 'too many comments for now; try again later' });
      if (lim[4].result !== 'OK') return send(res, 409, { error: 'that comment was already posted' });
      if (v.c.p && C.ID_RE.test(v.c.p)) {
        const par = await getComment(v.c.p);
        if (!par || par.pg !== v.c.pg) return send(res, 400, { error: 'the comment you are replying to is gone' });
      }
      const c = { id: newId(), pg: v.c.pg, n: v.c.n, t: v.c.t, p: v.c.p, d: now, s: v.look ? 'held' : 'ok', r: 0, ih, k: sha(String(b.k)) };
      if (hv) c.h = hv.acct;
      await redis([['SET', 'cmt:c:' + c.id, JSON.stringify(c)], ['ZADD', 'cmt:p:' + c.pg, now, c.id], ['ZADD', 'cmt:all', now, c.id]]);
      return send(res, 200, { comment: C.pub(c), held: c.s !== 'ok' });
    }

    if (b.act === 'edit' || b.act === 'del' || b.act === 'report') {
      const id = String(b.id || '');
      if (!C.ID_RE.test(id) || !C.KEY_RE.test(String(b.k || ''))) return send(res, 400, { error: 'bad request' });
      const c = await getComment(id);
      if (!c) return send(res, 404, { error: 'not found' });
      if (b.act === 'report') {
        const hour = Math.floor(now / 3600000);
        const r = await redis([['INCR', `cmt:rl:r:${hour}:${ih}`], ['EXPIRE', `cmt:rl:r:${hour}:${ih}`, 3700], ['SADD', 'cmt:rep:' + id, ih], ['SCARD', 'cmt:rep:' + id]]);
        if (r[0].result > LIM.r) return send(res, 429, { error: 'too many reports for now' });
        const n = r[3].result || 0;
        if (n !== c.r) {
          c.r = n;
          if (n >= C.REPORT_HOLD && c.s === 'ok' && !c.a) c.s = 'held';
          await redis([['SET', 'cmt:c:' + id, JSON.stringify(c)]]);
        }
        return send(res, 200, { ok: true });
      }
      let mayChange = c.k === sha(String(b.k)) && now - c.d <= C.EDIT_MS;
      if (!mayChange && c.h && b.hive != null) {
        const hv = await checkHive(b, now);
        if (hv && hv.error) return send(res, hv.code, { error: hv.error, resign: true });
        mayChange = !!(hv && hv.acct === c.h);
      }
      if (!mayChange) return send(res, 403, { error: 'this comment can no longer be changed here' });
      if (b.act === 'del') {
        await redis([['DEL', 'cmt:c:' + id, 'cmt:rep:' + id], ['ZREM', 'cmt:p:' + c.pg, id], ['ZREM', 'cmt:all', id]]);
        return send(res, 200, { ok: true });
      }
      const t = C.text(b.t, C.MAX_TEXT, true);
      if (!t || t.length < 2) return send(res, 400, { error: 'type a comment' });
      if (C.hasSlur(t)) return send(res, 400, { error: 'that comment has a word we do not allow' });
      c.t = t; c.e = now;
      if (C.needsLook(t, MOVED.shown(c.pg)) && c.s === 'ok') c.s = 'held';
      await redis([['SET', 'cmt:c:' + id, JSON.stringify(c)]]);
      return send(res, 200, { comment: C.pub(c), held: c.s !== 'ok' });
    }
    return send(res, 400, { error: 'unknown act' });
  } catch (e) {
    return send(res, 500, { error: 'server error' });
  }
}
module.exports = handler;
module.exports._t = { list, deps };
