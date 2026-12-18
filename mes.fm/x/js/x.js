/* MES X Archive helpers (mes.fm/x). window.MESX in the browser, module.exports in node.
 * - normalize(tweet, user): one post from the owner's own X data archive (data/tweets.js, "window.YTD.tweets.part0 = [...]") or from
 *   X's public syndication answer (cdn.syndication.twimg.com/tweet-result, the one X's own embeds use) -> the compact post below.
 * - parseArchiveJs(text): the posts of one tweets.js / tweets-partN.js file.
 * - buildData(posts): the chunk files + index written by import.js.
 * - page helpers: topics, link sites, search / filter / sort, safe text rendering (same scheme as mes.fm/telegram's MESTg).
 *
 * Post shape (compact keys; every field but i/d optional):
 *   i id (a STRING: X ids are bigger than JavaScript numbers can hold exactly), d unix seconds, t text (t.co links expanded,
 *   picture links removed), k kind: p post, t thread (reply to itself), r reply, q quote, s repost; to reply-to @name,
 *   ri reply-to post id, m media: p photo, v video, g GIF; n number of media (>1), mu first media picture (pbs.twimg.com),
 *   l likes, rp reposts, src a = from the archive / s = from the syndication answer, c topic bit mask (written by buildData).
 */
(function (root, factory) {
	var api = factory();
	if (typeof module === 'object' && module.exports) module.exports = api;
	else root.MESX = api;
})(typeof self !== 'undefined' ? self : this, function () {
	'use strict';
	var USER = 'MathEasySolns', CHUNK = 2000;
	var ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
	function decode(s) {
		return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
			if (e[0] === '#') { var n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); try { return String.fromCodePoint(n); } catch (x) { return m; } }
			var k = e.toLowerCase();
			return Object.prototype.hasOwnProperty.call(ENT, k) ? ENT[k] : m;
		});
	}
	function isHttp(u) { return /^https?:\/\/[^\s<>"']+$/i.test(u); }
	function idCmp(a, b) { a = String(a); b = String(b); return a.length - b.length || (a < b ? -1 : a > b ? 1 : 0); }
	// X ids carry their own time (ms since 2010-11-04 01:42:54.657 UTC, shifted 22 bits): used when a date is missing.
	function idTime(id) {
		if (!/^\d{6,25}$/.test(String(id))) return 0;
		var big = typeof BigInt === 'function' ? Number(BigInt(String(id)) >> BigInt(22)) : Math.floor(Number(id) / 4194304);
		return big > 0 && String(id).length > 15 ? Math.round((big + 1288834974657) / 1000) : 0;
	}
	function num(v) { var n = parseInt(v, 10); return isFinite(n) && n > 0 ? n : 0; }
	function okPic(u) { return typeof u === 'string' && /^https:\/\/pbs\.twimg\.com\/[A-Za-z0-9_./-]+\.(jpe?g|png|webp)$/i.test(u); }

	// Text with t.co links replaced: urls -> expanded_url, media links dropped. Uses the indices when they fit, else plain replacement.
	function expandText(raw, ent, media, range) {
		var chars = Array.from(String(raw || ''));
		var reps = [];
		(ent && ent.urls || []).forEach(function (u) { if (u && u.url) reps.push({ url: u.url, to: isHttp(u.expanded_url || '') ? u.expanded_url : u.url, ix: u.indices }); });
		(media || []).forEach(function (m) { if (m && m.url) reps.push({ url: m.url, to: '', ix: m.indices }); });
		var text;
		var byIdx = reps.length && reps.every(function (r) { return Array.isArray(r.ix) && chars.slice(+r.ix[0], +r.ix[1]).join('') === r.url; });
		if (byIdx) {
			reps.sort(function (a, b) { return b.ix[0] - a.ix[0]; });
			reps.forEach(function (r) { chars.splice(+r.ix[0], +r.ix[1] - +r.ix[0], r.to); });
			text = chars.join('');
		} else {
			text = chars.join('');
			reps.forEach(function (r) { text = text.split(r.url).join(r.to); });
		}
		text = decode(text);
		return text.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
	}
	// One tweet object (archive: {tweet:{...}} or the inner object; syndication: the answer) -> post or null.
	function normalize(o, user) {
		user = user || USER;
		if (o && o.tweet) o = o.tweet;
		if (!o || typeof o !== 'object' || o.__typename === 'TweetTombstone') return null;
		var id = String(o.id_str || o.id || '');
		if (!/^\d{1,25}$/.test(id)) return null;
		var p = { i: id };
		var t = Date.parse(o.created_at || ''); p.d = !isNaN(t) ? Math.round(t / 1000) : idTime(id);
		var raw = o.full_text != null ? o.full_text : o.text;
		var ext = (o.extended_entities && o.extended_entities.media) || o.mediaDetails || (o.entities && o.entities.media) || [];
		var txt = expandText(raw, o.entities || {}, ext.concat(o.entities && o.entities.media || []));
		if (txt) p.t = txt;
		var rs = o.in_reply_to_screen_name;
		// X's embed answer sometimes leaves the reply fields out: a post that starts with @name is a reply to that name.
		var lead = /^@(\w{1,15})\b/.exec(String(raw || ''));
		if (!rs && lead) rs = lead[1];
		if (/^RT @\w+:/.test(String(raw || ''))) p.k = 's';
		else if (rs && String(rs).toLowerCase() === user.toLowerCase()) p.k = 't';
		else if (rs) p.k = 'r';
		else if (o.quoted_tweet || quoteLink(raw, o.entities) || o.is_quote_status === true || o.is_quote_status === 'true' || (o.quoted_status_id_str && o.quoted_status_id_str !== id)) p.k = 'q';
		else p.k = 'p';
		if (rs) p.to = String(rs).slice(0, 40);
		if (o.in_reply_to_status_id_str && /^\d+$/.test(o.in_reply_to_status_id_str)) p.ri = o.in_reply_to_status_id_str;
		var ms = ext.filter(function (m) { return m && (m.type === 'photo' || m.type === 'video' || m.type === 'animated_gif'); });
		if (ms.length) {
			p.m = ms.some(function (m) { return m.type === 'video'; }) ? 'v' : ms.some(function (m) { return m.type === 'animated_gif'; }) ? 'g' : 'p';
			if (ms.length > 1) p.n = ms.length;
			if (okPic(ms[0].media_url_https)) p.mu = ms[0].media_url_https;
		}
		var l = num(o.favorite_count), r = num(o.retweet_count);
		if (l) p.l = l; if (r) p.rp = r;
		p.src = o.full_text != null ? 'a' : 's';
		return p;
	}
	// Archive posts carry no quote fields: a quote post ends with a link to the quoted post.
	function quoteLink(raw, ent) {
		var us = (ent && ent.urls) || [], last = us[us.length - 1];
		if (!last || !/^https?:\/\/(www\.|mobile\.)?(twitter|x)\.com\/\w+\/status\/\d+/i.test(last.expanded_url || '')) return false;
		return String(raw || '').trim().slice(-String(last.url || '~').length) === last.url;
	}
	// note-tweet.js (long posts): the post in tweets.js is cut at ~280 characters; put the whole text back.
	// A note has no post id, so it is matched by creation time (same second) and the start of the text.
	function applyNotes(posts, text) {
		var s = String(text || ''), at = s.indexOf('['), arr;
		if (at < 0) return 0;
		try { arr = JSON.parse(s.slice(at)); } catch (e) { return 0; }
		var byTime = {};
		(arr || []).forEach(function (x) {
			var n = x && x.noteTweet, c = n && n.core; if (!c || !c.text) return;
			var t = Math.round(Date.parse(n.createdAt) / 1000); if (isNaN(t)) return;
			var full = decode(String(c.text));
			(c.urls || []).forEach(function (u) { if (u.shortUrl && isHttp(u.expandedUrl || '')) full = full.split(u.shortUrl).join(u.expandedUrl); });
			(byTime[t] = byTime[t] || []).push(full.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim());
		});
		var key = function (x) { return String(x || '').replace(/\s+/g, ' ').slice(0, 40); }, done = 0;
		posts.forEach(function (p) {
			var c = byTime[p.d] || byTime[p.d - 1] || byTime[p.d + 1]; if (!c || !p.t) return;
			for (var i = 0; i < c.length; i++) if (c[i].length > p.t.length && key(c[i]) === key(p.t)) { p.t = c[i]; done++; break; }
		});
		return done;
	}
	// window.YTD.tweets.part0 = [ ... ]  ->  posts
	function parseArchiveJs(text, user) {
		var s = String(text || ''), at = s.indexOf('['), arr;
		if (at < 0) return [];
		try { arr = JSON.parse(s.slice(at)); } catch (e) { arr = JSON.parse(s.slice(at).replace(/;\s*$/, '')); }
		return (Array.isArray(arr) ? arr : []).map(function (x) { return normalize(x, user); }).filter(Boolean);
	}
	// data/account.js -> username (to check the archive is the right account)
	function archiveUser(text) { var m = /"username"\s*:\s*"([^"]+)"/.exec(String(text || '')); return m ? m[1] : ''; }
	function picUrl(p, size) { if (p.th && (!size || size === 'small')) return '/x/thumbs/' + p.i + '.webp'; return p.mu ? p.mu.replace(/\.(jpe?g|png|webp)$/i, '') + '?format=' + (/png$/i.test(p.mu) ? 'png' : 'jpg') + '&name=' + (size || 'small') : ''; }

	// ---------- links ----------
	var SITES = [
		{ k: 'mes', name: 'MES.fm', re: /^https?:\/\/([a-z0-9-]+\.)*mes\.fm(\/|$)/i },
		{ k: 'yt', name: 'YouTube', re: /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i },
		{ k: 'hive', name: 'Hive', re: /^https?:\/\/(www\.)?(peakd\.com|hive\.blog|ecency\.com|inleo\.io|leofinance\.io|3speak\.tv|3speak\.online|hive\.vote|stemgeeks\.net|liketu\.com)\//i },
		{ k: 'x', name: 'X', re: /^https?:\/\/(www\.|mobile\.)?(x\.com|twitter\.com)\//i },
		{ k: 'rum', name: 'Rumble', re: /^https?:\/\/(www\.)?rumble\.com\//i },
		{ k: 'ody', name: 'Odysee', re: /^https?:\/\/(www\.)?(odysee\.com|lbry\.tv)\//i },
		{ k: 'bc', name: 'BitChute', re: /^https?:\/\/(www\.)?bitchute\.com\//i },
		{ k: 'tg', name: 'Telegram', re: /^https?:\/\/(www\.)?(t\.me|telegram\.me)\//i },
	];
	var MD = /\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)/g, URL_RE = /https?:\/\/[^\s<>"'\])]+/g;
	function trimUrl(u) { return u.replace(/[.,;:!?]+$/, ''); }
	function links(p) {
		var out = [], seen = {}, t = p.t || '', m;
		function add(u) { u = trimUrl(u); if (!isHttp(u) || seen[u]) return; seen[u] = 1; out.push(u); }
		MD.lastIndex = 0; while ((m = MD.exec(t))) add(m[2]);
		var rest = t.replace(MD, ' ');
		URL_RE.lastIndex = 0; while ((m = URL_RE.exec(rest))) add(m[0]);
		return out;
	}
	function siteOf(u) { for (var k = 0; k < SITES.length; k++) if (SITES[k].re.test(u)) return SITES[k].k; return 'web'; }
	function sitesOf(p) { var o = {}; links(p).forEach(function (u) { var s = siteOf(u); if (s !== 'x' || !/(x|twitter)\.com\/MathEasySolns\/status\//i.test(u)) o[s] = 1; }); return Object.keys(o); }
	function ytId(u) {
		var m = /youtu\.be\/([A-Za-z0-9_-]{11})/.exec(u) || /youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{11})/.exec(u);
		return m ? m[1] : null;
	}
	function firstYt(p) { var l = links(p); for (var k = 0; k < l.length; k++) { var id = ytId(l[k]); if (id) return id; } return null; }

	// ---------- topics ----------
	// Order is the bit order of p.c: append new topics at the END (the data files store the mask).
	var CATS = [
		{ id: 's911', label: '9/11 Truth', re: /9\/11|\b911\b|#?911truth|judy ?wood|wheredidthetowersgo|\bwtc\b|twin towers|towers|thermite|toasted cars|dustification|\bkeor\b/i },
		{ id: 'hut', label: 'Hutchison Effect', re: /hutchison|hathaway|ferrocell/i },
		{ id: 'math', label: 'Math', re: /\bmath|calculus|problems plus|derivative|integral|equation|algebra|geometry|trigonometr|\bstem\b|#education|theorem|polynomial|matrix|vector|q\/a \d|calculator/i },
		{ id: 'sci', label: 'Science & Free Energy', re: /physics|science|experiment|free energy|cold fusion|\blenr\b|anti-?gravity|aether|tesla|magnet|gyroscope|electromagnet|quantum|relativity|michelson|scalar|\bplasma\b|nikola/i },
		{ id: 'live', label: 'Livestreams', re: /livestream|live stream|\blive now\b|going live|youtube\.com\/live\/|premieres?\b|starting soon/i },
		{ id: 'crypto', label: 'Crypto & Hive', re: /\bhive\b|peakd|hive\.blog|ecency|inleo|leofinance|3speak|bitcoin|\bbtc\b|crypto|\bxrp\b|ripple|steem|blockchain|\beth\b|ethereum|\bnft|defi|\bleo\b/i },
		{ id: 'health', label: 'Health & COVID', re: /covid|vaccin|\bvax|mrna|pfizer|moderna|pandemic|lockdown|\bmasks?\b|virus|plandemic|\bgnm\b|german new medicine|health|cancer|fluorid/i },
		{ id: 'pol', label: 'Politics', re: /trump|biden|kamala|harris|election|\bvot(e|ing)\b|democrat|republican|trudeau|poilievre|politic|congress|senate|\bmaga\b|putin|ukraine|israel|gaza|\biran\b|netanyahu|\bwar\b/i },
		{ id: 'consp', label: 'Conspiracy & Space', re: /conspiracy|\bnasa\b|flat earth|moon landing|\bufo|\buap\b|alien|psyop|mh370|\bcia\b|\bfbi\b|epstein|pizzagate|globalist|\bwef\b|chemtrail|false flag|deep state|occult/i },
		{ id: 'spooks', label: 'Spooks & Shills', re: /greenyer|\bspook|shill|controlled opposition|gatekeep|fetzer|disinfo/i },
		{ id: 'ai', label: 'AI & Tech', re: /\bai\b|chatgpt|openai|\bgrok\b|gemini|claude|\bllm\b|elon|musk|robot|software|computer|iphone|android|\bapp\b/i },
		{ id: 'meme', label: 'Memes & Fun', re: /\bmemes?\b|\blol\b|lmao|\bhaha|funny|joke|🤣|😂|🤡|😆/i },
		{ id: 'sport', label: 'Sports', re: /\bnba\b|\bnfl\b|\bmlb\b|\bnhl\b|basketball|football|soccer|hockey|olympic|lakers|warriors|curry|lebron|\bufc\b|tennis|golf/i },
		{ id: 'mesfm', label: 'MES.fm pages', test: function (p) { return sitesOf(p).indexOf('mes') >= 0; } },
	];
	function catMask(p) {
		var h = haystack(p), m = 0;
		CATS.forEach(function (c, k) { if (c.test ? c.test(p) : c.re.test(h)) m |= 1 << k; });
		return m;
	}
	var KINDS = [
		{ k: 'p', name: 'Posts' }, { k: 't', name: 'Threads' }, { k: 'q', name: 'Quote posts' }, { k: 'r', name: 'Replies' }, { k: 's', name: 'Reposts' },
	];
	var MEDIA = [{ k: 'p', name: 'Photos' }, { k: 'v', name: 'Videos' }, { k: 'g', name: 'GIFs' }, { k: 'x', name: 'Text only' }];
	function kindOf(p) { return p.k || 'p'; }
	function mediaKey(p) { return p.m || 'x'; }
	function yearOf(p) { return p.d ? new Date(p.d * 1000).getUTCFullYear() : 0; }

	// ---------- data files ----------
	function clean(p) {
		var o = { i: String(p.i) };
		['d', 't', 'k', 'to', 'ri', 'm', 'n', 'mu', 'th', 'l', 'rp', 'src'].forEach(function (k) { if (p[k] != null && p[k] !== '') o[k] = p[k]; });
		if (o.k === 'p' && o.t && /^@\w{1,15}\b/.test(o.t)) { var lm = /^@(\w{1,15})/.exec(o.t)[1]; o.k = lm.toLowerCase() === USER.toLowerCase() ? 't' : 'r'; o.to = lm; }   // older data saved before that rule
		o.c = catMask(o);
		return o;
	}
	// Merge: the archive copy beats a syndication copy; otherwise the later one wins, keeping the higher like / repost counts.
	function merge(old, neu) {
		if (!old) return neu;
		if (old.src === 'a' && neu.src !== 'a') { var k = Object.assign({}, old); if ((neu.l || 0) > (k.l || 0)) k.l = neu.l; if ((neu.rp || 0) > (k.rp || 0)) k.rp = neu.rp; return k; }
		var o = Object.assign({}, old, neu);
		if ((old.l || 0) > (o.l || 0)) o.l = old.l; if ((old.rp || 0) > (o.rp || 0)) o.rp = old.rp;
		return o;
	}
	function buildData(posts, opt) {
		opt = opt || {};
		var by = {};
		posts.forEach(function (p) { if (p && p.i) by[p.i] = merge(by[p.i], p); });
		var list = Object.keys(by).map(function (k) { return clean(by[k]); }).sort(function (a, b) { return (a.d || 0) - (b.d || 0) || idCmp(a.i, b.i); });
		var idx = { v: 1, user: USER, generated: opt.generated || new Date().toISOString(), count: list.length, newest: list.length ? list[list.length - 1].i : '', newestD: list.length ? list[list.length - 1].d : 0, chunk: CHUNK, chunks: [], years: {}, media: {}, kinds: {}, cats: {}, sites: {}, own: 0, fromArchive: 0 };
		list.forEach(function (p) {
			var y = yearOf(p); idx.years[y] = (idx.years[y] || 0) + 1;
			var mk = mediaKey(p); idx.media[mk] = (idx.media[mk] || 0) + 1;
			var kk = kindOf(p); idx.kinds[kk] = (idx.kinds[kk] || 0) + 1;
			if (OWN[kk]) idx.own++;
			if (p.src === 'a') idx.fromArchive++;
			CATS.forEach(function (c, k) { if (p.c & (1 << k)) idx.cats[c.id] = (idx.cats[c.id] || 0) + 1; });
			sitesOf(p).forEach(function (s) { idx.sites[s] = (idx.sites[s] || 0) + 1; });
		});
		var chunks = [];
		for (var k = 0; k * CHUNK < list.length; k++) {
			var part = list.slice(k * CHUNK, (k + 1) * CHUNK), f = 'c' + k + '.json';
			chunks.push({ file: f, data: { v: 1, posts: part } });
			idx.chunks.push({ f: f, n: part.length, d0: part[0].d || 0, d1: part[part.length - 1].d || 0 });
		}
		return { index: idx, chunks: chunks };
	}

	// ---------- page: search / filter / sort ----------
	var OWN = { p: 1, t: 1, q: 1 };
	function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
	function haystack(p) { return (p.t || '') + (p.to ? ' @' + p.to : ''); }
	function searchText(p) { if (p._s == null) p._s = norm(haystack(p)); return p._s; }
	function parseQuery(search) {
		var q = {}; String(search || '').replace(/^\?/, '').split('&').forEach(function (kv) { if (!kv) return; var i = kv.indexOf('='), k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i)), v = i < 0 ? '' : kv.slice(i + 1); try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e) { } q[k] = v; });
		return {
			q: q.q || '', c: q.c || '', m: /^[pvgx]$/.test(q.m || '') ? q.m : '', s: q.s || '', y: /^\d{4}$/.test(q.y || '') ? q.y : '',
			k: /^(all|own|[ptqrs])$/.test(q.k || '') ? q.k : 'own',
			sort: /^(old|likes)$/.test(q.sort || '') ? q.sort : 'new', view: q.view === 'list' ? 'list' : 'grid', pg: Math.max(1, parseInt(q.pg, 10) || 1),
		};
	}
	function toQuery(st) {
		var a = [];
		if (st.q) a.push('q=' + encodeURIComponent(st.q));
		['c', 'm', 's', 'y'].forEach(function (k) { if (st[k]) a.push(k + '=' + encodeURIComponent(st[k])); });
		if (st.k && st.k !== 'own') a.push('k=' + st.k);
		if (st.sort && st.sort !== 'new') a.push('sort=' + st.sort);
		if (st.view === 'list') a.push('view=list');
		if (st.pg > 1) a.push('pg=' + st.pg);
		return a.length ? '?' + a.join('&') : '';
	}
	function needsAll(st) { return !!(st.q || st.c || st.m || st.s || st.y || st.k !== 'all' || st.sort !== 'new'); }
	function catBit(id) { for (var k = 0; k < CATS.length; k++) if (CATS[k].id === id) return 1 << k; return 0; }
	function kindOk(p, k) { var x = kindOf(p); return k === 'all' ? true : k === 'own' ? !!OWN[x] : x === k; }
	function matcher(st, skip) {
		var words = norm(st.q).split(/\s+/).filter(Boolean);
		var cb = st.c && st.c !== 'other' ? catBit(st.c) : 0;
		return function (p) {
			if (skip !== 'k' && !kindOk(p, st.k || 'own')) return false;
			if (skip !== 'c' && st.c) { if (st.c === 'other' ? p.c : !(p.c & cb)) return false; }
			if (skip !== 'm' && st.m && mediaKey(p) !== st.m) return false;
			if (skip !== 'y' && st.y && String(yearOf(p)) !== st.y) return false;
			if (skip !== 's' && st.s) { if (p._sites == null) p._sites = sitesOf(p); if (p._sites.indexOf(st.s) < 0) return false; }
			if (words.length) { var h = searchText(p); for (var k = 0; k < words.length; k++) if (h.indexOf(words[k]) < 0) return false; }
			return true;
		};
	}
	function filter(posts, st) { return posts.filter(matcher(st)); }
	function newer(x, y) { return (y.d || 0) - (x.d || 0) || idCmp(y.i, x.i); }
	function sortPosts(list, sort) {
		var a = list.slice();
		if (sort === 'old') a.sort(function (x, y) { return newer(y, x); });
		else if (sort === 'likes') a.sort(function (x, y) { return (y.l || 0) - (x.l || 0) || newer(x, y); });
		else a.sort(newer);
		return a;
	}
	function counts(posts, st) {
		var out = { c: {}, m: {}, s: {}, y: {}, k: {} }, mc = matcher(st, 'c'), mm = matcher(st, 'm'), ms = matcher(st, 's'), my = matcher(st, 'y'), mk = matcher(st, 'k');
		posts.forEach(function (p) {
			if (mc(p)) { if (!p.c) out.c.other = (out.c.other || 0) + 1; else CATS.forEach(function (c, k) { if (p.c & (1 << k)) out.c[c.id] = (out.c[c.id] || 0) + 1; }); }
			if (mm(p)) { var m = mediaKey(p); out.m[m] = (out.m[m] || 0) + 1; }
			if (ms(p)) { if (p._sites == null) p._sites = sitesOf(p); p._sites.forEach(function (s) { out.s[s] = (out.s[s] || 0) + 1; }); }
			if (my(p)) { var y = yearOf(p); out.y[y] = (out.y[y] || 0) + 1; }
			if (mk(p)) { var kk = kindOf(p); out.k[kk] = (out.k[kk] || 0) + 1; if (OWN[kk]) out.k.own = (out.k.own || 0) + 1; out.k.all = (out.k.all || 0) + 1; }
		});
		return out;
	}
	function postUrl(p) { return 'https://x.com/' + USER + '/status/' + p.i; }

	// ---------- safe rendering ----------
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	function a(u, label) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener nofollow ugc">' + esc(label) + '</a>'; }
	function shortUrl(u) { var b = u.replace(/^https?:\/\/(www\.)?/i, ''); return b.length > 48 ? b.slice(0, 45) + '…' : b; }
	// Text -> HTML: everything escaped; [label](https://...) and bare http(s) URLs become links; new lines kept as <br>.
	function textHtml(t, maxLen) {
		t = String(t || '');
		var cut = false;
		if (maxLen && t.length > maxLen) { t = t.slice(0, maxLen); var sp = t.lastIndexOf(' '); if (sp > maxLen - 40) t = t.slice(0, sp); cut = true; }
		var out = '', last = 0, re = /\[([^\]\n]{1,300})\]\((https?:\/\/[^\s)]+)\)|https?:\/\/[^\s<>"'\])]+/g, m;
		function plain(s) { return esc(s).replace(/\n/g, '<br>'); }
		while ((m = re.exec(t))) {
			out += plain(t.slice(last, m.index));
			if (m[1]) out += a(m[2], m[1]);
			else { var u = trimUrl(m[0]); out += a(u, shortUrl(u)) + plain(m[0].slice(u.length)); }
			last = re.lastIndex;
		}
		out += plain(t.slice(last));
		return out + (cut ? '…' : '');
	}
	function fmtViews(n) { return n == null ? '' : n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : String(n); }
	var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	function fmtDate(d) { if (!d) return ''; var x = new Date(d * 1000); return MON[x.getUTCMonth()] + ' ' + x.getUTCDate() + ', ' + x.getUTCFullYear(); }

	return {
		USER: USER, CHUNK: CHUNK, CATS: CATS, SITES: SITES, KINDS: KINDS, MEDIA: MEDIA, OWN: OWN,
		decode: decode, idCmp: idCmp, idTime: idTime, expandText: expandText, normalize: normalize, parseArchiveJs: parseArchiveJs, applyNotes: applyNotes, quoteLink: quoteLink, archiveUser: archiveUser, picUrl: picUrl,
		links: links, siteOf: siteOf, sitesOf: sitesOf, ytId: ytId, firstYt: firstYt, postUrl: postUrl,
		catMask: catMask, kindOf: kindOf, mediaKey: mediaKey, yearOf: yearOf, clean: clean, merge: merge, buildData: buildData,
		norm: norm, parseQuery: parseQuery, toQuery: toQuery, needsAll: needsAll, filter: filter, sortPosts: sortPosts, counts: counts,
		esc: esc, textHtml: textHtml, shortUrl: shortUrl, fmtViews: fmtViews, fmtDate: fmtDate,
	};
});

/* MES X Archive page (mes.fm/x): every post of x.com/MathEasySolns. Data: /x/data/index.json + c<k>.json (tool_apps_src/x/import.js, from the
 * owner's own X data archive + single posts from X's embed answer). X has no keyless feed, so there is no runtime top-up. Helpers: MESX (lib.js).
 * Cloned from the Telegram Archive page (tool_apps_src/telegram/app.js). */
(function () {
	'use strict';
	var T = window.MESX, root = document.getElementById('xa');
	if (!T || !root) return;
	function $(id) { return document.getElementById(id); }
	var esc = T.esc, KEY = 'mes-x:v1', PER = { grid: 36, list: 60 };
	// view options (this browser only): layout, columns, card size, text, pictures, compact, per page
	var opt = { dash: 1, lay: 'mas', cols: 0, size: 'm', txt: 'short', pics: 1, compact: 0, per: { grid: 36, list: 60 } }, SIZE_EM = { s: 13, m: 17, l: 23 };
	var idx = null, chunks = {}, posts = [], allLoaded = false, loading = null, st = T.parseQuery(location.search), shown = [], open = {};
	try { var saved = JSON.parse(localStorage.getItem(KEY) || '{}'); if (!/[?&]view=/.test(location.search) && saved.view) st.view = saved.view;
		if (saved.o) {
			var o = saved.o;
			if (/^(mas|rows)$/.test(o.lay)) opt.lay = o.lay;
			if (o.cols >= 0 && o.cols <= 8) opt.cols = o.cols | 0;
			if (SIZE_EM[o.size]) opt.size = o.size;
			if (/^(short|full|none)$/.test(o.txt)) opt.txt = o.txt;
			opt.dash = o.dash === 0 ? 0 : 1; opt.pics = o.pics === 0 ? 0 : 1; opt.compact = o.compact ? 1 : 0;
			if (o.per) ['grid', 'list'].forEach(function (k) { if ([24, 36, 60, 120].indexOf(o.per[k]) >= 0) opt.per[k] = o.per[k]; });
		}
	} catch (e) { }
	PER = opt.per;
	var SITE_NAME = {}; T.SITES.forEach(function (s) { SITE_NAME[s.k] = s.name; });
	var PILLS = ['mes', 'yt', 'hive', 'tg', 'rum', 'ody', 'bc'];
	var MEDIA_NAME = { p: 'Photo', v: 'Video', g: 'GIF' };
	var KIND_NAME = {}; T.KINDS.forEach(function (k) { KIND_NAME[k.k] = k.name; });

	function toast(msg) { var t = $('xa-toast'); t.textContent = msg; t.classList.add('tu-toast--show'); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('tu-toast--show'); }, 2200); }
	function copy(text, msg) {
		function done() { toast(msg || 'Copied'); }
		if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
		function fallback() { var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast('Could not copy'); } ta.remove(); }
	}
	function syncUrl(push) {
		var u = location.pathname + T.toQuery(st) + location.hash;
		if (u !== location.pathname + location.search + location.hash) history[push ? 'pushState' : 'replaceState'](null, '', u);
		try { localStorage.setItem(KEY, JSON.stringify({ view: st.view, o: opt })); } catch (e) { }
	}

	// ---------- data ----------
	function getChunk(k) {
		if (chunks[k]) return Promise.resolve(chunks[k]);
		return fetch('/x/data/' + idx.chunks[k].f + '?v=' + encodeURIComponent(idx.generated)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) { chunks[k] = d.posts; return d.posts; });
	}
	function rebuild() {
		var list = [], have = {};
		Object.keys(chunks).forEach(function (k) { chunks[k].forEach(function (p) { if (!have[p.i]) { have[p.i] = 1; list.push(p); } }); });
		posts = list;
		allLoaded = Object.keys(chunks).length === idx.chunks.length;
	}
	// Load every chunk (newest first) with a progress bar.
	function loadAll() {
		if (allLoaded) return Promise.resolve();
		if (loading) return loading;
		var n = idx.chunks.length, done = Object.keys(chunks).length, box = $('xa-load');
		box.hidden = false;
		function step() { $('xa-barin').style.width = Math.round(done / n * 100) + '%'; $('xa-loadt').textContent = 'Loading every post… ' + Math.round(done / n * 100) + '%'; }
		step();
		var seq = Promise.resolve();
		for (var k = n - 1; k >= 0; k--) (function (k) { seq = seq.then(function () { if (chunks[k]) return; return getChunk(k).then(function () { done++; step(); }); }); })(k);
		loading = seq.then(function () { rebuild(); box.hidden = true; loading = null; }, function (e) { loading = null; $('xa-loadt').textContent = 'Could not load every post. Please reload the page.'; throw e; });
		return loading;
	}
	// Newest-first browsing only: make sure enough chunks are there for page pg.
	// (also for the "Show" kind alone: chunks are added newest first until the page has enough matching posts)
	function loadFor(pg) {
		var need = pg * PER[st.view];
		function more() {
			rebuild();
			if (allLoaded || T.filter(posts, st).length >= need) return Promise.resolve();
			for (var k = idx.chunks.length - 1; k >= 0; k--) if (!chunks[k]) return getChunk(k).then(more);
			return Promise.resolve();
		}
		return more();
	}

	// ---------- render ----------
	function chip(k, label, n, on, cls) {
		return '<button type="button" class="tu-chip' + (cls ? ' ' + cls : '') + '" data-k="' + esc(k) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' + (n === 0 && !on ? ' disabled' : '') + '>' + esc(label) + (n != null ? ' <span class="xa-n">' + n.toLocaleString('en-US') + '</span>' : '') + '</button>';
	}
	function drawChips() {
		var c;
		if (allLoaded) c = T.counts(posts, st);
		else c = { c: idx.cats, s: idx.sites, y: idx.years, m: idx.media, k: Object.assign({ own: idx.own, all: idx.count }, idx.kinds) };
		var other = allLoaded ? (c.c.other || 0) : null;
		$('xa-cats').innerHTML = T.CATS.map(function (x) { return chip(x.id, x.label, c.c[x.id] || 0, st.c === x.id); }).join('') + chip('other', 'Everything else', other, st.c === 'other');
		$('xa-sites').innerHTML = PILLS.map(function (k) { return chip(k, SITE_NAME[k], c.s[k] || 0, st.s === k, 'xa-pc xa-p-' + k); }).join('');
		var yrs = Object.keys(c.y).filter(function (y) { return +y; }).sort().reverse();
		if (st.y && yrs.indexOf(st.y) < 0) yrs.unshift(st.y);
		$('xa-yr').innerHTML = '<option value="">All years</option>' + yrs.map(function (y) { return '<option value="' + y + '"' + (y === st.y ? ' selected' : '') + '>' + y + ' (' + (c.y[y] || 0).toLocaleString('en-US') + ')</option>'; }).join('');
		var kopts = [['own', 'My posts, no replies'], ['all', 'Everything']].concat(T.KINDS.map(function (k) { return [k.k, k.name]; }));
		$('xa-kind').innerHTML = kopts.map(function (o) { var n = c.k[o[0]] || 0; return n || st.k === o[0] || o[0] === 'own' ? '<option value="' + o[0] + '"' + (st.k === o[0] ? ' selected' : '') + '>' + o[1] + ' (' + n.toLocaleString('en-US') + ')</option>' : ''; }).join('');
		$('xa-media').innerHTML = '<option value="">Everything</option>' + T.MEDIA.map(function (m) { var n = c.m[m.k] || 0; return n || st.m === m.k ? '<option value="' + m.k + '"' + (st.m === m.k ? ' selected' : '') + '>' + m.name + ' (' + n.toLocaleString('en-US') + ')</option>' : ''; }).join('');
	}
	function thumb(p) {
		var src = '', yt = null;
		if (p.mu || p.th) src = T.picUrl(p, 'small');
		else if ((yt = T.firstYt(p))) src = 'https://i.ytimg.com/vi/' + yt + '/mqdefault.jpg';
		var label = MEDIA_NAME[p.m] ? MEDIA_NAME[p.m] + (p.n > 1 ? ' · ' + p.n : '') : '';
		if (!src && !label) return '';
		var inner = src ? '<img src="' + esc(src) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"' + (yt ? ' width="320" height="180"' : '') + (p.th && p.mu ? ' data-alt="' + esc(T.picUrl({ mu: p.mu }, 'small')) + '" onerror="if(this.dataset.alt){this.src=this.dataset.alt;this.dataset.alt=\'\'}"' : '') + '>' : '<span class="xa-noimg">' + esc(label) + '<small>open on X</small></span>';
		return '<a class="xa-th' + (yt && !p.mu ? ' xa-th--yt' : '') + '" href="' + esc(T.postUrl(p)) + '" target="_blank" rel="noopener" tabindex="-1" aria-hidden="true">' + inner + (src && label && !yt ? '<span class="xa-mt">' + esc(label) + '</span>' : '') + '</a>';
	}
	function pills(p) {
		var by = {};
		T.links(p).forEach(function (u) { var s = T.siteOf(u); if (PILLS.indexOf(s) >= 0 && !by[s]) by[s] = u; });
		return '<a class="xa-pl xa-p-x" href="' + esc(T.postUrl(p)) + '" target="_blank" rel="noopener">View on X</a>' +
			PILLS.filter(function (s) { return by[s]; }).map(function (s) { return '<a class="xa-pl xa-p-' + s + '" href="' + esc(by[s]) + '" target="_blank" rel="noopener">' + esc(SITE_NAME[s]) + '</a>'; }).join('');
	}
	function meta(p) {
		var a = [], k = T.kindOf(p);
		if (p.d) a.push('<a href="' + esc(T.postUrl(p)) + '" target="_blank" rel="noopener">' + esc(T.fmtDate(p.d)) + '</a>');
		if (k === 'r' && p.to) a.push(p.ri ? '<a href="https://x.com/' + esc(p.to) + '/status/' + esc(p.ri) + '" target="_blank" rel="noopener nofollow">↩ reply to @' + esc(p.to) + '</a>' : '↩ reply to @' + esc(p.to));
		else if (k === 't') a.push(p.ri ? '<a href="https://x.com/' + T.USER + '/status/' + esc(p.ri) + '" target="_blank" rel="noopener">🧵 thread</a>' : '🧵 thread');
		else if (k === 'q') a.push('❝ quote');
		else if (k === 's') a.push('🔁 repost');
		if (p.l) a.push('♥ ' + esc(T.fmtViews(p.l)));
		if (p.rp) a.push('🔁 ' + esc(T.fmtViews(p.rp)));
		return a.join(' · ');
	}
	function body(p) {
		var max = st.view === 'list' ? 700 : 320, h = '';
		if (opt.txt === 'full') max = 1e9;
		if (p.t && opt.txt === 'none') { }
		else if (p.t) {
			var long = p.t.length > max + 20, full = open[p.i];
			h += '<div class="xa-text">' + T.textHtml(p.t, long && !full ? max : 0) + '</div>';
			if (long) h += '<button type="button" class="xa-more" data-i="' + p.i + '">' + (full ? 'Show less' : 'Show more') + '</button>';
		} else if (opt.txt !== 'none') h += '<div class="xa-text xa-empty">' + esc(MEDIA_NAME[p.m] || 'Post') + ' without text</div>';
		return h;
	}
	// ---------- grid layout ----------
	function colCount(W) {
		var em = parseFloat(getComputedStyle($('xa-res')).fontSize) || 16;
		var n = opt.cols || Math.floor((W + 0.9 * em) / ((SIZE_EM[opt.size] + 0.9) * em));
		return Math.max(1, Math.min(n, Math.floor(W / (10 * em)) || 1));   // never thinner than ~10em on a phone
	}
	var lastW = 0, lt = 0;
	function layout(fresh) {
		var g = $('xa-items'); if (!g || st.view !== 'grid') return;
		var W = g.clientWidth; if (!W) return;
		var n = colCount(W); lastW = W;
		g.style.setProperty('--xa-n', n);
		if (!g.classList.contains('xa-grid--mas')) { g.style.height = ''; return; }
		var gap = (parseFloat(getComputedStyle(g).fontSize) || 16) * (opt.compact ? 0.5 : 0.9);
		var cw = (W - gap * (n - 1)) / n, kids = g.children, hs = [], i, tops = [];
		for (i = 0; i < n; i++) tops.push(0);
		for (i = 0; i < kids.length; i++) kids[i].style.width = cw + 'px';
		for (i = 0; i < kids.length; i++) hs.push(kids[i].offsetHeight);   // one reflow for all
		for (i = 0; i < kids.length; i++) {
			var c = 0; for (var k = 1; k < n; k++) if (tops[k] < tops[c] - 1) c = k;   // shortest column, leftmost on ties
			kids[i].style.left = (c * (cw + gap)) + 'px'; kids[i].style.top = tops[c] + 'px';
			tops[c] += hs[i] + gap;
		}
		g.style.height = Math.max(0, Math.max.apply(null, tops) - gap) + 'px';
		if (!fresh) g.classList.add('xa-ready'); else { g.classList.remove('xa-ready'); }
	}
	function relayout() { cancelAnimationFrame(lt); lt = requestAnimationFrame(function () { layout(false); }); }
	if (window.ResizeObserver) new ResizeObserver(function () { var g = $('xa-items'); if (g && g.clientWidth !== lastW) relayout(); }).observe($('xa-res'));
	else window.addEventListener('resize', relayout);
	$('xa-res').addEventListener('load', function (e) { if (e.target.tagName === 'IMG') relayout(); }, true);
	if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', relayout);
	// ---------- dashboard (filters at the side) + Fill window / Full screen ----------
	var dash = $('xa-dash'), cols = $('xa-cols'), dbtn = $('xa-dbtn');
	function scrollBox() { return dash.classList.contains('mes-pfill') || document.fullscreenElement === dash ? dash : null; }
	function applyDash() {
		var em = parseFloat(getComputedStyle(cols).fontSize) || 16, wide = cols.clientWidth >= 55 * em;
		dbtn.hidden = !wide; dbtn.setAttribute('aria-pressed', opt.dash ? 'true' : 'false');
		var on = wide && !!opt.dash;
		if (cols.classList.contains('is-dash') !== on) { cols.classList.toggle('is-dash', on); relayout(); }
	}
	dbtn.addEventListener('click', function () { opt.dash = opt.dash ? 0 : 1; syncUrl(false); applyDash(); });
	if (window.ResizeObserver) new ResizeObserver(applyDash).observe(cols); else window.addEventListener('resize', applyDash);
	applyDash();
	function panel() {
		if (!window.MESPanel) return false;
		MESPanel.add(dash, { bar: $('xa-vtools'), remember: 'xa-archive', step: false, onChange: function () { applyDash(); relayout(); } });
		return true;
	}
	if (!panel()) window.addEventListener('load', panel);
	function drawOpts() {
		var o = $('xa-opts'); o.dataset.v = st.view; o.dataset.auto = opt.cols ? '0' : '1';
		$('xa-lay').value = opt.lay; $('xa-cols').value = String(opt.cols); $('xa-size').value = opt.size;
		$('xa-txt').value = opt.txt; $('xa-per').value = String(opt.per[st.view]); $('xa-pics').checked = !!opt.pics; $('xa-compact').checked = !!opt.compact;
	}
	function setOpt(fn) { var first = (st.pg - 1) * PER[st.view]; fn(); st.pg = Math.floor(first / PER[st.view]) + 1; update(false, true); }
	$('xa-lay').addEventListener('change', function () { var v = this.value; setOpt(function () { opt.lay = v; }); });
	$('xa-cols').addEventListener('change', function () { var v = +this.value; setOpt(function () { opt.cols = v; }); });
	$('xa-size').addEventListener('change', function () { var v = this.value; setOpt(function () { opt.size = v; }); });
	$('xa-txt').addEventListener('change', function () { var v = this.value; setOpt(function () { opt.txt = v; }); });
	$('xa-per').addEventListener('change', function () { var v = +this.value; setOpt(function () { opt.per[st.view] = v; }); });
	$('xa-pics').addEventListener('change', function () { var v = this.checked ? 1 : 0; setOpt(function () { opt.pics = v; }); });
	$('xa-compact').addEventListener('change', function () { var v = this.checked ? 1 : 0; setOpt(function () { opt.compact = v; }); });

	function render() {
		var partial = T.needsAll(st) && !allLoaded;
		var list = T.sortPosts(T.filter(posts, st), st.sort), per = PER[st.view];
		shown = list;
		var total = allLoaded || T.needsAll(st) ? list.length : st.k === 'own' ? idx.own : st.k === 'all' ? idx.count : (idx.kinds[st.k] || 0);
		var pages = Math.max(1, Math.ceil(total / per));
		st.pg = Math.min(Math.max(1, st.pg), pages);
		if (!partial && !allLoaded && st.pg * per > list.length) { loadFor(st.pg).then(render); }
		var items = list.slice((st.pg - 1) * per, st.pg * per), h;
		if (!items.length) h = partial ? '<p class="xa-empty">Searching every post…</p>' : '<p class="xa-empty">No post matches. <button type="button" class="tu-btn tu-btn--ghost" id="xa-clear2">Clear the filters</button></p>';
		else h = '<div class="xa-' + st.view + (st.view === 'grid' && opt.lay === 'mas' ? ' xa-grid--mas' : '') + (opt.compact ? ' xa-compact' : '') + '" id="xa-items">' + items.map(function (p) {
			return '<article class="xa-item">' + (opt.pics ? thumb(p) : '') + '<div class="xa-body"><div class="xa-meta">' + meta(p) + '</div>' + body(p) + '<div class="xa-pls">' + pills(p) + '</div></div></article>';
		}).join('') + '</div>';
		$('xa-res').innerHTML = h;
		drawOpts(); layout(true);
		var pg = '';
		if (pages > 1) pg = '<button type="button" class="tu-btn tu-btn--ghost" data-pg="' + (st.pg - 1) + '"' + (st.pg === 1 ? ' disabled' : '') + '>‹ Previous</button><span class="xa-pgn">Page ' + st.pg.toLocaleString('en-US') + ' of ' + pages.toLocaleString('en-US') + '</span><button type="button" class="tu-btn tu-btn--ghost" data-pg="' + (st.pg + 1) + '"' + (st.pg === pages ? ' disabled' : '') + '>Next ›</button>';
		$('xa-pager').innerHTML = pg;
		var all = idx.count;
		$('xa-sum').innerHTML = (T.needsAll(st) ? '<b>' + (partial ? '…' : total.toLocaleString('en-US')) + '</b> of ' : '<b>' + all.toLocaleString('en-US') + '</b> posts · ') +
			(T.needsAll(st) ? all.toLocaleString('en-US') + ' posts · ' : '') + 'from <a href="https://x.com/MathEasySolns" target="_blank" rel="noopener">x.com/MathEasySolns</a> · <span class="xa-upd">' + (idx.archiveDate ? 'Last X archive uploaded ' + esc(T.fmtDate(Date.parse(idx.archiveDate) / 1000)) : 'updated ' + esc(T.fmtDate(Date.parse(idx.generated) / 1000))) + '</span>';
		if (document.activeElement !== $('xa-q') && $('xa-q').value !== st.q) $('xa-q').value = st.q;
		$('xa-sort').value = st.sort;
		[].forEach.call($('xa-views').children, function (b) { b.setAttribute('aria-pressed', b.dataset.v === st.view ? 'true' : 'false'); });
		drawChips();
		$('xa-kind').value = st.k;
		if (partial) loadAll().then(render, function () { });
	}
	function update(push, keepPage) { if (!keepPage) st.pg = 1; syncUrl(push); render(); }

	// ---------- events ----------
	var qt;
	$('xa-q').addEventListener('input', function () { clearTimeout(qt); var v = this.value; qt = setTimeout(function () { st.q = v; update(false); }, 200); });
	$('xa-sort').addEventListener('change', function () { st.sort = this.value; update(true); });
	$('xa-yr').addEventListener('change', function () { st.y = this.value; update(true); });
	$('xa-media').addEventListener('change', function () { st.m = this.value; update(true); });
	$('xa-kind').addEventListener('change', function () { st.k = this.value; update(true); });
	$('xa-views').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; var first = (st.pg - 1) * PER[st.view]; st.view = b.dataset.v; st.pg = Math.floor(first / PER[st.view]) + 1; update(true, true); });
	$('xa-cats').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; st.c = st.c === b.dataset.k ? '' : b.dataset.k; update(true); });
	$('xa-sites').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b || b.disabled) return; st.s = st.s === b.dataset.k ? '' : b.dataset.k; update(true); });
	$('xa-share').addEventListener('click', function () { syncUrl(false); copy(location.origin + location.pathname + T.toQuery(st), 'Link to this list copied'); });
	function reset() { var v = st.view; st = T.parseQuery(''); st.view = v; $('xa-q').value = ''; update(true); }
	$('xa-reset').addEventListener('click', reset);
	$('xa-res').addEventListener('click', function (e) {
		var m = e.target.closest('.xa-more');
		if (m) { var i = +m.dataset.i; open[i] = !open[i]; render(); return; }
		if (e.target.id === 'xa-clear2') reset();
	});
	// missing pictures: drop the image, keep the "open on X" box
	$('xa-res').addEventListener('error', function (e) {
		var img = e.target; if (!img || img.tagName !== 'IMG') return;
		var a = img.closest('.xa-th'); if (!a) return;
		var mt = a.querySelector('.xa-mt');
		a.innerHTML = '<span class="xa-noimg">' + (mt ? esc(mt.textContent) : 'Picture') + '<small>open on X</small></span>';
		a.classList.remove('xa-th--yt');
	}, true);
	$('xa-pager').addEventListener('click', function (e) {
		var b = e.target.closest('button[data-pg]'); if (!b || b.disabled) return;
		st.pg = +b.dataset.pg; update(true, true);
		var box = scrollBox();
		if (box) { box.scrollTo({ top: Math.max(0, $('xa-res').getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 60), behavior: 'smooth' }); return; }
		var top = $('xa-res').getBoundingClientRect().top + window.scrollY - 90;
		window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
	});
	window.addEventListener('popstate', function () { var v = st.view; st = T.parseQuery(location.search); if (!/[?&]view=/.test(location.search)) st.view = v; if (idx) render(); });
	document.addEventListener('keydown', function (e) {
		if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') && !e.ctrlKey && !e.metaKey) { e.preventDefault(); $('xa-q').focus(); }
	});

	$('xa-q').value = st.q;
	fetch('/x/data/index.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
		idx = d;
		$('xa-q').placeholder = 'Search all ' + d.count.toLocaleString('en-US') + ' posts… (press /)';
		return getChunk(d.chunks.length - 1);
	}).then(function () {
		rebuild(); render();
	}).catch(function () { $('xa-sum').textContent = 'Could not load the archive. Please reload the page.'; });
})();
