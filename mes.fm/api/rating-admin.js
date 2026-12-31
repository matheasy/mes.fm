// Owner-only view of the page ratings (behind the site password in middleware.js; /api/rating stays public).
// GET -> {min, pages:[{p, n, h:[1..5 counts], avg, b, last}], log:[{p, s, o, t}]}
//   pages = every rated page with its full star breakdown, also under the public MIN (the public API hides those);
//   last  = time of the page's newest rating (rt:recent); log = each vote since 2026-12-12 (rt:log, written by api/rating.js),
//           o = the stars that vote replaced (0 = a first vote). Votes before the log existed only show in the breakdown.
const { parseHash, bayes, MIN } = require('./rating.js')._test;

async function redis(commands) {
  const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  return res.json();
}
const MOVED = require('./_moved.js');
const r2 = (x) => Math.round(x * 100) / 100;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) { res.status(503).json({ error: 'not set up' }); return; }
  if (req.method !== 'GET') { res.status(405).json({ error: 'method not allowed' }); return; }
  try {
    const [mem, rec, lg] = await redis([['SMEMBERS', 'rt:pages'], ['ZRANGE', 'rt:recent', 0, -1, 'WITHSCORES'], ['LRANGE', 'rt:log', 0, 999]]);
    const paths = ((mem && mem.result) || []).slice(0, 3000);
    const got = paths.length ? await redis(paths.map((p) => ['HGETALL', 'rt:p:' + p])) : [];
    const last = {}, rr = (rec && rec.result) || [];
    for (let i = 0; i + 1 < rr.length; i += 2) last[rr[i]] = Number(rr[i + 1]) || 0;
    const pages = paths.map((p, i) => {
      const st = parseHash(got[i] && got[i].result);
      return { p: MOVED.shown(p), n: st.n, h: st.h, avg: st.n ? r2(st.s / st.n) : null, b: r2(bayes(st.n, st.s)), last: last[p] || 0 };
    }).filter((x) => x.n > 0).sort((a, b) => b.last - a.last || b.n - a.n);
    const log = ((lg && lg.result) || []).map((x) => { try { const v = JSON.parse(x); v.p = MOVED.shown(v.p); return v; } catch (e) { return null; } }).filter(Boolean);
    res.status(200).json({ min: MIN, pages, log });
  } catch (e) {
    res.status(500).json({ error: 'error' });
  }
};
