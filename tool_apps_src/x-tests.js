// Tests for tool_apps_src/x/lib.js (MESX, mes.fm/x). Run: node tool_apps_src/x-tests.js
'use strict';
const X = require('./x/lib.js');
let n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log('FAIL', m); } }
function eq(a, b, m) { ok(JSON.stringify(a) === JSON.stringify(b), m + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b)); }

// archive tweets.js (the shape X's data download uses)
const archive = 'window.YTD.tweets.part0 = ' + JSON.stringify([
	{ tweet: { id_str: '995453676654280704', created_at: 'Sun May 13 00:00:25 +0000 2018', full_text: 'Hello &amp; welcome https://t.co/abc https://t.co/pic',
		favorite_count: '40', retweet_count: '3', display_text_range: ['0', '30'],
		entities: { urls: [{ url: 'https://t.co/abc', expanded_url: 'https://mes.fm/911', indices: ['20', '36'] }] },
		extended_entities: { media: [{ type: 'photo', url: 'https://t.co/pic', media_url_https: 'https://pbs.twimg.com/media/DdCPbCHV0AAcQrI.jpg', indices: ['37', '53'] }, { type: 'photo', url: 'https://t.co/pic', media_url_https: 'https://pbs.twimg.com/media/X.jpg', indices: ['37', '53'] }] } } },
	{ tweet: { id_str: '1700000000000000001', created_at: 'Mon Sep 11 12:00:00 +0000 2023', full_text: '@someone yes, the towers turned to dust #911truth', in_reply_to_screen_name: 'someone', in_reply_to_status_id_str: '17', favorite_count: '0', entities: {} } },
	{ tweet: { id_str: '1700000000000000002', created_at: 'Mon Sep 11 12:01:00 +0000 2023', full_text: 'part 2 of the thread', in_reply_to_screen_name: 'MathEasySolns', entities: {} } },
	{ tweet: { id_str: '1700000000000000003', created_at: 'Mon Sep 11 12:02:00 +0000 2023', full_text: 'RT @other: something', entities: {} } },
	{ tweet: { id_str: '1700000000000000004', created_at: 'Mon Sep 11 12:03:00 +0000 2023', full_text: 'video post https://t.co/v', entities: {},
		extended_entities: { media: [{ type: 'video', url: 'https://t.co/v', media_url_https: 'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/a.jpg', indices: ['11', '24'] }] } } },
]) + ';';
const posts = X.parseArchiveJs(archive);
eq(posts.length, 5, 'archive count');
const p0 = posts[0];
eq(p0.i, '995453676654280704', 'id kept as a string');
eq(p0.t, 'Hello & welcome https://mes.fm/911', 't.co expanded, picture link dropped, entities decoded');
eq([p0.k, p0.m, p0.n, p0.l, p0.rp, p0.src], ['p', 'p', 2, 40, 3, 'a'], 'post fields');
eq(p0.d, 1526169625, 'date');
eq(posts.map((p) => p.k), ['p', 'r', 't', 's', 'p'], 'kinds');
eq([posts[1].to, posts[1].ri], ['someone', '17'], 'reply target');
eq(posts[4].m, 'v', 'video');
eq(X.picUrl(p0), 'https://pbs.twimg.com/media/DdCPbCHV0AAcQrI?format=jpg&name=small', 'picture url');
eq(X.archiveUser('window.YTD.account.part0 = [{"account":{"username":"MathEasySolns"}}]'), 'MathEasySolns', 'account user');
ok(Math.abs(X.idTime('995453676654280704') - 1526169625) <= 1, 'id time');
ok(X.idCmp('99', '100') < 0 && X.idCmp('1700000000000000002', '1700000000000000001') > 0, 'idCmp');

// syndication answer
const syn = { __typename: 'Tweet', id_str: '42', created_at: '2018-05-13T00:00:25.000Z', text: 'Quote this https://t.co/q', favorite_count: 5,
	entities: { urls: [{ url: 'https://t.co/q', expanded_url: 'https://x.com/a/status/1', indices: [11, 24] }] }, quoted_tweet: { id_str: '1' }, user: { screen_name: 'MathEasySolns' } };
const s = X.normalize(syn);
eq([s.k, s.src, s.l, s.t], ['q', 's', 5, 'Quote this https://x.com/a/status/1'], 'syndication quote');
eq(X.normalize({ __typename: 'TweetTombstone' }), null, 'tombstone');

// data
const out = X.buildData(posts.concat([Object.assign({}, p0, { src: 's', l: 99, t: 'other text' })]));
eq(out.index.count, 5, 'merged by id');
const m0 = out.chunks[0].data.posts.find((p) => p.i === p0.i);
eq([m0.t, m0.l, m0.src], [p0.t, 99, 'a'], 'archive copy wins, higher likes kept');
eq(out.index.own, 3, 'own = posts + threads + quotes');
ok(out.index.cats.s911 >= 1 && out.index.sites.mes >= 1, 'topics + sites');

// filter / query
const list = out.chunks[0].data.posts;
eq(X.filter(list, X.parseQuery('')).length, 3, 'default shows own posts only');
eq(X.filter(list, X.parseQuery('?k=all')).length, 5, 'k=all');
eq(X.filter(list, X.parseQuery('?k=r&q=towers')).length, 1, 'replies + search');
eq(X.filter(list, X.parseQuery('?k=all&m=v')).length, 1, 'media');
eq(X.toQuery(X.parseQuery('?k=all&sort=likes&view=list&c=s911')), '?c=s911&k=all&sort=likes&view=list', 'query round trip');
eq(X.sortPosts(list, 'likes')[0].i, p0.i, 'most liked first');
eq(X.sortPosts(list, 'new')[0].i, '1700000000000000004', 'newest first');
ok(X.textHtml('<b> https://x.com/a').indexOf('<b>') < 0, 'escaped');

console.log(bad ? `${bad} of ${n} FAILED` : `all ${n} passed`);
process.exit(bad ? 1 : 0);
