// Chrome Web Store numbers of the MES browser extensions, for the "Browser extensions" section of mes.fm/installs and the
// "★ 5.0 · 30 users" badge next to the "Add to Brave / Chrome" buttons (main_js/ext-store.js). Keyless and with no input from
// the browser (the query string is ignored): the extensions are the listed ones in main_js/ext-store.json.
// Each store page (chromewebstore.google.com/detail/<slug>/<id>) is read server side; it carries the user count ("30 users"),
// the rating in its data blob ("<id>","<icon>","<name>",<rating|null>,<count|null>), the version and the "Updated" date.
// A failed page only marks that extension (its last known numbers are shown, flagged stale).
// History: one snapshot per UTC day in Upstash (ext:day:<YYYY-MM-DD> = {slug: {u, r, n, v}}, kept 800 days), so the page can show
// a users-per-day chart and "+N in 7 days". The finished answer is kept 6 h (ext:data) and the edge caches it 6 h.
// CLI: node mes.fm/api/ext-stats.js --live    (prints what the store pages say now)
//      node mes.fm/api/ext-stats.js --sample  (writes the made-up mes.fm/installs/data/ext-sample.json for the local preview)
const STORE = require('../main_js/ext-store.json');

const NAMES = {
  videospeed: 'MES Video Speed Controller', 'read-aloud': 'MES Read Aloud', 'dark-mode': 'MES Dark Mode', 'volume-booster': 'MES Volume Booster',
  'text-size': 'MES Text Size', archive: 'MES Archive', 'site-traffic': 'MES Site Rank', 'ai-helper': 'MES AI Helper',
};
const FRESH_MS = 6 * 3600e3;
const HISTORY_DAYS = 400;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function listed(store) {
  const out = [];
  Object.keys(store || {}).forEach((slug) => {
    const url = String(store[slug] || '');
    const m = /^https:\/\/chromewebstore\.google\.com\/detail\/[^/?#]+\/([a-p]{32})(?:[/?#]|$)/.exec(url);
    if (m) out.push({ slug, url, id: m[1], name: NAMES[slug] || slug });
  });
  return out;
}

const num = (s) => { const n = Number(String(s).replace(/,/g, '')); return isFinite(n) ? n : null; };

// Pull the numbers out of a store detail page. Every field is optional: null = not on the page (e.g. no ratings yet).
function parse(html, id) {
  html = String(html || '');
  if (!id || html.indexOf(id) < 0) return null;
  const out = { users: null, usersPlus: false, rating: null, ratings: null, version: null, updated: null, name: null };
  // "30 users" in one piece, or (since about 2026-12-10) number and word in neighbouring spans: <span>40</span><span>users</span>
  const u = />\s*([\d][\d,.]*)(\+?)(?:\s+|\s*<\/span>\s*<span[^>]*>\s*)users?\s*</.exec(html);
  if (u) { out.users = num(u[1]); out.usersPlus = u[2] === '+'; }
  const esc = id.replace(/[^a-p]/g, '');
  const b = new RegExp('"' + esc + '","[^"]*","((?:[^"\\\\]|\\\\.)*)",(null|[\\d.]+),(null|\\d+)').exec(html);
  if (b) {
    try { out.name = JSON.parse('"' + b[1] + '"'); } catch (e) { out.name = b[1]; }
    if (b[2] !== 'null') out.rating = Math.round(Number(b[2]) * 100) / 100;
    if (b[3] !== 'null') out.ratings = Number(b[3]);
    if (!out.ratings) { out.ratings = 0; out.rating = null; }
  } else if (/>\s*No ratings\s*</.test(html)) out.ratings = 0;
  const v = />\s*Version\s*<\/div>\s*<div[^>]*>\s*([^<\s][^<]*?)\s*</.exec(html);
  if (v) out.version = v[1];
  const d = />\s*Updated\s*<\/div>\s*<div[^>]*>\s*([^<]+?)\s*</.exec(html);
  if (d) { const t = Date.parse(d[1] + ' UTC'); out.updated = isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null; }
  if (out.users == null && out.version == null && out.ratings == null) return null;
  return out;
}

const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
const addDays = (d, n) => dayOf(Date.parse(d + 'T00:00:00Z') + n * 86400e3);

// Daily history for one extension: [[date, users, ratings, rating]] oldest first, from the day snapshots.
function historyOf(days, slug) {
  return Object.keys(days).sort().filter((d) => days[d] && days[d][slug]).map((d) => {
    const x = days[d][slug];
    return [d, x.u == null ? null : x.u, x.n == null ? null : x.n, x.r == null ? null : x.r];
  });
}

// Users gained over the last `span` days: compared with the newest snapshot at least `span` days old,
// else with the oldest one (then `since` says from when).
function change(h, today, span) {
  const withU = h.filter((x) => x[1] != null);
  if (withU.length < 2) return null;
  const now = withU[withU.length - 1];
  const cut = addDays(today, -span);
  let base = null;
  for (let i = withU.length - 2; i >= 0; i--) if (withU[i][0] <= cut) { base = withU[i]; break; }
  const full = !!base;
  if (!base) base = withU[0];
  if (base === now) return null;
  return { n: now[1] - base[1], since: base[0], full };
}

async function redis(commands) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  try {
    const r = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
    });
    if (!r.ok) return null;
    return r.json();
  } catch (e) { return null; }
}
const pj = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };

async function fetchPage(url, fetchFn) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await (fetchFn || fetch)(url + (url.indexOf('?') < 0 ? '?hl=en' : '&hl=en'), {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', Accept: 'text/html' }, signal: ctl.signal, redirect: 'follow',
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}

async function build(now, opts) {
  opts = opts || {};
  const exts = listed(opts.store || STORE);
  const today = dayOf(now);
  const dates = [];
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) dates.push(addDays(today, -i));
  const r = await redis([['MGET', ...dates.map((d) => 'ext:day:' + d)]]);
  const vals = (r && r[0] && r[0].result) || [];
  const days = {};
  dates.forEach((d, i) => { const v = pj(vals[i]); if (v) days[d] = v; });
  const last = {}, lastU = {};   // lastU = the newest day whose user count is known
  Object.keys(days).sort().forEach((d) => Object.keys(days[d]).forEach((s) => { last[s] = days[d][s]; if (days[d][s] && days[d][s].u != null) lastU[s] = [days[d][s].u, d]; }));

  const got = await Promise.all(exts.map(async (e) => {
    try {
      const p = parse(await fetchPage(e.url, opts.fetch), e.id);
      if (!p) throw new Error('numbers not found on the store page');
      return { e, p };
    } catch (err) { return { e, err: String(err && err.message || err) }; }
  }));

  const snap = Object.assign({}, days[today] || {});
  const out = got.map(({ e, p, err }) => {
    const x = { slug: e.slug, id: e.id, url: e.url, name: (p && p.name) || e.name, ok: !!p };
    if (p) {
      Object.assign(x, { users: p.users, usersPlus: p.usersPlus, rating: p.rating, ratings: p.ratings, version: p.version, updated: p.updated });
      snap[e.slug] = { u: p.users, n: p.ratings, r: p.rating, v: p.version };
    } else {
      x.error = err;
      const l = last[e.slug];
      if (l) Object.assign(x, { stale: true, users: l.u, ratings: l.n, rating: l.r, version: l.v });
    }
    // the store page answered but without a user count: show the last known one and say from which day
    if (x.users == null && lastU[e.slug]) Object.assign(x, { users: lastU[e.slug][0], usersDay: lastU[e.slug][1] });
    return x;
  });
  if (got.some((g) => g.p)) {
    days[today] = snap;
    await redis([['SET', 'ext:day:' + today, JSON.stringify(snap), 'EX', String(800 * 86400)]]);
  }
  out.forEach((x) => {
    x.h = historyOf(days, x.slug);
    x.d7 = change(x.h, today, 7);
    x.d30 = change(x.h, today, 30);
  });
  return { v: 1, generated: new Date(now).toISOString(), history: !!r, exts: out };
}

async function handler(req, res) {
  const now = Date.now();
  const send = (code, data, cache) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', cache);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.statusCode = code;
    res.end(JSON.stringify(data));
  };
  const cached = await redis([['GET', 'ext:data']]);
  const c = cached && cached[0] && pj(cached[0].result);
  if (c && now - Date.parse(c.generated) < FRESH_MS) return send(200, c, 'public, max-age=600, s-maxage=21600, stale-while-revalidate=86400');
  try {
    const data = await build(now);
    if (data.exts.some((x) => x.ok)) await redis([['SET', 'ext:data', JSON.stringify(data), 'EX', String(7 * 86400)]]);
    const anyBad = data.exts.some((x) => !x.ok);
    return send(200, data, anyBad ? 'public, max-age=300, s-maxage=1800' : 'public, max-age=600, s-maxage=21600, stale-while-revalidate=86400');
  } catch (e) {
    if (c) return send(200, c, 'public, max-age=300, s-maxage=1800');
    return send(502, { error: 'Could not read the Chrome Web Store' }, 'no-store');
  }
}

// Made-up numbers for the local preview (127.0.0.1 has no /api).
function sample(now) {
  const today = dayOf(now);
  const exts = listed(STORE).map((e, k) => {
    const start = addDays(today, -(k ? 16 : 14));
    const h = [];
    let u = k ? 1 : 4;
    for (let d = start; d <= today; d = addDays(d, 1)) { u += (k ? (d.charCodeAt(9) % 3 === 0 ? 1 : 0) : 1 + (d.charCodeAt(9) % 3)); h.push([d, u, k ? 0 : (d > addDays(today, -3) ? 1 : 0), k ? null : (d > addDays(today, -3) ? 5 : null)]); }
    const lastRow = h[h.length - 1];
    return {
      slug: e.slug, id: e.id, url: e.url, name: e.name, ok: true, users: lastRow[1], usersPlus: false, rating: lastRow[3], ratings: lastRow[2],
      version: k ? '1.1.1' : '1.12.0', updated: k ? addDays(today, -19) : addDays(today, -15), h, d7: change(h, today, 7), d30: change(h, today, 30),
    };
  });
  return { v: 1, generated: new Date(now).toISOString(), history: true, sample: true, exts };
}

module.exports = handler;
module.exports.listed = listed;
module.exports.parse = parse;
module.exports.historyOf = historyOf;
module.exports.change = change;
module.exports.build = build;
module.exports.sample = sample;

if (require.main === module) {
  if (process.argv.includes('--sample')) {
    const fs = require('fs'); const path = require('path');
    const f = path.join(__dirname, '..', 'installs', 'data', 'ext-sample.json');
    fs.writeFileSync(f, JSON.stringify(sample(Date.now())) + '\n');
    console.log('wrote', f);
  } else if (process.argv.includes('--live')) {
    build(Date.now()).then((d) => d.exts.forEach((x) => console.log(x.slug, x.ok ? 'ok' : 'FAIL ' + x.error, x.users, x.rating, x.ratings, x.version, x.updated)));
  }
}
