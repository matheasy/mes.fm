// The forecast behind mes.fm/weather (and the MES Weather app) and mes.fm/moon.
//
// GET /api/weather?lat=49.25&lon=-123.1   (two decimals at most, about 1 km: the page rounds before it asks, anything finer is refused)
//   -> { v, lat, lon, tz, t: fetched ms, next: when to ask again ms, d: {up, alt, rows} (see _weather-lib.js COLS), pop?: [chance-of-rain blocks, see popAt() in _weather-lib.js], popsrc, al: [warnings], as: {nws|eccc|met: "ok"|"error"}, stale? }
//
// GET /api/weather?lat=..&lon=..&air=1  -> { v, air: {t, us, eu, pm25, pm10, o3, no2, from}, next } (mes.fm/moon): air quality only, from FMI's SILAM
//   model (_air-lib.js), kept an hour per 0.2-degree model cell (wx:q:<cell>).
// `past` = up to 26 hours that earlier forecasts said about the hours already gone (so /moon can still show today's 9 am and this morning's rain).
//
// Forecast: MET Norway locationforecast 2.0 (CC BY 4.0 / NLOD; allowed on a site with ads, unlike Open-Meteo's free API). Their terms: identify
// yourself, never repeat a request before its Expires time, use If-Modified-Since, under 20 requests a second in all, two to four decimals.
// So every answer is kept in Upstash (wx:f:<lat,lon>, same vars as api/fav.js) with its Expires / Last-Modified, whoever asked first.
// Warnings: US National Weather Service (public domain), Environment and Climate Change Canada GeoMet (their open licence), MET Norway MetAlerts;
// each asked only for places in its country's box, kept 5 minutes (wx:a:<lat,lon>). Elsewhere: none (the page says so).
// Nothing about the visitor is stored with a place; the only per-visitor thing is an hourly counter under a salted hash of the address.
const crypto = require('crypto');
const L = require('./_weather-lib.js');
const tzOf = require('./_tz-lookup.js');
const Q = require('./_air-lib.js');

const UA = 'mes.fm-weather/1.0 (+https://mes.fm/weather)';
const KEEP = 26 * 3600, AIR_FRESH = 3600e3, MIN_FRESH = 10 * 60e3, ALERT_FRESH = 5 * 60e3, PER_HOUR = 240;
const memo = new Map();
let blockedUntil = 0, airBlocked = 0;

async function redis(commands) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  try {
    const r = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
      method: 'POST', headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(commands),
    });
    if (!r.ok) return null;
    return (await r.json()).map((x) => x.result);
  } catch (e) { return null; }
}

async function get(url, ms, headers, as) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { headers: Object.assign({ 'user-agent': UA, accept: 'application/geo+json, application/json' }, headers), signal: ctl.signal }).then(async (r) => ({ status: r.status, h: r.headers, j: r.status === 200 || r.status === 203 ? await (as === 'text' ? r.text() : r.json()) : null })); }
  catch (e) { throw new Error(e.name === 'AbortError' ? 'timed out' : 'no answer'); }
  finally { clearTimeout(t); }
}

// hours that have gone by, from the forecasts kept before (hourly rows only, newest forecast wins)
function past(have, first, now) {
  if (!have || !have.d) return [];
  const by = new Map(); (have.past || []).concat(have.d.rows.filter((r) => r[13] != null)).forEach((r) => { if (r[0] < first && r[0] >= now / L.HR - 26) by.set(r[0], r); });
  return [...by.values()].sort((a, b) => a[0] - b[0]);
}

// the forecast, asked upstream only when the last one has expired
async function forecast(c, have, now) {
  if (have && now < have.exp) return have;
  if (blockedUntil > now) { if (have) return Object.assign({ stale: 'busy' }, have); throw new Error('busy'); }
  let r;
  try { r = await get(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${c.lat}&lon=${c.lon}`, 9000, have && have.lm ? { 'if-modified-since': have.lm } : {}); }
  catch (e) { if (have) return Object.assign({ stale: e.message }, have); throw e; }
  // a little randomness, as they ask, so that expiry times do not line up on the hour
  const exp = Math.max(now + MIN_FRESH, Date.parse(r.h.get('expires')) || 0) + Math.floor(Math.random() * 120e3);
  if (r.status === 304 && have) return Object.assign({}, have, { exp, chk: now, save: true });
  if (r.status === 429 || r.status === 403 || r.status >= 500) blockedUntil = now + (r.status >= 500 ? 60e3 : 300e3);
  if (!r.j) { if (have) return Object.assign({ stale: 'HTTP ' + r.status }, have); throw new Error('HTTP ' + r.status); }
  if (r.status === 203) console.warn('weather: MET Norway says this product version is deprecated');
  const d = L.slim(r.j);
  return { t: now, chk: now, exp, lm: r.h.get('last-modified') || null, d, past: past(have, d.rows[0][0], now), save: true };
}

const ASK = {
  nws: (c) => get(`https://api.weather.gov/alerts/active?point=${c.lat},${c.lon}`, 6000).then((r) => { if (r.status === 400 || r.status === 404) return []; if (!r.j) throw new Error('HTTP ' + r.status); return L.parseNws(r.j); }),
  eccc: (c) => get(`https://api.weather.gc.ca/collections/weather-alerts/items?f=json&limit=100&bbox=${(c.lon - 0.01).toFixed(2)},${(c.lat - 0.01).toFixed(2)},${(c.lon + 0.01).toFixed(2)},${(c.lat + 0.01).toFixed(2)}`, 7000).then((r) => { if (!r.j) throw new Error('HTTP ' + r.status); return L.parseEccc(r.j, c.lat, c.lon); }),
  met: (c) => get(`https://api.met.no/weatherapi/metalerts/2.0/current.json?lat=${c.lat}&lon=${c.lon}&lang=en`, 6000).then((r) => { if (!r.j) throw new Error('HTTP ' + r.status); return L.parseMet(r.j); }),
};
async function alerts(c, have, now) {
  const src = L.sources(c.lat, c.lon);
  if (!src.length) return { t: now, al: [], as: {} };
  if (have && now - have.t < ALERT_FRESH) return have;
  const out = { t: now, al: [], as: {}, save: true };
  await Promise.all(src.map((s) => ASK[s](c).then((a) => { out.as[s] = 'ok'; out.al.push(...a); }, () => {
    out.as[s] = 'error';   // keep what that service said last (up to an hour) rather than silently showing nothing
    if (have && now - have.t < 3600e3) out.al.push(...have.al.filter((a) => a.k === s));
  }).then(() => { out.al.forEach((a) => { if (!a.k) a.k = s; }); })));
  if (Object.values(out.as).every((x) => x === 'error')) { out.save = false; }
  return out;
}

// Chance of rain in % (MET Norway gives it for the Nordic countries only): US National Weather Service grid (public domain) or Environment and Climate
// Change Canada's city page forecast (their open licence). Kept an hour (wx:p:<lat,lon>); the grid address of a US place is kept with it. A failure
// never holds the forecast back: the percentages are then simply missing.
const POP_FRESH = 3600e3;
const offsetOf = (tz, ms) => { const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = +x.value; }); return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60e3) * 60e3) / 3600e3; };
const POP = {
  nws: async (c, have, tz, now) => {
    let grid = have && have.grid;
    if (!grid) { const r = await get(`https://api.weather.gov/points/${c.lat},${c.lon}`, 5000); if (r.status === 404) return { v: [] }; if (!r.j) throw new Error('HTTP ' + r.status); grid = String((r.j.properties || {}).forecastGridData || ''); if (!/^https:\/\/api\.weather\.gov\/gridpoints\//.test(grid)) return { v: [] }; }
    const g = await get(grid, 6000); if (!g.j) throw new Error('HTTP ' + g.status);
    return { grid, v: L.parsePopNws(g.j) };
  },
  eccc: async (c, have, tz, now) => {
    const r = await get(`https://api.weather.gc.ca/collections/citypageweather-realtime/items?f=json&limit=60&bbox=${(c.lon - 1).toFixed(2)},${(c.lat - 0.6).toFixed(2)},${(c.lon + 1).toFixed(2)},${(c.lat + 0.6).toFixed(2)}`, 7000);
    if (!r.j) throw new Error('HTTP ' + r.status);
    return { v: L.parsePopEccc(r.j, c.lat, c.lon, offsetOf(tz, now)) };
  },
};
async function chance(c, have, tz, now) {
  const src = L.popSource(c.lat, c.lon); if (!src.length) return null;
  if (have && now - have.chk < POP_FRESH) return have;
  let bad = false;
  for (const s of src) {
    try { const x = await POP[s](c, have, tz, now), h = now / L.HR; if (x.v.length) return { chk: now, src: s, grid: x.grid || null, v: x.v.filter((b) => b[0] + b[1] > h - 26), save: true }; } catch (e) { bad = true; }
  }
  if (bad && have && have.v.length && now - have.chk < 6 * 3600e3) return have;
  return { chk: bad ? now - POP_FRESH + 300e3 : now, src: null, grid: have && have.grid, v: [], save: true };   // nothing for this place, or ask again in five minutes
}

const visitor = (ip, now) => 'wx:ip:' + crypto.createHash('sha256').update((process.env.UPSTASH_REDIS_REST_TOKEN || 'x') + '|wx|' + (ip || '')).digest('hex').slice(0, 24) + ':' + new Date(now).toISOString().slice(0, 13);

async function air(c, ip) {
  const now = Date.now(), g = Q.cell(c.lat, c.lon), k = 'wx:q:' + g.key; let a = memo.get(k);
  const out = (x) => ({ status: 200, ttl: Math.max(60, Math.min(1800, Math.floor((x.chk + AIR_FRESH - now) / 1000))), body: { v: 1, air: x.a, next: Math.max(now + 300e3, x.chk + AIR_FRESH) } });
  if (a && now - a.chk < AIR_FRESH) return out(a);
  const who = visitor(ip, now), got = await redis([['GET', k], ['INCR', who], ['EXPIRE', who, 3700]]);
  if (got) {
    try { const x = JSON.parse(got[0]); if (x && (!a || x.chk > a.chk)) a = x; } catch (e) { /* ignore */ }
    if (a && now - a.chk < AIR_FRESH) { memo.set(k, a); return out(a); }
    if (+got[1] > PER_HOUR && !a) return { status: 429, body: { error: 'Too many places asked for in one hour. Try again a little later.' } };
  }
  try {
    if (airBlocked > now) throw new Error('busy');
    const r = await get(Q.url(g, now), 12000, { accept: 'text/csv, text/plain' }, 'text');
    if (r.status !== 200) { if (r.status !== 400 && r.status !== 404) airBlocked = now + 300e3; throw new Error('HTTP ' + r.status); }
    a = { chk: now, a: Q.summary(Q.parse(r.j)) };
  } catch (e) {
    if (e.message === 'timed out' || e.message === 'no answer') airBlocked = now + 60e3;
    if (a && now - a.a.t < 6 * 3600e3) return out(a);   // a few hours old is still a fair picture; older than that: say nothing
    return { status: 503, body: { error: 'The air quality service did not answer (' + String(e.message || e).slice(0, 60) + ').' } };
  }
  memo.set(k, a); while (memo.size > 400) memo.delete(memo.keys().next().value);
  await redis([['SET', k, JSON.stringify(a), 'EX', 6 * 3600]]);
  return out(a);
}

async function answer(q, ip) {
  const c = L.validCell(q && q.lat, q && q.lon);
  if (!c) return { status: 400, body: { error: 'Send lat and lon with two decimals at most, for example ?lat=49.25&lon=-123.1' } };
  if (q.air) return air(c, ip);
  const now = Date.now(), fk = 'wx:f:' + c.key, ak = 'wx:a:' + c.key, pk = 'wx:p:' + c.key;
  let tz = 'UTC'; try { tz = tzOf(c.lat, c.lon); } catch (e) { /* poles */ }
  let f = memo.get(fk), a = memo.get(ak), p = memo.get(pk);
  const old = !f || now >= f.exp, oldA = L.sources(c.lat, c.lon).length && (!a || now - a.t >= ALERT_FRESH);
  const oldP = L.popSource(c.lat, c.lon).length && (!p || now - p.chk >= POP_FRESH);
  if (old || oldA || oldP) {
    const who = visitor(ip, now);
    const got = await redis([['GET', fk], ['GET', ak], ['INCR', who], ['EXPIRE', who, 3700], ['GET', pk]]);
    if (got) {
      try { const x = JSON.parse(got[4]); if (x && (!p || x.chk > p.chk)) p = x; } catch (e) { /* ignore */ }
      try { const x = JSON.parse(got[0]); if (x && (!f || x.chk > f.chk)) f = x; } catch (e) { /* ignore */ }
      try { const x = JSON.parse(got[1]); if (x && (!a || x.t > a.t)) a = x; } catch (e) { /* ignore */ }
      if (+got[2] > PER_HOUR && (!f || now >= f.exp)) return { status: 429, body: { error: 'Too many places asked for in one hour. Try again a little later.' } };
    }
  }
  let nf, na, np;
  try { [nf, na, np] = await Promise.all([forecast(c, f, now), alerts(c, a, now), chance(c, p, tz, now)]); }
  catch (e) { return { status: 503, body: { error: 'The forecast service did not answer (' + String(e.message || e).slice(0, 60) + ').' } }; }
  const save = [];
  if (nf.save) { delete nf.save; save.push(['SET', fk, JSON.stringify(nf), 'EX', KEEP]); }
  if (na.save) { delete na.save; save.push(['SET', ak, JSON.stringify(na), 'EX', 3600]); }
  if (np && np.save) { delete np.save; save.push(['SET', pk, JSON.stringify(np), 'EX', KEEP]); }
  if (save.length) { const d = 'wx:n:' + new Date(now).toISOString().slice(0, 10); save.push(['INCR', d], ['EXPIRE', d, 864000]); await redis(save); }
  const keep = Object.assign({}, nf); delete keep.stale; memo.set(fk, keep); memo.set(ak, na); if (np) memo.set(pk, np);
  while (memo.size > 400) memo.delete(memo.keys().next().value);
  const body = { v: 1, lat: c.lat, lon: c.lon, tz, t: nf.chk || nf.t, next: nf.stale ? now + 120e3 : nf.exp, d: nf.d, al: L.sortAlerts(na.al, now), as: na.as };
  if (nf.past && nf.past.length) body.past = nf.past;
  if (np && np.v.length) { body.pop = np.v; body.popsrc = np.src; }
  if (nf.stale) body.stale = nf.stale;
  return { status: 200, ttl: nf.stale ? 30 : Math.max(30, Math.min(300, Math.floor((nf.exp - now) / 1000))), body };
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');   // the phone app asks from its own origin; there is nothing private in the answer
  res.setHeader('X-Robots-Tag', 'noindex');
  try {
    if (req.method && req.method !== 'GET') { res.setHeader('Cache-Control', 'no-store'); res.status(405).json({ error: 'GET only' }); return; }
    const ip = String((req.headers && (req.headers['x-real-ip'] || req.headers['x-forwarded-for'])) || '').split(',')[0].trim();
    const out = await answer(req.query || {}, ip);
    res.setHeader('Cache-Control', out.ttl ? `public, max-age=60, s-maxage=${out.ttl}, stale-while-revalidate=120` : 'no-store');
    res.status(out.status).json(out.body);
  } catch (e) { res.setHeader('Cache-Control', 'no-store'); res.status(500).json({ error: 'weather failed' }); }
};
module.exports.answer = answer;
module.exports._reset = () => { memo.clear(); blockedUntil = airBlocked = 0; };

// node mes.fm/api/weather.js 49.25 -123.1            -> asks the live services and prints a short summary (a quick health check)
// node mes.fm/api/weather.js 49.25 -123.1 --sample   -> also records the page's local preview (mes.fm/weather/data/sample.json)
if (require.main === module) {
  (async () => {
    const out = await answer({ lat: process.argv[2] || '49.25', lon: process.argv[3] || '-123.1' }, '');
    if (out.status !== 200) { console.log(out); process.exit(1); }
    const b = out.body; console.log(b.tz, b.d.rows.length + ' rows', 'updated ' + b.d.up, 'warnings', b.as, b.al.map((x) => x.sev + ' ' + x.ev), JSON.stringify(b).length + ' bytes');
    const q = await answer({ lat: process.argv[2] || '49.25', lon: process.argv[3] || '-123.1', air: '1' }, ''); console.log('air', JSON.stringify(q.body));
    if (process.argv.includes('--sample')) require('fs').writeFileSync(require('path').join(__dirname, '..', 'weather', 'data', 'sample.json'), JSON.stringify(Object.assign({}, b, { air: q.body.air })));
  })();
}
