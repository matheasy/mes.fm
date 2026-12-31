// Owner-only: take one page's views out of the /stats numbers for a run of days
// (bot traffic that got counted before a filter existed, e.g. /zodiac Dec 2-3 2026).
// Behind the middleware.js password. POST JSON {site, path, from: "YYYY-MM-DD", to?: "YYYY-MM-DD", apply?: true}
// Without apply it only reports what it would remove.
//
// What it does, for every day from..to (to = today by default):
//   * reads the page's views in that day's bucket (leaderboard), its device x source split
//     (pagedevicesources) and its country split (pagecountries);
//   * removes the page from the daily buckets and subtracts the same numbers from the day's
//     device / source / country totals;
//   * does the same for every hourly bucket still kept (they live 26 h) inside the range;
//   * subtracts the daily sums from the all-time totals (leaderboard, device-totals, source-totals,
//     pagedevices, pagesources, pagedevicesources, country-totals, pagecountries).
// The whole page is taken out for those days (real visits included), so pick days the bot dominated.
const SITE = require('./_site.js');
const { dayKey, hourKey } = require('./_bucket-keys');

const DEVICES = ['desktop', 'mobile', 'tablet', 'tv', 'bot', 'unknown'];
const SOURCES = ['direct', 'internal', 'google', 'googleads', 'search', 'social', 'referral'];

async function pipe(commands) {
  const r = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(SITE.prefixCommands(commands)),
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error('redis: ' + JSON.stringify(j).slice(0, 200));
  return j.map((x) => {
    if (x.error) throw new Error('redis: ' + x.error);
    return x.result;
  });
}

async function scanAll(key, match) {
  const out = [];
  let cursor = '0';
  for (let i = 0; i < 50; i++) {
    const [res] = await pipe([['ZSCAN', key, cursor, 'MATCH', match, 'COUNT', '1000']]);
    cursor = String(res[0]);
    const arr = res[1];
    for (let k = 0; k < arr.length; k += 2) out.push([arr[k], Number(arr[k + 1])]);
    if (cursor === '0') break;
  }
  return out;
}

// one bucket ("daily:<day>" or "hourly:<hour>"): what the page has in it
async function readBucket(unit, k, member) {
  const lb = `pageviews:leaderboard:${unit}:${k}`;
  const pds = `pageviews:pagedevicesources:${unit}:${k}`;
  const pc = `pageviews:pagecountries:${unit}:${k}`;
  const combos = [];
  DEVICES.forEach((d) => SOURCES.forEach((s) => combos.push([d, s])));
  const [score, scores] = await pipe([
    ['ZSCORE', lb, member],
    ['ZMSCORE', pds, ...combos.map(([d, s]) => `${member}|${d}|${s}`)],
  ]);
  const ds = [];
  (scores || []).forEach((v, i) => {
    const n = v == null ? 0 : Number(v);
    if (n > 0) ds.push([combos[i][0], combos[i][1], n]);
  });
  const countries = (await scanAll(pc, `${member}|*`)).filter(([, n]) => n > 0).map(([m, n]) => [m.slice(member.length + 1), n]);
  return { unit, k, views: score == null ? 0 : Number(score), ds, countries };
}

function bucketCommands(b, member) {
  const c = [];
  const lb = `pageviews:leaderboard:${b.unit}:${b.k}`;
  if (b.views) c.push(['ZREM', lb, member]);
  const dev = {}, src = {};
  b.ds.forEach(([d, s, n]) => {
    dev[d] = (dev[d] || 0) + n;
    src[s] = (src[s] || 0) + n;
    c.push(['ZREM', `pageviews:pagedevicesources:${b.unit}:${b.k}`, `${member}|${d}|${s}`]);
  });
  Object.entries(dev).forEach(([d, n]) => c.push(['ZINCRBY', `pageviews:devicetotals:${b.unit}:${b.k}`, String(-n), d]));
  Object.entries(src).forEach(([s, n]) => c.push(['ZINCRBY', `pageviews:sourcetotals:${b.unit}:${b.k}`, String(-n), s]));
  b.countries.forEach(([cc, n]) => {
    c.push(['ZREM', `pageviews:pagecountries:${b.unit}:${b.k}`, `${member}|${cc}`]);
    c.push(['ZINCRBY', `pageviews:countrytotals:${b.unit}:${b.k}`, String(-n), cc]);
  });
  return c;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST {site, path, from, to?, apply?}' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const site = String(body.site || 'mes.fm');
  const path = require('./_moved.js').stored(String(body.path || ''));
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!/^\/[A-Za-z0-9\-_.~/%]{1,150}$/.test(path) || !re.test(body.from || '') || (body.to && !re.test(body.to))) {
    return res.status(400).json({ error: 'need path "/slug" and from "YYYY-MM-DD"' });
  }
  const today = dayKey(new Date());
  const to = body.to || today;
  const days = [];
  for (let t = Date.parse(body.from + 'T00:00:00Z'); dayKey(new Date(t)) <= to && days.length < 60; t += 86400000) days.push(dayKey(new Date(t)));
  if (!days.length) return res.status(400).json({ error: 'empty range' });
  const member = `${site}|${path}`;
  try {
    const daily = [];
    for (const d of days) daily.push(await readBucket('daily', d, member));
    const hourly = [];
    for (let i = 0; i < 27; i++) {
      const h = hourKey(new Date(Date.now() - i * 3600000));
      if (h.slice(0, 10) >= days[0] && h.slice(0, 10) <= to) hourly.push(await readBucket('hourly', h, member));
    }
    // all-time totals = the daily sums
    const tot = { views: 0, dev: {}, src: {}, ds: {}, cc: {} };
    daily.forEach((b) => {
      tot.views += b.views;
      b.ds.forEach(([d, s, n]) => {
        tot.dev[d] = (tot.dev[d] || 0) + n;
        tot.src[s] = (tot.src[s] || 0) + n;
        tot.ds[d + '|' + s] = (tot.ds[d + '|' + s] || 0) + n;
      });
      b.countries.forEach(([cc, n]) => { tot.cc[cc] = (tot.cc[cc] || 0) + n; });
    });
    const report = {
      member, days, apply: !!body.apply,
      daily: daily.map((b) => ({ day: b.k, views: b.views, split: b.ds.reduce((a, [d, s, n]) => { a[d + '|' + s] = n; return a; }, {}), countries: b.countries.length })),
      hourly: hourly.filter((b) => b.views).map((b) => ({ hour: b.k, views: b.views })),
      total: tot.views,
      byDevice: tot.dev, bySource: tot.src,
    };
    if (body.apply && tot.views) {
      const c = [];
      daily.concat(hourly).forEach((b) => c.push(...bucketCommands(b, member)));
      c.push(['ZINCRBY', 'pageviews:leaderboard', String(-tot.views), member]);
      Object.entries(tot.dev).forEach(([d, n]) => {
        c.push(['HINCRBY', 'pageviews:device-totals', d, String(-n)]);
        c.push(['ZINCRBY', 'pageviews:pagedevices', String(-n), `${member}|${d}`]);
      });
      Object.entries(tot.src).forEach(([s, n]) => {
        c.push(['HINCRBY', 'pageviews:source-totals', s, String(-n)]);
        c.push(['ZINCRBY', 'pageviews:pagesources', String(-n), `${member}|${s}`]);
      });
      Object.entries(tot.ds).forEach(([k, n]) => c.push(['ZINCRBY', 'pageviews:pagedevicesources', String(-n), `${member}|${k}`]));
      Object.entries(tot.cc).forEach(([cc, n]) => {
        c.push(['HINCRBY', 'pageviews:country-totals', cc, String(-n)]);
        c.push(['ZINCRBY', 'pageviews:pagecountries', String(-n), `${member}|${cc}`]);
      });
      for (let i = 0; i < c.length; i += 200) await pipe(c.slice(i, i + 200));
      report.commands = c.length;
    }
    return res.status(200).json(report);
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
};
