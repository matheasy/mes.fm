// Ad-free status for mes.fm/premium, read straight from the Hive blockchain (no accounts, nothing stored here).
//
// GET ?u=<hive username>  ->  { user, adFree, until, untilMs, how, months, lastPayment, subscription, checked }
//
// A person is ad-free while the HBD they sent to @mes covers today: every transfer (or recurrent-transfer execution) of at
// least 1.000 HBD from that account to @mes buys floor(amount) months of 31 days, stacked from the later of the payment
// time and the end of the time already paid for. An active recurrent transfer to @mes of >= 1 HBD per 720 hours (Keychain's
// "Subscribe 1 HBD / month") also counts until its next execution + 3 days of grace, so a monthly subscription never shows
// ads for the few hours around a renewal. Sources (with node fallbacks): condenser_api.get_account_history of the user,
// filtered to transfer / recurrent_transfer / fill_recurrent_transfer ops (up to 4 pages of 1,000, 400 days back), and
// condenser_api.find_recurrent_transfers. Any HBD transfer counts, whatever its memo, so a person who forgot the memo is
// not penalised. On-chain payments are public: that is said on the page and in the privacy policy.
//
// The browser keeps the answer as localStorage "mes-adfree" ({user, until, ...}); the AdSense loaders, aside.js and
// bottom-ad.js read that, and site-search.js asks this endpoint again once a day. Edge-cached 60 s (+5 min stale), so a
// payment shows up within about a minute. Node tests: node tool_apps_src/premium-api-tests.js.

const NODES = ['https://api.hive.blog', 'https://api.deathwing.me', 'https://api.openhive.network', 'https://hive-api.arcange.eu'];
const TARGET = 'mes';
const MONTH_MS = 31 * 864e5;
const GRACE_MS = 3 * 864e5;
const LOOKBACK_MS = 400 * 864e5;
const NAME_RE = /^[a-z][a-z0-9-]{1,14}[a-z0-9](\.[a-z][a-z0-9-]{1,14}[a-z0-9])*$/;
// operation filters (get_account_history): low = transfer (2) | recurrent_transfer (49); high = fill_recurrent_transfer (83 - 64 = 19)
const FILTER_LOW = 4 + 562949953421312;
const FILTER_HIGH = 524288;

function validName(n) { return typeof n === 'string' && n.length >= 3 && n.length <= 16 && NAME_RE.test(n); }

// "1.000 HBD" or {amount:"1000", precision:3, nai:"@@000000013"} -> {n, sym}
function parseAmount(a) {
  if (a && typeof a === 'object' && a.amount != null) {
    const sym = a.nai === '@@000000013' ? 'HBD' : a.nai === '@@000000021' ? 'HIVE' : a.nai === '@@000000037' ? 'VESTS' : '?';
    return { n: Number(a.amount) / Math.pow(10, a.precision || 3), sym };
  }
  const m = String(a || '').trim().match(/^(\d+(?:\.\d+)?)\s+([A-Z]+)$/);
  return m ? { n: Number(m[1]), sym: m[2] === 'SBD' ? 'HBD' : m[2] } : { n: 0, sym: '?' };
}
const ts = (s) => Date.parse(/Z$/.test(s) ? s : s + 'Z');

// Pure: history entries ([index, {op:[name, data], timestamp}]) + recurrent transfers + now -> status
function computeAdFree({ user, history, recurrents, now }) {
  const pays = [];
  for (const h of history || []) {
    const e = Array.isArray(h) ? h[1] : h;
    if (!e || !Array.isArray(e.op)) continue;
    const [name, d] = e.op;
    if ((name !== 'transfer' && name !== 'fill_recurrent_transfer') || !d) continue;
    if (d.from !== user || d.to !== TARGET) continue;
    const a = parseAmount(d.amount);
    if (a.sym !== 'HBD' || a.n < 1) continue;
    const t = ts(e.timestamp);
    if (!isFinite(t) || t > now + 6e5) continue;
    pays.push({ t, n: a.n, kind: name === 'transfer' ? 'payment' : 'subscription', memo: String(d.memo || '').slice(0, 80) });
  }
  pays.sort((a, b) => a.t - b.t);
  let until = 0, months = 0, lastKind = null;
  for (const p of pays) {
    const m = Math.floor(p.n + 1e-9);
    until = Math.max(until, p.t) + m * MONTH_MS;
    months += m;
    lastKind = p.kind;
  }
  let sub = null;
  for (const r of recurrents || []) {
    if (!r || r.from !== user || r.to !== TARGET) continue;
    const a = parseAmount(r.amount);
    const hours = Number(r.recurrence) || 0;
    if (a.sym !== 'HBD' || a.n <= 0 || !hours) continue;
    const ok = a.n * 744 >= hours && (Number(r.remaining_executions) || 0) > 0 && (Number(r.consecutive_failures) || 0) === 0;
    const next = ts(r.trigger_date);
    const s = { amount: a.n.toFixed(3) + ' HBD', everyHours: hours, next: isFinite(next) ? new Date(next).toISOString() : null,
      remaining: Number(r.remaining_executions) || 0, failures: Number(r.consecutive_failures) || 0, counts: ok };
    if (!sub || ok) sub = s;
    if (ok && isFinite(next)) until = Math.max(until, next + GRACE_MS);
  }
  const adFree = until > now;
  const last = pays.length ? pays[pays.length - 1] : null;
  return {
    user, adFree, untilMs: until || 0, until: until ? new Date(until).toISOString() : null,
    how: !adFree ? null : sub && sub.counts ? 'subscription' : lastKind,
    months,
    lastPayment: last ? { at: new Date(last.t).toISOString(), amount: last.n.toFixed(3) + ' HBD', kind: last.kind } : null,
    subscription: sub,
    checked: new Date(now).toISOString(),
  };
}

async function rpc(method, params, fetchImpl) {
  const f = fetchImpl || fetch;
  let last;
  for (const node of NODES) {
    try {
      const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctl ? setTimeout(() => ctl.abort(), 6000) : null;
      const r = await f(node, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }), signal: ctl ? ctl.signal : undefined });
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j.error) throw new Error(j.error.message || 'rpc error');
      return j.result;
    } catch (e) { last = e; }
  }
  throw last || new Error('no node answered');
}

async function fetchHistory(user, now, fetchImpl) {
  const out = [];
  let start = -1;
  for (let page = 0; page < 4; page++) {
    const limit = start === -1 ? 1000 : Math.min(1000, start + 1);
    if (limit <= 0) break;
    const res = await rpc('condenser_api.get_account_history', [user, start, limit, FILTER_LOW, FILTER_HIGH], fetchImpl);
    if (!Array.isArray(res) || !res.length) break;
    out.push(...res);
    const oldest = res[0];
    if (res.length < limit) break;
    if (ts(oldest[1].timestamp) < now - LOOKBACK_MS) break;
    start = oldest[0] - 1;
    if (start < 0) break;
  }
  return out;
}

async function status(user, opt = {}) {
  const now = opt.now || Date.now();
  const [history, recurrents] = await Promise.all([
    fetchHistory(user, now, opt.fetch),
    rpc('condenser_api.find_recurrent_transfers', [user], opt.fetch).catch(() => []),
  ]);
  return computeAdFree({ user, history, recurrents, now });
}


// ---------------------------------------------------------------------------------------------------------------------
// XRP (2026-12-01): the same ad-free time can be paid in XRP to MES's XRP Ledger address. A browser gets its own random
// destination tag (9-10 digits, kept in localStorage "mes-adfree-xrp"); a payment to XRP_ADDR with that tag is that
// browser's payment. Its US-dollar value = XRP delivered x that UTC day's XRP/USD average (Kraken daily OHLC vwap, keyless;
// CoinGecko daily prices as the fallback), and every full 1 USD (with XRP_SLACK so a small price move after the quote
// doesn't cost a month) buys 31 days, stacked like HBD. Read from public rippled servers (account_tx, keyless), newest
// first, back 400 days. Only validated, tesSUCCESS Payments of native XRP (delivered_amount, so partial payments count
// only what arrived). GET ?xrp=<tag> (or ?u=xrp:<tag>, used by site-search.js's daily re-check) -> the status,
// GET ?xrprate=1 -> {address, usd, at, active} for the page's quote. The ledger is public: said on the page / privacy.
const XRP_ADDR = 'r3WLpCYgipXmpNQU1BgBqxGdEtDwrxdHXA';
const XRPL_NODES = ['https://xrplcluster.com', 'https://s1.ripple.com:51234', 'https://s2.ripple.com:51234'];
const RIPPLE_EPOCH = 946684800;
const TAG_MIN = 100000000, TAG_MAX = 4294967295;
const XRP_SLACK = 0.12;
const USD_PER_MONTH = 1;

function validTag(n) { const v = Number(n); return /^\d{9,10}$/.test(String(n)) && v >= TAG_MIN && v <= TAG_MAX; }
const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);

// Pure: account_tx entries (api v1 "tx" or v2 "tx_json") -> incoming tagged XRP payments [{t, tag, xrp, hash, from}], oldest first
function xrpPayments(txs, addr) {
  const out = [];
  for (const e of txs || []) {
    if (!e || e.validated === false) continue;
    const tx = e.tx || e.tx_json, meta = e.meta || e.metaData;
    if (!tx || !meta || typeof meta !== 'object') continue;
    if (tx.TransactionType !== 'Payment' || tx.Destination !== (addr || XRP_ADDR) || meta.TransactionResult !== 'tesSUCCESS') continue;
    const tag = tx.DestinationTag;
    if (tag == null || !validTag(String(tag))) continue;
    const del = meta.delivered_amount != null ? meta.delivered_amount : meta.DeliveredAmount;
    if (typeof del !== 'string' || !/^\d+$/.test(del)) continue; // native XRP only (an issued token is an object)
    const xrp = Number(del) / 1e6;
    if (!(xrp > 0)) continue;
    const t = (Number(tx.date) + RIPPLE_EPOCH) * 1000;
    if (!isFinite(t)) continue;
    out.push({ t, tag: Number(tag), xrp, hash: String(e.hash || tx.hash || ''), from: String(tx.Account || '') });
  }
  return out.sort((a, b) => a.t - b.t);
}

// Pure: rates = { 'YYYY-MM-DD': usd } -> the rate for time t (that day, else the closest earlier day up to 5 days back, else the newest)
function usdOn(rates, t) {
  if (!rates) return 0;
  for (let i = 0; i <= 5; i++) { const r = rates[dayKey(t - i * 864e5)]; if (r > 0) return r; }
  const keys = Object.keys(rates).sort();
  return keys.length ? rates[keys[keys.length - 1]] : 0;
}

function xrpMonths(usd) { return Math.floor(usd / USD_PER_MONTH + XRP_SLACK + 1e-9); }

// Pure: tag + payments (all tags) + daily rates -> status in the same shape as computeAdFree
function computeXrpAdFree({ tag, pays, rates, now }) {
  const mine = (pays || []).filter((p) => p.tag === Number(tag) && p.t <= now + 6e5).sort((a, b) => a.t - b.t);
  let until = 0, months = 0;
  const list = [];
  for (const p of mine) {
    const rate = usdOn(rates, p.t);
    const usd = Math.round(p.xrp * rate * 100) / 100;
    const m = xrpMonths(usd);
    if (m > 0) { until = Math.max(until, p.t) + m * MONTH_MS; months += m; }
    list.push({ at: new Date(p.t).toISOString(), xrp: p.xrp, usd, months: m, hash: p.hash });
  }
  const adFree = until > now;
  const last = list.length ? list[list.length - 1] : null;
  return {
    user: 'xrp:' + tag, tag: Number(tag), adFree, untilMs: until || 0, until: until ? new Date(until).toISOString() : null,
    how: adFree ? 'xrp' : null, months,
    lastPayment: last ? { at: last.at, amount: last.xrp + ' XRP', usd: last.usd, months: last.months, kind: 'xrp', hash: last.hash } : null,
    payments: list.slice(-20), subscription: null, checked: new Date(now).toISOString(),
  };
}

async function getJson(url, opt, fetchImpl, ms) {
  const f = fetchImpl || fetch;
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), ms || 7000) : null;
  try {
    const r = await f(url, Object.assign({}, opt || {}, { signal: ctl ? ctl.signal : undefined }));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { if (timer) clearTimeout(timer); }
}

async function xrplRpc(method, params, fetchImpl) {
  let last;
  for (const node of XRPL_NODES) {
    try {
      const j = await getJson(node, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ method, params: [params] }) }, fetchImpl);
      const r = j && j.result;
      if (!r) throw new Error('no result');
      if (r.status === 'error' && r.error !== 'actNotFound') throw new Error(r.error_message || r.error || 'xrpl error');
      return r;
    } catch (e) { last = e; }
  }
  throw last || new Error('no XRPL server answered');
}

const memo = { tx: null, txAt: 0, rates: null, ratesAt: 0, live: null, liveAt: 0 };

// All account_tx entries of XRP_ADDR, newest first, back to `since` (cached 30 s on a warm instance)
async function fetchXrpTx(fetchImpl, now) {
  now = now || Date.now();
  if (!fetchImpl && memo.tx && now - memo.txAt < 30e3) return memo.tx;
  const since = now - LOOKBACK_MS;
  const out = [];
  let marker;
  for (let page = 0; page < 10; page++) {
    const params = { account: XRP_ADDR, ledger_index_min: -1, ledger_index_max: -1, limit: 400, forward: false };
    if (marker) params.marker = marker;
    const r = await xrplRpc('account_tx', params, fetchImpl);
    if (r.error === 'actNotFound') break; // not activated yet: no payments can exist
    const list = r.transactions || [];
    out.push(...list);
    const oldest = list[list.length - 1];
    const tx = oldest && (oldest.tx || oldest.tx_json);
    if (!r.marker || !list.length || (tx && (Number(tx.date) + RIPPLE_EPOCH) * 1000 < since)) break;
    marker = r.marker;
  }
  if (!fetchImpl) { memo.tx = out; memo.txAt = now; }
  return out;
}

// Daily XRP/USD averages for the last ~400 days: { 'YYYY-MM-DD': usd } (cached 1 h)
async function xrpRates(fetchImpl, now) {
  now = now || Date.now();
  if (!fetchImpl && memo.rates && now - memo.ratesAt < 3600e3) return memo.rates;
  const rates = {};
  try {
    const since = Math.floor((now - 700 * 864e5) / 1000);
    const j = await getJson('https://api.kraken.com/0/public/OHLC?pair=XRPUSD&interval=1440&since=' + since, null, fetchImpl);
    const rows = j && j.result && (j.result.XXRPZUSD || j.result.XRPUSD || Object.values(j.result).find(Array.isArray));
    for (const row of rows || []) { const v = Number(row[5]) || Number(row[4]); if (v > 0) rates[dayKey(row[0] * 1000)] = v; }
  } catch (e) { /* fallback below */ }
  if (!Object.keys(rates).length) {
    const j = await getJson('https://api.coingecko.com/api/v3/coins/ripple/market_chart?vs_currency=usd&days=400&interval=daily', null, fetchImpl);
    for (const [ms, v] of (j && j.prices) || []) if (v > 0) rates[dayKey(ms)] = v;
  }
  if (!Object.keys(rates).length) throw new Error('no XRP price');
  if (!fetchImpl) { memo.rates = rates; memo.ratesAt = now; }
  return rates;
}

// Current XRP/USD (Kraken last trade, CoinGecko fallback) + whether the address exists on the ledger yet
async function xrpLive(fetchImpl) {
  const now = Date.now();
  if (!fetchImpl && memo.live && now - memo.liveAt < 120e3) return memo.live;
  let usd = 0;
  try {
    const j = await getJson('https://api.kraken.com/0/public/Ticker?pair=XRPUSD', null, fetchImpl);
    const t = j && j.result && Object.values(j.result)[0];
    usd = Number(t && t.c && t.c[0]) || 0;
  } catch (e) {}
  if (!(usd > 0)) {
    const j = await getJson('https://api.coingecko.com/api/v3/simple/price?ids=ripple&vs_currencies=usd', null, fetchImpl);
    usd = Number(j && j.ripple && j.ripple.usd) || 0;
  }
  if (!(usd > 0)) throw new Error('no XRP price');
  let active = null;
  try { const r = await xrplRpc('account_info', { account: XRP_ADDR, ledger_index: 'validated' }, fetchImpl); active = r.error !== 'actNotFound'; } catch (e) {}
  const out = { address: XRP_ADDR, usd, at: new Date(now).toISOString(), active, usdPerMonth: USD_PER_MONTH, slack: XRP_SLACK };
  if (!fetchImpl) { memo.live = out; memo.liveAt = now; }
  return out;
}

// Pure: price of `months` months in XRP at `usd` per XRP: 3% over the dollar price, rounded up to 0.01 XRP
function xrpQuote(months, usd) { return Math.ceil(months * USD_PER_MONTH * 1.03 / usd * 100) / 100; }

async function xrpStatus(tag, opt = {}) {
  const now = opt.now || Date.now();
  const txs = await fetchXrpTx(opt.fetch, now);
  const pays = xrpPayments(txs);
  const rates = pays.some((p) => p.tag === Number(tag)) ? await xrpRates(opt.fetch, now) : {};
  return computeXrpAdFree({ tag, pays, rates, now });
}

module.exports = async (req, res) => {
  const q = req.query || {};
  if (q.xrprate) {
    try { const out = await xrpLive(); res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=120, stale-while-revalidate=600'); res.status(200).json(out); }
    catch (e) { res.setHeader('Cache-Control', 'no-store'); res.status(502).json({ error: 'Could not read the XRP price. Try again in a minute.' }); }
    return;
  }
  const u = String(q.u || '').trim().replace(/^@/, '').toLowerCase();
  const xm = u.match(/^xrp:(\d+)$/);
  const tag = q.xrp != null ? String(q.xrp).trim() : xm ? xm[1] : null;
  if (tag != null) {
    if (!validTag(tag)) { res.setHeader('Cache-Control', 'no-store'); res.status(400).json({ error: 'bad destination tag' }); return; }
    try { const out = await xrpStatus(tag); res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=120'); res.status(200).json(out); }
    catch (e) { res.setHeader('Cache-Control', 'no-store'); res.status(502).json({ error: 'The XRP Ledger servers did not answer. Try again in a minute.' }); }
    return;
  }
  if (!validName(u)) { res.setHeader('Cache-Control', 'no-store'); res.status(400).json({ error: 'bad username' }); return; }
  try {
    const out = await status(u);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
    res.status(200).json(out);
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'The Hive nodes did not answer. Try again in a minute.' });
  }
};
module.exports.computeAdFree = computeAdFree;
module.exports.parseAmount = parseAmount;
module.exports.validName = validName;
module.exports.status = status;
module.exports.rpc = rpc; // used by api/earnings.js (MES Premium income on mes.fm/ads)
module.exports.FILTER_LOW = FILTER_LOW;
module.exports.FILTER_HIGH = FILTER_HIGH;
module.exports.XRP_ADDR = XRP_ADDR;
module.exports.validTag = validTag;
module.exports.xrpPayments = xrpPayments;
module.exports.usdOn = usdOn;
module.exports.xrpMonths = xrpMonths;
module.exports.xrpQuote = xrpQuote;
module.exports.computeXrpAdFree = computeXrpAdFree;
module.exports.fetchXrpTx = fetchXrpTx;
module.exports.xrpRates = xrpRates;
module.exports.xrpLive = xrpLive;
module.exports.xrpStatus = xrpStatus;
module.exports._resetXrpCache = () => { memo.tx = memo.rates = memo.live = null; memo.txAt = memo.ratesAt = memo.liveAt = 0; }; // tests
