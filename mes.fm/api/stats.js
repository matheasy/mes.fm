const SITE = require('./_site.js');
const { lastNDayKeys, lastNHourKeys } = require('./_bucket-keys');

const TOP_N = 50;
const SEARCH_SCAN = 3000;
const COUNTRIES_SINCE = '2026-11-21'; // first day api/track.js counted countries
const PAGE_COUNTRIES_SINCE = '2026-11-22'; // first day it counted countries per page (pageviews:pagecountries*)
const MOVED = require('./_moved.js');   // pages that moved are stored under their first name and shown under today's
const mine = (site) => /(^|\.)mes\.fm$/i.test(site);
const PC_SCAN = 20000; // most site|path|CC members read for one ?pc= answer

// Must match the categories api/track.js's detectDevice() / detectSource() can produce.
const DEVICES = ['desktop', 'mobile', 'tablet', 'tv', 'bot', 'unknown'];
const SOURCES = ['direct', 'internal', 'google', 'googleads', 'search', 'social', 'referral'];

const RANGES = {
  '24h': { unit: 'hourly', count: 24 },
  '7d': { unit: 'daily', count: 7 },
  '30d': { unit: 'daily', count: 30 },
  '365d': { unit: 'daily', count: 365 },
  all: null,
};

function asShown(p) { if (mine(p.site)) p.path = MOVED.shown(p.path); return p; }
function parseMember(member, score) {
  const sep = member.indexOf('|');
  return {
    site: sep === -1 ? member : member.slice(0, sep),
    path: sep === -1 ? '' : member.slice(sep + 1),
    views: Number(score),
  };
}

function randomKey(label) {
  return `pageviews:tmp:${label}:${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function runPipeline(commands) {
  const upstashRes = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(SITE.prefixCommands(commands)),
  });
  return upstashRes.json();
}

// Given a list of entities (already in the order the caller wants results
// attached in) and a flat ZMSCORE result whose members were built as
// categories.length scores per entity in `categories` order, unflatten it
// into one { <category>: n, ... } object per entity.
function unflattenScores(entityCount, scoresFlat, categories) {
  const perEntity = [];
  for (let i = 0; i < entityCount; i++) {
    const breakdown = {};
    categories.forEach((category, j) => {
      const raw = scoresFlat[i * categories.length + j];
      breakdown[category] = raw == null ? 0 : Number(raw);
    });
    perEntity.push(breakdown);
  }
  return perEntity;
}

// Same idea as unflattenScores but two-dimensional: members were built as
// devices.length * sources.length scores per entity, iterated device-outer/
// source-inner, into one { device: { source: n, ... }, ... } object per
// entity.
function unflattenMatrix(entityCount, scoresFlat, devices, sources) {
  const perEntity = [];
  const cellsPerEntity = devices.length * sources.length;
  for (let i = 0; i < entityCount; i++) {
    const matrix = {};
    devices.forEach((device, di) => {
      const bySource = {};
      sources.forEach((source, si) => {
        const raw = scoresFlat[i * cellsPerEntity + di * sources.length + si];
        bySource[source] = raw == null ? 0 : Number(raw);
      });
      matrix[device] = bySource;
    });
    perEntity.push(matrix);
  }
  return perEntity;
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (req.method !== 'GET') {
    res.status(405).json({ error: 'method not allowed' });
    return;
  }

  const range = String(req.query.range || 'all');
  if (!Object.prototype.hasOwnProperty.call(RANGES, range)) {
    res.status(400).json({ error: 'invalid range' });
    return;
  }
  const config = RANGES[range];
  const bucketKeys = config
    ? (config.unit === 'hourly' ? lastNHourKeys(config.count, new Date()) : lastNDayKeys(config.count, new Date()))
    : null;

  // ?pc=page&page=<site|path> -> that page's views per country; ?pc=country&cc=IN -> the pages viewed from one
  // country. One union of the range's pagecountries buckets (or the all-time set) + one read, filtered here.
  const pc = String(req.query.pc || '');
  if (pc === 'page' || pc === 'country') {
    const want = pc === 'page' ? MOVED.storedMember(String(req.query.page || '').slice(0, 220)) : String(req.query.cc || '').toUpperCase();
    if (pc === 'page' ? !/^[^|]+\|\/.*/.test(want) : !/^[A-Z]{2}$/.test(want)) {
      res.status(400).json({ error: pc === 'page' ? 'invalid page' : 'invalid country' });
      return;
    }
    let cmds;
    let idx;
    if (config) {
      const keys = bucketKeys.map((k) => `pageviews:pagecountries:${config.unit}:${k}`);
      const dest = randomKey('pc');
      cmds = [['ZUNIONSTORE', dest, String(keys.length), ...keys], ['ZREVRANGE', dest, '0', String(PC_SCAN - 1), 'WITHSCORES'], ['DEL', dest]];
      idx = 1;
    } else {
      cmds = [['ZREVRANGE', 'pageviews:pagecountries', '0', String(PC_SCAN - 1), 'WITHSCORES']];
      idx = 0;
    }
    let raw = [];
    try {
      const out = await runPipeline(cmds);
      raw = (out && out[idx] && out[idx].result) || [];
    } catch {
      res.status(502).json({ error: 'stats store unreachable' });
      return;
    }
    const rows = [];
    let total = 0;
    for (let i = 0; i < raw.length; i += 2) {
      const m = String(raw[i]);
      const cut = m.lastIndexOf('|');
      const page = m.slice(0, cut);
      const cc = m.slice(cut + 1);
      const views = Number(raw[i + 1]);
      if (pc === 'page' ? page !== want : cc !== want) continue;
      total += views;
      if (pc === 'page') rows.push({ country: cc, views });
      else rows.push(asShown(parseMember(page, views)));
    }
    rows.sort((a, b) => b.views - a.views);
    res.setHeader('Cache-Control', 's-maxage=120, stale-while-revalidate=600');
    res.status(200).json({ range, pc, [pc === 'page' ? 'page' : 'country']: MOVED.shownMember(want), total, rows: rows.slice(0, 300), since: PAGE_COUNTRIES_SINCE, updatedAt: new Date().toISOString() });
    return;
  }

  // ?slim=1 (homepage "Popular" section): leaderboard only -- no device/source
  // totals and no per-page breakdown round trip, so the Redis work is one union + one range.
  const slim = req.query.slim === '1';
  // &n=30..500 (slim only): a longer leaderboard, e.g. the Table view of /calculators and /tools needs the views of
  // every hub card. Still one ZREVRANGE, so the cost barely changes.
  const nAsked = parseInt(req.query.n, 10);
  // &q=words (full mode only): search the leaderboard instead of taking its top 50. Reads the top SEARCH_SCAN
  // pages (one ZREVRANGE, same command count), keeps those whose site+path contains every word, and returns the
  // best TOP_N of them with the usual breakdowns. `rank` = the page's place in the whole leaderboard.
  const q = slim ? '' : String(req.query.q || '').trim().toLowerCase().slice(0, 80);
  const words = q ? q.split(/\s+/).filter(Boolean).slice(0, 8) : [];
  const topN = slim ? (nAsked >= 30 ? Math.min(nAsked, 500) : 30) : (words.length ? SEARCH_SCAN : TOP_N);

  let commands;
  let leaderboardResultIndex;
  let deviceTotalsResultIndex;
  let sourceTotalsResultIndex;
  let countryTotalsResultIndex = -1;

  if (slim && config) {
    const slimKeys = bucketKeys.map((k) => `pageviews:leaderboard:${config.unit}:${k}`);
    const destSlim = randomKey('lb');
    commands = [
      ['ZUNIONSTORE', destSlim, String(slimKeys.length), ...slimKeys],
      ['ZREVRANGE', destSlim, '0', String(topN - 1), 'WITHSCORES'],
      ['DEL', destSlim],
    ];
    leaderboardResultIndex = 1;
    deviceTotalsResultIndex = -1;
    sourceTotalsResultIndex = -1;
  } else if (!config) {
    commands = [
      ['ZREVRANGE', 'pageviews:leaderboard', '0', String(topN - 1), 'WITHSCORES'],
      ...(slim ? [] : [['HGETALL', 'pageviews:device-totals'], ['HGETALL', 'pageviews:source-totals'], ['HGETALL', 'pageviews:country-totals']]),
    ];
    leaderboardResultIndex = 0;
    deviceTotalsResultIndex = slim ? -1 : 1;
    sourceTotalsResultIndex = slim ? -1 : 2;
    countryTotalsResultIndex = slim ? -1 : 3;
  } else {
    const leaderboardKeys = bucketKeys.map((k) => `pageviews:leaderboard:${config.unit}:${k}`);
    const deviceTotalsKeys = bucketKeys.map((k) => `pageviews:devicetotals:${config.unit}:${k}`);
    const sourceTotalsKeys = bucketKeys.map((k) => `pageviews:sourcetotals:${config.unit}:${k}`);
    const destLeaderboard = randomKey('lb');
    const destDeviceTotals = randomKey('dt');
    const destSourceTotals = randomKey('so');
    // countries (from Vercel's x-vercel-ip-country header, counted since 2026-11-21)
    const countryTotalsKeys = bucketKeys.map((k) => `pageviews:countrytotals:${config.unit}:${k}`);
    const destCountryTotals = randomKey('co');

    commands = [
      ['ZUNIONSTORE', destLeaderboard, String(leaderboardKeys.length), ...leaderboardKeys],
      ['ZREVRANGE', destLeaderboard, '0', String(topN - 1), 'WITHSCORES'],
      ['DEL', destLeaderboard],
      ['ZUNIONSTORE', destDeviceTotals, String(deviceTotalsKeys.length), ...deviceTotalsKeys],
      ['ZREVRANGE', destDeviceTotals, '0', '-1', 'WITHSCORES'],
      ['DEL', destDeviceTotals],
      ['ZUNIONSTORE', destSourceTotals, String(sourceTotalsKeys.length), ...sourceTotalsKeys],
      ['ZREVRANGE', destSourceTotals, '0', '-1', 'WITHSCORES'],
      ['DEL', destSourceTotals],
      ['ZUNIONSTORE', destCountryTotals, String(countryTotalsKeys.length), ...countryTotalsKeys],
      ['ZREVRANGE', destCountryTotals, '0', '-1', 'WITHSCORES'],
      ['DEL', destCountryTotals],
    ];
    leaderboardResultIndex = 1;
    deviceTotalsResultIndex = 4;
    sourceTotalsResultIndex = 7;
    countryTotalsResultIndex = 10;
  }

  let results;
  try {
    results = await runPipeline(commands);
  } catch {
    res.status(502).json({ error: 'stats unavailable' });
    return;
  }

  // Upstash answers a rejected pipeline (e.g. monthly command quota hit) with
  // a non-array body or per-command { error } entries. Treating those as
  // empty results made the page claim "No data" -- surface it as unavailable.
  if (!Array.isArray(results) || results.some((r) => r && r.error)) {
    res.status(502).json({ error: 'stats unavailable' });
    return;
  }

  const topPagesRaw = results[leaderboardResultIndex]?.result || [];
  const deviceTotalsRaw = results[deviceTotalsResultIndex]?.result || [];
  const sourceTotalsRaw = results[sourceTotalsResultIndex]?.result || [];

  let topPages = [];
  for (let i = 0; i < topPagesRaw.length; i += 2) {
    const p = parseMember(topPagesRaw[i], topPagesRaw[i + 1]);
    p.rank = i / 2 + 1;
    topPages.push(p);
  }
  let search = null;
  if (words.length) {
    const hits = topPages.filter((p) => {
      const hay = (p.site + p.path + ' ' + asShown({ ...p }).path).toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    search = {
      q: words.join(" "), matches: hits.length, scanned: topPages.length, more: topPages.length >= SEARCH_SCAN,
      matchViews: hits.reduce((a, p) => a + p.views, 0),
    };
    topPages = hits.slice(0, TOP_N);
  }

  const deviceTotals = [];
  for (let i = 0; i < deviceTotalsRaw.length; i += 2) {
    deviceTotals.push({ device: deviceTotalsRaw[i], views: Number(deviceTotalsRaw[i + 1]) });
  }
  deviceTotals.sort((a, b) => b.views - a.views);

  const sourceTotals = [];
  for (let i = 0; i < sourceTotalsRaw.length; i += 2) {
    sourceTotals.push({ source: sourceTotalsRaw[i], views: Number(sourceTotalsRaw[i + 1]) });
  }
  sourceTotals.sort((a, b) => b.views - a.views);

  const countryTotalsRaw = countryTotalsResultIndex >= 0 ? (results[countryTotalsResultIndex]?.result || []) : [];
  const countryTotals = [];
  for (let i = 0; i < countryTotalsRaw.length; i += 2) {
    countryTotals.push({ country: countryTotalsRaw[i], views: Number(countryTotalsRaw[i + 1]) });
  }
  countryTotals.sort((a, b) => b.views - a.views);

  if (slim) {
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.status(200).json({ range, topPages: topPages.map(asShown), updatedAt: new Date().toISOString() });
    return;
  }

  // Second round trip: now that we know which pages made the cut, pull their
  // per-device and per-source breakdown via ZMSCORE (one command each, many
  // members -- order-based, so no need to parse composite members back
  // apart). This is best-effort: if it fails, the tables above still
  // render, just without the breakdown columns.
  const pageDeviceMembers = topPages.flatMap((p) => DEVICES.map((d) => `${p.site}|${p.path}|${d}`));
  const pageSourceMembers = topPages.flatMap((p) => SOURCES.map((s) => `${p.site}|${p.path}|${s}`));
  // Full cross-tab members (every device x source pair per page) for the
  // expand-to-drill-down view. Deliberately fetched eagerly for every
  // top-N page rather than lazily per click: this endpoint is already
  // response-cached (s-maxage=60), so the cost is paid once per minute
  // regardless of how many pages get expanded, and it avoids a second
  // endpoint plus per-row loading states on the client.
  const pageDeviceSourceMembers = topPages.flatMap((p) => DEVICES.flatMap((d) => SOURCES.map((s) => `${p.site}|${p.path}|${d}|${s}`)));

  const commands2 = [];
  let pageDeviceScoreIndex = -1;
  let pageSourceScoreIndex = -1;
  let pageDeviceSourceScoreIndex = -1;

  // All-time keeps its own page x device / page x source sets (they hold
  // history from before the cross-tab existed). Ranged buckets only store the
  // cross-tab, so their marginals are summed from the matrix below instead.
  if (!config && pageDeviceMembers.length) {
    commands2.push(['ZMSCORE', 'pageviews:pagedevices', ...pageDeviceMembers]);
    pageDeviceScoreIndex = commands2.length - 1;
  }

  if (!config && pageSourceMembers.length) {
    commands2.push(['ZMSCORE', 'pageviews:pagesources', ...pageSourceMembers]);
    pageSourceScoreIndex = commands2.length - 1;
  }

  if (pageDeviceSourceMembers.length) {
    if (!config) {
      commands2.push(['ZMSCORE', 'pageviews:pagedevicesources', ...pageDeviceSourceMembers]);
      pageDeviceSourceScoreIndex = commands2.length - 1;
    } else {
      const pageDeviceSourceKeys = bucketKeys.map((k) => `pageviews:pagedevicesources:${config.unit}:${k}`);
      const destPageDeviceSources = randomKey('pds');
      commands2.push(['ZUNIONSTORE', destPageDeviceSources, String(pageDeviceSourceKeys.length), ...pageDeviceSourceKeys]);
      commands2.push(['ZMSCORE', destPageDeviceSources, ...pageDeviceSourceMembers]);
      pageDeviceSourceScoreIndex = commands2.length - 1;
      commands2.push(['DEL', destPageDeviceSources]);
    }
  }

  if (commands2.length) {
    try {
      const results2 = await runPipeline(commands2);
      if (pageDeviceScoreIndex !== -1) {
        const scores = results2[pageDeviceScoreIndex]?.result || [];
        unflattenScores(topPages.length, scores, DEVICES).forEach((deviceViews, i) => {
          topPages[i].deviceViews = deviceViews;
        });
      }
      if (pageSourceScoreIndex !== -1) {
        const scores = results2[pageSourceScoreIndex]?.result || [];
        unflattenScores(topPages.length, scores, SOURCES).forEach((sourceViews, i) => {
          topPages[i].sourceViews = sourceViews;
        });
      }
      if (pageDeviceSourceScoreIndex !== -1) {
        const scores = results2[pageDeviceSourceScoreIndex]?.result || [];
        unflattenMatrix(topPages.length, scores, DEVICES, SOURCES).forEach((matrix, i) => {
          topPages[i].deviceSourceMatrix = matrix;
          if (config) {
            topPages[i].deviceViews = {};
            topPages[i].sourceViews = {};
            DEVICES.forEach((d) => { topPages[i].deviceViews[d] = 0; });
            SOURCES.forEach((s) => { topPages[i].sourceViews[s] = 0; });
            DEVICES.forEach((d) => SOURCES.forEach((s) => {
              topPages[i].deviceViews[d] += matrix[d][s];
              topPages[i].sourceViews[s] += matrix[d][s];
            }));
          }
        });
      }
    } catch {
      // best-effort -- leave deviceViews/sourceViews/deviceSourceMatrix unset, client falls back accordingly
    }
  }

  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
  res.status(200).json({
    range,
    devices: DEVICES,
    sources: SOURCES,
    topPages: topPages.map(asShown),
    ...(search ? { search } : {}),
    deviceTotals,
    sourceTotals,
    countryTotals,
    countriesSince: COUNTRIES_SINCE,
    pageCountriesSince: PAGE_COUNTRIES_SINCE,
    updatedAt: new Date().toISOString(),
  });
};
