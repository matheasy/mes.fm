// Google Apps Script for the private mes.fm/search-console page: every OTHER Google Search Console property of the
// account (YouTube / TikTok / Instagram / X creator profiles, other websites), one tab each on /search-console.
// mes.fm (search-console-gsc-script.js) and alpinewestcreative.com (search-console-awc-script.js) keep their own
// scripts and are skipped here (SKIP). Each property is sent to https://mes.fm/api/search-console-ingest?prop=<slug>,
// stored under its own keys (gp:<slug>:gscdash:*, mes.fm/api/_site.js), with the same data shape as mes.fm's.
//
// Creator profiles: the Search Console API reads them since 2026-12-09 ("platform properties": sites.list returns them
// with a siteUrl starting "sc-creator-profile:" and a platformProperty {platform, handle}; searchanalytics.query takes
// that siteUrl). Google only has their numbers from the day the profile was verified. A breakdown Google refuses for a
// profile (a dimension it does not offer) is skipped and logged, the rest is still sent.
//
// Install (once), with the Google account that owns these properties (admin@mes.fm):
//  1. script.google.com -> New project, name it "MES Search Console page - other properties" -> paste this whole file
//     over Code.gs. (A separate project from mes.fm's: both use the same script-property and trigger names.)
//  2. Project Settings (gear) -> tick "Show appsscript.json manifest file in editor". Open appsscript.json and make it:
//       {
//         "timeZone": "America/Vancouver",
//         "exceptionLogging": "STACKDRIVER",
//         "runtimeVersion": "V8",
//         "oauthScopes": [
//           "https://www.googleapis.com/auth/webmasters.readonly",
//           "https://www.googleapis.com/auth/script.external_request",
//           "https://www.googleapis.com/auth/script.scriptapp"
//         ]
//       }
//  3. Project Settings -> Script properties -> add INGEST_KEY = the same key as the mes.fm script's (Vercel env EARNINGS_INGEST_KEY).
//  4. Run listProperties() once (allow access): the log lists every property and its tab slug.
//  5. Run main() once, then installTrigger() once. main() runs every hour: a property seen for the first time gets its
//     whole history (16 months of days + summaries), then its day-by-day breakdowns a week at a time while time is left
//     (about 4.5 minutes a run; it carries on the next hour). After that each run sends the last 5 days, hours and fresh
//     data, the summaries every 6 hours. New profiles added to Search Console later appear by themselves.
// Free: Search Console API and Apps Script quotas only (no Google Cloud billing).

var INGEST_URL = 'https://mes.fm/api/search-console-ingest';
var SKIP = ['sc-domain:mes.fm', 'https://mes.fm/', 'https://www.alpinewestcreative.com/']; // have their own scripts
var RESEND_DAYS = 5;
var BACKFILL_DAYS = 486;
var DIM_DAYS = 182;
var RANGES = [7, 28, 90, 365];
var SUMMARY_EVERY_H = 6;
var TIME_BUDGET_MS = 4.5 * 60000;
var TOP = { pages: 500, queries: 1000, countries: 250, devices: 10, pq: 1500 };
var DIM_TOP = { a: 3500, p: 5500, b: 7000, q: 7000 };
var DIM_SETS = { a: ['country', 'device'], p: ['page'], b: ['page', 'country', 'device'], q: ['query', 'page', 'country', 'device'] };

var PROPERTY = '', PROP = null; // the property being sent: Search Console siteUrl and { slug, name, platform, handle }
var T0 = Date.now();

// Every property of the account except SKIP, as [{ url, slug, name, platform, handle }].
function properties() {
  var resp = UrlFetchApp.fetch('https://searchconsole.googleapis.com/webmasters/v3/sites', {
    muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
  });
  if (resp.getResponseCode() !== 200) throw new Error('sites.list said ' + resp.getResponseCode() + ': ' + resp.getContentText().slice(0, 300));
  var list = (JSON.parse(resp.getContentText()).siteEntry || []).filter(function (s) {
    return s.permissionLevel !== 'siteUnverifiedUser' && SKIP.indexOf(s.siteUrl) === -1;
  });
  var used = {};
  return list.map(function (s) {
    var pp = s.platformProperty || {}, url = s.siteUrl;
    var platform = pp.platform ? String(pp.platform).toLowerCase() : 'site';
    var handle = pp.handle ? String(pp.handle) : '';
    var base, name;
    if (platform !== 'site') {
      base = platform + '-' + (handle || url.replace(/^sc-creator-profile:/, '').split('/').pop());
      name = handle ? (handle.charAt(0) === '@' ? handle : '@' + handle) : url.replace(/^sc-creator-profile:/, '');
    } else {
      name = url.replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').replace(/\/$/, '');
      base = 'site-' + name;
    }
    var slug = base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 38) || 'prop';
    if (slug === 'mes' || slug === 'awc' || used[slug]) slug = slug.slice(0, 34) + '-' + (Object.keys(used).length + 2);
    used[slug] = 1;
    return { url: url, slug: slug, name: name, platform: platform, handle: handle };
  });
}
function listProperties() {
  properties().forEach(function (p) { Logger.log(p.slug + '  <-  ' + p.url + (p.platform !== 'site' ? '  (' + p.platform + ' ' + (p.handle || '') + ')' : '')); });
}

function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'main') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('main').timeBased().everyHours(1).create();
}

function main() {
  T0 = Date.now();
  var store = PropertiesService.getScriptProperties();
  var props = properties();
  // 1) day rows (and summaries when due) for every property; a new property gets its whole history first
  props.forEach(function (p) {
    use(p);
    try {
      var isNew = store.getProperty('DONE_' + p.slug) !== '1';
      if (isNew && Date.now() - T0 > TIME_BUDGET_MS * 0.5) { Logger.log(p.slug + ': history next hour (time is short).'); return; }
      var due = Date.now() - Number(store.getProperty('SUMS_AT_' + p.slug) || 0) > (SUMMARY_EVERY_H - 0.25) * 3600000;
      run(isNew ? BACKFILL_DAYS : RESEND_DAYS, { hours: true, sums: isNew || due });
      if (isNew) { store.setProperty('DONE_' + p.slug, '1'); store.setProperty('DIMS_NEXT_' + p.slug, addDays(ymd(new Date()), -(DIM_DAYS - 1))); }
    } catch (e) { Logger.log(p.slug + ': ' + e.message); }
  });
  // 2) breakdowns: the last few days for every property, then any backfill still owed, a week at a time, while time is left
  props.forEach(function (p) {
    use(p);
    try { if (!store.getProperty('DIMS_NEXT_' + p.slug)) sendDims(addDays(ymd(new Date()), -(RESEND_DAYS - 1)), ymd(new Date())); }
    catch (e) { Logger.log(p.slug + ' breakdowns: ' + e.message); }
  });
  props.forEach(function (p) {
    use(p);
    var today = ymd(new Date()), next = store.getProperty('DIMS_NEXT_' + p.slug);
    while (next && next <= today && Date.now() - T0 < TIME_BUDGET_MS) {
      var to = addDays(next, 6) > today ? today : addDays(next, 6);
      try { sendDims(next, to); } catch (e) { Logger.log(p.slug + ' breakdowns ' + next + ': ' + e.message); }
      next = addDays(to, 1);
      store.setProperty('DIMS_NEXT_' + p.slug, next);
    }
    if (next && next > today) { store.deleteProperty('DIMS_NEXT_' + p.slug); Logger.log(p.slug + ': breakdowns all done.'); }
  });
}
// Send one property again from scratch on the next run (e.g. after Google fixed something): resend('youtube-mes').
function resend(slug) { PropertiesService.getScriptProperties().deleteProperty('DONE_' + slug); }

function use(p) { PROP = p; PROPERTY = p.url; LAST_META = null; FRESH = null; }

var LAST_META = null; // metadata of the last Search Console answer
var FRESH = null;     // first day Search Console still calls incomplete (firstIncompleteDate of the day query)

function query(body) {
  var url = 'https://searchconsole.googleapis.com/webmasters/v3/sites/' + encodeURIComponent(PROPERTY) + '/searchAnalytics/query';
  if (!body.dataState) body.dataState = 'all'; // include the newest (not yet final) days; they are resent later anyway
  var resp = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    payload: JSON.stringify(body),
  });
  if (resp.getResponseCode() !== 200) throw new Error('Search Console said ' + resp.getResponseCode() + ': ' + resp.getContentText().slice(0, 400));
  var json = JSON.parse(resp.getContentText());
  if (json.metadata) LAST_META = json.metadata;
  return json.rows || [];
}
// All rows of a query, 25,000 at a time.
function queryAll(body) {
  var out = [], start = 0;
  for (var page = 0; page < 40; page++) {
    body.rowLimit = 25000; body.startRow = start;
    var rows = query(body);
    out = out.concat(rows);
    if (rows.length < 25000) break;
    start += 25000;
  }
  return out;
}

function ymd(d) { return Utilities.formatDate(d, 'America/Los_Angeles', 'yyyy-MM-dd'); }
function addDays(s, n) { return Utilities.formatDate(new Date(Date.parse(s + 'T12:00:00Z') + n * 864e5), 'UTC', 'yyyy-MM-dd'); }
function r2(x) { return Math.round((Number(x) || 0) * 100) / 100; }

function post(payload) {
  var key = PropertiesService.getScriptProperties().getProperty('INGEST_KEY');
  if (!key) throw new Error('Set the script property INGEST_KEY first.');
  payload.source = 'gsc';
  payload.meta = { property: PROPERTY, tz: 'America/Los_Angeles', fresh: FRESH, prop: PROP.slug, name: PROP.name, platform: PROP.platform, handle: PROP.handle };
  var resp = UrlFetchApp.fetch(INGEST_URL + '?prop=' + encodeURIComponent(PROP.slug), {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'X-Ingest-Key': key }, payload: JSON.stringify(payload),
  });
  Logger.log(PROP.slug + ' ' + resp.getResponseCode() + ' ' + resp.getContentText());
  if (resp.getResponseCode() !== 200) throw new Error('mes.fm said ' + resp.getResponseCode() + ': ' + resp.getContentText());
}

// Top rows of one dimension set over [start, end], as [...keys, clicks, impressions, position].
function top(start, end, dims, n) {
  try { return topRows(start, end, dims, n); } catch (e) { Logger.log(PROP.slug + ' ' + dims.join('+') + ': ' + e.message); return []; }
}
function topRows(start, end, dims, n) {
  return query({ startDate: start, endDate: end, dimensions: dims, rowLimit: n }).map(function (r) {
    return r.keys.map(function (k) { return String(k).slice(0, 400); }).concat([r.clicks, r.impressions, r2(r.position)]);
  });
}

function summary(start, end) {
  return {
    start: start, end: end,
    pages: top(start, end, ['page'], TOP.pages),
    queries: top(start, end, ['query'], TOP.queries),
    countries: top(start, end, ['country'], TOP.countries),
    devices: top(start, end, ['device'], TOP.devices),
    pq: top(start, end, ['page', 'query'], TOP.pq),
  };
}

// Hourly totals (Pacific hours) for the last few days; Search Console only has these for recent days. Any error (an
// older API without hourly data) just means no hours.
function hours(first, today) {
  var out = {};
  try {
    query({ startDate: first, endDate: today, dimensions: ['hour'], dataState: 'hourly_all', rowLimit: 25000 }).forEach(function (r) {
      // key looks like "2026-10-24T13:00:00-07:00"
      var k = String(r.keys[0]), d = k.slice(0, 10), h = Number(k.slice(11, 13));
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !(h >= 0 && h <= 23)) return;
      (out[d] || (out[d] = [])).push([h, r.clicks, r.impressions, r2(r.position)]);
    });
  } catch (e) { Logger.log('No hourly data: ' + e.message); }
  return out;
}

// Day-by-day breakdowns for [from, to] (every row: queryAll pages through 25,000 at a time), dictionary-encoded per day: { s: [strings], r: [[indexes..., c, i, pos]] }.
function sendDims(from, to) {
  var byDay = {};
  Object.keys(DIM_SETS).forEach(function (set) {
    var dims = ['date'].concat(DIM_SETS[set]);
    var rows;
    try { rows = queryAll({ startDate: from, endDate: to, dimensions: dims }); }
    catch (e) { Logger.log(PROP.slug + ' breakdown ' + set + ': ' + e.message); return; }
    var perDay = {};
    rows.forEach(function (r) { (perDay[r.keys[0]] || (perDay[r.keys[0]] = [])).push(r); });
    Object.keys(perDay).forEach(function (d) {
      var list = perDay[d].sort(function (a, b) { return b.clicks - a.clicks || b.impressions - a.impressions; }).slice(0, DIM_TOP[set]);
      var dict = {}, s = [], out = [];
      list.forEach(function (r) {
        var row = [];
        for (var k = 1; k < r.keys.length; k++) {
          var v = String(r.keys[k]).slice(0, 400);
          if (!(v in dict)) { dict[v] = s.length; s.push(v); }
          row.push(dict[v]);
        }
        out.push(row.concat([r.clicks, r.impressions, r2(r.position)]));
      });
      (byDay[d] || (byDay[d] = {}))[set] = { s: s, r: out };
    });
  });
  // POST a few days at a time so each request stays small (Vercel takes up to 4.5 MB)
  var days = Object.keys(byDay).sort(), batch = {}, size = 0;
  days.forEach(function (d) {
    var len = JSON.stringify(byDay[d]).length;
    if (size + len > 2500000 && Object.keys(batch).length) { post({ dims: batch }); batch = {}; size = 0; }
    batch[d] = byDay[d]; size += len;
  });
  if (Object.keys(batch).length) post({ dims: batch });
}

function run(nDays, opts) {
  var today = ymd(new Date());
  var first = addDays(today, -nDays);
  // 1) day rows: totals + devices per day, fresh flag, hours
  var days = {};
  query({ startDate: first, endDate: today, dimensions: ['date'], rowLimit: 25000 }).forEach(function (r) {
    days[r.keys[0]] = { t: [r.clicks, r.impressions, r2(r.position)], dev: [] };
  });
  var fresh = LAST_META && LAST_META.firstIncompleteDate ? LAST_META.firstIncompleteDate : addDays(today, -2);
  FRESH = fresh;
  try {
    query({ startDate: first, endDate: today, dimensions: ['date', 'device'], rowLimit: 25000 }).forEach(function (r) {
      if (days[r.keys[0]]) days[r.keys[0]].dev.push([r.keys[1], r.clicks, r.impressions, r2(r.position)]);
    });
  } catch (e) { Logger.log(PROP.slug + ' devices: ' + e.message); }
  Object.keys(days).forEach(function (d) { if (d >= fresh) days[d].f = 1; });
  if (opts.hours) {
    var h = hours(addDays(today, -3), today);
    Object.keys(h).forEach(function (d) { if (days[d]) days[d].h = h[d]; });
  }
  var dates = Object.keys(days).sort();
  if (!dates.length) { Logger.log(PROP.slug + ': Search Console returned no days.'); return; }
  // POST in chunks of 120 days (the ingest API takes up to 500 per request)
  for (var k = 0; k < dates.length; k += 120) {
    var part = {};
    dates.slice(k, k + 120).forEach(function (d) { part[d] = days[d]; });
    post({ days: part });
  }
  // 2) breakdowns for the days just sent
  // 3) range summaries ending on the newest day Search Console has, plus the period just before each
  if (opts.sums) {
    var end = dates[dates.length - 1];
    RANGES.forEach(function (n) {
      var start = addDays(end, -(n - 1));
      var sums = {};
      sums[String(n)] = { cur: summary(start, end), prev: summary(addDays(start, -n), addDays(start, -1)) };
      post({ sums: sums }); // one POST per range keeps each request small
    });
    PropertiesService.getScriptProperties().setProperty('SUMS_AT_' + PROP.slug, String(Date.now()));
  }
}
