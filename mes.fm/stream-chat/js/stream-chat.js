/* MES Stream Chat: shared, pure helpers (MESChat). Served to the page AND required by mes.fm/api/yt-chat.js as
   mes.fm/api/_stream-chat-lib.js, a byte-identical copy: after editing run
     cp tool_apps_src/stream-chat/lib.js mes.fm/api/_stream-chat-lib.js
   (the tests check). Tests: node tool_apps_src/stream-chat-tests.js

   One message shape for every platform:
     { id, p: 'yt'|'tw'|'od', name, color, avatar, parts: [{t: text} | {img, alt}],
       kind: 'chat'|'super'|'sticker'|'member'|'gift'|'bits'|'sub'|'raid'|'tip'|'info',
       amount: '$5.00' | '100 bits' | '25 LBC' | '', note: '', mod, owner, member, ts } */
(function (root) {
	'use strict';
	var C = {};

	C.PLATFORMS = {
		yt: { name: 'YouTube', color: '#ff0033' },
		tw: { name: 'Twitch', color: '#9146ff' },
		od: { name: 'Odysee', color: '#e50054' },
		rm: { name: 'Rumble', color: '#85c742' },
		ts: { name: '3Speak', color: '#e32933' },
		bc: { name: 'BitChute', color: '#ef4136' }
	};
	C.PAID = { super: 1, sticker: 1, member: 1, gift: 1, bits: 1, sub: 1, tip: 1 };
	C.isPaid = function (m) { return !!(m && C.PAID[m.kind]); };

	/* ---------- inputs ---------- */
	/* A YouTube source: @handle, a UC... channel id, or a video address / id. */
	C.ytSource = function (s) {
		s = String(s || '').trim();
		if (!s) return null;
		var m = s.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
		if (m) return { v: m[1] };
		m = s.match(/youtube\.com\/(@[A-Za-z0-9._-]{3,30})/); if (m) return { ch: m[1] };
		m = s.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})/); if (m) return { ch: m[1] };
		if (/^@[A-Za-z0-9._-]{3,30}$/.test(s)) return { ch: s };
		if (/^UC[A-Za-z0-9_-]{22}$/.test(s)) return { ch: s };
		if (/^[A-Za-z0-9_-]{11}$/.test(s)) return { v: s };
		if (/^[A-Za-z0-9._-]{3,30}$/.test(s)) return { ch: '@' + s };
		return null;
	};
	C.twChannel = function (s) {
		s = String(s || '').trim().replace(/^#/, '').replace(/^https?:\/\/(www\.|m\.)?twitch\.tv\/(popout\/)?/i, '').replace(/[\/?#].*$/, '').toLowerCase();
		return /^[a-z0-9_]{3,25}$/.test(s) ? s : null;
	};
	/* Odysee channel: @name or @name:claim (also an odysee.com link). */
	C.odChannel = function (s) {
		s = String(s || '').trim().replace(/^https?:\/\/odysee\.com\/(\$\/popout\/)?/i, '').replace(/^lbry:\/\//, '');
		var m = s.match(/^(@[^\/:#?\s]{1,64})(?:[:#]([0-9a-f]{1,40}))?/i);
		return m ? m[1] + (m[2] ? ':' + m[2].toLowerCase() : '') : null;
	};
	C.list = function (s) { return String(s || '').split(/[,\n]+/).map(function (x) { return x.trim(); }).filter(Boolean); };

	/* ---------- YouTube ---------- */
	function runsText(r) {
		if (!r) return '';
		if (r.simpleText != null) return r.simpleText;
		if (r.content != null) return r.content;
		return (r.runs || []).map(function (x) { return x.text != null ? x.text : (x.emoji ? (x.emoji.shortcuts || [''])[0] : ''); }).join('');
	}
	function runsParts(r) {
		if (!r) return [];
		if (r.simpleText != null) return [{ t: r.simpleText }];
		if (r.content != null) return [{ t: r.content }];
		var out = [];
		(r.runs || []).forEach(function (x) {
			if (x.text != null) out.push({ t: x.text });
			else if (x.emoji) {
				var th = (x.emoji.image && x.emoji.image.thumbnails) || [], alt = (x.emoji.shortcuts || [])[0] || x.emoji.emojiId || '';
				if (x.emoji.isCustomEmoji && th.length) out.push({ img: th[th.length - 1].url, alt: alt });
				else out.push({ t: x.emoji.emojiId && !/^UC/.test(x.emoji.emojiId) ? x.emoji.emojiId : alt });
			}
		});
		return out;
	}
	function thumb(o) { var t = o && o.thumbnails; return t && t.length ? t[0].url : ''; }
	function argb(n) { if (typeof n !== 'number') return ''; var h = (n >>> 0).toString(16); while (h.length < 8) h = '0' + h; return '#' + h.slice(2); }
	function ytBadges(r, m) {
		(r.authorBadges || []).forEach(function (b) {
			var x = b.liveChatAuthorBadgeRenderer || {}, ic = x.icon && x.icon.iconType;
			if (ic === 'OWNER') m.owner = true; else if (ic === 'MODERATOR') m.mod = true; else if (x.customThumbnail) m.member = true;
		});
	}
	C.ytItem = function (item) {
		if (!item) return null;
		var k = Object.keys(item)[0], r = item[k] || {}, m;
		var base = function (kind) {
			var o = { id: 'yt:' + (r.id || Math.random()), p: 'yt', name: runsText(r.authorName).trim(), avatar: thumb(r.authorPhoto) || '', parts: runsParts(r.message), kind: kind, amount: '', note: '', ts: r.timestampUsec ? Math.round(+r.timestampUsec / 1000) : Date.now() };
			if (r.authorExternalChannelId) o.uid = 'yt:' + r.authorExternalChannelId;
			ytBadges(r, o); return o;
		};
		switch (k) {
			case 'liveChatTextMessageRenderer': return base('chat');
			case 'liveChatPaidMessageRenderer':
				m = base('super'); m.amount = runsText(r.purchaseAmountText); m.color = argb(r.bodyBackgroundColor); return m;
			case 'liveChatPaidStickerRenderer':
				m = base('sticker'); m.amount = runsText(r.purchaseAmountText); m.color = argb(r.backgroundColor);
				var st = r.sticker && r.sticker.thumbnails; if (st && st.length) m.parts = [{ img: st[st.length - 1].url, alt: (r.sticker.accessibility && r.sticker.accessibility.accessibilityData && r.sticker.accessibility.accessibilityData.label) || 'Super Sticker' }];
				return m;
			case 'liveChatMembershipItemRenderer':
				m = base('member'); m.note = runsText(r.headerPrimaryText) || runsText(r.headerSubtext) || 'New member'; return m;
			case 'liveChatSponsorshipsGiftPurchaseAnnouncementRenderer':
				var h = (r.header && r.header.liveChatSponsorshipsHeaderRenderer) || {};
				m = { id: 'yt:' + (r.id || Math.random()), p: 'yt', name: runsText(h.authorName).trim(), avatar: thumb(h.authorPhoto), parts: [], kind: 'gift', amount: '', note: runsText(h.primaryText) || 'Gifted memberships', ts: r.timestampUsec ? Math.round(+r.timestampUsec / 1000) : Date.now() };
				return m;
			case 'giftMessageViewModel':
				return { id: 'yt:' + (r.id || Math.random()), p: 'yt', name: runsText(r.authorName).trim(), avatar: '', parts: [], kind: 'gift', amount: '', note: runsText(r.text), ts: Date.now() };
			default: return null;
		}
	};
	/* actions from ytInitialData / get_live_chat -> { msgs, removed: [ids] } */
	C.ytActions = function (actions) {
		var msgs = [], removed = [], removedUsers = [];
		(actions || []).forEach(function (a) {
			var byA = a.markChatItemsByAuthorAsDeletedAction || a.removeChatItemByAuthorAction;
			if (byA && byA.externalChannelId) { removedUsers.push('yt:' + byA.externalChannelId); return; }
			if (a.addChatItemAction) { var m = C.ytItem(a.addChatItemAction.item); if (m && (m.parts.length || m.note || m.amount)) msgs.push(m); }
			else if (a.removeChatItemAction) removed.push('yt:' + a.removeChatItemAction.targetItemId);
			else if (a.markChatItemAsDeletedAction) removed.push('yt:' + a.markChatItemAsDeletedAction.targetItemId);
		});
		return { msgs: msgs, removed: removed, removedUsers: removedUsers };
	};
	/* the live chat page (HTML) -> {cont, key, ver, title, actions} */
	C.ytChatPage = function (html) {
		html = String(html || '');
		var m = html.match(/(?:window\["ytInitialData"\]|var ytInitialData)\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
		if (!m) return null;
		var d; try { d = JSON.parse(m[1]); } catch (e) { return null; }
		var lcr = d && d.contents && d.contents.liveChatRenderer;
		if (!lcr) return null;
		var key = (html.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1] || '', ver = (html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/) || [])[1] || '';
		return { cont: C.ytCont(lcr.continuations), key: key, ver: ver, actions: lcr.actions || [] };
	};
	C.ytCont = function (conts) {
		var c = (conts || [])[0]; if (!c) return null;
		var v = c[Object.keys(c)[0]] || {};
		return v.continuation ? { c: v.continuation, wait: v.timeoutMs || 5000 } : null;
	};
	/* a channel's /live page -> { v, live, upcoming, title } */
	C.ytLivePage = function (html) {
		html = String(html || '');
		var v = (html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})"/) || [])[1] ||
			(html.match(/<meta property="og:url" content="https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})"/) || [])[1] ||
			(html.match(/"videoDetails":\{"videoId":"([A-Za-z0-9_-]{11})"/) || [])[1];
		if (!v) return { v: null };
		var title = (html.match(/<meta name="title" content="([^"]*)"/) || [])[1] || '';
		return { v: v, live: /"isLiveNow":true/.test(html), upcoming: /"isUpcoming":true/.test(html) && !/"isLiveNow":true/.test(html), title: C.unescapeHtml(title) };
	};
	/* a channel's public Atom feed -> newest video ids (live and scheduled streams are listed there too) */
	C.ytFeedIds = function (xml, n) {
		var out = [], re = /<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/g, m;
		while ((m = re.exec(String(xml || ''))) && out.length < (n || 3)) out.push(m[1]);
		return out;
	};
	C.unescapeHtml = function (s) { return String(s).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>'); };

	/* ---------- Twitch (anonymous IRC) ---------- */
	function unTag(s) { return String(s || '').replace(/\\s/g, ' ').replace(/\\:/g, ';').replace(/\\\\/g, '\\').replace(/\\r/g, '').replace(/\\n/g, ''); }
	C.ircLine = function (line) {
		var o = { tags: {}, prefix: '', cmd: '', params: [] }, i = 0;
		if (line[0] === '@') { var sp = line.indexOf(' '); line.slice(1, sp).split(';').forEach(function (kv) { var e = kv.indexOf('='); o.tags[e < 0 ? kv : kv.slice(0, e)] = e < 0 ? '' : unTag(kv.slice(e + 1)); }); line = line.slice(sp + 1); }
		if (line[0] === ':') { i = line.indexOf(' '); o.prefix = line.slice(1, i); line = line.slice(i + 1); }
		var t = line.indexOf(' :'), head = t < 0 ? line : line.slice(0, t);
		o.params = head.split(' ').filter(Boolean); o.cmd = o.params.shift() || '';
		if (t >= 0) o.params.push(line.slice(t + 2));
		return o;
	};
	/* emotes tag "25:0-4,12-16/1902:6-10" -> parts */
	C.twParts = function (text, emotes) {
		var list = [];
		String(emotes || '').split('/').forEach(function (e) {
			var c = e.indexOf(':'); if (c < 0) return;
			var id = e.slice(0, c);
			e.slice(c + 1).split(',').forEach(function (r) { var ab = r.split('-'); list.push({ a: +ab[0], b: +ab[1], id: id }); });
		});
		list.sort(function (x, y) { return x.a - y.a; });
		var chars = Array.from(text), out = [], pos = 0;
		list.forEach(function (e) {
			if (e.a < pos || e.b >= chars.length) return;
			if (e.a > pos) out.push({ t: chars.slice(pos, e.a).join('') });
			out.push({ img: 'https://static-cdn.jtvnw.net/emoticons/v2/' + e.id + '/default/dark/1.0', alt: chars.slice(e.a, e.b + 1).join('') });
			pos = e.b + 1;
		});
		if (pos < chars.length) out.push({ t: chars.slice(pos).join('') });
		return out;
	};
	/* one IRC line -> { msg } | { removed: id } | { clear: true } | null */
	C.twLine = function (line) {
		var o = C.ircLine(line), g = o.tags, name = g['display-name'] || (o.prefix.split('!')[0] || '');
		var badges = g.badges || '', base = function (kind, text) {
			var text2 = text || '', act = /^\u0001ACTION (.*)\u0001$/.exec(text2); if (act) text2 = act[1];
			return { id: 'tw:' + (g.id || Math.random()), p: 'tw', name: name, color: g.color || '', avatar: '', parts: text2 ? C.twParts(text2, g.emotes) : [], kind: kind, amount: '', note: '',
				uid: g['user-id'] ? 'tw:' + g['user-id'] : 'tw:' + String(name).toLowerCase(),
				mod: /(^|,)(moderator)\//.test(badges), owner: /(^|,)broadcaster\//.test(badges), member: /(^|,)(subscriber|founder)\//.test(badges), first: g['first-msg'] === '1', ts: +g['tmi-sent-ts'] || Date.now() };
		};
		if (o.cmd === 'PRIVMSG') {
			var m = base(g.bits ? 'bits' : 'chat', o.params[1]);
			if (g.bits) m.amount = g.bits + (g.bits === '1' ? ' bit' : ' bits');
			return { msg: m };
		}
		if (o.cmd === 'USERNOTICE') {
			var id = g['msg-id'] || '', k = /^(sub|resub)$/.test(id) ? 'sub' : /gift/.test(id) ? 'gift' : id === 'raid' ? 'raid' : 'info';
			var u = base(k, o.params[1] || ''); u.note = g['system-msg'] || id;
			return { msg: u };
		}
		if (o.cmd === 'CLEARMSG') return { removed: 'tw:' + g['target-msg-id'] };
		if (o.cmd === 'CLEARCHAT' && o.params.length < 2) return { clear: true };
		// a ban or timeout: CLEARCHAT #channel :login (tag target-user-id) -> drop everything that person said
		if (o.cmd === 'CLEARCHAT') return { removedUser: g['target-user-id'] ? 'tw:' + g['target-user-id'] : 'tw:' + String(o.params[1]).toLowerCase() };
		return null;
	};

	/* ---------- Odysee ---------- */
	/* which stream's chat to read, from is_live's data -> its claim or null. Odysee's ActiveClaim is just the newest stream whose date has passed,
	   so a postponed one that never happened stays "active" for months and hides the next one (2026-12-23). */
	C.odPick = function (d, now) {
		d = d || {};
		var H = 3600000, real = function (x) { return x && /^[0-9a-f]{40}$/.test(x.ClaimID || ''); }, at = function (x) { return Date.parse(x.ReleaseTime) || 0; };
		var act = real(d.ActiveClaim) ? d.ActiveClaim : null, fresh = act && now - at(act) < 48 * H;
		var next = (d.FutureClaims || []).filter(real).sort(function (a, b) { return at(a) - at(b); })[0] || null;
		if (d.Live) return next && !fresh && at(next) - now < 3 * H ? next : act || next; // started a little before its scheduled time
		return next && !(fresh && now - at(act) < 6 * H) ? next : fresh ? act : null;
	};
	C.odComment = function (c) {
		if (!c || !c.comment_id) return null;
		var amt = +c.support_amount || 0;
		return { id: 'od:' + c.comment_id, p: 'od', uid: c.channel_id ? 'od:' + c.channel_id : '', name: c.channel_name || 'Anonymous', avatar: '', parts: [{ t: String(c.comment || '') }],
			kind: amt > 0 ? 'tip' : 'chat', amount: amt > 0 ? (c.is_fiat ? '$' + amt.toFixed(2) : C.lbc(amt)) : '', note: '', ts: c.timestamp ? c.timestamp * 1000 : Date.now() };
	};
	C.lbc = function (n) { return (n >= 100 ? Math.round(n) : +n.toFixed(2)) + ' LBC'; };
	/* websocket message text -> { msg } | { removed } | { viewers } | null */
	C.odSocket = function (txt) {
		var d; try { d = JSON.parse(txt); } catch (e) { return null; }
		if (!d || !d.type) return null;
		if (d.type === 'delta' && d.data && d.data.comment) { var m = C.odComment(d.data.comment); return m ? { msg: m } : null; }
		if (d.type === 'removed' && d.data && d.data.comment) return { removed: 'od:' + d.data.comment.comment_id };
		if (d.type === 'viewers' && d.data) return { viewers: d.data.connected };
		return null;
	};

	/* ---------- Rumble ---------- */
	/* a chat popup link (rumble.com/chat/popup/450179158), a Studio link with the number, or the number itself */
	C.rmChat = function (s) {
		s = String(s || '').trim();
		var m = s.match(/(?:chat\/popup\/|chat\/api\/chat\/|\/video\/)(\d{5,14})/) || s.match(/^(\d{5,14})$/);
		return m ? m[1] : '';
	};
	/* one Server-Sent Event object from web7.rumble.com/chat/api/chat/<id>/stream -> { msgs, removed } */
	C.rmEvent = function (ev, users) {
		var out = { msgs: [], removed: [] }; users = users || {};
		if (!ev || !ev.data) return out;
		(ev.data.users || []).forEach(function (u) { if (u && u.id != null) users[u.id] = u; });
		if (ev.type === 'delete_messages') { (ev.data.message_ids || []).forEach(function (id) { out.removed.push('rm:' + id); }); return out; }
		if (ev.type !== 'init' && ev.type !== 'messages') return out;
		(ev.data.messages || []).forEach(function (x) {
			if (!x || x.id == null) return;
			var u = users[x.user_id] || {}, rant = x.rant && +x.rant.price_cents > 0 ? x.rant : null;
			var img = u['image.1'] || '';
			out.msgs.push({ id: 'rm:' + x.id, p: 'rm', uid: x.user_id != null ? 'rm:' + x.user_id : '', name: u.username || 'Rumble user', avatar: /^https:\/\//.test(img) ? img : '',
				parts: [{ t: String(x.text || '') }], kind: rant ? 'tip' : 'chat', amount: rant ? '$' + (rant.price_cents / 100).toFixed(2) : '',
				note: rant ? 'Rant' : '', ts: x.time ? Date.parse(x.time) || Date.now() : Date.now() });
		});
		return out;
	};
	/* the text of an SSE stream -> its JSON events */
	C.sseEvents = function (txt) {
		var out = [];
		String(txt || '').split(/\r?\n\r?\n/).forEach(function (block) {
			var data = block.split(/\r?\n/).filter(function (l) { return l.indexOf('data:') === 0; }).map(function (l) { return l.slice(5).replace(/^ /, ''); }).join('\n');
			if (!/^\s*\{/.test(data)) return;
			try { out.push(JSON.parse(data)); } catch (e) {}
		});
		return out;
	};

	/* ---------- BitChute ---------- */
	/* a BitChute video link (bitchute.com/video/<id>/, /embed/<id>/) or the id itself */
	C.bcVideo = function (s) {
		s = String(s || '').trim();
		var m = s.match(/bitchute\.com\/(?:video|embed)\/([A-Za-z0-9_-]{6,20})/) || s.match(/^([A-Za-z0-9_-]{8,20})$/);
		return m ? m[1] : '';
	};
	/* a "message" event of chat001.bitchute.com (socket.io): {id, timestamp, amount, profile_id, display_name, content, avatar, type} */
	C.bcMsg = function (x) {
		if (!x || x.content == null) return null;
		var amt = +x.amount || 0, img = String(x.avatar || '');
		return { id: 'bc:' + (x.id != null ? x.id : (x.profile_id || '') + ':' + (x.timestamp || Date.now())), p: 'bc', uid: x.profile_id ? 'bc:' + x.profile_id : '',
			name: String(x.display_name || 'BitChute user'), avatar: /^https:\/\//.test(img) && !/blank-profile/.test(img) ? img : '',
			parts: [{ t: String(x.content) }], kind: amt > 0 ? 'tip' : 'chat', amount: amt > 0 ? amt + ' tokens' : '', note: amt > 0 ? 'Chatbomb' : '',
			ts: x.timestamp ? (typeof x.timestamp === 'number' ? (x.timestamp < 1e12 ? x.timestamp * 1000 : x.timestamp) : Date.parse(x.timestamp) || Date.now()) : Date.now() };
	};

	/* ---------- 3Speak ---------- */
	/* the OBS chat link 3Speak gives (3speak.tv/obs/chat?key=...) or just the key */
	C.tsKey = function (s) {
		s = String(s || '').trim();
		var m = s.match(/[?&]key=([A-Za-z0-9._~-]{6,120})/) || s.match(/^([A-Za-z0-9._~-]{6,120})$/);
		return m ? m[1] : '';
	};
	/* a LiveKit data packet on the "chat" topic: {type:"chat", identity, name, text, timestamp} */
	C.tsMsg = function (d) {
		if (!d || d.type !== 'chat' || !d.text) return null;
		var who = String(d.identity || '').replace(/~watch$/, ''), name = String(d.name && d.name !== d.identity ? d.name : who).replace(/~watch$/, '');
		var ok = /^[a-z0-9][a-z0-9.-]{1,15}$/.test(who) && who.indexOf('guest-') !== 0;
		return { id: 'ts:' + who + '-' + (d.timestamp || Date.now()), p: 'ts', uid: who ? 'ts:' + who : '', name: name || 'Guest', avatar: ok ? 'https://3speak.tv/img/u/' + who + '/avatar/small' : '',
			parts: [{ t: String(d.text) }], kind: 'chat', amount: '', note: '', ts: +d.timestamp || Date.now() };
	};

	/* ---------- feed helpers ---------- */
	/* who wrote it: the platform's user id when it gives one, else platform + lower-case name (used for "hide everything from this person") */
	C.who = function (m) { return m.uid || (m.p + ':' + String(m.name || '').toLowerCase()); };
	C.plain = function (m) { return (m.parts || []).map(function (p) { return p.t != null ? p.t : (p.alt || ''); }).join(''); };
	/* keep the newest n, drop duplicate ids */
	C.Feed = function (max) {
		this.max = max || 300; this.items = []; this.seen = {};
	};
	C.Feed.prototype.add = function (m) {
		if (!m || this.seen[m.id]) return false;
		this.seen[m.id] = 1; this.items.push(m);
		if (this.items.length > this.max) { var x = this.items.shift(); delete this.seen[x.id]; }
		return true;
	};
	C.Feed.prototype.remove = function (id) {
		for (var i = 0; i < this.items.length; i++) if (this.items[i].id === id) { this.items.splice(i, 1); return true; }
		return false;
	};
	/* totals of paid messages, per currency text, e.g. {"$": 15, "CA$": 5, "bits": 300} */
	C.totals = function (items) {
		var t = {};
		items.forEach(function (m) {
			if (!m.amount) return;
			var a = String(m.amount).replace(/ /g, ' ').trim(), mm = a.match(/^([^\d.,-]*)\s*([\d.,]+)\s*([^\d.,]*)$/);
			if (!mm) return;
			var unit = (mm[1] || mm[3] || '').trim() || '?', n = parseFloat(mm[2].replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
			if (!isFinite(n)) return;
			if (/^bits?$/.test(unit)) unit = 'bits';
			t[unit] = Math.round(((t[unit] || 0) + n) * 100) / 100;
		});
		return t;
	};

	/* "time ago" text for a message time (ms); now defaults to Date.now(). Under 10 s = "now". */
	C.ago = function (ts, now) {
		var s = Math.max(0, Math.floor(((now == null ? Date.now() : now) - (+ts || 0)) / 1000));
		if (s < 10) return 'now';
		if (s < 60) return s + 's ago';
		var m = Math.floor(s / 60); if (m < 60) return m + 'm ago';
		var h = Math.floor(m / 60); if (h < 24) return h + 'h ' + (m % 60 ? (m % 60) + 'm ' : '') + 'ago';
		return Math.floor(h / 24) + 'd ago';
	};
	/* which messages an alert (sound, desktop notice, on-screen pop) is for: what = all | paid | first | off.
	   first = the person's first message seen this session (or a Twitch first-ever message). */
	C.wants = function (m, what, first) {
		if (!m || !what || what === 'off') return false;
		if (what === 'paid') return C.isPaid(m);
		if (what === 'first') return !!first || C.isPaid(m);
		return true;
	};

	if (typeof module !== 'undefined' && module.exports) module.exports = C;
	else root.MESChat = C;
})(this);

/* MES Stream Chat: type a message and send it to YouTube live chat from the page / OBS dock (2026-11-18, YouTube only for now).
   Sign in with Google (Google Identity Services token client, scope youtube.force-ssl: the scope YouTube asks for to post chat
   messages), then liveChatMessages.insert (50 quota units a message; the free 10,000 a day = about 200 messages) on every chosen
   live stream the chat is reading. The live chat id comes from videos.list liveStreamingDetails.activeLiveChatId (1 unit, cached).
   The token stays in this browser only (localStorage mes-stream-chat:yt, about one hour, then one click again); nothing goes
   through mes.fm. Client id = the same Google OAuth client as MES Watch / Copy Text (project mes-copy-text).
   Twitch / Odysee / Rumble / 3Speak: not yet (Twitch would need its own sign-in; the others have no way to post from another site).
   window.SCSend(api) is called by app.js with {root, el, add, live: () => [{v, label, title}], mode, mock}. */
(function () {
	'use strict';
	window.SCSend = function (api) {
		var root = api.root, el = api.el;
		var CLIENT = window.MES_STREAMCHAT_YT || '604980806442-dlqf3ur1qohoe67sc5i70qu4is9sfva9.apps.googleusercontent.com';
		var SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl', TK = 'mes-stream-chat:yt', PK = 'mes-stream-chat:send';
		var BASE = 'https://www.googleapis.com/youtube/v3/', MAX = 200;
		var mock = !!api.mock, gisP = null, chatIds = {}, busy = false;
		var P = { open: true, to: 'all' };
		try { var sv = JSON.parse(localStorage.getItem(PK) || 'null'); if (sv) { if ('open' in sv) P.open = !!sv.open; if (sv.to) P.to = sv.to; } } catch (e) {}
		function saveP() { try { localStorage.setItem(PK, JSON.stringify(P)); } catch (e) {} }
		function tok(v) {
			try {
				if (v === undefined) return JSON.parse(localStorage.getItem(TK) || 'null');
				if (v === null) localStorage.removeItem(TK); else localStorage.setItem(TK, JSON.stringify(v));
			} catch (e) { return null; }
		}
		function live() { var t = tok(); return t && t.a && t.e > Date.now() + 30000 ? t : null; }

		/* ---------- Google sign-in ---------- */
		function gis() {
			if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
			return gisP || (gisP = new Promise(function (res, rej) {
				var s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
				s.onload = function () { res(); };
				s.onerror = function () { gisP = null; rej(new Error("Google's sign-in script did not load (a blocker may have stopped it).")); };
				document.head.appendChild(s);
			}));
		}
		/* a valid token; with ask, opens Google's window (must start inside a click) */
		function ready(ask, pick) {
			if (mock) { if (!tok()) tok({ a: 'mock', e: Date.now() + 3600e3, name: 'MES (test)' }); return Promise.resolve('mock'); }
			var t = live(); if (t && !pick) return Promise.resolve(t.a);
			if (!ask) return Promise.reject(Object.assign(new Error('Sign in with Google again to send (Google asks once an hour).'), { relog: true }));
			return gis().then(function () {
				return new Promise(function (res, rej) {
					var old = tok();
					var c = google.accounts.oauth2.initTokenClient({ client_id: CLIENT, scope: SCOPE,
						callback: function (j) {
							if (j.error || !j.access_token) return rej(new Error(j.error_description || j.error || 'Google sign-in failed.'));
							if (google.accounts.oauth2.hasGrantedAllScopes && !google.accounts.oauth2.hasGrantedAllScopes(j, SCOPE)) return rej(new Error('Google did not give access to your YouTube account. Sign in again and tick the YouTube box.'));
							tok({ a: j.access_token, e: Date.now() + (+j.expires_in || 3600) * 1000, name: (old && !pick && old.name) || '' }); res(j.access_token);
						},
						error_callback: function (e) {
							// closing Google's window yourself is not an error worth a message (it used to stay at the bottom until a reload)
							if (e && e.type === 'popup_failed_to_open') rej(new Error("The browser blocked Google's window: allow pop-ups for mes.fm."));
							else rej(Object.assign(new Error(''), { quiet: true }));
						} });
					c.requestAccessToken({ prompt: pick ? 'select_account' : '' });
				});
			});
		}
		function errText(status, j) {
			var e = j && j.error, r = e && e.errors && e.errors[0] && e.errors[0].reason || '';
			if (status === 401) return 'Google signed you out: sign in again.';
			if (r === 'quotaExceeded' || r === 'dailyLimitExceeded') return "Today's YouTube sending allowance is used up. It resets at midnight Pacific time.";
			if (r === 'rateLimitExceeded') return 'You are sending too fast for YouTube. Wait a few seconds.';
			if (r === 'liveChatDisabled' || r === 'liveChatNotFound' || r === 'liveChatEnded') return 'The chat of this stream is closed or not found.';
			if (r === 'forbidden' || r === 'insufficientLivePermissions') return 'YouTube did not allow this account to post in that chat (slow mode, members-only, or the account is blocked there).';
			if (r === 'accessNotConfigured' || /has not been used|disabled/i.test(e && e.message || '')) return 'The YouTube Data API is not switched on for this sign-in yet.';
			if (r === 'youtubeSignupRequired') return 'This Google account has no YouTube channel. Pick the account / channel you stream with.';
			return (e && e.message) || ('YouTube answered ' + status + '.');
		}
		function call(method, path, params, body) {
			return ready(false).then(function (a) {
				var q = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
				return fetch(BASE + path + '?' + q, { method: method, credentials: 'omit',
					headers: Object.assign({ Authorization: 'Bearer ' + a }, body ? { 'Content-Type': 'application/json' } : {}),
					body: body ? JSON.stringify(body) : undefined
				}).then(function (r) {
					return r.json().catch(function () { return {}; }).then(function (j) {
						if (r.ok) return j;
						if (r.status === 401) tok(null);
						throw new Error(errText(r.status, j));
					});
				});
			});
		}
		function whoAmI() {
			if (mock) return Promise.resolve();
			return call('GET', 'channels', { part: 'snippet', mine: 'true' }).then(function (j) {
				var c = j.items && j.items[0], t = tok();
				if (t) { t.name = c ? c.snippet.title : '(no channel)'; tok(t); }
				paint();
			}).catch(function () {});
		}
		function chatIdFor(v) {
			if (chatIds[v]) return Promise.resolve(chatIds[v]);
			if (mock) return Promise.resolve(chatIds[v] = 'mockchat-' + v);
			return call('GET', 'videos', { part: 'liveStreamingDetails', id: v }).then(function (j) {
				var it = j.items && j.items[0], id = it && it.liveStreamingDetails && it.liveStreamingDetails.activeLiveChatId;
				if (!id) throw new Error('That stream has no open chat right now.');
				return (chatIds[v] = id);
			});
		}
		function postTo(v, text) {
			if (mock) return new Promise(function (res) { setTimeout(function () { api.add({ id: 'yt:mock' + Date.now() + v, p: 'yt', uid: 'yt:me', name: (tok() || {}).name || 'You', owner: true, parts: [{ t: text }], kind: 'chat', ts: Date.now() }); res(); }, 300); });
			return chatIdFor(v).then(function (cid) {
				return call('POST', 'liveChat/messages', { part: 'snippet' }, { snippet: { liveChatId: cid, type: 'textMessageEvent', textMessageDetails: { messageText: text } } });
			});
		}

		/* ---------- the box ---------- */
		var box = el('div', 'sc-send'); box.id = 'sc-send';
		box.innerHTML = [
			'<div class="sc-sendhd"><button type="button" class="sc-btn sc-sendtog" id="sc-sendtog" aria-expanded="true">💬 Send a message</button>',
			'<span class="sc-sp"></span><span class="sc-sendwho" id="sc-sendwho"></span></div>',
			'<div class="sc-sendbody" id="sc-sendbody">',
			' <div class="sc-sendrow"><label class="sc-sendto"><span class="sc-pf sc-pf--yt"></span><select id="sc-sendto" aria-label="Send to which YouTube chat"></select></label></div>',
			' <div class="sc-sendrow"><textarea id="sc-sendin" class="sc-in sc-sendin" rows="1" maxlength="' + MAX + '" placeholder="Type a message for your YouTube chat… (Enter sends)" aria-label="Message"></textarea>',
			' <button type="button" class="sc-btn sc-btn--go" id="sc-sendgo">Send</button></div>',
			' <div class="sc-sendnote" id="sc-sendnote" hidden><span id="sc-sendnotet" aria-live="polite"></span><button type="button" class="sc-sendnotex" id="sc-sendnotex" title="Hide this message" aria-label="Hide this message">✕</button></div>',
			'</div>'
		].join('');
		var foot = root.querySelector('.sc-foot');
		root.insertBefore(box, foot);
		var $ = function (id) { return document.getElementById(id); };
		var sel = $('sc-sendto'), inp = $('sc-sendin'), go = $('sc-sendgo'), note = $('sc-sendnote');

		var noteT = $('sc-sendnotet');
		function note1(t, kind) { clearTimeout(note1._t); noteT.textContent = t || ''; note.hidden = !t; note.className = 'sc-sendnote' + (kind ? ' sc-sendnote--' + kind : ''); }
		$('sc-sendnotex').onclick = function () { note1(''); };
		function targets() {
			var L = api.live();
			if (P.to === 'all') return L;
			return L.filter(function (x) { return x.v === P.to; });
		}
		function fillSel() {
			var L = api.live(), cur = P.to, html = '';
			if (!L.length) html = '<option value="all">No live YouTube chat yet (it appears when your stream is live)</option>';
			else {
				html = (L.length > 1 ? '<option value="all">All ' + L.length + ' live YouTube chats</option>' : '<option value="all">' + esc(L[0].label + (L[0].title ? ' · ' + L[0].title : '')) + '</option>');
				if (L.length > 1) L.forEach(function (x) { html += '<option value="' + esc(x.v) + '">' + esc(x.label + (x.title ? ' · ' + x.title : '')) + '</option>'; });
			}
			if (sel.innerHTML !== html) sel.innerHTML = html;
			sel.value = L.some(function (x) { return x.v === cur; }) ? cur : 'all';
		}
		function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
		/* top-bar button (2026-12-12): one obvious place to sign in, also in the OBS dock; once signed in it just opens the send box */
		var topBtn = null, gear = $('sc-gear');
		if (gear && gear.parentNode) {
			topBtn = el('button', 'sc-btn sc-ytin'); topBtn.type = 'button'; topBtn.id = 'sc-ytin';
			gear.parentNode.insertBefore(topBtn, gear);
			topBtn.onclick = function () {
				P.open = true; saveP();
				var t = tok();
				if (t && (mock || live())) { paint(); inp.focus(); box.scrollIntoView({ block: 'nearest' }); return; }
				signIn().then(function () { inp.focus(); }, function () {});
			};
		}
		function paint() {
			var t = tok(), who = $('sc-sendwho');
			if (topBtn) {
				var inNow = !!(t && (mock || live()));
				topBtn.innerHTML = '<span class="sc-pf sc-pf--yt"></span> ' + (inNow ? 'Type in YouTube chat' : 'Sign in to YouTube');
				topBtn.title = inNow ? 'Signed in as ' + (t.name || 'your channel') + ': opens the message box at the bottom' : 'Sign in with Google so you can type in your YouTube live chat from here (Google asks again once an hour)';
				topBtn.classList.toggle('sc-btn--go', !inNow);
			}
			who.innerHTML = '';
			if (t && (mock || t.a)) {
				who.appendChild(document.createTextNode('YouTube: ' + (t.name || 'signed in') + ' '));
				var sw = el('button', 'sc-link', 'Switch'); sw.type = 'button'; sw.title = 'Send as another channel (Brand Account)';
				sw.onclick = function () { note1('Opening Google…'); ready(true, true).then(function () { note1(''); whoAmI(); paint(); }, function (e) { note1(e.message, e.quiet ? '' : 'err'); }); };
				var so = el('button', 'sc-link', 'Sign out'); so.type = 'button';
				so.onclick = function () {
					var a = (tok() || {}).a; tok(null); chatIds = {};
					try { if (a && a !== 'mock' && window.google && google.accounts) google.accounts.oauth2.revoke(a, function () {}); } catch (e) {}
					paint(); note1('Signed out.'); note1._t = setTimeout(function () { note1(''); }, 4000);
				};
				who.appendChild(sw); who.appendChild(document.createTextNode(' · ')); who.appendChild(so);
				go.textContent = 'Send';
			} else {
				var si = el('button', 'sc-btn', 'Sign in with Google'); si.type = 'button';
				si.onclick = signIn;
				who.appendChild(si);
				go.textContent = 'Sign in and send';
			}
			$('sc-sendbody').hidden = !P.open;
			$('sc-sendtog').setAttribute('aria-expanded', P.open ? 'true' : 'false');
			fillSel();
		}
		function signIn() {
			note1('Opening Google…');
			return ready(true).then(function () { P.open = true; saveP(); note1('Signed in. Type below and press Enter: it goes out as the channel you picked.', 'ok'); paint(); whoAmI(); }, function (e) { note1(e.message, e.quiet ? '' : 'err'); throw e; });
		}
		function grow() { inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight + 2, 140) + 'px'; }
		function send() {
			if (busy) return;
			var text = inp.value.replace(/\s*\n\s*/g, ' ').trim();
			if (!text) { inp.focus(); return; }
			if (text.length > MAX) { note1('YouTube allows ' + MAX + ' characters a message.', 'err'); return; }
			var T = targets();
			if (!T.length) { note1('No live YouTube chat is connected yet. It shows up here once your stream is live (or scheduled with chat open).', 'err'); return; }
			var start = live() || mock ? Promise.resolve() : signIn();
			busy = true; go.disabled = true; note1('Sending…');
			start.then(function () {
				return Promise.all(T.map(function (x) { return postTo(x.v, text).then(function () { return null; }, function (e) { return x.label + ': ' + e.message; }); }));
			}).then(function (errs) {
				errs = errs.filter(Boolean);
				if (errs.length === T.length) { note1(errs.join(' · '), 'err'); return; }
				inp.value = ''; grow();
				note1(errs.length ? 'Sent, but: ' + errs.join(' · ') : 'Sent' + (T.length > 1 ? ' to ' + T.length + ' chats' : '') + '. It shows up in the chat in a few seconds.', errs.length ? 'err' : 'ok');
				clearTimeout(send._t); send._t = setTimeout(function () { if (/^Sent/.test(noteT.textContent)) note1(''); }, 5000);
			}, function () {}).then(function () { busy = false; go.disabled = false; inp.focus(); });
		}
		go.onclick = send;
		inp.addEventListener('input', grow);
		inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
		sel.onchange = function () { P.to = sel.value; saveP(); };
		$('sc-sendtog').onclick = function () { P.open = !P.open; saveP(); paint(); if (P.open) inp.focus(); };
		paint();
		setInterval(fillSel, 3000);
		if (live() && !tok().name) whoAmI();
		return { paint: paint, send: send };
	};
})();

/* MES Stream Chat UI (mes.fm/stream-chat, /stream-chat/dock, /stream-chat/overlay). Parsing = MESChat in lib.js (prepended above).
   Sources, read straight from the page (no extension, no third-party tool):
     YouTube  via mes.fm/api/yt-chat (the page can't read youtube.com itself)
     Twitch   anonymous IRC WebSocket (wss://irc-ws.chat.twitch.tv)
     Odysee   its own comment WebSocket + comment.List as a backup poll
     Rumble   via mes.fm/api/rumble-chat (Rumble's event stream refuses other sites; the function reads it every few seconds)
     BitChute mes.fm/api/bitchute-chat gives BitChute's anonymous chat token for a video; then its socket.io chat (chat001.bitchute.com)
     3Speak   live.3speak.tv/overlay/<key> says whether the stream is live, /rooms/<room>/listen gives a listener token, then the
              LiveKit room's "chat" data packets (livekit-client from jsDelivr, loaded only when a 3Speak key is set)
   #sc[data-mode] = page | dock | overlay. Settings in localStorage mes-stream-chat:v1 (per browser: OBS keeps its own copy).
   Clicking a message "features" it: BroadcastChannel mes-stream-chat (+ localStorage mes-stream-chat:feat) tells the overlay, which must
   run in the same browser (the OBS panel and the OBS overlay share OBS's browser). */
(function () {
	'use strict';
	var C = MESChat, root = document.getElementById('sc');
	if (!root) return;
	var MODE = root.getAttribute('data-mode') || 'page', KEY = 'mes-stream-chat:v1', FKEY = 'mes-stream-chat:feat';
	var Q = {}; try { new URLSearchParams(location.search).forEach(function (v, k) { Q[k] = v; }); } catch (e) {}
	var S = { yt: 'UCmYl-9bhOOotXaNpS-liNiQ, UCUUBq1GPBvvGNz7dpgO14Ow', tw: 'matheasysolutions', od: '@mestruth:9', rm: '', ts: '', bc: '', on: { yt: true, tw: true, od: true, rm: true, ts: true, bc: true }, show: { yt: true, tw: true, od: true, rm: true, ts: true, bc: true },
		paidOnly: false, block: [], blkOpen: false, words: '', size: 1, avatars: true, times: false, ding: true, setup: MODE === 'page', bare: false,
		/* tmode = what each message shows: both (clock + time ago) | ago | clock | off. snd / notify = which new messages make a sound /
		   a desktop notice: off | paid | first | all (C.wants). auto* = pop new messages on the OBS overlay by themselves. */
		tmode: 'both', snd: 'paid', flash: true, notify: 'off', auto: false, autoSecs: 8, autoWhat: 'all' };
	try { var sv = JSON.parse(localStorage.getItem(KEY) || 'null'); if (sv) { for (var k in sv) if (k in S) S[k] = sv[k]; if (sv.snd == null && sv.ding === false) S.snd = 'off'; } } catch (e) {}
	var PFS = ['yt', 'tw', 'od', 'rm', 'ts', 'bc'];
	PFS.forEach(function (p) { if (S.on[p] == null) S.on[p] = true; if (S.show[p] == null) S.show[p] = true; if (S[p] == null) S[p] = ''; });
	PFS.forEach(function (p) { if (Q[p] != null) { S[p] = Q[p]; S.on[p] = !!Q[p]; } });
	if (Q.size) S.size = Math.min(3, Math.max(0.6, +Q.size || 1));
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
	function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
	function $(id) { return document.getElementById(id); }
	var IMG_OK = /^https:\/\/(yt\d\.ggpht\.com|yt\d\.googleusercontent\.com|lh\d\.googleusercontent\.com|static-cdn\.jtvnw\.net|www\.gstatic\.com|fonts\.gstatic\.com|hugh\.cdn\.rumble\.cloud|static-\d\.bitchute\.com|bcmedia\.bitchute\.com|3speak\.tv\/img\/u)\//;

	/* Twitch lets people pick dark name colours: mix those with white until they read on the dark chat (relative luminance >= 0.3) */
	function readable(hex) {
		var m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '';
		var n = parseInt(m[1], 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255];
		var lum = function (v) { return v.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }).reduce(function (a, x, i) { return a + x * [0.2126, 0.7152, 0.0722][i]; }, 0); };
		for (var k = 0; k < 10 && lum(c) < 0.3; k++) c = c.map(function (x) { return Math.round(x + (255 - x) * 0.18); });
		return 'rgb(' + c.join(',') + ')';
	}

	/* ---------- message times: clock and / or a live "time ago" (refreshed every 10 s) ---------- */
	function tmode() { var t = MODE === 'overlay' && Q.time ? Q.time : S.tmode; return /^(both|ago|clock|off)$/.test(t) ? t : 'both'; }
	function tmText(ts) {
		var md = tmode(), clk = new Date(ts || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
		return md === 'clock' ? clk : md === 'ago' ? C.ago(ts) : clk + ' · ' + C.ago(ts);
	}
	setInterval(function () {
		if (document.hidden || tmode() === 'clock' || tmode() === 'off') return;
		[].forEach.call(root.querySelectorAll('.sc-tm[data-ts]'), function (n) { var t = tmText(+n.getAttribute('data-ts')); if (n.textContent !== t) n.textContent = t; });
	}, 10000);

	/* ---------- one message ---------- */
	function badge(p) { var b = el('span', 'sc-pf sc-pf--' + p); b.title = C.PLATFORMS[p].name; b.setAttribute('aria-label', C.PLATFORMS[p].name); return b; }
	function body(m, box) {
		(m.parts || []).forEach(function (x) {
			if (x.img && IMG_OK.test(x.img)) { var i = el('img', m.kind === 'sticker' ? 'sc-stk' : 'sc-emo'); i.src = x.img; i.alt = x.alt || ''; i.title = x.alt || ''; i.loading = 'lazy'; box.appendChild(i); }
			else box.appendChild(document.createTextNode(x.t != null ? x.t : (x.alt || '')));
		});
	}
	function render(m, big) {
		var paid = C.isPaid(m), li = el('div', 'sc-m sc-m--' + m.p + (paid ? ' sc-m--paid sc-k--' + m.kind : '') + (big ? ' sc-m--big' : ''));
		li.setAttribute('data-id', m.id);
		if (paid && m.p === 'yt' && m.color && /^#[0-9a-f]{6}$/i.test(m.color)) li.style.setProperty('--sc-paid', m.color);
		var head = el('div', 'sc-mh');
		head.appendChild(badge(m.p));
		if (S.avatars && m.avatar && IMG_OK.test(m.avatar)) { var av = el('img', 'sc-av'); av.src = m.avatar; av.alt = ''; av.loading = 'lazy'; head.appendChild(av); }
		var nm = el('span', 'sc-nm', m.name || '?');
		if (m.color && (m.p === 'tw' || m.p === 'rm') && !paid) nm.style.color = readable(m.color);
		if (m.owner) nm.classList.add('sc-nm--owner'); else if (m.mod) nm.classList.add('sc-nm--mod');
		head.appendChild(nm);
		if (m.member && !paid) head.appendChild(el('span', 'sc-mb', '★'));
		if (m.amount) head.appendChild(el('span', 'sc-amt', m.amount));
		if (m._first && !paid) { var fb = el('span', 'sc-first', m.first ? 'First ever' : 'First'); fb.title = m.first ? 'Their first message ever in this channel' : 'Their first message since this chat was opened'; head.appendChild(fb); }
		if (!big && tmode() !== 'off') { var tm = el('span', 'sc-tm', tmText(m.ts)); tm.setAttribute('data-ts', m.ts || 0); tm.title = new Date(m.ts || Date.now()).toLocaleString(); head.appendChild(tm); }
		li.appendChild(head);
		if (m.note) li.appendChild(el('div', 'sc-note', m.note));
		if (m.parts && m.parts.length) { var tx = el('div', 'sc-tx'); body(m, tx); li.appendChild(tx); }
		if (!big && MODE !== 'overlay') { var mo = el('button', 'sc-more', '⋯'); mo.type = 'button'; mo.title = 'Hide this message or this person'; mo.setAttribute('aria-label', 'More: hide this message or this person'); li.appendChild(mo); }
		return li;
	}

	/* ---------- overlay (on-screen card) ---------- */
	var chan = null; try { chan = new BroadcastChannel('mes-stream-chat'); } catch (e) {}
	/* Pairing code: the clicked message also goes through mes.fm/api/stream-chat-feat, so a dock / page in ANY browser reaches an
	   overlay opened with ?room=<code> (e.g. Brave page -> OBS overlay). ?room= on the page / dock adopts that code. */
	var RKEY = 'mes-stream-chat:room', ROOM_RE = /^[a-z0-9]{10}$/, ROOM = '';
	try { ROOM = localStorage.getItem(RKEY) || ''; } catch (e) {}
	if (Q.room && ROOM_RE.test(Q.room)) { ROOM = Q.room; if (MODE !== 'overlay') try { localStorage.setItem(RKEY, ROOM); } catch (e) {} }
	if (!ROOM_RE.test(ROOM) && MODE !== 'overlay') {
		var ab = 'abcdefghijklmnopqrstuvwxyz0123456789', rb = new Uint8Array(10); crypto.getRandomValues(rb);
		ROOM = ''; for (var ri = 0; ri < 10; ri++) ROOM += ab[rb[ri] % 36];
		try { localStorage.setItem(RKEY, ROOM); } catch (e) {}
	}
	var relayOk = null;
	function relay(m, ttl) {
		if (!ROOM_RE.test(ROOM) || MODE === 'overlay') return;
		fetch('/api/stream-chat-feat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ttl ? { room: ROOM, m: m || null, ttl: ttl } : { room: ROOM, m: m || null }) })
			.then(function (r) { relayOk = r.ok; tipRelay(); }, function () { relayOk = false; tipRelay(); });
	}
	function tipRelay() { var t = document.querySelector('.sc-tip'); if (t && relayOk === false) t.textContent = 'Could not reach the on-screen overlay (only an overlay in this same browser will show it).'; }
	/* ttl = seconds the overlay keeps it before taking it off by itself (automatic pop-ups); noRelay = this browser only.
	   Automatic pop-ups reach a remote overlay at most every 6.5 s (api/stream-chat-feat allows 600 writes an hour). */
	var lastAutoRelay = 0;
	function feature(m, ttl, noRelay) {
		var pkt = { type: m ? 'feature' : 'clear', m: m || null, at: Date.now() };
		if (m && ttl) pkt.ttl = ttl;
		try { localStorage.setItem(FKEY, JSON.stringify(pkt)); } catch (e) {}
		if (chan) chan.postMessage(pkt);
		if (!noRelay) { if (!ttl) relay(m); else if (Date.now() - lastAutoRelay > 6500) { lastAutoRelay = Date.now(); relay(m, ttl); } }
		showFeatured(pkt, true);
	}
	var featId = null, ttlT = 0;
	function showFeatured(pkt, mine) {
		clearTimeout(ttlT);
		if (pkt && pkt.m && pkt.ttl && !mine) {   // an automatic pop-up from the dock: hide it after its time (never show one that is over)
			var left = Math.min(pkt.ttl * 1000, (pkt.at || Date.now()) + pkt.ttl * 1000 - Date.now());
			if (left <= 300) pkt = null;
			else { var tid = pkt.m.id; ttlT = setTimeout(function () { if (featId === tid) showFeatured(null); }, left); }
		}
		featId = pkt && pkt.m ? pkt.m.id : null;
		[].forEach.call(document.querySelectorAll('.sc-m--on'), function (x) { x.classList.remove('sc-m--on'); });
		if (featId) { var on = document.querySelector('#sc-list [data-id="' + CSS.escape(featId) + '"]'); if (on) on.classList.add('sc-m--on'); }
		var box = $('sc-feat');
		if (box) {
			box.innerHTML = '';
			if (pkt && pkt.m) { box.appendChild(render(pkt.m, true)); box.classList.add('sc-feat--on'); }
			else box.classList.remove('sc-feat--on');
		}
		var cb = $('sc-unfeat'); if (cb) cb.hidden = !featId;
		if (!featId && !autoCur) setTimeout(autoNext, 600);
	}
	if (chan) chan.onmessage = function (e) { if (e.data && (e.data.type === 'feature' || e.data.type === 'clear')) showFeatured(e.data); };
	window.addEventListener('storage', function (e) { if (e.key === FKEY && e.newValue) { try { showFeatured(JSON.parse(e.newValue)); } catch (x) {} } });

	/* ---------- feed ---------- */
	var feed = new C.Feed(MODE === 'overlay' ? 60 : 400), list, pinned = true, unseen = 0, booted = {};
	/* Hiding: people you hid (S.block = [{u: who, n: name, p}], saved), banned / timed-out people the platform told us about (this session),
	   single messages you hid (this session), and "hide messages containing" words (S.words, saved). */
	var gone = {}, hiddenIds = {};
	function blocked(m) { var w = C.who(m); return gone[w] || S.block.some(function (b) { return b.u === w; }); }
	function wordHit(m) {
		var ws = String(S.words || '').toLowerCase().split(/[,\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
		if (!ws.length) return false;
		var t = (C.plain(m) + ' ' + (m.note || '') + ' ' + (m.name || '')).toLowerCase();
		return ws.some(function (w) { return t.indexOf(w) >= 0; });
	}
	function visible(m) { return S.show[m.p] && (!S.paidOnly || C.isPaid(m)) && !hiddenIds[m.id] && !blocked(m) && !wordHit(m); }
	function dropFeatured(test) { if (featId && MODE !== 'overlay' && feed.items.some(function (x) { return x.id === featId && test(x); })) feature(null); }
	function removeUser(w) {
		gone[w] = 1;
		dropFeatured(function (x) { return C.who(x) === w; });
		feed.items.filter(function (x) { return C.who(x) === w; }).map(function (x) { return x.id; }).forEach(removeId);
	}
	function hideUser(m) {
		var w = C.who(m);
		if (!S.block.some(function (b) { return b.u === w; })) S.block.push({ u: w, n: m.name || '?', p: m.p });
		S.block = S.block.slice(-300); save();
		dropFeatured(function (x) { return C.who(x) === w; }); redraw(); paintBlock();
	}
	function hideMsg(id) { hiddenIds[id] = 1; if (featId === id && MODE !== 'overlay') feature(null); var n = list && list.querySelector('[data-id="' + CSS.escape(id) + '"]'); if (n) n.remove(); }
	var seenWho = {};
	function add(m, quiet) {
		if (!feed.add(m)) return;
		var w = C.who(m), first = !!m.first || !seenWho[w]; seenWho[w] = 1;
		if (first && !quiet) m._first = true;
		if (!list || !visible(m)) return;
		var node = render(m);
		if (!quiet) node.classList.add('sc-m--new');
		list.appendChild(node);
		while (list.children.length > feed.max) list.removeChild(list.firstChild);
		if (MODE === 'overlay') { var keep = +Q.n || 6; while (list.children.length > keep) list.removeChild(list.firstChild); }
		if (C.isPaid(m) && !quiet) totals();
		if (!quiet) { alertFor(m, first); autoPush(m, first); }
		if (pinned) toBottom(); else { unseen++; newPill(); }
	}
	function removeId(id) { if (featId === id && MODE !== 'overlay') feature(null); feed.remove(id); var n = list && list.querySelector('[data-id="' + CSS.escape(id) + '"]'); if (n) n.remove(); }
	function redraw() {
		if (!list) return;
		list.innerHTML = '';
		feed.items.forEach(function (m) { if (visible(m)) list.appendChild(render(m)); });
		if (featId) showFeatured({ m: feed.items.filter(function (x) { return x.id === featId; })[0] || null });
		toBottom(); totals();
	}
	function toBottom() { if (list) list.scrollTop = list.scrollHeight; unseen = 0; newPill(); }
	function newPill() { var p = $('sc-newpill'); if (p) { p.hidden = !unseen; p.textContent = unseen + ' new ↓'; } }
	function totals() {
		var t = $('sc-totals'); if (!t) return;
		var x = C.totals(feed.items.filter(C.isPaid)), keys = Object.keys(x);
		t.textContent = keys.length ? 'Tips so far: ' + keys.map(function (u) { return u === 'bits' || u === 'LBC' ? x[u] + ' ' + u : u + (x[u] % 1 ? x[u].toFixed(2) : x[u]); }).join(' · ') : '';
	}
	/* ---------- new-message alerts (page + dock): sound, flashing border + "(3)" in the tab title while you are not looking,
	   optional desktop notice. The OBS overlay makes no sound. ---------- */
	var BASE_TITLE = document.title, unread = 0, lastSnd = 0;
	function away() { return document.hidden || !document.hasFocus(); }
	function alertFor(m, first) {
		if (MODE === 'overlay') return;
		if (C.wants(m, S.snd, first) && Date.now() - lastSnd > 900) { lastSnd = Date.now(); if (C.isPaid(m)) ding(); else blip(); }
		if (!away()) return;
		unread++; document.title = '(' + unread + ') ' + BASE_TITLE;
		if (S.flash) { root.classList.remove('sc-flash'); void root.offsetWidth; root.classList.add('sc-flash'); }
		if (C.wants(m, S.notify, first) && window.Notification && Notification.permission === 'granted') {
			try {
				var txt = (m.note ? m.note + ' ' : '') + C.plain(m), n = new Notification((m.name || '?') + (m.amount ? ' · ' + m.amount : '') + ' (' + C.PLATFORMS[m.p].name + ')',
					{ body: txt.slice(0, 180), icon: m.avatar && IMG_OK.test(m.avatar) ? m.avatar : '/stream-chat/img/logo.png', tag: 'mes-stream-chat', renotify: true, silent: S.snd !== 'off' });
				n.onclick = function () { try { window.focus(); } catch (e) {} n.close(); };
			} catch (e) {}
		}
	}
	function seen() { if (!unread) return; unread = 0; document.title = BASE_TITLE; root.classList.remove('sc-flash'); }
	window.addEventListener('focus', seen);
	document.addEventListener('visibilitychange', function () { if (!document.hidden && document.hasFocus()) seen(); });
	root.addEventListener('pointerdown', seen);
	function blip() {
		try {
			actx = actx || new (window.AudioContext || window.webkitAudioContext)();
			var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime; o.type = 'sine'; o.frequency.value = 660;
			g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
			o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.2);
		} catch (e) {}
	}

	/* ---------- automatic pop-ups on the OBS overlay: each wanted new message is shown for N seconds, then the next (at most
	   5 waiting; older ones are dropped). From the dock / page (S.auto, sent like a click with a ttl) or on the overlay itself
	   with ?auto=1&secs=8&only=all|paid|first (the overlay then reads the chats itself). A message you click always wins. ---------- */
	var AQ = [], autoCur = null;
	function autoCfg() {
		var o = MODE === 'overlay', secs = +(o ? Q.secs : S.autoSecs) || 8;
		return { on: o ? /^(1|true|yes)$/.test(Q.auto || '') : !!S.auto, secs: Math.min(60, Math.max(3, secs)), what: (o ? Q.only : S.autoWhat) || 'all' };
	}
	function autoPush(m, first) {
		var c = autoCfg(); if (!c.on || !C.wants(m, c.what, first)) return;
		AQ.push(m); if (AQ.length > 5) AQ.splice(0, AQ.length - 5);
		autoNext();
	}
	function autoNext() {
		var c = autoCfg();
		if (autoCur || featId || !AQ.length || !c.on) return;
		var m = AQ.shift(); autoCur = m.id;
		if (MODE === 'overlay') showFeatured({ m: m, at: Date.now() }, true); else feature(m, c.secs);
		setTimeout(function () {
			var id = autoCur; autoCur = null;
			if (featId === id) { if (MODE === 'overlay') showFeatured(null); else feature(null, 0, true); }
			else setTimeout(autoNext, 500);
		}, c.secs * 1000);
	}

	var actx = null;
	function ding() {
		try {
			actx = actx || new (window.AudioContext || window.webkitAudioContext)();
			[880, 1320].forEach(function (f, i) { var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + i * 0.12; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.3); });
		} catch (e) {}
	}

	/* ---------- status ---------- */
	var ST = {};
	/* url = the platform's own chat page, shown as "Open chat" so you can answer people there (kept until the source says otherwise) */
	function status(key, p, txt, state, url) {
		ST[key] = { p: p, txt: txt, state: state || 'wait', url: url === undefined ? (ST[key] && ST[key].url) || '' : url };
		var box = $('sc-status'); if (!box) return;
		box.innerHTML = '';
		Object.keys(ST).sort().forEach(function (k) {
			var s = ST[k], d = el('span', 'sc-st sc-st--' + s.state); d.appendChild(badge(s.p)); d.appendChild(el('span', 'sc-sttx', s.txt));
			if (s.url && /^https:\/\//.test(s.url)) { var a = el('a', 'sc-open', 'Open chat ↗'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Open ' + C.PLATFORMS[s.p].name + ' chat to reply'; d.appendChild(a); }
			box.appendChild(d);
		});
	}
	function clearStatus() { ST = {}; var b = $('sc-status'); if (b) b.innerHTML = ''; }

	/* ---------- YouTube ---------- */
	var gen = 0, timers = [], sockets = [];
	function later(f, ms) { var g = gen, t = setTimeout(function () { if (g === gen) f(); }, ms); timers.push(t); }
	function getJSON(url, opt) {
		var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, t = ctl && setTimeout(function () { ctl.abort(); }, 15000);
		return fetch(url, Object.assign({ signal: ctl && ctl.signal }, opt || {})).then(function (r) { if (t) clearTimeout(t); return r.json().then(function (j) { if (!r.ok) throw new Error(j && j.error || 'HTTP ' + r.status); return j; }); });
	}
	var ytVideos = {}, ytInfo = {};
	function ytRun(src, label) {
		var key = 'yt:' + label, g = gen, st = null;
		function apply(j, first) {
			(j.removed || []).forEach(removeId);
			(j.removedUsers || []).forEach(removeUser);
			(j.msgs || []).forEach(function (m) { add(m, first); });
		}
		function poll() {
			if (g !== gen) return;
			if (!st) {
				var q = src.v ? 'v=' + src.v : 'ch=' + encodeURIComponent(src.ch);
				getJSON('/api/yt-chat?' + q).then(function (j) {
					if (g !== gen) return;
					if (src.ch && !j.live && !j.upcoming) { status(key, 'yt', label + ': not live, checking every minute' + (j.why === 'no-channel-id' ? ' (tip: use the channel ID, UC…)' : ''), 'off'); later(poll, 60000); return; }
					if (j.ended || !j.c) { status(key, 'yt', label + ': no chat on this video', 'off'); later(poll, 60000); return; }
					if (ytVideos[j.v] && ytVideos[j.v] !== key) { status(key, 'yt', label + ': same stream as ' + ytVideos[j.v].slice(3), 'off'); later(poll, 120000); return; }
					ytVideos[j.v] = key; ytInfo[j.v] = { v: j.v, label: label, title: j.title || '' };
					st = { c: j.c, k: j.k, ver: j.ver, v: j.v, up: !!j.upcoming, chk: Date.now(), title: j.title || '' };
					status(key, 'yt', label + (j.upcoming ? ': scheduled stream, chat open' : ': live') + (j.title ? ' · ' + j.title : ''), 'on', 'https://www.youtube.com/live_chat?is_popout=1&v=' + j.v);
					apply(j, true); later(poll, clampWait(j.wait));
				}).catch(function (e) { status(key, 'yt', label + ': ' + e.message + ', retrying', 'err'); later(poll, 15000); });
				return;
			}
			if (st.up && src.v && Date.now() - st.chk > 120000) { // a scheduled stream: every 2 minutes see whether it has gone live
				st.chk = Date.now();
				var s0 = st;
				getJSON('/api/yt-chat?v=' + s0.v).then(function (j) {
					if (g !== gen || st !== s0 || !j.live) return;
					s0.up = false;
					status(key, 'yt', label + ': live' + (s0.title ? ' · ' + s0.title : ''), 'on', 'https://www.youtube.com/live_chat?is_popout=1&v=' + s0.v);
				}).catch(function () {});
			}
			getJSON('/api/yt-chat?c=' + encodeURIComponent(st.c) + '&k=' + encodeURIComponent(st.k) + '&ver=' + encodeURIComponent(st.ver)).then(function (j) {
				if (g !== gen) return;
				apply(j, false);
				if (j.ended || !j.c) { delete ytVideos[st.v]; delete ytInfo[st.v]; st = null; status(key, 'yt', label + ': chat ended, checking again', 'off', ''); later(poll, 30000); return; }
				st.c = j.c; later(poll, clampWait(j.wait));
			}).catch(function (e) { status(key, 'yt', label + ': ' + e.message + ', retrying', 'err'); later(poll, 8000); });
		}
		status(key, 'yt', label + ': connecting…'); poll();
	}
	function clampWait(w) { return Math.min(6000, Math.max(1500, +w || 4000)); }

	/* ---------- Twitch ---------- */
	function twRun(ch) {
		var key = 'tw:' + ch, g = gen, ws;
		function open() {
			if (g !== gen) return;
			try { ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443'); } catch (e) { later(open, 10000); return; }
			sockets.push(ws);
			ws.onopen = function () {
				ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands'); ws.send('PASS SCHMOOPIIE');
				ws.send('NICK justinfan' + Math.floor(10000 + Math.random() * 89999)); ws.send('JOIN #' + ch);
				status(key, 'tw', ch + ': connected', 'on', 'https://www.twitch.tv/popout/' + encodeURIComponent(ch) + '/chat?popout=');
			};
			ws.onmessage = function (e) {
				String(e.data).split('\r\n').forEach(function (line) {
					if (!line) return;
					if (line.indexOf('PING') === 0) { ws.send('PONG :tmi.twitch.tv'); return; }
					var r = C.twLine(line); if (!r) return;
					if (r.msg) add(r.msg); else if (r.removed) removeId(r.removed);
					else if (r.removedUser) removeUser(r.removedUser);
					else if (r.clear) feed.items.filter(function (x) { return x.p === 'tw'; }).map(function (x) { return x.id; }).forEach(removeId);
				});
			};
			ws.onclose = function () { if (g !== gen) return; status(key, 'tw', ch + ': reconnecting…', 'err'); later(open, 5000); };
		}
		status(key, 'tw', ch + ': connecting…'); open();
	}

	/* ---------- Odysee ---------- */
	var OD_API = 'https://api.na-backend.odysee.com/api/v1/proxy', OD_LIVE = 'https://api.odysee.live/livestream/is_live?channel_claim_id=', OD_COM = 'https://comments.odysee.tv/api/v2?m=comment.List';
	/* the SDK proxy rejects the CORS pre-check that a JSON content type causes, so it gets text/plain; the comment server wants JSON (and allows it) */
	function rpc(url, method, params) { return getJSON(url, { method: 'POST', headers: { 'Content-Type': url === OD_COM ? 'application/json' : 'text/plain' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: method, params: params }) }); }
	function odRun(chan) {
		var key = 'od:' + chan, g = gen, chanId = null, claim = null, ws = null;
		function resolve() {
			rpc(OD_API + '?m=resolve', 'resolve', { urls: ['lbry://' + chan.replace(':', '#')] }).then(function (j) {
				var r = j.result && j.result[Object.keys(j.result)[0]];
				if (!r || !r.claim_id) throw new Error('channel not found');
				chanId = r.claim_id; check();
			}).catch(function (e) { status(key, 'od', chan + ': ' + e.message + ', retrying', 'err'); later(resolve, 30000); });
		}
		function check() {
			if (g !== gen) return;
			getJSON(OD_LIVE + chanId).then(function (j) {
				var d = j.data || {}, pick = C.odPick(d, Date.now()), ac = pick && pick.ClaimID;
				if (!ac) { status(key, 'od', chan + ': no livestream, checking every 2 minutes', 'off'); if (claim) { claim = null; if (ws) { ws.onclose = null; ws.close(); } } later(check, 120000); return; }
				if (ac !== claim) { claim = ac; connect(); backfill(true); }
				var cu = /^lbry:\/\/(.+)$/.exec(pick.CanonicalURL || '');
				status(key, 'od', chan + (d.Live ? ': live' : ': scheduled stream, chat open'), 'on', cu ? 'https://odysee.com/$/popout/' + cu[1].replace(/#/g, ':') : '');
				later(check, 180000);
			}).catch(function (e) { status(key, 'od', chan + ': ' + e.message + ', retrying', 'err'); later(check, 30000); });
		}
		function connect() {
			if (ws) try { ws.onclose = null; ws.close(); } catch (e) {}
			var c = claim;
			try { ws = new WebSocket('wss://sockety.odysee.tv/ws/commentron?id=' + c + '&category=' + c + '&sub_category=viewer'); } catch (e) { later(connect, 10000); return; }
			sockets.push(ws);
			ws.onmessage = function (e) { var r = C.odSocket(e.data); if (!r) return; if (r.msg) add(r.msg); else if (r.removed) removeId(r.removed); };
			ws.onclose = function () { if (g !== gen || c !== claim) return; later(connect, 5000); };
		}
		function backfill(first) {
			if (g !== gen || !claim) return;
			var c = claim;
			rpc(OD_COM, 'comment.List', { claim_id: c, page: 1, page_size: 30 }).then(function (j) {
				var items = (j.result && j.result.items) || [];
				items.slice().sort(function (a, b) { return (a.timestamp || 0) - (b.timestamp || 0); }).forEach(function (x) { var m = C.odComment(x); if (m) add(m, first); });
			}).catch(function () {}).then(function () { if (c === claim) later(function () { backfill(false); }, 20000); });
		}
		status(key, 'od', chan + ': connecting…'); resolve();
	}

	/* ---------- Rumble ---------- */
	function rmRun(id) {
		var key = 'rm:' + id, g = gen, first = true;
		function poll() {
			if (g !== gen) return;
			getJSON('/api/rumble-chat?id=' + id).then(function (j) {
				if (g !== gen) return;
				(j.removed || []).forEach(removeId);
				(j.msgs || []).forEach(function (m) { add(m, first); });
				first = false;
				status(key, 'rm', 'Rumble ' + id + ': chat open', 'on', 'https://rumble.com/chat/popup/' + id); later(poll, 4000);
			}).catch(function (e) {
				if (g !== gen) return;
				if (/no chat open|HTTP 404/.test(e.message)) { status(key, 'rm', 'Rumble ' + id + ': no chat open at that number yet (paste this stream\'s chat popup link), checking every 15 seconds', 'off', ''); later(poll, 15000); return; }
				status(key, 'rm', 'Rumble ' + id + ': ' + e.message + ', retrying', 'err'); later(poll, 10000);
			});
		}
		status(key, 'rm', 'Rumble ' + id + ': connecting…'); poll();
	}

	/* ---------- BitChute ---------- */
	/* socket.io v4 over a plain WebSocket: "0{...}" open -> send "40" (connect) -> "40{sid}" -> emit join_room <channel id>;
	   "2" ping -> "3" pong; events arrive as 42["message", {...}], 42["mod_remove", id|word], 42["mod_nuke"]. Only messages sent
	   after we join show up (BitChute keeps no backlog for viewers). */
	function bcRun(vid) {
		var key = 'bc:' + vid, g = gen, ws = null, room = '', tries = 0;
		function info() {
			if (g !== gen) return;
			getJSON('/api/bitchute-chat?id=' + encodeURIComponent(vid)).then(function (j) {
				if (g !== gen) return;
				room = j.room; open(j);
			}).catch(function (e) { if (g !== gen) return; status(key, 'bc', 'BitChute ' + vid + ': ' + e.message + ', retrying', 'err'); later(info, 15000); });
		}
		function open(j) {
			var url = 'wss://chat001.bitchute.com/socket.io/?EIO=4&transport=websocket&cf_auth=' + encodeURIComponent(j.auth);
			try { ws = new WebSocket(url); } catch (e) { status(key, 'bc', 'BitChute: ' + e.message, 'err'); later(info, 10000); return; }
			sockets.push(ws);
			var label = 'BitChute' + (j.title ? ': ' + j.title.slice(0, 40) : ' ' + vid);
			ws.onmessage = function (e) {
				if (g !== gen) return;
				var d = String(e.data);
				if (d === '2') { ws.send('3'); return; }
				if (d.charAt(0) === '0') { ws.send('40'); return; }
				if (d.slice(0, 2) === '40') { ws.send('42' + JSON.stringify(['join_room', room])); tries = 0; status(key, 'bc', label + (j.live ? ' · chat open' : ' · not live yet, chat open'), 'on', 'https://www.bitchute.com/video/' + vid + '/'); return; }
				if (d.slice(0, 2) === '44') { status(key, 'bc', 'BitChute: the chat refused us, retrying', 'err'); return; }
				if (d.slice(0, 2) !== '42') return;
				var ev; try { ev = JSON.parse(d.slice(2)); } catch (x) { return; }
				if (ev[0] === 'message') { var m = C.bcMsg(ev[1]); if (m) add(m, false); }
				else if (ev[0] === 'mod_remove' && ev[1] != null) { var t = String(ev[1]); var lt = t.toLowerCase(); feed.items.filter(function (x) { return x.p === 'bc' && (x.id === 'bc:' + t || x.uid === 'bc:' + t || (lt.length > 2 && x.parts[0] && String(x.parts[0].t).toLowerCase().indexOf(lt) >= 0)); }).map(function (x) { return x.id; }).forEach(removeId); }
				else if (ev[0] === 'mod_nuke') { feed.items.filter(function (x) { return x.p === 'bc'; }).map(function (x) { return x.id; }).forEach(removeId); }
			};
			ws.onclose = function () { if (g !== gen) return; tries++; status(key, 'bc', 'BitChute: reconnecting…', 'err'); later(info, Math.min(30000, 3000 * tries)); };
		}
		status(key, 'bc', 'BitChute ' + vid + ': connecting…'); info();
	}

	/* ---------- 3Speak ---------- */
	var TS_API = 'https://live.3speak.tv', TS_LK = 'wss://live.3speak.tv', lkP = null, lkRooms = [];
	function lkLib() {
		return lkP || (lkP = new Function('u', 'return import(u)')('https://cdn.jsdelivr.net/npm/livekit-client@2.9.9/+esm').catch(function (e) { lkP = null; throw e; }));
	}
	function tsRun(tk) {
		var key = 'ts:' + tk.slice(0, 8), g = gen, room = null, lk = null;
		function check() {
			if (g !== gen) return;
			getJSON(TS_API + '/overlay/' + encodeURIComponent(tk), { cache: 'no-store' }).then(function (j) {
				if (g !== gen) return;
				if (!j.live || !j.room) {
					if (lk) { var o = lk; lk = null; try { o.disconnect(); } catch (e) {} }
					room = null; status(key, 'ts', '3Speak: not live, checking every 15 seconds', 'off', ''); later(check, 15000); return;
				}
				if (j.room !== room) { room = j.room; join(room); }
				later(check, 15000);
			}).catch(function (e) { status(key, 'ts', '3Speak: ' + (/404|JSON/.test(e.message) ? 'that chat link was not accepted' : e.message) + ', retrying', 'err'); later(check, 20000); });
		}
		function join(r) {
			status(key, 'ts', '3Speak: joining the stream…');
			Promise.all([getJSON(TS_API + '/rooms/' + encodeURIComponent(r) + '/listen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"silent":true}' }), lkLib()]).then(function (a) {
				if (g !== gen || r !== room) return;
				var L = a[1], rm = new L.Room();
				rm.on(L.RoomEvent.DataReceived, function (payload, participant, kind, topic) {
					if (topic && topic !== 'chat') return;
					try { var m = C.tsMsg(JSON.parse(new TextDecoder().decode(payload))); if (m) add(m); } catch (e) {}
				});
				rm.on(L.RoomEvent.Disconnected, function () { if (g !== gen || lk !== rm) return; lk = null; room = null; status(key, 'ts', '3Speak: reconnecting…', 'err'); later(check, 3000); });
				if (lk) try { lk.disconnect(); } catch (e) {}
				lk = rm; lkRooms.push(rm);
				return rm.connect(TS_LK, a[0].token, { autoSubscribe: false }).then(function () { if (g === gen) status(key, 'ts', '3Speak: live, chat open', 'on', 'https://3speak.tv/l/' + encodeURIComponent(r)); });
			}).catch(function (e) { if (g !== gen) return; room = null; status(key, 'ts', '3Speak: ' + e.message + ', retrying', 'err'); later(check, 10000); });
		}
		status(key, 'ts', '3Speak: connecting…'); check();
	}

	/* ---------- start / stop ---------- */
	function stop() {
		gen++; timers.forEach(clearTimeout); timers = [];
		sockets.forEach(function (w) { try { w.onclose = null; w.close(); } catch (e) {} }); sockets = []; ytVideos = {}; ytInfo = {};
		lkRooms.forEach(function (r) { try { r.disconnect(); } catch (e) {} }); lkRooms = [];
		clearStatus();
	}
	function start() {
		stop();
		if (MODE === 'overlay' && !Q.chat && !autoCfg().on) return;
		var any = false;
		if (S.on.yt) C.list(S.yt).forEach(function (s) { var src = C.ytSource(s); if (src) { any = true; ytRun(src, ({ 'UCmYl-9bhOOotXaNpS-liNiQ': '@mestruth', 'UCUUBq1GPBvvGNz7dpgO14Ow': '@mes' })[src.ch] || src.ch || src.v); } });
		if (S.on.tw) C.list(S.tw).forEach(function (s) { var c = C.twChannel(s); if (c) { any = true; twRun(c); } });
		if (S.on.od) C.list(S.od).forEach(function (s) { var c = C.odChannel(s); if (c) { any = true; odRun(c); } });
		if (S.on.rm) C.list(S.rm).forEach(function (s) { var id = C.rmChat(s); if (id) { any = true; rmRun(id); } });
		if (S.on.bc) C.list(S.bc).forEach(function (s) { var v = C.bcVideo(s); if (v) { any = true; bcRun(v); } });
		if (S.on.ts) C.list(S.ts).forEach(function (s) { var k = C.tsKey(s); if (k) { any = true; tsRun(k); } });
		if (!any) status('x', 'yt', 'Add a channel in Settings to start.', 'off');
	}

	/* ---------- build the UI ---------- */
	var WHAT_OPTS = '<option value="off">Off</option><option value="paid">Tips only</option><option value="first">First-timers + tips</option><option value="all">Every message</option>';
	function h(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; }
	root.style.setProperty('--sc-size', S.size);
	if (MODE === 'overlay') {
		document.documentElement.classList.add('sc-overlay-html');
		root.appendChild(el('div', 'sc-ovlist' + (Q.chat ? '' : ' sc-ovlist--off'))).id = 'sc-list';
		list = $('sc-list');
		var f = el('div', 'sc-feat'); f.id = 'sc-feat'; root.appendChild(f);
		try { var last = JSON.parse(localStorage.getItem(FKEY) || 'null'); if (last && last.m && Date.now() - last.at < 3600000) showFeatured(last); } catch (e) {}
		if (ROOM_RE.test(ROOM)) {
			var seenAt = 0;
			var poll = function () {
				fetch('/api/stream-chat-feat?room=' + ROOM, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
					if (d && d.at && d.at !== seenAt) { var first = !seenAt; seenAt = d.at; if (!first || (d.m && Date.now() - d.at < 3600000)) showFeatured(d); }
				}, function () {}).then(function () { setTimeout(poll, document.hidden ? 4000 : 1500); });
			};
			poll();
		}
		window.MESStreamChat = { add: add, feed: feed, auto: function () { return { q: AQ.map(function (x) { return x.id; }), cur: autoCur, feat: featId, cfg: autoCfg() }; } };
		start();
		return;
	}
	root.innerHTML = [
		'<div class="sc-bar">',
		' <span class="sc-chips" id="sc-pfs"></span>',
		' <button type="button" class="sc-btn" id="sc-paid" aria-pressed="false" title="Show only Super Chats, stickers, memberships, bits, subs and tips">$ Tips only</button>',
		' <span class="sc-sp"></span>',
		' <span class="sc-tsz"><button type="button" class="sc-btn" id="sc-sm" title="Smaller text" aria-label="Smaller text">A-</button><span class="sc-pct" id="sc-pct" title="Text size (click to reset)" role="button" tabindex="0"></span><button type="button" class="sc-btn" id="sc-lg" title="Bigger text" aria-label="Bigger text">A+</button></span>',
		' <button type="button" class="sc-btn" id="sc-gear" aria-expanded="false" aria-controls="sc-setup" title="Show or hide the settings">⚙ <span id="sc-gearlbl">Settings</span></button>',
		MODE === 'dock' ? ' <button type="button" class="sc-btn" id="sc-htopon" title="Hide this top part (channels, buttons, settings, status lines) (T)">▴ Hide top</button> <button type="button" class="sc-btn" id="sc-bareon" title="Hide the top and the bottom: only the messages show (B)">⤢ Messages only</button>' : '',
		'</div>',
		'<p class="sc-warn" id="sc-warn" hidden><span>The text size did not change. A browser extension (for example a text size extension) may be setting the size on this page. Turn it off for mes.fm, or use its own buttons instead.</span><button type="button" class="sc-btn" id="sc-warnx">OK</button></p>',
		'<div class="sc-setup" id="sc-setup" hidden>',
		' <div class="sc-setup-hd">Settings<span class="sc-sp"></span><button type="button" class="sc-btn" id="sc-hide">Hide settings ▴</button></div>',
		' <label class="sc-src"><input type="checkbox" id="sc-on-yt"><span class="sc-pf sc-pf--yt"></span> YouTube <input class="sc-in" id="sc-yt" spellcheck="false" placeholder="@channel, channel ID or video link"></label>',
		' <label class="sc-src"><input type="checkbox" id="sc-on-tw"><span class="sc-pf sc-pf--tw"></span> Twitch <input class="sc-in" id="sc-tw" spellcheck="false" placeholder="channel name"></label>',
		' <label class="sc-src"><input type="checkbox" id="sc-on-od"><span class="sc-pf sc-pf--od"></span> Odysee <input class="sc-in" id="sc-od" spellcheck="false" placeholder="@channel:claim"></label>',
		' <label class="sc-src"><input type="checkbox" id="sc-on-rm"><span class="sc-pf sc-pf--rm"></span> Rumble <input class="sc-in" id="sc-rm" spellcheck="false" placeholder="chat popup link, e.g. rumble.com/chat/popup/450179158"></label>',
		' <label class="sc-src"><input type="checkbox" id="sc-on-bc"><span class="sc-pf sc-pf--bc"></span> BitChute <input class="sc-in" id="sc-bc" spellcheck="false" placeholder="this stream\'s video link, e.g. bitchute.com/video/Bn6wFTsUutQY"></label>',
		' <label class="sc-src"><input type="checkbox" id="sc-on-ts"><span class="sc-pf sc-pf--ts"></span> 3Speak <input class="sc-in" id="sc-ts" spellcheck="false" placeholder="OBS chat link from 3Speak (Templates page)"></label>',
		' <p class="sc-hint">Several channels? Separate them with commas. YouTube finds the live (or scheduled) stream by itself; a video link reads that video only. Rumble: paste each stream\'s chat popup link. BitChute: paste each stream\'s video link (only messages sent after it connects show). X has no public chat feed, so it can\'t be read here. 3Speak: paste the chat link from its Templates page (one for all your streams).</p>',
		' <div class="sc-opts"><label><input type="checkbox" id="sc-o-av"> Pictures</label><label>Times <select class="sc-sel" id="sc-o-tm"><option value="both">Clock + time ago</option><option value="ago">Time ago</option><option value="clock">Clock</option><option value="off">Off</option></select></label>',
		' <button type="button" class="sc-btn sc-btn--go" id="sc-apply">Save and reconnect</button></div>',
		' <div class="sc-opts"><b>New messages</b><label>Sound <select class="sc-sel" id="sc-o-snd">' + WHAT_OPTS + '</select></label><label>Desktop notice <select class="sc-sel" id="sc-o-nt">' + WHAT_OPTS + '</select></label><label><input type="checkbox" id="sc-o-fl"> Flash and count in the tab title while I\'m not looking</label></div>',
		' <p class="sc-hint" id="sc-nthint" hidden></p>',
		' <div class="sc-opts"><b>On the OBS overlay</b><label><input type="checkbox" id="sc-o-au"> Pop up new messages by themselves</label><label>which <select class="sc-sel" id="sc-o-aw"><option value="all">Every message</option><option value="first">First-timers + tips</option><option value="paid">Tips only</option></select></label><label>for <select class="sc-sel" id="sc-o-as"><option>4</option><option>6</option><option>8</option><option>10</option><option>15</option><option>20</option><option>30</option></select> seconds each</label></div>',
		' <p class="sc-hint">Pop-ups go to the overlay paired with this panel, one at a time; a message you click always comes first. Or add <code>?auto=1&amp;secs=8</code> (and <code>&amp;only=paid</code> or <code>&amp;only=first</code>) to the overlay address itself.</p>',
		' <label class="sc-wordlbl">Hide messages containing (commas between words) <input class="sc-in" id="sc-words" spellcheck="false" placeholder="e.g. streamboo, viewers, followers"></label>',
		' <div class="sc-blk"><b>Hidden people<span id="sc-blkn"></span></b> <button type="button" class="sc-btn" id="sc-blktog" aria-controls="sc-blkbody" aria-expanded="false"></button><div id="sc-blkbody"><span class="sc-hint">(hover a message, or right-click it, and press ⋯ → Hide everything from…)</span><div id="sc-blklist" class="sc-blklist"></div></div></div>',
		'</div>',
		'<div class="sc-status" id="sc-status" aria-live="polite"></div>',
		'<div class="sc-feedwrap"><div class="sc-list" id="sc-list" role="log" aria-label="Chat"></div><button type="button" class="sc-newpill" id="sc-newpill" hidden></button></div>',
		'<div class="sc-foot">' + (MODE === 'dock' ? '<a class="sc-home" href="https://mes.fm/stream-chat" target="_blank" rel="noopener" title="Open the main MES Stream Chat page">MES Stream Chat ↗</a>' : '') + '<span id="sc-totals" class="sc-totals"></span><span class="sc-sp"></span><button type="button" class="sc-btn" id="sc-unfeat" hidden>Take off screen</button><span class="sc-tip">Click a message to show it on screen.</span>' + (MODE === 'dock' ? ' <button type="button" class="sc-btn" data-sc-room="overlay?room=" title="Copy the overlay address that goes with this panel">Copy overlay link</button> <button type="button" class="sc-btn" id="sc-hboton" title="Hide this bottom part (send box and this bar) (N)">▾ Hide bottom</button>' : '') + '</div>',
		MODE === 'page' ? '<div class="sc-featwrap"><div class="sc-flabel">On screen now (overlay preview)</div><div class="sc-feat sc-feat--preview" id="sc-feat"></div></div>' : ''
	].join('');
	list = $('sc-list');
	function pfChips() {
		var box = $('sc-pfs'); box.innerHTML = '';
		PFS.forEach(function (p) {
			if (!S.on[p] || !String(S[p] || '').trim()) return;
			var b = el('button', 'sc-btn sc-btn--pf'); b.type = 'button'; b.appendChild(badge(p)); b.appendChild(document.createTextNode(C.PLATFORMS[p].name));
			b.setAttribute('aria-pressed', S.show[p] ? 'true' : 'false'); b.title = 'Show or hide ' + C.PLATFORMS[p].name + ' messages';
			b.onclick = function () { S.show[p] = !S.show[p]; save(); pfChips(); redraw(); };
			box.appendChild(b);
		});
	}
	function fillSetup() {
		PFS.forEach(function (p) { $('sc-' + p).value = S[p]; $('sc-on-' + p).checked = !!S.on[p]; });
		$('sc-o-av').checked = S.avatars; $('sc-o-tm').value = tmode(); $('sc-o-snd').value = S.snd; $('sc-o-nt').value = S.notify; $('sc-o-fl').checked = !!S.flash;
		$('sc-o-au').checked = !!S.auto; $('sc-o-aw').value = S.autoWhat; $('sc-o-as').value = String(autoCfg().secs); if (!$('sc-o-as').value) $('sc-o-as').value = '8';
		$('sc-words').value = S.words || ''; paintBlock(); ntHint();
	}
	function setupOpen(o) { $('sc-setup').hidden = !o; $('sc-gear').setAttribute('aria-expanded', o ? 'true' : 'false'); $('sc-gear').setAttribute('aria-pressed', o ? 'true' : 'false'); $('sc-gearlbl').textContent = o ? 'Hide settings' : 'Settings'; S.setup = o; save(); }
	$('sc-hide').onclick = function () { setupOpen(false); };
	$('sc-gear').onclick = function () { setupOpen($('sc-setup').hidden); };
	$('sc-apply').onclick = function () {
		PFS.forEach(function (p) { S[p] = $('sc-' + p).value.trim(); S.on[p] = $('sc-on-' + p).checked; });
		S.avatars = $('sc-o-av').checked; S.words = $('sc-words').value.trim();
		save(); pfChips(); redraw(); start();
	};
	$('sc-paid').onclick = function () { S.paidOnly = !S.paidOnly; this.setAttribute('aria-pressed', S.paidOnly ? 'true' : 'false'); save(); redraw(); };
	$('sc-paid').setAttribute('aria-pressed', S.paidOnly ? 'true' : 'false');
	/* A browser extension that sets font sizes on the page (MES Text Size and the like) beats these buttons: when the size we set does
	   not show up in the computed size of the button bar, say so. */
	function probe() { var b = root.querySelector('.sc-list') || $('sc-pct'); return b ? parseFloat(getComputedStyle(b).fontSize) || 0 : 0; }
	function pct() { $('sc-pct').textContent = Math.round(S.size * 100) + '%'; }
	function size(d) {
		var before = probe(), old = S.size;
		S.size = d === 0 ? 1 : Math.round(Math.min(2.2, Math.max(0.7, S.size + d)) * 10) / 10;
		root.style.setProperty('--sc-size', S.size); save(); pct(); if (pinned) toBottom();
		if (S.size !== old) requestAnimationFrame(function () { $('sc-warn').hidden = Math.abs(probe() - before) > 0.2; });
	}
	$('sc-pct').onclick = function () { size(0); };
	$('sc-pct').onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); size(0); } };
	$('sc-warnx').onclick = function () { $('sc-warn').hidden = true; };
	pct();
	$('sc-sm').onclick = function () { size(-0.1); }; $('sc-lg').onclick = function () { size(0.1); };
	list.addEventListener('scroll', function () { pinned = list.scrollHeight - list.scrollTop - list.clientHeight < 40; if (pinned) { unseen = 0; newPill(); } });
	$('sc-newpill').onclick = function () { pinned = true; toBottom(); };
	function paintBlock() {
		var box = $('sc-blklist'); if (!box) return; box.innerHTML = '';
		/* the names stay out of sight until asked for (S.blkOpen, saved); closing the list does not un-hide anyone */
		$('sc-blkn').textContent = ' (' + S.block.length + ')'; $('sc-blkbody').hidden = !S.blkOpen;
		$('sc-blktog').textContent = S.blkOpen ? 'Hide list' : 'Show list'; $('sc-blktog').setAttribute('aria-expanded', String(!!S.blkOpen));
		if (!S.block.length) { box.appendChild(el('span', 'sc-hint', 'Nobody yet.')); return; }
		S.block.forEach(function (b, i) {
			var row = el('span', 'sc-blkrow'); row.appendChild(badge(b.p)); row.appendChild(document.createTextNode(' ' + b.n + ' '));
			var u = el('button', 'sc-btn', 'Show again'); u.type = 'button'; u.onclick = function () { S.block.splice(i, 1); save(); paintBlock(); redraw(); };
			row.appendChild(u); box.appendChild(row);
		});
	}
	$('sc-blktog').onclick = function () { S.blkOpen = !S.blkOpen; save(); paintBlock(); };
	$('sc-words').addEventListener('change', function () { S.words = this.value.trim(); save(); redraw(); });
	/* these apply at once (no reconnect needed) */
	$('sc-o-tm').onchange = function () { S.tmode = this.value; save(); redraw(); };
	$('sc-o-snd').onchange = function () { S.snd = this.value; save(); if (S.snd !== 'off') blip(); };
	$('sc-o-fl').onchange = function () { S.flash = this.checked; save(); };
	$('sc-o-au').onchange = function () { S.auto = this.checked; save(); if (!S.auto) AQ = []; };
	$('sc-o-aw').onchange = function () { S.autoWhat = this.value; save(); };
	$('sc-o-as').onchange = function () { S.autoSecs = +this.value || 8; save(); };
	$('sc-o-nt').onchange = function () {
		S.notify = this.value; save();
		if (S.notify !== 'off' && window.Notification && Notification.permission === 'default') Notification.requestPermission().then(ntHint, ntHint);
		ntHint();
	};
	function ntHint() {
		var hnt = $('sc-nthint'), sel = $('sc-o-nt'), t = '';
		if (!window.Notification) { sel.disabled = true; sel.value = 'off'; t = 'Desktop notices are not available here (an OBS dock can\'t show them): open this panel in your normal browser for those, or use the sound and the flashing border.'; }
		else if (S.notify !== 'off' && Notification.permission === 'denied') t = 'Notices are blocked for mes.fm in this browser: allow them in the site settings (the icon left of the address).';
		else if (S.notify !== 'off' && Notification.permission === 'default') t = 'Press Allow when the browser asks, so the notices can show.';
		else if (S.notify !== 'off') t = 'A notice shows when a message arrives while this tab or window is not in front.';
		hnt.textContent = t; hnt.hidden = !t;
	}
	var menu = null;
	function closeMenu() { if (menu) { menu.remove(); menu = null; } }
	function openMenu(n, x, y, alignRight) {
		closeMenu();
		var id = n.getAttribute('data-id'), m = feed.items.filter(function (z) { return z.id === id; })[0]; if (!m) return;
		menu = el('div', 'sc-menu'); menu.setAttribute('role', 'menu');
		var item = function (txt, fn) { var b = el('button', 'sc-mi', txt); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.onclick = function (e) { e.stopPropagation(); closeMenu(); fn(); }; menu.appendChild(b); return b; };
		item(featId === id ? 'Take it off screen' : 'Show it on screen', function () { feature(featId === id ? null : m); });
		item('Hide this message', function () { hideMsg(id); });
		item('Hide everything from ' + (m.name || 'this person'), function () { hideUser(m); });
		var note = el('div', 'sc-mnote', 'Hiding is only on this page. To ban or delete it for everyone, use ' + C.PLATFORMS[m.p].name + "'s own chat."); menu.appendChild(note);
		root.appendChild(menu);
		var r = root.getBoundingClientRect(), mw = menu.offsetWidth, mh = menu.offsetHeight, nr = n.getBoundingClientRect();
		if (alignRight) x -= mw;
		if (y + mh > window.innerHeight - 4) y = nr.top - mh - 2;     // no room below the message: open above it
		menu.style.left = Math.max(4, Math.min(x - r.left, r.width - mw - 4)) + 'px';
		menu.style.top = Math.max(4, y - r.top) + 'px';
		menu.querySelector('button').focus();
	}
	document.addEventListener('click', function (e) { if (menu && !menu.contains(e.target)) closeMenu(); });
	document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
	list.addEventListener('scroll', closeMenu);
	list.addEventListener('contextmenu', function (e) { var n = e.target.closest('.sc-m'); if (!n || e.target.closest('a')) return; e.preventDefault(); openMenu(n, e.clientX, e.clientY); });
	list.addEventListener('click', function (e) {
		if (e.target.closest('a')) return;
		var mb = e.target.closest('.sc-more'); if (mb) { e.stopPropagation(); var row = mb.closest('.sc-m'), rr = row.getBoundingClientRect(); openMenu(row, rr.right, rr.bottom + 2, true); return; }
		var n = e.target.closest('.sc-m'); if (!n) return;
		var id = n.getAttribute('data-id'), m = feed.items.filter(function (x) { return x.id === id; })[0];
		if (!m) return;
		feature(featId === id ? null : m);
	});
	$('sc-unfeat').onclick = function () { feature(null); };
	fillSetup(); pfChips(); setupOpen(!!S.setup);
	/* OBS dock: the top part (bar, settings, status lines) and the bottom part (send box, footer) hide separately ("▴ Hide top",
	   "▾ Hide bottom", "⤢ Messages only" = both); a small tab at the top / bottom right brings each back. Keys T, N, B.
	   Remembered in S.hTop / S.hBot (the dock's own browser storage); the older S.bare (= both hidden) is read once. */
	if (MODE === 'dock') {
		if (S.bare) { S.hTop = S.hBot = true; S.bare = false; }
		var tabT = el('button', 'sc-baretab sc-baretab--top', '▾ Top'); tabT.type = 'button'; tabT.id = 'sc-htopoff';
		tabT.title = 'Show the top part again (T)'; tabT.setAttribute('aria-label', 'Show the top part again');
		var tabB = el('button', 'sc-baretab sc-baretab--bot', '▴ Bottom'); tabB.type = 'button'; tabB.id = 'sc-hbotoff';
		tabB.title = 'Show the send box and bottom bar again (N)'; tabB.setAttribute('aria-label', 'Show the send box and bottom bar again');
		root.appendChild(tabT); root.appendChild(tabB);
		var hide = function (top, bot) {
			S.hTop = !!top; S.hBot = !!bot; save();
			root.classList.toggle('sc-htop', S.hTop); root.classList.toggle('sc-hbot', S.hBot);
			tabT.hidden = !S.hTop; tabB.hidden = !S.hBot; if (pinned) toBottom();
		};
		$('sc-htopon').onclick = function () { hide(true, S.hBot); tabT.focus(); };
		$('sc-hboton').onclick = function () { hide(S.hTop, true); tabB.focus(); };
		$('sc-bareon').onclick = function () { hide(true, true); tabT.focus(); };
		tabT.onclick = function () { hide(false, S.hBot); $('sc-htopon').focus(); };
		tabB.onclick = function () { hide(S.hTop, false); $('sc-hboton').focus(); };
		document.addEventListener('keydown', function (e) {
			if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
			var k = e.key.toLowerCase();
			if (k === 't') hide(!S.hTop, S.hBot);
			else if (k === 'n') hide(S.hTop, !S.hBot);
			else if (k === 'b') { var both = !(S.hTop && S.hBot); hide(both, both); }
		});
		hide(S.hTop, S.hBot);
	}
	/* page: "⤢ Fill window" / "⛶ Full screen" at the end of the top bar (main_js/panel-view.js, loaded by pre_js). The chat box then
	   covers the browser window / the screen; Esc or the button leaves. */
	if (MODE === 'page' && window.MESPanel) {
		window.MESPanel.add(root, { bar: root.querySelector('.sc-bar'), step: false, title: 'Stream Chat',
			onChange: function () { if (pinned) setTimeout(toBottom, 30); } });
	}
	try { var lf = JSON.parse(localStorage.getItem(FKEY) || 'null'); if (lf && lf.m && Date.now() - lf.at < 3600000) showFeatured(lf); } catch (e) {}

	/* overlay / dock addresses carry this browser's pairing code */
	[].forEach.call(document.querySelectorAll('[data-sc-room]'), function (n) {
		var u = 'https://mes.fm/stream-chat/' + n.getAttribute('data-sc-room') + ROOM;
		if (n.tagName === 'CODE') n.textContent = u; else if (n.tagName === 'A') n.href = u; else n.setAttribute('data-sc-copy', u);
	});
	/* copy buttons on the page's OBS card */
	[].forEach.call(document.querySelectorAll('[data-sc-copy]'), function (b) {
		b.addEventListener('click', function () {
			var t = b.getAttribute('data-sc-copy'), done = function () { var o = b.textContent; b.textContent = 'Copied ✓'; setTimeout(function () { b.textContent = o; }, 1500); };
			if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, function () { prompt('Copy this:', t); }); else prompt('Copy this:', t);
		});
	});
	/* send box (YouTube for now): send.js */
	var sendApi = window.SCSend ? window.SCSend({ root: root, el: el, add: add, mode: MODE,
		mock: Q.mock === '1' || /^(127\.0\.0\.1|localhost)$/.test(location.hostname),
		live: function () { return Object.keys(ytInfo).map(function (k) { return ytInfo[k]; }); } }) : null;
	window.MESStreamChat = { add: add, feature: feature, feed: feed, removeUser: removeUser, hideMsg: hideMsg, ytLive: function () { return ytInfo; }, send: sendApi,
		auto: function () { return { q: AQ.map(function (x) { return x.id; }), cur: autoCur, feat: featId, cfg: autoCfg() }; } };
	start();
})();
