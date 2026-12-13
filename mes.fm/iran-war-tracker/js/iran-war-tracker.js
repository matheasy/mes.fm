/* MES Market Signals: pure parsing, scoring and formatting (no DOM, no network). Used by the page (window.MESSig) AND by the
   aggregator function mes.fm/api/signals.js, which requires a byte-identical copy at mes.fm/api/_signals-lib.js (the tests check: after
   editing this file run `cp tool_apps_src/signals/lib.js mes.fm/api/_signals-lib.js`). Tests: node tool_apps_src/signals-tests.js.
   Informational only: nothing here recommends buying or selling anything. */
(function (root) {
	'use strict';
	var S = {};

	// ---------- small helpers ----------
	function num(x) { if (x === null || x === undefined || x === '' || x === '.') return null; var n = +x; return isFinite(n) ? n : null; }
	function round(x, d) { if (x === null || !isFinite(x)) return null; var k = Math.pow(10, d == null ? 2 : d); return Math.round(x * k) / k; }
	S.num = num; S.round = round;
	// ---------- language: the page sets S.L = window.SG_I18N ({s: {English: translation}, g: glossary}) on the translated pages.
	// S.T(english, {name: value}) = the translation (or the English) with {name} filled in. The API never sets S.L, so it stays English.
	// S.dfmt(ymd) = how dates inside sentences are written (the page swaps in its own locale-aware one).
	S.L = null;
	S.T = function (s, v) { var L = S.L, t = L && L.s && L.s[s]; if (typeof t !== 'string' || !t) t = s; return v ? t.replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }) : t; };
	// keep at most n points of a [[date, v], ...] series, evenly spaced, always the last one
	S.thin = function (a, n) {
		if (!a || a.length <= n) return a ? a.slice() : [];
		var out = [], step = (a.length - 1) / (n - 1), i;
		for (i = 0; i < n; i++) out.push(a[Math.round(i * step)]);
		return out;
	};
	S.last = function (a) { for (var i = a ? a.length - 1 : -1; i >= 0; i--) if (a[i] && a[i][1] !== null) return a[i]; return null; };
	S.sinceDate = function (a, ymd) { return (a || []).filter(function (p) { return p[0] >= ymd; }); };
	S.ymd = function (ms) { return new Date(ms).toISOString().slice(0, 10); };
	S.addDays = function (ymd, n) { return S.ymd(Date.parse(ymd + 'T00:00:00Z') + n * 864e5); };

	// ---------- parsers (server side, but pure) ----------
	// FRED "fredgraph.csv?id=X" -> [[YYYY-MM-DD, number|null], ...] (FRED writes "." or "" for a missing day)
	S.parseFredCsv = function (text) {
		var out = [], lines = String(text || '').split(/\r?\n/), i, c;
		if (!/^observation_date|^DATE/i.test(lines[0] || '')) throw new Error('not a FRED csv');
		for (i = 1; i < lines.length; i++) { c = lines[i].split(','); if (/^\d{4}-\d\d-\d\d$/.test(c[0])) out.push([c[0], num(c[1])]); }
		return out;
	};
	S.dropNull = function (a) { return (a || []).filter(function (p) { return p[1] !== null; }); };

	// alternative.me Crypto Fear & Greed -> {now, hist oldest first}
	S.parseFng = function (j) {
		var d = (j && j.data) || [], hist = [];
		d.forEach(function (x) { var v = num(x.value), t = num(x.timestamp); if (v !== null && t) hist.push([S.ymd(t * 1000), v]); });
		hist.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
		if (!hist.length) throw new Error('no Fear & Greed values');
		var n = hist[hist.length - 1];
		return { now: { v: n[1], label: S.fgLabel(n[1]), date: n[0] }, hist: hist };
	};

	// CoinGecko /coins/markets (sparkline=true) -> compact coins
	S.parseCoins = function (arr) {
		if (!Array.isArray(arr) || !arr.length) throw new Error('no coins');
		return arr.map(function (c) {
			var sp = (c.sparkline_in_7d && c.sparkline_in_7d.price) || [];
			return { id: c.id, sym: String(c.symbol || '').toUpperCase(), name: c.name, price: num(c.current_price), ch24: round(num(c.price_change_percentage_24h_in_currency != null ? c.price_change_percentage_24h_in_currency : c.price_change_percentage_24h), 2),
				ch7: round(num(c.price_change_percentage_7d_in_currency), 2), mcap: num(c.market_cap), rank: num(c.market_cap_rank), high: num(c.ath), athPct: round(num(c.ath_change_percentage), 1),
				spark: S.thin(sp.map(function (v, i) { return [i, round(v, v < 1 ? 5 : 2)]; }), 56).map(function (p) { return p[1]; }) };
		});
	};
	S.parseGlobal = function (j) {
		var d = j && j.data; if (!d || !d.total_market_cap) throw new Error('no global data');
		return { mcap: num(d.total_market_cap.usd), vol: num(d.total_volume && d.total_volume.usd), mcapCh24: round(num(d.market_cap_change_percentage_24h_usd), 2),
			btcDom: round(num(d.market_cap_percentage && d.market_cap_percentage.btc), 2), ethDom: round(num(d.market_cap_percentage && d.market_cap_percentage.eth), 2), coins: num(d.active_cryptocurrencies) };
	};
	S.parseStables = function (arr) {
		if (!Array.isArray(arr) || !arr.length) throw new Error('no stablecoins');
		var total = 0, top = [];
		arr.forEach(function (c) { var m = num(c.market_cap); if (m) { total += m; if (top.length < 6) top.push([String(c.symbol || '').toUpperCase(), m]); } });
		return { total: total, top: top, n: arr.length };
	};

	// Yahoo Finance v8 chart (keyless, unofficial) -> {price, prev, chPct, date, spark:[[ymd, close]]}
	S.parseYahoo = function (j) {
		var r = j && j.chart && j.chart.result && j.chart.result[0]; if (!r || !r.meta) throw new Error('no chart');
		var ts = r.timestamp || [], cl = (r.indicators && r.indicators.quote && r.indicators.quote[0] && r.indicators.quote[0].close) || [], sp = [], i;
		for (i = 0; i < ts.length; i++) if (cl[i] != null) sp.push([S.ymd(ts[i] * 1000), round(cl[i], 2)]);
		var price = num(r.meta.regularMarketPrice), prev = sp.length > 1 ? sp[sp.length - 2][1] : num(r.meta.chartPreviousClose);
		if (price === null) throw new Error('no price');
		if (sp.length && sp[sp.length - 1][0] === S.ymd((r.meta.regularMarketTime || 0) * 1000)) prev = sp.length > 1 ? sp[sp.length - 2][1] : prev;
		return { price: round(price, 2), prev: prev, chPct: prev ? round((price / prev - 1) * 100, 2) : null, date: r.meta.regularMarketTime ? new Date(r.meta.regularMarketTime * 1000).toISOString() : null, spark: sp, src: 'Yahoo Finance' };
	};
	// a FRED daily series as the same quote shape (the fallback when Yahoo does not answer); FRED is about a day behind
	S.quoteFromFred = function (rows) {
		var a = S.dropNull(rows); if (a.length < 2) throw new Error('no FRED values');
		var l = a[a.length - 1], p = a[a.length - 2];
		return { price: l[1], prev: p[1], chPct: round((l[1] / p[1] - 1) * 100, 2), date: l[0], spark: a.slice(-66), src: 'FRED' };
	};

	// Bank of Canada Valet observations -> [[date, v]]
	S.parseValet = function (j, key) {
		var o = (j && j.observations) || [], out = [];
		o.forEach(function (x) { var v = x[key] && num(x[key].v); if (x.d && v !== null) out.push([x.d, v]); });
		if (!out.length) throw new Error('no Valet values');
		// Valet sends `?recent=N` newest first; everything downstream (policy(), charts) wants oldest first
		out.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
		return out;
	};
	// ECB data API csvdata (key rate "date of changes" series) -> [[date, v]]
	S.parseEcbCsv = function (text) {
		var lines = String(text || '').split(/\r?\n/), h = (lines[0] || '').split(','), ti = h.indexOf('TIME_PERIOD'), vi = h.indexOf('OBS_VALUE'), out = [];
		if (ti < 0 || vi < 0) throw new Error('not an ECB csv');
		for (var i = 1; i < lines.length; i++) { var c = lines[i].split(','); if (/^\d{4}-\d\d-\d\d$/.test(c[ti] || '')) out.push([c[ti], num(c[vi])]); }
		return S.dropNull(out);
	};
	// Bank of England IADB csv (DATE, IUDBEDR; "02 Jan 2025") -> [[date, v]]
	var MON = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
	S.parseBoeCsv = function (text) {
		var lines = String(text || '').split(/\r?\n/), out = [];
		if (!/^DATE/i.test(lines[0] || '')) throw new Error('not a BoE csv');
		for (var i = 1; i < lines.length; i++) { var m = /^(\d\d) (\w{3}) (\d{4}),([\d.]+)/.exec(lines[i]); if (m && MON[m[2]]) out.push([m[3] + '-' + MON[m[2]] + '-' + m[1], num(m[4])]); }
		if (!out.length) throw new Error('no BoE values');
		return out;
	};
	// latest value of a step series (policy rates) + when it last changed and from what
	S.policy = function (a) {
		a = S.dropNull(a); if (!a.length) throw new Error('empty');
		var l = a[a.length - 1], i = a.length - 1;
		while (i > 0 && a[i - 1][1] === l[1]) i--;
		return { rate: l[1], date: l[0], since: a[i][0], prev: i > 0 ? a[i - 1][1] : null };
	};

	// RSS / Atom -> [{title, link, date, host, sum?, img?}]. Headlines, links and the feed's own one-line summary only (never article text);
	// tags stripped, http(s) links only. A thumbnail is kept only when it is https AND on one of the image hosts listed for that feed
	// (opt.imgHosts, see NEWS_FEEDS), so a feed can never make the page load pictures from somewhere else.
	function decode(s) {
		return String(s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, function (m, h) { return String.fromCharCode(parseInt(h, 16)); })
			.replace(/&#(\d+);/g, function (m, d) { return String.fromCharCode(+d); }).replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
	}
	S.decode = decode;
	// entity-decode only (keeps tags), so an <img> inside an escaped description can still be found
	function unent(s) { return String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&'); }
	S.hostOf = function (u) { var m = /^https?:\/\/([^\/?#:]+)/i.exec(String(u || '')); return m ? m[1].toLowerCase().replace(/^www\./, '') : ''; };
	S.imgOk = function (u, hosts) {
		if (!/^https:\/\/[^\s"'<>]+$/i.test(u || '') || !hosts || !hosts.length) return false;
		if (/pixel|tracking|spacer|1x1/i.test(u)) return false;
		var h = S.hostOf(u);
		return hosts.some(function (x) { return h === x || h.slice(-x.length - 1) === '.' + x; });
	};
	// best thumbnail of one <item>: media:thumbnail / media:content (width nearest 480) / enclosure (image) / first <img> in the description or content
	S.rssImage = function (it, hosts) {
		var c = [], re = /<(media:thumbnail|media:content|enclosure)\b([^>]*)>/g, m;
		var attr = function (a, k) { var r = new RegExp('\\b' + k + '\\s*=\\s*["\']([^"\']+)').exec(a); return r ? unent(r[1]) : null; };
		while ((m = re.exec(it))) {
			var a = m[2], u = attr(a, 'url'), ty = attr(a, 'type') || '', md = attr(a, 'medium') || '';
			if (!u) continue;
			if (m[1] !== 'media:thumbnail' && !/^image/i.test(ty) && md !== 'image' && !/\.(jpe?g|png|webp|gif)(\?|$)/i.test(u)) continue;
			c.push({ u: u, w: num(attr(a, 'width')) });
		}
		var body = unent((/<(description|content:encoded)\b[^>]*>([\s\S]*?)<\/\1>/.exec(it) || [])[2] || ''), im = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)/gi;
		while ((m = im.exec(body))) c.push({ u: m[1], w: null });
		c = c.filter(function (x) { return S.imgOk(x.u, hosts); });
		if (!c.length) return null;
		var sized = c.filter(function (x) { return x.w; });
		if (sized.length) return sized.sort(function (p, q) { return Math.abs(p.w - 480) - Math.abs(q.w - 480); })[0].u;
		return c[0].u;
	};
	// one-line plain-text summary: the feed's own description, tags stripped, cut at a word boundary (~200 chars); none if it only repeats the title
	S.rssSummary = function (raw, title) {
		var t = decode(unent(raw || '')).replace(/\s*(Continue reading|Read more|The post .* appeared first on)[\s\S]*$/i, '').trim();
		if (!t || t.length < 20) return '';
		if (title && t.toLowerCase().indexOf(String(title).toLowerCase().slice(0, 60)) === 0 && t.length < title.length + 20) return '';
		if (t.length > 200) { t = t.slice(0, 200); t = t.slice(0, Math.max(120, t.lastIndexOf(' '))).replace(/[\s,;:.\-–—]+$/, '') + '…'; }
		return t;
	};
	// Feeds with no picture in the feed itself (NPR, Al Jazeera, DW, CNBC: see `og` in NEWS_FEEDS): the server reads the start of the
	// article page and takes its og:image / twitter:image, still only from that feed's image hosts (imgOk), and never a site-wide
	// default picture (NPR's "facebook-default", logos). ogOk(link, feed) = may this article page be read (its host is the feed's own site).
	S.ogImage = function (html, hosts) {
		var tags = String(html || '').match(/<meta\b[^>]*>/gi) || [], best = { 'og:image': null, 'og:image:url': null, 'og:image:secure_url': null, 'twitter:image': null, 'twitter:image:src': null };
		for (var i = 0; i < tags.length; i++) {
			var t = tags[i], k = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(t), c = /\bcontent\s*=\s*["']([^"']+)["']/i.exec(t);
			if (!k || !c) continue;
			k = k[1].toLowerCase();
			if (k in best && !best[k]) best[k] = unent(c[1]).trim();
		}
		var order = ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src'];
		for (var j = 0; j < order.length; j++) {
			var u = best[order[j]];
			if (u && S.imgOk(u, hosts) && !/default|placeholder|\/logos?\b|\blogo[-_.]/i.test(u)) return S.smallImg(u);
		}
		return null;
	};
	// card-sized copy where the image host resizes by URL (og:images are often 1600-1920 px wide)
	S.smallImg = function (u) {
		if (/^https:\/\/image\.cnbcfm\.com\//.test(u)) return u.replace(/([?&])w=\d+/, '$1w=640').replace(/([?&])h=\d+/, '$1h=360');
		if (/^https:\/\/(www\.)?aljazeera\.com\/wp-content\//.test(u)) return u.replace(/([?&])resize=[^&]*/, '$1resize=640%2C425');
		return u;
	};
	S.ogOk = function (link, feed) {
		if (!feed || !feed.og || !/^https:\/\//i.test(link || '')) return false;
		var h = S.hostOf(link);
		return feed.og.some(function (x) { return h === x || h.slice(-x.length - 1) === '.' + x; });
	};
	S.parseRss = function (xml, n, opt) {
		opt = opt || {};
		var items = String(xml || '').match(/<(item|entry)\b[\s\S]*?<\/\1>/g) || [], out = [];
		items.forEach(function (it) {
			var t = /<title[^>]*>([\s\S]*?)<\/title>/.exec(it), l = /<link[^>]*>([\s\S]*?)<\/link>/.exec(it) || /<link[^>]*href="([^"]+)"/.exec(it), d = /<(pubDate|updated|published|dc:date)[^>]*>([\s\S]*?)<\/\1>/.exec(it);
			var link = l ? decode(l[1]) : '', title = t ? decode(t[1]) : '';
			if (!title || !/^https?:\/\//i.test(link)) return;
			var ms = d ? Date.parse(decode(d[2])) : NaN, o = { title: title.slice(0, 220), link: link, date: isFinite(ms) ? new Date(ms).toISOString() : null, host: S.hostOf(link) };
			if (opt.sum) { var ds = /<(description|summary)\b[^>]*>([\s\S]*?)<\/\1>/.exec(it), sm = S.rssSummary(ds && ds[2], title); if (sm) o.sum = sm; }
			if (opt.imgHosts) { var im = S.rssImage(it, opt.imgHosts); if (im) o.img = im; }
			out.push(o);
		});
		return out.slice(0, n || 8);
	};
	// The news feeds (all keyless; each checked from a server 2026-10-25). sec = News tab section; img = the hosts its thumbnails may come from;
	// og = the feed has no pictures, so the server reads its article pages (on these hosts only) for og:image (checked 2026-11-01).
	S.NEWS_SECTIONS = [['crypto', 'Crypto'], ['markets', 'Stocks & markets'], ['world', 'World'], ['fed', 'Federal Reserve (monetary policy)']];
	S.NEWS_FEEDS = [
		{ id: 'coindesk', name: 'CoinDesk', sec: 'crypto', url: 'https://www.coindesk.com/arc/outboundfeeds/rss/', img: ['cdn.sanity.io', 'coindesk.com'] },
		{ id: 'cointelegraph', name: 'Cointelegraph', sec: 'crypto', url: 'https://cointelegraph.com/rss', img: ['ctmedia.io', 'cointelegraph.com'] },
		{ id: 'cnbc', name: 'CNBC', sec: 'markets', url: 'https://www.cnbc.com/id/20910258/device/rss/rss.html', img: ['cnbcfm.com'], og: ['cnbc.com'] },
		{ id: 'marketwatch', name: 'MarketWatch', sec: 'markets', url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories', img: ['mktw.net'] },
		{ id: 'bbcbiz', name: 'BBC Business', sec: 'markets', url: 'https://feeds.bbci.co.uk/news/business/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'bbcworld', name: 'BBC World', sec: 'world', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'aljazeera', name: 'Al Jazeera', sec: 'world', url: 'https://www.aljazeera.com/xml/rss/all.xml', img: ['aljazeera.com'], og: ['aljazeera.com'] },
		{ id: 'npr', name: 'NPR World', sec: 'world', url: 'https://feeds.npr.org/1004/rss.xml', img: ['media.npr.org'], og: ['npr.org'] },
		{ id: 'guardian', name: 'The Guardian', sec: 'world', url: 'https://www.theguardian.com/world/rss', img: ['guim.co.uk'] },
		{ id: 'dw', name: 'DW', sec: 'world', url: 'https://rss.dw.com/rdf/rss-en-world', img: ['dw.com'], og: ['dw.com'] }];
	// News in the translated pages' own languages (job lnews; shown first on the News tab of /signals-<code>). Keyless RSS, checked 2026-11-17.
	S.LANG_FEEDS = [
		{ id: 'bbcfa', lang: 'fa', name: 'BBC فارسی', url: 'https://feeds.bbci.co.uk/persian/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'dwfa', lang: 'fa', name: 'DW فارسی', url: 'https://rss.dw.com/xml/rss-per-all', img: ['dw.com'] },
		{ id: 'bbcar', lang: 'ar', name: 'BBC عربي', url: 'https://feeds.bbci.co.uk/arabic/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'dwar', lang: 'ar', name: 'DW عربية', url: 'https://rss.dw.com/xml/rss-ar-all', img: ['dw.com'] },
		{ id: 'bbces', lang: 'es', name: 'BBC Mundo', url: 'https://feeds.bbci.co.uk/mundo/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'bbcpt', lang: 'pt-BR', name: 'BBC News Brasil', url: 'https://feeds.bbci.co.uk/portuguese/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'bbctr', lang: 'tr', name: 'BBC Türkçe', url: 'https://feeds.bbci.co.uk/turkce/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'bbcru', lang: 'ru', name: 'BBC Русская служба', url: 'https://feeds.bbci.co.uk/russian/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'bbczh', lang: 'zh-CN', name: 'BBC 中文', url: 'https://feeds.bbci.co.uk/zhongwen/simp/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'bbchi', lang: 'hi', name: 'BBC हिंदी', url: 'https://feeds.bbci.co.uk/hindi/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'bbcid', lang: 'id', name: 'BBC News Indonesia', url: 'https://feeds.bbci.co.uk/indonesia/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'bbcvi', lang: 'vi', name: 'BBC Tiếng Việt', url: 'https://feeds.bbci.co.uk/vietnamese/rss.xml', img: ['bbci.co.uk'] },
		{ id: 'dwde', lang: 'de', name: 'DW Deutsch', url: 'https://rss.dw.com/xml/rss-de-all', img: ['dw.com'] },
		{ id: 'f24fr', lang: 'fr', name: 'France 24', url: 'https://www.france24.com/fr/rss', img: ['france24.com'] }];
	// newest first, at most n per source so one busy feed cannot fill a section
	S.mergeNews = function (lists, n) {
		var out = []; lists.forEach(function (l) { out.push.apply(out, (l || []).slice(0, n || 12)); });
		return out.sort(function (a, b) { return (b.date || '') < (a.date || '') ? -1 : (b.date || '') > (a.date || '') ? 1 : 0; });
	};

	// Polymarket gamma /events -> [{id, title, url, vol24, end, outcomes:[{label, p}]}]
	function o_bin(ms) { return ms.length === 1; } // opt.keepLow: a yes / no market at ~0% Yes stays (MES World War Odds shows those too)
	function jsonArr(x) { if (Array.isArray(x)) return x; try { var a = JSON.parse(x); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
	// opt.dated: a multi-answer event whose answers are dates ("Ceasefire continues through October 31 / November 30 ...") keeps
	// Polymarket's own order (groupItemThreshold = earliest first) instead of being sorted by chance, and is flagged `dated`.
	S.parsePolymarket = function (events, cat, opt) {
		if (!Array.isArray(events)) throw new Error('not a list');
		var out = [];
		events.forEach(function (e) {
			if (!e || e.closed || !e.slug) return;
			var ms = (e.markets || []).filter(function (m) { return m && m.active && !m.closed; }), oc = [], dated = false;
			if (!ms.length) return;
			if (ms.length === 1) {
				var names = jsonArr(ms[0].outcomes), pr = jsonArr(ms[0].outcomePrices);
				names.forEach(function (nm, i) { var p = num(pr[i]); if (p !== null) oc.push({ label: String(nm), p: round(p * 100, 1) }); });
			} else {
				dated = !!(opt && opt.dated) && ms.length > 1 && ms.every(function (m) { return num(m.groupItemThreshold) !== null && /^(by )?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(,? \d{4})?$|^(before|by) /i.test(String(m.groupItemTitle || '').trim()); });
				if (dated) {
					// dates already passed but not yet settled (they sit at ~99% or ~1% while they resolve) are left out
					var now = opt.now == null ? Date.now() : opt.now, fut = ms.filter(function (m) { var t = Date.parse(m.endDate || ''); return !isFinite(t) || t > now; });
					if (fut.length) ms = fut;
					ms = ms.slice().sort(function (a, b) { return num(a.groupItemThreshold) - num(b.groupItemThreshold); });
				}
				ms.forEach(function (m) { var p = num(jsonArr(m.outcomePrices)[0]); if (p !== null) oc.push({ label: String(m.groupItemTitle || m.question || '').slice(0, 80), p: round(p * 100, 1) }); });
			}
			if (!dated) oc.sort(function (a, b) { return b.p - a.p; });
			if (!oc.length) return;
			// leave out events that are over in all but name: past their end date (still settling), or one answer already at ~100%
			var tEnd = Date.parse(e.endDate || ''), tNow = opt && opt.now != null ? opt.now : Date.now();
			if (isFinite(tEnd) && tEnd < tNow) return;
			if (!dated && oc[0].p >= 99.5 && !(opt && opt.keepLow && o_bin(ms))) return;
			var o = { id: 'pm' + e.id, src: 'Polymarket', cat: cat || '', title: String(e.title || '').slice(0, 160), url: 'https://polymarket.com/event/' + encodeURIComponent(e.slug), vol24: round(num(e.volume24hr), 0), vol: round(num(e.volume), 0), end: e.endDate || null, outcomes: oc.slice(0, dated ? 6 : 5), more: Math.max(0, oc.length - (dated ? 6 : 5)) };
			if (dated) o.dated = true;
			if (ms.length === 1 && oc.some(function (x) { return /^yes$/i.test(x.label); })) o.binary = true;
			out.push(o);
		});
		return out;
	};
	// ---------- perps (Hyperliquid metaAndAssetCtxs) ----------
	// [meta, ctxs] -> [{sym, px, ch24, funding (per hour, %), apr (%/yr), oi (USD), vol (24h USD), lean}], in PERP_SYMS order.
	// Hyperliquid pays funding every hour; its baseline (interest part, no premium) is 0.00125%/h = ~11%/yr paid by longs, so "lean"
	// compares with that, not with zero. Description only: crowded positioning, not a forecast.
	S.PERP_SYMS = ['BTC', 'ETH', 'SOL', 'XRP', 'HYPE', 'PAXG'];
	S.PERP_BASE = 0.00125;
	S.fundingLean = function (fh) {
		if (fh == null || !isFinite(fh)) return '';
		if (fh < 0) return 'shorts paying';
		if (fh < S.PERP_BASE * 0.6) return 'below normal';
		if (fh <= S.PERP_BASE * 1.6) return 'normal';
		return fh > S.PERP_BASE * 4 ? 'longs very crowded' : 'longs paying more';
	};
	S.parseHlPerps = function (j, syms) {
		if (!Array.isArray(j) || j.length < 2 || !j[0] || !Array.isArray(j[0].universe) || !Array.isArray(j[1])) throw new Error('not a Hyperliquid meta answer');
		var u = j[0].universe, c = j[1], want = syms || S.PERP_SYMS, by = {};
		u.forEach(function (a, i) { if (a && c[i] && !a.isDelisted) by[a.name] = c[i]; });
		var out = [];
		want.forEach(function (sym) {
			var x = by[sym]; if (!x) return;
			var px = num(x.markPx), prev = num(x.prevDayPx), f = num(x.funding), oi = num(x.openInterest), vol = num(x.dayNtlVlm);
			if (px === null) return;
			var fh = f === null ? null : f * 100;
			out.push({ sym: sym, px: px, ch24: prev ? round((px / prev - 1) * 100, 2) : null, funding: fh === null ? null : round(fh, 5), apr: fh === null ? null : round(fh * 24 * 365, 1),
				oi: oi === null ? null : round(oi * px, 0), vol: vol === null ? null : round(vol, 0), lean: S.fundingLean(fh) });
		});
		if (!out.length) throw new Error('no perps found');
		return out;
	};
	// ---------- overview: market mood by sector ----------
	// Fixed rules turn the page's own numbers into one row per sector (what the data shows + a mood word). Descriptive only:
	// the words say how things ARE (fearful, falling, tightening ...), never where they are going. Every rule is listed in
	// S.MOOD_RULES (shown under the table) and tested. d = {sourceName: data|null}; now = ms.
	S.MOOD_RULES = [
		['Fear & Greed', 'below 25 extreme fear, 25-44 fear, 45-55 neutral, 56-75 greed, above 75 extreme greed (same scale as the gauges)'],
		['Price trend', 'change over the period shown: below -5% falling, -5% to -1.5% slipping, -1.5% to +1.5% flat, +1.5% to +5% rising, above +5% climbing (crypto uses 7 days, the rest 3 months)'],
		['Oil, gold, dollar', 'the same trend words, but over 3 months, where -/+3% is flat for gold and the dollar and -/+8% for oil; oil above +20% is surging'],
		['Fed', 'tightening when the last change of the target range was a rise, easing when it was a cut'],
		['Yield curve', '10-year minus 2-year: below 0 inverted, 0 to +0.25 points flat, above that normal'],
		['Inflation', 'US CPI over the last year: above 3% high, 2-3% near target, below 2% low; rising or falling compared with 6 months earlier'],
		['Recession odds', 'Kalshi chance of a US recession next year: below 15% low, 15-35% elevated, above 35% high'],
		['Perps funding', 'compared with Hyperliquid\'s normal 0.00125% an hour (see the Crypto tab)'],
		['Geopolitics', 'Doomsday Clock under 100 seconds = very high tension; plus the busiest conflict market\'s price']
	];
	S.trendWord = function (pct, flat) {
		if (pct == null || !isFinite(pct)) return null; flat = flat || 1.5;
		var big = Math.max(5, flat * 2.5);
		return pct < -big ? 'Falling' : pct < -flat ? 'Slipping' : pct <= flat ? 'Flat' : pct <= big ? 'Rising' : 'Climbing';
	};
	// tone: -2 .. +2 for colour only (red = stressed / falling, green = calm / rising); 0 = neutral
	function trendTone(w) { return { Falling: -2, Slipping: -1, Flat: 0, Rising: 1, Climbing: 2, Surging: 2 }[w] || 0; }
	function fgTone(v) { return v < 25 ? -2 : v < 45 ? -1 : v <= 55 ? 0 : v <= 75 ? 1 : 2; }
	function spanPct(sp) { var a = (sp || []).filter(function (x) { return x && x[1] != null; }); return a.length > 1 ? (a[a.length - 1][1] / a[0][1] - 1) * 100 : null; }
	function vals(sp) { return (sp || []).map(function (x) { return Array.isArray(x) ? x[1] : x; }).filter(function (v) { return v != null && isFinite(v); }); }
	var MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	S.humanDate = function (s) { var m = /^(\d{4})-(\d\d)(?:-(\d\d))?/.exec(String(s || '')); return m ? MN[+m[2] - 1] + ' ' + (m[3] ? +m[3] + ', ' : '') + m[1] : String(s || ''); };
	S.dfmt = function (s) { return S.humanDate(s); };
	S.sectorMood = function (d, now) {
		d = d || {}; now = now == null ? Date.now() : now;
		var rows = [], coins = d.coins || [], by = {}, perps = {}, mk = d.markets || {};
		coins.forEach(function (c) { by[c.sym] = c; });
		(d.perps || []).forEach(function (p) { perps[p.sym] = p; });
		function pf(sym) { var p = perps[sym]; return p && p.lean ? S.T('funding {x}', { x: S.T(p.lean) }) : null; }
		if (d.fng) {
			var g = d.global, v = d.fng.now.v, h = d.fng.hist || [], wk = h.length > 7 ? h[h.length - 8][1] : null;
			rows.push({ key: 'crypto', tab: 'crypto', name: 'Crypto market', mood: S.fgLabel(v), tone: fgTone(v), meter: { v: v, min: 0, max: 100, kind: 'fg' },
				facts: [wk != null ? S.T('Fear & Greed {v} ({d} in a week)', { v: v, d: (v - wk >= 0 ? '+' : '−') + Math.abs(v - wk) }) : S.T('Fear & Greed {v}', { v: v })].concat(g ? [S.T('market cap {m} ({p} 24h)', { m: S.money(g.mcap, 'big'), p: S.pct(g.mcapCh24, 1) }), S.T('BTC dominance {p}', { p: S.fmt(g.btcDom, 1) + '%' })] : []),
				spark: vals(h.slice(-30)) });
		}
		[['BTC', 'bitcoin', 'Bitcoin'], ['ETH', 'ethereum', 'Ethereum']].forEach(function (x) {
			var c = by[x[0]]; if (!c) return; var w = S.trendWord(c.ch7);
			rows.push({ key: x[1], tab: 'crypto', name: x[2], mood: w, tone: trendTone(w), meter: { v: c.ch7, min: -15, max: 15, kind: 'pct' },
				facts: [S.T('{p}, {c} in 7 days', { p: S.money(c.price), c: S.pct(c.ch7, 1) }), S.T('{c} from its high', { c: S.pct(c.athPct, 0) })].concat(pf(x[0]) ? [pf(x[0])] : []), spark: vals(c.spark) });
		});
		var alts = ['SOL', 'XRP'].map(function (k) { return by[k]; }).filter(Boolean);
		if (alts.length) {
			var avg = alts.reduce(function (a, c) { return a + c.ch7; }, 0) / alts.length, wa = S.trendWord(avg);
			rows.push({ key: 'alts', tab: 'crypto', name: 'Large altcoins (SOL, XRP)', mood: wa, tone: trendTone(wa), meter: { v: avg, min: -15, max: 15, kind: 'pct' },
				facts: alts.map(function (c) { return S.T('{s} {c} (7d), {a} from high', { s: c.sym, c: S.pct(c.ch7, 1), a: S.pct(c.athPct, 0) }); }).concat(pf('SOL') ? ['SOL ' + pf('SOL')] : []), spark: vals((by.SOL || alts[0]).spark) });
		}
		if (d.stables) rows.push({ key: 'stables', tab: 'crypto', name: 'Stablecoins', mood: 'Info', tone: 0, facts: [S.T('supply {m}', { m: S.money(d.stables.total, 'big') }), d.stables.top.slice(0, 2).map(function (t) { return t[0] + ' ' + S.money(t[1], 'big'); }).join(', ')] });
		if (d.stockfg || mk.spx) {
			var sf = d.stockfg, spx = mk.spx, s3 = spx ? spanPct(spx.spark) : null;
			rows.push({ key: 'stocks', tab: 'mkts', name: 'US stocks', mood: sf ? S.fgLabel(sf.score) : S.trendWord(s3), tone: sf ? fgTone(sf.score) : trendTone(S.trendWord(s3)), meter: sf ? { v: sf.score, min: 0, max: 100, kind: 'fg' } : null,
				facts: (sf ? [S.T('MES Stock F&G {v}', { v: sf.score })] : []).concat(spx ? [S.T('S&P 500 {p} ({d} day, {m} 3 months)', { p: S.fmt(spx.price, 0), d: S.pct(spx.chPct, 1), m: S.pct(s3, 1) })] : []).concat(mk.nasdaq ? [S.T('Nasdaq {m} 3 months', { m: S.pct(spanPct(mk.nasdaq.spark), 1) })] : []),
				spark: spx ? vals(spx.spark) : [] });
		}
		[['gold', 'Gold', 3, ''], ['oil', 'Oil (WTI)', 8, 'surge'], ['dxy', 'US dollar (DXY)', 3, '']].forEach(function (x) {
			var q = mk[x[0]]; if (!q) return; var c3 = spanPct(q.spark), w = S.trendWord(c3, x[2]);
			if (x[3] && c3 > 20) w = 'Surging';
			rows.push({ key: x[0], tab: 'mkts', name: x[1], mood: w, tone: x[0] === 'oil' ? -Math.abs(trendTone(w)) : trendTone(w), meter: { v: c3, min: -30, max: 30, kind: 'pct' },
				facts: [S.T('{p}, {c} in 3 months', { p: x[0] === 'dxy' ? S.fmt(q.price, 2) : S.money(q.price), c: S.pct(c3, 1) }), S.T('{c} last day', { c: S.pct(q.chPct, 1) })], spark: vals(q.spark) });
		});
		if (d.rates && d.rates.target) {
			var t = d.rates.target, lo = d.rates.lower, up = t.prev != null && t.rate > t.prev, dn = t.prev != null && t.rate < t.prev, l = d.rates.latest || {};
			var mf = up ? 'Tightening' : dn ? 'Easing' : 'On hold';
			var dec = (d.poly || []).filter(function (e) { return /^Fed Decision in/i.test(e.title); })[0];
			rows.push({ key: 'fed', tab: 'rates', name: 'Fed and US rates', mood: mf, tone: up ? -1 : dn ? 1 : 0,
				facts: [S.T(up ? 'target {r} (raised {d})' : dn ? 'target {r} (cut {d})' : 'target {r} (set {d})', { r: (lo ? S.fmt(lo[1], 2) + '–' : '') + S.fmt(t.rate, 2) + '%', d: S.dfmt(t.since) })].concat(l.dgs10 ? [d.rates.yearAgo && d.rates.yearAgo.dgs10 ? S.T('10-year {r} ({b} bp in a year)', { r: S.fmt(l.dgs10[1], 2) + '%', b: (l.dgs10[1] >= d.rates.yearAgo.dgs10[1] ? '+' : '−') + Math.round(Math.abs(l.dgs10[1] - d.rates.yearAgo.dgs10[1]) * 100) }) : S.T('10-year {r}', { r: S.fmt(l.dgs10[1], 2) + '%' })] : []).concat(dec && dec.outcomes[0] ? [dec.title.replace(/\?$/, '') + ': ' + dec.outcomes[0].label + ' ' + Math.round(dec.outcomes[0].p) + '% (Polymarket)'] : []) });
			if (l.spread) { var spd = l.spread[1], cw = spd < 0 ? 'Inverted' : spd <= 0.25 ? 'Flat' : 'Normal'; rows.push({ key: 'curve', tab: 'rates', name: 'Yield curve', mood: cw, tone: spd < 0 ? -2 : spd <= 0.25 ? -1 : 0, meter: { v: spd, min: -1.5, max: 1.5, kind: 'pp' }, facts: [S.T('10y − 2y {b} bp', { b: (spd >= 0 ? '+' : '−') + Math.round(Math.abs(spd) * 100) })] }); }
		}
		if (d.cpi && d.cpi.latest) {
			var cv = d.cpi.latest[1], y = d.cpi.yoy || [], six = y.length > 6 ? y[y.length - 7][1] : null, iw = cv > 3 ? 'High' : cv >= 2 ? 'Near target' : 'Low';
			var dir = six == null ? '' : cv > six + 0.2 ? ', rising' : cv < six - 0.2 ? ', falling' : ', steady';
			rows.push({ key: 'cpi', tab: 'rates', name: 'US inflation', mood: iw + dir, tone: cv > 3 ? -1 - (dir === ', rising' ? 1 : 0) : 0, meter: { v: cv, min: 0, max: 8, kind: 'cpi' },
				facts: [S.T('CPI {p} a year ({d})', { p: S.fmt(cv, 1) + '%', d: S.dfmt(d.cpi.latest[0]) })].concat(six != null ? [S.T('6 months earlier {p}', { p: S.fmt(six, 1) + '%' })] : []), spark: vals(y.slice(-24)) });
		}
		var rec = (d.kalshi || []).filter(function (e) { return /recession in \d{4}/i.test(e.title); })[0];
		if (rec && rec.outcomes[0]) { var rp = rec.outcomes[0].p; rows.push({ key: 'rec', tab: 'pred', name: 'US recession odds', mood: rp < 15 ? 'Low' : rp <= 35 ? 'Elevated' : 'High', tone: rp < 15 ? 0 : rp <= 35 ? -1 : -2, meter: { v: rp, min: 0, max: 100, kind: 'odds' }, facts: [rec.title.replace(/\?$/, '') + ': ' + Math.round(rp) + '% (Kalshi)'] }); }
		if (S.DOOMSDAY_LATEST) {
			var cs = S.DOOMSDAY_LATEST.seconds, top = S.conflictOdds(S.geoMarkets([d.geo, d.geok]), 1)[0];
			rows.push({ key: 'geo', tab: 'geo', name: 'Geopolitics', mood: cs < 100 ? 'Very high tension' : cs < 180 ? 'High tension' : 'Tense', tone: cs < 100 ? -2 : -1,
				facts: [S.T('Doomsday Clock {t} to midnight', { t: S.clockText(cs) })].concat(top ? [top.title.replace(/\?$/, '').slice(0, 70) + ': ' + S.T('Yes') + ' ' + Math.round(top.yes) + '%'] : []).concat(mk.oil ? [S.T('oil {p}', { p: S.money(mk.oil.price) })] : []) });
		}
		return rows;
	};
	// ---------- geopolitics ----------
	// a prediction market counts as "conflict" when its title is about war, ceasefires, invasions, strikes, blockades, nuclear tests ...
	// (elections, leaders' approval and trade deals are left out). Neutral wording only: this is a filter, not a forecast.
	S.CONFLICT_RE = /\b(war|wars|ceasefire|cease-fire|truce|invade|invades|invasion|military|clash|strikes?|attack|attacks|missile|nuclear|nuke|blockade|hormuz|troops|peace (talks|deal|agreement)|annex|capture|airspace|regime fall|bomb|drone|shelling|occupation|withdraws?|hostilities|armistice|escalat\w*)\b/i;
	S.isConflict = function (title) { return S.CONFLICT_RE.test(String(title || '')) && !/\belection|\bprime minister of|\bnominee\b|\bapproval\b/i.test(String(title || '')); };
	// merge Polymarket / Kalshi lists, drop duplicates and non-conflict events, biggest total volume first
	S.geoMarkets = function (lists) {
		var seen = {}, out = [];
		lists.forEach(function (l) { (l || []).forEach(function (e) { if (seen[e.id] || !S.isConflict(e.title + ' ' + (e.sub || ''))) return; seen[e.id] = 1; out.push(e); }); });
		var size = function (m) { return m.vol || m.contracts || 0; };
		return out.sort(function (a, b) { return size(b) - size(a); });
	};
	// "MES conflict odds": the market's own Yes price for the biggest yes/no conflict questions, nothing added or averaged
	S.conflictOdds = function (markets, n) {
		return (markets || []).filter(function (m) { return m.binary; }).map(function (m) {
			var y = m.outcomes.filter(function (o) { return /^yes$/i.test(o.label); })[0];
			return { title: m.title, yes: y ? y.p : null, vol: m.vol || null, vol24: m.vol24 || null, url: m.url, src: m.src, end: m.end };
		}).filter(function (x) { return x.yes !== null; }).slice(0, n || 6);
	};
	// Kalshi public /events?with_nested_markets=true -> same shape. Ladder events ("Above 3.00%") get the most likely bracket too.
	S.parseKalshi = function (j, cat) {
		var ev = (j && j.events) || [], out = [];
		ev.forEach(function (e) {
			var ms = (e.markets || []).filter(function (m) { return m.status === 'active' || m.status === 'open'; }), oc = [];
			ms.forEach(function (m) {
				var b = num(m.yes_bid_dollars), a = num(m.yes_ask_dollars), l = num(m.last_price_dollars), p = (b !== null && a !== null && a > 0) ? (b + a) / 2 : l;
				if (p !== null) oc.push({ label: String(m.yes_sub_title || m.title || '').slice(0, 80), p: round(p * 100, 1) });
			});
			if (!oc.length) return;
			var vol = 0, v24 = 0; ms.forEach(function (m) { vol += num(m.volume_fp != null ? m.volume_fp : m.volume) || 0; v24 += num(m.volume_24h_fp != null ? m.volume_24h_fp : m.volume_24h) || 0; });
			var series = String(e.series_ticker || e.event_ticker || '').split('-')[0].toLowerCase();
			var item = { id: 'k' + e.event_ticker, src: 'Kalshi', cat: cat || '', title: String(e.title || '').slice(0, 160), sub: e.sub_title || '', url: 'https://kalshi.com/markets/' + encodeURIComponent(series), end: (ms[0] && ms[0].close_time) || null, outcomes: oc };
			// Kalshi counts contracts (each pays $1), not dollars, so these are kept apart from Polymarket's dollar volume
			if (vol) item.contracts = round(vol, 0); if (v24) item.contracts24 = round(v24, 0);
			if (oc.length > 2 && oc.every(function (o) { return /^Above /.test(o.label); })) item.ladder = true;
			var bt = function (o) { return Date.parse(String(o.label).replace(/^Before\s+/i, '')); };
			if (!item.ladder && oc.length > 1 && oc.every(function (o) { return /^Before /i.test(o.label) && isFinite(bt(o)); })) {
				item.dated = true; oc.sort(function (a, b) { return bt(a) - bt(b); }); item.more = Math.max(0, oc.length - 6); item.outcomes = oc.slice(0, 6);
			} else if (!item.ladder) { oc.sort(function (a, b) { return b.p - a.p; }); item.more = Math.max(0, oc.length - 5); item.outcomes = oc.slice(0, 5); }
			else item.likely = S.ladderBucket(oc);
			out.push(item);
		});
		return out;
	};
	// "Above X" ladder (chance falls as X rises) -> most likely bracket between two strikes
	S.ladderBucket = function (oc) {
		var a = oc.map(function (o) { return { x: num(String(o.label).replace(/[^\d.\-]/g, '')), p: o.p }; }).filter(function (o) { return o.x !== null; }).sort(function (u, v) { return u.x - v.x; });
		if (!a.length) return null;
		var pc = /%/.test(oc[0].label), dp = a.some(function (o) { return Math.round(o.x * 10) !== o.x * 10; }) ? 2 : 1, f = function (x) { return x.toFixed(dp) + (pc ? '%' : ''); };
		var best = { label: 'Below ' + f(a[0].x), p: round(100 - a[0].p, 1) }, i;
		for (i = 0; i < a.length; i++) {
			var nx = a[i + 1], p = round(a[i].p - (nx ? nx.p : 0), 1), lab = nx ? f(a[i].x) + ' to ' + f(nx.x) : 'Above ' + f(a[i].x);
			if (p > best.p) best = { label: lab, p: p };
		}
		return best;
	};

	// Bitcoin halving from the chain tip (mempool.space) -> countdown numbers
	S.halving = function (height, avgMs, now) {
		height = num(height); if (!height) throw new Error('no block height');
		var avg = num(avgMs) && avgMs > 60000 && avgMs < 3600000 ? avgMs : 600000, target = (Math.floor(height / 210000) + 1) * 210000, left = target - height, epoch = target / 210000;
		return { height: height, target: target, left: left, avgSec: Math.round(avg / 1000), eta: (now == null ? Date.now() : now) + left * avg, reward: 50 / Math.pow(2, epoch - 1), next: 50 / Math.pow(2, epoch), epochPct: round((1 - left / 210000) * 100, 1) };
	};

	// ---------- Bitcoin ETF flows (BGeometrics bitcoin-data.com, keyless, 15 requests a day per address: the API caches it in Upstash) ----------
	// daily closes from a Yahoo v8 chart -> [[ymd, close]]
	S.yahooCloses = function (j) {
		var r = j && j.chart && j.chart.result && j.chart.result[0]; if (!r) throw new Error('no chart');
		var ts = r.timestamp || [], cl = (r.indicators && r.indicators.quote && r.indicators.quote[0] && r.indicators.quote[0].close) || [], out = [], i;
		for (i = 0; i < ts.length; i++) if (cl[i] != null) out.push([S.ymd(ts[i] * 1000), round(cl[i], 2)]);
		return out;
	};
	// rows [{d, etfFlow (BTC)}] + optional BTC closes -> {days: [[ymd, btc, usd|null]], held (BTC, running total), last, sum7, sum30, ...}
	// US dollars = each day's BTC flow x that day's Bitcoin close (an estimate: issuers report at their own net asset value)
	S.parseEtfFlows = function (rows, closes) {
		if (!Array.isArray(rows) || !rows.length) throw new Error('no ETF flow data');
		var px = {}, pd = [], days = [], held = 0;
		(closes || []).forEach(function (p) { px[p[0]] = p[1]; pd.push(p[0]); });
		pd.sort();
		var priceOn = function (d) { if (px[d] != null) return px[d]; var lo = 0, hi = pd.length - 1, best = null; while (lo <= hi) { var m = (lo + hi) >> 1; if (pd[m] <= d) { best = pd[m]; lo = m + 1; } else hi = m - 1; } return best && S.addDays(best, 5) >= d ? px[best] : null; };
		rows.map(function (r) { return [String(r.d || '').slice(0, 10), num(r.etfFlow)]; }).filter(function (r) { return /^\d{4}-\d\d-\d\d$/.test(r[0]) && r[1] !== null; })
			.sort(function (a, b) { return a[0] < b[0] ? -1 : 1; })
			.forEach(function (r) { var p = priceOn(r[0]); held += r[1]; days.push([r[0], round(r[1], 2), p ? Math.round(r[1] * p) : null]); });
		if (!days.length) throw new Error('no ETF flow rows');
		var sum = function (n, k) { var a = days.slice(-n), t = 0, ok = 0; a.forEach(function (d) { if (d[k] !== null) { t += d[k]; ok++; } }); return ok ? round(t, k === 1 ? 1 : 0) : null; };
		var streak = 0, sign = Math.sign(days[days.length - 1][1]), i;
		for (i = days.length - 1; i >= 0 && Math.sign(days[i][1]) === sign && sign !== 0; i--) streak++;
		var lp = closes && closes.length ? closes[closes.length - 1][1] : null;
		return { days: days, held: Math.round(held), heldUsd: lp ? Math.round(held * lp) : null, last: days[days.length - 1], streak: streak * (sign || 0),
			sum7: { btc: sum(7, 1), usd: sum(7, 2) }, sum30: { btc: sum(30, 1), usd: sum(30, 2) }, first: days[0][0], usd: !!lp };
	};

	// ---------- MES Smart Money / Dumb Money (CFTC Commitments of Traders, our own composite) ----------
	S.COT_MARKETS = { '13874A': 'E-mini S&P 500', '209742': 'E-mini Nasdaq-100', '124603': 'E-mini Dow ($5)', '239742': 'E-mini Russell 2000' };
	S.SMART_DUMB_METHOD = 'Made from the CFTC’s weekly Commitments of Traders report (legacy, futures only) for four US stock-index futures: E-mini S&P 500, Nasdaq-100, Dow and Russell 2000. ' +
		'Smart money = commercial traders (banks, dealers and big institutions that use futures to hedge). Dumb money = non-reportable positions (traders too small to have to report, mostly individuals). ' +
		'For each market we take each group’s net position (long minus short) as a share of open interest and rank it against the last 156 weeks (3 years): 0 = the most bearish that group has been in 3 years, 100 = the most bullish. ' +
		'The four markets are averaged. Positions are as of Tuesday and published the following Friday, so it is always a few days old. Our own composite, not SentimenTrader’s (theirs is proprietary and uses other inputs).';
	// running total of the daily flows = bitcoin held by the funds -> [[ymd, BTC]]
	S.etfHeld = function (days) { var h = 0; return (days || []).map(function (d) { h += d[1]; return [d[0], Math.round(h)]; }); };
	S.sdLabel = function (v) { return v < 20 ? 'Very bearish' : v < 40 ? 'Bearish' : v <= 60 ? 'Neutral' : v <= 80 ? 'Bullish' : 'Very bullish'; };
	// Socrata rows -> {date, smart, dumb, label, parts, hist: [[ymd, smart, dumb]]}
	S.smartDumb = function (rows, win, keep) {
		win = win || 156;
		var by = {};
		(rows || []).forEach(function (r) {
			var c = String(r.cftc_contract_market_code || '').trim(), d = String(r.report_date_as_yyyy_mm_dd || '').slice(0, 10), oi = num(r.open_interest_all);
			if (!S.COT_MARKETS[c] || !/^\d{4}-\d\d-\d\d$/.test(d) || !oi) return;
			var cn = num(r.comm_positions_long_all) - num(r.comm_positions_short_all), nn = num(r.nonrept_positions_long_all) - num(r.nonrept_positions_short_all);
			if (!isFinite(cn) || !isFinite(nn)) return;
			(by[c] = by[c] || {})[d] = [cn / oi * 100, nn / oi * 100];
		});
		var codes = Object.keys(by); if (!codes.length) throw new Error('no COT rows');
		var scored = {}, dates = {};
		codes.forEach(function (c) {
			var ds = Object.keys(by[c]).sort(), sm = ds.map(function (d) { return by[c][d][0]; }), dm = ds.map(function (d) { return by[c][d][1]; });
			scored[c] = {};
			for (var i = 51; i < ds.length; i++) {
				var lo = Math.max(0, i - win + 1);
				scored[c][ds[i]] = [S.pctRank(sm.slice(lo, i + 1), sm[i]), S.pctRank(dm.slice(lo, i + 1), dm[i]), sm[i], dm[i]];
				dates[ds[i]] = 1;
			}
		});
		var hist = [];
		Object.keys(dates).sort().forEach(function (d) {
			var a = codes.map(function (c) { return scored[c][d]; }).filter(Boolean);
			if (a.length < Math.min(3, codes.length)) return;
			var s = 0, m = 0; a.forEach(function (x) { s += x[0]; m += x[1]; });
			hist.push([d, Math.round(s / a.length), Math.round(m / a.length)]);
		});
		if (!hist.length) throw new Error('not enough COT history');
		var lastD = hist[hist.length - 1][0];
		var parts = codes.filter(function (c) { return scored[c][lastD]; }).map(function (c) { var x = scored[c][lastD]; return { code: c, name: S.COT_MARKETS[c], smart: Math.round(x[0]), dumb: Math.round(x[1]), smartNet: round(x[2], 1), dumbNet: round(x[3], 1) }; });
		var n = hist[hist.length - 1], gap = n[1] - n[2];
		return { date: n[0], smart: n[1], dumb: n[2], gap: gap, smartLabel: S.sdLabel(n[1]), dumbLabel: S.sdLabel(n[2]), parts: parts, hist: keep ? hist.slice(-keep) : hist,
			reading: gap >= 40 ? 'Smart money much more bullish than the crowd' : gap >= 15 ? 'Smart money more bullish than the crowd' : gap <= -40 ? 'The crowd much more bullish than smart money' : gap <= -15 ? 'The crowd more bullish than smart money' : 'Both groups about as bullish' };
	};

	// ---------- scoring ----------
	S.fgLabel = function (v) { return v < 25 ? 'Extreme fear' : v < 45 ? 'Fear' : v <= 55 ? 'Neutral' : v <= 75 ? 'Greed' : 'Extreme greed'; };
	S.fgClass = function (v) { return v < 25 ? 'xf' : v < 45 ? 'f' : v <= 55 ? 'n' : v <= 75 ? 'g' : 'xg'; };
	// percentile rank of x in the window (share below, half of the ties), 0-100
	S.pctRank = function (win, x) { var lo = 0, eq = 0; win.forEach(function (w) { if (w < x) lo++; else if (w === x) eq++; }); return win.length ? (lo + eq / 2) / win.length * 100 : null; };
	S.sma = function (vals, n) { var out = [], s = 0; for (var i = 0; i < vals.length; i++) { s += vals[i]; if (i >= n) s -= vals[i - n]; out.push(i >= n - 1 ? s / n : null); } return out; };
	// forward-fill a [[date, v]] series onto the given dates (value known on or before each date)
	S.alignTo = function (dates, series) {
		var a = S.dropNull(series), j = 0, cur = null;
		return dates.map(function (d) { while (j < a.length && a[j][0] <= d) { cur = a[j][1]; j++; } return cur; });
	};
	S.STOCK_FG_METHOD = 'Three parts, equal weight. Each is ranked against its own last 252 trading days (about a year): 0 = the most fearful reading of the year, 100 = the most greedy. ' +
		'(1) Market momentum: the S&P 500 compared with its 125-day average. (2) Volatility: the VIX (lower VIX = more greed, so its rank is flipped). ' +
		'(3) Junk-bond demand: the ICE BofA US High Yield spread over Treasuries (a narrower spread = more greed, flipped too). Data: FRED (S&P Dow Jones Indices, Cboe, ICE).';
	// MES's own stock-market fear & greed composite. sp, vix, hy = FRED rows. Returns today + a daily history of the last `days` trading days.
	S.stockFearGreed = function (sp, vix, hy, days) {
		var spx = S.dropNull(sp); if (spx.length < 125 + 252) throw new Error('not enough S&P 500 history');
		var dates = spx.map(function (p) { return p[0]; }), px = spx.map(function (p) { return p[1]; }), ma = S.sma(px, 125), v = S.alignTo(dates, vix), h = S.alignTo(dates, hy);
		var mom = px.map(function (x, i) { return ma[i] ? (x / ma[i] - 1) * 100 : null; }), hist = [], parts = null, W = 252, i, lo = Math.max(124 + W, dates.length - (days || 260));
		for (i = lo; i < dates.length; i++) {
			if (mom[i] === null || v[i] === null || h[i] === null) continue;
			var wm = mom.slice(i - W + 1, i + 1), wv = v.slice(i - W + 1, i + 1).filter(function (x) { return x !== null; }), wh = h.slice(i - W + 1, i + 1).filter(function (x) { return x !== null; });
			var a = S.pctRank(wm, mom[i]), b = 100 - S.pctRank(wv, v[i]), c = 100 - S.pctRank(wh, h[i]), sc = Math.round((a + b + c) / 3);
			hist.push([dates[i], sc]);
			parts = [{ key: 'momentum', name: 'Momentum: S&P 500 vs its 125-day average', value: round(mom[i], 2), unit: '%', score: Math.round(a) },
				{ key: 'vix', name: 'Volatility: VIX', value: v[i], unit: '', score: Math.round(b) },
				{ key: 'junk', name: 'Junk-bond spread over Treasuries', value: h[i], unit: '%', score: Math.round(c) }];
		}
		if (!hist.length) throw new Error('no overlapping data');
		var n = hist[hist.length - 1];
		return { score: n[1], label: S.fgLabel(n[1]), date: n[0], parts: parts, hist: hist, sp: px[px.length - 1], ma125: round(ma[ma.length - 1], 2) };
	};
	// monthly index -> year-over-year % (CPI inflation)
	S.yoy = function (rows) {
		var m = {}, out = []; S.dropNull(rows).forEach(function (p) { m[p[0].slice(0, 7)] = p[1]; });
		Object.keys(m).sort().forEach(function (k) { var y = +k.slice(0, 4), prev = (y - 1) + k.slice(4); if (m[prev]) out.push([k, round((m[k] / m[prev] - 1) * 100, 2)]); });
		return out;
	};
	// Cleveland Fed Inflation Nowcasting (clevelandfed.org/-/media/files/webcharts/inflationnowcasting/nowcast_year.json, FusionCharts JSON):
	// one chart per target month (chart.subcaption "2026-12"), daily nowcasts of year-over-year CPI / core CPI / PCE / core PCE and, once
	// released, the actual figure. Labels are "MM/DD" (no year): the year is the one that puts the day nearest the target month.
	// -> { asOf, months: [{ m, now: {cpi, core, pce, cpce} (latest nowcast; for released months the last one before release),
	//      act: {...} (null until released), days: [[YYYY-MM-DD, cpi, core, pce, cpce]] (only the newest `nDays` months) }] } oldest first
	S.NOWCAST_KEYS = ['cpi', 'core', 'pce', 'cpce'];
	S.parseNowcast = function (arr, nMonths, nDays) {
		if (!Array.isArray(arr) || !arr.length) throw new Error('no nowcast charts');
		var names = { 'CPI Inflation': 'cpi', 'Core CPI Inflation': 'core', 'PCE Inflation': 'pce', 'Core PCE Inflation': 'cpce' }, out = [], asOf = null;
		var num = function (x) { var v = x && x.value !== '' && x.value != null ? +x.value : NaN; return isFinite(v) ? round(v, 3) : null; };
		arr.forEach(function (c) {
			var sc = String(c && c.chart && c.chart.subcaption || ''), mm = sc.match(/^(\d{4})-(\d{1,2})$/);
			if (!mm) return;
			var ty = +mm[1], tm = +mm[2], m = ty + '-' + (tm < 10 ? '0' : '') + tm;
			var cm = String(c.chart._comment || '').match(/^(\d{4}-\d{2}-\d{2})/); if (cm && (!asOf || cm[1] > asOf)) asOf = cm[1];
			var cats = ((c.categories && c.categories[0] && c.categories[0].category) || []).filter(function (k) { return !k.vline; }).map(function (k) {
				var p = String(k.label || '').match(/^(\d{1,2})\/(\d{1,2})$/); if (!p) return null;
				var lm = +p[1], best = null;
				[ty - 1, ty, ty + 1].forEach(function (y) { var d = Math.abs((y * 12 + lm) - (ty * 12 + tm)); if (!best || d < best[1]) best = [y, d]; });
				return best[0] + '-' + (lm < 10 ? '0' : '') + lm + '-' + (p[2].length < 2 ? '0' : '') + p[2];
			});
			var now = {}, act = {}, ser = {}, hasAct = false;
			(c.dataset || []).forEach(function (d) {
				var nm = String(d.seriesname || ''), actual = /^Actual /.test(nm), k = names[nm.replace(/^Actual /, '')];
				if (!k) return;
				var vals = (d.data || []).map(num), lastV = null;
				vals.forEach(function (v) { if (v != null) lastV = v; });
				if (actual) { act[k] = lastV; if (lastV != null) hasAct = true; } else { now[k] = lastV; ser[k] = vals; }
			});
			if (S.NOWCAST_KEYS.every(function (k) { return now[k] == null; })) return;
			var days = [];
			cats.forEach(function (dt, i) {
				if (!dt) return;
				var row = [dt].concat(S.NOWCAST_KEYS.map(function (k) { return ser[k] && ser[k][i] != null ? ser[k][i] : null; }));
				if (row.slice(1).some(function (v) { return v != null; })) days.push(row);
			});
			S.NOWCAST_KEYS.forEach(function (k) { if (now[k] === undefined) now[k] = null; if (act[k] === undefined) act[k] = null; });
			out.push({ m: m, now: now, act: hasAct ? act : null, days: days });
		});
		if (!out.length) throw new Error('no nowcast months');
		out.sort(function (a, b) { return a.m < b.m ? -1 : a.m > b.m ? 1 : 0; });
		out = out.slice(-(nMonths || 25));
		out.forEach(function (o, i) { if (i < out.length - (nDays == null ? 3 : nDays)) delete o.days; });
		return { asOf: asOf, months: out };
	};
	// NBER recession months (USREC 0/1) -> [[start YYYY-MM, end YYYY-MM], ...]
	S.recessions = function (rows) {
		var out = [], cur = null; S.dropNull(rows).forEach(function (p) { var k = p[0].slice(0, 7); if (p[1] === 1) { if (!cur) cur = [k, k]; else cur[1] = k; } else if (cur) { out.push(cur); cur = null; } });
		if (cur) out.push(cur);
		return out;
	};
	// periods where a series is below zero (yield-curve inversions) -> [[start, end, min], ...]
	S.belowZero = function (rows) {
		var out = [], cur = null; S.dropNull(rows).forEach(function (p) { if (p[1] < 0) { if (!cur) cur = [p[0], p[0], p[1]]; else { cur[1] = p[0]; cur[2] = Math.min(cur[2], p[1]); } } else if (cur) { out.push(cur); cur = null; } });
		if (cur) out.push(cur);
		return out;
	};

	// ---------- the Fed's calendar (hand-entered from federalreserve.gov/monetarypolicy/fomccalendars.htm, checked 2026-10-24) ----------
	// [first day, second day (decision at 2:00 pm Eastern), Summary of Economic Projections + dot plot?]
	S.FOMC = [
		['2026-01-27', '2026-01-28', 0], ['2026-03-17', '2026-03-18', 1], ['2026-04-28', '2026-04-29', 0], ['2026-06-16', '2026-06-17', 1],
		['2026-07-28', '2026-07-29', 0], ['2026-09-15', '2026-09-16', 1], ['2026-10-27', '2026-10-28', 0], ['2026-12-08', '2026-12-09', 1],
		['2027-01-26', '2027-01-27', 0], ['2027-03-16', '2027-03-17', 1], ['2027-04-27', '2027-04-28', 0], ['2027-06-08', '2027-06-09', 1],
		['2027-07-27', '2027-07-28', 0], ['2027-09-14', '2027-09-15', 1], ['2027-10-26', '2027-10-27', 0], ['2027-12-07', '2027-12-08', 1]];
	S.FOMC_CHECKED = '2026-10-24';
	// 2:00 pm in New York on that date, as a UTC timestamp (EDT = UTC-4 from the 2nd Sunday of March to the 1st Sunday of November)
	S.nyTwoPm = function (ymd) {
		var y = +ymd.slice(0, 4), mar = new Date(Date.UTC(y, 2, 1)), nov = new Date(Date.UTC(y, 10, 1));
		var dstStart = Date.UTC(y, 2, 1 + (7 - mar.getUTCDay()) % 7 + 7), dstEnd = Date.UTC(y, 10, 1 + (7 - nov.getUTCDay()) % 7), d = Date.parse(ymd + 'T00:00:00Z');
		return d + ((d >= dstStart && d < dstEnd) ? 18 : 19) * 3600e3;
	};
	S.nextFomc = function (now) {
		now = now || Date.now();
		for (var i = 0; i < S.FOMC.length; i++) { var f = S.FOMC[i], t = S.nyTwoPm(f[1]); if (t + 2 * 3600e3 > now) return { start: f[0], end: f[1], sep: !!f[2], at: t, live: now >= Date.parse(f[0] + 'T13:00:00Z') && now < t + 2 * 3600e3, idx: i, left: S.FOMC.length - i }; }
		return null;
	};
	S.countdown = function (ms) {
		if (ms <= 0) return S.T('now');
		var d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 3600e3), m = Math.floor(ms % 3600e3 / 60e3);
		return d > 0 ? S.T('{d}d {h}h', { d: d, h: h }) : h > 0 ? S.T('{h}h {m}m', { h: h, m: m }) : S.T('{m}m', { m: m });
	};

	// ---------- the Doomsday Clock (hand-entered from the Bulletin of the Atomic Scientists' own timeline, checked 2026-10-25) ----------
	// [year of the statement, seconds to midnight]. Every setting since 1947, including the years it stayed the same ("It is still ...").
	// Source: https://thebulletin.org/doomsday-clock/timeline/ ; latest: https://thebulletin.org/doomsday-clock/ ("It is 85 seconds to midnight", 27 Jan 2026).
	S.DOOMSDAY = [[1947, 420], [1949, 180], [1953, 120], [1960, 420], [1963, 720], [1968, 420], [1969, 600], [1972, 720], [1974, 540], [1980, 420], [1981, 240],
		[1984, 180], [1988, 360], [1990, 600], [1991, 1020], [1995, 840], [1998, 540], [2002, 420], [2007, 300], [2010, 360], [2012, 300], [2015, 180], [2016, 180],
		[2017, 150], [2018, 120], [2019, 120], [2020, 100], [2021, 100], [2022, 100], [2023, 90], [2024, 90], [2025, 89], [2026, 85]];
	S.DOOMSDAY_LATEST = { seconds: 85, announced: '2026-01-27', url: 'https://thebulletin.org/doomsday-clock/' };
	S.DOOMSDAY_SRC = 'https://thebulletin.org/doomsday-clock/timeline/';
	S.DOOMSDAY_CHECKED = '2026-10-25';
	S.clockText = function (sec) { return sec >= 120 ? S.T('{n} minutes', { n: sec % 60 ? (sec / 60).toFixed(1) : String(sec / 60) }) : S.T('{n} seconds', { n: sec }); };
	// step series for the chart: each setting holds until the next one (or `toYmd`), in minutes
	S.doomsdaySteps = function (toYmd) {
		var out = [], d = S.DOOMSDAY;
		d.forEach(function (x, i) { var m = round(x[1] / 60, 3); out.push([x[0] + '-01-15', m]); out.push([i + 1 < d.length ? (d[i + 1][0] - 1) + '-12-31' : (toYmd || x[0] + '-12-31'), m]); });
		return out;
	};
	S.doomsdayStats = function () {
		var d = S.DOOMSDAY, lo = d.reduce(function (a, x) { return x[1] < a[1] ? x : a; }), hi = d.reduce(function (a, x) { return x[1] > a[1] ? x : a; }), n = d[d.length - 1], p = null;
		for (var i = d.length - 2; i >= 0; i--) if (d[i][1] !== n[1]) { p = d[i]; break; }
		return { now: n, closest: lo, farthest: hi, lastMove: p ? { from: p[1], to: n[1], year: n[0] } : null };
	};

	// ---------- published estimates of what the 2026 Iran war has cost the US (hand-entered; each line = its source, its date) ----------
	// Deliberately NOT a running ticker: the only published daily rate (CSIS, $891.4M/day) is for the opening 100 hours, the Pentagon totals
	// are cumulative figures given on dates (one of them includes costs "anticipated" to 30 Sep), and there was a ceasefire for part of the time,
	// so extrapolating any rate to today would be our own guess. [date, US$ billions, who, what it covers, source URL]
	S.WAR_COSTS = [
		['2026-03-06', 3.7, 'CSIS (Mark Cancian, Chris Park)', 'First 100 hours, about $891.4 million a day; built from CBO unit operating costs plus munitions (about $3.5 billion of it unbudgeted). Independent think-tank estimate.', 'https://www.aljazeera.com/news/2026/3/6/cost-to-us-for-war-on-iran-is-3-7bn-in-first-100-hours-says-think-tank'],
		['2026-03-12', 11.3, 'Pentagon briefing to Congress (reported by The New York Times)', 'First six days; "more than" this, and leaves out many costs of the build-up before the strikes.', 'https://www.newarab.com/news/us-says-iran-campaign-cost-11-billion-six-days'],
		['2026-04-29', 25, 'Jules Hurst III, acting Pentagon Comptroller, House Armed Services Committee', 'To that day, about 60 days in: mostly munitions, plus operations, maintenance and equipment replacement.', 'https://www.nbcnews.com/politics/congress/iran-war-cost-25-billion-dollars-us-munitions-hegseth-armed-services-rcna342714'],
		['2026-07-21', 37.5, 'Defense Secretary Pete Hegseth, Senate Appropriations Committee', 'Includes some military pay, operations and maintenance and "other anticipated costs" through 30 Sep 2026; apparently not repairs to damaged bases.', 'https://www.airandspaceforces.com/hegseth-iran-war-cost-37-5b/'],
		['2026-08-13', 42, 'Pentagon estimate sent to the congressional defense committees (reported by The Hill)', '"Over" this; $4.5 billion more than the July figure.', 'https://thehill.com/policy/defense/6090292-pentagon-iran-war-cost-increase/']];
	S.WAR_START = '2026-02-28'; // US-Israeli strikes began on Saturday 28 Feb 2026 (Al Jazeera, 6 Mar 2026: the war "entered its seventh day on Friday")
	S.WAR_COSTS_CHECKED = '2026-10-25';

	// ---------- formatting ----------
	S.money = function (v, opt) {
		if (v === null || v === undefined || !isFinite(v)) return '—';
		var a = Math.abs(v);
		if (opt === 'big' || a >= 1e9) { var u = a >= 1e12 ? ['T', 1e12] : a >= 1e9 ? ['B', 1e9] : a >= 1e6 ? ['M', 1e6] : a >= 1e3 ? ['K', 1e3] : ['', 1]; return '$' + (v / u[1]).toFixed(a / u[1] >= 100 ? 0 : a / u[1] >= 10 ? 1 : 2) + u[0]; }
		var d = a >= 1000 ? 0 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
		return '$' + v.toLocaleString('en-US', { minimumFractionDigits: a >= 1000 ? 0 : d, maximumFractionDigits: d });
	};
	S.fmt = function (v, d) { if (v === null || v === undefined || !isFinite(v)) return '—'; return v.toLocaleString('en-US', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); };
	S.pct = function (v, d) { if (v === null || v === undefined || !isFinite(v)) return '—'; return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 2 : d) + '%'; };
	S.bp = function (pts) { return Math.round(pts * 100) + ' bp'; };
	S.ago = function (ms) { var m = Math.round(ms / 60e3); if (m < 60) return S.T('{n} min', { n: m }); var h = Math.round(m / 60); if (h < 48) return S.T('{n} h', { n: h }); return S.T('{n} days', { n: Math.round(h / 24) }); };

	// ---------- "what changed since your last visit" ----------
	// the values the summary strip shows, in comparable units
	S.snapshot = function (src) {
		var g = function (k) { return src[k] && src[k].ok ? src[k].data : null; }, o = {}, c = g('coins'), m = g('markets'), r = g('rates');
		if (g('fng')) o.cfg = g('fng').now.v;
		if (g('stockfg')) o.sfg = g('stockfg').score;
		(c || []).forEach(function (x) { if (x.id === 'bitcoin') o.btc = x.price; if (x.id === 'ethereum') o.eth = x.price; });
		if (m) ['spx', 'gold', 'oil'].forEach(function (k) { if (m[k]) o[k] = m[k].price; });
		if (r) { if (r.latest.dgs10) o.t10 = r.latest.dgs10[1]; if (r.latest.spread) o.spread = r.latest.spread[1]; if (r.latest.dff) o.dff = r.latest.dff[1]; }
		return o;
	};
	// kinds: 'pts' = index points (F&G), 'pct' = price, % change, 'rate' = a percentage rate, change in bp. Threshold = when it counts as a real change.
	S.SNAP = { cfg: ['Crypto Fear & Greed', 'pts', 5], sfg: ['Stock Fear & Greed', 'pts', 5], btc: ['Bitcoin', 'pct', 2], eth: ['Ether', 'pct', 2], spx: ['S&P 500', 'pct', 1], gold: ['Gold', 'pct', 1], oil: ['Oil', 'pct', 2], t10: ['10-year yield', 'rate', 0.05], spread: ['10y − 2y', 'rate', 0.05], dff: ['Fed funds', 'rate', 0.05] };
	S.changes = function (prev, cur) {
		var out = [];
		Object.keys(S.SNAP).forEach(function (k) {
			if (prev[k] == null || cur[k] == null) return;
			var s = S.SNAP[k], d = s[1] === 'pct' ? (cur[k] / prev[k] - 1) * 100 : cur[k] - prev[k], big = Math.abs(d) >= s[2];
			var txt = s[1] === 'pct' ? S.pct(d, 1) : s[1] === 'rate' ? (d >= 0 ? '+' : '−') + Math.round(Math.abs(d) * 100) + ' bp' : S.T('{n} pts', { n: (d >= 0 ? '+' : '−') + Math.abs(Math.round(d)) });
			out.push({ key: k, name: s[0], delta: round(d, 4), text: txt, big: big, up: d > 0 });
		});
		return out;
	};

	// ---------- plain-English glossary for the "?" buttons ----------
	S.GLOSSARY = {
		cfg: ['Crypto Fear & Greed Index', 'A 0 to 100 mood score for the crypto market published daily by alternative.me. It mixes price volatility, momentum and trading volume, social media, Bitcoin dominance and Google searches. Low numbers mean people are scared; high numbers mean they are excited. Some traders read extreme fear as a sign that prices are low and extreme greed as a sign of froth, but it does not predict prices.'],
		sfg: ['MES Stock Fear & Greed (our own composite)', 'Our own 0 to 100 mood score for the US stock market, made only from free public data so you can check it. It is not CNN’s Fear & Greed Index (that one is proprietary). How it is worked out: ' ],
		fgscale: ['Reading the 0-100 scale', '0-24 extreme fear, 25-44 fear, 45-55 neutral, 56-75 greed, 76-100 extreme greed. It describes the mood right now, not what happens next.'],
		vix: ['VIX', 'The Cboe Volatility Index, often called the market’s “fear gauge”. It is worked out from S&P 500 option prices and shows how much movement traders expect over the next 30 days, as an annual percentage. Around 12-15 is calm, 20+ is nervous, 30+ is fearful, and 40+ usually only happens in a crash or crisis.'],
		momentum: ['Momentum (125-day average)', 'Compares the S&P 500 today with its average closing price over the last 125 trading days (about six months). Well above the average = prices have been rising strongly (greed); below it = falling (fear).'],
		junk: ['Junk-bond (high-yield) spread', 'How much more interest risky companies have to pay than the US government, in percentage points. When investors are relaxed they accept a small extra (a narrow spread); when they are scared they demand much more (a wide spread). Series: ICE BofA US High Yield Index option-adjusted spread.'],
		mcap: ['Market cap', 'Price times the number of coins (or shares) in existence. The total crypto market cap adds this up for every coin CoinGecko tracks.'],
		dominance: ['Bitcoin dominance', 'Bitcoin’s share of the total crypto market cap. Rising dominance usually means money is moving into Bitcoin from smaller coins (often in nervous times); falling dominance means other coins are gaining faster (sometimes called “alt season”).'],
		stablecoin: ['Stablecoins', 'Tokens designed to stay worth one US dollar (or another currency), such as USDT and USDC, backed by cash, bonds or other assets. Their total supply is a rough measure of how much dollar money is sitting inside crypto, ready to be used.'],
		mood: ['Market mood by sector', 'One line per area of the markets, worked out from this page\u2019s own numbers with fixed rules (listed under the table): fear and greed readings for crypto and stocks, the recent price trend for coins, gold, oil and the dollar, the direction of the Fed, the shape of the yield curve, inflation, the recession odds markets give, and how tense the world is. Red = stressed or falling, green = calm or rising, grey = neutral. It describes now; it is not a forecast. Click a row to see the details on its tab.'],
		funding: ['Funding rate', 'On perpetual futures (perps) the two sides pay each other every hour so the perp price stays near the real price. Positive funding = traders betting on a rise (longs) pay those betting on a fall (shorts). On Hyperliquid the normal level is 0.00125% an hour (about 11% a year, paid by longs); well above that means many people are leaning the same way with borrowed money, negative means shorts are the crowded side. Crowded positioning can unwind sharply in either direction; it is not a price forecast.'],
		oi: ['Open interest', 'The total value of perp positions still open (counted once, not long plus short). Rising open interest with rising prices means new leveraged money is coming in; a sudden drop means positions were closed or liquidated.'],
		halving: ['Bitcoin halving', 'Every 210,000 blocks (about every four years) the number of new bitcoins paid to miners for each block is cut in half. The 2024 halving cut it from 6.25 to 3.125 BTC. The countdown uses the current block height and the recent average time between blocks, so the date drifts a little.'],
		spark: ['Sparkline', 'A tiny chart without axes that shows the shape of the price over the last 7 days (crypto) or 3 months (markets). Green if it ended higher than it started, red if lower.'],
		sp500: ['S&P 500', 'An index of about 500 of the largest US companies, weighted by size. It is the most common yardstick for “the stock market”.'],
		nasdaq: ['Nasdaq Composite', 'Every stock listed on the Nasdaq exchange, heavy in technology companies.'],
		dow: ['Dow Jones Industrial Average', '30 large US companies, weighted by share price rather than size. The oldest of the three main US indexes.'],
		gold: ['Gold', 'Price of one troy ounce in US dollars (COMEX gold futures, front month). Often bought as a safe haven when people worry about inflation or crises.'],
		oil: ['Oil (WTI)', 'West Texas Intermediate crude oil, US dollars per barrel (NYMEX futures, front month). Oil prices feed into fuel, shipping and inflation.'],
		dxy: ['US Dollar Index (DXY)', 'The US dollar measured against six major currencies (mostly the euro, then the yen, pound, Canadian dollar, Swedish krona and Swiss franc). Up = the dollar is getting stronger.'],
		fedfunds: ['Federal funds rate', 'The interest rate US banks charge each other for overnight loans. The Fed sets a target range (for example 4.25% to 4.50%) and steers the actual rate (the “effective” rate) into it. It ripples out to mortgages, car loans, savings accounts and business borrowing.'],
		treasury: ['Treasury yields (2-year, 10-year)', 'The interest the US government pays to borrow for 2 or 10 years, as set by trading in its bonds. The 2-year mostly tracks where people expect the Fed to put rates; the 10-year also reflects long-run growth and inflation expectations, and it drives mortgage rates.'],
		yieldcurve: ['Yield curve', 'A line of interest rates for borrowing over different lengths of time. Normally long-term rates are higher than short-term ones (lenders want more to tie money up longer), so the curve slopes up. The 10-year minus 2-year difference is a simple way to measure the slope.'],
		inversion: ['Yield-curve inversion', 'When short-term rates are higher than long-term rates (10-year minus 2-year below zero). It has come before every US recession since the 1970s, usually 6 to 24 months earlier, but the timing varies a lot, and as of late 2026 the 2022-2024 inversion (the longest on record) had not been followed by an NBER-dated recession. Treat it as a warning light, not a forecast.'],
		recession: ['Recession (grey bands)', 'Periods the National Bureau of Economic Research (NBER) dates as US recessions: a significant fall in economic activity that lasts more than a few months. They are dated after the fact, often a year later.'],
		bps: ['Basis points (bp)', 'One basis point is one hundredth of a percentage point: 0.25% = 25 bp. Rate changes are usually quoted this way, so a “25 bp cut” takes 4.50% to 4.25%.'],
		fomc: ['FOMC', 'The Federal Open Market Committee: the 12 people at the Fed who vote on US interest rates (the 7 Board governors, the New York Fed president and 4 of the other 11 regional Fed presidents in rotation). It meets eight times a year; the decision is published at 2:00 pm Eastern on the second day, followed by the Chair’s press conference at 2:30.'],
		dotplot: ['Dot plot', 'At four of the eight meetings (marked with a dot here) each FOMC participant marks where they think the fed funds rate should be at the end of this year and the next few years. The chart of those dots shows the committee’s range of views. It is not a promise and often changes.'],
		cpi: ['CPI inflation', 'The Consumer Price Index tracks the price of a basket of things households buy (food, rent, fuel, clothing, services). Inflation here is the change from the same month a year earlier. The Fed aims for about 2% a year, measured with a related index (PCE).'],
		nowcast: ['Inflation nowcast (Cleveland Fed)', 'An estimate of this month\u2019s inflation made before the official number comes out. The Federal Reserve Bank of Cleveland updates it every business day from daily oil and gasoline prices and the latest monthly price data, for four measures: CPI, core CPI (without food and energy), PCE and core PCE (the Fed\u2019s preferred measure). The official CPI arrives about two weeks after the month ends and PCE about four weeks after, so the nowcast gives an early read. It is a model\u2019s estimate and can miss, mostly on core inflation; the chart shows how close it came in past months.'],
		policyrate: ['Policy rate', 'The main interest rate a central bank sets. Bank of Canada: the target for the overnight rate. ECB: the deposit facility rate (what banks earn on money left with the ECB). Bank of England: Bank Rate.'],
		pred: ['Prediction markets', 'Websites where people trade contracts that pay $1 if something happens and $0 if it does not. The price of a “Yes” share, in cents, is read as the crowd’s chance: 70¢ = about 70%. They react fast to news but they can be wrong, thin markets can be moved by a few traders, and they are not available or legal everywhere.'],
		odds: ['Reading the odds', 'Polymarket shows the last trade price of “Yes”; for Kalshi we use the middle of the best bid and ask. In a market with several answers (“How many cuts?”) the chances should add up to about 100%. A “ladder” like “Above 3.00%, Above 3.25% ...” shows the chance of each level; the most likely range is the step with the biggest drop between two rungs.'],
		vol: ['24h volume', 'How much money changed hands in that market over the last 24 hours. Bigger volume usually means a price that is harder to push around.'],
		doomsday: ['Doomsday Clock', 'A symbol, not a measurement. Since 1947 the Bulletin of the Atomic Scientists (founded by scientists from the Manhattan Project) has set the hands once a year, usually in late January, to show how close its Science and Security Board judges humanity to be to a man-made global catastrophe: nuclear war first, and since 2007 also climate change, and lately biological threats and AI. Midnight = catastrophe. It is an expert opinion, not a probability, and it is not updated when news breaks between announcements.'],
		geoodds: ['Conflict odds from prediction markets', 'The price of a “Yes” share on Polymarket or Kalshi for questions about wars, ceasefires, invasions and blockades, read as the traders’ chance. We only show the markets’ own numbers: no averaging, weighting or MES index on top. Markets about war are often thin and can be moved by a few traders or by rumours, they can be worded in surprising ways (always read the rules on the market page), and they are not open to everyone in every country.'],
		dated: ['“By ...?” and “through ...?” markets', 'Some questions are split into dates: “Ceasefire continues through October 31 / November 30 / December 31”. Each date is its own yes/no market, shown here earliest first. For “continues through” the chance usually falls the further out you go; for “happens by” it usually rises.'],
		contracts: ['Kalshi volume (contracts)', 'Kalshi reports how many contracts were traded, not dollars. Each contract pays $1 if the answer is Yes, so the dollars that changed hands are less than the contract count.'],
		warcost: ['War-cost estimates', 'Official figures come from the Pentagon (testimony or briefings to Congress) and are cumulative totals on the day they were given; what they include changes (some leave out the build-up, base repairs, veterans’ care or interest on borrowing). Think-tank estimates such as CSIS work from Congressional Budget Office unit costs. Long-run studies (for example Brown University’s Costs of War project) count far more, so different numbers can all be honest. We list each with its date and source instead of running a live counter.'],
		etf: ['Spot Bitcoin ETF flows', 'US exchange-traded funds that hold real bitcoin (BlackRock IBIT, Fidelity FBTC, Grayscale GBTC and others, trading since January 11, 2024). An inflow means investors bought new fund shares, so the funds bought bitcoin; an outflow means shares were cashed in and bitcoin was sold. Totals for all US spot funds, counted in bitcoin by BGeometrics; the dollar figure is that day\u2019s bitcoin amount times the Bitcoin closing price, so it can differ a little from the funds\u2019 own reports. Big flows show what large investors are doing; they follow the price as often as they lead it.'],
		etfheld: ['Bitcoin held by US spot ETFs', 'The running total of every day\u2019s net flow since the funds opened: about how many bitcoins all US spot ETFs hold together. It starts at zero on January 11, 2024, so the bitcoin Grayscale already held in its trust before it became an ETF is not counted.'],
		smartdumb: ['MES Smart Money / Dumb Money', 'Two 0 to 100 scores for how bullish two groups of stock-futures traders are compared with the last three years. The idea, made popular by SentimenTrader, is that hedgers (\u201csmart money\u201d) tend to buy when prices have fallen and sell into rallies, while small traders (\u201cdumb money\u201d) tend to chase the trend, so the two often point opposite ways at turning points. It describes positioning, not what happens next; there are long stretches where it says little. How it is worked out: '],
		cot: ['Commitments of Traders (COT)', 'A weekly report by the US Commodity Futures Trading Commission listing how many futures contracts each type of trader holds long and short, as of Tuesday, published Friday afternoon. \u201cCommercials\u201d use futures to hedge their business; \u201cnon-reportable\u201d positions belong to traders below the reporting size, mostly individuals.'],
		feargauges: ['Markets’ fear gauges', 'Prices that often jump when people get scared: oil (supply worries, especially around the Strait of Hormuz, where about a fifth of the world’s oil passes), gold (a traditional safe haven), the VIX (expected stock-market swings) and the US dollar. They react to many things besides conflict, so a move is a hint, not proof.']
	};
	S.GLOSSARY.sfg[1] += S.STOCK_FG_METHOD;
	S.GLOSSARY.smartdumb[1] += S.SMART_DUMB_METHOD;

	if (typeof module !== 'undefined' && module.exports) module.exports = S;
	else root.MESSig = S;
})(typeof window !== 'undefined' ? window : this);

/* MES Iran War Tracker: pure data + helpers (no DOM, no network). Used by the page (window.MESIran) AND by the aggregator
   mes.fm/api/iran-war.js, which requires a byte-identical copy at mes.fm/api/_iran-lib.js (after editing: cp tool_apps_src/iran-war-tracker/lib.js mes.fm/api/_iran-lib.js).
   Tests: node tool_apps_src/iran-war-tracker-tests.js.
   Every event / statement / energy item below is hand-entered from a published report and carries that report's link. Wording is neutral
   ("reported", "according to"); nothing here is a forecast. Data file: data.js (window.MESIran.DATA / module.exports.DATA). */
(function (root) {
	'use strict';
	var I = {};
	// ---------- language: translated pages set I.L = window.IW_I18N ({s: {English: translation}}). I.T(english, {name: value}) ----------
	I.L = null;
	I.T = function (s, v) { var L = I.L, t = L && L.s && L.s[s]; if (typeof t !== 'string' || !t) t = s; return v ? t.replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }) : t; };

	// ---------- who struck (map colours are the same in light and dark mode) ----------
	I.SIDES = {
		'us': { label: 'United States', col: '#2563eb', grp: 'on' },
		'israel': { label: 'Israel', col: '#0891b2', grp: 'on' },
		'us+israel': { label: 'United States and Israel', col: '#4f46e5', grp: 'on' },
		'iran': { label: 'Iran', col: '#ea580c', grp: 'by' },
		'iran-allied': { label: 'Groups aligned with Iran', col: '#b45309', grp: 'by' }
	};
	// grp: 'on' = strikes on Iran (and on groups aligned with it), 'by' = strikes by Iran or aligned groups
	I.TYPES = {
		nuclear: 'Nuclear site', military: 'Military site', 'air-base': 'Air base', missile: 'Missile / drone site', energy: 'Energy',
		'port-shipping': 'Port / shipping', government: 'Government / leadership', city: 'City / residential area', other: 'Other'
	};
	I.TYPE_ICON = { nuclear: '☢', military: '✖', 'air-base': '✈', missile: '▲', energy: '⚡', 'port-shipping': '⚓', government: '★', city: '■', other: '●' };

	// ---------- events: filter / sort / group ----------
	// f = {war: 'all'|'2025'|'2026', side: 'all'|'on'|'by', types: {type: false to hide}, from: ymd, to: ymd, q: text}
	I.warOf = function (e) { return e.date < '2026-01-01' ? '2025' : '2026'; };
	I.grpOf = function (e) { var s = I.SIDES[e.by]; return s ? s.grp : 'by'; };
	I.keep = function (e, f) {
		f = f || {};
		if (f.war && f.war !== 'all' && I.warOf(e) !== f.war) return false;
		if (f.side && f.side !== 'all' && I.grpOf(e) !== f.side) return false;
		if (f.types && f.types[e.type] === false) return false;
		if (f.from && e.date < f.from) return false;
		if (f.to && e.date > f.to) return false;
		if (f.q) {
			var hay = (e.place + ' ' + e.desc + ' ' + (I.COUNTRY[e.cc] || e.cc) + ' ' + (I.TYPES[e.type] || '') + ' ' + ((I.SIDES[e.by] || {}).label || '')).toLowerCase();
			var ok = String(f.q).toLowerCase().split(/\s+/).filter(Boolean).every(function (w) { return hay.indexOf(w) >= 0; });
			if (!ok) return false;
		}
		return true;
	};
	I.filter = function (list, f) { return (list || []).filter(function (e) { return I.keep(e, f); }); };
	I.sortEvents = function (list, dir) { return list.slice().sort(function (a, b) { return dir === 'asc' ? (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) : (a.date < b.date ? 1 : a.date > b.date ? -1 : 0); }); };
	I.counts = function (list) {
		var c = { on: 0, by: 0, places: 0, countries: 0 }, pl = {}, cc = {};
		(list || []).forEach(function (e) { c[I.grpOf(e)]++; pl[e.place + '|' + e.cc] = 1; cc[e.cc] = 1; });
		c.places = Object.keys(pl).length; c.countries = Object.keys(cc).length;
		return c;
	};
	// events per day for the timeline bars: [[ymd, on, by], ...] from first to last date (days with none included)
	I.perDay = function (list, from, to) {
		if (!list.length && !from) return [];
		var a = from || list.reduce(function (m, e) { return e.date < m ? e.date : m; }, '9999'), b = to || list.reduce(function (m, e) { return e.date > m ? e.date : m; }, '0000'), by = {};
		list.forEach(function (e) { var x = by[e.date] || (by[e.date] = [0, 0]); x[I.grpOf(e) === 'on' ? 0 : 1]++; });
		var out = [], t = Date.parse(a + 'T00:00:00Z'), end = Date.parse(b + 'T00:00:00Z');
		for (; t <= end && out.length < 2000; t += 864e5) { var d = new Date(t).toISOString().slice(0, 10), x = by[d] || [0, 0]; out.push([d, x[0], x[1]]); }
		return out;
	};
	I.geojson = function (list) {
		return { type: 'FeatureCollection', features: (list || []).map(function (e, i) {
			var s = I.SIDES[e.by] || I.SIDES.iran;
			return { type: 'Feature', id: i, geometry: { type: 'Point', coordinates: [e.lon, e.lat] }, properties: { i: e.id, col: s.col, grp: s.grp, t: e.type, ic: I.TYPE_ICON[e.type] || '●' } };
		}) };
	};
	// several events at the same spot are drawn a little apart (otherwise only the top one could be clicked)
	I.spread = function (list) {
		var seen = {};
		return list.map(function (e) {
			var k = e.lat.toFixed(2) + ',' + e.lon.toFixed(2), n = seen[k] = (seen[k] || 0) + 1;
			if (n === 1) return e;
			var a = n * 2.4, r = 0.018 * Math.sqrt(n);
			return Object.assign({}, e, { lat: e.lat + r * Math.sin(a), lon: e.lon + r * Math.cos(a) });
		});
	};
	I.phaseAt = function (phases, ymd) { for (var i = 0; i < (phases || []).length; i++) { var p = phases[i]; if (ymd >= p.from && (!p.to || ymd <= p.to)) return p; } return null; };

	// ---------- query string (?tab=&war=&side=&e=<event id>) ----------
	I.TABS = ['map', 'hormuz', 'energy', 'costs', 'odds', 'news', 'said'];
	I.parseQuery = function (q) {
		var p = {}, s = String(q || '').replace(/^\?/, '');
		s.split('&').forEach(function (kv) { if (!kv) return; var i = kv.indexOf('='), k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i)), v = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); p[k] = v; });
		var o = {};
		if (I.TABS.indexOf(p.tab) >= 0) o.tab = p.tab;
		if (/^(all|2025|2026)$/.test(p.war || '')) o.war = p.war;
		if (/^(all|on|by)$/.test(p.side || '')) o.side = p.side;
		if (/^[a-z0-9-]{3,60}$/.test(p.e || '')) o.e = p.e;
		return o;
	};

	// ---------- news + markets filters (server side; pure) ----------
	// a headline is about this war when it names Iran / Tehran / Hormuz / an Iranian site or leader, or strikes between Israel and Iran's allies
	// strict (feeds where Iran is in almost every headline, e.g. Iranian papers) = also needs a war word
	I.NEWS_RE = /\b(iran\w*|tehran|hormuz|irgc|khamenei|pezeshkian|araghchi|isfahan|fordow|natanz|bushehr|kharg|bandar abbas)\b/i;
	I.ALLY_RE = /\b(houthis?|hezbollah)\b/i;
	I.WAR_RE = /\b(war|wars|strikes?|struck|attacks?|missiles?|drones?|ceasefire|truce|bomb\w*|nuclear|hormuz|blockade|military|troops|navy|tankers?|shipping|sanctions?|escalat\w*|retaliat\w*|air ?strikes?|killed|casualt\w*|enrichment|iaea|warships?|pentagon|idf|irgc)\b/i;
	I.LANG_NEWS_RE = /(ایران|تهران|هرمز|خامنه|سپاه|إيران|طهران|Ir[aá]n|Irã|Иран|Тегеран|伊朗|ईरान|Iran)/i;
	I.isWarNews = function (title, sum, lang, strict) {
		var t = String(title || '') + ' ' + String(sum || '');
		if (lang) return I.LANG_NEWS_RE.test(t);
		if (I.NEWS_RE.test(t)) return !strict || I.WAR_RE.test(String(title || ''));
		return I.ALLY_RE.test(t) && I.WAR_RE.test(String(title || ''));
	};
	I.isWarMarket = function (title) { return /\b(iran\w*|tehran|hormuz|khamenei|irgc|israel)\b/i.test(String(title || '')) && !/\belection|\bprime minister of|\bnominee\b|\bapproval\b|eurovision/i.test(String(title || '')); };

	// IMF PortWatch daily chokepoint transits (ArcGIS JSON) -> [[ymd, total, tanker, container, dry bulk, general cargo, ro-ro, tanker capacity (dwt tonnes)], ...] oldest first
	I.SHIP_TYPES = [[2, 'Tankers', '#ea580c'], [3, 'Container ships', '#2563eb'], [4, 'Dry bulk', '#a16207'], [5, 'General cargo', '#16a34a'], [6, 'Car carriers (ro-ro)', '#9333ea']];
	I.parsePortWatch = function (j) {
		var f = j && j.features; if (!Array.isArray(f)) throw new Error('no features');
		var out = [];
		f.forEach(function (x) {
			var a = x && x.attributes; if (!a) return;
			var d = a.date, ymd = null;
			if (typeof d === 'number') ymd = new Date(d).toISOString().slice(0, 10);
			else if (typeof d === 'string') { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d) || /^(\d{4})\/(\d\d)\/(\d\d)/.exec(d); if (m) ymd = m[1] + '-' + m[2] + '-' + m[3]; }
			if (!ymd && a.year && a.month && a.day) ymd = a.year + '-' + ('0' + a.month).slice(-2) + '-' + ('0' + a.day).slice(-2);
			var n = +a.n_total, v = function (k) { var x = a[k]; return x == null || !isFinite(+x) ? null : +x; };
			if (ymd && isFinite(n)) out.push([ymd, n, v('n_tanker'), v('n_container'), v('n_dry_bulk'), v('n_general_cargo'), v('n_roro'), v('capacity_tanker')]);
		});
		out.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
		var dd = []; out.forEach(function (r) { if (!dd.length || dd[dd.length - 1][0] !== r[0]) dd.push(r); });
		if (!dd.length) throw new Error('no transits');
		return dd;
	};
	// average of the series between two dates (inclusive); null when none
	I.avg = function (rows, from, to, col) {
		var s = 0, n = 0; (rows || []).forEach(function (r) { if (r[0] >= from && r[0] <= to && r[col || 1] != null) { s += r[col || 1]; n++; } });
		return n ? s / n : null;
	};
	// one value a week (Monday-start weeks) or a month: averages of each column over the period -> [[first ymd, col1, col2 ...], ...]
	I.bucket = function (rows, kind) {
		var out = [], cur = null, key = function (d) { if (kind === 'month') return d.slice(0, 7); var t = Date.parse(d + 'T00:00:00Z'), wd = (new Date(t).getUTCDay() + 6) % 7; return new Date(t - wd * 864e5).toISOString().slice(0, 10); };
		(rows || []).forEach(function (r) {
			var k = key(r[0]);
			if (!cur || cur.k !== k) { cur = { k: k, n: 0, s: [], c: [], w: 0 }; out.push(cur); }
			cur.n++; cur.w = Math.max(cur.w, r.length); for (var i = 1; i < r.length; i++) { if (r[i] != null) { cur.s[i] = (cur.s[i] || 0) + r[i]; cur.c[i] = (cur.c[i] || 0) + 1; } }
		});
		return out.map(function (b) { var row = [kind === 'month' ? b.k + '-01' : b.k]; for (var i = 1; i < b.w; i++) row.push(b.c[i] ? b.s[i] / b.c[i] : null); row.days = b.n; return row; });
	};
	I.addDays = function (ymd, n) { return new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); };

	// ---------- link-outs (live ship maps, prediction markets) ----------
	I.SHIP_LINKS = [
		['MarineTraffic', 'https://www.marinetraffic.com/en/ais/home/centerx:56.4/centery:26.5/zoom:8'],
		['VesselFinder', 'https://www.vesselfinder.com/?lat=26.5&lon=56.4&zoom=8'],
		['MyShipTracking', 'https://www.myshiptracking.com/?lat=26.5&lng=56.4&zoom=8'],
		['IMF PortWatch', 'https://portwatch.imf.org/pages/cb5856222a5b4105adc6ee7e880a1730']
	];

	I.COUNTRY = { IR: 'Iran', IL: 'Israel', US: 'United States', QA: 'Qatar', AE: 'United Arab Emirates', SA: 'Saudi Arabia', BH: 'Bahrain', KW: 'Kuwait', IQ: 'Iraq', SY: 'Syria',
		LB: 'Lebanon', YE: 'Yemen', JO: 'Jordan', OM: 'Oman', CY: 'Cyprus', TR: 'Turkey', AZ: 'Azerbaijan', PK: 'Pakistan', EG: 'Egypt', DJ: 'Djibouti', LK: 'Sri Lanka', IO: 'British Indian Ocean Territory', XX: 'At sea' };

	I.DATA = null; // filled by data.js
	if (typeof module !== 'undefined' && module.exports) module.exports = I; else root.MESIran = I;
})(typeof window !== 'undefined' ? window : this);

/* MES Iran War Tracker: the hand-entered data (each item = a published report + its link). Edit here, keep wording neutral, then run
   node tool_apps_src/iran-war-tracker-tests.js and rebuild (build_tool_apps.py --only=iran-war-tracker,... --apply; bump js_v).
   events: {id, date, by (us|israel|us+israel|iran|iran-allied), place, cc, lat, lon, type, desc, src, srcName}; one row per place per day.
   Coordinates are the named town / site (approximate). phases: war: true = shaded on the charts. */
(function (root) {
	var DATA = {
		"checked": "2026-12-10",
		"phases": [
			{
				"from": "2025-06-13",
				"to": "2025-06-24",
				"label": "June 2025 war (12 days); the US struck three nuclear sites on 22 June",
				"src": "https://en.wikipedia.org/wiki/Twelve-Day_War",
				"war": true
			},
			{
				"from": "2025-06-24",
				"to": "2026-02-27",
				"label": "Ceasefire after the June 2025 war",
				"src": "https://www.aljazeera.com/news/2025/6/23/flares-over-qatars-doha-explosions-heard-amid-us-israel-iran-conflict"
			},
			{
				"from": "2026-02-28",
				"to": "2026-04-07",
				"label": "2026 war: US–Israeli strikes on Iran and Iranian strikes on Israel, US bases and Gulf states",
				"src": "https://tribune.com.pk/story/2613315/timeline-how-the-us-israel-war-with-iran-unfolded-over-108-days",
				"war": true
			},
			{
				"from": "2026-04-08",
				"to": "2026-04-20",
				"label": "Two-week US–Iran ceasefire brokered by Pakistan",
				"src": "https://tribune.com.pk/story/2613315/timeline-how-the-us-israel-war-with-iran-unfolded-over-108-days"
			},
			{
				"from": "2026-04-21",
				"to": "2026-06-16",
				"label": "Ceasefire extended, with some exchanges of fire",
				"src": "https://en.wikipedia.org/wiki/2026_Iran_war"
			},
			{
				"from": "2026-06-17",
				"to": "2026-07-07",
				"label": "Islamabad memorandum signed; blockade lifted",
				"src": "https://www.middleeasteye.net/explainers/us-iran-peace-deal-memorandum-six-things-learned"
			},
			{
				"from": "2026-07-08",
				"to": "2026-08-31",
				"label": "Ceasefire declared over after attacks on ships; US strikes and the blockade resumed",
				"src": "https://www.newarab.com/news/us-iran-ceasefire-over-everything-we-know-so-far",
				"war": true
			},
			{
				"from": "2026-09-01",
				"to": null,
				"label": "Renewed attacks on shipping and bases, US strikes near Hormuz; Qatar and Oman mediating",
				"src": "https://en.wikipedia.org/wiki/2026_Iran_war",
				"war": true
			},
			{
				"from": "2026-04-13",
				"to": "2026-06-18",
				"label": "US naval blockade of Iranian ports",
				"src": "https://www.centcom.mil/MEDIA/PUBLIC-RELEASES/Article/4542098/us-forces-to-resume-naval-blockade-against-iran/"
			}
		],
		"events": [
			{
				"id": "2025-06-13-natanz-enrichment-site",
				"date": "2025-06-13",
				"by": "israel",
				"place": "Natanz enrichment site",
				"cc": "IR",
				"lat": 33.725,
				"lon": 51.727,
				"type": "nuclear",
				"desc": "Israel struck Iran's main enrichment site at Natanz; the IAEA chief said the above-ground section was destroyed, according to AP.",
				"src": "https://www.pbs.org/newshour/world/israel-attacks-iran-killing-at-least-2-military-officers",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2025-06-13-tehran",
				"date": "2025-06-13",
				"by": "israel",
				"place": "Tehran",
				"cc": "IR",
				"lat": 35.689,
				"lon": 51.389,
				"type": "military",
				"desc": "Israeli strikes in Tehran reportedly killed senior commanders including armed forces chief Mohammad Bagheri and IRGC head Hossein Salami, according to AP.",
				"src": "https://www.pbs.org/newshour/world/israel-attacks-iran-killing-at-least-2-military-officers",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2025-06-13-isfahan-nuclear-site",
				"date": "2025-06-13",
				"by": "israel",
				"place": "Isfahan nuclear site",
				"cc": "IR",
				"lat": 32.653,
				"lon": 51.668,
				"type": "nuclear",
				"desc": "The Israeli military said it struck the Isfahan nuclear site; the IAEA later reported four structures damaged, including the uranium conversion facility (city coordinates).",
				"src": "https://www.globalsecurity.org/wmd/library/news/iran/2025/iran-250613-idf15.htm",
				"srcName": "IDF via GlobalSecurity"
			},
			{
				"id": "2025-06-13-ramat-gan",
				"date": "2025-06-13",
				"by": "iran",
				"place": "Ramat Gan",
				"cc": "IL",
				"lat": 32.068,
				"lon": 34.824,
				"type": "city",
				"desc": "Iranian ballistic missile barrages hit buildings in central Israel; a woman was reported killed in Ramat Gan.",
				"src": "https://www.timesofisrael.com/iran-launches-barrages-of-ballistic-missiles-at-israel-hits-buildings-in-countrys-center/",
				"srcName": "Times of Israel"
			},
			{
				"id": "2025-06-14-rishon-lezion",
				"date": "2025-06-14",
				"by": "iran",
				"place": "Rishon LeZion",
				"cc": "IL",
				"lat": 31.964,
				"lon": 34.804,
				"type": "city",
				"desc": "Overnight Iranian missile strikes on central Israel reportedly killed at least one person in Rishon LeZion and injured dozens.",
				"src": "https://pravda.com.ua/eng/news/2025/06/14/7517087",
				"srcName": "Ukrainska Pravda"
			},
			{
				"id": "2025-06-14-tamra",
				"date": "2025-06-14",
				"by": "iran",
				"place": "Tamra",
				"cc": "IL",
				"lat": 32.853,
				"lon": 35.198,
				"type": "city",
				"desc": "An Iranian missile hit a home in Tamra, killing four women of one family, according to Human Rights Watch.",
				"src": "https://www.hrw.org/news/2025/09/04/iran-missile-strikes-on-israeli-civilians-likely-war-crimes",
				"srcName": "Human Rights Watch"
			},
			{
				"id": "2025-06-14-kermanshah-missile-base",
				"date": "2025-06-14",
				"by": "israel",
				"place": "Kermanshah missile base",
				"cc": "IR",
				"lat": 34.314,
				"lon": 47.065,
				"type": "missile",
				"desc": "An Israeli attack on a military base in Kermanshah was reported confirmed.",
				"src": "https://www.iranintl.com/en/202506148224",
				"srcName": "Iran International"
			},
			{
				"id": "2025-06-14-south-pars-phase-14-gas-facility",
				"date": "2025-06-14",
				"by": "israel",
				"place": "South Pars Phase 14 gas facility",
				"cc": "IR",
				"lat": 27.476,
				"lon": 52.611,
				"type": "energy",
				"desc": "Israeli drones reportedly damaged South Pars Phase 14 onshore gas processing, Israel's first strike on Iran's oil and gas sector in the war (coordinates of Asaluyeh).",
				"src": "https://www.aljazeera.com/news/2025/6/15/which-iranian-oil-and-gas-fields-has-israel-hit-and-why-do-they-matter",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2025-06-14-shahran-oil-depot-tehran",
				"date": "2025-06-14",
				"by": "israel",
				"place": "Shahran oil depot, Tehran",
				"cc": "IR",
				"lat": 35.776,
				"lon": 51.297,
				"type": "energy",
				"desc": "Israel struck the Shahran fuel depot in Tehran, according to Iran's Petroleum Ministry, which said the damage was limited.",
				"src": "https://www.intellinews.com/breaking-israel-strikes-oil-depot-in-shahran-and-fuel-tank-in-western-tehran-386041",
				"srcName": "bne IntelliNews"
			},
			{
				"id": "2025-06-15-bat-yam",
				"date": "2025-06-15",
				"by": "iran",
				"place": "Bat Yam",
				"cc": "IL",
				"lat": 32.017,
				"lon": 34.75,
				"type": "city",
				"desc": "An Iranian missile hit an apartment building in Bat Yam, killing nine people including three children, according to Human Rights Watch.",
				"src": "https://www.hrw.org/news/2025/09/04/iran-missile-strikes-on-israeli-civilians-likely-war-crimes",
				"srcName": "Human Rights Watch"
			},
			{
				"id": "2025-06-15-rehovot-weizmann-institute",
				"date": "2025-06-15",
				"by": "iran",
				"place": "Rehovot (Weizmann Institute)",
				"cc": "IL",
				"lat": 31.907,
				"lon": 34.809,
				"type": "city",
				"desc": "An Iranian missile impact in Rehovot reportedly wounded 42 people and damaged the Weizmann Institute, according to FDD's Long War Journal.",
				"src": "https://www.longwarjournal.org/archives/2025/06/iranian-drone-and-missile-attacks-against-israel-june-13-16-2025.php",
				"srcName": "FDD's Long War Journal"
			},
			{
				"id": "2025-06-15-mashhad-airport",
				"date": "2025-06-15",
				"by": "israel",
				"place": "Mashhad airport",
				"cc": "IR",
				"lat": 36.235,
				"lon": 59.641,
				"type": "air-base",
				"desc": "The Israeli military said it hit a refuelling aircraft at Mashhad airport; Iranian state media said the runway was not damaged.",
				"src": "https://www.criticalthreats.org/briefs/iran-updates/iran-special-report-strikes-on-iran-june-15-2025-evening-edition",
				"srcName": "Critical Threats (ISW/AEI)"
			},
			{
				"id": "2025-06-16-bazan-refinery-haifa",
				"date": "2025-06-16",
				"by": "iran",
				"place": "Bazan refinery, Haifa",
				"cc": "IL",
				"lat": 32.803,
				"lon": 35.05,
				"type": "energy",
				"desc": "An Iranian missile struck the Bazan refinery complex in Haifa Bay; three employees were reported killed and operations were shut down.",
				"src": "https://www.ynetnews.com/article/sko2q36qex",
				"srcName": "Ynet"
			},
			{
				"id": "2025-06-16-irib-state-tv-headquarters-tehran",
				"date": "2025-06-16",
				"by": "israel",
				"place": "IRIB state TV headquarters, Tehran",
				"cc": "IR",
				"lat": 35.781,
				"lon": 51.419,
				"type": "government",
				"desc": "Israel struck Iran's state broadcaster during a live broadcast; the CPJ reported one journalist and one media worker killed.",
				"src": "https://www.npr.org/2025/06/16/nx-s1-5434860/israel-iran-conflict",
				"srcName": "NPR"
			},
			{
				"id": "2025-06-19-arak-khondab-heavy-water-reactor",
				"date": "2025-06-19",
				"by": "israel",
				"place": "Arak (Khondab) heavy water reactor",
				"cc": "IR",
				"lat": 34.373,
				"lon": 49.241,
				"type": "nuclear",
				"desc": "Israel said it struck the Arak heavy water reactor; the IAEA said the reactor was not operating and held no nuclear material.",
				"src": "https://www.click2houston.com/news/world/2025/06/19/irans-arak-heavy-water-reactor-hit-by-an-israeli-airstrike-was-part-of-tehrans-nuclear-deal/",
				"srcName": "AP via KPRC"
			},
			{
				"id": "2025-06-19-soroka-medical-center-beersheba",
				"date": "2025-06-19",
				"by": "iran",
				"place": "Soroka Medical Center, Beersheba",
				"cc": "IL",
				"lat": 31.258,
				"lon": 34.8,
				"type": "city",
				"desc": "An Iranian ballistic missile struck Soroka Medical Center in Beersheba, injuring dozens according to reports.",
				"src": "https://www.euronews.com/2025/06/19/iranian-missiles-hit-southern-israels-largest-hospital-injuring-dozens",
				"srcName": "Euronews"
			},
			{
				"id": "2025-06-20-tabriz-missile-sites",
				"date": "2025-06-20",
				"by": "israel",
				"place": "Tabriz missile sites",
				"cc": "IR",
				"lat": 38.08,
				"lon": 46.292,
				"type": "missile",
				"desc": "The Israeli military said more than 25 jets struck missile storage and launch sites in the Tabriz and Kermanshah areas.",
				"src": "https://www.globalsecurity.org/wmd/library/news/iran/2025/iran-250620-idf03.htm",
				"srcName": "IDF via GlobalSecurity"
			},
			{
				"id": "2025-06-21-isfahan-nuclear-site",
				"date": "2025-06-21",
				"by": "israel",
				"place": "Isfahan nuclear site",
				"cc": "IR",
				"lat": 32.653,
				"lon": 51.668,
				"type": "nuclear",
				"desc": "Israel carried out a second strike on the Isfahan nuclear site, according to reports (city coordinates).",
				"src": "https://www.aljazeera.com/news/2025/6/21/israel-strikes-irans-isfahan-nuclear-site-buildings-on-fire-in-tel-aviv",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2025-06-22-fordow-enrichment-site",
				"date": "2025-06-22",
				"by": "us",
				"place": "Fordow enrichment site",
				"cc": "IR",
				"lat": 34.885,
				"lon": 50.996,
				"type": "nuclear",
				"desc": "The US struck Fordow, named by President Trump as the main target; the Pentagon said 14 bunker-buster bombs were used on Natanz and Fordow.",
				"src": "https://www.pbs.org/newshour/world/what-to-know-about-the-3-iranian-nuclear-sites-that-were-hit-by-u-s-strikes",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2025-06-22-natanz-enrichment-site",
				"date": "2025-06-22",
				"by": "us",
				"place": "Natanz enrichment site",
				"cc": "IR",
				"lat": 33.725,
				"lon": 51.727,
				"type": "nuclear",
				"desc": "The US struck Natanz as one of three Iranian nuclear sites; Iran's atomic agency confirmed the hits.",
				"src": "https://www.pbs.org/newshour/world/what-to-know-about-the-3-iranian-nuclear-sites-that-were-hit-by-u-s-strikes",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2025-06-22-isfahan-nuclear-site",
				"date": "2025-06-22",
				"by": "us",
				"place": "Isfahan nuclear site",
				"cc": "IR",
				"lat": 32.653,
				"lon": 51.668,
				"type": "nuclear",
				"desc": "The US struck the Isfahan nuclear site as one of three Iranian nuclear sites, according to the White House and Iran's atomic agency (city coordinates).",
				"src": "https://www.pbs.org/newshour/world/what-to-know-about-the-3-iranian-nuclear-sites-that-were-hit-by-u-s-strikes",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2025-06-23-al-udeid-air-base",
				"date": "2025-06-23",
				"by": "iran",
				"place": "Al Udeid Air Base",
				"cc": "QA",
				"lat": 25.117,
				"lon": 51.315,
				"type": "air-base",
				"desc": "Iran fired missiles at the US base at Al Udeid in retaliation for the US strikes; Qatar said they were intercepted and no injuries were reported.",
				"src": "https://www.aljazeera.com/news/2025/6/23/iran-attacks-us-air-base-in-qatar-what-we-know-so-far",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2025-06-23-evin-prison-tehran",
				"date": "2025-06-23",
				"by": "israel",
				"place": "Evin prison, Tehran",
				"cc": "IR",
				"lat": 35.796,
				"lon": 51.387,
				"type": "government",
				"desc": "Israeli strikes hit Evin prison; Iran's judiciary said 71 people were killed.",
				"src": "https://www.nbcnews.com/world/middle-east/irans-judiciary-says-least-71-killed-israels-attack-tehrans-notorious-rcna215782",
				"srcName": "NBC News"
			},
			{
				"id": "2025-06-24-beersheba",
				"date": "2025-06-24",
				"by": "iran",
				"place": "Beersheba",
				"cc": "IL",
				"lat": 31.252,
				"lon": 34.791,
				"type": "city",
				"desc": "An Iranian missile hit an apartment block in Beersheba hours before the ceasefire, killing four people according to Magen David Adom.",
				"src": "https://www.israelhayom.com/2025/06/24/the-walls-collapsed-4-killed-in-direct-hit-on-beersheba-apartment-block/",
				"srcName": "Israel Hayom"
			},
			{
				"id": "2026-02-28-supreme-leader-s-compound-tehran",
				"date": "2026-02-28",
				"by": "israel",
				"place": "Supreme Leader's compound, Tehran",
				"cc": "IR",
				"lat": 35.689,
				"lon": 51.389,
				"type": "government",
				"desc": "Supreme Leader Ali Khamenei was reported killed in a strike on his Tehran compound, which a source told NPR was carried out by Israel (city coordinates).",
				"src": "https://www.npr.org/2026/02/28/nx-s1-5730158/israel-iran-strikes-trump",
				"srcName": "NPR"
			},
			{
				"id": "2026-02-28-girls-school-minab",
				"date": "2026-02-28",
				"by": "us",
				"place": "Girls' school, Minab",
				"cc": "IR",
				"lat": 27.148,
				"lon": 57.08,
				"type": "city",
				"desc": "A strike hit a girls' elementary school in Minab; Amnesty International attributed it to the US and said 156 people were killed, including 120 children (early Iranian reports blamed Israel).",
				"src": "https://www.amnesty.org/en/latest/news/2026/03/usa-iran-those-responsible-for-deadly-and-unlawful-us-strike-on-school-that-killed-over-100-children-must-be-held-accountable/",
				"srcName": "Amnesty International"
			},
			{
				"id": "2026-02-28-us-navy-fifth-fleet-base-juffair",
				"date": "2026-02-28",
				"by": "iran",
				"place": "US Navy Fifth Fleet base, Juffair",
				"cc": "BH",
				"lat": 26.212,
				"lon": 50.607,
				"type": "military",
				"desc": "Iranian missiles struck near the US Fifth Fleet headquarters in Bahrain; Bahrain said a service centre at the base was hit.",
				"src": "https://www.military.com/feature/2026/02/28/attack-us-navy-fifth-fleet-headquarters-bahrain.html",
				"srcName": "Military.com"
			},
			{
				"id": "2026-03-01-port-shuaiba",
				"date": "2026-03-01",
				"by": "iran",
				"place": "Port Shuaiba",
				"cc": "KW",
				"lat": 29.036,
				"lon": 48.161,
				"type": "military",
				"desc": "An Iranian drone hit a US command centre at Port Shuaiba, killing six US Army Reserve soldiers, according to the Pentagon.",
				"src": "https://www.pbs.org/newshour/nation/pentagon-identifies-4-of-6-u-s-soldiers-killed-in-iran-war-by-drone-strike-in-kuwait",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2026-03-01-beit-shemesh",
				"date": "2026-03-01",
				"by": "iran",
				"place": "Beit Shemesh",
				"cc": "IL",
				"lat": 31.747,
				"lon": 34.989,
				"type": "city",
				"desc": "An Iranian ballistic missile hit a residential area of Beit Shemesh, killing at least nine people according to Magen David Adom.",
				"src": "https://www.aljazeera.com/news/2026/3/1/at-least-nine-killed-after-iranian-strike-on-israels-beit-shemesh",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-01-abu-dhabi-and-dubai",
				"date": "2026-03-01",
				"by": "iran",
				"place": "Abu Dhabi and Dubai",
				"cc": "AE",
				"lat": 24.453,
				"lon": 54.377,
				"type": "city",
				"desc": "Iranian drones disrupted flights near Dubai airport and a missile reportedly killed one person in Abu Dhabi (Abu Dhabi coordinates).",
				"src": "https://english.ahram.org.eg/News/564054.aspx",
				"srcName": "Ahram Online"
			},
			{
				"id": "2026-03-02-raf-akrotiri",
				"date": "2026-03-02",
				"by": "iran-allied",
				"place": "RAF Akrotiri",
				"cc": "CY",
				"lat": 34.59,
				"lon": 32.988,
				"type": "air-base",
				"desc": "A drone hit the British base at Akrotiri causing limited damage and no injuries; Cypriot officials told Reuters it was most likely fired by Hezbollah.",
				"src": "https://www.euronews.com/2026/03/02/uk-says-it-is-not-at-war-after-iranian-drone-strikes-raf-akrotiri-base-in-cyprus",
				"srcName": "Euronews"
			},
			{
				"id": "2026-03-02-ras-laffan-industrial-city",
				"date": "2026-03-02",
				"by": "iran",
				"place": "Ras Laffan Industrial City",
				"cc": "QA",
				"lat": 25.914,
				"lon": 51.571,
				"type": "energy",
				"desc": "Qatar said drones launched from Iran hit an energy facility at Ras Laffan and a water tank at Mesaieed; QatarEnergy suspended LNG output.",
				"src": "https://www.aljazeera.com/economy/2026/3/2/why-qatarenergys-lng-production-halt-could-shake-up-global-gas-markets",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-02-ras-tanura-refinery",
				"date": "2026-03-02",
				"by": "iran",
				"place": "Ras Tanura refinery",
				"cc": "SA",
				"lat": 26.644,
				"lon": 50.159,
				"type": "energy",
				"desc": "A drone strike led Aramco to shut its Ras Tanura refinery; initial reports blamed Iran, which denied involvement (claimed, disputed).",
				"src": "https://maritime-executive.com/article/iran-denies-involvement-in-strike-on-saudi-arabia-s-ras-tanura-refinery",
				"srcName": "Maritime Executive"
			},
			{
				"id": "2026-03-04-iris-dena-off-galle",
				"date": "2026-03-04",
				"by": "us",
				"place": "IRIS Dena, off Galle",
				"cc": "LK",
				"lat": 5.673,
				"lon": 80.217,
				"type": "military",
				"desc": "A US submarine sank the Iranian frigate IRIS Dena about 40 km south of Galle; Sri Lanka's navy recovered 87 bodies (approximate position).",
				"src": "https://www.pbs.org/newshour/world/sri-lanka-recovers-87-bodies-from-iranian-warship-sunk-off-its-coast-by-u-s-submarine",
				"srcName": "PBS NewsHour / AP"
			},
			{
				"id": "2026-03-05-nakhchivan-airport",
				"date": "2026-03-05",
				"by": "iran",
				"place": "Nakhchivan airport",
				"cc": "AZ",
				"lat": 39.189,
				"lon": 45.459,
				"type": "other",
				"desc": "Azerbaijan said Iranian drones hit Nakhchivan airport and injured civilians; Iran denied targeting Azerbaijan (claimed by Azerbaijan).",
				"src": "https://aljazeera.com/news/2026/3/5/iranian-drones-hit-airport-in-azerbaijans-exclave-as-us-israel-war-widens",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-07-tehran-oil-depots-shahran-aghdasieh-shahr-e-rey",
				"date": "2026-03-07",
				"by": "israel",
				"place": "Tehran oil depots (Shahran, Aghdasieh, Shahr-e Rey)",
				"cc": "IR",
				"lat": 35.776,
				"lon": 51.297,
				"type": "energy",
				"desc": "Israeli strikes hit four oil depots around Tehran, after which black, oil-tainted rain was reported, according to Human Rights Watch.",
				"src": "https://www.hrw.org/news/2026/04/13/iran-israels-oil-depot-strikes-endanger-environment-health",
				"srcName": "Human Rights Watch"
			},
			{
				"id": "2026-03-12-mala-qara-base-makhmour-erbil-region",
				"date": "2026-03-12",
				"by": "iran",
				"place": "Mala Qara base, Makhmour (Erbil region)",
				"cc": "IQ",
				"lat": 35.776,
				"lon": 43.58,
				"type": "military",
				"desc": "A drone attack on a base near Erbil killed a French soldier and wounded others; his commander said it was an Iranian-made Shahed drone.",
				"src": "https://www.aljazeera.com/news/2026/3/13/french-soldier-killed-others-wounded-in-attack-in-iraq-macron-says",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-18-ramat-gan",
				"date": "2026-03-18",
				"by": "iran",
				"place": "Ramat Gan",
				"cc": "IL",
				"lat": 32.068,
				"lon": 34.824,
				"type": "city",
				"desc": "An Iranian cluster missile hit a home in Ramat Gan overnight on 17–18 March, killing an elderly couple, according to Israeli police and media.",
				"src": "https://www.timesofisrael.com/ramat-gan-couple-in-their-70s-killed-by-iranian-cluster-missile/",
				"srcName": "Times of Israel"
			},
			{
				"id": "2026-03-18-south-pars-gas-field-asaluyeh",
				"date": "2026-03-18",
				"by": "israel",
				"place": "South Pars gas field (Asaluyeh)",
				"cc": "IR",
				"lat": 27.476,
				"lon": 52.611,
				"type": "energy",
				"desc": "An Israeli official confirmed an Israeli strike on Iran's South Pars gas facilities; Prime Minister Netanyahu said Israel acted alone (coordinates of Asaluyeh).",
				"src": "https://www.thenationalnews.com/news/mena/2026/03/19/trump-claims-israel-attacked-south-pars-alone-and-vows-no-more-strikes-after-irans-retaliation/",
				"srcName": "The National"
			},
			{
				"id": "2026-03-19-ras-laffan-lng-complex",
				"date": "2026-03-19",
				"by": "iran",
				"place": "Ras Laffan LNG complex",
				"cc": "QA",
				"lat": 25.914,
				"lon": 51.571,
				"type": "energy",
				"desc": "Iran struck the Ras Laffan gas complex after the South Pars strike; QatarEnergy reported extensive damage and no casualties.",
				"src": "https://www.npr.org/2026/03/19/nx-s1-5752290/iran-attacks-worlds-largest-liquified-natural-gas-complex-in-qatar",
				"srcName": "NPR"
			},
			{
				"id": "2026-03-19-bazan-refinery-haifa",
				"date": "2026-03-19",
				"by": "iran",
				"place": "Bazan refinery, Haifa",
				"cc": "IL",
				"lat": 32.803,
				"lon": 35.05,
				"type": "energy",
				"desc": "Israel said the Haifa oil refinery was hit in an Iranian missile attack; the operator reported damage to electrical infrastructure.",
				"src": "https://www.aljazeera.com/news/2026/3/19/israel-says-oil-refinery-hit-in-iranian-missile-attack-no-major-damage",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-21-natanz-enrichment-site",
				"date": "2026-03-21",
				"by": "us",
				"place": "Natanz enrichment site",
				"cc": "IR",
				"lat": 33.725,
				"lon": 51.727,
				"type": "nuclear",
				"desc": "Natanz was struck again; an Israeli official said the attack was American, using bunker-buster bombs, while Iran said the US and Israel struck it; the IAEA reported no radiation leak.",
				"src": "https://www.aljazeera.com/news/2026/3/21/iran-says-us-and-israel-attacked-natanz-nuclear-facility",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-21-dimona",
				"date": "2026-03-21",
				"by": "iran",
				"place": "Dimona",
				"cc": "IL",
				"lat": 31.069,
				"lon": 35.033,
				"type": "city",
				"desc": "Iranian missiles hit Dimona, near Israel's main nuclear research centre; Iranian state TV called it a response to the Natanz strike.",
				"src": "https://www.aljazeera.com/news/2026/3/21/iran-strikes-towns-near-israels-nuclear-site-in-escalating-tit-for-tat",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-21-arad",
				"date": "2026-03-21",
				"by": "iran",
				"place": "Arad",
				"cc": "IL",
				"lat": 31.259,
				"lon": 35.213,
				"type": "city",
				"desc": "An Iranian missile hit Arad hours after Dimona; Israel's health ministry put the combined injuries from the two strikes at about 180.",
				"src": "https://www.aljazeera.com/news/2026/3/21/iran-strikes-towns-near-israels-nuclear-site-in-escalating-tit-for-tat",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-21-diego-garcia",
				"date": "2026-03-21",
				"by": "iran",
				"place": "Diego Garcia",
				"cc": "IO",
				"lat": 7.313,
				"lon": 72.411,
				"type": "air-base",
				"desc": "The UK said Iran fired missiles at the joint US-UK base on Diego Garcia and that the attack failed (claimed by the UK; Iran later denied it, according to Wikipedia).",
				"src": "https://www.aljazeera.com/video/newsfeed/2026/3/21/uk-says-iran-missile-attack-on-diego-garcia-failed",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-03-27-prince-sultan-air-base",
				"date": "2026-03-27",
				"by": "iran",
				"place": "Prince Sultan Air Base",
				"cc": "SA",
				"lat": 24.062,
				"lon": 47.58,
				"type": "air-base",
				"desc": "An Iranian missile and drone attack on Prince Sultan Air Base reportedly wounded US service members and damaged an E-3 AWACS aircraft.",
				"src": "https://www.airandspaceforces.com/key-e-3-awacs-aircraft-damaged-iranian-attack-saudi-air-base/",
				"srcName": "Air & Space Forces Magazine"
			},
			{
				"id": "2026-03-27-arak-khondab-heavy-water-complex",
				"date": "2026-03-27",
				"by": "israel",
				"place": "Arak (Khondab) heavy water complex",
				"cc": "IR",
				"lat": 34.373,
				"lon": 49.241,
				"type": "nuclear",
				"desc": "The Israeli military confirmed it struck the heavy water plant at Arak.",
				"src": "https://www.khaleejtimes.com/world/mena/israel-strike-water-plant-central-iran-arak-khondab-complex",
				"srcName": "Khaleej Times"
			},
			{
				"id": "2026-03-27-ardakan-yellowcake-plant",
				"date": "2026-03-27",
				"by": "israel",
				"place": "Ardakan yellowcake plant",
				"cc": "IR",
				"lat": 32.31,
				"lon": 54.017,
				"type": "nuclear",
				"desc": "Israel struck the Ardakan uranium yellowcake plant; the IAEA said radiation levels had not increased (town coordinates).",
				"src": "https://www.thenationalnews.com/news/mena/2026/03/27/israel-strikes-two-iranian-nuclear-sites-for-first-time-in-war",
				"srcName": "The National"
			},
			{
				"id": "2026-03-31-isfahan-ammunition-depot",
				"date": "2026-03-31",
				"by": "us",
				"place": "Isfahan ammunition depot",
				"cc": "IR",
				"lat": 32.653,
				"lon": 51.668,
				"type": "military",
				"desc": "The US said it bombed a large ammunition depot in Isfahan with bunker-buster bombs (city coordinates; reported late 30 / early 31 March).",
				"src": "https://aa.com.tr/en/americas/trump-posts-video-of-explosions-amid-reported-strikes-on-iran/3885860",
				"srcName": "Anadolu Agency"
			},
			{
				"id": "2026-04-02-b1-bridge-karaj",
				"date": "2026-04-02",
				"by": "us",
				"place": "B1 bridge, Karaj",
				"cc": "IR",
				"lat": 35.84,
				"lon": 50.939,
				"type": "other",
				"desc": "A US strike partially collapsed the B1 bridge near Karaj; Iranian state media later put the death toll at 13 (city coordinates).",
				"src": "https://axios.com/2026/04/02/trump-iran-bridge-stone-age",
				"srcName": "Axios"
			},
			{
				"id": "2026-04-04-bushehr-nuclear-power-plant",
				"date": "2026-04-04",
				"by": "us+israel",
				"place": "Bushehr nuclear power plant",
				"cc": "IR",
				"lat": 28.829,
				"lon": 50.886,
				"type": "nuclear",
				"desc": "A projectile landed at the Bushehr nuclear plant site, killing a guard according to the IAEA; Iranian state media blamed a US-Israeli attack.",
				"src": "https://www.aljazeera.com/news/2026/4/4/iaea-says-projectile-hits-near-irans-bushehr-nuclear-plant-killing-one",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-04-04-mahshahr-petrochemical-zone",
				"date": "2026-04-04",
				"by": "us+israel",
				"place": "Mahshahr petrochemical zone",
				"cc": "IR",
				"lat": 30.558,
				"lon": 49.198,
				"type": "energy",
				"desc": "Iranian officials reported strikes on the Mahshahr petrochemical zone, with at least five people injured.",
				"src": "https://www.newsbytesapp.com/news/world/iran-s-mahshahr-petrochemical-zone-hit-by-us-israeli-strikes/story",
				"srcName": "NewsBytes"
			},
			{
				"id": "2026-04-07-kharg-island",
				"date": "2026-04-07",
				"by": "us",
				"place": "Kharg Island",
				"cc": "IR",
				"lat": 29.255,
				"lon": 50.318,
				"type": "military",
				"desc": "US forces struck military targets on Kharg Island, Iran's main oil export hub; a US official said it was not an oil infrastructure strike.",
				"src": "https://www.worldoil.com/news/2026/4/7/kharg-island-targeted-in-u-s-strikes-as-hormuz-tensions-lift-oil-prices",
				"srcName": "World Oil"
			},
			{
				"id": "2026-06-03-kuwait-international-airport",
				"date": "2026-06-03",
				"by": "iran",
				"place": "Kuwait International Airport",
				"cc": "KW",
				"lat": 29.241,
				"lon": 47.969,
				"type": "city",
				"desc": "Kuwait said Iranian drones and missiles hit the airport terminal, killing one person and injuring at least 63; the IRGC said it targeted Ali Al Salem Air Base.",
				"src": "https://www.khaleejtimes.com/world/gulf/one-killed-several-injured-kuwait-iran-attack",
				"srcName": "Khaleej Times"
			},
			{
				"id": "2026-06-09-sirik",
				"date": "2026-06-09",
				"by": "us",
				"place": "Sirik",
				"cc": "IR",
				"lat": 26.52,
				"lon": 57.105,
				"type": "military",
				"desc": "After a US Apache was downed near Hormuz, US strikes targeted air defences; the IRGC said they damaged two water tanks in Sirik (Iranian claim).",
				"src": "https://www.aljazeera.com/news/2026/6/9/trump-says-iran-shot-down-us-helicopters-over-hormuz-vows-to-respond",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-07-17-muwaffaq-salti-air-base",
				"date": "2026-07-17",
				"by": "iran",
				"place": "Muwaffaq Salti Air Base",
				"cc": "JO",
				"lat": 31.827,
				"lon": 36.782,
				"type": "air-base",
				"desc": "Iranian missiles and drones struck the base; the US military said two US service members were killed and one was missing.",
				"src": "https://www.npr.org/2026/07/18/nx-s1-5899039/us-troops-killed-missing-iran-jordan",
				"srcName": "NPR"
			},
			{
				"id": "2026-11-02-qeshm-island",
				"date": "2026-11-02",
				"by": "us",
				"place": "Qeshm Island",
				"cc": "IR",
				"lat": 26.958,
				"lon": 56.27,
				"type": "military",
				"desc": "The US carried out limited strikes on Qeshm Island, which US officials linked to Iranian surface-to-air missile activity.",
				"src": "https://www.stripes.com/theaters/middle_east/2026-11-03/us-strikes-iran-qeshm-island-hormuz-23348317.html",
				"srcName": "Stars and Stripes"
			},
			{
				"id": "2026-11-15-riffa",
				"date": "2026-11-15",
				"by": "iran",
				"place": "Riffa",
				"cc": "BH",
				"lat": 26.13,
				"lon": 50.555,
				"type": "military",
				"desc": "The IRGC said it launched drones at a US air-defence radar at Riffa; the US ambassador said all were intercepted (claimed by the IRGC).",
				"src": "https://www.aljazeera.com/news/2026/11/15/iran-says-it-targets-us-radar-in-bahrain-what-do-we-know",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-11-17-qeshm-island-missile-launch-site",
				"date": "2026-11-17",
				"by": "us",
				"place": "Qeshm Island missile launch site",
				"cc": "IR",
				"lat": 26.958,
				"lon": 56.27,
				"type": "missile",
				"desc": "US jets struck an IRGC missile launch site on Qeshm Island, which a US official called self-defence after attacks on Bahrain.",
				"src": "https://www.thenationalnews.com/news/us/2026/11/17/us-jets-strike-irgc-missile-launch-site-on-irans-qeshm-island-in-self-defence/",
				"srcName": "The National"
			},
			{
				"id": "2026-11-21-awali",
				"date": "2026-11-21",
				"by": "iran",
				"place": "Awali",
				"cc": "BH",
				"lat": 26.084,
				"lon": 50.548,
				"type": "military",
				"desc": "The IRGC claimed strikes on US Patriot radars at Riffa and Awali; Bahrain said an Iranian attack caused a fire at an industrial facility and two people were injured.",
				"src": "https://aljazeera.com/news/2026/11/21/bahrain-says-iranian-attack-causes-fire-at-industrial-facility",
				"srcName": "Al Jazeera"
			},
			{
				"id": "2026-12-07-lng-carrier-umm-slal-near-jazirat-umm-al-ghanam",
				"date": "2026-12-07",
				"by": "iran",
				"place": "LNG carrier Umm Slal, near Jazirat Umm al Ghanam",
				"cc": "OM",
				"lat": 26.37,
				"lon": 56.36,
				"type": "port-shipping",
				"desc": "Nakilat said its LNG carrier Umm Slal was hit by an unidentified object with no injuries; Qatar condemned it and the GCC blamed Iran (claimed; approximate position).",
				"src": "https://thepeninsulaqatar.com/article/08/12/2026/nakilat-confirms-attack-on-umm-slal-vessel-in-arabian-gulf",
				"srcName": "The Peninsula"
			}
		],
		"energy": [
			{
				"date": "2026-02-28",
				"place": "Off Musandam peninsula, Omani waters (Strait of Hormuz)",
				"lat": 26.2,
				"lon": 56.4,
				"what": "Maritime Executive reported up to five tankers struck in and near the strait, incl. the Palau-flagged Skylight (four crew injured); who carried out each strike was not confirmed.",
				"source_name": "The Maritime Executive",
				"source_url": "https://maritime-executive.com/index.php/article/iran-tries-to-intimidate-shipping-with-attacks-in-the-strait-of-hormuz",
				"cc": "OM"
			},
			{
				"date": "2026-03-02",
				"place": "Ras Tanura refinery",
				"lat": 26.64,
				"lon": 50.16,
				"what": "Saudi Aramco halted its 550,000 b/d Ras Tanura refinery after a reported Iranian drone strike (The National).",
				"source_name": "The National",
				"source_url": "https://www.thenationalnews.com/business/energy/2026/03/02/iran-attacks-saudi-oil-qatar-gas",
				"cc": "SA"
			},
			{
				"date": "2026-03-02",
				"place": "Ras Laffan Industrial City",
				"lat": 25.9,
				"lon": 51.54,
				"what": "Iranian strikes forced QatarEnergy to halt LNG production at Ras Laffan, per The National.",
				"source_name": "The National",
				"source_url": "https://www.thenationalnews.com/business/energy/2026/03/02/iran-attacks-saudi-oil-qatar-gas",
				"cc": "QA"
			},
			{
				"date": "2026-03-02",
				"place": "Strait of Hormuz",
				"lat": 26.57,
				"lon": 56.25,
				"what": "Al-Monitor/AFP reported a Revolutionary Guards general threatened to 'burn any ship' crossing the strait; FM Araghchi later said Iran had no intention of closing it. Transits fell to near zero (IMF PortWatch).",
				"source_name": "Al-Monitor / AFP",
				"source_url": "https://www.al-monitor.com/originals/2026/03/mideast-war-transforms-strait-hormuz-critical-front-line",
				"cc": "IR"
			},
			{
				"date": "2026-03-07",
				"place": "Shahran depot, Aghdasieh warehouse, Tehran refinery area and Karaj depot (Tehran/Alborz)",
				"lat": 35.76,
				"lon": 51.3,
				"what": "Iranian state media blamed US and Israeli strikes on four oil depots and a transfer centre; Israel said it hit fuel storage used by the military.",
				"source_name": "Al Jazeera",
				"source_url": "https://aljazeera.com/news/2026/3/8/israel-strikes-irans-oil-facilities-for-first-time-as-war-enters-ninth-day",
				"cc": "IR"
			},
			{
				"date": "2026-03-08",
				"place": "Kuwait International Airport fuel tanks",
				"lat": 29.24,
				"lon": 47.97,
				"what": "Kuwait said an Iranian drone hit fuel tanks at the airport, causing a fire that was brought under control.",
				"source_name": "The Times of Israel",
				"source_url": "https://www.timesofisrael.com/black-clouds-over-tehran-rain-down-oil-drops-after-israel-strikes-oil-facilities/",
				"cc": "KW"
			},
			{
				"date": "2026-03-13",
				"place": "Kharg Island",
				"lat": 29.24,
				"lon": 50.31,
				"what": "CENTCOM said it struck over 90 military targets on Kharg; Fars sources and IRNA said oil infrastructure was not damaged and exports continued.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/news/2026/3/14/us-attacks-military-sites-on-irans-kharg-island-home-to-vast-oil-facility",
				"cc": "IR"
			},
			{
				"date": "2026-03-14",
				"place": "Port of Fujairah / Fujairah Oil Industry Zone",
				"lat": 25.17,
				"lon": 56.36,
				"what": "Officials said debris from an intercepted drone started a fire; some oil loading was suspended. A further drone fire hit the zone on 17 March.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/news/2026/3/17/drone-sparks-fire-at-uae-oil-site-as-gulf-takes-more-hits-amid-iran-war",
				"cc": "AE"
			},
			{
				"date": "2026-03-18",
				"place": "South Pars gas field / Asaluyeh energy hub",
				"lat": 27.48,
				"lon": 52.61,
				"what": "Iranian state media said petrochemical units, gas tanks and refinery parts were hit; Iran and Qatar blamed Israel, which did not comment at the time.",
				"source_name": "Oil & Gas Journal",
				"source_url": "https://www.ogj.com/general-interest/economics-markets/news/55365157/israeli-strike-on-irans-south-pars-gas-field-marks-major-iran-war-escalation",
				"cc": "IR"
			},
			{
				"date": "2026-03-19",
				"place": "Ras Laffan Industrial City",
				"lat": 25.9,
				"lon": 51.54,
				"what": "QatarEnergy reported 'extensive damage' from Iranian missiles to LNG facilities; Shell said its Pearl GTL plant was damaged (Reuters).",
				"source_name": "Reuters via Yahoo News",
				"source_url": "https://www.yahoo.com/news/articles/qatarenergy-reports-extensive-damage-missile-192520096.html",
				"cc": "QA"
			},
			{
				"date": "2026-03-19",
				"place": "SAMREF refinery, Yanbu",
				"lat": 24.0,
				"lon": 38.2,
				"what": "Saudi defence ministry said a drone fell on the Aramco-Exxon SAMREF refinery; damage was being assessed (Reuters).",
				"source_name": "Reuters via Yahoo News",
				"source_url": "https://www.yahoo.com/news/articles/qatarenergy-reports-extensive-damage-missile-192520096.html",
				"cc": "SA"
			},
			{
				"date": "2026-03-19",
				"place": "Habshan gas complex and Bab field, Abu Dhabi",
				"lat": 23.83,
				"lon": 53.62,
				"what": "Abu Dhabi Media Office said debris from intercepted missiles caused incidents; gas facilities were shut down (Reuters).",
				"source_name": "Reuters via Yahoo News",
				"source_url": "https://www.yahoo.com/news/articles/qatarenergy-reports-extensive-damage-missile-192520096.html",
				"cc": "AE"
			},
			{
				"date": "2026-03-19",
				"place": "Mina al-Ahmadi and Mina Abdullah refineries",
				"lat": 29.07,
				"lon": 48.15,
				"what": "Kuwait's state news agency said drones targeted a unit at each refinery, causing fires (Reuters).",
				"source_name": "Reuters via Yahoo News",
				"source_url": "https://www.yahoo.com/news/articles/qatarenergy-reports-extensive-damage-missile-192520096.html",
				"cc": "KW"
			},
			{
				"date": "2026-03-19",
				"place": "Oil Refineries Ltd (Bazan), Haifa",
				"lat": 32.8,
				"lon": 35.05,
				"what": "Israel's energy minister said a refinery facility was hit with localised damage; the IRGC said it fired at Haifa in retaliation for South Pars.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/news/2026/3/19/israel-says-oil-refinery-hit-in-iranian-missile-attack-no-major-damage",
				"cc": "IL"
			},
			{
				"date": "2026-03-30",
				"place": "Oil Refineries Ltd, Haifa",
				"lat": 32.8,
				"lon": 35.05,
				"what": "Reuters reported debris from an intercepted missile hit an industrial building and a fuel tanker at the refineries; origin (Iran or Lebanon) unclear.",
				"source_name": "Al Jazeera",
				"source_url": "https://aljazeera.com/news/2026/3/30/fire-contained-after-missile-attack-on-oil-refinery-in-israels-haifa",
				"cc": "IL"
			},
			{
				"date": "2026-03-31",
				"place": "Dubai port (Kuwaiti tanker Al-Salmi)",
				"lat": 25.26,
				"lon": 55.28,
				"what": "A drone hit the loaded Kuwait-flagged crude tanker Al-Salmi at anchor; Kuwait Petroleum Corp. blamed Iran, Dubai reported no leak or injuries.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/news/2026/3/31/drone-attack-sparks-fire-on-kuwaiti-tanker-in-uae-amid-irans-gulf-attacks",
				"cc": "AE"
			},
			{
				"date": "2026-05-04",
				"place": "Fujairah Petroleum Industries Zone",
				"lat": 25.17,
				"lon": 56.36,
				"what": "The UAE said an Iranian drone started a large fire at a refinery, injuring three; first attack on the UAE since the 8 April ceasefire. IRIB quoted a source denying a planned attack.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/news/2026/5/4/uae-reports-missile-and-drone-strikes-incoming-from-iran",
				"cc": "AE"
			},
			{
				"date": "2026-09-05",
				"place": "Near Kharg Island and Jask; Gulf of Oman",
				"lat": 29.2,
				"lon": 50.3,
				"what": "CENTCOM said US forces disabled Iranian tankers Downy (near Kharg) and Stark 1 (near Jask) and destroyed the unladen Kylo after IRGC missile launches at US warships.",
				"source_name": "All India Radio News",
				"source_url": "https://newsonair.gov.in/us-strikes-three-iranian-oil-tankers-including-one-near-kharg-island/",
				"cc": "IR"
			},
			{
				"date": "2026-09-23",
				"place": "South Pars gas field",
				"lat": 27.48,
				"lon": 52.61,
				"what": "Iran's deputy oil minister said about 50% of damaged South Pars production capacity had been restored.",
				"source_name": "Offshore Engineer",
				"source_url": "https://www.oedigital.com/amp/news/543192-iran-restores-half-of-damaged-south-pars-gas-field-capacity",
				"cc": "IR"
			},
			{
				"date": "2026-11-11",
				"place": "14 nm off Ras al-Khaimah",
				"lat": 25.95,
				"lon": 55.75,
				"what": "Ambrey reported a commercial ship hit by a projectile with an engine-room fire; Iran separately claimed two tankers hit mines.",
				"source_name": "CBS News (live updates)",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/",
				"cc": "AE"
			},
			{
				"date": "2026-11-12",
				"place": "Strait of Hormuz",
				"lat": 26.55,
				"lon": 56.45,
				"what": "The IRGC claimed two supertankers carrying over 4 million barrels caught fire; not independently confirmed.",
				"source_name": "CBS News (live updates)",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/",
				"cc": "IR"
			},
			{
				"date": "2026-12-02",
				"place": "Strait of Hormuz",
				"lat": 26.55,
				"lon": 56.45,
				"what": "UKMTO said an LNG tanker was struck by an unknown projectile, crew safe; the IRGC claimed several tankers hit mines Dec 1-3 (uncorroborated). UKMTO counted 17 tankers struck since 1 Nov.",
				"source_name": "CBS News (live updates)",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/",
				"cc": "IR"
			}
		],
		"effects": [
			{
				"date": "2026-03-02",
				"fact": "Brent settled up about 6.7% at $77.74 after touching $82.37; Dutch front-month gas rose 45% to EUR 46.19/MWh, a four-year high.",
				"source_name": "The National",
				"source_url": "https://www.thenationalnews.com/business/energy/2026/03/02/iran-attacks-saudi-oil-qatar-gas"
			},
			{
				"date": "2026-03-01",
				"fact": "IMF PortWatch counted 20 ships (5 tankers) through Hormuz on 1 March and 0-4 a day in the following two weeks, vs about 68 a day on average in Jan-Feb 2026.",
				"source_name": "IMF PortWatch (ArcGIS data)",
				"source_url": "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query?where=portname%3D%27Strait%20of%20Hormuz%27&outFields=date,n_tanker,n_total&orderByFields=date%20DESC&f=json"
			},
			{
				"date": "2026-03-08",
				"fact": "Brent rose more than 30% and briefly topped $119 a barrel, the first move above $100 since 2022, before easing to about $110.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/economy/2026/3/9/oil-soars-past-100-a-barrel-amid-iran-war"
			},
			{
				"date": "2026-03-08",
				"fact": "Iraq, the UAE and Kuwait cut output because barrels could not be shipped out, per Al Jazeera.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/economy/2026/3/9/oil-soars-past-100-a-barrel-amid-iran-war"
			},
			{
				"date": "2026-03-11",
				"fact": "IEA members agreed to release a record 400 million barrels of emergency oil; the IEA said Hormuz exports had fallen below 10% of pre-conflict levels (about 20 mb/d in 2025).",
				"source_name": "IEA",
				"source_url": "https://www.iea.org/news/iea-member-countries-to-carry-out-largest-ever-oil-stock-release-amid-market-disruptions-from-middle-east-conflict/"
			},
			{
				"date": "2026-03-18",
				"fact": "Brent rose more than 6% to just under $110 after the South Pars strike; Iranian gas flows to Iraq were halted.",
				"source_name": "Oil & Gas Journal",
				"source_url": "https://www.ogj.com/general-interest/economics-markets/news/55365157/israeli-strike-on-irans-south-pars-gas-field-marks-major-iran-war-escalation"
			},
			{
				"date": "2026-04-08",
				"fact": "Carbon Brief counted at least 60 governments with emergency measures: 31 fuel-tax cuts in 28 nations, fuel price caps in 17 countries, rationing in Bangladesh, odd-even driving in Myanmar.",
				"source_name": "Carbon Brief",
				"source_url": "https://www.carbonbrief.org/iran-war-analysis-how-60-nations-have-responded-to-the-global-energy-crisis/"
			},
			{
				"date": "2026-07-23",
				"fact": "S&P Global (via Al Jazeera): Hormuz war-risk cover at 7.5-10% of hull value, up from 1-3%; Gulf-China crude freight $77.96/t vs a five-year average of $18.91.",
				"source_name": "Al Jazeera",
				"source_url": "https://www.aljazeera.com/economy/2026/7/23/how-shipping-insurance-rates-are-rising-as-hormuz-bab-al-mandeb-shut-down"
			},
			{
				"date": "2026-10-07",
				"fact": "IEA: about 325 million barrels of the March collective action released; members urged to finish (about 100 million left) and prioritise diesel; 1.1 billion barrels of public stocks remain.",
				"source_name": "IEA",
				"source_url": "https://www.iea.org/news/statement-by-iea-executive-director-on-meeting-of-iea-member-governments-on-7-october-2026"
			},
			{
				"date": "2026-11-11",
				"fact": "Allianz Trade estimated physical damage in the Gulf at over $200 billion with more than 80 energy facilities hit; US heating-oil households projected to pay $2,977 this winter (+70.2%).",
				"source_name": "CBS News (live updates)",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-12-02",
				"fact": "Brent traded above $96 and US crude just over $87; CENTCOM said its blockade had redirected 163 commercial vessels.",
				"source_name": "CBS News (live updates)",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-06",
				"fact": "IMF PortWatch: 2 transits (1 tanker) through Hormuz on 6 Dec; November-December average about 2.6 ships a day.",
				"source_name": "IMF PortWatch (ArcGIS data)",
				"source_url": "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query?where=portname%3D%27Strait%20of%20Hormuz%27&outFields=date,n_tanker,n_total&orderByFields=date%20DESC&f=json"
			},
			{
				"date": "2026-12-09",
				"fact": "Yahoo Finance 1-year daily data: Brent (BZ=F) last $87.54, 1-year range of closes $58.92-$118.35; Dutch TTF (TTF=F) last EUR 74.21, max EUR 103.94.",
				"source_name": "Yahoo Finance chart API",
				"source_url": "https://query1.finance.yahoo.com/v8/finance/chart/BZ=F?range=1y&interval=1d"
			}
		],
		"statements": [
			{
				"date": "2026-12-05",
				"who": "Pete Hegseth, US Defense Secretary",
				"summary": "At the Reagan National Defense Forum, said Iran had been militarily destroyed and is being economically strangled, and called the blockade 'ironclad'.",
				"source_name": "MS NOW",
				"source_url": "https://www.ms.now/news/us-iran-war-talks-strait-of-hormuz-doha"
			},
			{
				"date": "2026-12-05",
				"who": "Abbas Araghchi, Iranian Foreign Minister",
				"summary": "At the Doha Forum said the war made Iran stronger and named lack of trust as the central obstacle to talks.",
				"source_name": "MS NOW",
				"source_url": "https://www.ms.now/news/us-iran-war-talks-strait-of-hormuz-doha"
			},
			{
				"date": "2026-12-04",
				"who": "Masoud Pezeshkian, Iranian President",
				"summary": "At the ECO summit in Tehran said Iran remains open to dialogue with the US while keeping its right to self-defence.",
				"source_name": "The Korea Times",
				"source_url": "https://www.koreatimes.co.kr/world/20261205/iranian-president-says-iran-is-ready-for-dialogue-with-us"
			},
			{
				"date": "2026-12-03",
				"who": "Donald Trump, US President (Truth Social)",
				"summary": "Said the US is 'kicking the hell out of Iran' and praised the naval blockade.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-03",
				"who": "Office of Israeli PM Benjamin Netanyahu",
				"summary": "Denied reports that Netanyahu privately pushed the US for an imminent strike on Iran.",
				"source_name": "TIME",
				"source_url": "https://time.com/article/2026/12/03/iran-us-strait-hormuz-fighting-war-blockade-trump/"
			},
			{
				"date": "2026-12-02",
				"who": "Marco Rubio, US Secretary of State",
				"summary": "At NATO said he saw no current need for military action against Iran, citing its worsening economy.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-02",
				"who": "Ali Abdollahi, Iran Armed Forces Chief of Staff",
				"summary": "Warned that attacks on Iran's refineries would be answered with strikes on the region's oil terminals.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-02",
				"who": "Esmaeil Baqaei, Iranian Foreign Ministry",
				"summary": "Rejected describing the war as a 'miscalculation', calling it unlawful.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-01",
				"who": "Donald Trump, US President",
				"summary": "Said the US no longer needs an agreement with Iran and will keep the blockade as long as needed.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-01",
				"who": "Antonio Guterres, UN Secretary-General",
				"summary": "At a Reuters conference called the attack on Iran a 'clear miscalculation'.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-12-01",
				"who": "Mohammad Bagher Ghalibaf, Iranian Parliament Speaker",
				"summary": "Said Iran will not reopen the Strait of Hormuz unless the US lifts its blockade.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-trump-no-need-peace-deal-strait-of-hormuz-attacks-continue/"
			},
			{
				"date": "2026-11-18",
				"who": "Rafael Grossi, IAEA Director General",
				"summary": "Told the Board of Governors the agency cannot verify Iran's declared nuclear material and sites except Bushehr, and urged a return to diplomacy.",
				"source_name": "Azernews",
				"source_url": "https://www.azernews.az/region/267676.html"
			},
			{
				"date": "2026-11-12",
				"who": "Donald Trump, US President (Truth Social)",
				"summary": "Said the US does not need a deal, holding Iran's money and its strait.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-11-11",
				"who": "Masoud Pezeshkian, Iranian President (X)",
				"summary": "Accused the US of 'diplomacy through threats'.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-11-11",
				"who": "Donald Trump, US President",
				"summary": "At Arlington said the US had won the war and ending it was a matter of timing.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-11-10",
				"who": "Pete Hegseth, US Defense Secretary",
				"summary": "Said the US struck 13,000 targets in 40 days of combat and Iran will never have a nuclear weapon.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-11-09",
				"who": "Donald Trump, US President",
				"summary": "In a 60 Minutes interview said he saw no reason to escalate the war.",
				"source_name": "CBS News",
				"source_url": "https://www.cbsnews.com/live-updates/iran-war-us-nuclear-strait-of-hormuz/"
			},
			{
				"date": "2026-10-27",
				"who": "Rafael Grossi, IAEA Director General",
				"summary": "Said the IAEA had seen no activity to repair facilities damaged in the 2025 and 2026 attacks.",
				"source_name": "ClickOnDetroit / AP",
				"source_url": "https://www.clickondetroit.com/news/politics/2026/10/28/iran-hasnt-tried-to-repair-nuclear-facilities-damaged-in-us-strikes-un-nuclear-chief-says/"
			}
		],
		"accounts": [
			{
				"name": "Donald Trump (Truth Social)",
				"url": "https://truthsocial.com/@realDonaldTrump"
			},
			{
				"name": "Donald Trump (X)",
				"url": "https://x.com/realDonaldTrump"
			},
			{
				"name": "White House news",
				"url": "https://www.whitehouse.gov/news/"
			},
			{
				"name": "White House (X)",
				"url": "https://x.com/WhiteHouse"
			},
			{
				"name": "US State Department (X)",
				"url": "https://x.com/StateDept"
			},
			{
				"name": "US State Department",
				"url": "https://www.state.gov/"
			},
			{
				"name": "US Department of War / Pentagon (X)",
				"url": "https://x.com/DeptofWar"
			},
			{
				"name": "US Department of War",
				"url": "https://www.war.gov/"
			},
			{
				"name": "US CENTCOM (X)",
				"url": "https://x.com/CENTCOM"
			},
			{
				"name": "Iran Ministry of Foreign Affairs",
				"url": "https://en.mfa.ir/"
			},
			{
				"name": "Iran MFA (X)",
				"url": "https://x.com/IRIMFA_EN"
			},
			{
				"name": "FM Abbas Araghchi (X)",
				"url": "https://x.com/araghchi"
			},
			{
				"name": "President of Iran",
				"url": "https://www.president.ir/en"
			},
			{
				"name": "President Pezeshkian (X)",
				"url": "https://x.com/drpezeshkian"
			},
			{
				"name": "Israeli Prime Minister's Office (X)",
				"url": "https://x.com/IsraeliPM"
			},
			{
				"name": "Israeli PMO",
				"url": "https://www.gov.il/en/departments/prime_ministers_office"
			},
			{
				"name": "Benjamin Netanyahu (X)",
				"url": "https://x.com/netanyahu"
			},
			{
				"name": "IAEA news centre",
				"url": "https://www.iaea.org/newscenter"
			},
			{
				"name": "IAEA (X)",
				"url": "https://x.com/iaeaorg"
			},
			{
				"name": "Rafael Grossi (X)",
				"url": "https://x.com/rafaelmgrossi"
			},
			{
				"name": "UN Secretary-General",
				"url": "https://www.un.org/sg/en"
			},
			{
				"name": "Antonio Guterres (X)",
				"url": "https://x.com/antonioguterres"
			},
			{
				"name": "UN News",
				"url": "https://news.un.org/en/"
			},
			{
				"name": "UKMTO (maritime incident reports)",
				"url": "https://www.ukmto.org/"
			}
		]
	};
	if (typeof module !== 'undefined' && module.exports) module.exports = { DATA: DATA }; else if (root.MESIran) root.MESIran.DATA = DATA;
})(typeof window !== 'undefined' ? window : this);

/* MES Iran War Tracker UI (mes.fm/iran-war-tracker). Hand-entered events = MESIran.DATA (data.js); live parts = /api/iran-war
   (news, official feeds, prediction markets, prices, IMF PortWatch Hormuz transits; edge-cached 10 min). War costs = MESSig.WAR_COSTS
   (shared with Market Signals). Local previews (127.0.0.1 / localhost) and ?mock=1 read mes.fm/iran-war-tracker/data/sample.json.
   Map: MapLibre GL + OpenFreeMap tiles (like the Flight Tracker). Settings: localStorage mes-iran-war:v1. Debug: window.MESIranDebug. */
(function () {
	'use strict';
	var I = window.MESIran, SG = window.MESSig, $ = function (id) { return document.getElementById(id); }, root = $('iw');
	if (!I || !root || !I.DATA) return;
	var D = I.DATA, I18 = window.IW_I18N || null, LOC = I18 && I18.locale || undefined, LANG = I18 && I18.code || 'en';
	if (I18) I.L = I18;
	var T = I.T, N = function (x) { return x; };
	var esc = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
	var qs = new URLSearchParams(location.search), MOCK = qs.get('mock') === '1' || /^(127\.0\.0\.1|localhost)$/.test(location.hostname), Q = I.parseQuery(location.search);
	var KEY = 'mes-iran-war:v1', st = { tab: 'map', war: '2026', side: 'all', types: {}, sort: 'desc', elayer: true, hr: 400, pr: 400, pk: 'brent' };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || '{}'); Object.keys(st).forEach(function (k) { if (sv[k] != null) st[k] = sv[k]; }); } catch (e) { /* defaults */ }
	['tab', 'war', 'side'].forEach(function (k) { if (Q[k]) st[k] = Q[k]; });
	var save = function () { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode */ } };
	var data = null, map = null, mapReady = false, sel = Q.e || null, dayIdx = -1, playT = 0;
	var EV = D.events.map(function (e) { return e; }), EN = D.energy || [];
	var ext = function (u, t) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener nofollow">' + t + '</a>'; };
	var dfmt = function (s, long) { if (!s) return ''; var d = new Date(s.length === 10 ? s + 'T12:00:00Z' : s); return isNaN(d) ? s : d.toLocaleDateString(LOC, long ? { year: 'numeric', month: 'long', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' }); };
	var nfmt = function (v, d) { return v == null || !isFinite(v) ? '—' : Number(v).toLocaleString(LOC, { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); };
	// money in words the page's language uses: "$42 billion", "420亿美元", "42 Milliarden US-Dollar" (Intl compact long + a translatable "${n}")
	var usd = function (v) { var n; try { n = new Intl.NumberFormat(LOC, { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 }).format(v); } catch (e) { n = nfmt(v / 1e9, 1) + ' billion'; } return T('${n}', { n: n }); };
	// tiny line + area chart for tiles (no axes)
	function spark(pts, col, w, h) {
		pts = (pts || []).filter(function (p) { return p[1] != null; }); if (pts.length < 2) return '';
		w = w || 120; h = h || 30;
		var mn = Infinity, mx = -Infinity; pts.forEach(function (p) { mn = Math.min(mn, p[1]); mx = Math.max(mx, p[1]); }); if (mx === mn) mx = mn + 1;
		var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + (i / (pts.length - 1) * w).toFixed(1) + ' ' + (h - 2 - (p[1] - mn) / (mx - mn) * (h - 4)).toFixed(1); }).join('');
		return '<svg class="iw-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path d="' + d + 'L' + w + ' ' + h + 'L0 ' + h + 'Z" fill="' + col + '" opacity=".14"/><path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="1.8" vector-effect="non-scaling-stroke"/></svg>';
	}
	var src = function (n) { return data && data.sources[n] && data.sources[n].ok ? data.sources[n].data : null; };
	var errBox = function (n) { var s = data && data.sources[n]; return '<p class="tu-note iw-err">' + esc(T('Could not load this right now. It will try again on the next refresh.')) + (s && s.error ? ' <small>(' + esc(s.error) + ')</small>' : '') + '</p>'; };
	var today = new Date().toISOString().slice(0, 10);
	var daysBetween = function (a, b) { return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5); };

	/* ---------- tabs ---------- */
	function showTab(t, focus) {
		if (I.TABS.indexOf(t) < 0) t = 'map';
		st.tab = t; save();
		[].forEach.call($('iw-tabs').querySelectorAll('[role=tab]'), function (b) { var on = b.getAttribute('data-tab') === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
		I.TABS.forEach(function (x) { $('iw-p-' + x).hidden = x !== t; });
		var u = new URL(location.href); if (t === 'map') u.searchParams.delete('tab'); else u.searchParams.set('tab', t); history.replaceState(null, '', u.pathname + u.search + u.hash);
		drawTab(t);
		if (t === 'map' && map) setTimeout(function () { map.resize(); }, 30);
	}
	$('iw-tabs').addEventListener('click', function (e) { var b = e.target.closest('[role=tab]'); if (b) showTab(b.getAttribute('data-tab')); });
	$('iw-tabs').addEventListener('keydown', function (e) {
		var i = I.TABS.indexOf(st.tab), rtl = getComputedStyle(root).direction === 'rtl', k = e.key;
		if (k !== 'ArrowRight' && k !== 'ArrowLeft') return; e.preventDefault();
		var fwd = (k === 'ArrowRight') !== rtl; showTab(I.TABS[(i + (fwd ? 1 : I.TABS.length - 1)) % I.TABS.length], true);
	});
	function drawTab(t) {
		if (t === 'map') drawMapTab();
		else if (t === 'hormuz') drawHormuz();
		else if (t === 'energy') drawEnergy();
		else if (t === 'costs') drawCosts();
		else if (t === 'odds') drawOdds();
		else if (t === 'news') drawNews();
		else if (t === 'said') drawSaid();
	}

	/* ---------- summary strip ---------- */
	function strip() {
		var start = SG ? SG.WAR_START : '2026-02-28', c = I.counts(EV.filter(function (e) { return I.warOf(e) === '2026'; })), ph = I.phaseAt(D.phases, today);
		var h = src('hormuz'), tiles = [];
		tiles.push(['', T('Days since 28 Feb 2026'), nfmt(daysBetween(start, today)), ph ? T(ph.label) : '', 'map']);
		tiles.push(['', T('Listed strikes in 2026'), nfmt(c.on + c.by), T('{a} on Iran · {b} by Iran & allies', { a: nfmt(c.on), b: nfmt(c.by) }), 'map']);
		if (h && h.rows && h.rows.length) {
			var r = h.rows, last = r[r.length - 1][0], now7 = I.avg(r, I.addDays(last, -6), last), pre = I.avg(r, I.addDays(start, -90), I.addDays(start, -1));
			tiles.push(['', T('Ships through Hormuz a day'), nfmt(now7, 1), T('last 7 days; {n} a day before the war', { n: nfmt(pre, 0) }), 'hormuz', spark(I.bucket(r.slice(-400), 'week').map(function (x) { return [x[0], x[1]]; }), '#ea580c')]);
		}
		var p = src('prices'), br = p && p.filter(function (x) { return x.k === 'brent'; })[0];
		if (br) tiles.push(['', T('Brent crude'), '$' + nfmt(br.price, 2), T('{p} since 27 Feb 2026', { p: pctSince(br.spark, '2026-02-27') }), 'energy', spark(br.spark.slice(-260), '#64748b')]);
		if (SG && SG.WAR_COSTS) { var w = SG.WAR_COSTS[SG.WAR_COSTS.length - 1]; tiles.push(['', T('Latest US cost estimate'), usd(w[1] * 1e9), dfmt(w[0]), 'costs', spark(SG.WAR_COSTS.map(function (x) { return [x[0], x[1]]; }), '#9b1c31')]); }
		$('iw-strip').innerHTML = tiles.map(function (x) { return '<button type="button" class="iw-tile" data-go="' + x[4] + '"><span class="iw-tile__l">' + esc(x[1]) + '</span><span class="iw-tile__v">' + esc(x[2]) + '</span><span class="iw-tile__s">' + esc(x[3]) + '</span>' + (x[5] || '') + '</button>'; }).join('');
	}
	$('iw-strip').addEventListener('click', function (e) { var b = e.target.closest('[data-go]'); if (b) { showTab(b.getAttribute('data-go')); $('iw-tabs').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } });
	function pctSince(sp, ymd) {
		if (!sp || !sp.length) return '—';
		var base = null; for (var i = 0; i < sp.length; i++) { if (sp[i][0] <= ymd) base = sp[i][1]; else break; }
		var lastV = sp[sp.length - 1][1]; if (!base) return '—';
		var v = (lastV / base - 1) * 100; return (v > 0 ? '+' : v < 0 ? '−' : '') + nfmt(Math.abs(v), 1) + '%';
	}

	/* ---------- map tab: filters ---------- */
	function seg(id, key, cb) {
		var el = $(id);
		var paint = function () { [].forEach.call(el.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === String(st[key]))); }); };
		el.addEventListener('click', function (e) { var b = e.target.closest('button[data-v]'); if (!b) return; st[key] = b.getAttribute('data-v'); save(); paint(); cb(); });
		paint();
	}
	function filt(withDay) {
		var f = { war: st.war, side: st.side, types: st.types, q: ($('iw-q').value || '').trim() };
		var list = I.filter(EV, f);
		if (withDay && dayIdx >= 0 && days.length && dayIdx < days.length - 1) { var lim = days[dayIdx][0]; list = list.filter(function (e) { return e.date <= lim; }); }
		return list;
	}
	function typeChips() {
		var used = {}; EV.forEach(function (e) { used[e.type] = 1; });
		$('iw-types').innerHTML = Object.keys(I.TYPES).filter(function (k) { return used[k]; }).map(function (k) {
			return '<button type="button" class="iw-chip" data-t="' + k + '" aria-pressed="' + (st.types[k] !== false) + '"><span aria-hidden="true">' + I.TYPE_ICON[k] + '</span> ' + esc(T(I.TYPES[k])) + '</button>';
		}).join('');
	}
	$('iw-types').addEventListener('click', function (e) { var b = e.target.closest('[data-t]'); if (!b) return; var k = b.getAttribute('data-t'); if (st.types[k] === false) delete st.types[k]; else st.types[k] = false; save(); typeChips(); refresh(true); });
	var qT = 0; $('iw-q').addEventListener('input', function () { clearTimeout(qT); qT = setTimeout(function () { refresh(true); }, 200); });
	function legend() {
		var used = {}; EV.forEach(function (e) { used[e.by] = 1; });
		$('iw-legend').innerHTML = Object.keys(I.SIDES).filter(function (k) { return used[k]; }).map(function (k) { return '<span><i style="background:' + I.SIDES[k].col + '"></i>' + esc(T(I.SIDES[k].label)) + '</span>'; }).join('') +
			(st.elayer && EN.length ? '<span><i class="iw-en"></i>' + esc(T('Energy damage')) + '</span>' : '');
	}

	/* ---------- timeline ---------- */
	var days = [];
	function timeline() {
		var list = filt(false), sp = I.perDay(list), slider = $('iw-day');
		days = sp; slider.max = Math.max(0, sp.length - 1);
		if (dayIdx < 0 || dayIdx > sp.length - 1) dayIdx = sp.length - 1;
		slider.value = dayIdx; slider.disabled = sp.length < 2;
		dayLabel();
		// bars: one per day (squeezed), strikes on Iran up, by Iran down
		var w = Math.max(260, $('iw-bars').clientWidth || 600), h = 46, n = sp.length || 1, bw = w / n, mx = 1;
		sp.forEach(function (d) { mx = Math.max(mx, d[1], d[2]); });
		var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" preserveAspectRatio="none">';
		sp.forEach(function (d, i) {
			var x = i * bw, a = d[1] / mx * (h / 2 - 2), b = d[2] / mx * (h / 2 - 2), past = i <= dayIdx ? '' : ' opacity="0.25"';
			if (a) s += '<rect x="' + x.toFixed(1) + '" y="' + (h / 2 - a).toFixed(1) + '" width="' + Math.max(1, bw - 0.6).toFixed(1) + '" height="' + a.toFixed(1) + '" fill="#4f46e5"' + past + '/>';
			if (b) s += '<rect x="' + x.toFixed(1) + '" y="' + (h / 2).toFixed(1) + '" width="' + Math.max(1, bw - 0.6).toFixed(1) + '" height="' + b.toFixed(1) + '" fill="#ea580c"' + past + '/>';
		});
		s += '<line x1="0" x2="' + w + '" y1="' + h / 2 + '" y2="' + h / 2 + '" class="iw-axis"/></svg>';
		$('iw-bars').innerHTML = s;
	}
	function dayLabel() {
		var d = days[dayIdx]; if (!d) { $('iw-dayl').textContent = ''; return; }
		$('iw-dayl').textContent = dayIdx >= days.length - 1 ? T('All dates up to {d}', { d: dfmt(d[0]) }) : T('Up to {d}', { d: dfmt(d[0]) });
	}
	$('iw-day').addEventListener('input', function () { dayIdx = +this.value; dayLabel(); refresh(false); });
	$('iw-play').addEventListener('click', function () {
		if (playT) { stopPlay(); return; }
		if (dayIdx >= days.length - 1) dayIdx = 0;
		this.innerHTML = '&#10074;&#10074;'; this.setAttribute('aria-label', T('Pause'));
		var step = Math.max(1, Math.round(days.length / 120));
		playT = setInterval(function () { dayIdx = Math.min(days.length - 1, dayIdx + step); $('iw-day').value = dayIdx; dayLabel(); refresh(false); if (dayIdx >= days.length - 1) stopPlay(); }, 110);
	});
	function stopPlay() { clearInterval(playT); playT = 0; $('iw-play').innerHTML = '&#9654;'; $('iw-play').setAttribute('aria-label', T('Play the timeline')); }

	/* ---------- the map ---------- */
	var ML = ['https://cdn.jsdelivr.net/npm/maplibre-gl@5.24.1/dist/', 'https://unpkg.com/maplibre-gl@5.24.1/dist/'];
	function loadScript(s) { return new Promise(function (ok, no) { var e = document.createElement('script'); e.src = s; e.onload = ok; e.onerror = no; document.head.appendChild(e); }); }
	function loadCss(h) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = h; document.head.appendChild(l); }
	/* Arabic, Persian and Hebrew place names on the map need MapLibre's RTL text plugin: without it the letters are drawn
	   backwards and unjoined (العراق came out as separate letters in reverse). Lazy: only fetched once such a label is drawn. */
	function loadRTL() {
		try {
			if (!window.maplibregl || !maplibregl.setRTLTextPlugin) return;
			if (maplibregl.getRTLTextPluginStatus && maplibregl.getRTLTextPluginStatus() !== 'unavailable') return;
			maplibregl.setRTLTextPlugin('https://cdn.jsdelivr.net/npm/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js', true).catch(function () {
				try { maplibregl.setRTLTextPlugin('https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js', true); } catch (e) { /* ignore */ }
			});
		} catch (e) { /* labels stay as they are */ }
	}
	async function loadML() { for (var i = 0; i < ML.length; i++) { try { loadCss(ML[i] + 'maplibre-gl.css'); await loadScript(ML[i] + 'maplibre-gl.js'); if (window.maplibregl) { loadRTL(); return; } } catch (e) { /* next */ } } throw new Error('map'); }
	var isDark = function () { return document.body.classList.contains('dark-mode'); };
	var styleUrl = function () { return 'https://tiles.openfreemap.org/styles/' + (isDark() ? 'dark' : 'positron'); };
	function addLayers() {
		mapReady = true;
		var dk = isDark();
		if (!map.getSource('iw-ev')) map.addSource('iw-ev', { type: 'geojson', data: I.geojson([]) });
		if (!map.getSource('iw-en')) map.addSource('iw-en', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
		map.addLayer({ id: 'iw-en', type: 'circle', source: 'iw-en', paint: { 'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 2.5, 'circle-stroke-color': '#eab308' } });
		map.addLayer({ id: 'iw-sel', type: 'circle', source: 'iw-ev', filter: ['==', ['get', 'i'], ''], paint: { 'circle-radius': 15, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-width': 3, 'circle-stroke-color': dk ? '#fde047' : '#111827' } });
		map.addLayer({ id: 'iw-dots', type: 'circle', source: 'iw-ev', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 6, 8, 9], 'circle-color': ['get', 'col'], 'circle-stroke-width': 1.6, 'circle-stroke-color': dk ? '#0b0f14' : '#ffffff', 'circle-opacity': 0.92 } });
		refresh(false);
	}
	var lastFit = '';
	function refresh(refit) {
		var list = filt(true);
		$('iw-count').textContent = T('{n} events shown', { n: nfmt(list.length) });
		if (refit) timeline();
		if (map && mapReady) {
			map.getSource('iw-ev').setData(I.geojson(I.spread(list)));
			map.getSource('iw-en').setData({ type: 'FeatureCollection', features: st.elayer ? EN.filter(function (x) { return isFinite(x.lat) && isFinite(x.lon); }).map(function (x, i) { return { type: 'Feature', id: i, geometry: { type: 'Point', coordinates: [x.lon, x.lat] }, properties: { n: i } }; }) : [] });
			map.setFilter('iw-sel', ['==', ['get', 'i'], sel || '']);
			var key = st.war + st.side;
			if (refit && key !== lastFit && list.length) { lastFit = key; fit(list); }
		}
		legend(); listTable(); details(); mapCharts(list);
	}
	function mapCharts(list) {
		var by = {};
		list.forEach(function (e) { var m = e.date.slice(0, 7), x = by[m] || (by[m] = [0, 0]); x[I.grpOf(e) === 'on' ? 0 : 1]++; });
		var ms = Object.keys(by).sort(), rows = [];
		if (ms.length) { var d = new Date(ms[0] + '-01T00:00:00Z'), end = ms[ms.length - 1]; for (; d.toISOString().slice(0, 7) <= end; d.setUTCMonth(d.getUTCMonth() + 1)) { var k = d.toISOString().slice(0, 7), x = by[k] || [0, 0], lab = d.toLocaleDateString(LOC, { month: 'short', year: '2-digit', timeZone: 'UTC' }); rows.push([lab, x[0], '#4f46e5', lab + ': ' + T('{a} on Iran · {b} by Iran & allies', { a: x[0], b: x[1] }), x[1], '#ea580c']); } }
		if (rows.length) barChart($('iw-month'), rows, { label: T('Listed strikes by month'), vals: true, h: 180, leg: [[T('Strikes on Iran'), '#4f46e5'], [T('Strikes by Iran & allies'), '#ea580c']] }); else $('iw-month').innerHTML = '<p class="tu-note">' + esc(T('No events match these filters.')) + '</p>';
		var cc = {}; list.forEach(function (e) { cc[e.cc] = (cc[e.cc] || 0) + 1; });
		var ks = Object.keys(cc).sort(function (a, b) { return cc[b] - cc[a]; }), mx = ks.length ? cc[ks[0]] : 1;
		$('iw-ctry').innerHTML = ks.map(function (k) { return '<div class="iw-bar iw-cbar"><span class="iw-bar__l">' + esc(T(I.COUNTRY[k] || k)) + '</span><span class="iw-bar__b"><i style="width:' + (cc[k] / mx * 100).toFixed(1) + '%"></i></span><b>' + nfmt(cc[k]) + '</b></div>'; }).join('');
	}
	function fit(list) {
		var b = [180, 90, -180, -90]; list.forEach(function (e) { b[0] = Math.min(b[0], e.lon); b[1] = Math.min(b[1], e.lat); b[2] = Math.max(b[2], e.lon); b[3] = Math.max(b[3], e.lat); });
		try { map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 50, maxZoom: 7, duration: 600 }); } catch (e) { /* tiny box */ }
	}
	async function startMap() {
		try { await loadML(); } catch (e) { $('iw-load').textContent = T('The map could not be loaded (check your connection or an ad blocker), then reload the page.'); return; }
		map = new maplibregl.Map({ container: 'iw-map', style: styleUrl(), center: [50, 30], zoom: 3.6, minZoom: 1.5, maxZoom: 13, dragRotate: false, pitchWithRotate: false, attributionControl: { compact: true } });
		map.touchZoomRotate.disableRotation();
		map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
		map.on('style.load', addLayers);
		map.on('load', function () { $('iw-load').hidden = true; var l = filt(true); if (l.length && !sel) { lastFit = st.war + st.side; fit(l); } else if (sel) flyTo(sel); });
		var pick = function (pt) { var f = map.queryRenderedFeatures([[pt.x - 10, pt.y - 10], [pt.x + 10, pt.y + 10]], { layers: ['iw-dots'] }); return f.length ? f[0].properties.i : null; };
		var pickAll = function (pt) { var f = map.queryRenderedFeatures([[pt.x - 10, pt.y - 10], [pt.x + 10, pt.y + 10]], { layers: ['iw-dots'] }), seen = {}, out = []; f.forEach(function (x) { var i = x.properties.i; if (i && !seen[i]) { seen[i] = 1; out.push(i); } }); return out; };
		var pickEn = function (pt) { var f = map.queryRenderedFeatures([[pt.x - 10, pt.y - 10], [pt.x + 10, pt.y + 10]], { layers: ['iw-en'] }); return f.length ? f[0].properties.n : null; };
		map.on('click', function (e) { var ids = pickAll(e.point), id = ids[0] || null; if (id) { select(id, false); evPopup(id, ids); } else { var n = pickEn(e.point); if (n != null) energyPopup(+n, e.lngLat); else if (sel) select(null); } });
		map.on('mousemove', function (e) { map.getCanvas().style.cursor = pick(e.point) || pickEn(e.point) != null ? 'pointer' : ''; });
		if (window.MESPanel) window.MESPanel.add($('iw-view'), { bar: $('iw-vbtns'), stage: $('iw-stage'), onChange: function () { setTimeout(function () { map.resize(); timeline(); }, 60); } });
		if (window.ResizeObserver) new ResizeObserver(function () { map.resize(); }).observe($('iw-stage'));
		new MutationObserver(function () { if (map) { mapReady = false; map.setStyle(styleUrl()); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
	}
	var popup = null;
	function energyPopup(n, ll) {
		var x = EN[n]; if (!x || !window.maplibregl) return;
		if (popup) popup.remove();
		popup = new maplibregl.Popup({ closeButton: true, maxWidth: '300px' }).setLngLat(ll).setHTML('<div class="iw-pp"><b>&#9889; ' + esc(x.place) + '</b><br><small>' + esc(dfmt(x.date)) + '</small><p>' + esc(x.what) + '</p>' + ext(x.source_url, esc(x.source_name) + ' &#8599;') + '</div>').addTo(map);
	}
	$('iw-energy-layer').checked = !!st.elayer;
	$('iw-energy-layer').addEventListener('change', function () { st.elayer = this.checked; save(); refresh(false); });
	/* a click on a dot opens the event right on the map (2026-12-12): the detail card under the map is out of sight in Fill window /
	   full screen. Several events under the pointer = "Also here" buttons that switch the popup. */
	function evPopup(id, ids) {
		var e = evById(id); if (!e || !window.maplibregl || !map) return;
		if (popup) popup.remove();
		var ph = I.phaseAt(D.phases, e.date), more = (ids || []).filter(function (x) { return x !== id; });
		var h = '<div class="iw-pp iw-pp--ev"><b>' + esc(e.place) + ', ' + esc(T(I.COUNTRY[e.cc] || e.cc)) + '</b>' +
			'<p class="iw-meta">' + sideTag(e) + ' <span>' + esc(dfmt(e.date, true)) + '</span> <span>' + I.TYPE_ICON[e.type] + ' ' + esc(T(I.TYPES[e.type] || e.type)) + '</span>' + (ph ? ' <span class="iw-ph">' + esc(T(ph.label)) + '</span>' : '') + '</p>' +
			'<p dir="ltr" lang="en">' + esc(e.desc) + '</p><p>' + esc(T('Source:')) + ' ' + ext(e.src, esc(e.srcName) + ' &#8599;') + '</p>' +
			(more.length ? '<div class="iw-pp-more"><small>' + esc(T('Also here:')) + '</small>' + more.slice(0, 8).map(function (x) { var o = evById(x); return o ? '<button type="button" class="iw-linkbtn" data-pp="' + esc(x) + '">' + esc(dfmt(o.date)) + ' &middot; ' + esc(o.place) + '</button>' : ''; }).join('') + '</div>' : '') + '</div>';
		popup = new maplibregl.Popup({ closeButton: true, maxWidth: '340px', focusAfterOpen: false }).setLngLat([e.lon, e.lat]).setHTML(h).addTo(map);
		var pe = popup.getElement();
		pe.addEventListener('click', function (ev) { var b = ev.target.closest('[data-pp]'); if (!b) return; var n = b.getAttribute('data-pp'); select(n, false); evPopup(n, ids); });
		popup.on('close', function () { if (sel === id && popup && popup.getElement() === pe) { popup = null; } });
	}
	function evById(id) { for (var i = 0; i < EV.length; i++) if (EV[i].id === id) return EV[i]; return null; }
	function flyTo(id) { var e = evById(id); if (e && map) map.flyTo({ center: [e.lon, e.lat], zoom: Math.max(map.getZoom(), 6), duration: 700 }); }
	function select(id, fly) {
		sel = id;
		if (!id && popup) { popup.remove(); popup = null; }
		var u = new URL(location.href); if (id) u.searchParams.set('e', id); else u.searchParams.delete('e'); history.replaceState(null, '', u.pathname + u.search + u.hash);
		if (map && mapReady) map.setFilter('iw-sel', ['==', ['get', 'i'], sel || '']);
		if (id && fly) flyTo(id);
		details(); listTable();
	}
	function sideTag(e) { var s = I.SIDES[e.by] || I.SIDES.iran; return '<span class="iw-side" style="--c:' + s.col + '">' + esc(T(s.label)) + '</span>'; }
	function details() {
		var e = sel && evById(sel), el = $('iw-det');
		if (!e) { el.hidden = true; return; }
		var ph = I.phaseAt(D.phases, e.date);
		el.hidden = false;
		el.innerHTML = '<div class="iw-chead"><b>' + esc(e.place) + ', ' + esc(T(I.COUNTRY[e.cc] || e.cc)) + '</b><button type="button" class="tu-btn tu-btn--ghost iw-sm" data-close>&#10005; ' + esc(T('Close')) + '</button></div>' +
			'<p class="iw-meta">' + sideTag(e) + ' <span>' + esc(dfmt(e.date, true)) + '</span> <span>' + I.TYPE_ICON[e.type] + ' ' + esc(T(I.TYPES[e.type] || e.type)) + '</span>' + (ph ? ' <span class="iw-ph">' + esc(T(ph.label)) + '</span>' : '') + '</p>' +
			'<p dir="ltr" lang="en">' + esc(e.desc) + '</p><p>' + esc(T('Source:')) + ' ' + ext(e.src, esc(e.srcName) + ' &#8599;') + ' &middot; <button type="button" class="iw-linkbtn" data-copy>' + esc(T('Copy a link to this event')) + '</button></p>';
	}
	$('iw-det').addEventListener('click', function (e) {
		if (e.target.closest('[data-close]')) select(null);
		else if (e.target.closest('[data-copy]')) { var u = location.origin + location.pathname + '?e=' + encodeURIComponent(sel); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { e.target.textContent = T('Link copied'); }, function () { prompt(T('Copy this link:'), u); }); }
	});
	function listTable() {
		var list = I.sortEvents(filt(true), st.sort);
		$('iw-sort').textContent = st.sort === 'desc' ? T('Newest first') : T('Oldest first');
		var head = '<thead><tr><th>' + esc(T('Date')) + '</th><th>' + esc(T('Who struck')) + '</th><th>' + esc(T('Place')) + '</th><th>' + esc(T('Target')) + '</th><th>' + esc(T('What was reported')) + '</th><th>' + esc(T('Source')) + '</th></tr></thead>';
		var rows = list.map(function (e) {
			return '<tr data-id="' + esc(e.id) + '"' + (e.id === sel ? ' class="on"' : '') + '><td class="iw-nw">' + esc(dfmt(e.date)) + '</td><td>' + sideTag(e) + '</td><td><button type="button" class="iw-linkbtn" data-fly>' + esc(e.place) + '</button><small>' + esc(T(I.COUNTRY[e.cc] || e.cc)) + '</small></td><td class="iw-nw">' + I.TYPE_ICON[e.type] + ' ' + esc(T(I.TYPES[e.type] || e.type)) + '</td><td dir="ltr" lang="en">' + esc(e.desc) + '</td><td>' + ext(e.src, esc(e.srcName)) + '</td></tr>';
		}).join('');
		$('iw-list').innerHTML = head + '<tbody>' + (rows || '<tr><td colspan="6">' + esc(T('No events match these filters.')) + '</td></tr>') + '</tbody>';
	}
	$('iw-list').addEventListener('click', function (e) { var b = e.target.closest('[data-fly]'); if (!b) return; var id = b.closest('tr').getAttribute('data-id'); select(id, true); $('iw-stage').scrollIntoView({ block: 'center', behavior: 'smooth' }); });
	$('iw-sort').addEventListener('click', function () { st.sort = st.sort === 'desc' ? 'asc' : 'desc'; save(); listTable(); });
	var mapStarted = false;
	function drawMapTab() {
		if (!mapStarted) { mapStarted = true; typeChips(); timeline(); refresh(false); startMap(); }
	}

	/* ---------- charts (plain SVG, drawn at the box's real width) ---------- */
	function lineChart(el, series, opt) {
		opt = opt || {};
		var w = Math.max(280, el.clientWidth || 640), h = opt.h || 230, pl = 46, pr = 12, pt = 12, pb = 26;
		var all = []; series.forEach(function (s) { s.pts.forEach(function (p) { if (p[1] != null) all.push(p); }); });
		if (!all.length) { el.innerHTML = '<p class="tu-note">' + esc(T('No data yet.')) + '</p>'; return; }
		var x0 = all.reduce(function (m, p) { return p[0] < m ? p[0] : m; }, '9999'), x1 = all.reduce(function (m, p) { return p[0] > m ? p[0] : m; }, '0000');
		var t0 = Date.parse(x0), t1 = Date.parse(x1) || t0 + 1, y0 = opt.zero ? 0 : Math.min.apply(null, all.map(function (p) { return p[1]; })), y1 = Math.max.apply(null, all.map(function (p) { return p[1]; }));
		if (y1 === y0) y1 = y0 + 1; var pad = (y1 - y0) * 0.06; if (!opt.zero) y0 -= pad; y1 += pad;
		var X = function (d) { return pl + (Date.parse(d) - t0) / (t1 - t0 || 1) * (w - pl - pr); }, Y = function (v) { return pt + (1 - (v - y0) / (y1 - y0)) * (h - pt - pb); };
		var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" role="img" aria-label="' + esc(opt.label || '') + '">';
		(D.phases || []).forEach(function (p) {
			if (!p.war) return; var a = p.from > x1 ? null : X(p.from < x0 ? x0 : p.from), b = X(!p.to || p.to > x1 ? x1 : p.to);
			if (a != null && b > a) s += '<rect x="' + a.toFixed(1) + '" y="' + pt + '" width="' + (b - a).toFixed(1) + '" height="' + (h - pt - pb) + '" class="iw-war"><title>' + esc(T(p.label)) + '</title></rect>';
		});
		for (var g = 0; g <= 4; g++) { var v = y0 + (y1 - y0) * g / 4, yy = Y(v); s += '<line x1="' + pl + '" x2="' + (w - pr) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" class="iw-grid"/><text x="' + (pl - 5) + '" y="' + (yy + 4).toFixed(1) + '" class="iw-tick iw-r">' + esc((opt.pre || '') + nfmt(v, opt.dec || 0)) + '</text>'; }
		var months = Math.max(1, Math.round((t1 - t0) / (30.4 * 864e5))), every = months > 18 ? 6 : months > 8 ? 3 : 1, d = new Date(t0); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
		for (; d.getTime() <= t1; d.setUTCMonth(d.getUTCMonth() + every)) { var xx = X(d.toISOString().slice(0, 10)); s += '<text x="' + xx.toFixed(1) + '" y="' + (h - 8) + '" class="iw-tick iw-c">' + esc(d.toLocaleDateString(LOC, { month: 'short', year: '2-digit', timeZone: 'UTC' })) + '</text>'; }
		series.forEach(function (sr) { var dd = ''; sr.pts.forEach(function (p) { if (p[1] == null) return; dd += (dd ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); }); s += '<path d="' + dd + '" fill="none" stroke="' + sr.col + '" stroke-width="' + (sr.w || 2) + '" stroke-linejoin="round"/>'; });
		s += '<line class="iw-hair" id="' + el.id + '-x" x1="0" x2="0" y1="' + pt + '" y2="' + (h - pb) + '" visibility="hidden"/></svg><div class="iw-tip" hidden></div>';
		el.innerHTML = s;
		var svg = el.querySelector('svg'), tip = el.querySelector('.iw-tip'), hair = el.querySelector('.iw-hair');
		var move = function (ev) {
			var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * w; if (px < pl || px > w - pr) { tip.hidden = true; hair.setAttribute('visibility', 'hidden'); return; }
			var tt = t0 + (px - pl) / (w - pl - pr) * (t1 - t0), day = new Date(tt).toISOString().slice(0, 10), lines = [];
			series.forEach(function (sr) { var best = null; sr.pts.forEach(function (p) { if (p[0] <= day && p[1] != null) best = p; }); if (best) lines.push('<span style="color:' + sr.col + '">&#9679;</span> ' + esc(sr.name) + ': <b>' + esc((opt.pre || '') + nfmt(best[1], opt.dec || 0)) + '</b>'); });
			var ph = I.phaseAt(D.phases, day);
			tip.innerHTML = '<b>' + esc(dfmt(day)) + '</b><br>' + lines.join('<br>') + (ph ? '<br><small>' + esc(T(ph.label)) + '</small>' : '');
			tip.hidden = false; hair.setAttribute('visibility', 'visible'); hair.setAttribute('x1', px); hair.setAttribute('x2', px);
			var tx = ev.clientX - r.left + 12; if (tx + tip.offsetWidth > r.width) tx = ev.clientX - r.left - tip.offsetWidth - 12; tip.style.left = Math.max(0, tx) + 'px'; tip.style.top = '8px';
		};
		svg.addEventListener('pointermove', move); svg.addEventListener('pointerleave', function () { tip.hidden = true; hair.setAttribute('visibility', 'hidden'); });
	}
	function rangeSeg(id, key, cb) {
		var el = $(id), paint = function () { [].forEach.call(el.querySelectorAll('button'), function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-r') === +st[key])); }); };
		el.addEventListener('click', function (e) { var b = e.target.closest('button[data-r]'); if (!b) return; st[key] = +b.getAttribute('data-r'); save(); paint(); cb(); }); paint();
	}
	var cut = function (rows, n) { if (!rows || n >= 9999) return rows || []; var lim = new Date(Date.now() - n * 864e5).toISOString().slice(0, 10); return rows.filter(function (r) { return r[0] >= lim; }); };

	/* ---------- Hormuz ---------- */
	function linksRow(list) { return list.map(function (l) { return ext(l[1], esc(l[0]) + ' &#8599;'); }).join(''); }
	$('iw-ships').innerHTML = linksRow(I.SHIP_LINKS);
	rangeSeg('iw-hr', 'hr', function () { drawHormuz(); });
	// the Strait drawn as a little map with moving ships: one ship on screen = one ship a day (at most 70). SVG animateMotion, so it costs no
	// JavaScript per frame; people who ask for less motion get the ships standing still along the lanes.
	var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
	var LANE_OUT = 'M-20 120 C120 112 220 96 300 98 C380 100 470 132 620 142', LANE_IN = 'M620 158 C470 148 380 116 300 114 C220 112 120 128 -20 136';
	function straitSvg(n, tank, title, big, sub) {
		var N = Math.max(0, Math.min(70, Math.round(n))), dur = 16, ships = '';
		var shape = 'M-7 -2.6 L4 -2.6 L8 0 L4 2.6 L-7 2.6 Z';
		for (var i = 0; i < N; i++) {
			var isT = Math.floor((i + 1) * tank) > Math.floor(i * tank), col = isT ? '#ea580c' : '#2563eb', lane = i % 2 ? LANE_IN : LANE_OUT;
			var off = ((i * 0.6180339887) % 1) * dur;
			if (reduceMotion) { var pos = (i * 0.6180339887) % 1, x = 20 + pos * 560, y = i % 2 ? 130 - Math.sin(pos * Math.PI) * 18 + 6 : 120 - Math.sin(pos * Math.PI) * 20; ships += '<path d="' + shape + '" fill="' + col + '" transform="translate(' + x.toFixed(0) + ' ' + y.toFixed(0) + ')' + (i % 2 ? ' rotate(180)' : '') + '"/>'; }
			else ships += '<path d="' + shape + '" fill="' + col + '"><animateMotion dur="' + dur + 's" repeatCount="indefinite" rotate="auto" begin="-' + off.toFixed(2) + 's" path="' + lane + '"/></path>';
		}
		return '<figure class="iw-strait"><figcaption><span>' + esc(title) + '</span><b>' + esc(big) + '</b><small>' + esc(sub) + '</small></figcaption>' +
			'<svg viewBox="0 0 600 230" role="img" aria-label="' + esc(title + ': ' + big) + '" dir="ltr">' +
			'<rect width="600" height="230" class="iw-sea"/>' +
			'<path class="iw-land" d="M0 0 H600 V78 C560 84 520 96 470 96 C430 96 400 74 352 66 C318 60 292 70 262 72 C220 75 180 62 130 70 C80 78 40 64 0 70 Z"/>' +
			'<path class="iw-land" d="M232 230 C246 206 262 178 286 162 C298 154 312 150 322 154 C334 160 336 178 344 192 C360 214 420 214 470 206 C520 198 560 200 600 202 V230 Z"/>' +
			'<path class="iw-land" d="M300 84 C320 80 352 84 372 90 C360 96 330 96 300 92 Z"/>' +
			'<path d="' + LANE_OUT + '" class="iw-lane"/><path d="' + LANE_IN + '" class="iw-lane"/>' +
			'<text x="430" y="40" class="iw-mapl">' + esc(T('Iran')) + '</text><text x="420" y="225" class="iw-mapl">' + esc(T('Oman (Musandam)')) + '</text>' +
			'<text x="70" y="165" class="iw-mapl iw-mapw">' + esc(T('Persian Gulf')) + '</text><text x="490" y="182" class="iw-mapl iw-mapw">' + esc(T('Gulf of Oman')) + '</text>' +
			ships + (N ? '' : '<text x="300" y="128" class="iw-mapl" text-anchor="middle">' + esc(T('No ships')) + '</text>') + '</svg></figure>';
	}
	// stacked areas of the ship types, weekly averages
	function stackChart(el, rows, types, opt) {
		opt = opt || {};
		var w = Math.max(280, el.clientWidth || 640), h = opt.h || 240, pl = 40, pr = 12, pt = 12, pb = 26;
		if (!rows.length) { el.innerHTML = ''; return; }
		var t0 = Date.parse(rows[0][0]), t1 = Date.parse(rows[rows.length - 1][0]) || t0 + 1, mx = 1;
		rows.forEach(function (r) { var s = 0; types.forEach(function (t) { s += r[t[0]] || 0; }); mx = Math.max(mx, s); });
		mx *= 1.08;
		var X = function (d) { return pl + (Date.parse(d) - t0) / (t1 - t0 || 1) * (w - pl - pr); }, Y = function (v) { return pt + (1 - v / mx) * (h - pt - pb); };
		var svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" role="img" aria-label="' + esc(opt.label || '') + '">';
		(D.phases || []).forEach(function (p) { if (!p.war) return; var a = X(p.from < rows[0][0] ? rows[0][0] : p.from), b = X(!p.to || p.to > rows[rows.length - 1][0] ? rows[rows.length - 1][0] : p.to); if (p.from <= rows[rows.length - 1][0] && b > a) svg += '<rect x="' + a.toFixed(1) + '" y="' + pt + '" width="' + (b - a).toFixed(1) + '" height="' + (h - pt - pb) + '" class="iw-war"/>'; });
		for (var g = 0; g <= 4; g++) { var v = mx * g / 4, yy = Y(v); svg += '<line x1="' + pl + '" x2="' + (w - pr) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" class="iw-grid"/><text x="' + (pl - 5) + '" y="' + (yy + 4).toFixed(1) + '" class="iw-tick iw-r">' + esc(nfmt(v)) + '</text>'; }
		var base = rows.map(function () { return 0; });
		types.forEach(function (t) {
			var top = rows.map(function (r, i) { return base[i] + (r[t[0]] || 0); });
			var d = rows.map(function (r, i) { return (i ? 'L' : 'M') + X(r[0]).toFixed(1) + ' ' + Y(top[i]).toFixed(1); }).join('') + rows.slice().reverse().map(function (r, j) { var i = rows.length - 1 - j; return 'L' + X(r[0]).toFixed(1) + ' ' + Y(base[i]).toFixed(1); }).join('') + 'Z';
			svg += '<path d="' + d + '" fill="' + t[2] + '" opacity=".85"/>'; base = top;
		});
		var months = Math.max(1, Math.round((t1 - t0) / (30.4 * 864e5))), every = months > 18 ? 6 : months > 8 ? 3 : 1, dd = new Date(t0); dd.setUTCDate(1); dd.setUTCMonth(dd.getUTCMonth() + 1);
		for (; dd.getTime() <= t1; dd.setUTCMonth(dd.getUTCMonth() + every)) svg += '<text x="' + X(dd.toISOString().slice(0, 10)).toFixed(1) + '" y="' + (h - 8) + '" class="iw-tick iw-c">' + esc(dd.toLocaleDateString(LOC, { month: 'short', year: '2-digit', timeZone: 'UTC' })) + '</text>';
		svg += '<line class="iw-hair" x1="0" x2="0" y1="' + pt + '" y2="' + (h - pb) + '" visibility="hidden"/></svg><div class="iw-tip" hidden></div>';
		el.innerHTML = '<div class="iw-leg">' + types.map(function (t) { return '<span><i style="background:' + t[2] + '"></i>' + esc(T(t[1])) + '</span>'; }).join('') + '</div>' + svg;
		var sv = el.querySelector('svg'), tip = el.querySelector('.iw-tip'), hair = el.querySelector('.iw-hair');
		sv.addEventListener('pointermove', function (ev) {
			var r = sv.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * w, best = null, bd = Infinity;
			rows.forEach(function (row) { var dx = Math.abs(X(row[0]) - px); if (dx < bd) { bd = dx; best = row; } });
			if (!best) return; var sum = 0; types.forEach(function (t) { sum += best[t[0]] || 0; });
			tip.innerHTML = '<b>' + esc(opt.month ? new Date(best[0] + 'T12:00:00Z').toLocaleDateString(LOC, { month: 'long', year: 'numeric', timeZone: 'UTC' }) : T('week of {d}', { d: dfmt(best[0]) })) + '</b><br>' + esc(T('All ships')) + ': <b>' + nfmt(sum, 1) + '</b>' + types.slice().reverse().map(function (t) { return '<br><span style="color:' + t[2] + '">&#9632;</span> ' + esc(T(t[1])) + ': ' + nfmt(best[t[0]], 1); }).join('');
			tip.hidden = false; hair.setAttribute('visibility', 'visible'); hair.setAttribute('x1', X(best[0])); hair.setAttribute('x2', X(best[0]));
			var tx = ev.clientX - r.left + 12; if (tx + tip.offsetWidth > r.width) tx = ev.clientX - r.left - tip.offsetWidth - 12; tip.style.left = Math.max(0, tx) + 'px'; tip.style.top = '30px';
		});
		sv.addEventListener('pointerleave', function () { tip.hidden = true; hair.setAttribute('visibility', 'hidden'); });
	}
	// vertical bars: rows = [[label, value, colour, tooltip], ...]
	function barChart(el, rows, opt) {
		opt = opt || {};
		var w = Math.max(280, el.clientWidth || 640), h = opt.h || 200, pl = 34, pr = 8, pt = 14, pb = 28, n = rows.length || 1, bw = (w - pl - pr) / n, mx = 1;
		rows.forEach(function (r) { mx = Math.max(mx, (r[1] || 0) + (r[4] || 0)); }); mx *= 1.1;
		var Y = function (v) { return pt + (1 - v / mx) * (h - pt - pb); };
		var svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" role="img" aria-label="' + esc(opt.label || '') + '">';
		for (var g = 0; g <= 3; g++) { var v = mx * g / 3; svg += '<line x1="' + pl + '" x2="' + (w - pr) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" class="iw-grid"/><text x="' + (pl - 4) + '" y="' + (Y(v) + 4).toFixed(1) + '" class="iw-tick iw-r">' + esc(nfmt(v)) + '</text>'; }
		var every = Math.ceil(n / Math.max(1, Math.floor((w - pl) / 46)));
		rows.forEach(function (r, i) {
			var x = pl + i * bw + bw * 0.15, ww = bw * 0.7, a = r[1] || 0, b = r[4] || 0;
			svg += '<g><title>' + esc(r[3]) + '</title>';
			if (a) svg += '<rect x="' + x.toFixed(1) + '" y="' + Y(a).toFixed(1) + '" width="' + ww.toFixed(1) + '" height="' + (Y(0) - Y(a)).toFixed(1) + '" rx="2" fill="' + r[2] + '"/>';
			if (b) svg += '<rect x="' + x.toFixed(1) + '" y="' + Y(a + b).toFixed(1) + '" width="' + ww.toFixed(1) + '" height="' + (Y(a) - Y(a + b)).toFixed(1) + '" rx="2" fill="' + r[5] + '"/>';
			if (opt.vals && bw >= 24 && (a + b) > 0) svg += '<text x="' + (x + ww / 2).toFixed(1) + '" y="' + (Y(a + b) - 3).toFixed(1) + '" class="iw-tick iw-c">' + esc(nfmt(a + b, opt.dec || 0)) + '</text>';
			svg += '</g>';
			if (i % every === 0) svg += '<text x="' + (x + ww / 2).toFixed(1) + '" y="' + (h - 9) + '" class="iw-tick iw-c">' + esc(r[0]) + '</text>';
		});
		el.innerHTML = (opt.leg ? '<div class="iw-leg">' + opt.leg.map(function (l) { return '<span><i style="background:' + l[1] + '"></i>' + esc(l[0]) + '</span>'; }).join('') + '</div>' : '') + svg + '</svg>';
	}
	function drawHormuz() {
		var h = src('hormuz');
		if (!h) { ['iw-htiles', 'iw-straits', 'iw-hmonth', 'iw-hcap'].forEach(function (id) { $(id).innerHTML = ''; }); $('iw-hchart').innerHTML = data ? errBox('hormuz') : ''; }
		else {
			var r = h.rows, last = r[r.length - 1][0], start = SG ? SG.WAR_START : '2026-02-28', p0 = I.addDays(start, -90), p1 = I.addDays(start, -1), l0 = I.addDays(last, -6);
			var pre = I.avg(r, p0, p1), w7 = I.avg(r, l0, last), t7 = I.avg(r, l0, last, 2), tpre = I.avg(r, p0, p1, 2);
			var ch = pre ? (w7 / pre - 1) * 100 : null;
			$('iw-straits').innerHTML = straitSvg(pre, pre ? tpre / pre : 0.5, T('Before the war'), T('{n} ships a day', { n: nfmt(pre, 0) }), T('average of the 90 days before 28 Feb 2026')) +
				straitSvg(w7, w7 ? t7 / w7 : 0, T('Last 7 days'), T('{n} ships a day', { n: nfmt(w7, 1) }), T('to {d}', { d: dfmt(last) }));
			$('iw-htiles').innerHTML = tile(T('Ships a day, last 7 days'), nfmt(w7, 1), T('to {d}', { d: dfmt(last) })) + tile(T('Ships a day before the war'), nfmt(pre, 0), T('average of the 90 days before 28 Feb 2026')) +
				tile(T('Change'), ch == null ? '—' : (ch > 0 ? '+' : '−') + nfmt(Math.abs(ch), 0) + '%', '') + tile(T('Tankers a day, last 7 days'), nfmt(t7, 1), T('{n} before the war', { n: nfmt(tpre, 0) }));
			var rows = cut(r, st.hr), wk = I.bucket(rows, st.hr > 450 ? 'month' : 'week');
			stackChart($('iw-hchart'), wk, I.SHIP_TYPES, { label: T('Ships a day by type'), month: st.hr > 450 });
			var mon = I.bucket(cut(r, 760), 'month');
			barChart($('iw-hmonth'), mon.map(function (m) { var lab = new Date(m[0] + 'T12:00:00Z').toLocaleDateString(LOC, { month: 'short', year: '2-digit', timeZone: 'UTC' }); return [lab, m[2], '#ea580c', lab + ': ' + nfmt(m[1], 1) + ' (' + T('Tankers') + ' ' + nfmt(m[2], 1) + ')', (m[1] || 0) - (m[2] || 0), '#2563eb']; }), { label: T('Average ships a day, by month'), vals: true, leg: [[T('Tankers'), '#ea580c'], [T('Other ships'), '#2563eb']] });
			lineChart($('iw-hcap'), [{ name: T('Tankers'), col: '#ea580c', pts: I.bucket(rows, 'week').map(function (x) { return [x[0], x[7] == null ? null : x[7] / 1e6]; }) }], { zero: true, dec: 1, h: 190, label: T('Tanker capacity through the strait') });
		}
		$('iw-hodds').innerHTML = marketsHtml(allMarkets().filter(function (m) { return /hormuz|kharg|blockade|strait/i.test(m.title + ' ' + (m.sub || '')); }), 'hormuz');
	}
	function tile(l, v, s) { return '<div class="iw-t"><span class="iw-t__l">' + esc(l) + '</span><span class="iw-t__v">' + esc(v) + '</span>' + (s ? '<span class="iw-t__s">' + esc(s) + '</span>' : '') + '</div>'; }

	/* ---------- energy & prices ---------- */
	rangeSeg('iw-pr', 'pr', function () { drawEnergy(); });
	var PCOL = { brent: '#111827', wti: '#2563eb', ng: '#16a34a', ttf: '#9333ea', gold: '#ca8a04' };
	$('iw-pk').addEventListener('click', function (e) { var b = e.target.closest('button[data-k]'); if (!b) return; st.pk = b.getAttribute('data-k'); save(); drawEnergy(); });
	function drawEnergy() {
		var p = src('prices');
		if (!p) { $('iw-pk').innerHTML = ''; $('iw-ptiles').innerHTML = ''; $('iw-pchart').innerHTML = data ? errBox('prices') : ''; }
		else {
			if (!p.some(function (x) { return x.k === st.pk; })) st.pk = p[0].k;
			$('iw-pk').innerHTML = p.map(function (x) {
				var cu = x.k === 'ttf' ? '€' : '$', since = pctSince(x.spark, '2026-02-27'), up = /^\+/.test(since);
				return '<button type="button" class="iw-ptile" data-k="' + x.k + '" aria-pressed="' + (x.k === st.pk) + '"><span class="iw-tile__l">' + esc(T(x.name)) + '</span><span class="iw-tile__v">' + esc(cu + nfmt(x.price, 2)) + '</span><span class="iw-tile__s ' + (up ? 'iw-up' : 'iw-dn') + '">' + esc(T('{p} since 27 Feb 2026', { p: since })) + '</span>' + spark(cut(x.spark, 400), PCOL[x.k] === '#111827' ? '#64748b' : PCOL[x.k]) + '</button>';
			}).join('');
			var x = p.filter(function (q) { return q.k === st.pk; })[0], cur = x.k === 'ttf' ? '€' : '$';
			$('iw-ptiles').innerHTML = tile(T('Latest'), cur + nfmt(x.price, 2), dfmt(x.date)) + tile(T('Since 27 Feb 2026'), pctSince(x.spark, '2026-02-27'), T('the day before the 2026 war')) + tile(T('Since 12 Jun 2025'), pctSince(x.spark, '2025-06-12'), T('the day before the June 2025 war'));
			var col = x.k === 'brent' && isDark() ? '#e5e7eb' : PCOL[x.k] || '#2563eb';
			lineChart($('iw-pchart'), [{ name: T(x.name), col: col, pts: cut(x.spark, st.pr) }], { pre: cur, dec: 2, label: T(x.name) });
		}
		$('iw-elist').innerHTML = itemsList(EN.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (e) { return { d: e.date, h: '&#9889; <b>' + esc(e.place) + '</b>' + (e.cc ? ' (' + esc(T(I.COUNTRY[e.cc] || e.cc)) + ')' : ''), t: e.what, u: e.source_url, s: e.source_name }; }));
		$('iw-effects').innerHTML = itemsList((D.effects || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (e) { return { d: e.date, h: '', t: e.fact, u: e.source_url, s: e.source_name }; }));
	}
	function itemsList(list) {
		if (!list.length) return '<p class="tu-note">' + esc(T('Nothing listed yet.')) + '</p>';
		return '<ul class="iw-items">' + list.map(function (x) { return '<li><span class="iw-d">' + esc(dfmt(x.d)) + '</span>' + (x.h ? x.h + ' ' : '') + '<span dir="ltr" lang="en">' + esc(x.t) + '</span> ' + ext(x.u, esc(x.s) + ' &#8599;') + '</li>'; }).join('') + '</ul>';
	}

	/* ---------- costs (shared with Market Signals) ---------- */
	function drawCosts() {
		var W = SG && SG.WAR_COSTS || [];
		var el = $('iw-cchart'), w = Math.max(280, el.clientWidth || 600), bh = 30, h = W.length * (bh + 8) + 8, mx = Math.max.apply(null, W.map(function (x) { return x[1]; }).concat([1])), lw = Math.min(150, w * 0.32);
		var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" role="img" aria-label="' + esc(T('Published estimates of what the 2026 war has cost the United States')) + '">';
		W.forEach(function (x, i) { var y = 8 + i * (bh + 8), bw = (w - lw - 70) * x[1] / mx; s += '<text x="' + (lw - 8) + '" y="' + (y + bh / 2 + 4) + '" class="iw-tick iw-r">' + esc(dfmt(x[0])) + '</text><rect x="' + lw + '" y="' + y + '" width="' + bw.toFixed(1) + '" height="' + bh + '" rx="4" fill="#9b1c31"/><text x="' + (lw + bw + 6).toFixed(1) + '" y="' + (y + bh / 2 + 4) + '" class="iw-tick">' + esc(usd(x[1] * 1e9)) + '</text>'; });
		el.innerHTML = s + '</svg>';
		$('iw-clist').innerHTML = '<ul class="iw-items">' + W.slice().reverse().map(function (x) { return '<li><span class="iw-d">' + esc(dfmt(x[0])) + '</span><b>' + esc(usd(x[1] * 1e9)) + '</b> · ' + esc(T(x[2])) + ': ' + esc(T(x[3])) + ' ' + ext(x[4], esc(T('Source')) + ' &#8599;') + '</li>'; }).join('') + '</ul>';
	}

	/* ---------- prediction markets ---------- */
	function allMarkets() { return (src('kalshi') || []).concat(src('poly') || []); }
	function marketsHtml(list, which) {
		if (!data) return '';
		if (!list.length) return (src('poly') || src('kalshi')) ? '<p class="tu-note">' + esc(T('No open markets on this right now.')) + '</p>' : errBox('poly');
		return '<div class="iw-mk">' + list.map(function (m) {
			var oc = m.outcomes.slice(0, which === 'hormuz' ? 6 : 5);
			return '<div class="iw-m"><a class="iw-m__t" href="' + esc(m.url) + '" target="_blank" rel="noopener nofollow" lang="en" dir="ltr">' + esc(m.title) + '</a><small>' + esc(m.src) + (m.vol ? ' · ' + T('volume') + ' $' + nfmt(m.vol / 1e6, 1) + 'M' : '') + '</small>' +
				oc.map(function (o) { return '<div class="iw-bar"><span class="iw-bar__l" lang="en" dir="ltr">' + esc(o.label) + '</span><span class="iw-bar__b"><i style="width:' + Math.max(0, Math.min(100, o.p)) + '%"></i></span><b>' + esc(nfmt(o.p, o.p < 10 ? 1 : 0)) + '%</b></div>'; }).join('') + '</div>';
		}).join('') + '</div>';
	}
	function drawOdds() { $('iw-odds').innerHTML = data ? marketsHtml(allMarkets(), 'all') : ''; }

	/* ---------- news ---------- */
	function newsList(items) {
		if (!items || !items.length) return '<p class="tu-note">' + esc(T('No headlines about the war in these feeds right now.')) + '</p>';
		return '<ul class="iw-news">' + items.map(function (n) {
			return '<li>' + (n.img ? '<img src="' + esc(n.img) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '') + '<div><a href="' + esc(n.link) + '" target="_blank" rel="noopener nofollow">' + esc(n.title) + '</a>' + (n.sum ? '<p>' + esc(n.sum) + '</p>' : '') + '<small>' + esc(n.src) + (n.date ? ' · ' + esc(dfmt(n.date)) : '') + '</small></div></li>';
		}).join('') + '</ul>';
	}
	function drawNews() {
		var n = src('news'); $('iw-news').innerHTML = !data ? '' : n ? newsList(n.items) : errBox('news');
		var ln = src('lnews'), mine = ln && ln[LANG];
		$('iw-lnews').innerHTML = LANG !== 'en' && mine && mine.length ? '<div class="tu-card"><b>' + esc(T('Headlines in your language')) + '</b>' + newsList(mine) + '</div>' : '';
	}

	/* ---------- statements ---------- */
	function drawSaid() {
		$('iw-said').innerHTML = (D.statements || []).length ? '<ul class="iw-items">' + D.statements.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (x) { return '<li><span class="iw-d">' + esc(dfmt(x.date)) + '</span><b>' + esc(x.who) + ':</b> <span dir="ltr" lang="en">' + esc(x.summary) + '</span> ' + ext(x.source_url, esc(x.source_name) + ' &#8599;') + '</li>'; }).join('') + '</ul>' : '';
		$('iw-accts').innerHTML = (D.accounts || []).map(function (a) { return ext(a.url, esc(a.name) + ' &#8599;'); }).join('');
		var o = src('official'); $('iw-off').innerHTML = !data ? '' : o ? newsList(o.items) : errBox('official');
	}

	/* ---------- data ---------- */
	function load() {
		$('iw-upd').textContent = T('Loading live data…');
		fetch(MOCK ? '/iran-war-tracker/data/sample.json' : '/api/iran-war').then(function (r) { if (!r.ok && r.status !== 502) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
			data = j; strip(); drawTab(st.tab);
			$('iw-upd').textContent = T(MOCK ? 'Sample data saved {d} (preview mode).' : 'Live data updated {d}; refreshes every 10 minutes.', { d: new Date(j.generated).toLocaleString(LOC) });
		}).catch(function () { data = { sources: {} }; strip(); drawTab(st.tab); $('iw-upd').textContent = T('Live data could not be loaded. The map and lists still work.'); });
	}

	/* ---------- start ---------- */
	seg('iw-war', 'war', function () { dayIdx = -1; stopPlay(); refresh(true); });
	seg('iw-side', 'side', function () { dayIdx = -1; stopPlay(); refresh(true); });
	$('iw-checked').textContent = T('List checked {d}.', { d: dfmt(D.checked) });
	if (sel && !evById(sel)) sel = null;
	if (sel) { var se = evById(sel); if (se && st.war !== 'all' && I.warOf(se) !== st.war) st.war = 'all'; }
	/* ---------- dashboard view + whole-tool Fill window / Full screen (2026-12-12) ----------
	   View bar above the tabs: Dashboard (cards in columns, map beside its charts) when the tool is >= 860px wide, Columns Auto / 1-4,
	   and MESPanel's Fill window / Full screen for the whole tracker. Choice in localStorage mes-iran-war:view = {d, c}. */
	var VKEY = 'mes-iran-war:view', vw = { d: 1, c: 0 };
	try { var vs = JSON.parse(localStorage.getItem(VKEY) || 'null'); if (vs) { vw.d = vs.d ? 1 : 0; vw.c = +vs.c || 0; } } catch (e) {}
	var dbar = document.createElement('div'); dbar.className = 'iw-dbar'; dbar.id = 'iw-dbar';
	dbar.innerHTML = '<span class="iw-dbar__l">' + esc(T('View:')) + '</span>' +
		'<button type="button" class="iw-dbtn" id="iw-dash" aria-pressed="false" title="' + esc(T('Lay the cards out side by side in columns')) + '">&#9638; ' + esc(T('Dashboard')) + '</button>' +
		'<span class="iw-dcols" id="iw-dcols" role="group" aria-label="' + esc(T('Columns')) + '"><span class="iw-dbar__l">' + esc(T('Columns')) + '</span>' +
		[0, 1, 2, 3, 4].map(function (n) { return '<button type="button" class="iw-dbtn" data-c="' + n + '" aria-pressed="false">' + (n ? n : esc(T('Auto'))) + '</button>'; }).join('') + '</span>' +
		'<span class="iw-dsp"></span><span id="iw-dpb"></span>';
	root.insertBefore(dbar, $('iw-tabs'));
	var lastW = 0;
	function relayout(force) {
		var w = root.clientWidth, on = vw.d && w >= 860;
		var was = root.className;
		root.classList.toggle('iw-dash', !!on);
		root.setAttribute('data-cols', vw.c || 'auto');
		$('iw-dash').setAttribute('aria-pressed', vw.d ? 'true' : 'false');
		[].forEach.call($('iw-dcols').querySelectorAll('[data-c]'), function (b) { b.setAttribute('aria-pressed', +b.getAttribute('data-c') === vw.c ? 'true' : 'false'); });
		$('iw-dcols').hidden = !on;
		if (force || was !== root.className || Math.abs(w - lastW) > 30) {
			lastW = w;
			setTimeout(function () { if (map) map.resize(); if (st.tab !== 'map') drawTab(st.tab); else { timeline(); drawTab('map'); } }, 40);
		}
	}
	function saveView() { try { localStorage.setItem(VKEY, JSON.stringify(vw)); } catch (e) {} }
	$('iw-dash').addEventListener('click', function () { vw.d = vw.d ? 0 : 1; saveView(); relayout(true); });
	$('iw-dcols').addEventListener('click', function (e) { var b = e.target.closest('[data-c]'); if (!b) return; vw.c = +b.getAttribute('data-c'); saveView(); relayout(true); });
	if (window.MESPanel) window.MESPanel.add(root, { bar: $('iw-dpb'), step: false, onChange: function () { relayout(true); } });
	if (window.ResizeObserver) { var roT = 0; new ResizeObserver(function () { clearTimeout(roT); roT = setTimeout(function () { relayout(false); }, 120); }).observe(root); }
	relayout(false);

	strip();
	showTab(st.tab);
	load();
	setInterval(function () { if (!document.hidden && !MOCK) load(); }, 600000);
	var rT = 0; window.addEventListener('resize', function () { clearTimeout(rT); rT = setTimeout(function () { if (st.tab !== 'map') drawTab(st.tab); else timeline(); }, 200); });
	window.MESIranDebug = { st: st, select: select, showTab: showTab, get map() { return map; }, get data() { return data; } };
})();
