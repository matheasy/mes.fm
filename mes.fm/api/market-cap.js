// Aggregator for mes.fm/market-cap (MES Market Cap). Informational only, not advice.
//
// GET /api/market-cap -> { v:1, generated, ms, sources: { <name>: { ok, data | error, ms } } }
//
// Every source runs in parallel with its own timeout and try/catch, so one broken publisher only blanks its own rows (the page then
// uses that part of the committed snapshot mes.fm/market-cap/data/sample.json and says so). Keyless sources only; the client sends
// no input (the query string is ignored). Parsing lives in _market-cap-lib.js = a byte-identical copy of tool_apps_src/market-cap/lib.js.
// Edge-cached: s-maxage=600, stale-while-revalidate=3600. Endpoints checked 2026-12-09.
//
//   stocks  Yahoo Finance "largest_market_cap" predefined screener (US listings incl. foreign ADRs / OTC lines), 250 rows, unofficial
//   aramco  Yahoo chart 2222.SR (Saudi Aramco is not in that US screener) x 242 bn shares, riyal at 3.75 per dollar
//   coins   CoinGecko /coins/markets, top 150 by market cap (free public tier, rate-limited per IP: the edge cache keeps calls low)
//   metals  Yahoo chart GC=F / SI=F (gold, silver futures) x estimated above-ground stock (lib M.METALS)
const L = require('./_market-cap-lib.js');

const UA = 'mes.fm-mcap/1.0 (+https://mes.fm/market-cap)';
const Y = 'https://query1.finance.yahoo.com/v8/finance/chart/';

async function json(url, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 9000);
  try {
    const r = await fetch(url, { signal: ctl.signal, redirect: 'follow', headers: { 'user-agent': UA, accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'timed out' : String(e.message || e).slice(0, 120));
  } finally { clearTimeout(t); }
}

const URLS = {
  stocks: () => 'https://query2.finance.yahoo.com/v1/finance/screener/predefined/saved?scrIds=largest_market_cap&count=250',
  aramco: () => Y + '2222.SR?range=5d&interval=1d',
  coins: () => 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=150&page=1&price_change_percentage=24h',
  gold: () => Y + 'GC%3DF?range=5d&interval=1d',
  silver: () => Y + 'SI%3DF?range=5d&interval=1d',
};

const JOBS = {
  stocks: async () => L.parseScreener(await json(URLS.stocks(), 12000)).slice(0, 220),
  aramco: async () => L.parseChart(await json(URLS.aramco())),
  coins: async () => L.parseCoins(await json(URLS.coins(), 12000)),
  metals: async () => {
    const [g, s] = await Promise.all([json(URLS.gold()).then(L.parseChart), json(URLS.silver()).then(L.parseChart)]);
    return { gold: g, silver: s };
  },
};

async function collect() {
  const t0 = Date.now(), sources = {};
  await Promise.all(Object.keys(JOBS).map(async (n) => {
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
    res.status(500).json({ error: 'market-cap failed' });
  }
};
module.exports.collect = collect;
module.exports.JOBS = JOBS;
module.exports.URLS = URLS;

if (require.main === module) {
  const fs = require('fs'), path = require('path');
  // node mes.fm/api/market-cap.js --write    -> refreshes mes.fm/market-cap/data/sample.json (local previews + fallback per source)
  if (process.argv.includes('--write')) {
    collect().then((o) => {
      fs.writeFileSync(path.join(__dirname, '..', 'market-cap', 'data', 'sample.json'), JSON.stringify(o));
      Object.entries(o.sources).forEach(([k, s]) => console.log(k.padEnd(8), s.ok ? 'ok' : 'FAIL ' + s.error, s.ms + 'ms'));
    });
  }
  // node mes.fm/api/market-cap.js --fixtures -> records raw answers into tool_apps_src/market-cap/fixtures/ (trimmed)
  if (process.argv.includes('--fixtures')) {
    const dir = path.join(__dirname, '..', '..', 'tool_apps_src', 'market-cap', 'fixtures');
    fs.mkdirSync(dir, { recursive: true });
    (async () => {
      for (const k of Object.keys(URLS)) {
        let j = await json(URLS[k](), 15000);
        if (k === 'stocks') j.finance.result[0].quotes = j.finance.result[0].quotes.slice(0, 60).map((q) => ({ symbol: q.symbol, longName: q.longName, shortName: q.shortName, quoteType: q.quoteType, marketCap: q.marketCap, regularMarketPrice: q.regularMarketPrice, regularMarketChangePercent: q.regularMarketChangePercent, exchange: q.exchange, fullExchangeName: q.fullExchangeName, sharesOutstanding: q.sharesOutstanding }));
        if (k === 'coins') j = j.slice(0, 40).map((c) => ({ id: c.id, symbol: c.symbol, name: c.name, current_price: c.current_price, market_cap: c.market_cap, price_change_percentage_24h: c.price_change_percentage_24h, circulating_supply: c.circulating_supply }));
        fs.writeFileSync(path.join(dir, k + '.json'), JSON.stringify(j));
        console.log('ok', k);
      }
    })().catch((e) => { console.error(e); process.exit(1); });
  }
}
