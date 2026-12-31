// MES Quality Control (mes.fm/qc): what was checked on which page. Behind the middleware.js password like /edits; Claude uses it with curl -u.
//   GET                                                   -> { pages: { "/draw": { ck, cc, ask, skip, note, u } } }
//   GET ?views=1                                          -> { all: { "/draw": n }, d30: { ... } }   (page views of mes.fm, same numbers as /stats)
//   POST { op: "page", p, ck?, cc?, ask?, skip?, note? }  -> { pages: { p: rec } }   p = one address or a list; ck / cc: true = now, 0 = not checked
// The edits written on the page are normal items of /api/edits (list "qc", fields pg and pf), so the /edits queue holds them too.
// Rules in _qc-lib.js (copy of tool_apps_src/qc/lib.js). Stored as one Redis hash (qc:pages, field = address, value = JSON), no expiry.
const MOVED = require('./_moved.js');
const Q = require('./_qc-lib.js');
const { lastNDayKeys } = require('./_bucket-keys');

const KEY = 'qc:pages';
const ORIGINS = ['https://mes.fm', 'https://www.mes.fm'];

async function redis(commands) {
  const r = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  const out = await r.json();
  if (!Array.isArray(out) || out.some((x) => x && x.error)) throw new Error('redis refused');
  return out.map((x) => x.result);
}

function parse(flat) {
  const out = {};
  for (let i = 0; i + 1 < (flat || []).length; i += 2) {
    try { const v = JSON.parse(flat[i + 1]); if (v && Q.okPath(flat[i])) out[flat[i]] = v; } catch { /* skip */ }
  }
  return out;
}

const today = (flat) => (flat || []).map((x, i) => (i % 2 ? x : MOVED.shownMember(String(x))));   // pages that moved: today's address

// req = { method, views, body, origin, contentType }; run(commands) -> results
async function respond(req, run, now = Date.now()) {
  if (req.method === 'GET' && req.views) {
    const tmp = 'pageviews:tmp:qc:' + now + '-' + Math.random().toString(36).slice(2);
    const keys = lastNDayKeys(30, new Date(now)).map((k) => 'pageviews:leaderboard:daily:' + k);
    const r = await run([
      ['ZREVRANGE', 'pageviews:leaderboard', '0', '-1', 'WITHSCORES'],
      ['ZUNIONSTORE', tmp, String(keys.length), ...keys],
      ['ZREVRANGE', tmp, '0', '-1', 'WITHSCORES'],
      ['DEL', tmp],
    ]);
    return { status: 200, body: { all: Q.viewsOf(today(r[0]), 'mes.fm'), d30: Q.viewsOf(today(r[2]), 'mes.fm') } };
  }
  if (req.method === 'GET') return { status: 200, body: { pages: parse((await run([['HGETALL', KEY]]))[0]) } };
  if (req.method !== 'POST') return { status: 405, body: { error: 'GET or POST' } };
  // the password the browser remembers would otherwise let another site's form write here; no Origin = curl
  if (req.origin && !ORIGINS.includes(String(req.origin))) return { status: 403, body: { error: 'wrong origin' } };
  if (!/^application\/json/i.test(String(req.contentType || ''))) return { status: 415, body: { error: 'JSON only' } };
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { return { status: 400, body: { error: 'bad json' } }; } }
  const asked = (Array.isArray(body && body.p) ? body.p : [body && body.p]).filter(Q.okPath).slice(0, Q.MAX_BULK);
  const state = {};
  if (asked.length) {
    const old = (await run([['HMGET', KEY, ...asked]]))[0] || [];
    asked.forEach((p, i) => { try { if (old[i]) state[p] = JSON.parse(old[i]); } catch { /* start fresh */ } });
  }
  const out = Q.apply(state, body, now);
  if (out.put) await run([['HSET', KEY, ...Object.keys(out.put).flatMap((p) => [p, JSON.stringify(out.put[p])])]]);
  return { status: out.status, body: out.body };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  try {
    const out = await respond({ method: req.method, views: req.query && req.query.views === '1', body: req.body, origin: req.headers.origin, contentType: req.headers['content-type'] }, redis);
    res.status(out.status).json(out.body);
  } catch {
    res.status(502).json({ error: 'data unavailable' });
  }
};
module.exports.respond = respond;
