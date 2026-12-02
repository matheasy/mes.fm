// Aggregator for mes.fm/signals (MES Market Signals). Informational only, never advice.
//
// GET /api/signals -> { v:1, generated, ms, sources: { <name>: { ok, data | error, ms } } }
//
// Fetches every source in parallel, each with its own timeout and try/catch, so one slow or broken publisher only blanks its own card.
// Keyless public sources only (nothing secret to leak). The client sends no input: the query string is ignored.
// Parsing / scoring lives in _signals-lib.js = a byte-identical copy of tool_apps_src/signals/lib.js (the page uses the same code).
// Edge-cached: s-maxage=300, stale-while-revalidate=3600. Endpoints verified 2026-10-24 (see CLAUDE.md, "MES Market Signals").
//
//   fng      api.alternative.me/fng            Crypto Fear & Greed, 400 days
//   coins    api.coingecko.com coins/markets   BTC ETH HIVE XRP SOL + 7-day sparkline
//   global   api.coingecko.com global          total crypto market cap, BTC / ETH dominance
//   stables  api.coingecko.com (stablecoins)   top 20 stablecoins' market cap
//   halving  mempool.space                     tip height + recent average block time
//   markets  Yahoo Finance v8 chart (keyless, unofficial), FRED fallback (S&P 500, Nasdaq, Dow, oil, dollar; gold has no FRED fallback)
//   stockfg  FRED SP500 + VIXCLS + BAMLH0A0HYM2  MES's own stock fear & greed composite (method in the lib)
//   rates    FRED DFF DFEDTARU DFEDTARL DGS2 DGS10
//   curve    FRED T10Y2Y (monthly average since 1976) + USREC
//   cpi      FRED CPIAUCSL -> year-over-year
//   nowcast  Cleveland Fed Inflation Nowcasting nowcast_year.json (daily CPI / core CPI / PCE / core PCE estimates + actuals), cached 3 h
//   boc      Bank of Canada Valet V39079       ecb  data-api.ecb.europa.eu DFR      boe  Bank of England IADB IUDBEDR
//   fed      federalreserve.gov press_monetary.xml
//   poly     gamma-api.polymarket.com /events (economy, fed, crypto, politics)
//   kalshi   api.elections.kalshi.com /trade-api/v2/events (KXFED, KXCPIYOY, KXRECSSNBER)
//   news     CoinDesk + Cointelegraph   mnews  CNBC Markets, MarketWatch, BBC Business   wnews  BBC World, Al Jazeera, NPR, Guardian, DW
//            (all RSS, list in lib NEWS_FEEDS: titles, links, the feed's one-line summary and a thumbnail from the publisher's own image host)
//   geo      gamma-api.polymarket.com /events (geopolitics, middle-east, ukraine, china tags), conflict questions only
//   geok     Kalshi KXHORMUZNORM (Strait of Hormuz)
//   perps    api.hyperliquid.xyz/info metaAndAssetCtxs (POST, keyless): funding, open interest, volume of a few perps
//   etf      bitcoin-data.com/v1/etf-flow-btc (BGeometrics, keyless, daily US spot Bitcoin ETF net flows in BTC; 15 requests a day per
//            address, so the answer is kept in Upstash for 4 h) x Yahoo BTC-USD daily closes for the dollar amount  (verified 2026-11-16)
//   cot      publicreporting.cftc.gov 6dca-aqww (CFTC legacy Commitments of Traders, Socrata, keyless): MES Smart / Dumb Money, cached 6 h
const L = require('./_signals-lib.js');

const UA = 'mes.fm-signals/1.0 (+https://mes.fm/signals)';
async function get(url, ms, kind, headers, body) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 7000);
  try {
    const r = await fetch(url, { method: body ? 'POST' : 'GET', body: body || undefined, signal: ctl.signal, redirect: 'follow', headers: Object.assign({ 'user-agent': UA, accept: kind === 'json' ? 'application/json' : '*/*' }, headers || {}) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return kind === 'json' ? await r.json() : await r.text();
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'timed out' : String(e.message || e).slice(0, 120));
  } finally { clearTimeout(t); }
}
const json = (u, ms, h, body) => get(u, ms, 'json', h, body), text = (u, ms) => get(u, ms, 'text');
const daysAgo = (n) => L.ymd(Date.now() - n * 864e5);
// FRED fredgraph.csv is keyless; one series per request (several ids at once come back as a zip)
const fredCache = {};
function fred(id, since, extra) { const k = id + since + (extra || ''); return fredCache[k] || (fredCache[k] = text('https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + id + '&cosd=' + since + (extra || ''), 9000).then(L.parseFredCsv)); }
const YAHOO = { spx: ['^GSPC', 'S&P 500', 'SP500'], nasdaq: ['^IXIC', 'Nasdaq Composite', 'NASDAQCOM'], dow: ['^DJI', 'Dow Jones', 'DJIA'], gold: ['GC=F', 'Gold (oz)', null], oil: ['CL=F', 'Oil (WTI barrel)', 'DCOILWTICO'], dxy: ['DX-Y.NYB', 'US Dollar Index', null] };
// Yahoo first (same-day prices), FRED when Yahoo refuses (it is unofficial and sometimes blocks cloud addresses)
// one News-tab section: every feed of L.NEWS_FEEDS with that sec, in parallel; titles, links, one-line summaries and thumbnails only
// og:image of an article page (feeds with `og`): reads at most ~350 KB of the page, 4 s, never fatal; kept per link while the
// function instance is warm, so a refresh only reads pages of new headlines.
const ogCache = new Map();
async function ogImage(link, f) {
  if (!L.ogOk(link, f)) return null;
  if (ogCache.has(link)) return ogCache.get(link);
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
  let img = null;
  try {
    const r = await fetch(link, { signal: ctl.signal, redirect: 'follow', headers: { 'user-agent': UA, accept: 'text/html' } });
    if (r.ok && L.ogOk(r.url || link, f)) {
      const rd = r.body.getReader(), dec = new TextDecoder();
      let html = '';
      while (html.length < 350000) {
        const { done, value } = await rd.read();
        if (done) break;
        html += dec.decode(value, { stream: true });
        if (/<\/head>/i.test(html)) break;
      }
      try { ctl.abort(); } catch (e) {}
      img = L.ogImage(html, f.img);
    }
  } catch (e) { img = null; } finally { clearTimeout(t); }
  if (ogCache.size > 600) ogCache.clear();
  ogCache.set(link, img);
  return img;
}
async function feedItems(f) {
  const items = L.parseRss(await text(f.url, 7000), 12, { sum: true, imgHosts: f.img });
  if (f.og) await Promise.all(items.slice(0, 10).map(async (i) => { if (!i.img) { const im = await ogImage(i.link, f); if (im) i.img = im; } }));
  return items.map((i) => Object.assign({ src: f.name, sid: f.id }, i));
}
async function feeds(sec) {
  const list = L.NEWS_FEEDS.filter((f) => f.sec === sec);
  const got = await Promise.allSettled(list.map(feedItems));
  const errs = []; got.forEach((g, i) => { if (g.status !== 'fulfilled') errs.push(list[i].name + ': ' + g.reason.message); });
  const items = L.mergeNews(got.map((g) => (g.status === 'fulfilled' ? g.value : [])), 12);
  if (!items.length) throw new Error(errs.join('; ') || 'no feed answered');
  return errs.length ? { items, missing: errs } : { items };
}
async function quote(k) {
  const y = YAHOO[k];
  try { const q = L.parseYahoo(await json('https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(y[0]) + '?range=3mo&interval=1d', 6000, { 'user-agent': 'Mozilla/5.0 (compatible; mes.fm-signals/1.0)' })); q.name = y[1]; return q; }
  catch (e) { if (!y[2]) throw e; const q = L.quoteFromFred(await fred(y[2], daysAgo(120))); q.name = y[1]; q.note = 'Yahoo did not answer; FRED closing price (about a day behind)'; return q; }
}

// Upstash cache for sources that are rate-limited or change slowly (same env vars as api/fav.js). Without Upstash it just fetches.
// Keeps the last good answer 14 days; when the source fails the old answer is returned with stale: <ISO time>.
const memo = {};
async function kv(cmds) {
  const r = await fetch(process.env.UPSTASH_REDIS_REST_URL + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.UPSTASH_REDIS_REST_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('kv ' + r.status);
  return r.json();
}
async function cached(key, maxMs, fn) {
  const up = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN;
  let hit = memo[key] || null;
  if (!hit && up) { try { const r = await kv([['GET', key]]); if (r[0] && r[0].result) hit = JSON.parse(r[0].result); } catch (e) { hit = null; } }
  if (hit && Date.now() - hit.t < maxMs) { memo[key] = hit; return hit.d; }
  try {
    const d = await fn(), rec = { t: Date.now(), d };
    memo[key] = rec;
    if (up) await kv([['SET', key, JSON.stringify(rec), 'EX', 14 * 86400]]).catch(() => {});
    return d;
  } catch (e) {
    if (hit) return Object.assign({}, hit.d, { stale: new Date(hit.t).toISOString() });
    throw e;
  }
}
async function btcCloses() {
  try { return L.yahooCloses(await json('https://query1.finance.yahoo.com/v8/finance/chart/BTC-USD?range=5y&interval=1d', 8000, { 'user-agent': 'Mozilla/5.0 (compatible; mes.fm-signals/1.0)' })); }
  catch (e) { return null; }
}

const JOBS = {
  fng: async () => L.parseFng(await json('https://api.alternative.me/fng/?limit=400&format=json')),
  coins: async () => L.parseCoins(await json('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin,ethereum,hive,ripple,solana&sparkline=true&price_change_percentage=24h,7d')),
  global: async () => L.parseGlobal(await json('https://api.coingecko.com/api/v3/global')),
  stables: async () => L.parseStables(await json('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&category=stablecoins&order=market_cap_desc&per_page=20')),
  etf: () => cached('signals:etf', 4 * 3600e3, async () => {
    const [rows, px] = await Promise.all([json('https://bitcoin-data.com/v1/etf-flow-btc', 9000), btcCloses()]);
    const e = L.parseEtfFlows(rows, px);
    if (!px) e.note = 'Bitcoin prices did not load, so flows are shown in bitcoin only';
    return e;
  }),
  cot: () => cached('signals:cot', 6 * 3600e3, async () => {
    const since = daysAgo(6 * 366), codes = Object.keys(L.COT_MARKETS).map((c) => "'" + c + "'").join(',');
    const url = 'https://publicreporting.cftc.gov/resource/6dca-aqww.json?$select=report_date_as_yyyy_mm_dd,cftc_contract_market_code,open_interest_all,comm_positions_long_all,comm_positions_short_all,nonrept_positions_long_all,nonrept_positions_short_all' +
      '&$where=' + encodeURIComponent('cftc_contract_market_code in(' + codes + ") AND report_date_as_yyyy_mm_dd>'" + since + "'") + '&$order=report_date_as_yyyy_mm_dd&$limit=5000';
    return L.smartDumb(await json(url, 10000), 156, 260);
  }),
  perps: async () => L.parseHlPerps(await json('https://api.hyperliquid.xyz/info', 8000, { 'content-type': 'application/json' }, '{"type":"metaAndAssetCtxs"}')),
  halving: async () => {
    const [h, d] = await Promise.all([text('https://mempool.space/api/blocks/tip/height'), json('https://mempool.space/api/v1/difficulty-adjustment').catch(() => null)]);
    return L.halving(+h, d && d.timeAvg, Date.now());
  },
  markets: async () => {
    const keys = Object.keys(YAHOO), got = await Promise.allSettled(keys.map(quote)), out = {}, errs = [];
    got.forEach((g, i) => { if (g.status === 'fulfilled') out[keys[i]] = g.value; else errs.push(keys[i] + ': ' + g.reason.message); });
    if (!Object.keys(out).length) throw new Error(errs.join('; '));
    if (errs.length) out._missing = errs;
    return out;
  },
  stockfg: async () => {
    const since = daysAgo(1000), [sp, vix, hy] = await Promise.all([fred('SP500', since), fred('VIXCLS', since), fred('BAMLH0A0HYM2', since)]);
    // FRED's SP500 series only goes back one year since Nov 2026 (licence), the composite needs ~1.5 years: fill the older days from Yahoo's ^GSPC closes
    let spx = L.dropNull(sp);
    if (spx.length < 125 + 252 + 20) {
      try {
        const have = new Set(spx.map((p) => p[0])), y = L.yahooCloses(await json('https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?range=5y&interval=1d', 8000, { 'user-agent': 'Mozilla/5.0 (compatible; mes.fm-signals/1.0)' }));
        spx = y.filter((p) => !have.has(p[0])).concat(spx).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      } catch (e) { /* keep FRED only: stockFearGreed then says there is not enough history */ }
    }
    return L.stockFearGreed(spx, vix, hy, 260);
  },
  rates: async () => {
    const since = daysAgo(3 * 366), ids = ['DFF', 'DFEDTARU', 'DFEDTARL', 'DGS2', 'DGS10'], got = await Promise.all(ids.map((id) => fred(id, since).then(L.dropNull)));
    const s = {}; ids.forEach((id, i) => { s[id.toLowerCase()] = got[i]; });
    const two = {}; s.dgs2.forEach((p) => { two[p[0]] = p[1]; });
    s.spread = s.dgs10.filter((p) => two[p[0]] != null).map((p) => [p[0], L.round(p[1] - two[p[0]], 2)]);
    const latest = {}; Object.keys(s).forEach((k) => { latest[k] = L.last(s[k]); });
    const yearAgo = (k) => { const d = L.addDays(latest[k][0], -365), a = s[k].filter((p) => p[0] <= d); return a.length ? a[a.length - 1] : null; };
    return { latest, yearAgo: { dgs2: yearAgo('dgs2'), dgs10: yearAgo('dgs10'), dff: yearAgo('dff') }, target: L.policy(s.dfedtaru), lower: L.last(s.dfedtarl),
      dff: L.thin(s.dff, 400), dgs2: L.thin(s.dgs2, 400), dgs10: L.thin(s.dgs10, 400), spread: L.thin(s.spread, 400) };
  },
  curve: async () => {
    const [m, rec] = await Promise.all([fred('T10Y2Y', '1976-06-01', '&fq=Monthly&fam=avg'), fred('USREC', '1976-06-01')]);
    const mm = L.dropNull(m).map((p) => [p[0].slice(0, 7), p[1]]);
    return { m: mm, rec: L.recessions(rec), inv: L.belowZero(mm) };
  },
  // Cleveland Fed Inflation Nowcasting: one ~7.7 MB JSON (~360 KB gzipped) with every month since 2013, updated each business day
  // around 10 am Eastern; parsed down to the last 25 months (~6 KB) and kept in Upstash for 3 h
  nowcast: () => cached('signals:nowcast', 3 * 3600e3, async () => L.parseNowcast(JSON.parse(await text('https://www.clevelandfed.org/-/media/files/webcharts/inflationnowcasting/nowcast_year.json', 15000)), 25, 3)),
  cpi: async () => { const y = L.yoy(await fred('CPIAUCSL', daysAgo(6 * 366))); if (!y.length) throw new Error('no CPI'); return { yoy: y, latest: y[y.length - 1] }; },
  boc: async () => { const a = L.parseValet(await json('https://www.bankofcanada.ca/valet/observations/V39079/json?recent=400'), 'V39079'); const p = L.policy(a); p.hist = L.thin(a, 120); return p; },
  ecb: async () => L.policy(L.parseEcbCsv(await text('https://data-api.ecb.europa.eu/service/data/FM/B.U2.EUR.4F.KR.DFR.LEV?format=csvdata&lastNObservations=12'))),
  boe: async () => L.policy(L.parseBoeCsv(await text('https://www.bankofengland.co.uk/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&SeriesCodes=IUDBEDR&Datefrom=01/Jan/' + (new Date().getUTCFullYear() - 2) + '&Dateto=now&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N'))),
  fed: async () => { const it = L.parseRss(await text('https://www.federalreserve.gov/feeds/press_monetary.xml'), 12, { sum: true }); if (!it.length) throw new Error('empty feed'); return it; },
  poly: async () => {
    const cats = [['economy', 'Economy'], ['fed', 'Fed'], ['crypto', 'Crypto'], ['politics', 'Politics']];
    const got = await Promise.allSettled(cats.map((c) => json('https://gamma-api.polymarket.com/events?closed=false&active=true&tag_slug=' + c[0] + '&order=volume24hr&ascending=false&limit=8', 8000).then((j) => L.parsePolymarket(j, c[1]))));
    const seen = {}, out = [];
    got.forEach((g) => { if (g.status === 'fulfilled') g.value.forEach((e) => { if (!seen[e.id]) { seen[e.id] = 1; out.push(e); } }); });
    if (!out.length) throw new Error(got.map((g) => g.reason && g.reason.message).filter(Boolean).join('; ') || 'no markets');
    return out;
  },
  kalshi: async () => {
    const ser = [['KXFED', 'Fed'], ['KXCPIYOY', 'Economy'], ['KXRECSSNBER', 'Economy']];
    const got = await Promise.allSettled(ser.map((s) => json('https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=' + s[0] + '&status=open&with_nested_markets=true&limit=3', 8000).then((j) => L.parseKalshi(j, s[1]))));
    const out = []; got.forEach((g) => { if (g.status === 'fulfilled') out.push.apply(out, g.value); });
    if (!out.length) throw new Error(got.map((g) => g.reason && g.reason.message).filter(Boolean).join('; ') || 'no markets');
    return out;
  },
  news: () => feeds('crypto'),
  // headlines in the languages of the translated pages: { fa: [items], es: [...] }, 10 per language, newest first
  lnews: async () => {
    const list = L.LANG_FEEDS, got = await Promise.allSettled(list.map((f) => text(f.url, 7000).then((x) => L.parseRss(x, 10, { sum: true, imgHosts: f.img }).map((i) => Object.assign({ src: f.name, sid: f.id }, i)))));
    const out = {}, errs = [];
    got.forEach((g, i) => { const f = list[i]; if (g.status === 'fulfilled') (out[f.lang] = out[f.lang] || []).push(g.value); else errs.push(f.name + ': ' + g.reason.message); });
    Object.keys(out).forEach((k) => { out[k] = L.mergeNews(out[k], 10).slice(0, 12); });
    if (!Object.keys(out).length) throw new Error(errs.join('; ') || 'no feed answered');
    return out;
  },
  mnews: () => feeds('markets'),
  wnews: () => feeds('world'),
  // Geopolitics: Polymarket conflict markets (war, ceasefire, invasion, blockade ...) from four tags, filtered by L.isConflict, biggest first
  geo: async () => {
    const tags = ['geopolitics', 'middle-east', 'ukraine', 'china'];
    const got = await Promise.allSettled(tags.map((t) => json('https://gamma-api.polymarket.com/events?closed=false&active=true&tag_slug=' + t + '&order=volume24hr&ascending=false&limit=12', 8000).then((j) => L.parsePolymarket(j, 'Geopolitics', { dated: true }))));
    const out = L.geoMarkets(got.filter((g) => g.status === 'fulfilled').map((g) => g.value)).slice(0, 24);
    if (!out.length) throw new Error(got.map((g) => g.reason && g.reason.message).filter(Boolean).join('; ') || 'no markets');
    return out;
  },
  // Kalshi's geopolitics series that had open markets on 2026-10-25 (Strait of Hormuz back to normal)
  geok: async () => {
    const got = await Promise.allSettled(['KXHORMUZNORM'].map((s) => json('https://api.elections.kalshi.com/trade-api/v2/events?series_ticker=' + s + '&status=open&with_nested_markets=true&limit=3', 8000).then((j) => L.parseKalshi(j, 'Geopolitics'))));
    const out = L.geoMarkets(got.filter((g) => g.status === 'fulfilled').map((g) => g.value));
    if (!out.length) throw new Error(got.map((g) => g.reason && g.reason.message).filter(Boolean).join('; ') || 'no markets');
    return out;
  },
};

async function collect() {
  const t0 = Date.now(), names = Object.keys(JOBS), sources = {};
  await Promise.all(names.map(async (n) => {
    const t = Date.now();
    try { sources[n] = { ok: true, data: await JOBS[n](), ms: Date.now() - t }; }
    catch (e) { sources[n] = { ok: false, error: String(e && e.message || e).slice(0, 300), ms: Date.now() - t }; }
  }));
  for (const k in fredCache) delete fredCache[k];
  return { v: 1, generated: new Date().toISOString(), ms: Date.now() - t0, sources };
}

module.exports = async (req, res) => {
  try {
    const out = await collect(), okN = Object.values(out.sources).filter((s) => s.ok).length;
    res.setHeader('Cache-Control', okN ? 'public, s-maxage=300, stale-while-revalidate=3600' : 'no-store');
    res.status(okN ? 200 : 502).json(out);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'signals failed' });
  }
};
module.exports.collect = collect;
module.exports.JOBS = JOBS;
module.exports.clearCache = () => { for (const k in memo) delete memo[k]; };

// node mes.fm/api/signals.js --write  -> refreshes the page's sample data (mes.fm/signals/data/sample.json, used by ?mock=1 and local previews)
if (require.main === module && process.argv.includes('--write')) {
  collect().then((o) => {
    require('fs').writeFileSync(require('path').join(__dirname, '..', 'signals', 'data', 'sample.json'), JSON.stringify(o));
    Object.entries(o.sources).forEach(([k, s]) => console.log(k.padEnd(8), s.ok ? 'ok' : 'FAIL ' + s.error, s.ms + 'ms'));
  });
}
