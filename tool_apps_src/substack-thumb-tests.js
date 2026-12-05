// node tool_apps_src/substack-thumb-tests.js  -- mes.fm/api/substack-thumb.js (no network: DNS + fetch are stubbed)
'use strict';
const S = require('../mes.fm/api/substack-thumb.js');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };

// links
ok(JSON.stringify(S.parseLink('https://911revision.substack.com/p/25-years-later?utm_source=x')) === JSON.stringify({ host: '911revision.substack.com', slug: '25-years-later', custom: false }), 'pub link');
ok(S.parseLink('https://open.substack.com/pub/911revision/p/abc-def?r=1').host === '911revision.substack.com', 'open link');
ok(S.parseLink('https://substack.com/home/post/p-227945650').id === '227945650', 'by id');
ok(S.parseLink('https://substack.com/@someone/p-12345').id === '12345', '@ by id');
ok(S.parseLink('https://www.astralcodexten.com/p/highlights/').custom === true, 'custom domain');
ok(S.parseLink('https://example.com/about') === null, 'not a post');
ok(S.parseLink('http://127.0.0.1/p/x') === null, 'ip refused');
ok(S.parseLink('https://localhost/p/x') === null, 'localhost refused');
ok(S.parseLink('ftp://a.substack.com/p/x') === null, 'ftp refused');
ok(S.apiUrl({ host: 'a.substack.com', slug: 'x-y' }) === 'https://a.substack.com/api/v1/posts/x-y', 'api url');
ok(S.apiUrl({ id: '5' }) === 'https://substack.com/api/v1/posts/by-id/5', 'api by id');

// pictures
ok(S.imgOk('https://substackcdn.com/image/fetch/x') && S.imgOk('https://i.ytimg.com/vi/a/b.jpg'), 'img hosts ok');
ok(!S.imgOk('https://evil.com/x.png') && !S.imgOk('http://substackcdn.com/x') && !S.imgOk('https://substackcdn.com.evil.com/x'), 'img hosts refused');
const V = { id: '3ae616bb-a98d-428f-a896-65d06de599ac', post_id: 227945650, thumbnail_id: 1796471418 };
ok(S.uploadPoster(V) === 'https://substack-video.s3.amazonaws.com/video_upload/post/227945650/3ae616bb-a98d-428f-a896-65d06de599ac/transcoded-1796471418.png', 'poster built');
ok(/transcoded-00001\.png$/.test(S.uploadPoster(Object.assign({}, V, { thumbnail_id: 1 }))), 'poster padded');
ok(S.uploadPoster({ thumbnail_url: 'https://substack-video.s3.amazonaws.com/a.png' }) === 'https://substack-video.s3.amazonaws.com/a.png', 'thumbnail_url wins');
ok(S.uploadPoster({ id: '../x', post_id: 1, thumbnail_id: 1 }) === '', 'bad id refused');

// body scan
const body = '<div class="youtube-wrap" data-attrs="{&quot;videoId&quot;:&quot;CV0F34ifJgo&quot;}"></div><a href="https://youtu.be/dQw4w9WgXcQ">x</a>'
  + '<iframe src="https://www.youtube.com/embed/CV0F34ifJgo"></iframe><div data-attrs="{&quot;mediaUploadId&quot;:&quot;79f57c53-b977-4a15-9a1f-02925a00c1da&quot;}"></div>';
const sc = S.scanBody(body);
ok(sc.yt.join() === 'CV0F34ifJgo,dQw4w9WgXcQ', 'youtube ids, de-duplicated');
ok(sc.up.join() === '79f57c53-b977-4a15-9a1f-02925a00c1da', 'inline upload ids');

// items
const post = { id: 1, slug: 's', publication_id: 9, title: 'T', canonical_url: 'https://a.substack.com/p/s', video_upload_id: V.id, videoUpload: Object.assign({ width: 1280, height: 720 }, V), body_html: body, cover_image: 'https://substack-video.s3.amazonaws.com/c.png' };
const b1 = S.buildItems(post, [{ id: '79f57c53-b977-4a15-9a1f-02925a00c1da', post_id: 1, thumbnail_id: 1, width: 772, height: 360 }]);
ok(b1.hasVideo && b1.items.length === 4, 'post video + inline + 2 youtube');
ok(b1.items[0].sizes[0].label === 'Original (1280×720)' && b1.items[0].sizes.length === 3, 'sizes');
ok(b1.items.every((it) => it.kind === 'youtube' || it.sizes.every((s) => S.imgOk(s.url))), 'every picture on an allowed host');
const b2 = S.buildItems({ id: 1, publication_id: 1, title: 'x', cover_image: 'https://substack-post-media.s3.amazonaws.com/p.jpg' }, []);
ok(!b2.hasVideo && b2.items[0].kind === 'cover', 'no video -> cover');
ok(S.buildItems({ cover_image: 'https://evil.com/a.png' }, []).items.length === 0, 'bad cover dropped');
ok(S.looksLikePost(post) && !S.looksLikePost({ hello: 1 }) && !S.looksLikePost([]), 'looksLikePost');

// handler with stubs
function run(u, get, resolve) {
  return new Promise((done) => {
    const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, send(b) { done({ code: this.c, h: this.h, body: JSON.parse(b) }); } };
    S.handler({ method: 'GET', query: { u }, headers: {} }, res, { rateOk: async () => true, resolve: resolve || (async (h, t) => (t === 'A' ? ['104.18.1.1'] : [])), get });
  });
}
const json = (o) => ({ status: 200, headers: {}, body: Buffer.from(JSON.stringify(o)) });
(async () => {
  const seen = [];
  let r = await run('https://a.substack.com/p/s', async (url) => { seen.push(url); return /video\/upload/.test(url) ? json({ id: '79f57c53-b977-4a15-9a1f-02925a00c1da', post_id: 1, thumbnail_id: 1 }) : json(post); });
  ok(r.code === 200 && r.body.items.length === 4 && /s-maxage/.test(r.h['Cache-Control']), 'handler ok + cached');
  ok(seen[1] === 'https://a.substack.com/api/v1/video/upload/79f57c53-b977-4a15-9a1f-02925a00c1da', 'inline upload looked up on the same host');
  r = await run('https://substack.com/home/post/p-1', async () => json({ post }));
  ok(r.code === 200 && r.body.title === 'T', 'by-id answer unwrapped');
  r = await run('https://www.example.org/p/s', async () => json({ hello: 1 }));
  ok(r.code === 400 && /does not look like a Substack/.test(r.body.error), 'custom non-substack refused');
  r = await run('https://a.substack.com/p/s', async () => ({ status: 404, headers: {}, body: null }));
  ok(r.code === 404 && r.h['Cache-Control'] === 'no-store', '404');
  r = await run('https://a.substack.com/p/s', async () => json(post), async () => ['10.0.0.1']);
  ok(r.code === 504 || r.code === 502, 'private address refused');
  r = await run('https://a.substack.com/p/s', async (url) => (/a\.substack/.test(url) ? { status: 301, headers: { location: 'http://b.substack.com/x' }, body: null } : json(post)));
  ok(r.code >= 500, 'redirect to http refused');
  r = await run('https://example.com/about', async () => json(post));
  ok(r.code === 400, 'not a post link');
  console.log(bad ? bad + ' of ' + n + ' FAILED' : 'all ' + n + ' passed');
  process.exit(bad ? 1 : 0);
})();
