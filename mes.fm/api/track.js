const { dayKey, hourKey } = require('./_bucket-keys');
const SITE = require('./_site.js');
const MOVED = require('./_moved.js');
// Other sites MES keeps stats for (api/_site.js): same counters under their own key prefix.
const OTHER_SITES = { 'www.alpinewestcreative.com': 'awc', 'alpinewestcreative.com': 'awc' };

const MAX_LEN = 200;
// Only accept mes.fm itself and its subdomains -- rejects Vercel preview/
// deployment hostnames (*.vercel.app) and anything else spoofed in.
const SITE_RE = /^([a-z0-9-]+\.)*mes\.fm$/i;

const HOUR_TTL = 26 * 3600; // covers the rolling 24h window plus buffer
const DAY_TTL = 366 * 86400; // covers the rolling 365d window plus buffer
const ADS_TTL = 400 * 86400; // ad-visitor cohorts: 180 days of returns + a 90-day view window + buffer

// Bucket keys already given a TTL by this (warm) serverless instance.
const expiredKeys = new Set();

// Device type is classified server-side from the User-Agent header rather than
// trusting a client-supplied field -- one place to get right, and it can't be
// spoofed any more easily than the UA itself already can be.
function detectDevice(userAgent) {
  const ua = String(userAgent || '').toLowerCase();
  if (!ua) return 'unknown';
  if (/bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|curl\/|wget\/|python-requests|headlesschrome|pingdom|uptimerobot/.test(ua)) {
    return 'bot';
  }
  if (/smart-tv|smarttv|googletv|appletv|hbbtv|netcast|viera|aquos|roku|tvos|crkey|web0s|dtv|tizen.+tv/.test(ua)) {
    return 'tv';
  }
  if (/ipad|tablet|playbook|silk|kindle|nexus (7|9|10)|sm-t\d|gt-p\d/.test(ua) || (/android/.test(ua) && !/mobile/.test(ua))) {
    return 'tablet';
  }
  if (/mobi|iphone|ipod|android|windows phone|blackberry|bb10|iemobile|opera mini/.test(ua)) {
    return 'mobile';
  }
  return 'desktop';
}

// Traffic source, classified server-side from the client-reported
// document.referrer (the client is trusted here since a referrer, unlike a
// device/site claim, has no cheaper-to-fake alternative -- the User-Agent
// classification above only works because the browser sends UA on every
// request regardless; document.referrer has no server-visible equivalent).
// An empty referrer covers typed URLs, bookmarks, and browsers/extensions
// that strip it -- lumped into "direct" the way most simple analytics do.
const REFERRAL_MAX_LEN = 500;
function detectSource(referrerRaw, site, ad) {
  // track.js sends ad=g when the page URL had a Google Ads click tag (gclid, gbraid, wbraid, gad_source):
  // a paid click from Google search, YouTube or the display network, whatever the referrer says
  if (ad === 'g') return 'googleads';
  const ref = String(referrerRaw || '').trim().slice(0, REFERRAL_MAX_LEN);
  if (!ref) return 'direct';
  let host;
  try {
    host = new URL(ref).hostname.toLowerCase();
  } catch {
    return 'direct';
  }
  if (!host) return 'direct';
  if (host.replace(/^www\./, '') === site.toLowerCase().replace(/^www\./, '') || /(^|\.)mes\.fm$/i.test(host)) return 'internal';
  if (/(^|\.)google\.[a-z.]+$/.test(host)) return 'google';
  if (/(^|\.)(bing|yahoo|duckduckgo|baidu|yandex|ecosia|ask)\./.test(host)) return 'search';
  if (/(^|\.)(facebook|fb|instagram|reddit|tiktok|linkedin|pinterest|threads|youtube|youtu)\.[a-z.]+$/.test(host) || host === 't.co' || host === 'x.com') return 'social';
  return 'referral';
}

// Country = Vercel's own x-vercel-ip-country header (ISO 3166-1 alpha-2, worked out by Vercel from the IP; the IP
// itself is never stored). Anything else (local tests, missing header) counts as "XX" = unknown. Counted since 2026-11-21.
function detectCountry(headers) {
  const cc = String((headers && headers['x-vercel-ip-country']) || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(cc) ? cc : 'XX';
}

async function send(commands) {
  try {
    await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
    });
  } catch {
    // best-effort tracking, never block the page for it
  }
}

// The date in Vancouver, the day Google's ad reports use (pageviews:pacific, read by api/earnings.js ?adshare=1).
const PACIFIC = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' });

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method not allowed' });
    return;
  }

  const body = req.body || {};
  let site = String(body.site || '').trim();
  let path = String(body.path || '/').trim().slice(0, MAX_LEN);

  const other = OTHER_SITES[site.toLowerCase()];
  if ((!SITE_RE.test(site) && !other) || !path.startsWith('/')) {
    res.status(400).json({ error: 'invalid site or path' });
    return;
  }

  const device = detectDevice(req.headers['user-agent']);
  // Bots are not tracked at all: every counted view costs a dozen Upstash
  // commands, and crawler traffic is pure quota burn with no analytics value.
  if (device === 'bot') {
    res.status(204).end();
    return;
  }

  // A person pressed one of our own desktop download buttons (main_js/track.js sends dl=<app>-<mac|mac-intel|windows>): one
  // counter per day and file for /installs (api/desktop-stats.js), and NOT a page view. Unknown names are dropped.
  if (body.dl != null) {
    const f = other ? null : require('./desktop-stats.js').pressFile(body.dl);
    if (!f) { res.status(400).json({ error: 'unknown download' }); return; }
    await send([['HINCRBY', 'desk:press', `${dayKey(new Date())}|${f.file}`, '1']]);
    res.status(204).end();
    return;
  }

  // one name per other site (apex and www count as the same pages)
  if (other) site = SITE.SITES[other].host;
  else path = MOVED.stored(path);                                   // a page that moved keeps counting under its first name
  const member = `${site}|${path}`;
  const source = detectSource(body.referrer, site, body.ad);
  const country = detectCountry(req.headers);
  // Composite members so a single sorted set can hold a per-page breakdown --
  // same "|"-joined-member trick the plain leaderboard already uses, just
  // one level deeper. (No more per-SITE breakdown: every property lives
  // under mes.fm/<slug> now, so "site" is no longer a useful dimension --
  // it's still embedded in `member`/these composite members for page
  // identity, just not aggregated on its own anymore.)
  const pageDeviceMember = `${site}|${path}|${device}`;
  const pageSourceMember = `${site}|${path}|${source}`;
  // Full cross-tab member (device AND source together). The hourly/daily
  // buckets store ONLY this per-page breakdown; api/stats.js sums it back
  // into per-page device and per-page source marginals, so those two
  // dimensions no longer need their own hourly/daily sorted sets. (The
  // all-time pagedevices/pagesources sets are kept because they hold history
  // from before the cross-tab existed.)
  const pageDeviceSourceMember = `${site}|${path}|${device}|${source}`;
  const now = new Date();
  const hk = hourKey(now);
  const dk = dayKey(now);
  const hourlyLeaderboard = `pageviews:leaderboard:hourly:${hk}`;
  const hourlyDeviceTotals = `pageviews:devicetotals:hourly:${hk}`;
  const hourlySourceTotals = `pageviews:sourcetotals:hourly:${hk}`;
  const hourlyPageDeviceSources = `pageviews:pagedevicesources:hourly:${hk}`;
  const hourlyCountryTotals = `pageviews:countrytotals:hourly:${hk}`;
  const dailyCountryTotals = `pageviews:countrytotals:daily:${dk}`;
  const dailyLeaderboard = `pageviews:leaderboard:daily:${dk}`;
  const dailyDeviceTotals = `pageviews:devicetotals:daily:${dk}`;
  const dailySourceTotals = `pageviews:sourcetotals:daily:${dk}`;
  const dailyPageDeviceSources = `pageviews:pagedevicesources:daily:${dk}`;
  // Countries per page (since 2026-11-22): member = site|path|CC, read by api/stats.js ?pc=page / ?pc=country.
  const pageCountryMember = `${site}|${path}|${country}`;
  const hourlyPageCountries = `pageviews:pagecountries:hourly:${hk}`;
  const dailyPageCountries = `pageviews:pagecountries:daily:${dk}`;

  const commands = [
    ['ZINCRBY', 'pageviews:leaderboard', '1', member],
    ['HINCRBY', 'pageviews:device-totals', device, '1'],
    ['HINCRBY', 'pageviews:source-totals', source, '1'],
    ['ZINCRBY', 'pageviews:pagedevices', '1', pageDeviceMember],
    ['ZINCRBY', 'pageviews:pagesources', '1', pageSourceMember],
    ['ZINCRBY', 'pageviews:pagedevicesources', '1', pageDeviceSourceMember],
    ['ZINCRBY', hourlyLeaderboard, '1', member],
    ['ZINCRBY', hourlyDeviceTotals, '1', device],
    ['ZINCRBY', hourlySourceTotals, '1', source],
    ['ZINCRBY', hourlyPageDeviceSources, '1', pageDeviceSourceMember],
    ['ZINCRBY', dailyLeaderboard, '1', member],
    ['ZINCRBY', dailyDeviceTotals, '1', device],
    ['ZINCRBY', dailySourceTotals, '1', source],
    ['ZINCRBY', dailyPageDeviceSources, '1', pageDeviceSourceMember],
    ['HINCRBY', 'pageviews:country-totals', country, '1'],
    ['ZINCRBY', hourlyCountryTotals, '1', country],
    ['ZINCRBY', dailyCountryTotals, '1', country],
    ['ZINCRBY', 'pageviews:pagecountries', '1', pageCountryMember],
    ['ZINCRBY', hourlyPageCountries, '1', pageCountryMember],
    ['ZINCRBY', dailyPageCountries, '1', pageCountryMember],
  ];

  // One total per Pacific day (since Dec 2026): AdSense's days start at midnight in Vancouver, ours at midnight UTC.
  if (!other) commands.push(['HINCRBY', 'pageviews:pacific', PACIFIC.format(now), '1']);

  // A bucket's TTL only needs setting once, not on every view. Remember which
  // keys this warm instance has already expired; a cold instance just sets it
  // again, which is harmless.
  const expireOnce = (key, ttl) => {
    if (expiredKeys.has(key)) return;
    if (expiredKeys.size > 500) expiredKeys.clear();
    expiredKeys.add(key);
    commands.push(['EXPIRE', key, String(ttl)]);
  };
  [hourlyLeaderboard, hourlyDeviceTotals, hourlySourceTotals, hourlyPageDeviceSources, hourlyCountryTotals, hourlyPageCountries].forEach((k) => expireOnce(k, HOUR_TTL));
  [dailyLeaderboard, dailyDeviceTotals, dailySourceTotals, dailyPageDeviceSources, dailyCountryTotals, dailyPageCountries].forEach((k) => expireOnce(k, DAY_TTL));

  // Google Ads return check (main_js/track.js): every key is the ad visitor's first ad-click day, so a range of days
  // is one cohort of ad visitors. adf = a browser's first ad click (must be today), adr = its Nth later day back.
  const adPath = String(body.adp || '');
  const adDay = String(body.add || '');
  if (adPath.startsWith('/') && adPath.length <= 150 && !adPath.includes('|') && /^\d{4}-\d{2}-\d{2}$/.test(adDay)) {
    const age = (Date.parse(dk) - Date.parse(adDay)) / 86400000;
    const adMember = `${site}|${adPath}`;
    const adKeys = [];
    if (body.adf === '1' && age === 0) {
      adKeys.push(`ads:arr:${adDay}`);
    } else if (/^\d{1,4}$/.test(String(body.adr || '')) && age > 0 && age <= 180) {
      const n = Number(body.adr);
      adKeys.push(`ads:retdays:${adDay}`);
      if (n === 1) adKeys.push(`ads:ret1:${adDay}`);
      if (n === 5) adKeys.push(`ads:ret5:${adDay}`);
    }
    adKeys.forEach((k) => {
      commands.push(['ZINCRBY', k, '1', adMember]);
      expireOnce(k, ADS_TTL);
    });
  }

  await send(SITE.prefixWith(other ? SITE.SITES[other].prefix : '', commands));

  res.status(204).end();
};
