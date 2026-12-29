// node tool_apps_src/watch-tests.js
const assert = require('assert');
const W = require('./watch/lib.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); n++; };

let it = W.item('https://youtu.be/dQw4w9WgXcQ?t=1m5s');
eq([it.k, it.id, it.s, W.mode(it)], ['youtube', 'dQw4w9WgXcQ', 65, 'yt'], 'youtu.be + t');
ok(it.th.includes('dQw4w9WgXcQ'), 'yt thumb');
it = W.item('youtube.com/shorts/dQw4w9WgXcQ'); eq(W.mode(it), 'yt', 'shorts');
it = W.item('https://3speak.tv/watch?v=mes/abcdefgh'); eq([it.k, it.id, W.mode(it)], ['3speak', 'mes/abcdefgh', 'hls'], '3speak');
it = W.item('https://3speak.tv/@cahlen/wizards-log---november-8th-310'); eq([it.k, it.id], ['3speak', 'cahlen/wizards-log---november-8th-310'], '3speak new @user/permlink link');
it = W.item('https://odysee.com/@mestruth:9/my-video:3'); eq([W.mode(it), it.id], ['odysee', '@mestruth:9/my-video:3'], 'odysee video');
it = W.item('https://odysee.com/@mestruth:9'); eq(W.mode(it), 'open', 'odysee channel = open');
it = W.item('https://rumble.com/embed/v4abc12/'); eq(W.mode(it), 'embed', 'rumble embed');
it = W.item('https://rumble.com/v4xyz-some-title.html'); eq(W.mode(it), 'open', 'rumble page');
it = W.item('https://www.bitchute.com/video/AbCdEf123456/'); eq(W.mode(it), 'bitchute', 'bitchute own player'); eq(W.canSpeed(it), true, 'bitchute speed'); W.noBC[it.key] = 1; eq(W.mode(it), 'embed', 'bitchute fallback'); delete W.noBC[it.key];
{ const bm = require('../mes.fm/api/bitchute-media.js'); eq([bm.okMedia('https://seed1.bitchute.com/a/b.mp4'), bm.okMedia('https://evil.com/b.mp4'), bm.okMedia('http://seed1.bitchute.com/b.mp4'), bm.okMedia('https://bitchute.com.evil.io/b.mp4')], [true, false, false, false], 'bitchute media url check'); }
it = W.item('https://vimeo.com/1246902394/1608648b3d'); eq([W.mode(it), it.id, it.e, W.canSpeed(it), W.siteName(it)], ['vimeo', '1246902394', 'https://player.vimeo.com/video/1246902394?h=1608648b3d&dnt=1&playsinline=1', true, 'Vimeo'], 'vimeo unlisted');
it = W.item('https://vimeo.com/user187376030'); eq(W.mode(it), 'open', 'vimeo profile');
eq([W.vmSpeed(3.05), W.vmSpeed(0.25)], [2, 0.5], 'vimeo speed range');
it = W.item('https://x.com/mes/status/1234567890123'); eq(W.mode(it), 'xvid', 'x');
it = W.item('https://example.com/clip.mp4'); eq([W.mode(it), it.t], ['file', 'clip.mp4'], 'direct');
ok(W.item('notalink').err, 'bad link');
ok(W.canSpeed(W.item('https://youtu.be/dQw4w9WgXcQ')) && !W.canSpeed(W.item('https://rumble.com/embed/v4abc12/')), 'canSpeed');
eq(W.ytSpeed(3), 2, 'yt speed cap'); eq(W.SPEED_MAX, 16, 'own player max');

const m = W.parseMany('https://youtu.be/dQw4w9WgXcQ\nhttps://www.youtube.com/watch?v=dQw4w9WgXcQ, https://3speak.tv/watch?v=mes/x1 hello ftp://x.y/z');
eq(m.items.length, 2, 'dedupe + parse many'); eq(m.errors.length, 1, 'ftp error');

let a = W.parseMany('youtu.be/AAAAAAAAAAA youtu.be/BBBBBBBBBBB youtu.be/CCCCCCCCCCC').items;
let q = W.add([], a);
eq(q.map(x => x.id), ['AAAAAAAAAAA', 'BBBBBBBBBBB', 'CCCCCCCCCCC'], 'add');
eq(W.add(q, [a[1]]).length, 3, 'no dup');
eq(W.add([a[0]], [a[2]], true).map(x => x.id), ['CCCCCCCCCCC', 'AAAAAAAAAAA'], 'atFront');
eq(W.move(q, 0, 2).map(x => x.id), ['BBBBBBBBBBB', 'CCCCCCCCCCC', 'AAAAAAAAAAA'], 'move');
eq(W.remove(q, a[1].key).length, 2, 'remove'); eq(W.indexOf(q, a[2].key), 2, 'indexOf');

let h = W.touch([], a[0], 100, 600, 1000);
eq([h[0].pos, h[0].at], [100, 1000], 'touch');
eq(W.resumeAt(a[0], h[0]), 97, 'resume');
eq(W.resumeAt(a[0], { pos: 10, dur: 600 }), 0, 'too early');
h = W.touch(h, a[0], 595, 600); eq(h.length, 1, 'touch replaces'); ok(W.done(h[0]), 'done'); eq(W.resumeAt(a[0], h[0]), 0, 'finished restarts');
eq(W.resumeAt({ s: 30 }, { pos: 200, dur: 600 }), 30, 'link t wins');
eq(W.pct({ pos: 150, dur: 600 }), 25, 'pct');

let s = W.shareUrl('https://mes.fm/watch', [a[0]], 42.7);
eq(W.fromQuery(s.split('?')[1]), { links: ['https://www.youtube.com/watch?v=AAAAAAAAAAA'], t: 42, name: '' }, 'share one');
s = W.shareUrl('https://mes.fm/watch', a);
eq(W.fromQuery('?' + s.split('?')[1]).links.length, 3, 'share many');
eq(W.atTime(a[0], 90.4), 'https://www.youtube.com/watch?v=AAAAAAAAAAA&t=90s', 'atTime');
eq([W.fmt(65), W.fmt(3725)], ['1:05', '1:02:05'], 'fmt');
eq(W.ago(0, 3 * 3600e3), '3 h ago', 'ago');
// playlists, own lists, zoom
let pm = W.parseMany('https://www.youtube.com/playlist?list=PLai3U8-WIK0FfZ_7hUuyO7xN8lp5oaDiu https://youtu.be/dQw4w9WgXcQ?list=PLabcdefghij https://x.com/a?list=PLzzzzzzzzzz');
eq(pm.playlists, ['PLai3U8-WIK0FfZ_7hUuyO7xN8lp5oaDiu', 'PLabcdefghij'], 'playlist ids, youtube only');
eq(pm.items.filter(x => x.k === 'youtube').map(x => x.id), ['dQw4w9WgXcQ'], 'a playlist page adds no item, watch?v=&list= keeps its video');
eq(W.playlistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=RDdQw4w9WgXcQ'), '', 'radio mix ignored');
let nl = W.newList('Fav', [W.item('https://youtu.be/dQw4w9WgXcQ')], 5); ok(nl.id && nl.items.length === 1 && W.findList([nl], nl.id) === nl, 'newList/findList');
eq(W.clampZoom({ k: 2, x: 900, y: -900 }, 400, 225), { k: 2, x: 200, y: -112.5 }, 'clampZoom keeps it covering');
eq(W.clampZoom({ k: 0.5, x: 10 }, 400, 225), { k: 1, x: 0, y: 0 }, 'no zoom out below 1');
eq(W.fillZoom(1600, 720), 1.25, 'fill a 20:9 screen');
s = W.shareUrl('https://mes.fm/watch', [a[0]], 0, 'My list'); eq(W.fromQuery(s.split('?')[1]).name, 'My list', 'named list link');
// channels
eq(['@veritasium','https://www.youtube.com/@mes/videos','youtube.com/channel/UCUUBq1GPBvvGNz7dpgO14Ow','https://x.com/@mes','https://www.youtube.com/watch?v=dQw4w9WgXcQ','@a'].map(W.channelRef), ['@veritasium','@mes','UCUUBq1GPBvvGNz7dpgO14Ow','','',''], 'channelRef');
let pc = W.parseMany('@veritasium https://youtu.be/dQw4w9WgXcQ youtube.com/@mes');
eq([pc.channels, pc.items.length], [['@veritasium','@mes'], 1], 'parseMany channels');
// sync merge
const V = (id, t) => Object.assign(W.item('https://youtu.be/' + id), t ? { t } : {});
const A = V('AAAAAAAAAAA'), B = V('BBBBBBBBBBB'), C = V('CCCCCCCCCCC'), Dv = V('DDDDDDDDDDD');
let base = W.snap({ q: [A, B], saved: [A], lists: [{ id: 'l1', name: 'One', items: [A] }], chans: [{ k: '@x', n: 'X' }] });
let mine = W.snap({ q: [A, B, C], saved: [], lists: [{ id: 'l1', name: 'One renamed', items: [A, C] }], chans: [{ k: '@x', n: 'X' }] });
let theirs = W.snap({ q: [B, A, Dv], saved: [A, B], lists: [{ id: 'l1', name: 'One', items: [A, Dv] }, { id: 'l2', name: 'Two', items: [B] }], chans: [] });
let mg = W.merge3(base, mine, theirs);
eq(mg.q.map(x => x.id[0]).join(''), 'BCAD', 'merge q: their order, my new item after the one it followed');
ok(mg.q.length === 4 && mg.q.some(x => x.id === 'CCCCCCCCCCC') && mg.q.some(x => x.id === 'DDDDDDDDDDD'), 'merge q keeps new items from both sides');
eq(mg.saved.map(x => x.id), ['BBBBBBBBBBB'], 'merge saved: removed here stays removed, added there kept');
eq(mg.chans, [], 'merge chans: removed there stays removed');
eq(mg.lists.map(l => [l.id, l.name, l.items.map(x => x.id[0]).join('')]), [['l1', 'One renamed', 'ACD'], ['l2', 'Two', 'B']], 'merge lists: rename + items both sides + new list');
ok(mg.lists[0].items.length === 3, 'list items from both sides');
eq(W.merge3(base, base, theirs), theirs, 'mine untouched -> theirs');
eq(W.merge3(base, mine, base), mine, 'theirs untouched -> mine');
// history: newest wins, a delete only sticks if the other side did not watch it again
const hb = [Object.assign({}, A, { pos: 10, dur: 100, at: 100 }), Object.assign({}, B, { pos: 5, dur: 100, at: 90 })];
const hm = [Object.assign({}, A, { pos: 50, dur: 100, at: 200 })];                 // B removed here
const ht = [Object.assign({}, B, { pos: 5, dur: 100, at: 90 }), Object.assign({}, A, { pos: 20, dur: 100, at: 150 })];
let hh = W.merge3({ hist: hb }, { hist: hm }, { hist: ht }).hist;
eq(hh.map(x => [x.id[0], x.pos]), [['A', 50]], 'history merge');
ht[0].at = 300; hh = W.merge3({ hist: hb }, { hist: hm }, { hist: ht }).hist;
eq(hh.map(x => x.id[0]), ['B', 'A'], 'watched again elsewhere -> kept');
let ad = W.mergeAdd(W.snap({ q: [A], saved: [], lists: [], chans: [] }), W.snap({ q: [B], saved: [C], lists: [], chans: [{ k: '@y' }] }));
eq([ad.added, ad.data.q.length], [3, 2], 'mergeAdd adds, removes nothing');
eq(W.readFile(W.fileText(base)), base, 'file round trip');
ok(W.readFile('') === null, 'empty file = nothing yet');
// YouTube Data API answers (signed in)
const pv = W.ytFromApi({ snippet: { title: 'My secret', resourceId: { videoId: 'abcdefghijk' }, thumbnails: { medium: { url: 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg' } } }, contentDetails: { videoId: 'abcdefghijk' }, status: { privacyStatus: 'private' } });
eq([pv.key, pv.t, pv.pv, pv.k], ['youtube:abcdefghijk', 'My secret', 1, 'youtube'], 'private item kept, marked');
const other = W.ytFromApi({ snippet: { title: 'Private video', resourceId: { videoId: 'bbbbbbbbbbb' } }, status: { privacyStatus: 'private' } });
eq([other.t, other.pv], ['', 1], "someone else's private video: no title, marked");
eq(W.ytFromApi({ snippet: { title: 'Deleted video', resourceId: { videoId: 'ccccccccccc' } }, status: { privacyStatus: 'privacyStatusUnspecified' } }), null, 'deleted dropped');
eq(W.ytFromApi({ snippet: { title: 'U', resourceId: { videoId: 'ddddddddddd' } }, status: { privacyStatus: 'unlisted' } }).ul, 1, 'unlisted marked');
eq(W.ytFromApi({ snippet: { resourceId: { videoId: 'bad' } } }), null, 'bad id dropped');
eq(W.ytListsFromApi({ items: [{ id: 'PLabcdefghij12', snippet: { title: 'Mine' }, contentDetails: { itemCount: 4 }, status: { privacyStatus: 'private' } }, { id: 'x' }] }).map(p => [p.name, p.n, p.privacy]), [['Mine', 4, 'private']], 'playlists answer');
ok(/not switched on/.test(W.ytApiError(403, { error: { errors: [{ reason: 'accessNotConfigured' }] } })), 'API off message');
ok(/sign in again/.test(W.ytApiError(401, {})), '401 message');
ok(/limit/.test(W.ytApiError(403, { error: { errors: [{ reason: 'quotaExceeded' }] } })), 'quota message');
// tracking codes
eq(W.item('https://rumble.com/embed/v5abc/?pub=4&utm_source=x').u, 'https://rumble.com/embed/v5abc/', 'rumble pub + utm dropped');
eq(W.item('https://x.com/mes/status/123?s=20&t=abc').u, 'https://x.com/mes/status/123', 'x s / t dropped');
eq(W.item('https://odysee.com/@mestruth:9/vid:3?r=abc&src=twitter').u, 'https://odysee.com/@mestruth:9/vid:3', 'odysee referral dropped');
eq(W.clean('https://example.com/a.mp4?sig=1&utm_source=z#x'), 'https://example.com/a.mp4?sig=1#x', 'file link keeps its own params');
eq(W.item('https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=x&t=30').s, 30, 'youtube start kept');
W.keepTrack = true; eq(W.item('https://x.com/mes/status/123?s=20').u, 'https://x.com/mes/status/123?s=20', 'keep when asked'); W.keepTrack = false;
// what to back up
(function () {
	var mine = { q: [{ key: 'a' }], saved: [{ key: 's' }], chans: [], hist: [{ key: 'h' }], lists: [{ id: 'L1', name: 'one', items: [] }, { id: 'L2', name: 'two', items: [{ key: 'x' }] }] };
	var sel = { hist: false, saved: false, off: { L2: 1 } };
	var p = W.pick(mine, sel); ok(p.part && !p.saved && !p.hist && p.lists.length === 1 && p.q.length === 1, 'pick leaves out unticked parts');
	ok(W.pick(mine, {}) === mine, 'pick: nothing unticked = everything');
	var remote = { q: [], saved: [{ key: 'r' }], hist: [{ key: 'rh' }], lists: [{ id: 'L2', name: 'two remote', items: [] }, { id: 'L3', name: 'three', items: [] }], chans: [] };
	var merged = W.merge3({ q: [], saved: [], lists: [], chans: [], hist: [] }, W.mask(mine, remote, sel), remote);
	eq(merged.saved, [{ key: 'r' }], 'other copy of an unticked part untouched');
	eq(W.findList(merged.lists, 'L2').name, 'two remote', 'other copy of an unticked playlist untouched');
	var back = W.mask(merged, mine, sel);
	eq(back.saved, [{ key: 's' }], 'unticked part here not replaced'); eq(W.findList(back.lists, 'L2').items.length, 1, 'unticked playlist here not replaced');
	ok(!!W.findList(back.lists, 'L3'), 'new playlist from the other device arrives');
	var rep = W.replaceWith(mine, p); eq(rep.saved, [{ key: 's' }], 'replace with a partial backup keeps what it lacks'); ok(!!W.findList(rep.lists, 'L2'), 'replace keeps unticked playlist');
})();
/* files from this computer */
(function () {
	var f = { name: 'Holiday 2026.mp4', size: 123456789, lastModified: 1700000000000, type: 'video/mp4' };
	var it = W.localItem(f), again = W.localItem({ name: f.name, size: f.size, lastModified: f.lastModified });
	ok(it.k === 'local' && W.mode(it) === 'local' && W.canSpeed(it), 'local file plays in our own player with speed');
	eq(it.key, again.key, 'the same file dropped again = the same item (keeps its resume point)');
	ok(it.key !== W.localItem({ name: f.name, size: 5, lastModified: 1 }).key, 'another file with the same name is a different item');
	ok(W.siteName(it) === 'On this computer' && W.label(it) === 'Holiday 2026.mp4', 'local label');
	ok(W.isMediaFile('a.MKV', '') && W.isMediaFile('x', 'audio/mpeg') && !W.isMediaFile('pic.jpg', 'image/jpeg'), 'media file test');
	ok(W.size(123456789) === '123 MB' && W.size(2.5e9) === '2.5 GB', 'file size');
	var yt = W.item('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
	ok(W.shareUrl('https://mes.fm/watch', [it, yt]).indexOf('local') < 0, 'share links leave local files out');
	var sn = W.snap({ q: [it, yt], saved: [it], lists: [{ id: 'l', name: 'n', items: [it, yt] }], chans: [], hist: [it] }, true);
	ok(sn.q.length === 1 && !sn.saved.length && sn.lists[0].items.length === 1 && !sn.hist.length, 'sync / Hive backups leave local files out');
})();
(function () {
	ok(W.isFileName('CahlenLee_20261118_PlasmaMachineBasics.mp4') && W.isFileName('') && !W.isFileName('Plasma Machine Basics'), 'file-name titles are spotted');
	var c = W.parseSubs('\uFEFF1\r\n00:00:04,790 --> 00:00:07,849\r\nHey <i>everyone</i>,\r\nhere\r\n\r\n2\r\n00:00:08,029 --> 00:00:09,949\r\nnext\r\n');
	ok(c.length === 2 && Math.abs(c[0].s - 4.79) < 1e-6 && c[0].t === 'Hey everyone,\nhere' && Math.abs(c[1].e - 9.949) < 1e-6, 'SRT parsed');
	var v = W.parseSubs('WEBVTT\n\n00:01.500 --> 00:03.000 line:80%\nhi\n\n01:00:00.000 --> 01:00:01.000\nlate');
	ok(v.length === 2 && v[0].s === 1.5 && v[1].s === 3600, 'VTT parsed');
	ok(W.cueAt(c, 5) === 'Hey everyone,\nhere' && W.cueAt(c, 7.9) === '' && W.cueAt(c, 9) === 'next', 'caption at a time');
	ok(W.pillPlace(null) === null && W.pillPlace({}) === null && W.pillPlace({ x: 'a', y: 1 }) === null, 'time-left pill: no saved place');
	ok(W.pillPlace({ x: 140, y: -3 }).x === 100 && W.pillPlace({ x: 140, y: -3 }).y === 0, 'time-left pill: kept inside the picture');
	ok(W.pillPct(50, 30, 200, 60).x === 25 && W.pillPct(50, 30, 200, 60).y === 50 && W.pillPct(5, 5, 0, -2).x === 0, 'time-left pill: place in %');
	ok(W.capPlace({ y: 200, x: -5, sz: 'q' }).y === 92 && W.capPlace({}).y === 86 && W.capPlace({ x: -5 }).x === 10 && W.capPlace({}).sz === 'm', 'caption place clamped');
	ok(W.capName(12) === 'top' && W.capName(86) === 'bottom' && W.capName(60) === 'custom', 'caption preset names');
})();
(function () {
	var it = W.item('https://x.com/TuckerCarlson/status/2123237569076810167');
	ok(W.mode(it) === 'xvid' && W.canSpeed(it), 'x own player + speed'); W.noX[it.key] = 1; ok(W.mode(it) === 'embed' && !W.canSpeed(it), 'x falls back to the embed'); delete W.noX[it.key];
	var vs = [{ url: 'a', w: 480 }, { url: 'b', w: 640 }, { url: 'c', w: 1280 }, { url: 'd', w: 1920 }];
	ok(W.xPick(vs, 400) === 'a' && W.xPick(vs, 700) === 'b' && W.xPick(vs, 1300) === 'c' && W.xPick(vs, 3000) === 'd' && W.xPick([], 500) === '', 'x picks the mp4 for the player size');
	var xm = require('../mes.fm/api/x-media.js');
	ok(xm.okMedia('https://video.twimg.com/a/vid/avc1/1280x720/x.mp4') && !xm.okMedia('https://video.twimg.com/a/pl/x.m3u8') && !xm.okMedia('https://evil.com/x.mp4') && !xm.okMedia('http://video.twimg.com/x.mp4'), 'x media url check');
	ok(xm.token('2123237569076810167').length > 5 && /^[0-9a-z]+$/.test(xm.token('2123237569076810167')), 'x token');
	var j = { text: 'Look at this &amp; that https://t.co/abc', display_text_range: [0, 23], user: { name: 'Bob' }, mediaDetails: [{ type: 'video', media_url_https: 'https://pbs.twimg.com/m.jpg', video_info: { duration_millis: 61000, variants: [
		{ content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/a/pl/x.m3u8' }, { content_type: 'video/mp4', bitrate: 10368000, url: 'https://video.twimg.com/a/vid/avc1/1920x1080/d.mp4' },
		{ content_type: 'video/mp4', bitrate: 832000, url: 'https://video.twimg.com/a/vid/avc1/640x360/b.mp4' }, { content_type: 'video/mp4', bitrate: 2176000, url: 'https://evil.com/vid/1280x720/c.mp4' }] } }] };
	var r = xm.parse(j, '1');
	ok(r.title === 'Look at this & that (Bob)' && r.thumb === 'https://pbs.twimg.com/m.jpg' && r.dur === 61 && r.variants.length === 2 && r.variants[0].w === 640 && /640x360/.test(r.url), 'x answer parsed (hls / foreign links dropped)');
	var q = xm.parse({ text: 'quote', user: { name: 'A' }, quoted_tweet: j }, '2'); ok(/640x360/.test(q.url) && q.title === 'quote (A)', 'x video from a quoted post');
	var nv = xm.parse({ text: 'no video', user: { name: 'A' } }, '3'); ok(nv.url === '' && nv.title === 'no video (A)', 'x post without a video still gives a title');
	var bad = 0; try { xm.parse({ __typename: 'TweetTombstone' }, '4'); } catch (e) { bad = 1; } ok(bad, 'x removed post refused');
})();
{ const mk = k => ({ key: k, k: 'youtube', id: k, u: 'https://youtu.be/' + k });
  const q = ['a', 'b', 'c', 'd'].map(mk);
  eq(W.addNext(q, [mk('x'), mk('y')], 'b').map(x => x.key), ['a', 'b', 'x', 'y', 'c', 'd'], 'play next after current');
  eq(W.addNext(q, [mk('d'), mk('b')], 'b').map(x => x.key), ['a', 'b', 'd', 'c'], 'play next moves existing, keeps current');
  eq(W.addNext(q, [mk('x')], null).map(x => x.key), ['x', 'a', 'b', 'c', 'd'], 'play next with nothing playing = front');
  eq(W.rangeKeys(['a', 'b', 'c', 'd'], 'd', 'b'), ['b', 'c', 'd'], 'range backwards');
  eq(W.rangeKeys(['a', 'b'], 'z', 'b'), ['b'], 'range with lost anchor'); }
{ const c = (o) => W.calm(Object.assign({ on: true, playing: true, still: 3100, busy: false }, o));
  eq([c({}), c({ still: 2900 }), c({ playing: false }), c({ busy: true }), c({ on: false })], [true, false, false, false, false], 'buttons go away after 3 s of playing, stay while paused, dragging or in a menu'); }
{ const l = W.qList([{ w: 480, h: 270, br: 1, url: 'a' }, { w: 1280, h: 720, br: 2, url: 'b' }, { w: 1280, h: 720, br: 3, url: 'c' }, { w: 0, h: 0 }, null, { h: 1080, br: 9, url: 'd' }]);
  eq(l.map(q => q.p + q.url), ['1080d', '720c', '270a'], 'qualities: best first, one per height, the better file wins');
  eq(W.qList([{ w: 720, h: 1280 }, { w: 320, h: 568 }]).map(q => q.p), [720, 320], 'an upright video counts its short side');
  eq([W.qPick(l, 0), W.qPick(l, 720).p, W.qPick(l, 480).p, W.qPick(l, 144).p, W.qPick([], 720)], [null, 720, 270, 270, null], 'chosen quality, else the next smaller, else the smallest'); }
console.log('watch tests ok:', n);
