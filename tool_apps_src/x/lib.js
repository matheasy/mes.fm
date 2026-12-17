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
