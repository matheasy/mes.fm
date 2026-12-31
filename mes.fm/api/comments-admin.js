// MES Comments moderation (owner only: middleware.js gates /api/comments-admin like /api/polls-admin). Used by mes.fm/comments.
// GET                         -> {comments:[full live comments, newest first, IP hash / key left out], hide:[archived ids hidden]}
// POST {act:"set", id, s}     s = "ok" | "held" | "spam" | "removed"   (ok also clears its reports)
// POST {act:"del", id}        deleted for good (its replies stay; they show as top-level comments)
// POST {act:"reply", page, p?, t}  -> {comment}   a comment by MES (badge on the site), shown at once
// POST {act:"arch", id, hide} hide / show one archived (old FastComments) comment on the site
const crypto = require('crypto');
const C = require('./_comments-lib.js');
const MOVED = require('./_moved.js');

const ID_ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
const ARCH_ID = /^[A-Za-z0-9_-]{6,20}$/;

async function redis(commands) {
  const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  if (!res.ok) throw new Error('redis ' + res.status);
  return res.json();
}
function newId() { const b = crypto.randomBytes(10); let s = ''; for (let i = 0; i < 10; i++) s += ID_ABC[b[i] % ID_ABC.length]; return s; }
function send(res, code, obj) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = typeof req.body === 'string' ? req.body : '';
  if (!raw) for await (const ch of req) { raw += ch; if (raw.length > 8000) throw new Error('too big'); }
  return JSON.parse(raw || '{}');
}
function strip(c) { const o = Object.assign({}, c); delete o.ih; delete o.k; o.pg = MOVED.shown(o.pg); return o; }   // pg = today's address

async function handler(req, res) {
  if (!process.env.UPSTASH_REDIS_REST_URL) return send(res, 503, { error: 'not set up' });
  try {
    if (req.method === 'GET') {
      const r = await redis([['ZRANGE', 'cmt:all', 0, -1], ['SMEMBERS', 'cmt:ah']]);
      const ids = ((r[0] && r[0].result) || []).slice(-5000);
      let comments = [];
      for (let i = 0; i < ids.length; i += 500) {
        const got = await redis([['MGET'].concat(ids.slice(i, i + 500).map((x) => 'cmt:c:' + x))]);
        (got[0].result || []).forEach((s) => { try { const c = JSON.parse(s); if (c) comments.push(strip(c)); } catch (e) {} });
      }
      comments.sort((a, b) => b.d - a.d);
      return send(res, 200, { comments, hide: (r[1] && r[1].result) || [] });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'GET or POST' });
    let b;
    try { b = await readBody(req); } catch (e) { return send(res, 400, { error: 'bad request' }); }
    const now = Date.now();
    if (b.act === 'arch') {
      if (!ARCH_ID.test(String(b.id || ''))) return send(res, 400, { error: 'bad id' });
      await redis([[b.hide ? 'SADD' : 'SREM', 'cmt:ah', String(b.id)]]);
      return send(res, 200, { ok: true });
    }
    if (b.act === 'reply') {
      const pg = MOVED.stored(C.norm(b.page));
      if (!C.validPath(pg)) return send(res, 400, { error: 'bad page' });
      const t = C.text(b.t, C.MAX_TEXT, true);
      if (!t || t.length < 2) return send(res, 400, { error: 'type a reply' });
      const p = b.p ? String(b.p) : '';
      if (p && !C.PARENT_RE.test(p)) return send(res, 400, { error: 'bad parent' });
      const c = { id: newId(), pg, n: 'MES', t, p, d: now, s: 'ok', r: 0, a: 1 };
      await redis([['SET', 'cmt:c:' + c.id, JSON.stringify(c)], ['ZADD', 'cmt:p:' + pg, now, c.id], ['ZADD', 'cmt:all', now, c.id]]);
      return send(res, 200, { comment: strip(c) });
    }
    const id = String(b.id || '');
    if (!C.ID_RE.test(id)) return send(res, 400, { error: 'bad id' });
    const g = await redis([['GET', 'cmt:c:' + id]]);
    let c = null;
    try { c = g[0].result ? JSON.parse(g[0].result) : null; } catch (e) {}
    if (!c) return send(res, 404, { error: 'not found' });
    if (b.act === 'del') {
      await redis([['DEL', 'cmt:c:' + id, 'cmt:rep:' + id], ['ZREM', 'cmt:p:' + c.pg, id], ['ZREM', 'cmt:all', id]]);
      return send(res, 200, { ok: true });
    }
    if (b.act === 'set') {
      if (!C.STATUSES.includes(b.s)) return send(res, 400, { error: 'bad status' });
      c.s = b.s;
      const cmds = [];
      if (b.s === 'ok') { c.r = 0; cmds.push(['DEL', 'cmt:rep:' + id]); }
      cmds.push(['SET', 'cmt:c:' + id, JSON.stringify(c)]);
      await redis(cmds);
      return send(res, 200, { comment: strip(c) });
    }
    return send(res, 400, { error: 'unknown act' });
  } catch (e) {
    return send(res, 500, { error: 'server error' });
  }
}
module.exports = handler;
