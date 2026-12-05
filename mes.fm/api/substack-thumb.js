// Video thumbnails of a Substack post, for mes.fm/youtube-thumbnail (Substack sends no CORS headers, so the browser cannot ask it).
// GET /api/substack-thumb?u=<post link>  ->  {platform:"substack", title, url, items:[{kind, label, sizes:[{label,url}]} | {kind:"youtube", id}]}
//
// Only Substack post links are accepted: <pub>.substack.com/p/<slug>, open.substack.com/pub/<pub>/p/<slug>, substack.com/.../p-<id>,
// or a custom domain whose path is /p/<slug> (its answer must then look like a Substack post, or it is refused). The data comes from
// Substack's own public post API (/api/v1/posts/<slug>): the post's uploaded video poster, inline uploaded videos (/api/v1/video/upload/<id>)
// and YouTube embeds in the post. Nothing is streamed: the answer holds only https picture links on Substack's / YouTube's picture hosts.
// Same fetch rules as page-text.js (shared _url-guard.js: public addresses only, connection pinned to the checked IP, redirects re-checked,
// 8 s, 3 MB, no cookies), 120 lookups per visitor IP per hour with Upstash, answers edge-cached for an hour.
'use strict';
const https = require('https');
const crypto = require('crypto');
const G = require('./_url-guard.js');

const MAX_BYTES = 3000000;
const DEADLINE_MS = 8000;
const MAX_HOPS = 3;
const PER_HOUR = 120;
const MAX_INLINE = 6;
const MAX_YT = 12;
const UA = 'Mozilla/5.0 (compatible; mes.fm-thumbnail/1.0; +https://mes.fm/youtube-thumbnail)';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IMG_HOSTS = /^(substackcdn\.com|substack-video\.s3\.amazonaws\.com|substack-post-media\.s3\.amazonaws\.com|bucketeer-[a-z0-9-]+\.s3\.amazonaws\.com|i\.ytimg\.com)$/;

// The pasted link -> where to ask. null = not a Substack post link.
function parseLink(text) {
  const c = G.checkUrl(text);
  if (!c.ok) return null;
  const u = new URL(c.url), host = c.host, path = u.pathname.replace(/\/+$/, '');
  let m;
  if (host === 'open.substack.com' && (m = path.match(/^\/pub\/([a-z0-9-]{1,63})\/p\/([a-z0-9-]{1,200})$/i))) return { host: m[1].toLowerCase() + '.substack.com', slug: m[2].toLowerCase() };
  if ((host === 'substack.com' || host === 'www.substack.com') && (m = path.match(/\/p-(\d{1,15})$/))) return { host: 'substack.com', id: m[1] };
  if ((m = path.match(/^\/p\/([a-z0-9-]{1,200})$/i))) return { host, slug: m[1].toLowerCase(), custom: !/\.substack\.com$/.test(host) };
  return null;
}
function apiUrl(p) {
  return p.id ? 'https://substack.com/api/v1/posts/by-id/' + p.id : 'https://' + p.host + '/api/v1/posts/' + encodeURIComponent(p.slug);
}

function imgOk(s) {
  try { const u = new URL(String(s)); return u.protocol === 'https:' && !u.username && !u.port && IMG_HOSTS.test(u.hostname); } catch (e) { return false; }
}
// A JPG / sized copy of any picture through Substack's own image CDN (the original is often a big PNG).
function cdn(url, opts) { return 'https://substackcdn.com/image/fetch/' + opts + '/' + encodeURIComponent(url); }
// Substack gives thumbnail_url on /api/v1/video/upload/<id>; the post's own videoUpload may not, so it is built from the same
// pattern (the thumbnail id padded to at least 5 digits: transcoded-00001.png, transcoded-1796471418.png).
function uploadPoster(v) {
  if (v && imgOk(v.thumbnail_url)) return v.thumbnail_url;
  if (!v || !UUID.test(String(v.id || '')) || !/^\d+$/.test(String(v.post_id || '')) || !/^\d+$/.test(String(v.thumbnail_id || ''))) return '';
  return 'https://substack-video.s3.amazonaws.com/video_upload/post/' + v.post_id + '/' + v.id + '/transcoded-' + String(v.thumbnail_id).padStart(5, '0') + '.png';
}
function posterSizes(url, w, h) {
  const out = [{ label: 'Original' + (w && h ? ' (' + w + '×' + h + ')' : ''), url }];
  out.push({ label: 'JPG (smaller file)', url: cdn(url, 'w_1920,c_limit,f_jpg,q_auto:good') });
  out.push({ label: 'Share size (1200×630)', url: cdn(url, 'w_1200,h_630,c_fill,f_jpg,q_auto:good,g_auto') });
  return out.filter((s) => imgOk(s.url));
}
function unescapeHtml(s) { return String(s).replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'); }

// YouTube ids and uploaded-video ids in the post body.
function scanBody(html) {
  const s = unescapeHtml(html || ''), yt = [], up = [];
  const add = (arr, v, max) => { if (v && arr.indexOf(v) < 0 && arr.length < max) arr.push(v); };
  let m;
  const r1 = /"videoId"\s*:\s*"([A-Za-z0-9_-]{11})"/g;
  while ((m = r1.exec(s))) add(yt, m[1], MAX_YT);
  const r2 = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^"'\s<>]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/g;
  while ((m = r2.exec(s))) add(yt, m[1], MAX_YT);
  const r3 = /"mediaUploadId"\s*:\s*"([0-9a-f-]{36})"/gi;
  while ((m = r3.exec(s))) if (UUID.test(m[1])) add(up, m[1].toLowerCase(), MAX_INLINE);
  return { yt, up };
}
function looksLikePost(d) { return !!(d && typeof d === 'object' && !Array.isArray(d) && (d.slug || d.id) && 'publication_id' in d && (d.canonical_url || d.title)); }

// The post JSON (+ the inline uploads already looked up) -> the answer.
function buildItems(d, inline) {
  const items = [], seen = {};
  const push = (it) => { const k = it.id || (it.sizes[0] && it.sizes[0].url); if (!k || seen[k]) return; seen[k] = 1; items.push(it); };
  const v = d.videoUpload;
  const main = uploadPoster(v) || (d.video_upload_id && imgOk(d.cover_image) ? d.cover_image : '');
  if (main && imgOk(main)) push({ kind: 'video', label: 'Post video', sizes: posterSizes(main, v && v.width, v && v.height) });
  (inline || []).forEach((u, i) => { const p = uploadPoster(u); if (p && imgOk(p)) push({ kind: 'video', label: 'Video in the post' + (inline.length > 1 ? ' ' + (i + 1) : ''), sizes: posterSizes(p, u.width, u.height) }); });
  scanBody(d.body_html).yt.forEach((id) => push({ kind: 'youtube', id }));
  const hasVideo = items.length > 0;
  if (!hasVideo && imgOk(d.cover_image)) push({ kind: 'cover', label: 'Post cover picture (this post has no video)', sizes: posterSizes(d.cover_image) });
  return { items, hasVideo };
}

function getPinned(url, ip, deadline) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), left = deadline - Date.now();
    if (left <= 0) return reject(new Error('timeout'));
    const req = https.request({
      protocol: 'https:', hostname: u.hostname, port: 443, path: u.pathname + u.search, method: 'GET', servername: u.hostname, agent: false,
      headers: { 'user-agent': UA, accept: 'application/json', 'accept-encoding': 'identity' },
      lookup: (host, opts, cb) => { if (opts && opts.all) cb(null, [{ address: ip.address, family: ip.family }]); else cb(null, ip.address, ip.family); },
    }, (r) => {
      const status = r.statusCode, headers = r.headers;
      if (status !== 200) { r.resume(); return resolve({ status, headers, body: null }); }
      const parts = []; let n = 0, done = false;
      r.on('data', (c) => { if (done) return; n += c.length; if (n > MAX_BYTES) { done = true; r.destroy(); resolve({ status, headers, body: null, big: true }); } else parts.push(c); });
      r.on('end', () => { if (!done) resolve({ status, headers, body: Buffer.concat(parts) }); });
      r.on('error', (e) => { if (!done) reject(e); });
    });
    req.setTimeout(left, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

async function doh(host, type) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 3000);
  try {
    const r = await fetch('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(host) + '&type=' + type, { headers: { accept: 'application/dns-json' }, signal: ctl.signal });
    if (!r.ok) return [];
    const j = await r.json(), want = type === 'A' ? 1 : 28;
    return Array.isArray(j.Answer) ? j.Answer.filter((a) => a.type === want).map((a) => a.data) : [];
  } catch (e) { return []; } finally { clearTimeout(t); }
}

async function rateOk(req) {
  const url = process.env.UPSTASH_REDIS_REST_URL, tok = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !tok) return true;
  const ip = String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim();
  const key = 'sstthumb:' + crypto.createHash('sha256').update(ip).digest('hex').slice(0, 24) + ':' + Math.floor(Date.now() / 3600000);
  try {
    const r = await fetch(url + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify([['INCR', key], ['EXPIRE', key, 3700]]) });
    const j = await r.json();
    return !(Array.isArray(j) && j[0] && j[0].result > PER_HOUR);
  } catch (e) { return true; }
}

// GET a JSON link with the guard rules; redirects followed (https only, re-checked).
async function getJson(url, deps, deadline) {
  for (let hops = 0; ; hops++) {
    const c = G.checkUrl(url);
    if (!c.ok || !c.https) throw new Error('blocked');
    const ip = await G.pickPublicIp(c.host, deps.resolve);
    if (!ip) throw new Error('blocked');
    const r = await deps.get(c.url, ip, deadline);
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers && r.headers.location;
      if (!loc || hops >= MAX_HOPS) throw new Error('redirects');
      url = new URL(loc, c.url).toString();
      continue;
    }
    if (r.status !== 200 || !r.body) return { status: r.status, json: null };
    try { return { status: 200, json: JSON.parse(r.body.toString('utf8')) }; } catch (e) { return { status: 200, json: null }; }
  }
}

function send(res, code, obj, cache) {
  res.setHeader('Cache-Control', cache ? 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400' : 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.status(code).send(JSON.stringify(obj));
}

async function handler(req, res, deps) {
  deps = Object.assign({ resolve: doh, get: getPinned, rateOk }, deps || {});
  if (req.method !== 'GET') return send(res, 405, { error: 'GET only' });
  const q = req.query || {}, p = parseLink(q.u || q.url);
  if (!p) return send(res, 400, { error: 'That is not a Substack post link (it should look like name.substack.com/p/post-name).' });
  if (!(await deps.rateOk(req))) return send(res, 429, { error: 'Too many lookups from your connection this hour. Try again later.' });
  const deadline = Date.now() + DEADLINE_MS;
  try {
    const r = await getJson(apiUrl(p), deps, deadline);
    if (r.json && p.id && r.json.post) r.json = r.json.post;
    if (r.status === 404 && !p.custom) return send(res, 404, { error: 'Substack does not know that post (check the link).' });
    if (!looksLikePost(r.json)) return send(res, p.custom ? 400 : 502, { error: p.custom ? 'That site does not look like a Substack publication.' : 'Substack did not answer with the post.' });
    const d = r.json, host = p.id ? (() => { try { return new URL(d.canonical_url).hostname; } catch (e) { return ''; } })() : p.host;
    const ups = scanBody(d.body_html).up.filter((id) => id !== String(d.video_upload_id || '').toLowerCase());
    const inline = host ? (await Promise.all(ups.map((id) => getJson('https://' + host + '/api/v1/video/upload/' + id, deps, deadline).then((x) => x.json, () => null)))).filter(Boolean) : [];
    const out = buildItems(d, inline);
    if (!out.items.length) return send(res, 404, { error: 'That Substack post has no video or picture.' }, true);
    const canon = /^https:\/\//.test(String(d.canonical_url || '')) ? String(d.canonical_url).slice(0, 500) : '';
    return send(res, 200, { platform: 'substack', title: String(d.title || '').slice(0, 300), url: canon, hasVideo: out.hasVideo, items: out.items }, true);
  } catch (e) {
    return send(res, 504, { error: /timeout/.test(String(e && e.message)) ? 'Substack did not answer in time.' : 'Could not look up that link.' });
  }
}

module.exports = (req, res) => handler(req, res);
Object.assign(module.exports, { handler, parseLink, apiUrl, scanBody, buildItems, uploadPoster, imgOk, looksLikePost });
