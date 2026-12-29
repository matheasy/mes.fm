/* MES Watch -- mes.fm/watch. Pure helpers (node-testable): what a pasted link is (uses MESYA.parseLink from the YouTube Audio Analyzer),
   how the page plays it, the queue / saved / history lists, resume points and share links. */
(function (root) {
	"use strict";
	var W = {}, Y = root.MESYA || (typeof require === "function" ? require("../youtube-audio/lib.js") : null);
	W.MAX_HIST = 300; W.MAX_LIST = 500;

	/* how a link plays: yt = YouTube IFrame API, hls = 3Speak stream in our own <video>, odysee = Odysee file in our own <video>,
	   file = a direct media file, bitchute = BitChute's mp4 in our own <video>, embed = the site's own player (no speed / resume), open = can only be opened on the site */
	W.mode = function (it) {
		if (!it) return "open";
		if (it.k === "youtube") return "yt";
		if (it.k === "3speak") return "hls";
		if (it.k === "odysee") return it.id ? "odysee" : "open";
		if (it.k === "direct") return "file";
		if (it.k === "local") return "local";   // a video / sound file from this computer, in our own <video>
		if (it.k === "vimeo" && it.id && it.e) return "vimeo";   // Vimeo's player + its player.js API (speed, time)
		if (it.k === "bitchute" && it.id && !W.noBC[it.key]) return "bitchute";   // own <video> from BitChute's file (falls back to its embed)
		if (it.k === "x" && it.id && !W.noX[it.key]) return "xvid";   // own <video> from the post's video.twimg.com mp4 (falls back to X's embed)
		if (it.e) return "embed";
		return "open";
	};
	W.noX = {};    // X posts with no playable video file this session: use X's own embed
	W.noBC = {};   // BitChute videos whose file could not be found / played this session: use BitChute's own player
	W.canSpeed = function (it) { var m = W.mode(it); return m === "yt" || m === "hls" || m === "odysee" || m === "file" || m === "local" || m === "bitchute" || m === "xvid" || m === "vimeo"; };
	/* X: pick the mp4 for this screen from /api/x-media's variants (sorted by bitrate): the smallest one at least as wide
	   as the player in device pixels, capped at 1280 px wide unless the player is bigger than that (1080p files are ~10 Mbit/s) */
	W.xPick = function (variants, px) {
		var v = (variants || []).filter(function (x) { return x && x.url; });
		if (!v.length) return "";
		var need = Math.max(320, Math.min(px || 1280, 1920));
		for (var i = 0; i < v.length; i++) if (v[i].w && v[i].w >= need * 0.9) return v[i].url;
		return v[v.length - 1].url;
	};
	/* quality: the versions of a video [{w, h, br, ...}] as a list, best first, one per number of lines (the short side: an upright 720 x 1280 is 720p too) */
	W.qLines = function (w, h) { return Math.min(+w || 0, +h || 0) || +h || +w || 0; };
	W.qList = function (vs) {
		var by = {}; (vs || []).forEach(function (v) { var p = v && W.qLines(v.w, v.h); if (p && (!by[p] || (v.br || 0) > (by[p].br || 0))) by[p] = v; });
		return Object.keys(by).map(Number).sort(function (a, b) { return b - a; }).map(function (p) { var o = {}; for (var k in by[p]) o[k] = by[p][k]; o.p = p; return o; });
	};
	/* the version for a chosen number of lines: that one, else the next smaller, else the smallest. Nothing chosen = null (automatic) */
	W.qPick = function (list, p) { if (!p || !list || !list.length) return null; return list.filter(function (q) { return q.p <= p; })[0] || list[list.length - 1]; };
	W.vmSpeed = function (r) { return Math.max(0.5, Math.min(2, r)); };   // Vimeo's player: 0.5x to 2x
	W.SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];
	W.ytMax = 2;   // YouTube's embed offers up to 2x; raised on ready if getAvailablePlaybackRates() offers more
	W.ytSpeed = function (r) { return Math.max(0.25, Math.min(W.ytMax, r)); };
	W.SPEED_MAX = 16;   // our own <video> (browsers allow up to 16x; Chrome mutes the sound above 4x)

	/* one link -> item {k, id, u (link to open), e (embed url), s (start s), key, t (title), th (thumbnail)} or {err} */
	W.item = function (text) {
		var L = Y.parseLink(text);
		if (!L.ok) return { err: L.reason };
		try { if (!/\./.test(new URL(L.watch).hostname)) return { err: "That is not a web link." }; } catch (e) { return { err: "That is not a web link." }; }
		var it = { k: L.kind, id: L.id || null, u: W.keepTrack ? L.watch : W.clean(L.watch), e: L.embed || null, s: L.start || 0, t: "", th: "" };
		if (L.kind === "direct") { it.id = L.watch; it.t = L.file || "Media file"; }
		it.key = W.key(it);
		if (it.k === "youtube") it.th = "https://i.ytimg.com/vi/" + it.id + "/mqdefault.jpg";
		return it;
	};
	/* tracking codes the sites add to shared links (who shared it, from which app): dropped unless W.keepTrack is set.
	   Only known names are removed, so a signed file link keeps everything it needs. */
	W.keepTrack = false;
	var TRACK = /^(utm_[a-z_]+|si|fbclid|gclid|gbraid|wbraid|dclid|msclkid|igshid|igsh|mc_cid|mc_eid|yclid|twclid|ttclid|_hsenc|_hsmi|mkt_tok|ref_src|ref_url|share_id|feature|pp|ab_channel|embeds_referring_euri|embeds_referring_origin|source_ve_path)$/i;
	var TRACK_HOST = { "x.com": /^(s|t)$/, "twitter.com": /^(s|t)$/, "odysee.com": /^(r|src)$/, "rumble.com": /^(pub|e9s|mref|mc)$/, "bitchute.com": /^(list|randomize)$/, "3speak.tv": /^(ref)$/ };
	W.clean = function (u) {
		var x; try { x = new URL(u); } catch (e) { return u; }
		var host = x.hostname.replace(/^(www|m|mobile)\./, ""), extra = TRACK_HOST[host], ks = [];
		x.searchParams.forEach(function (v, k) { if (TRACK.test(k) || (extra && extra.test(k))) ks.push(k); });
		if (!ks.length) return u;
		ks.forEach(function (k) { x.searchParams.delete(k); });
		return x.toString().replace(/\?(#|$)/, "$1");
	};
	W.key = function (it) { return it.k + ":" + (it.id || it.u); };
	/* text with any number of links (lines, spaces, commas) -> {items, errors}; duplicates dropped */
	W.parseMany = function (text) {
		var parts = String(text || "").split(/[\s,]+/).filter(function (x) { return /[./]/.test(x) || /^@[A-Za-z0-9._-]{3,30}$/.test(x); }), seen = {}, items = [], errors = [], lists = [];
		var chans = [];
		parts.forEach(function (p) {
			var ch = W.channelRef(p); if (ch) { if (chans.indexOf(ch) < 0) chans.push(ch); return; }
			var pl = W.playlistId(p);
			if (pl && lists.indexOf(pl) < 0) lists.push(pl);
			if (pl && !/[?&]v=|youtu\.be\/[\w-]{6}/.test(p)) return;   // a playlist page: its videos come from YouTube later
			var it = W.item(p); if (it.err) { errors.push({ text: p, reason: it.err }); return; } if (seen[it.key]) return; seen[it.key] = 1; items.push(it);
		});
		return { items: items, errors: errors, playlists: lists, channels: chans };
	};
	/* a YouTube channel in a link or as @handle -> the key /api/yt-latest takes ("@name" or "UC..."), else "" */
	W.channelRef = function (text) {
		var t = String(text || "").trim(), m;
		if ((m = /^@([A-Za-z0-9._-]{3,30})$/.exec(t))) return "@" + m[1];
		if (!/^(https?:\/\/)?([\w-]+\.)?youtube\.com\//i.test(t)) return "";
		if ((m = /youtube\.com\/@([A-Za-z0-9._-]{3,30})(?:[\/?#]|$)/i.exec(t))) return "@" + m[1];
		if ((m = /youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})(?:[\/?#]|$)/i.exec(t))) return m[1];
		return "";
	};
	/* YouTube playlist id in a link (list=PL..., OLAK..., UU...), or "" (radio mixes RD... are endless, so left out) */
	W.playlistId = function (text) {
		var t = String(text || ""); if (!/^(https?:\/\/)?([\w-]+\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)\//i.test(t)) return "";
		var m = /[?&#]list=([A-Za-z0-9_-]{10,64})/.exec(t);
		if (!m || /^RD/.test(m[1])) return "";
		return m[1];
	};
	/* ---------- YouTube Data API answers (signed in with Google: the person's own playlists) ---------- */
	/* a playlistItems entry -> a list item (pv = private: YouTube never plays those on other sites; ul = unlisted), or null for a deleted video */
	W.ytFromApi = function (pi) {
		if (!pi) return null;
		var sn = pi.snippet || {}, vid = (pi.contentDetails && pi.contentDetails.videoId) || (sn.resourceId && sn.resourceId.videoId) || "";
		if (!/^[\w-]{11}$/.test(vid)) return null;
		var ps = (pi.status && pi.status.privacyStatus) || "", title = String(sn.title || "");
		if (title === "Deleted video" || ps === "privacyStatusUnspecified") return null;
		var it = W.item("https://www.youtube.com/watch?v=" + vid); if (it.err) return null;
		if (title && title !== "Private video") it.t = title.slice(0, 200);
		var th = sn.thumbnails && (sn.thumbnails.medium || sn.thumbnails.high || sn.thumbnails["default"]);
		if (th && /^https:\/\//.test(th.url || "")) it.th = th.url;
		if (ps === "private" || title === "Private video") it.pv = 1; else if (ps === "unlisted") it.ul = 1;
		return it;
	};
	/* a playlists answer -> [{id, name, n, privacy, th}] */
	W.ytListsFromApi = function (j) {
		return ((j && j.items) || []).map(function (p) {
			var sn = p.snippet || {}, th = sn.thumbnails && (sn.thumbnails.medium || sn.thumbnails["default"]);
			return { id: p.id, name: String(sn.title || "Playlist").slice(0, 80), n: (p.contentDetails && p.contentDetails.itemCount) || 0, privacy: (p.status && p.status.privacyStatus) || "", th: (th && th.url) || "" };
		}).filter(function (p) { return /^[A-Za-z0-9_-]{10,64}$/.test(p.id || ""); });
	};
	/* a Google API error answer -> a plain sentence */
	W.ytApiError = function (status, j) {
		var e = (j && j.error) || {}, r = ((e.errors && e.errors[0]) || {}).reason || (e.details && e.details[0] && e.details[0].reason) || e.status || "";
		if (status === 401) return "Google asks you to sign in again.";
		if (/accessNotConfigured|SERVICE_DISABLED/i.test(r) || /has not been used|is disabled/i.test(e.message || "")) return "YouTube's API is not switched on for mes.fm yet.";
		if (/quota/i.test(r)) return "YouTube's daily limit for mes.fm is used up. Try again tomorrow.";
		if (/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(r)) return "Google did not give access to your YouTube account. Sign in again and tick the YouTube box.";
		if (/playlistNotFound|notFound/i.test(r)) return "YouTube could not find that playlist.";
		if (/youtubeSignupRequired|channelNotFound/i.test(r)) return "This Google account has no YouTube channel yet.";
		return "YouTube did not answer" + (status ? " (" + status + ")" : "") + ".";
	};
	/* ---------- my own named lists ---------- */
	W.newList = function (name, items, now) { return { id: "l" + (now || Date.now()).toString(36) + Math.floor(Math.random() * 1e4).toString(36), name: String(name || "My list").slice(0, 80), items: (items || []).slice(0, W.MAX_LIST) }; };
	W.findList = function (lists, id) { for (var i = 0; i < lists.length; i++) if (lists[i].id === id) return lists[i]; return null; };
	/* zoom: clamp scale 1..4 and keep the picture covering the box (no empty edges while zoomed in) */
	W.clampZoom = function (z, w, h) {
		var k = Math.max(1, Math.min(4, +z.k || 1)), mx = (k - 1) * w / 2, my = (k - 1) * h / 2;
		return { k: k, x: Math.max(-mx, Math.min(mx, +z.x || 0)), y: Math.max(-my, Math.min(my, +z.y || 0)) };
	};
	/* scale that makes a 16:9 picture fill a w x h box (crops the sides or top / bottom) */
	W.fillZoom = function (w, h, ar) { ar = ar || 16 / 9; if (!w || !h) return 1; var box = w / h; return Math.round(Math.max(box / ar, ar / box) * 100) / 100; };
	/* ---------- files from this computer ---------- */
	// a file is known by its name, size and date, so the same file dropped again later finds its resume point
	W.MEDIA_EXT = /\.(mp4|m4v|mov|webm|mkv|ogv|ogg|mp3|m4a|aac|wav|flac|opus|oga|3gp|avi|wmv|flv|mpg|mpeg|ts|m2ts)$/i;
	W.isMediaFile = function (name, type) { return /^(video|audio)\//.test(type || "") || W.MEDIA_EXT.test(name || ""); };
	W.localItem = function (f) {
		var it = { k: "local", id: String(f.name) + "|" + (f.size || 0) + "|" + (f.lastModified || 0), u: "", e: null, s: 0, t: String(f.name || "Video file"), th: "", sz: f.size || 0 };
		it.key = W.key(it); return it;
	};
	W.isLocal = function (it) { return !!it && it.k === "local"; };
	W.size = function (b) { b = +b || 0; return b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : b >= 1e6 ? Math.round(b / 1e6) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB"; };
	W.siteName = function (it) { if (it && it.k === "local") return "On this computer"; return (Y.SITES && Y.SITES[it.k]) || "Video"; };
	W.label = function (it) { if (it.t) return it.t; if (it.k === "youtube") return "YouTube video " + it.id; if (it.id) return W.siteName(it) + ": " + it.id; try { var u = new URL(it.u); return W.siteName(it) + " link: " + u.hostname.replace(/^www\./, "") + (u.pathname.length > 1 ? u.pathname.slice(0, 40) : ""); } catch (e) { return it.u; } };

	/* ---------- lists (plain arrays of items, newest / first wins) ---------- */
	W.add = function (list, items, atFront) {
		var keys = {}; list.forEach(function (x) { keys[x.key] = 1; });
		var fresh = items.filter(function (x) { if (keys[x.key]) return false; keys[x.key] = 1; return true; });
		var out = atFront ? fresh.concat(list) : list.concat(fresh);
		return out.slice(0, W.MAX_LIST);
	};
	/* "Play next" (2026-12-09): put items right after the one playing (curKey), moving any already in the list there; the playing one stays put */
	W.addNext = function (list, items, curKey) {
		var keys = {}, fresh = items.filter(function (x) { if (!x || x.key === curKey || keys[x.key]) return false; keys[x.key] = 1; return true; });
		var rest = list.filter(function (x) { return !keys[x.key]; }), at = curKey ? W.indexOf(rest, curKey) + 1 : 0;
		return rest.slice(0, at).concat(fresh, rest.slice(at)).slice(0, W.MAX_LIST);
	};
	/* the keys between two picked rows (Shift-click), in the order shown */
	W.rangeKeys = function (keys, a, b) { var i = keys.indexOf(a), j = keys.indexOf(b); if (i < 0 || j < 0) return b ? [b] : []; return keys.slice(Math.min(i, j), Math.max(i, j) + 1); };
	W.remove = function (list, key) { return list.filter(function (x) { return x.key !== key; }); };
	W.move = function (list, from, to) {
		var a = list.slice(); if (from < 0 || from >= a.length) return a;
		to = Math.max(0, Math.min(a.length - 1, to)); var x = a.splice(from, 1)[0]; a.splice(to, 0, x); return a;
	};
	W.indexOf = function (list, key) { for (var i = 0; i < list.length; i++) if (list[i].key === key) return i; return -1; };

	/* ---------- history + resume ---------- */
	W.touch = function (hist, it, pos, dur, now) {
		var h = W.remove(hist, it.key), rec = {}; for (var k in it) rec[k] = it[k];
		rec.pos = Math.max(0, +pos || 0); rec.dur = Math.max(0, +dur || 0); rec.at = now || Date.now();
		if (W.done(rec)) rec.pos = rec.dur;
		h.unshift(rec); return h.slice(0, W.MAX_HIST);
	};
	W.done = function (r) { return r.dur > 0 && (r.dur - r.pos < Math.max(15, r.dur * 0.04)); };
	/* where to start: the link's own ?t= wins, else the saved spot (only when it is worth it), else 0 */
	W.resumeAt = function (it, rec) {
		if (it.s) return it.s;
		if (!rec || !rec.pos || rec.pos < 20 || W.done(rec)) return 0;
		return Math.floor(rec.pos - 3);
	};
	W.pct = function (r) { return r && r.dur ? Math.max(0, Math.min(100, r.pos / r.dur * 100)) : 0; };

	/* ---------- share links ---------- */
	W.shareUrl = function (base, items, at, name) {
		var u = items.filter(function (x) { return x.k !== "local" && x.u; }).map(function (x) { return x.u; });
		var q = u.length === 1 && !name ? "v=" + encodeURIComponent(u[0]) + (at ? "&t=" + Math.floor(at) : "") : "l=" + u.map(encodeURIComponent).join("|");
		return base + "?" + q + (name ? "&n=" + encodeURIComponent(String(name).slice(0, 80)) : "");
	};
	/* query string -> {links: [...], t} */
	W.fromQuery = function (search) {
		var q = new URLSearchParams(String(search || "").replace(/^\?/, "")), links = [];
		if (q.get("v")) links.push(q.get("v"));
		if (q.get("l")) q.get("l").split("|").forEach(function (x) { if (x) links.push(x); });
		return { links: links, t: Math.max(0, parseInt(q.get("t") || "0", 10) || 0), name: (q.get("n") || "").slice(0, 80) };
	};
	/* the same video at a time: the site's own link with ?t= where the site has one */
	W.atTime = function (it, t) {
		t = Math.floor(t || 0);
		if (it.k === "youtube") return "https://www.youtube.com/watch?v=" + it.id + (t ? "&t=" + t + "s" : "");
		return it.u;
	};
	W.fmt = function (s) {
		s = Math.max(0, Math.floor(+s || 0)); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
		return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (x < 10 ? "0" : "") + x;
	};
	W.ago = function (ms, now) {
		var d = Math.max(0, ((now || Date.now()) - ms) / 1000);
		if (d < 60) return "just now"; if (d < 3600) return Math.floor(d / 60) + " min ago"; if (d < 86400) return Math.floor(d / 3600) + " h ago";
		var n = Math.floor(d / 86400); return n === 1 ? "yesterday" : n + " days ago";
	};
	/* ---------- sync (own cloud file) + Hive backup ---------- */
	// what is shared between devices: the lists, not per-device settings (speed, zoom, ticks) or the playing position in Up next
	var IT = ["k", "id", "u", "e", "s", "t", "th", "key"];
	function slim(it, extra) { var o = {}; IT.concat(extra || []).forEach(function (f) { if (it[f] != null && it[f] !== "") o[f] = it[f]; }); return o; }
	function web(L) { return (L || []).filter(function (x) { return x && x.k !== "local"; }); }
	W.snap = function (S, withHist) {
		var o = { v: 1, q: web(S.q).map(function (x) { return slim(x); }), saved: web(S.saved).map(function (x) { return slim(x); }),
			lists: (S.lists || []).map(function (l) { var r = { id: l.id, name: l.name, items: web(l.items).map(function (x) { return slim(x); }) }; if (l.src) r.src = l.src; return r; }),
			chans: (S.chans || []).map(function (c) { return { k: c.k, n: c.n || "" }; }) };
		if (withHist) o.hist = web(S.hist).map(function (x) { return slim(x, ["pos", "dur", "at"]); });
		return o;
	};
	W.snapCount = function (d) { d = d || {}; var n = (d.q || []).length + (d.saved || []).length + (d.chans || []).length; (d.lists || []).forEach(function (l) { n += (l.items || []).length; }); return n; };
	function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
	function idx(list, kf) { var m = {}; (list || []).forEach(function (x) { m[kf(x)] = x; }); return m; }
	// three-way merge of a keyed list: an item deleted on one side stays deleted, new items from both sides are kept,
	// the other side's order wins and this side's new items are put back after the item they followed here
	W.merge3List = function (base, mine, theirs, kf, pick) {
		base = base || []; mine = mine || []; theirs = theirs || [];
		if (same(mine, base)) return theirs.slice(); if (same(theirs, base)) return mine.slice();
		var b = idx(base, kf), m = idx(mine, kf), t = idx(theirs, kf), out = [], seen = {};
		theirs.forEach(function (x) { var k = kf(x); if (b[k] && !m[k]) return; out.push(m[k] && pick ? pick(m[k], x, b[k]) : m[k] || x); seen[k] = 1; });
		var prev = null;
		mine.forEach(function (x) {
			var k = kf(x);
			if (!seen[k] && !(b[k] && !t[k])) {
				var at = 0; if (prev != null) { for (var i = 0; i < out.length; i++) if (kf(out[i]) === prev) { at = i + 1; break; } }
				out.splice(at, 0, x); seen[k] = 1;
			}
			if (seen[k]) prev = k;
		});
		return out;
	};
	function itemPick(m, t) { var o = {}; for (var f in t) o[f] = t[f]; for (var g in m) if (m[g] != null && m[g] !== "") o[g] = m[g]; return o; }
	function key(x) { return x.key; }
	W.merge3 = function (base, mine, theirs) {
		base = base || {}; mine = mine || {}; theirs = theirs || {};
		var out = { v: 1 };
		out.q = W.merge3List(base.q, mine.q, theirs.q, key, itemPick);
		out.saved = W.merge3List(base.saved, mine.saved, theirs.saved, key, itemPick);
		out.chans = W.merge3List(base.chans, mine.chans, theirs.chans, function (c) { return c.k; }, function (m, t) { return { k: m.k, n: m.n || t.n || "" }; });
		var bl = idx(base.lists, function (l) { return l.id; });
		out.lists = W.merge3List(base.lists, mine.lists, theirs.lists, function (l) { return l.id; }, function (m, t, b) {
			var r = { id: m.id, name: b && m.name !== b.name ? m.name : t.name, items: W.merge3List(b ? b.items : [], m.items, t.items, key, itemPick) };
			if (m.src || t.src) r.src = m.src || t.src; return r;
		});
		if (mine.hist || theirs.hist) {
			var bh = idx(base.hist, key), mh = idx(mine.hist, key), th = idx(theirs.hist, key), h = [], ks = {};
			(mine.hist || []).concat(theirs.hist || []).forEach(function (x) { ks[x.key] = 1; });
			Object.keys(ks).forEach(function (k) {
				var a = mh[k], c = th[k], b0 = bh[k];
				if (b0 && (!a || !c)) { var left = a || c; if (!left || (left.at || 0) <= (b0.at || 0)) return; }   // removed on one side, untouched on the other
				h.push(!a ? c : !c ? a : (a.at || 0) >= (c.at || 0) ? a : c);
			});
			h.sort(function (x, y) { return (y.at || 0) - (x.at || 0); });
			out.hist = h.slice(0, W.MAX_HIST);
		}
		void bl; return out;
	};
	// a Hive backup loaded with "Add to mine": everything new is added, nothing of mine is removed
	W.mergeAdd = function (mine, other) {
		var r = W.merge3({ q: [], saved: [], lists: [], chans: [] }, mine, other), added = W.snapCount(r) - W.snapCount(mine);
		r.hist = mine.hist; return { data: r, added: Math.max(0, added) };
	};
	/* ---------- what goes into the cloud file / Hive backup (chosen per device) ----------
	   sel = {q, saved, chans, hist: false = left out; off: {listId: 1} = playlists left out}; anything not named is included */
	var PARTS = ["q", "saved", "chans", "hist"];
	W.selOn = function (sel, part) { return !sel || sel[part] !== false; };
	W.listOn = function (sel, id) { return !(sel && sel.off && sel.off[id]); };
	W.partial = function (sel) { return !!sel && (PARTS.some(function (p) { return sel[p] === false; }) || Object.keys(sel.off || {}).length > 0); };
	/* the snapshot with the left-out parts removed (a Hive backup); part: 1 marks it as not everything */
	W.pick = function (snap, sel) {
		if (!W.partial(sel)) return snap;
		var o = { v: snap.v || 1, part: 1 };
		PARTS.forEach(function (p) { if (snap[p] && W.selOn(sel, p)) o[p] = snap[p]; });
		o.lists = (snap.lists || []).filter(function (l) { return W.listOn(sel, l.id); });
		return o;
	};
	/* target with its left-out parts taken from source instead (missing in source = dropped): sync merges only what is chosen,
	   so the other device's copy of a left-out list is never touched, and this device's copy is never replaced */
	W.mask = function (target, source, sel) {
		if (!W.partial(sel)) return target;
		source = source || {}; var o = {}; for (var k in target) o[k] = target[k]; delete o.part;
		PARTS.forEach(function (p) { if (!W.selOn(sel, p)) { if (source[p]) o[p] = source[p]; else delete o[p]; } });
		var src = idx(source.lists, function (l) { return l.id; }), out = [], seen = {};
		(target.lists || []).forEach(function (l) { if (W.listOn(sel, l.id)) out.push(l); else if (src[l.id]) { out.push(src[l.id]); } seen[l.id] = 1; });
		(source.lists || []).forEach(function (l) { if (!seen[l.id] && !W.listOn(sel, l.id)) out.push(l); });
		o.lists = out; return o;
	};
	/* "Replace" with a backup that is only part of everything: what it doesn't carry stays as it is here */
	W.replaceWith = function (mine, backup) {
		var o = {}; for (var k in mine) o[k] = mine[k];
		["q", "saved", "chans"].forEach(function (p) { if (backup[p]) o[p] = backup[p]; });
		var have = idx(backup.lists, function (l) { return l.id; });
		o.lists = (backup.lists || []).concat(backup.part ? (mine.lists || []).filter(function (l) { return !have[l.id]; }) : []);
		return o;
	};
	W.fileText = function (data, dev) { return JSON.stringify({ app: "mes-watch", v: 1, saved: new Date().toISOString(), dev: dev || "", data: data }); };
	W.readFile = function (text) {
		if (!text || !String(text).trim()) return null;
		var j = JSON.parse(text);
		if (j && j.app === "mes-watch" && j.data) return j.data;
		if (j && (j.q || j.saved || j.lists)) return j;
		throw new Error("That file is not a MES Watch file.");
	};
	/* 3Speak's embed API gives the uploaded FILE name as the title for newer uploads ("CahlenLee_20261118_PlasmaMachineBasics.mp4");
	   the real title is the Hive post's. isFileName = a title that is just a file name. */
	W.isFileName = function (t) { return !t || /\.(mp4|m4v|mov|mkv|webm|avi|wmv|flv|mpe?g|3gp|ts|m3u8)$/i.test(String(t).trim()); };

	/* captions: SRT or WebVTT text -> [{s, e, t}] (seconds; t keeps line breaks, tags removed), sorted */
	W.parseSubs = function (text) {
		var out = [], blocks = String(text || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
		function sec(x) { var m = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/.exec(x); if (!m) return NaN; return (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) + (+(m[4] + "00").slice(0, 3)) / 1000; }
		blocks.forEach(function (b) {
			var lines = b.split("\n"), i = 0;
			while (i < lines.length && lines[i].indexOf("-->") < 0) i++;
			if (i >= lines.length) return;
			var p = lines[i].split("-->"), s = sec(p[0]), e = sec(p[1] || "");
			var t = lines.slice(i + 1).join("\n").replace(/<[^>]*>/g, "").replace(/\{\\[^}]*\}/g, "").trim();
			if (isFinite(s) && isFinite(e) && e > s && t) out.push({ s: s, e: e, t: t });
		});
		return out.sort(function (a, b) { return a.s - b.s; });
	};
	// the caption showing at time x (cues are short and sorted: binary search, then step back for overlaps)
	W.cueAt = function (cues, x) {
		var lo = 0, hi = cues.length - 1;
		while (lo <= hi) { var m = (lo + hi) >> 1; if (cues[m].s <= x) lo = m + 1; else hi = m - 1; }
		for (var k = hi, out = []; k >= 0 && k > hi - 4; k--) if (x >= cues[k].s && x < cues[k].e) out.unshift(cues[k].t);
		return out.join("\n");
	};
	/* where the caption box sits: y = % from the top of the picture to the box's centre (8..92), x = % from the left (10..90).
	   Presets: bottom 86, middle 50, top 12. */
	W.CAP_Y = { top: 12, middle: 50, bottom: 86 };
	/* the time-left pill: a saved place {x, y} = % of the free room (0 = left / top edge, 100 = right / bottom), or null = its corner */
	W.pillPlace = function (p) {
		if (!p || typeof p !== 'object' || !isFinite(p.x) || !isFinite(p.y) || p.x === null || p.y === null) return null;
		return { x: Math.max(0, Math.min(100, +p.x)), y: Math.max(0, Math.min(100, +p.y)) };
	};
	/* may our buttons on the picture go away now? on = there is a picture a tap can wake them on, still = ms since the last touch,
	   busy = dragging, zooming, or the mouse on the bar. A menu that is open counts as a touch */
	W.CALM = 3000;
	W.calm = function (o) { return !!(o.on && o.playing && !o.busy && o.still >= W.CALM); };
	W.pillPct = function (left, top, roomW, roomH) {
		var f = function (v, r) { return r > 0 ? Math.round(Math.max(0, Math.min(100, v / r * 100)) * 10) / 10 : 0; };
		return { x: f(left, roomW), y: f(top, roomH) };
	};
	W.capPlace = function (c) {
		c = c || {}; var y = +c.y, x = +c.x;
		return { y: isFinite(y) ? Math.max(8, Math.min(92, y)) : 86, x: isFinite(x) ? Math.max(10, Math.min(90, x)) : 50, sz: /^(s|m|l|xl)$/.test(c.sz) ? c.sz : "m" };
	};
	W.capName = function (y) { var k = Object.keys(W.CAP_Y).filter(function (n) { return Math.abs(W.CAP_Y[n] - y) < 1.5; })[0]; return k || "custom"; };

	root.MESWatch = W;
	if (typeof module !== "undefined" && module.exports) module.exports = W;
})(typeof window !== "undefined" ? window : globalThis);
