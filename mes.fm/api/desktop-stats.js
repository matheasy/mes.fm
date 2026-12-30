// Downloads of the MES desktop apps (Mac and Windows), for the "Desktop apps" section of mes.fm/installs.
// Keyless and with no input from the browser (the query string is ignored): the numbers are GitHub's own download counts of the
// installer files on github.com/matheasy/mes.fm/releases (tags like `screenshot-v1.0.0`), so a new app or version shows up by itself.
// Microsoft Store and Mac App Store installs are NOT in here (Microsoft has no keyless count; Apple's are in the iPhone reports).
// GitHub keeps only running totals, so one snapshot per UTC day goes to Upstash (desk:day:<YYYY-MM-DD> = {app: {m, i, w}}, 800 days)
// for the chart and "+N in 7 days". The finished answer is kept 3 h (desk:data) and the edge caches it 3 h.
// GitHub counts every fetch of a file, programs included, and on 2026-12-23 nearly all of them looked like programs (each new
// release got about the same count on all three files within hours). So the page also counts presses: main_js/track.js reports a
// person's click on one of our own /download/<app>-<mac|mac-intel|windows> links, api/track.js adds it to the hash desk:press
// ("<UTC day>|<app>-<file>" -> clicks; field "since" = the day counting began, set here on the first run).
// CLI: node mes.fm/api/desktop-stats.js --live    (prints what GitHub says now)
//      node mes.fm/api/desktop-stats.js --sample  (writes the made-up mes.fm/installs/data/desktop-sample.json for the local preview)
const { change } = require('./ext-stats.js');

const URL_ = 'https://api.github.com/repos/matheasy/mes.fm/releases?per_page=100';
const NAMES = { screenshot: 'MES Screenshot', pdf: 'MES PDF', gallery: 'MES Gallery', keys: 'MES Keys',
  notes: 'MES Notes', sheets: 'MES Sheets', files: 'MES Files', docx: 'MES Docx', text: 'MES Text', audio: 'MES Audio', music: 'MES Music', simulators: 'MES Simulators', calculators: 'MES Calculators', timer: 'MES Timer', calendar: 'MES Calendar', weather: 'MES Weather', sky: 'MES Sky', video: 'MES Video Editor', draw: 'MES Draw', photo: 'MES Photo Editor', storage: 'MES Storage', ai: 'MES AI', loudness: 'MES Loudness', upscale: 'MES Upscale', math: 'MES Math', tools: 'MES Tools', converter: 'MES Converter', games: 'MES Games', typing: 'MES Typing Test', recorder: 'MES Screen Recorder' };
const V = 2;   // answer format: a cached answer of an older format is rebuilt
const FRESH_MS = 3 * 3600e3;
const HISTORY_DAYS = 400;
const dayOf = (t) => new Date(t).toISOString().slice(0, 10);
const addDays = (d, n) => dayOf(Date.parse(d + 'T00:00:00Z') + n * 86400e3);

// "pdf-mac-intel" -> {slug: 'pdf', p: 'i', file: 'pdf-mac-intel'}; anything that is not a download of a known app -> null
const PRESS_P = { mac: 'm', 'mac-intel': 'i', windows: 'w' };
function pressFile(v) {
  const t = /^([a-z0-9-]{1,30}?)-(mac|mac-intel|windows)$/.exec(String(v || ''));
  return t && Object.prototype.hasOwnProperty.call(NAMES, t[1]) ? { slug: t[1], p: PRESS_P[t[2]], file: t[0] } : null;
}
// the desk:press hash (Upstash answers a flat [field, value, ...] list) -> {since, apps: {slug: {m, i, w, total, days: {day: n}}}}
function parsePresses(raw) {
  const o = {}, out = { since: null, apps: {} };
  if (Array.isArray(raw)) for (let i = 0; i + 1 < raw.length; i += 2) o[raw[i]] = raw[i + 1]; else Object.assign(o, raw || {});
  Object.keys(o).forEach((k) => {
    if (k === 'since') { if (/^\d{4}-\d{2}-\d{2}$/.test(o[k])) out.since = o[k]; return; }
    const t = /^(\d{4}-\d{2}-\d{2})\|(.+)$/.exec(k), f = t && pressFile(t[2]), n = Number(o[k]) || 0;
    if (!f || n <= 0) return;
    const a = out.apps[f.slug] || (out.apps[f.slug] = { m: 0, i: 0, w: 0, total: 0, days: {} });
    a[f.p] += n; a.total += n; a.days[t[1]] = (a.days[t[1]] || 0) + n;
  });
  return out;
}
// running total per day from the day counting began to today: [[day, presses so far], ...]
function pressHistory(days, since, today) {
  const out = []; let n = 0;
  const first = [since].concat(Object.keys(days || {})).filter(Boolean).sort()[0];
  if (!first) return out;
  for (let d = first; d <= today && out.length < 800; d = addDays(d, 1)) { n += (days && days[d]) || 0; out.push([d, n]); }
  return out;
}

// installer file name -> m (Mac, Apple chip) | i (Mac, Intel) | w (Windows) | null (not an installer, e.g. a blockmap)
function platformOf(name) {
  const s = String(name || '').toLowerCase();
  if (/\.(exe|msi)$/.test(s)) return 'w';
  if (/\.(dmg|pkg)$/.test(s)) return /(x64|x86_64|intel)/.test(s) ? 'i' : 'm';
  return null;
}
// GitHub's releases list -> [{slug, name, version, released, url, m, i, w, total, versions: [{version, released, m, i, w, total}]}], newest app first
function parse(list) {
  const apps = {};
  (Array.isArray(list) ? list : []).forEach((r) => {
    const t = /^([a-z0-9-]+?)-v(\d[\w.]*)$/.exec(String((r && r.tag_name) || ''));
    if (!t || r.draft) return;
    const v = { version: t[2], released: String(r.published_at || '').slice(0, 10), url: String(r.html_url || ''), m: 0, i: 0, w: 0, total: 0 };
    let any = false;
    (r.assets || []).forEach((a) => { const p = platformOf(a.name); if (!p) return; any = true; const n = Number(a.download_count) || 0; v[p] += n; v.total += n; });
    if (any) (apps[t[1]] = apps[t[1]] || []).push(v);
  });
  return Object.keys(apps).map((slug) => {
    const vs = apps[slug].sort((a, b) => (a.released < b.released ? 1 : -1)), top = vs[0];
    const sum = (k) => vs.reduce((s, v) => s + v[k], 0);
    return { slug, name: NAMES[slug] || 'MES ' + slug.charAt(0).toUpperCase() + slug.slice(1), version: top.version, released: top.released, first: vs[vs.length - 1].released, url: top.url, m: sum('m'), i: sum('i'), w: sum('w'), total: sum('total'), versions: vs };
  }).sort((a, b) => (a.first < b.first ? -1 : 1));
}

async function redis(commands) {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) return null;
  try {
    const r = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
    });
    return r.ok ? r.json() : null;
  } catch (e) { return null; }
}
const pj = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };

async function build(now, opts) {
  opts = opts || {};
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
  let apps;
  try {
    const r = await (opts.fetch || fetch)(URL_, { headers: { 'User-Agent': 'mes.fm-installs/1.0', Accept: 'application/vnd.github+json' }, signal: ctl.signal });
    if (!r.ok) throw new Error('GitHub HTTP ' + r.status);
    apps = parse(await r.json());
  } finally { clearTimeout(t); }
  if (!apps.length) throw new Error('no releases found');
  const today = dayOf(now), dates = [], days = {};
  for (let i = HISTORY_DAYS - 1; i >= 0; i--) dates.push(addDays(today, -i));
  const got = await (opts.redis || redis)([['MGET', ...dates.map((d) => 'desk:day:' + d)], ['HSETNX', 'desk:press', 'since', today], ['HGETALL', 'desk:press']]);
  const pr = parsePresses(got && got[2] && got[2].result);
  ((got && got[0] && got[0].result) || []).forEach((v, i) => { const x = pj(v); if (x) days[dates[i]] = x; });
  const snap = {};
  apps.forEach((a) => { snap[a.slug] = { m: a.m, i: a.i, w: a.w }; });
  days[today] = snap;
  await (opts.redis || redis)([['SET', 'desk:day:' + today, JSON.stringify(snap), 'EX', String(800 * 86400)]]);
  apps.forEach((a) => {
    a.h = Object.keys(days).sort().filter((d) => days[d][a.slug]).map((d) => { const x = days[d][a.slug]; return [d, (x.m || 0) + (x.i || 0) + (x.w || 0)]; });
    a.d7 = change(a.h, today, 7);
    const p = pr.apps[a.slug] || { m: 0, i: 0, w: 0, total: 0, days: {} };
    a.press = { m: p.m, i: p.i, w: p.w, total: p.total, h: pressHistory(p.days, pr.since, today) };
  });
  return { v: V, generated: new Date(now).toISOString(), history: !!got, pressSince: pr.since, apps };
}

async function handler(req, res) {
  const now = Date.now();
  const send = (code, data, cache) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', cache);
    res.statusCode = code;
    res.end(JSON.stringify(data));
  };
  const got = await redis([['GET', 'desk:data']]);
  const c = got && got[0] && pj(got[0].result);
  if (c && c.v === V && now - Date.parse(c.generated) < FRESH_MS) return send(200, c, 'public, max-age=600, s-maxage=10800, stale-while-revalidate=86400');
  try {
    const data = await build(now);
    await redis([['SET', 'desk:data', JSON.stringify(data), 'EX', String(7 * 86400)]]);
    return send(200, data, 'public, max-age=600, s-maxage=10800, stale-while-revalidate=86400');
  } catch (e) {
    if (c) return send(200, Object.assign({}, c, { stale: true }), 'public, max-age=300, s-maxage=1800');
    return send(502, { error: 'Could not read the download counts' }, 'no-store');
  }
}

// Made-up numbers for the local preview (127.0.0.1 has no /api).
function sample(now) {
  const today = dayOf(now);
  const mk = (slug, k, len) => {
    const h = []; let n = 0;
    for (let i = len; i >= 0; i--) { n += (i * 7 + k) % 5; h.push([addDays(today, -i), n]); }
    const w = Math.round(n * 0.45), i = Math.round(n * 0.2), first = h[0][0];
    const v = { version: '1.0.0', released: first, url: 'https://github.com/matheasy/mes.fm/releases', m: n - w - i, i, w, total: n };
    const days = {}; for (let q = 9; q >= 0; q -= 1 + (k % 3)) days[addDays(today, -q)] = 1 + (q + k) % 2;
    const pt = Object.keys(days).reduce((x, d) => x + days[d], 0), pw = Math.ceil(pt / 2);
    return Object.assign({ slug, name: NAMES[slug], first, versions: [v], h, d7: change(h, today, 7), press: { m: pt - pw, i: 0, w: pw, total: pt, h: pressHistory(days, addDays(today, -9), today) } }, v);
  };
  return { v: V, pressSince: addDays(today, -9), generated: new Date(now).toISOString(), history: true, sample: true, apps: [mk('screenshot', 1, 30), mk('pdf', 3, 20), mk('gallery', 2, 12)] };
}

module.exports = handler;
Object.assign(module.exports, { parse, platformOf, build, sample, pressFile, parsePresses, pressHistory, NAMES });

if (require.main === module) {
  if (process.argv[2] === '--sample') {
    const out = require('path').join(__dirname, '..', 'installs', 'data', 'desktop-sample.json');
    require('fs').writeFileSync(out, JSON.stringify(sample(Date.now()))); console.log('wrote', out);
  } else if (process.argv[2] === '--live') build(Date.now()).then((d) => d.apps.forEach((a) => console.log(a.name, a.version, 'Mac', a.m, 'Mac Intel', a.i, 'Windows', a.w, 'total', a.total))).catch((e) => { console.error(e.message); process.exit(1); });
}
