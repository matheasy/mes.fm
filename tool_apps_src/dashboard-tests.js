// Tests for mes.fm/dashboard: the parsers in tool_apps_src/dashboard/lib.js on live answers recorded 2026-11-02
// (tool_apps_src/dashboard/fixtures/, re-record with  node mes.fm/api/dashboard.js --fixtures), and the whole api/dashboard.js
// build + handler with fetch answered from those fixtures and a fake Upstash.   Run:  node tool_apps_src/dashboard-tests.js
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..');
const FX = path.join(__dirname, 'dashboard', 'fixtures');
const F = (f) => fs.readFileSync(path.join(FX, f), 'utf8');
const J = (f) => JSON.parse(F(f));
const D = require('./dashboard/lib.js');
let n = 0;
function t(name, fn) { try { fn(); n++; } catch (e) { console.error('FAIL', name, '\n ', e.message); process.exitCode = 1; } }
const NOW = Date.parse('2026-11-03T01:00:00Z');

t('lib copy is byte-identical', () => assert.strictEqual(fs.readFileSync(path.join(__dirname, 'dashboard', 'lib.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'mes.fm', 'api', '_dash-lib.js'), 'utf8')));
t('num', () => {
  assert.strictEqual(D.num('60.1K subscribers'), 60100); assert.strictEqual(D.num('13,660,614 views'), 13660614); assert.strictEqual(D.num('1.9K videos'), 1900);
  assert.strictEqual(D.num(' 170 '), 170); assert.strictEqual(D.num('1.2M'), 1200000); assert.strictEqual(D.num('no'), null); assert.strictEqual(D.num(null), null);
});
t('relTime / utc', () => {
  assert.strictEqual(D.relTime('3 days ago (edited)', NOW), NOW - 3 * 864e5); assert.strictEqual(D.relTime('1 hour ago', NOW), NOW - 36e5);
  assert.strictEqual(D.relTime('Streamed 2 weeks ago', NOW), NOW - 2 * 6048e5); assert.strictEqual(D.relTime('yesterday-ish', NOW), null);
  assert.strictEqual(D.utc('2026-11-02T21:39:24'), Date.parse('2026-11-02T21:39:24Z'));
});
t('YouTube about page', () => {
  const a = D.ytAbout(F('yt-about-mes.html'));
  assert.ok(a.subs > 50000 && a.subs < 200000, 'subs ' + a.subs); assert.ok(a.views > 13e6, 'views ' + a.views); assert.ok(a.videos > 1500, 'videos ' + a.videos);
  const b = D.ytAbout(F('yt-about-mestruth.html'));
  assert.ok(b.subs > 100 && b.subs < a.subs); assert.ok(b.views > 1000);
});
t('YouTube videos / streams tabs', () => {
  const v = D.ytVideosPage(F('yt-videos-mes.html'), NOW);
  assert.ok(v.length >= 10); v.forEach((x) => { assert.ok(/^[A-Za-z0-9_-]{11}$/.test(x.id)); assert.ok(x.title); assert.ok(x.views == null || x.views >= 0); });
  assert.ok(v.some((x) => x.views > 100)); assert.ok(v.every((x) => !x.published || x.published <= NOW));
  const s = D.ytVideosPage(F('yt-streams-mes.html'), NOW);
  assert.ok(s.length >= 5 && s.some((x) => /Livestream|Q\/A/i.test(x.title)));
});
t('YouTube watch page + comments', () => {
  const w = D.ytWatch(F('yt-watch-mes.html'));
  assert.ok(/^2\.\d{8}/.test(w.ver)); assert.ok(w.token && w.token.length > 20);
  const c = D.ytComments(F('yt-next-mes.json'), NOW);
  assert.ok(c.items.length >= 1); const x = c.items[0];
  assert.ok(x.id && x.text && x.author); assert.ok(x.ts < NOW); assert.strictEqual(typeof x.creator, 'boolean');
  assert.deepStrictEqual(D.ytComments('not json', NOW), { count: null, items: [] });
});
t('YouTube API shapes', () => {
  assert.deepStrictEqual(D.ytApiChannel({ items: [{ statistics: { subscriberCount: '60123', viewCount: '13660614', videoCount: '1955' }, contentDetails: { relatedPlaylists: { uploads: 'UUx' } } }] }), { subs: 60123, views: 13660614, videos: 1955, uploads: 'UUx' });
  assert.strictEqual(D.ytApiChannel({ items: [] }), null);
  assert.deepStrictEqual(D.ytApiVideos({ items: [{ id: 'a', statistics: { viewCount: '5', likeCount: '2', commentCount: '1' } }] }), { a: { views: 5, likes: 2, comments: 1 } });
  const c = D.ytApiComments({ items: [{ id: 'C1', snippet: { videoId: 'v', totalReplyCount: 2, topLevelComment: { snippet: { textOriginal: 'hi &amp; bye', authorDisplayName: '@x', authorChannelId: { value: 'UCx' }, publishedAt: '2026-11-01T00:00:00Z', likeCount: 3 } } } }] });
  assert.strictEqual(c[0].text, 'hi & bye'); assert.strictEqual(c[0].replies, 2); assert.strictEqual(c[0].ts, Date.parse('2026-11-01T00:00:00Z'));
});
t('YouTube RSS feed', () => {
  const xml = '<feed><entry><yt:videoId>zNdifMfnqcs</yt:videoId><title>A &amp; B</title><published>2026-10-30T06:00:00+00:00</published><media:group><media:community><media:starRating count="9" average="5"/><media:statistics views="338"/></media:community></media:group></entry><entry><yt:videoId>bad</yt:videoId></entry></feed>';
  const f = D.ytFeed(xml);
  assert.strictEqual(f.length, 1); assert.strictEqual(f[0].title, 'A & B'); assert.strictEqual(f[0].views, 338); assert.strictEqual(f[0].likes, 9);
});
t('Rumble channel (embedded JSON)', () => {
  ['mes', 'mestruth'].forEach((a) => {
    const r = D.rumbleChannel(F('rumble-' + a + '.html'));
    assert.ok(r.followers > 100, a + ' followers ' + r.followers); assert.ok(r.videos.length >= 5);
    r.videos.forEach((v) => { assert.ok(/^https:\/\/rumble\.com\//.test(v.url)); assert.ok(v.views == null || v.views >= 0); assert.ok(v.comments == null || v.comments >= 0); });
    for (let i = 1; i < r.videos.length; i++) assert.ok((r.videos[i - 1].published || 0) >= (r.videos[i].published || 0));
  });
  const h = D.rumbleChannel('<h1>X</h1><span>2.5K Followers</span>');
  assert.strictEqual(h.followers, 2500); assert.deepStrictEqual(h.videos, []);
});
t('BitChute', () => {
  const c = D.bitchuteChannel(J('bitchute-channel-mes.json'));
  assert.ok(c.followers > 1000 && c.views > 800000 && c.videos > 1700);
  assert.strictEqual(D.bitchuteChannel({ errors: [] }), null);
  const v = D.bitchuteVideos(J('bitchute-videos-mes.json'));
  assert.ok(v.length >= 5 && v[0].url.indexOf('https://www.bitchute.com/video/') === 0 && v[0].views >= 0);
  assert.deepStrictEqual(D.bitchuteCounts({ view_count: 81, like_count: 3, dislike_count: 0 }), { views: 81, likes: 3, dislikes: 0 });
});
t('Odysee', () => {
  const r = D.odyResolve(J('odysee-resolve-mes.json'), 'lbry://@mes#8');
  assert.strictEqual(r.claimId, '8c11ce96daacbbccc877c6dc9525f8067f968b59'); assert.ok(r.claims > 1000);
  assert.strictEqual(D.odyResolve({ error: { message: 'wallet' } }, 'lbry://@mes#8'), null);
  const v = D.odyClaims(J('odysee-claims-mestruth.json'));
  assert.ok(v.length >= 5); assert.ok(/^https:\/\/odysee\.com\/@mestruth:9\//.test(v[0].url), v[0].url); assert.ok(v[0].published > 1.7e12);
  const rx = D.odyReactions(J('odysee-reactions-mes.json')); assert.ok(Object.keys(rx).length >= 1);
  const c = D.odyComments(J('odysee-comments-mestruth.json'));
  assert.ok(c.total >= c.items.length); c.items.forEach((x) => { assert.ok(x.id && x.ts > 1.5e12); });
  assert.strictEqual(D.odyCounts({ success: false, error: 'authentication required' }), null);
  assert.deepStrictEqual(D.odyCounts({ success: true, data: [12, 3] }), [12, 3]);
});
t('Pixagram: coins received, private memos, pictures', () => {
  const row = (i, from, to, memo) => [i, { timestamp: '2026-12-01T00:00:00', op: ['transfer', { from, to, amount: '2.000 PXS', memo }] }];
  const x = D.pixTransfers({ result: [row(1, 'bob', 'mes', '#SecretCipherText'), row(2, 'mes', 'bob', 'out'), row(3, 'bob', 'mes', ' hi '), row(4, 'bob', 'mes', ''), [5, { op: ['vote', { to: 'mes' }] }]] }, 'mes');
  assert.deepStrictEqual(x.map((t) => t.id), ['t1', 't3', 't4']); assert.ok(!/SecretCipher/.test(JSON.stringify(x)) && /private memo/.test(x[0].text));
  assert.strictEqual(x[1].text.trim(), 'Sent you 2.000 PXS: hi'.trim()); assert.strictEqual(x[2].text, 'Sent you 2.000 PXS'); assert.deepStrictEqual(D.pixTransfers(null, 'mes'), []);
  const p = D.pixPosts({ result: [{ author: 'mes', permlink: 'a', body: 'x ![t](https://i.test/1.png) y', json_metadata: { image: 'data:image/svg+xml;base64,AAAA' }, payout: 0.3, is_paidout: false }, { author: 'mes', permlink: 'b', body: 'none', json_metadata: '' }] });
  assert.strictEqual(p[0].thumb, 'https://i.test/1.png'); assert.strictEqual(p[1].thumb, null); assert.strictEqual(p[0].url, 'https://pixagram.com/@mes/a');
});
t('Pixagram opens the post that started a thread, not a reply', () => {
  const r = { url: '/portal-130022/@rex/hf-32-emergency-matus-wa-1798557918844#@matias/re-matus-re-rex-hf32-response-20261229-2008-my9wovgl', author: 'matias', permlink: 're-matus-re-rex-hf32-response-20261229-2008-my9wovgl', body: 'hi' };
  assert.strictEqual(D.pixRoot(r), 'https://pixagram.com/portal-130022/@rex/hf-32-emergency-matus-wa-1798557918844');
  const x = D.pixReplies({ result: [r] })[0]; assert.strictEqual(x.url, D.pixRoot(r)); assert.strictEqual(x.alt, 'https://pixtopia.net/p/matias/' + r.permlink);
  assert.strictEqual(D.pixRoot(null), null); assert.strictEqual(D.pixRoot({ url: 'nonsense' }), null);
  D.pixReplies(J('pix-replies-mes.json')).forEach((y) => assert.ok(/^https:\/\/pixagram\.com\/[a-z0-9-]+\/@[a-z0-9.-]+\/[a-z0-9-]+$/.test(y.url), y.url));
});
t('Pixa posts on both sites', () => {
  assert.strictEqual(D.pixtopia('https://pixagram.com/@matus/re-rex-hf32-response-20261229-2008'), 'https://pixtopia.net/p/matus/re-rex-hf32-response-20261229-2008');
  assert.strictEqual(D.pixtopia('https://pixagram.com/@mes'), 'https://pixtopia.net/u/mes');
  [null, '', 'https://peakd.com/@mes/a', 'https://pixagram.com/', 'https://pixagram.com/@mes/notifications'].forEach((u) => assert.strictEqual(D.pixtopia(u), null, u));
  D.hiveNotifs(J('pix-notifs-mes.json')); D.pixNotifs(J('pix-notifs-mes.json')).concat(D.pixReplies(J('pix-replies-mes.json')), D.pixPosts(J('pix-posts-mes.json'))).forEach((x) => { if (x.url) assert.ok(D.pixtopia(x.url), x.url); });
});
const SUBC = { comments: [{ id: 1, name: 'Fan', handle: 'fan', body: 'Nice', date: '2026-12-23T03:51:56.260Z', reaction_count: 1, children: [{ id: 2, name: 'MES', handle: 'matheasy', body: 'Thanks', date: '2026-12-24T00:00:00Z', children: [{ id: 3, name: 'Fan', handle: 'fan', body: 'Welcome', date: '2026-12-25T00:00:00Z' }] }, { id: 4, deleted: true, body: null }] }] };
t('Substack parsers', () => {
  assert.strictEqual(D.subProfile({ error: 'x' }), null); assert.ok(D.subProfile(J('substack-profile.json')).followers > 1000);
  const p = D.subPosts(J('substack-archive.json')); assert.strictEqual(p.length, 15); assert.ok(p.every((x) => x.title && x.published && /^https:\/\/matheasy\.substack\.com\/p\//.test(x.url)));
  assert.strictEqual(D.subPosts(J('substack-archive.json').posts).length, 15, 'the old bare list still works'); assert.deepStrictEqual(D.subPosts(null), []);
  const c = D.subComments(SUBC, { title: 'T', url: 'https://x/p/a' }, 'matheasy');
  assert.deepStrictEqual(c.map((x) => [x.id, x.own, x.text, x.url]), [['c1', false, 'Nice', 'https://x/p/a/comment/1'], ['c2', true, 'To Fan: Thanks', 'https://x/p/a/comment/2'], ['c3', false, 'To MES: Welcome', 'https://x/p/a/comment/3']]);
});
t('Hive', () => {
  const p = D.hiveProfile(J('hive-profile-mes.json')); assert.ok(p.followers > 1000); assert.strictEqual(p.name, 'mes');
  const g = D.hivePerVest(J('hive-dgp.json')); assert.ok(g > 0.0004 && g < 0.001, 'hive per vest ' + g);
  const w = D.hiveAccount(J('hive-accounts-mes.json').result[0], g); assert.ok(w.hp > 1000 && w.hbd >= 0 && w.unclaimed);
  const posts = D.hivePosts(J('hive-posts-mes.json')); assert.ok(posts.length >= 10); assert.ok(posts.some((x) => x.video), 'a 3Speak video among the posts');
  posts.forEach((x) => { assert.ok(x.votes >= 0 && x.payout >= 0 && x.url.indexOf('https://peakd.com/@') === 0); });
  const rep = D.hiveReplies(J('hive-replies-mes.json')); assert.ok(rep.length >= 5 && rep[0].ts && rep[0].author && rep[0].parent);
  const no = D.hiveNotifs(J('hive-notifs-mes.json')); assert.ok(no.length >= 10); assert.ok(no.every((x) => x.kind && x.ts));
  assert.ok(no.some((x) => x.kind === 'vote' && x.author));
});
t('totals, snapshot, diff, inbox, series', () => {
  const src = [
    { p: 'yt', a: 'mes', ok: true, stats: { followers: 100, views: 1000, videos: 10 }, inbox: [{ id: 'a', ts: 5 }, { id: 'b', ts: 9 }] },
    { p: 'yt', a: 'mestruth', ok: true, stats: { followers: 5, views: null, videos: 2 }, inbox: [{ id: 'a', ts: 7 }] },
    { p: 'rumble', a: 'mes', ok: false, error: 'x' },
  ];
  const T = D.totals(src);
  assert.strictEqual(T.all.followers, 105); assert.strictEqual(T.all.views, 1000); assert.strictEqual(T.all.failed, 1); assert.strictEqual(T.per.yt.accounts, 2);
  const s = D.snapshot(src); assert.deepStrictEqual(s, { 'yt:mes': { f: 100, v: 1000, n: 10 }, 'yt:mestruth': { f: 5, n: 2 } });
  const d = D.diff({ 'yt:mes': { f: 90, v: 1000 } }, s); assert.deepStrictEqual(d['yt:mes'], { f: 10, v: 0, n: null }); assert.deepStrictEqual(d['yt:mestruth'], { f: null, v: null, n: null });
  const ib = D.inbox(src); assert.deepStrictEqual(ib.map((x) => x.key), ['yt:mes:b', 'yt:mestruth:a', 'yt:mes:a']);
  const rows = [{ d: '2026-11-01', a: s }, { d: '2026-11-02', a: { 'yt:mes': { f: 110 } } }];
  assert.deepStrictEqual(D.series(rows, 'yt:mes', 'f'), [{ d: '2026-11-01', y: 100 }, { d: '2026-11-02', y: 110 }]);
  assert.deepStrictEqual(D.sumSeries(rows, 'f', (k) => k.indexOf('yt:') === 0), [{ d: '2026-11-01', y: 105 }, { d: '2026-11-02', y: 110 }]);
  assert.strictEqual(D.fmt(13660614), '13.7M'); assert.strictEqual(D.fmt(1234), '1,234'); assert.strictEqual(D.fmt(null), '–');
});

t('Instagram parsers', () => {
  assert.strictEqual(D.igProfile({ error: {} }), null);
  assert.deepStrictEqual(D.igProfile({ user_id: '1', username: 'x', followers_count: 0, media_count: 3 }), { id: '1', username: 'x', followers: 0, following: null, posts: 3 });
  assert.strictEqual(D.igTime('2022-07-12T19:11:07+0000'), Date.UTC(2022, 6, 12, 19, 11, 7)); assert.strictEqual(D.igTime('1657653067'), 1657653067000);
});
const IGX = { me: { user_id: '9', username: 'matheasysolutions', followers_count: 321, follows_count: 5, media_count: 44 },
  media: { data: [{ id: 'm1', caption: 'Hello', media_type: 'IMAGE', media_url: 'https://i/1.jpg', permalink: 'https://www.instagram.com/p/1/', timestamp: '2026-12-01T00:00:00+0000', like_count: 7, comments_count: 1 }, { id: 'm2', media_type: 'VIDEO', permalink: 'https://www.instagram.com/p/2/', comments_count: 0 }] },
  comments: { data: [{ id: 'c1', text: 'Nice', username: 'fan', timestamp: '2026-12-02T00:00:00+0000' }] },
  conv: { data: [{ id: 'v1', messages: { data: [{ id: 'd1', created_time: '2026-12-03T00:00:00+0000', from: { username: 'fan', id: '3' }, message: 'Hi there' }, { id: 'd2', created_time: '2026-12-03T01:00:00+0000', from: { username: 'matheasysolutions' }, to: { data: [{ username: 'fan' }] }, message: 'Hello!' }] } }] } };
const igFetch = (o) => async (url) => {
  const u = new URL(url), ok = (j) => ({ ok: true, status: 200, text: async () => JSON.stringify(j) });
  (o.seen = o.seen || []).push(u.pathname + ' ' + u.searchParams.get('access_token'));
  if (o.bad) return { ok: false, status: 400, text: async () => '{"error":{"type":"OAuthException","message":"token SECRET"}}' };
  if (/refresh_access_token/.test(u.pathname)) return ok({ access_token: 'NEWTOK', expires_in: 5183944 });
  if (/conversations/.test(u.pathname)) return o.noMsg ? { ok: false, status: 403, text: async () => '{}' } : ok(IGX.conv);
  return ok(/comments/.test(u.pathname) ? IGX.comments : /media/.test(u.pathname) ? IGX.media : IGX.me);
};

// ---------------------------------------------------------------- the API, offline: fetch answered from the fixtures
const api = require(path.join(ROOT, 'mes.fm', 'api', 'dashboard.js'));
function fakeFetch(opts) {
  opts = opts || {};
  return async (url, init) => {
    const u = new URL(url), body = init && init.body ? String(init.body) : '';
    const ok = (t) => ({ ok: true, status: 200, text: async () => t, json: async () => JSON.parse(t) });
    const miss = () => ({ ok: false, status: 404, text: async () => 'nope' });
    if (opts.down && opts.down.test(u.hostname)) throw new Error('getaddrinfo ENOTFOUND ' + u.hostname);
    if (u.hostname === 'www.youtube.com') {
      const acct = /mestruth/.test(u.pathname) || /UCmYl/.test(u.search) ? 'mestruth' : 'mes';
      if (/\/about$/.test(u.pathname)) return ok(F('yt-about-' + acct + '.html'));
      if (/\/videos$/.test(u.pathname)) return ok(F('yt-videos-' + acct + '.html'));
      if (/\/streams$/.test(u.pathname)) return ok(F('yt-streams-' + acct + '.html'));
      if (u.pathname === '/watch') return ok(F('yt-watch-mes.html'));
      if (u.pathname === '/youtubei/v1/next') return ok(F('yt-next-mes.json'));
      return miss();
    }
    if (/substack\.com$/.test(u.hostname)) return ok(/public_profile/.test(u.pathname) ? F('substack-profile.json') : /archive/.test(u.pathname) ? F('substack-archive.json') : JSON.stringify(SUBC));
    if (u.hostname === 'rumble.com') return ok(F(/MESTruth/.test(u.pathname) ? 'rumble-mestruth.html' : 'rumble-mes.html'));
    if (u.hostname === 'api.bitchute.com') {
      if (/channel\/videos$/.test(u.pathname)) return ok(F('bitchute-videos-mes.json'));
      if (/channel$/.test(u.pathname)) return ok(F('bitchute-channel-mes.json'));
      return ok(F('bitchute-counts.json'));
    }
    if (u.hostname === 'api.na-backend.odysee.com') {
      const a = /mestruth|9edc879ee73a302f1c9f8110053ed725a2eeb256/.test(body) ? 'mestruth' : 'mes';
      return ok(F((/claim_search/.test(u.search) ? 'odysee-claims-' : 'odysee-resolve-') + a + '.json'));
    }
    if (u.hostname === 'api.odysee.com') return ok(F('odysee-reactions-mes.json'));
    if (u.hostname === 'comments.odysee.tv') return ok(F('odysee-comments-mestruth.json'));
    if (/pixagram|merlion/.test(u.hostname)) {
      const j = JSON.parse(body), p = j.params, a = p.account || (Array.isArray(p) && p[0] && (Array.isArray(p[0]) ? p[0][0] : p[0]));
      const name = { 'bridge.get_profile': 'profile-', 'condenser_api.get_accounts': 'accounts-', 'bridge.account_notifications': 'notifs-', 'condenser_api.get_account_history': 'transfers-' }[j.method];
      if (name) return ok(F('pix-' + name + a + '.json'));
      if (j.method === 'condenser_api.get_dynamic_global_properties') return ok(F('pix-dgp.json'));
      if (j.method === 'bridge.get_post') return ok(JSON.stringify({ result: { url: '/portal-9/@root/the-thread#@' + p.author + '/' + p.permlink } }));
      if (j.method === 'bridge.get_account_posts') return ok(F('pix-' + (p.sort === 'replies' ? 'replies-' : 'posts-') + a + '.json'));
    }
    if (/hive|deathwing/.test(u.hostname)) {
      const j = JSON.parse(body), p = j.params, a = (p && (p.account || (Array.isArray(p) && p[0] && p[0][0]))) || 'mes';
      const name = { 'bridge.get_profile': 'hive-profile-', 'condenser_api.get_accounts': 'hive-accounts-', 'bridge.account_notifications': 'hive-notifs-', 'bridge.unread_notifications': 'hive-unread-' }[j.method];
      if (name) return ok(F(name + a + '.json'));
      if (j.method === 'condenser_api.get_dynamic_global_properties') return ok(F('hive-dgp.json'));
      if (j.method === 'bridge.get_account_posts') return ok(F((p.sort === 'replies' ? 'hive-replies-' : 'hive-posts-') + a + '.json'));
    }
    return miss();
  };
}
function fakeRedis() {
  const db = {};
  return { db, fetch: async (url, init) => {
    const cmds = JSON.parse(init.body);
    const out = cmds.map((c) => { const [op, ...a] = c; if (op === 'GET') return { result: db[a[0]] || null }; if (op === 'SET') { db[a[0]] = a[1]; return { result: 'OK' }; } if (op === 'MGET') return { result: a.map((k) => db[k] || null) }; return { result: null }; });
    return { ok: true, status: 200, json: async () => out, text: async () => JSON.stringify(out) };
  } };
}
function res() { const r = { code: 0, headers: {}, body: null }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; }

(async () => {
  const realFetch = global.fetch;
  try {
    global.fetch = fakeFetch();
    const d = await api.build({});
    const by = {}; d.sources.forEach((s) => { by[s.p + ':' + s.a] = s; });
    t('build: every source answers from the fixtures', () => d.sources.forEach((s) => assert.ok(s.ok, s.p + ':' + s.a + ' ' + s.error)));
    t('build: YouTube keyless', () => { const s = by['yt:mes']; assert.ok(s.stats.followers > 50000 && s.stats.views > 1e7); assert.ok(s.uploads.length >= 10); assert.deepStrictEqual(s.needs, ['YOUTUBE_API_KEY']); assert.ok(s.inbox.length >= 1 && s.inbox[0].kind === 'comment' && /&lc=/.test(s.inbox[0].url)); });
    t('build: Odysee needs its token for followers', () => { const s = by['odysee:mes']; assert.strictEqual(s.stats.followers, null); assert.ok(s.stats.videos > 1000); assert.deepStrictEqual(s.needs, ['ODYSEE_AUTH_TOKEN']); });
    t('build: Hive inbox + wallet', () => { const s = by['hive:mes']; assert.ok(s.inbox.some((x) => x.kind === 'comment')); assert.ok(s.inbox.some((x) => x.kind === 'vote')); assert.ok(!s.inbox.some((x) => x.kind === 'reply')); assert.ok(s.extra.wallet.hp > 0); });
    t('build: 3Speak = Hive video posts only', () => { const s = by['3speak:mes']; assert.ok(s.uploads.length >= 1 && s.uploads.every((v) => v.video && /^https:\/\/3speak\.tv\/watch\?v=/.test(v.url))); });
    t('build: Pixagram inbox, wallet and coins', () => {
      const s = by['pixagram:mes'], m = by['pixagram:mathiew'];
      assert.ok(s.stats.followers >= 15 && m.stats.followers >= 84);
      assert.ok(s.inbox.some((x) => x.kind === 'comment' && /^https:\/\/pixagram\.com\/[a-z0-9-]+\/@/.test(x.url)) && s.inbox.some((x) => x.kind === 'follow') && !s.inbox.some((x) => x.kind === 'reply'));
      assert.strictEqual(s.inbox.filter((x) => x.kind === 'transfer').length, 2); assert.ok(m.inbox.some((x) => x.kind === 'reblog'));
      assert.ok(!m.inbox.some((x) => x.kind === 'transfer'), 'coins mathiew sent are not in the inbox');
      assert.ok(s.extra.pixWallet.power > 0 && s.extra.pendingPxs >= 0 && s.extra.unread === undefined);
      assert.ok(s.uploads.length && s.uploads.every((v) => v.cur === 'PXS' && /^https:\/\/pixagram\.com\/[a-z0-9-]+\/@/.test(v.url) && !/^data:/.test(v.thumb)));
      assert.ok(!/peakd\.com\/@|data:image/.test(JSON.stringify([s, m])), 'no Hive links, no data pictures');
      assert.ok(/Private messages are not here/.test(s.notes[0]));
    });
    t('build: Substack numbers, posts and comments', () => { const s = by['substack:mes']; assert.ok(s.stats.followers > 1000 && s.extra.subscribers > 500 && s.uploads.length === 15); assert.ok(s.inbox.length >= 3 && s.inbox.some((x) => x.own) && s.inbox.every((x) => x.kind === 'comment')); });
    t('build: inbox texts are clipped', () => d.sources.forEach((s) => (s.inbox || []).forEach((x) => assert.ok(x.text.length <= 600))));

    global.fetch = fakeFetch({ down: /bitchute|rumble/ });
    const d2 = await api.build({});
    t('build: a platform that is down only fails itself', () => { d2.sources.forEach((s) => { if (/bitchute|rumble/.test(s.p)) { assert.ok(!s.ok && /ENOTFOUND/.test(s.error)); } else assert.ok(s.ok, s.p); }); });

    // handler: Upstash cache, daily snapshot, stale fallback
    const R = fakeRedis();
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'; process.env.UPSTASH_REDIS_REST_TOKEN = 'x';
    const route = (opts) => async (url, init) => /redis\.test/.test(url) ? R.fetch(url, init) : fakeFetch(opts)(url, init);
    global.fetch = route();
    const r1 = res(); await api({ query: {} }, r1);
    t('handler: 200, private, history written', () => {
      assert.strictEqual(r1.code, 200); assert.strictEqual(r1.headers['Cache-Control'], 'private, no-store');
      assert.ok(R.db['dash:data']); const day = Object.keys(R.db).find((k) => /^dash:day:\d{4}-\d\d-\d\d$/.test(k)); assert.ok(day);
      assert.ok(JSON.parse(R.db[day])['yt:mes'].f > 0); assert.strictEqual(r1.body.history.length, 1);
    });
    global.fetch = route({ down: /bitchute/ });
    const r2 = res(); await api({ query: { refresh: '1' } }, r2);
    t('handler: refresh within a minute reuses the stored data', () => assert.strictEqual(r2.body.generated, r1.body.generated));
    const stored = JSON.parse(R.db['dash:data']); stored.generated = new Date(Date.now() - 20 * 6e4).toISOString(); R.db['dash:data'] = JSON.stringify(stored);
    const r3 = res(); await api({ query: {} }, r3);
    t('handler: a failed source keeps its last good numbers, marked stale', () => { const b = r3.body.sources.find((s) => s.p === 'bitchute'); assert.ok(b.ok && b.stale && /ENOTFOUND/.test(b.error) && b.stats.followers > 0); });
    t('handler: stale numbers are not written into the day snapshot', () => { const day = Object.keys(R.db).find((k) => /^dash:day:/.test(k)); assert.ok(!JSON.parse(R.db[day])['bitchute:mes']); });

    // Instagram: numbers, comments and messages; the token is renewed, kept in Upstash and never shows in the answer
    const ig = (d) => d.sources.find((s) => s.p === 'instagram');
    t('Instagram without a token says what is needed', () => assert.deepStrictEqual([ig(d).ok, ig(d).needs, ig(d).stats.followers], [true, ['INSTAGRAM_ACCESS_TOKEN'], null]));
    const o = {}, withIg = (o) => async (url, init) => /graph\.instagram/.test(url) ? igFetch(o)(url) : route()(url, init);
    global.fetch = withIg(o); const i1 = await api.build({ INSTAGRAM_ACCESS_TOKEN: 'IGSECRET' });
    t('Instagram numbers + inbox', () => { const s = ig(i1); assert.strictEqual(s.stats.followers, 321); assert.strictEqual(s.uploads[0].likes, 7); assert.deepStrictEqual(s.inbox.map((x) => [x.kind, x.author, x.own]), [['comment', 'fan', false], ['message', 'fan', false], ['message', 'matheasysolutions', true]]); assert.ok(!/SECRET/.test(JSON.stringify(i1))); });
    const k = JSON.parse(R.db['dash:igtok']); k.at -= 8 * 864e5; R.db['dash:igtok'] = JSON.stringify(k);
    const o2 = { noMsg: 1 }; global.fetch = withIg(o2); const i2 = await api.build({ INSTAGRAM_ACCESS_TOKEN: 'IGSECRET' });
    t('Instagram token renewed after a week; missing message permission is only a note', () => { assert.ok(/refresh_access_token IGSECRET/.test(o2.seen[0]) && o2.seen.slice(1).every((x) => / NEWTOK$/.test(x))); assert.strictEqual(JSON.parse(R.db['dash:igtok']).t, 'NEWTOK'); assert.ok(ig(i2).ok && ig(i2).notes.some((n) => /Messages could not/.test(n))); });
    global.fetch = withIg({ bad: 1 }); const i3 = await api.build({ INSTAGRAM_ACCESS_TOKEN: 'IGSECRET' });
    t('Instagram refusal never leaks the token', () => { assert.ok(!ig(i3).ok && /refused the token/.test(ig(i3).error)); assert.ok(!/SECRET|NEWTOK/.test(JSON.stringify(i3))); });

    // Meta's newer Unified Login token: other host, account id looked up, never renewed or stored
    const uni = (o) => async (url, init) => {
      if (!/graph\.(facebook|instagram)\.com/.test(url)) return route()(url, init);
      const u = new URL(url), f = u.searchParams.get('fields') || '', p = u.pathname.replace('/v27.0/', ''); (o.seen = o.seen || []).push(u.hostname + ' ' + p);
      const ok = (j) => ({ ok: true, status: 200, text: async () => JSON.stringify(j) }), no = (m) => ({ ok: false, status: 400, text: async () => JSON.stringify({ error: { type: 'OAuthException', message: m } }) });
      if (p === 'me/assigned_instagram_accounts') return ok({ data: o.accounts || [{ id: '77', username: 'other' }, { id: '99', username: 'matheasysolutions' }] });
      if (p === '99') return ok({ id: '99', username: 'matheasysolutions', followers_count: 321, media_count: 44 });
      if (p === '99/media') return o.noCaption && /caption/.test(f) ? no('caption') : ok(IGX.media);
      if (p === '99/conversations') return o.noMsg ? no('Turned off EAASECRET') : ok(IGX.conv);
      return p === 'm1/comments' ? ok(IGX.comments) : no('unexpected ' + p);
    };
    const kept = R.db['dash:igtok'], U = { INSTAGRAM_ACCESS_TOKEN: 'EAASECRET' };
    const u1 = {}; global.fetch = uni(u1); const j1 = await api.build(U);
    t('Unified Login token: right host and account, not renewed', () => { const s = ig(j1); assert.ok(s.ok, s.error); assert.strictEqual(s.stats.followers, 321); assert.deepStrictEqual(s.inbox.map((x) => x.kind), ['comment', 'message', 'message']); assert.ok(u1.seen.every((x) => /^graph\.facebook\.com /.test(x) && !/refresh/.test(x))); assert.strictEqual(R.db['dash:igtok'], kept); });
    global.fetch = uni({ noMsg: 1, noCaption: 1 }); const j2 = await api.build(U);
    t('Unified Login: refused messages / captions keep the rest, and the reason shows without the token', () => { const s = ig(j2); assert.ok(s.ok && s.uploads.length === 2); assert.ok(s.notes.some((n) => /Instagram says: Turned off \*\*\*/.test(n))); assert.ok(!/EAASECRET/.test(JSON.stringify(j2))); });
    global.fetch = uni({ accounts: [] }); const j3 = await api.build(U);
    t('Unified Login: a key without our account says so', () => assert.ok(!ig(j3).ok && /does not include @matheasysolutions/.test(ig(j3).error)));

    t('middleware gates the page and its data', () => { const m = fs.readFileSync(path.join(ROOT, 'mes.fm', 'middleware.js'), 'utf8'); ["'/dashboard'", "'/dashboard/:path*'", "'/api/dashboard'"].forEach((x) => assert.ok(m.indexOf(x) > 0, x)); });
    t('sample has every source', () => { const s = api.sample(Date.now()); assert.ok(s.sample); assert.strictEqual(s.sources.length, d.sources.length); assert.ok(s.history.length >= 30); });
    t('page sample file exists', () => { const s = JSON.parse(fs.readFileSync(path.join(ROOT, 'mes.fm', 'dashboard', 'data', 'sample.json'), 'utf8')); assert.ok(s.sample); });
  } finally { global.fetch = realFetch; }
  console.log(process.exitCode ? 'FAILED' : 'ok', n, 'checks');
})();
