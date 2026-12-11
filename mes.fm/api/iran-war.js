// Aggregator for mes.fm/iran-war-tracker (MES Iran War Tracker). Neutral and informational: no forecasts of our own.
//
// GET /api/iran-war -> { v:1, generated, ms, sources: { <name>: { ok, data | error, ms } } }
// Every source runs in parallel with its own timeout and try/catch (one broken publisher only blanks its own card). Keyless public
// sources only; the client sends no input (the query string is ignored). Edge-cached: s-maxage=600, stale-while-revalidate=3600.
//
//   news     world RSS feeds (Signals' NEWS_FEEDS 'world' + IRAN_FEEDS below), headlines about this war only (MESIran.isWarNews)
//   lnews    Signals' LANG_FEEDS (BBC Persian, DW Farsi, BBC Arabic ...), same filter in each language, for the translated pages
//   official official RSS feeds (IRAN_OFFICIAL below) filtered the same way
//   poly     gamma-api.polymarket.com /events (middle-east, geopolitics, iran tags), questions about Iran / Hormuz / Israel only
//   kalshi   Kalshi KXHORMUZNORM (Strait of Hormuz back to normal)
//   prices   Yahoo Finance v8 chart, 2 years daily: Brent, WTI, US natural gas (Henry Hub), Dutch TTF gas, gold
//   hormuz   IMF PortWatch daily chokepoint transits (ArcGIS, keyless; credit "IMF PortWatch"): ships through the Strait of Hormuz per day
// Parsing lives in _signals-lib.js (RSS, Polymarket, Kalshi, Yahoo) and _iran-lib.js (filters, PortWatch) = byte-identical copies of
// tool_apps_src/signals/lib.js and tool_apps_src/iran-war-tracker/lib.js.
const L = require('./_signals-lib.js');
const I = require('./_iran-lib.js');

const UA = 'mes.fm-iran-war/1.0 (+https://mes.fm/iran-war-tracker)';
async function get(url, ms, kind, headers) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 7000);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: Object.assign({ 'user-agent': UA, accept: kind === 'json' ? 'application/json' : '*/*' }, headers || {}) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return kind === 'json' ? await r.json() : await r.text();
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'timed out' : String(e.message || e).slice(0, 120));
  } finally { clearTimeout(t); }
}
const json = (u, ms, h) => get(u, ms, 'json', h), text = (u, ms, h) => get(u, ms, 'text', h);

// extra news feeds checked for this page (keyless RSS); img = hosts their thumbnails may come from
const IRAN_FEEDS = [
  { id: 'unme', name: 'UN News (Middle East)', url: 'https://news.un.org/feed/subscribe/en/news/region/middle-east/feed/rss.xml', img: ['news.un.org', 'un.org'] },
  { id: 'toi', name: 'The Times of Israel', url: 'https://www.timesofisrael.com/feed/', img: ['timesofisrael.com'] },
  { id: 'irna', name: 'IRNA', url: 'https://en.irna.ir/rss', img: ['irna.ir'], strict: true },
  { id: 'tehrantimes', name: 'Tehran Times', url: 'https://www.tehrantimes.com/rss', img: ['tehrantimes.com'], strict: true },
];
// official sources (titles + links only)
const IRAN_OFFICIAL = [
  { id: 'iaea', name: 'IAEA', url: 'https://www.iaea.org/feeds/topnews' },
  { id: 'unsg', name: 'UN News (peace and security)', url: 'https://news.un.org/feed/subscribe/en/news/topic/peace-and-security/feed/rss.xml' },
  { id: 'wh', name: 'The White House', url: 'https://www.whitehouse.gov/news/feed/', strict: true },
];
const PRICES = [['brent', 'BZ=F', 'Brent crude (barrel)'], ['wti', 'CL=F', 'WTI crude (barrel)'], ['ng', 'NG=F', 'US natural gas (Henry Hub, MMBtu)'], ['ttf', 'TTF=F', 'Dutch TTF gas (MWh, €)'], ['gold', 'GC=F', 'Gold (oz)']];
const PORTWATCH = 'https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query?where=portname%3D%27Strait+of+Hormuz%27&outFields=date,n_total,n_tanker,n_container,n_dry_bulk,n_general_cargo,n_roro,capacity_tanker&orderByFields=date+DESC&resultRecordCount=1200&f=json';

async function feedList(list, lang, n) {
  const got = await Promise.allSettled(list.map((f) => text(f.url, 7000, { 'user-agent': 'Mozilla/5.0 (compatible; mes.fm-iran-war/1.0)' })
    .then((x) => L.parseRss(x, 40, { sum: true, imgHosts: f.img }).filter((i) => I.isWarNews(i.title, i.sum, lang, f.strict)).map((i) => Object.assign({ src: f.name, sid: f.id }, i)))));
  const errs = []; got.forEach((g, i) => { if (g.status !== 'fulfilled') errs.push(list[i].name + ': ' + g.reason.message); });
  const items = L.mergeNews(got.map((g) => (g.status === 'fulfilled' ? g.value : [])), n || 10);
  if (!items.length && errs.length === list.length) throw new Error(errs.join('; ') || 'no feed answered');
  return errs.length ? { items, missing: errs } : { items };
}

const JOBS = {
  news: () => feedList(L.NEWS_FEEDS.filter((f) => f.sec === 'world').concat(IRAN_FEEDS), null, 10),
  lnews: async () => {
    const list = L.LANG_FEEDS, got = await Promise.allSettled(list.map((f) => text(f.url, 7000).then((x) => L.parseRss(x, 40, { sum: true, imgHosts: f.img }).filter((i) => I.isWarNews(i.title, i.sum, f.lang)).map((i) => Object.assign({ src: f.name, sid: f.id }, i)))));
    const out = {}, errs = [];
    got.forEach((g, i) => { const f = list[i]; if (g.status === 'fulfilled') (out[f.lang] = out[f.lang] || []).push(g.value); else errs.push(f.name + ': ' + g.reason.message); });
    Object.keys(out).forEach((k) => { out[k] = L.mergeNews(out[k], 10).slice(0, 12); });
    if (!Object.keys(out).length) throw new Error(errs.join('; ') || 'no feed answered');
    return out;
  },
  official: () => feedList(IRAN_OFFICIAL, null, 10),
  poly: async () => {
    const tags = ['middle-east', 'geopolitics', 'iran'];
    const got = await Promise.allSettled(tags.map((t) => json('https://gamma-api.polymarket.com/events?closed=false&active=true&tag_slug=' + t + '&order=volume24hr&ascending=false&limit=20', 8000).then((j) => L.parsePolymarket(j, 'Geopolitics', { dated: true }))));
    const seen = {}, out = [];
    got.forEach((g) => { if (g.status === 'fulfilled') g.value.forEach((e) => { if (!seen[e.id] && I.isWarMarket(e.title + ' ' + (e.sub || ''))) { seen[e.id] = 1; out.push(e); } }); });
    if (!out.length && got.every((g) => g.status !== 'fulfilled')) throw new Error(got.map((g) => g.reason && g.reason.message).filter(Boolean).join('; '));
    return out.sort((a, b) => (b.vol || 0) - (a.vol || 0)).slice(0, 16);
  },
  kalshi: async () => {
    const j = await json('https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=KXHORMUZNORM&status=open&with_nested_markets=true&limit=3', 8000);
    return L.parseKalshi(j, 'Geopolitics');
  },
  prices: async () => {
    const got = await Promise.allSettled(PRICES.map((p) => json('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(p[1]) + '?range=2y&interval=1d', 7000, { 'user-agent': 'Mozilla/5.0 (compatible; mes.fm-iran-war/1.0)' })
      .then((j) => { const q = L.parseYahoo(j); return { k: p[0], name: p[2], price: q.price, chPct: q.chPct, date: q.date, spark: q.spark }; })));
    const out = got.filter((g) => g.status === 'fulfilled').map((g) => g.value);
    if (!out.length) throw new Error(got.map((g) => g.reason && g.reason.message).filter(Boolean).join('; ') || 'no prices');
    return out;
  },
  hormuz: async () => ({ rows: I.parsePortWatch(await json(PORTWATCH, 9000)) }),
};

async function collect() {
  const t0 = Date.now(), names = Object.keys(JOBS), sources = {};
  await Promise.all(names.map(async (n) => {
    const t = Date.now();
    try { sources[n] = { ok: true, data: await JOBS[n](), ms: Date.now() - t }; }
    catch (e) { sources[n] = { ok: false, error: String(e && e.message || e).slice(0, 300), ms: Date.now() - t }; }
  }));
  return { v: 1, generated: new Date().toISOString(), ms: Date.now() - t0, sources };
}

module.exports = async (req, res) => {
  try {
    const out = await collect(), okN = Object.values(out.sources).filter((s) => s.ok).length;
    res.setHeader('Cache-Control', okN ? 'public, s-maxage=600, stale-while-revalidate=3600' : 'no-store');
    res.status(okN ? 200 : 502).json(out);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'iran-war failed' });
  }
};
module.exports.collect = collect;
module.exports.JOBS = JOBS;
module.exports.IRAN_FEEDS = IRAN_FEEDS;
module.exports.IRAN_OFFICIAL = IRAN_OFFICIAL;
module.exports.PRICES = PRICES;

// node mes.fm/api/iran-war.js --write  -> refreshes mes.fm/iran-war-tracker/data/sample.json (local previews and ?mock=1); prints ok / FAIL per source
if (require.main === module && (process.argv.includes('--write') || process.argv.includes('--live'))) {
  collect().then((o) => {
    if (process.argv.includes('--write')) { const p = require('path'), fs = require('fs'), d = p.join(__dirname, '..', 'iran-war-tracker', 'data'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(p.join(d, 'sample.json'), JSON.stringify(o)); }
    Object.entries(o.sources).forEach(([k, s]) => console.log(k.padEnd(9), s.ok ? 'ok ' + JSON.stringify(s.data).length + 'B' + (s.data && s.data.missing ? ' (missing: ' + s.data.missing.join('; ') + ')' : '') : 'FAIL ' + s.error, s.ms + 'ms'));
  });
}
