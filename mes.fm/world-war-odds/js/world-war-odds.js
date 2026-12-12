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

/* MES World War Odds: pure helpers (no DOM, no network). Used by the page (window.MESWW) AND by the aggregator mes.fm/api/world-war.js,
   which requires a byte-identical copy at mes.fm/api/_ww-lib.js (after editing: cp tool_apps_src/world-war-odds/lib.js mes.fm/api/_ww-lib.js).
   Tests: node tool_apps_src/world-war-odds-tests.js.
   Neutral by design: the page shows the prediction markets' own prices. Nothing here is a forecast of ours; the calculator only does the
   arithmetic on numbers the visitor chooses. */
(function (root) {
	'use strict';
	var W = {};

	// ---------- which questions belong on the page ----------
	// Market titles are matched in this order; the first group that matches wins. `skip` leaves out questions that are about deals,
	// elections, talks, membership and the like (they mention NATO or nuclear but are not about fighting).
	W.GROUPS = [
		{ id: 'ww', name: 'World war', re: /\b(world war|ww ?(3|iii)|wwiii|third world war)\b/i },
		{ id: 'nuclear', name: 'Nuclear weapons', re: /\b(nuclear (test|weapon|strike|attack|war|detonation|launch)|nuke\b|nukes\b|atomic bomb)/i },
		{ id: 'nato', name: 'Russia, NATO and Europe', re: /\b(nato|article 5|greenland|denmark)\b|\brussian?\b[^?]*\b(invade|clash|military action|missile|drone impact|attack)|\b(us|u\.s\.|united states) x russia\b/i },
		{ id: 'asia', name: 'China, Taiwan and Asia', re: /\b(taiwan|north korea|south korea)\b|\bchina x (japan|philippines|india|taiwan)\b|\b(us|u\.s\.) x china\b/i },
		{ id: 'mideast', name: 'Iran and the Middle East', re: /\b(iran|israel x turkey)\b/i }
	];
	W.SKIP = /\b(election|elections|nominee|nomination|premier|president of|out as|out before|impeach|deal|agreement|accord|talks|diplomatic|meeting|meet|visit|visits|summit|ceasefire|cease-fire|truce|peace|enrich\w*|uranium|stockpile|reactor|license|npt|iaea|recogni[sz]e|join|joins|leave|leaves|withdraw|dissolve|ambassador|peacekeeping|airspace|leader|regime|tariff|sanction|inflation|oil|hormuz|blockade of iran|iranian blockade|ai\b|chip|bitcoin|recapture|blames?|number of)\b/i;
	// a question we show must also be about force being used
	W.FORCE = /\b(war|invade|invades|invasion|clash|military action|attack|strike|missile|drone impact|nuclear test|nuke|nukes|blockade|blockades|article 5|declare|fighting)\b/i;
	W.groupOf = function (title) {
		var t = String(title || '');
		if (!t || W.SKIP.test(t) && !/\b(world war|ww ?(3|iii)|wwiii)\b/i.test(t)) return null;
		for (var i = 0; i < W.GROUPS.length; i++) if (W.GROUPS[i].re.test(t)) {
			if (W.GROUPS[i].id !== 'ww' && !W.FORCE.test(t)) return null;
			return W.GROUPS[i].id;
		}
		return null;
	};
	W.groupName = function (id) { for (var i = 0; i < W.GROUPS.length; i++) if (W.GROUPS[i].id === id) return W.GROUPS[i].name; return id; };

	// merge market lists (shape of MESSig.parsePolymarket / parseKalshi), keep the ones that belong, drop repeats,
	// group order first, then the most traded first
	W.pick = function (lists) {
		var seen = {}, out = [], order = {};
		W.GROUPS.forEach(function (g, i) { order[g.id] = i; });
		(lists || []).forEach(function (l) { (l || []).forEach(function (m) {
			if (!m || seen[m.id] || !m.outcomes || !m.outcomes.length || !(m.binary || m.dated)) return;
			var g = W.groupOf(m.title + ' ' + (m.sub || ''));
			if (!g) return;
			seen[m.id] = 1; out.push(Object.assign({ grp: g }, m));
		}); });
		var size = function (m) { return m.vol || m.contracts || 0; };
		return out.sort(function (a, b) { return order[a.grp] - order[b.grp] || size(b) - size(a); });
	};

	// the choices a market offers the calculator: a yes / no market = its Yes; a "by date" market = each date (cumulative odds).
	W.choices = function (m) {
		if (!m || !m.outcomes) return [];
		if (m.binary) { var y = m.outcomes.filter(function (o) { return /^yes$/i.test(o.label); })[0]; return y ? [{ label: 'Yes', p: y.p }] : []; }
		return m.outcomes.map(function (o) { return { label: o.label, p: o.p }; });
	};
	// the number shown big on a card: Yes for a yes / no market; for a "by date" market the latest date offered (the longest window)
	W.headline = function (m) {
		var c = W.choices(m); if (!c.length) return null;
		var x = m.binary ? c[0] : m.dated ? c[c.length - 1] : c[0];
		return { label: x.label, p: x.p, i: m.binary ? 0 : m.dated ? c.length - 1 : 0 };
	};

	// ---------- the visitor's own calculator ----------
	// rows = [{p: market %, w: visitor's % "if this happens, how likely it grows into a world war", label}]
	// chain:   chance at least one of them grows into one, IF the questions were unrelated = 1 - (1 - p1 w1)(1 - p2 w2)...
	// highest: the largest single p x w (a floor: overlapping questions can't add up to less than this)
	function r(v, d) { var k = Math.pow(10, d == null ? 2 : d); return Math.round(v * k) / k; }
	function fp(v) { return (v < 0.1 && v > 0 ? r(v, 3) : v < 10 ? r(v, 2) : r(v, 1)) + '%'; }
	W.fp = fp;
	W.combine = function (rows, method) {
		var used = (rows || []).filter(function (x) { return x && isFinite(x.p) && isFinite(x.w) && x.p > 0 && x.w > 0; });
		var steps = [], each = used.map(function (x) {
			var pw = Math.min(100, Math.max(0, x.p)) * Math.min(100, Math.max(0, x.w)) / 100;
			steps.push((x.label ? x.label + ': ' : '') + fp(x.p) + ' × ' + fp(x.w) + ' = ' + fp(pw));
			return pw;
		});
		if (!each.length) return { p: 0, steps: [], n: 0, method: method || 'chain' };
		if (method === 'highest') {
			var hi = Math.max.apply(null, each);
			steps.push('Highest of those = ' + fp(hi));
			return { p: hi, steps: steps, n: each.length, method: 'highest' };
		}
		var none = 1;
		each.forEach(function (v) { none *= 1 - v / 100; });
		steps.push('Chance none of them does = ' + each.map(function (v) { return '(1 − ' + r(v / 100, 4) + ')'; }).join(' × ') + ' = ' + r(none, 4));
		var p = (1 - none) * 100;
		steps.push('Chance at least one does = 1 − ' + r(none, 4) + ' = ' + fp(p));
		return { p: p, steps: steps, n: each.length, method: 'chain' };
	};
	// share link part: "id.choice.w,id.choice.w" (+ "own.p.w" for the visitor's own row)
	W.encode = function (sel) {
		return (sel || []).filter(function (s) { return s && s.id && isFinite(s.w); }).map(function (s) {
			return String(s.id).replace(/[^\w-]/g, '') + '.' + (s.c | 0) + '.' + Math.round(s.w) + (s.id === 'own' ? '.' + r(+s.p || 0, 2) : '');
		}).join(',');
	};
	W.decode = function (str) {
		var out = [];
		String(str || '').split(',').slice(0, 40).forEach(function (part) {
			var a = part.split('.'); if (a.length < 3 || !/^[\w-]{1,60}$/.test(a[0])) return;
			var w = +a[2], c = +a[1]; if (!isFinite(w) || !isFinite(c)) return;
			var s = { id: a[0], c: Math.max(0, Math.min(50, c | 0)), w: Math.max(0, Math.min(100, w)) };
			if (a[0] === 'own') { var p = +(a[3] + (a[4] != null ? '.' + a[4] : '')); s.p = isFinite(p) ? Math.max(0, Math.min(100, p)) : 0; }
			out.push(s);
		});
		return out;
	};

	// ---------- small helpers ----------
	W.money = function (v) { if (!isFinite(v) || !v) return ''; return v >= 1e9 ? '$' + r(v / 1e9, 1) + 'B' : v >= 1e6 ? '$' + r(v / 1e6, 1) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v); };
	W.daysLeft = function (end, now) { var t = Date.parse(end || ''); if (!isFinite(t)) return null; return Math.max(0, Math.ceil((t - (now == null ? Date.now() : now)) / 864e5)); };
	// Kalshi had no world-war, nuclear-use, NATO-Russia or Taiwan questions when this page was built (whole series list checked 2026-12-11)
	W.KALSHI_CHECKED = '2026-12-11';

	if (typeof module !== 'undefined' && module.exports) module.exports = W;
	else root.MESWW = W;
})(this);

/* MES World War Odds (mes.fm/world-war-odds). Data: /api/world-war (Polymarket, keyless). Local previews (127.0.0.1 / localhost) and ?mock=1
   read mes.fm/world-war-odds/data/sample.json (node mes.fm/api/world-war.js --write). The calculator is the visitor's own arithmetic:
   settings in localStorage mes-world-war-odds:v1, links ?c=<MESWW.encode>&m=chain|highest. Neutral wording only. */
(function () {
	'use strict';
	var W = window.MESWW, S = window.MESSig, root = document.getElementById('ww');
	if (!W || !S || !root) return;
	var $ = function (id) { return document.getElementById(id); };
	var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
	var qs = new URLSearchParams(location.search), MOCK = qs.get('mock') === '1' || /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
	var KEY = 'mes-world-war-odds:v1';
	var st = { sel: {}, method: 'chain', own: { on: false, p: 1, w: 50 }, grp: 'all', sort: 'grp', q: '' };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || 'null'); if (sv && typeof sv === 'object') { st.sel = sv.sel || {}; st.method = sv.method === 'highest' ? 'highest' : 'chain'; if (sv.own) st.own = sv.own; } } catch (e) {}
	if (qs.get('c')) {
		st.sel = {}; st.own.on = false;
		W.decode(qs.get('c')).forEach(function (s) { if (s.id === 'own') st.own = { on: true, p: s.p, w: s.w }; else st.sel[s.id] = { c: s.c, w: s.w }; });
		if (qs.get('m') === 'highest') st.method = 'highest';
		try { history.replaceState(null, '', location.pathname); } catch (e) {}
	}
	function save() { try { localStorage.setItem(KEY, JSON.stringify({ sel: st.sel, method: st.method, own: st.own })); } catch (e) {} }

	var M = [];
	function pct(p) { return p == null ? '—' : (p < 1 && p > 0 ? (Math.round(p * 10) / 10) : Math.round(p)) + '%'; }
	function dshort(s) { var t = Date.parse(s || ''); return isFinite(t) ? new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : ''; }
	function bar(p) { return '<span class="ww-bar" aria-hidden="true"><i style="width:' + Math.max(0.6, Math.min(100, p || 0)) + '%"></i></span>'; }

	// ---------- summary strip: the most traded question of each topic ----------
	function strip() {
		var out = [];
		W.GROUPS.forEach(function (g) {
			var m = M.filter(function (x) { return x.grp === g.id; })[0]; if (!m) return;
			var h = W.headline(m);
			out.push('<button type="button" class="ww-tile" data-grp="' + g.id + '"><span class="ww-tile__l">' + esc(g.name) + '</span><span class="ww-tile__v">' + pct(h.p) + '</span><span class="ww-tile__s">' + esc(m.title.replace(/\?$/, '')) + (m.binary ? '' : ' (' + esc(h.label) + ')') + '</span></button>');
		});
		$('ww-strip').innerHTML = out.join('');
	}
	// ---------- topic chips + the list ----------
	function chips() {
		var c = { all: M.length }; M.forEach(function (m) { c[m.grp] = (c[m.grp] || 0) + 1; });
		$('ww-chips').innerHTML = [['all', 'All']].concat(W.GROUPS.filter(function (g) { return c[g.id]; }).map(function (g) { return [g.id, g.name]; })).map(function (x) {
			return '<button type="button" class="ww-chip" data-grp="' + x[0] + '" aria-pressed="' + (st.grp === x[0]) + '">' + esc(x[1]) + ' <small>' + (c[x[0]] || 0) + '</small></button>';
		}).join('');
	}
	function card(m) {
		var h = W.headline(m), dl = W.daysLeft(m.end), vol = W.money(m.vol);
		var rows = m.binary ? '' : '<ul class="ww-dates">' + W.choices(m).map(function (o) { return '<li><span>' + esc(o.label) + '</span>' + bar(o.p) + '<b>' + pct(o.p) + '</b></li>'; }).join('') + '</ul>';
		var picked = !!st.sel[m.id];
		return '<article class="ww-card"><a class="ww-ct" href="' + esc(m.url) + '" target="_blank" rel="noopener">' + esc(m.title) + '</a>' +
			(m.binary ? '<div class="ww-big"><b>' + pct(h.p) + '</b> <span>Yes</span>' + bar(h.p) + '</div>' : rows) +
			'<div class="ww-meta">' + esc(m.src) + (vol ? ' · ' + vol + ' traded' : '') + (dl != null ? ' · ' + (dl ? 'ends in ' + dl + ' day' + (dl === 1 ? '' : 's') : 'ends today') : '') + '</div>' +
			'<label class="ww-use"><input type="checkbox" data-use="' + esc(m.id) + '"' + (picked ? ' checked' : '') + '> Use in my calculator</label></article>';
	}
	function list() {
		var q = st.q.toLowerCase().trim(), L = M.filter(function (m) { return (st.grp === 'all' || m.grp === st.grp) && (!q || m.title.toLowerCase().indexOf(q) >= 0); });
		var hp = function (m) { var h = W.headline(m); return h ? h.p : 0; };
		if (st.sort === 'vol') L.sort(function (a, b) { return (b.vol || 0) - (a.vol || 0); });
		else if (st.sort === 'p') L.sort(function (a, b) { return hp(b) - hp(a); });
		else if (st.sort === 'end') L.sort(function (a, b) { return (Date.parse(a.end) || 9e15) - (Date.parse(b.end) || 9e15); });
		if (!L.length) { $('ww-list').innerHTML = '<p class="tu-note">' + (M.length ? 'No question matches.' : 'No questions came back from Polymarket just now.') + '</p>'; return; }
		var html = '';
		if (st.sort === 'grp') W.GROUPS.forEach(function (g) { var x = L.filter(function (m) { return m.grp === g.id; }); if (x.length) html += '<h3 class="ww-gh">' + esc(g.name) + '</h3><div class="ww-grid">' + x.map(card).join('') + '</div>'; });
		else html = '<div class="ww-grid">' + L.map(card).join('') + '</div>';
		$('ww-list').innerHTML = html;
	}
	// ---------- the visitor's calculator ----------
	function calcRows() {
		var used = M.filter(function (m) { return st.sel[m.id]; });
		if (!used.length) { $('ww-crows').innerHTML = '<p class="tu-note ww-empty">Tick &ldquo;Use in my calculator&rdquo; on any question above to add it here.</p>'; return; }
		$('ww-crows').innerHTML = used.map(function (m) {
			var s = st.sel[m.id], ch = W.choices(m), c = Math.min(s.c | 0, ch.length - 1);
			var pick = ch.length > 1 ? '<select class="tu-input ww-csel" data-c="' + esc(m.id) + '" aria-label="Which date">' + ch.map(function (o, i) { return '<option value="' + i + '"' + (i === c ? ' selected' : '') + '>' + esc(o.label) + ' · ' + pct(o.p) + '</option>'; }).join('') + '</select>' : '<span class="ww-cp">' + pct(ch[0] && ch[0].p) + '</span>';
			return '<div class="ww-crow"><div class="ww-cname">' + esc(m.title) + ' ' + pick + '</div>' +
				'<label class="ww-cw">If it happens, grows into a world war: <input type="range" min="0" max="100" step="1" value="' + s.w + '" data-w="' + esc(m.id) + '" aria-label="Chance it grows into a world war, in your view"> <output>' + s.w + '%</output></label>' +
				'<button type="button" class="ww-x" data-rm="' + esc(m.id) + '" aria-label="Remove">✕</button></div>';
		}).join('');
	}
	function rowsForCalc() {
		var rows = [];
		M.forEach(function (m) {
			var s = st.sel[m.id]; if (!s) return;
			var ch = W.choices(m), c = Math.min(s.c | 0, ch.length - 1); if (!ch[c]) return;
			rows.push({ p: ch[c].p, w: s.w, label: m.title.replace(/\?$/, '') + (m.binary ? '' : ' (' + ch[c].label + ')') });
		});
		if (st.own.on) rows.push({ p: +st.own.p || 0, w: +st.own.w || 0, label: 'Your own number' });
		return rows;
	}
	function result() {
		var r = W.combine(rowsForCalc(), st.method);
		$('ww-res').innerHTML = r.n ? '<span class="ww-rl">Your own estimate</span><b class="ww-rv">' + W.fp(r.p) + '</b><span class="ww-rs">from ' + r.n + ' number' + (r.n === 1 ? '' : 's') + ' you chose</span>' : '<span class="ww-rl">Your own estimate</span><b class="ww-rv">—</b><span class="ww-rs">tick some questions above, or add your own number</span>';
		$('ww-steps').innerHTML = r.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
		$('ww-mnote').textContent = st.method === 'chain'
			? 'At least one: this treats the questions as unrelated. Many of them overlap (a Taiwan invasion and a US–China clash could be the same event), so this can count the same risk twice and come out higher than you mean.'
			: 'Only the biggest one: uses the largest single number. If the questions overlap a lot, the true combined figure is near this one.';
		Array.prototype.forEach.call($('ww-meth').children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === st.method)); });
		$('ww-own-on').checked = !!st.own.on; $('ww-own-p').value = st.own.p; $('ww-own-w').value = st.own.w;
	}
	function calc() { calcRows(); result(); }

	// ---------- Doomsday Clock chart (own small SVG, step line) ----------
	function doom() {
		var L0 = S.DOOMSDAY_LATEST, ds = S.doomsdayStats();
		$('ww-dnow').innerHTML = '<b class="ww-dv">' + esc(S.clockText(L0.seconds)) + '</b> to midnight, set ' + esc(dshort(L0.announced)) + '. Closest ever: ' + esc(S.clockText(ds.closest[1])) + ' (' + ds.closest[0] + '); farthest: ' + esc(S.clockText(ds.farthest[1])) + ' (' + ds.farthest[0] + ').';
		var box = $('ww-dchart'), w = Math.max(280, box.clientWidth || 600), h = 200, pl = 34, pr = 8, pt = 10, pb = 22;
		var x0 = 1947, x1 = new Date().getFullYear() + 1, X = function (y) { return pl + (y - x0) / (x1 - x0) * (w - pl - pr); }, Y = function (m) { return pt + (1 - m / 18) * (h - pt - pb); };
		var d = S.DOOMSDAY, path = '', area = '';
		d.forEach(function (s, i) { var xa = X(s[0]), xb = X(i + 1 < d.length ? d[i + 1][0] : x1), y = Y(s[1] / 60); path += (i ? 'L' : 'M') + xa.toFixed(1) + ' ' + y.toFixed(1) + 'L' + xb.toFixed(1) + ' ' + y.toFixed(1); });
		area = path + 'L' + X(x1).toFixed(1) + ' ' + Y(0) + 'L' + X(x0).toFixed(1) + ' ' + Y(0) + 'Z';
		var g = '';
		[0, 3, 6, 9, 12, 15, 18].forEach(function (m) { g += '<line x1="' + pl + '" x2="' + (w - pr) + '" y1="' + Y(m) + '" y2="' + Y(m) + '" class="ww-gl"/><text x="' + (pl - 4) + '" y="' + (Y(m) + 4) + '" text-anchor="end" class="ww-ax">' + m + '</text>'; });
		[1950, 1970, 1990, 2010].concat([x1 - 1]).forEach(function (y) { g += '<text x="' + X(y) + '" y="' + (h - 6) + '" text-anchor="middle" class="ww-ax">' + y + '</text>'; });
		box.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" role="img" aria-label="Doomsday Clock, minutes to midnight, 1947 to today">' + g + '<path d="' + area + '" class="ww-da"/><path d="' + path + '" class="ww-dl"/><text x="' + (pl + 4) + '" y="' + (pt + 10) + '" class="ww-ax">minutes to midnight (lower = closer)</text></svg>';
	}
	function costs() {
		$('ww-costs').innerHTML = '<ul class="ww-costs">' + S.WAR_COSTS.slice().reverse().map(function (c) {
			return '<li><b>$' + c[1] + ' billion</b> <span class="ww-cd">' + esc(dshort(c[0])) + '</span><br><span>' + esc(c[2]) + ': ' + esc(c[3]) + '</span> <a href="' + esc(c[4]) + '" rel="noopener" target="_blank">Source</a></li>';
		}).join('') + '</ul>';
	}

	function all() { strip(); chips(); list(); calc(); }
	// ---------- events ----------
	root.addEventListener('click', function (e) {
		var t = e.target.closest('[data-grp]'); if (t) { st.grp = t.getAttribute('data-grp'); chips(); list(); if (t.classList.contains('ww-tile')) $('ww-list').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
		t = e.target.closest('[data-rm]'); if (t) { delete st.sel[t.getAttribute('data-rm')]; save(); calc(); list(); return; }
		t = e.target.closest('#ww-meth button'); if (t) { st.method = t.getAttribute('data-v'); save(); result(); return; }
		if (e.target.closest('#ww-clear')) { st.sel = {}; st.own.on = false; save(); calc(); list(); return; }
		if (e.target.closest('#ww-share')) {
			var sel = Object.keys(st.sel).map(function (id) { return { id: id, c: st.sel[id].c, w: st.sel[id].w }; });
			if (st.own.on) sel.push({ id: 'own', c: 0, w: st.own.w, p: st.own.p });
			var url = location.origin + location.pathname + '?c=' + W.encode(sel) + (st.method === 'highest' ? '&m=highest' : '');
			var b = e.target.closest('#ww-share'), done = function () { b.textContent = '✓ Link copied'; setTimeout(function () { b.innerHTML = '&#128279; Copy a link to my numbers'; }, 1800); };
			if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { prompt('Copy this link', url); }); else prompt('Copy this link', url);
		}
	});
	root.addEventListener('change', function (e) {
		var t = e.target;
		if (t.hasAttribute('data-use')) {
			var id = t.getAttribute('data-use');
			if (t.checked) { var m = M.filter(function (x) { return x.id === id; })[0], h = W.headline(m); st.sel[id] = { c: h ? h.i : 0, w: 20 }; } else delete st.sel[id];
			save(); calc(); return;
		}
		if (t.hasAttribute('data-c')) { st.sel[t.getAttribute('data-c')].c = +t.value; save(); result(); return; }
		if (t.id === 'ww-sort') { st.sort = t.value; list(); return; }
		if (t.id === 'ww-own-on') { st.own.on = t.checked; save(); result(); }
	});
	root.addEventListener('input', function (e) {
		var t = e.target;
		if (t.hasAttribute('data-w')) { st.sel[t.getAttribute('data-w')].w = +t.value; t.nextElementSibling.textContent = t.value + '%'; save(); result(); return; }
		if (t.id === 'ww-q') { st.q = t.value; list(); return; }
		if (t.id === 'ww-own-p' || t.id === 'ww-own-w') {
			var v = Math.max(0, Math.min(100, parseFloat(String(t.value).replace(',', '.')) || 0));
			st.own[t.id === 'ww-own-p' ? 'p' : 'w'] = v; if (!st.own.on) { st.own.on = true; $('ww-own-on').checked = true; }
			save(); var r = W.combine(rowsForCalc(), st.method); $('ww-steps').innerHTML = r.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join(''); $('ww-res').querySelector('.ww-rv').textContent = r.n ? W.fp(r.p) : '—';
		}
	});
	var rz; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(doom, 150); });
	if (window.ResizeObserver) new ResizeObserver(function () { clearTimeout(rz); rz = setTimeout(doom, 100); }).observe($('ww-dchart'));

	$('ww-kchk').textContent = dshort(W.KALSHI_CHECKED);
	doom(); costs(); calc();
	fetch(MOCK ? '/world-war-odds/data/sample.json' : '/api/world-war').then(function (r) { if (!r.ok && r.status !== 502) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
		var p = j.sources && j.sources.poly;
		M = p && p.ok ? p.data : [];
		// drop picks whose market is gone (closed or renamed)
		Object.keys(st.sel).forEach(function (id) { if (!M.some(function (m) { return m.id === id; })) delete st.sel[id]; });
		all();
		$('ww-upd').textContent = (p && p.ok ? 'Polymarket prices as of ' + new Date(j.generated).toLocaleString() + (MOCK ? ' (sample data)' : '') + '.' : 'Polymarket did not answer just now: ' + (p && p.error || 'no answer') + '.');
	}).catch(function (e) { all(); $('ww-list').innerHTML = '<p class="tu-note">Could not load the markets (' + esc(e.message) + '). Try again in a minute.</p>'; });
	window.MESWWDebug = { state: function () { return st; }, markets: function () { return M; } };
})();
