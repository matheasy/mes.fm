// YouTube live chat for mes.fm/stream-chat (MES Stream Chat). A browser page can't read YouTube's chat itself (no CORS), so this
// function fetches it on the page's behalf. No API key and no quota: it reads the same public pages YouTube's own popout chat uses.
//
// GET /api/yt-chat?ch=@handle | ?ch=UC...   -> is that channel live (or has a scheduled stream)? -> {v, live, upcoming, title} + the start below
// GET /api/yt-chat?v=<11-char video id>     -> start reading: {v, c, k, ver, wait, msgs, removed}
// GET /api/yt-chat?c=<continuation>&k=<key>&ver=<client version>  -> next batch: {c, wait, msgs, removed}  ({ended: true} when the chat is gone)
//
// Every input is checked against a strict pattern and only ever lands in a fixed youtube.com URL or POST body, so this is not an open proxy.
// Never cached (chat is live). Parsing lives in _stream-chat-lib.js (a copy of tool_apps_src/stream-chat/lib.js).
const C = require('./_stream-chat-lib.js');

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36';
const HDR = { 'User-Agent': UA, 'Accept-Language': 'en', Cookie: 'CONSENT=YES+1; SOCS=CAI' };
const RE = { ch: /^(@[A-Za-z0-9._-]{3,30}|UC[A-Za-z0-9_-]{22})$/, v: /^[A-Za-z0-9_-]{11}$/, c: /^[A-Za-z0-9_%=-]{20,1500}$/, k: /^[A-Za-z0-9_-]{20,60}$/, ver: /^[0-9.]{5,30}$/ };

async function get(url, ms) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms || 8000);
  try {
    const r = await fetch(url, { headers: HDR, signal: ctl.signal });
    if (!r.ok) throw new Error('YouTube HTTP ' + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}

// The /live page names the live (or next scheduled) stream. YouTube sometimes serves servers a stripped-down page without it, so the
// channel's public feed (newest uploads; live and scheduled streams appear there) is the fallback. A video counts as live when its
// live chat opens (start() returns a continuation); an old upload has no live chat.
async function channel(ch) {
  const path = ch[0] === '@' ? '/' + ch : '/channel/' + ch;
  const html = await get('https://www.youtube.com' + path + '/live');
  const info = C.ytLivePage(html);
  const tried = {};
  const tryV = async (v, meta) => {
    if (!v || tried[v]) return null;
    tried[v] = 1;
    const out = await start(v).catch(() => null);
    return out && out.c ? Object.assign({ live: !!meta.live, upcoming: !meta.live, title: meta.title || '' }, out) : null;
  };
  let r = await tryV(info.v, info);
  if (r) return r;
  let cid = ch[0] === 'U' ? ch : ((html.match(/"(?:externalId|channelId)":"(UC[A-Za-z0-9_-]{22})"/) || [])[1] || (html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})"/) || [])[1]);
  if (cid) {
    const ids = C.ytFeedIds(await get('https://www.youtube.com/feeds/videos.xml?channel_id=' + cid).catch(() => ''), 3);
    for (const v of ids) { r = await tryV(v, { live: true }); if (r) { r.live = true; r.upcoming = false; return r; } }
  }
  return { live: false, upcoming: false, why: info.v ? 'chat-closed' : (cid ? 'not-live' : 'no-channel-id') };
}

// A pasted video link: start reading, and also read the watch page once so the page can say "scheduled" vs "live"
// (without it a scheduled stream's open chat was reported as live). The watch page failing never stops the chat.
async function video(v) {
  const [out, html] = await Promise.all([start(v), get('https://www.youtube.com/watch?v=' + v).catch(() => '')]);
  const info = C.ytLivePage(html);
  if (info.v === v) { out.live = !!info.live; out.upcoming = !!info.upcoming; if (info.title) out.title = info.title; }
  return out;
}

async function start(v) {
  const page = C.ytChatPage(await get('https://www.youtube.com/live_chat?is_popout=1&v=' + v));
  if (!page || !page.cont) return { v, ended: true, msgs: [], removed: [] };
  const a = C.ytActions(page.actions);
  return { v, c: page.cont.c, wait: page.cont.wait, k: page.key, ver: page.ver, msgs: a.msgs, removed: a.removed, removedUsers: a.removedUsers || [] };
}

async function next(c, k, ver) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 8000);
  let j;
  try {
    const r = await fetch('https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?prettyPrint=false&key=' + k, {
      method: 'POST', signal: ctl.signal,
      headers: Object.assign({ 'Content-Type': 'application/json' }, HDR),
      body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: ver, hl: 'en' } }, continuation: c }),
    });
    if (!r.ok) throw new Error('YouTube HTTP ' + r.status);
    j = await r.json();
  } finally { clearTimeout(t); }
  const lc = j && j.continuationContents && j.continuationContents.liveChatContinuation;
  if (!lc) return { ended: true, msgs: [], removed: [] };
  const nc = C.ytCont(lc.continuations), a = C.ytActions(lc.actions);
  return { c: nc ? nc.c : null, wait: nc ? nc.wait : 5000, ended: !nc, msgs: a.msgs, removed: a.removed, removedUsers: a.removedUsers || [] };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || {};
  const ok = (k) => typeof q[k] === 'string' && RE[k].test(q[k]);
  try {
    let out;
    if (ok('c') && ok('k') && ok('ver')) out = await next(q.c, q.k, q.ver);
    else if (ok('v')) out = await video(q.v);
    else if (ok('ch')) out = await channel(q.ch);
    else { res.status(400).json({ error: 'bad request' }); return; }
    res.status(200).json(out);
  } catch (e) {
    res.status(502).json({ error: String((e && e.message) || e).slice(0, 120) });
  }
};
module.exports.channel = channel;
module.exports.start = start;
module.exports.video = video;
module.exports.next = next;
