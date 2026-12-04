// "🐞 Found a bug? Report it" (main_js/bug-report.js): a public form on every mes.fm page that files the report as a task
// in the "Bugs" list (k: "bugs") of the owner's private /edits list. /api/edits itself is password-gated, so this endpoint
// writes only that one kind of item, with strict limits. Same Upstash Redis as api/rating.js (no new environment variable).
//
// POST {what, email?, url, shot?, t, hp}  -> {ok: true, id}
//   what  = what is wrong, 8-2000 characters (no slurs, at most 3 links)
//   email = optional reply address (kept only inside the private /edits note)
//   url   = the page the visitor was on; must be https://mes.fm/... (or www.)
//   shot  = optional screenshot link (http/https, <= 500 characters)
//   t     = ms the page has been open (>= 4000), hp = honeypot (must be empty)
// The item: {id, k: "bugs", t: what, st: "todo", note: "Page / Screenshot / Email / Browser", src: "bug-report", c, u, d: 0}
// in the edits:items hash (field = id, value = JSON), exactly like /api/edits writes it (cleaned by _edits-lib.js).
//
// Content reports (2026-12-04, Google Play's AI-Generated Content policy): POST {kind: "content", app, reason, what?, t, hp}
//   from the MES Upscale / MES AI pages and apps ("⚑ Report" on a result). app = one of CONTENT_APPS, reason = one of REASONS,
//   what = optional note (<= 1000). The picture / text itself is never sent. Also accepted from the apps' Capacitor origins
//   (capacitor://localhost, https://localhost; CORS headers for those only). Same limits, no same-text check.
// Abuse limits: JSON only, <= 4 KB, Origin https://mes.fm in production, 5 reports per salted IP hash per hour and 15 a day,
// 150 reports a day site-wide, the same text from anyone only once a day, and nothing once the list is near its 5,000 cap.
// IPs are only ever kept as a salted SHA-256 (same salt rule as api/rating.js).
const crypto = require('crypto');
const E = require('./_edits-lib.js');

const KEY = 'edits:items';
const MIN_MS = 4000;
const PER_HOUR = 5, PER_DAY = 15, ALL_DAY = 150;
const LIST_CAP = 4800;
const ORIGINS = /^https:\/\/(www\.)?mes\.fm$/;
const APP_ORIGINS = /^(capacitor:\/\/localhost|https:\/\/localhost)$/;
const CONTENT_APPS = { upscale: 'MES Upscale (website)', 'upscale-app': 'MES Upscale app', ai: 'MES AI (website)', 'ai-app': 'MES AI app' };
const REASONS = { offensive: 'Offensive or hateful', sexual: 'Sexual content', violent: 'Violence or gore', harmful: 'Harmful or dangerous', person: 'Shows a real person wrongly', broken: 'Wrong or broken result', other: 'Something else' };
const URL_RE = /^https:\/\/(www\.)?mes\.fm(\/[^\s<>"']{0,300})?$/;
const SHOT_RE = /^https?:\/\/[^\s<>"']{3,490}$/i;
const EMAIL_RE = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,24}$/i;

// slurs only (not swear words); same list and spelling-folding as api/poll.js
const BLOCK = /(^|[^a-z])(n+i+g+(?:e+r+|a+h?|u+h)s?|f+a+g+(?:o+t+)?s?|k+i+k+e+s?|s+p+i+c+k?s?|w+e+t+b+a+c+k+s?|t+r+a+n+n+(?:y|i+e)s?|r+e+t+a+r+d+s?|g+o+o+k+s?)(?=$|[^a-z])/;
const LEET = { '1': 'i', '!': 'i', '|': 'i', '3': 'e', '0': 'o', '@': 'a', '4': 'a', '$': 's', '5': 's', '7': 't' };
function slurText(t) {
  let s = String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[1!|30@4$57]/g, (c) => LEET[c]);
  s = s.replace(/[._*~+-]/g, ' ');
  return s.replace(/(?:^|\s)((?:[a-z] ){2,}[a-z])(?=\s|$)/g, (m, run) => m.replace(run, run.replace(/ /g, '')));
}
const hasSlur = (t) => BLOCK.test(slurText(t));
const linkCount = (t) => (String(t).match(/https?:\/\/|www\./gi) || []).length;

async function redis(commands) {
  const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  return res.json();
}
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const salt = () => process.env.RATING_SALT || sha('mes-rating|' + process.env.UPSTASH_REDIS_REST_TOKEN);
function clientIp(req) { return String((req.headers['x-forwarded-for'] || '').split(',')[0] || (req.socket && req.socket.remoteAddress) || 'x').trim().slice(0, 64); }
const one = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max);

/** Check the form; returns {error} or {what, email, url, shot} */
function check(body) {
  const what = E.cleanText(body.what, 2000);
  if (what.replace(/\s+/g, '').length < 8) return { error: 'please say a little more about what is wrong' };
  if (hasSlur(what)) return { error: 'please keep it polite' };
  if (linkCount(what) > 3) return { error: 'too many links: add a screenshot link in its own box' };
  const url = one(body.url, 320);
  if (!URL_RE.test(url)) return { error: 'bad page address' };
  const email = one(body.email, 254);
  if (email && !EMAIL_RE.test(email)) return { error: 'that email address does not look right (or leave it empty)' };
  const shot = one(body.shot, 500);
  if (shot && !SHOT_RE.test(shot)) return { error: 'the screenshot link must start with http:// or https://' };
  return { what, email, url, shot };
}

/** Check a content report; returns {error} or {app, reason, what} */
function checkContent(body) {
  const app = one(body.app, 20), reason = one(body.reason, 20);
  if (!Object.prototype.hasOwnProperty.call(CONTENT_APPS, app)) return { error: 'unknown app' };
  if (!Object.prototype.hasOwnProperty.call(REASONS, reason)) return { error: 'pick a reason' };
  const what = E.cleanText(body.what || '', 1000);
  if (what && hasSlur(what)) return { error: 'please keep it polite' };
  if (linkCount(what) > 3) return { error: 'too many links' };
  return { app, reason, what };
}
function makeContentItem(r, ua, now, id) {
  const note = ['App: ' + CONTENT_APPS[r.app], 'Reason: ' + REASONS[r.reason]];
  if (r.what) note.push('Note: ' + r.what);
  if (ua) note.push('Browser: ' + one(ua, 300));
  note.push('Sent with the ⚑ Report button on a result (the picture itself is not sent)');
  return E.cleanItem({ id, k: 'bugs', t: '⚑ Content report: ' + CONTENT_APPS[r.app] + ': ' + REASONS[r.reason], st: 'todo', note: note.join('\n'), src: 'content-report', c: now, u: now }, now);
}

/** The /edits item for a checked report */
function makeItem(r, ua, now, id) {
  const note = ['Page: ' + r.url];
  if (r.shot) note.push('Screenshot: ' + r.shot);
  if (r.email) note.push('Email: ' + r.email);
  if (ua) note.push('Browser: ' + one(ua, 300));
  note.push('Sent with the 🐞 Report a bug button');
  return E.cleanItem({ id, k: 'bugs', t: r.what, st: 'todo', note: note.join('\n'), src: 'bug-report', c: now, u: now }, now);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) { res.status(503).json({ error: 'not set up' }); return; }
  const aorigin = String(req.headers.origin || ''), fromApp = APP_ORIGINS.test(aorigin);
  if (fromApp) { res.setHeader('Access-Control-Allow-Origin', aorigin); res.setHeader('Vary', 'Origin'); res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type'); res.setHeader('Access-Control-Max-Age', '86400'); }
  if (req.method === 'OPTIONS') { res.statusCode = fromApp ? 204 : 405; res.end(); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'method not allowed' }); return; }
  try {
    const ct = String(req.headers['content-type'] || '');
    if (!/^application\/json\b/i.test(ct)) { res.status(415).json({ error: 'json only' }); return; }
    let body = req.body;
    if (typeof body === 'string') { if (body.length > 4096) body = null; else { try { body = JSON.parse(body); } catch (e) { body = null; } } }
    if (!body || typeof body !== 'object' || Array.isArray(body) || JSON.stringify(body).length > 4096) { res.status(400).json({ error: 'bad request' }); return; }
    const content = body.kind === 'content';
    if (process.env.VERCEL_ENV === 'production' && !ORIGINS.test(aorigin) && !(content && fromApp)) { res.status(403).json({ error: 'not allowed' }); return; }
    if (body.hp) { res.status(200).json({ ok: true }); return; }          // honeypot: pretend it worked, store nothing
    if (!(Number(body.t) >= MIN_MS)) { res.status(400).json({ error: 'too fast' }); return; }
    const r = content ? checkContent(body) : check(body);
    if (r.error) { res.status(400).json({ error: r.error }); return; }

    const ipH = sha(salt() + '|' + clientIp(req)).slice(0, 32);
    const now = Date.now(), hour = Math.floor(now / 3600000), day = Math.floor(now / 86400000);
    const kH = `bug:rl:${ipH}:${hour}`, kD = `bug:rd:${ipH}:${day}`, kAll = `bug:all:${day}`;
    const dup = 'bug:dup:' + sha((content ? ipH + '|' + Math.random() + '|' : '') + r.what.toLowerCase().replace(/\s+/g, ' ')).slice(0, 32);
    const [cH, cD, cAll, seen, len] = await redis([['INCR', kH], ['INCR', kD], ['INCR', kAll], ['GET', dup], ['HLEN', KEY]]);
    await redis([['EXPIRE', kH, 4000], ['EXPIRE', kD, 90000], ['EXPIRE', kAll, 90000]]);
    if ((cH && cH.result > PER_HOUR) || (cD && cD.result > PER_DAY)) { res.status(429).json({ error: 'too many reports from your network, please try again later' }); return; }
    if (cAll && cAll.result > ALL_DAY) { res.status(429).json({ error: 'we have had a lot of reports today: please use the contact form' }); return; }
    if (seen && seen.result) { res.status(200).json({ ok: true, id: String(seen.result), dup: true }); return; }
    if ((Number(len && len.result) || 0) >= LIST_CAP) { res.status(503).json({ error: 'the list is full right now: please use the contact form' }); return; }

    const item = (content ? makeContentItem : makeItem)(r, String(req.headers['user-agent'] || ''), now, E.randId());
    await redis([['HSET', KEY, item.id, JSON.stringify(item)], ['SET', dup, item.id, 'EX', 86400]]);
    res.status(200).json({ ok: true, id: item.id });
  } catch (e) {
    res.status(500).json({ error: 'error' });
  }
};

module.exports._test = { check, checkContent, makeContentItem, makeItem, hasSlur, linkCount };
