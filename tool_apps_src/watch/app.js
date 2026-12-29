/* MES Watch -- mes.fm/watch. A plain player for YouTube (IFrame API, nocookie), 3Speak (HLS in our own <video>), Odysee (file in our own <video>),
   direct media files, and the own embed players of Rumble / BitChute / X. Lists (Up next, Saved, History with resume points) live in
   localStorage mes-watch:v1; nothing is sent to MES. */
(function () {
	'use strict';
	var W = window.MESWatch, $ = function (id) { return document.getElementById(id); };
	var KEY = 'mes-watch:v1', HLS_URL = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js';
	var S = { q: [], i: -1, saved: [], hist: [], lists: [], chans: [], shorts: false, rate: 1, tab: 'q', auto: true, priv: true, cc: false, keepTrack: false, bk: {}, histOn: true, cm: false, pz: true, zctl: true, pzHint: 0, zoom: { k: 1, x: 0, y: 0 }, spdL: false, zmL: false, qAt: 'end', qRev: false };
	var openList = null;
	try { var raw = JSON.parse(localStorage.getItem(KEY) || 'null'); if (raw) for (var k in S) if (raw[k] != null) S[k] = raw[k]; } catch (e) {}
	if (!S.bk || typeof S.bk !== 'object') S.bk = {};
	W.keepTrack = !!S.keepTrack;
	/* links saved before tracking codes were dropped (si=, utm_..., Rumble pub=, X s= / t=): clean them once */
	function cleanAll() {
		var f = function (L) { (L || []).forEach(function (x) { if (x && x.u) { var c = W.clean(x.u); if (c !== x.u) { x.u = c; if (x.k === 'direct' || !x.id) { x.id = x.k === 'direct' ? c : x.id; x.key = W.key(x); } } } }); };
		f(S.q); f(S.saved); f(S.hist); (S.lists || []).forEach(function (l) { f(l.items); });
	}
	if (!S.keepTrack) cleanAll();
	var saveHooks = [];
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} saveHooks.forEach(function (f) { try { f(); } catch (x) {} }); }
	function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
	function toast(t, undo, ms) {
		var x = $('wt-toast'); x.textContent = t;
		if (undo) { var b = document.createElement('button'); b.type = 'button'; b.className = 'wt-tundo'; b.textContent = 'Undo'; b.onclick = function () { x.classList.remove('tu-toast--show'); undo(); }; x.appendChild(document.createTextNode(' ')); x.appendChild(b); }
		x.classList.add('tu-toast--show'); clearTimeout(x._t); x._t = setTimeout(function () { x.classList.remove('tu-toast--show'); }, ms || (undo ? 6000 : 2200));
	}
	function msg(t) { $('wt-msg').textContent = t || ''; }
	function copy(t, said) { (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast(said || 'Link copied'); }, function () { window.prompt('Copy this link:', t); }); }
	function loadScript(u) { return new Promise(function (res, rej) { var x = document.createElement('script'); x.src = u; x.onload = res; x.onerror = function () { rej(new Error('Could not load the player.')); }; document.head.appendChild(x); }); }

	/* ---------- titles / thumbnails (filled in lazily, shared by all lists) ---------- */
	var META = {}, metaBusy = 0, metaQ = [];
	function setMeta(key, t, th) {
		if (!t && !th) return; META[key] = { t: t, th: th };
		// a 3Speak title that is only the uploaded file name gives way to the real (Hive post) title
		function better(x) { return t && (!x.t || (x.k === '3speak' && W.isFileName(x.t) && !W.isFileName(t))); }
		[S.q, S.saved, S.hist].concat(S.lists.map(function (l) { return l.items; })).forEach(function (L) { L.forEach(function (x) { if (x.key === key) { if (better(x)) x.t = t; if (th && !x.th) x.th = th; } }); });
		if (cur && cur.key === key) { if (better(cur)) cur.t = t; if (th && !cur.th) cur.th = th; showMeta(); }
		save(); renderListSoon();
	}
	function needMeta(it) {
		if ((it.t && it.th && !(it.k === '3speak' && W.isFileName(it.t))) || META[it.key] || metaQ.some(function (x) { return x.key === it.key; })) return;
		if (!/^(youtube|3speak|odysee)$/.test(it.k) && !(it.k === 'x' && it.id)) return;
		META[it.key] = { pending: 1 }; metaQ.push(it); pumpMeta();
	}
	function pumpMeta() {
		while (metaBusy < 3 && metaQ.length) {
			var it = metaQ.shift(); metaBusy++;
			fetchMeta(it).then(function (r) { if (r) setMeta(r.key, r.t, r.th); }, function () {}).then(function () { metaBusy--; pumpMeta(); });
		}
	}
	function fetchMeta(it) {
		if (it.k === 'youtube') return fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + it.id), { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { return j && { key: it.key, t: j.title, th: it.th }; });
		if (it.k === '3speak') return speakInfo(it).then(function (i) { return { key: it.key, t: i.title, th: i.thumb }; });
		if (it.k === 'odysee') return odyseeGet(it).then(function (i) { return { key: it.key, t: i.title, th: i.thumb }; });
		if (it.k === 'vimeo' && it.id) return vimeoMeta(it).then(function (i) { return { key: it.key, t: i.title, th: i.thumb }; });
		if (it.k === 'x' && it.id) return xGet(it).then(function (i) { return { key: it.key, t: i.title, th: i.thumb }; });
		if (it.k === 'bitchute' && it.id) return bitchuteGet(it).then(function (i) { return { key: it.key, t: i.title, th: i.thumb }; });
		return Promise.resolve(null);
	}
	var spkCache = {};
	function speakInfo(it) {
		if (spkCache[it.key]) return spkCache[it.key];
		var p = speakInfo0(it); spkCache[it.key] = p; p.catch(function () { delete spkCache[it.key]; });
		return p;
	}
	function speakInfo0(it) {
		return fetch('https://play.3speak.tv/api/embed?v=' + encodeURIComponent(it.id).replace('%2F', '/'), { credentials: 'omit' }).then(function (r) {
			if (!r.ok) throw new Error('3Speak answered ' + r.status + '.'); return r.json();
		}).then(function (j) {
			var u = j && (j.videoUrl || j.videoUrlFallback1 || j.videoUrlFallback2);
			if (!u) throw new Error('3Speak has no video for that link.');
			var du = (window.MESYA && MESYA.speakUrl) ? MESYA.speakUrl(u) : u;
			// relay = 3Speak's own play.3speak.tv/hls address: used when the real address inside it fails (a suspended CDN host, Nov 2026)
			var info = { url: du, relay: du !== u ? u : '', title: j.title || '', thumb: j.thumbnail || j.thumbnailUrl || '', owner: j.owner || '', hive: j.hivePermlink || j.permlink || '', vp: j.permlink || String(it.id).split('/')[1] || '' };
			// newer uploads: the embed API's title is the uploaded file name; the real title is on the Hive post
			if (!W.isFileName(info.title) || !info.owner || !info.hive) return info;
			return hiveTitle(info.owner, info.hive).then(function (t) { if (t) info.title = t; return info; }, function () { return info; });
		});
	}
	function hiveTitle(author, permlink) {
		var nodes = ['https://api.hive.blog', 'https://api.deathwing.me', 'https://api.openhive.network'];
		function tryN(i) {
			return fetch(nodes[i], { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'bridge.get_post', params: { author: author, permlink: permlink }, id: 1 }) })
				.then(function (r) { return r.json(); }).then(function (j) { var r = j && j.result; if (!r) throw new Error('no answer'); return String(r.title || (r.json_metadata && r.json_metadata.video && r.json_metadata.video.info && r.json_metadata.video.info.title) || '').trim(); })
				.catch(function (e) { if (i + 1 < nodes.length) return tryN(i + 1); throw e; });
		}
		return tryN(0);
	}
	function odyseeInfo(uri) {
		return fetch('https://api.na-backend.odysee.com/api/v1/proxy?m=resolve', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'resolve', params: { urls: [uri] }, id: 1 }) })
			.then(function (r) { return r.json(); }).then(function (j) { var c = j && j.result && j.result[uri], v = (c && c.value) || {}; return { title: v.title || '', thumb: (v.thumbnail && v.thumbnail.url) || '' }; });
	}
	var odyCache = {};
	function odyseeGet(it) {
		if (odyCache[it.key]) return odyCache[it.key];
		var uri = 'lbry://' + String(it.id).split('/').map(function (s) { return s.replace(/:([0-9a-f]+)$/i, '#$1'); }).join('/');
		var p = fetch('https://api.na-backend.odysee.com/api/v1/proxy?m=get', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'get', params: { uri: uri, save_file: false }, id: 1 }) })
			.then(function (r) { return r.json(); }).then(function (j) {
				var res = j && j.result; if (!res || !res.streaming_url) throw new Error('Odysee could not find that video.');
				return odyseeInfo(uri).then(function (i) { return { url: res.streaming_url, title: i.title, thumb: i.thumb }; }, function () { return { url: res.streaming_url, title: '', thumb: '' }; });
			});
		odyCache[it.key] = p; p.catch(function () { delete odyCache[it.key]; });
		return p;
	}

	/* BitChute: its API (no CORS for other sites) gives the plain mp4, which plays in our own <video> with speed control;
	   mes.fm/api/bitchute-media looks it up. Anything wrong -> BitChute's own embed player, as before. */
	var bcCache = {};
	function bitchuteGet(it) {
		if (bcCache[it.key]) return bcCache[it.key];
		var p = fetch('/api/bitchute-media?id=' + encodeURIComponent(it.id), { credentials: 'omit' })
			.then(function (r) { if (!r.ok) throw new Error('no file'); return r.json(); })
			.then(function (j) { if (!j || !j.url) throw new Error('no file'); return { url: j.url, title: j.title || '', thumb: j.thumb || '' }; });
		bcCache[it.key] = p; p.catch(function () { delete bcCache[it.key]; });
		return p;
	}
	function bcFallback(g) {
		if (g !== gen || !cur) return;
		if (cur.k === 'x') W.noX[cur.key] = 1; else W.noBC[cur.key] = 1; var p = position(); play(cur, p && p.pos > 1 ? { t: Math.floor(p.pos) } : {});
	}

	/* X: X's syndication API (CORS only for X's own embed) gives the post's mp4 files; mes.fm/api/x-media looks them up and
	   the file plays in our own <video>. video.twimg.com answers 403 to any other site's Referer, so while an X video is
	   showing the page sends no Referer (meta referrer; YouTube / Vimeo / embeds set their own referrerPolicy on the frame).
	   No video file -> X's own embed (dark card on the black stage), with the post's text as the title. */
	var xCache = {};
	function xGet(it) {
		if (xCache[it.key]) return xCache[it.key];
		var p = fetch('/api/x-media?id=' + encodeURIComponent(it.id), { credentials: 'omit' })
			.then(function (r) { if (!r.ok) throw new Error('no info'); return r.json(); })
			.then(function (j) { if (!j) throw new Error('no info'); return { url: j.url || '', variants: j.variants || [], title: j.title || '', thumb: j.thumb || '', gif: !!j.gif }; });
		xCache[it.key] = p; p.catch(function () { delete xCache[it.key]; });
		return p;
	}
	function xFile(it) {
		return xGet(it).then(function (i) {
			if (!i.url) { if (i.title || i.thumb) setMeta(it.key, i.title, i.thumb); throw new Error('no file'); }
			var st = $('wt-stage'), px = Math.round(((st && st.clientWidth) || 960) * (window.devicePixelRatio || 1));
			var qs = W.qList(i.variants), q = W.qPick(qs, S.vq), url = q ? q.url : W.xPick(i.variants, px) || i.url;
			return { url: url, title: i.title, thumb: i.thumb, gif: i.gif, qs: qs, auto: W.xPick(i.variants, px) || i.url };
		});
	}
	var refMeta = null;
	function noReferrer(on) {
		if (!refMeta) { if (!on) return; refMeta = document.createElement('meta'); refMeta.name = 'referrer'; document.head.appendChild(refMeta); }
		refMeta.content = on ? 'no-referrer' : 'strict-origin-when-cross-origin';
	}

	/* Vimeo: title / thumbnail from its oEmbed (CORS-open); the player is Vimeo's iframe driven by its player.js API */
	var VIMEO_JS = 'https://cdn.jsdelivr.net/npm/@vimeo/player@2.25.1/dist/player.min.js', vmLoading = null, vmMetaC = {};
	function vimeoMeta(it) {
		if (vmMetaC[it.key]) return vmMetaC[it.key];
		var p = fetch('https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(it.u.split('#')[0]), { credentials: 'omit' })
			.then(function (r) { if (!r.ok) throw new Error('no info'); return r.json(); })
			.then(function (j) { return { title: j.title || '', thumb: String(j.thumbnail_url || '').replace(/_\d+x\d+(?=\?|$)/, '_640x360').replace(/-d_\d+x\d+/, '-d_640x360') }; });
		vmMetaC[it.key] = p; p.catch(function () { delete vmMetaC[it.key]; });
		return p;
	}
	function vimeoApi() {
		if (window.Vimeo && Vimeo.Player) return Promise.resolve();
		return vmLoading || (vmLoading = loadScript(VIMEO_JS).catch(function (e) { vmLoading = null; throw new Error('Vimeo\'s player could not be loaded (a blocker may be stopping it).'); }));
	}

	/* ---------- the player ---------- */
	var cur = null, gen = 0, yt = null, vm = null, vid = null, hls = null, saveT = 0, rateNote = 0;
	/* YouTube's embed stops at 2x; the MES Video Speed Controller extension (1.3+) runs inside YouTube's frame and sets the
	   video's own speed when asked (ytBr = its last answer for the current player, null = no answer yet) */
	var ytBr = null, ytSped = false;
	function ytFrame() { try { var f = yt && yt.getIframe && yt.getIframe(); return f && f.contentWindow; } catch (e) { return null; } }
	function ytPost(msg) { var w = ytFrame(); if (w) try { w.postMessage(msg, '*'); } catch (e) {} }
	function ytFast() { return ytBr && ytBr.video; }
	window.addEventListener('message', function (e) {
		var d = e.data; if (!d || d.mesvs !== 'ack' || !yt || e.source !== ytFrame()) return;
		var first = !ytBr; ytBr = d;
		if (first && d.video && S.rate > W.ytMax) ytPost({ mesvs: 'rate', r: S.rate });
		syncSpeed();
	});
	function ytMaxNow() { return ytFast() ? W.SPEED_MAX : W.ytMax; }
	function ytRate(r) { return Math.max(0.25, Math.min(ytMaxNow(), r)); }
	function histRec(it) { var i = W.indexOf(S.hist, it.key); return i < 0 ? null : S.hist[i]; }
	function teardown() {
		clearInterval(saveT); saveT = 0;
		qSrc = null; ytOwnOff(); if (vid || hls || yt) setTimeout(paintQ, 0);
		capSrc = null; if (aiJob) aiJob.cancel = true; aiCapHide();
		if (yt) { try { yt.destroy(); } catch (e) {} yt = null; } ytBr = null; ytSped = false;
		if (vm) { try { vm.p.destroy(); } catch (e) {} vm = null; }
		if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
		if (vid) { try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch (e) {} vid = null; }
		setStage('');
	}
	function setStage(h) { $('wt-stage').innerHTML = h; zoomLayer(); }
	function position() {
		try { if (yt && yt.getCurrentTime) return { pos: yt.getCurrentTime() || 0, dur: yt.getDuration() || 0 }; } catch (e) {}
		if (vm) return { pos: vm.pos, dur: vm.dur };
		if (vid) return { pos: vid.currentTime || 0, dur: isFinite(vid.duration) ? vid.duration : 0 };
		return null;
	}
	function remember() {
		if (!cur || S.histOn === false) return; var p = position(); if (!p || (!p.pos && !p.dur)) return;
		S.hist = W.touch(S.hist, cur, p.pos, p.dur); save(); if (S.tab === 'hist') renderListSoon();
	}
	window.addEventListener('pagehide', remember);
	// coming back from another app / the home screen (phones): YouTube and some browsers start the video again at 1x
	// while still saying 2x, so put the chosen speed back after every return
	var visAt = 0, nudgeAt = 0;
	function reapplySpeed() {
		if (holdOn || !cur) return;
		if (vid && Math.abs(vid.playbackRate - S.rate) > 0.001) { try { vid.defaultPlaybackRate = S.rate; vid.playbackRate = S.rate; } catch (e) {} }
		if (vm) { try { vm.p.setPlaybackRate(W.vmSpeed(S.rate)).catch(function () {}); } catch (e) {} }
		if (yt && yt.setPlaybackRate) {
			var r = W.ytSpeed(S.rate);
			if (Date.now() - nudgeAt < 5000) return syncSpeed();
			ytSped = false; // the next "playing" nudges it again
			try { if (yt.getPlayerState && yt.getPlayerState() === 1 && Math.abs(r - 1) > 0.001) { ytSped = true; nudgeAt = Date.now(); yt.setPlaybackRate(1); setTimeout(function () { try { if (!holdOn) yt.setPlaybackRate(W.ytSpeed(S.rate)); } catch (e) {} }, 60); } } catch (e) {}
			if (ytFast()) ytPost({ mesvs: 'rate', r: S.rate });
		}
		syncSpeed();
	}
	document.addEventListener('visibilitychange', function () {
		visAt = Date.now();
		if (document.hidden) { remember(); if (yt) ytSped = false; return; }
		[250, 1200, 3000].forEach(function (ms) { setTimeout(reapplySpeed, ms); });
	});
	window.addEventListener('pageshow', function (e) { if (e.persisted) { visAt = Date.now(); setTimeout(reapplySpeed, 250); } });

	function play(it, opts) {
		opts = opts || {};
		remember();
		var j = W.indexOf(S.q, it.key);
		if (j < 0) { S.q = S.q.slice(); S.q.splice(Math.max(0, S.i + 1), 0, it); j = Math.max(0, S.i + 1); }
		S.i = j; cur = S.q[j]; save();
		var g = ++gen; teardown(); ytCcSure = false; ytCcTill = Date.now() + 15000; ytHand(false);
		var stage = $('wt-stage'), mode = W.mode(cur), start = opts.t != null ? opts.t : W.resumeAt(cur, histRec(cur));
		noReferrer(mode === 'xvid');
		showMeta(); renderList(); needMeta(cur);
		if (cur.pv && mode === 'yt') { failed('This video is private. YouTube only plays private videos on youtube.com, signed in to an account that may see it.'); syncSpeed(); return; }
		if (S.histOn !== false) { S.hist = W.touch(S.hist, cur, start, (histRec(cur) || {}).dur || 0); save(); }
		if (WHOST && WHOST.outside && WHOST.outside(mode)) {   // the iPhone app: YouTube refuses to play inside an app's own page, so it plays on mes.fm/watch in the in-app browser
			var ou = W.shareUrl('https://mes.fm/watch', [cur], start || 0);
			setStage('<div class="wt-empty"><b>' + esc(W.label(cur)) + '</b><span>YouTube only plays on a website, so this opens mes.fm/watch in a window over the app.</span><a class="tu-btn tu-btn--primary" href="' + esc(ou) + '" target="_blank" rel="noopener">▶&#xFE0E; Play it</a></div>');
			WHOST.open(ou); syncSpeed(); return;
		}
		if (mode === 'yt') {
			var holder;
			if (S.priv) {
				// our own frame, loaded without the person's cookies (credentialless: Chromium browsers), so nothing reaches their YouTube history
				holder = document.createElement('iframe'); holder.id = 'wt-yt'; holder.setAttribute('credentialless', ''); try { holder.credentialless = true; } catch (e) {}
				holder.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media'; holder.allowFullscreen = true; holder.title = W.label(cur);
				holder.referrerPolicy = 'strict-origin-when-cross-origin';
				holder.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(cur.id) + '?enablejsapi=1&rel=0&playsinline=1&iv_load_policy=3&autoplay=1' + (S.cc ? '&cc_load_policy=1' : '') + '&start=' + (start || 0) + '&origin=' + encodeURIComponent(location.origin);
			} else { holder = document.createElement('div'); holder.id = 'wt-yt'; }
			stage.appendChild(holder);
			ensureYT().then(function () {
				if (g !== gen) return;
				yt = new YT.Player('wt-yt', { host: S.priv ? 'https://www.youtube-nocookie.com' : 'https://www.youtube.com', videoId: cur.id, width: '100%', height: '100%',
					playerVars: { rel: 0, playsinline: 1, modestbranding: 1, autoplay: 1, start: start || 0, iv_load_policy: 3, cc_load_policy: S.cc ? 1 : 0 },
					events: {
						onReady: function (e) { if (g !== gen) return; try { var ar = e.target.getAvailablePlaybackRates && e.target.getAvailablePlaybackRates(); if (ar && ar.length) W.ytMax = Math.max(2, Math.max.apply(null, ar)); } catch (x) {} ytNote(); [0, 700, 2000, 5000].forEach(function (ms) { setTimeout(function () { if (g === gen && !ytBr) ytPost({ mesvs: 'ping' }); }, ms); }); try { e.target.setPlaybackRate(W.ytSpeed(S.rate)); e.target.playVideo(); var d = e.target.getVideoData(); if (d && d.title) setMeta(cur.key, d.title, cur.th); } catch (x) {} syncSpeed(); },
						onStateChange: function (e) {
							if (g !== gen) return;
							if (e.data === 0) ended();
							if (e.data === 1) { [0, 600, 1800].forEach(function (ms) { setTimeout(function () { if (g === gen) ytCcStart(); }, ms); }); ytPeek(1); } else ytPeek(e.data === 2 ? 3200 : 0);
							// YouTube accepts the speed before playing and reports it, but starts the video at 1x anyway (seen after reopening
							// the page): once it really plays, nudge it to 1x and back so the speed sticks
							if (e.data === 1 && !ytSped) { ytSped = true; nudgeAt = Date.now(); var r = W.ytSpeed(S.rate), P = e.target; if (Math.abs(r - 1) > 0.001 && !holdOn) { try { P.setPlaybackRate(1); } catch (x) {} setTimeout(function () { if (g === gen && !holdOn) { try { P.setPlaybackRate(W.ytSpeed(S.rate)); } catch (x) {} if (ytFast()) ytPost({ mesvs: 'rate', r: S.rate }); syncSpeed(); } }, 60); } }
						},
						onApiChange: function () { if (g === gen) ytCcStart(); },
						onError: function (e) { if (g === gen) failed(e && (e.data === 100 || e.data === 5) ? 'YouTube says this video is unavailable (removed or private).' : 'YouTube would not play this video here (the owner may have turned off playing on other sites).'); }
					} });
				saveT = setInterval(remember, 5000); paintQ();
			}, function (e) { if (g === gen) failed(e.message); });
		} else if (mode === 'hls' || mode === 'odysee' || mode === 'file' || mode === 'local' || mode === 'bitchute' || mode === 'xvid') {
			setStage('<p class="wt-loading">' + (mode === 'local' ? 'Opening the file…' : 'Loading the video…') + '</p>');
			var src = mode === 'local' ? localSrc(cur) : mode === 'hls' ? speakInfo(cur) : mode === 'odysee' ? odyseeGet(cur) : mode === 'bitchute' ? bitchuteGet(cur) : mode === 'xvid' ? xFile(cur) : Promise.resolve({ url: cur.u, title: cur.t });
			src.then(function (info) {
				if (g !== gen) return;
				if (info.title || info.thumb) setMeta(cur.key, info.title, info.thumb);
				var v = document.createElement('video'); v.controls = true; v.setAttribute('controlslist', 'nodownload noplaybackrate noremoteplayback'); v.disablePictureInPicture = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.autoplay = true; v.preload = 'auto';
				if (info.thumb) v.poster = info.thumb;
				if (info.gif) v.loop = true;
				setStage(''); stage.appendChild(v); vid = v;
				if (mode === 'hls') speakSubs(info, g);
				if (mode === 'xvid' && info.qs) qFiles(v, info, g);
				v.defaultPlaybackRate = S.rate; v.playbackRate = S.rate;
				v.addEventListener('loadedmetadata', function () { if (start && start < (v.duration || 1e9) - 5) v.currentTime = start; v.defaultPlaybackRate = S.rate; v.playbackRate = S.rate; }, { once: true });
				// a (re)load resets the speed to the default on some browsers / hls.js: set it again once it really plays
				v.addEventListener('playing', function () { if (g === gen && !holdOn && Math.abs(v.playbackRate - S.rate) > 0.001) { v.defaultPlaybackRate = S.rate; v.playbackRate = S.rate; } });
				v.addEventListener('ended', function () { if (g === gen) ended(); });
				v.addEventListener('loadeddata', function () { if (g === gen) { applyCC(true); paintCC(); paintCapOpt(); } });
				v.addEventListener('webkitbeginfullscreen', function () { if (g === gen) applyCC(true); }); v.addEventListener('webkitendfullscreen', function () { if (g === gen) applyCC(true); });
				v.addEventListener('ratechange', function () { if (g === gen && !holdOn && Math.abs(v.playbackRate - S.rate) > 0.001) { if (document.hidden || Date.now() - visAt < 4000) { setTimeout(reapplySpeed, 50); return; } S.rate = v.playbackRate; save(); syncSpeed(); } });
				v.addEventListener('error', function () { if (g !== gen) return; if (mode === 'bitchute' || mode === 'xvid') bcFallback(g); else if (!hls && info.relay && v.src !== info.relay) { v.src = info.relay; var pr2 = v.play(); if (pr2 && pr2.catch) pr2.catch(function () {}); } else failed(mode === 'local' ? 'This browser can\'t play this kind of file (' + (String(cur.t).split('.').pop() || 'file').toUpperCase() + '). MP4, WebM, MP3 and M4A play everywhere.' : 'This browser could not play the video file.'); });
				if (mode === 'local' && !cur.th) grabThumb(v, g);
				if (mode === 'hls' && !(window.MESYA && MESYA.hlsNative ? MESYA.hlsNative(v) : v.canPlayType('application/vnd.apple.mpegurl'))) {
					return (window.Hls ? Promise.resolve() : loadScript(HLS_URL)).then(function () {
						if (g !== gen) return; if (!window.Hls || !Hls.isSupported()) throw new Error('This browser can\'t play 3Speak videos here.');
						hls = new Hls();
						hls.on(Hls.Events.MANIFEST_PARSED, function () { if (g === gen && hls) qHls(hls); }); hls.on(Hls.Events.LEVEL_SWITCHED, function () { if (g === gen) paintQ(); });
						hls.loadSource(info.url); hls.attachMedia(v);
						var relayed = false;
						hls.on(Hls.Events.ERROR, function (ev, d) {
							if (!d || !d.fatal || g !== gen) return;
							if (info.relay && !relayed) { relayed = true; var t0 = v.currentTime || 0; hls.loadSource(info.relay); if (t0 > 1) v.addEventListener('loadedmetadata', function () { v.currentTime = t0; }, { once: true }); return; }
							failed('3Speak stopped sending the video.');
						});
					});
				}
				v.src = info.url;
				var pr = v.play(); if (pr && pr.catch) pr.catch(function () {});
			}).catch(function (e) { if (g !== gen) return; if (mode === 'bitchute' || mode === 'xvid') bcFallback(g); else if (e && e.missing) localMissing(g); else failed(e.message); });
			saveT = setInterval(remember, 5000);
		} else if (mode === 'vimeo') {
			var vf = document.createElement('iframe'); vf.src = cur.e.replace('#', (cur.e.indexOf('?') < 0 ? '?' : '&') + 'autoplay=1#');
			vf.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media'; vf.allowFullscreen = true; vf.referrerPolicy = 'strict-origin-when-cross-origin'; vf.title = W.label(cur);
			if (vf.src.indexOf('autoplay=1') < 0) vf.src += '&autoplay=1';
			stage.appendChild(vf);
			vimeoMeta(cur).then(function (i) { if (g === gen) setMeta(cur.key, i.title, i.thumb); }, function () {});
			vimeoApi().then(function () {
				if (g !== gen) return;
				var P = new Vimeo.Player(vf), me = vm = { p: P, pos: 0, dur: 0, rate: 1, paused: true };
				P.on('timeupdate', function (d) { me.pos = d.seconds || 0; if (d.duration) me.dur = d.duration; });
				P.on('play', function () { me.paused = false; }); P.on('pause', function () { me.paused = true; });
				P.on('ended', function () { me.paused = true; if (g === gen) ended(); });
				P.on('playbackratechange', function (d) { me.rate = d.playbackRate || 1; if (g === gen && !holdOn && Math.abs(me.rate - W.vmSpeed(S.rate)) > 0.001) { S.rate = me.rate; save(); } syncSpeed(); });
				P.ready().then(function () {
					if (g !== gen) return;
					P.getDuration().then(function (d) { me.dur = d || 0; if (start && start < me.dur - 5) P.setCurrentTime(start).catch(function () {}); }).catch(function () {});
					if (Math.abs(S.rate - 1) > 0.001) setRate(S.rate);
				}).catch(function () {});
			}).catch(function (e) { if (g === gen) toast(e.message); });
			saveT = setInterval(remember, 5000);
		} else if (mode === 'embed') {
			var f = document.createElement('iframe'); if (S.priv) { f.setAttribute('credentialless', ''); try { f.credentialless = true; } catch (e) {} } f.src = cur.e;
			if (cur.k === 'x') f.src = cur.e + '&theme=dark';   // the stage is black: X's dark card instead of a white one f.allow = 'autoplay; fullscreen; picture-in-picture; encrypted-media'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = W.label(cur);
			stage.appendChild(f);
		} else {
			setStage('<div class="wt-empty"><b>This link can\'t be played here.</b><span>' + (cur.k === 'rumble' ? 'Rumble only lets other sites play its <em>Embed</em> link (on Rumble: Share, then Embed). ' : cur.k === 'odysee' ? 'That is an Odysee channel, not a video. ' : '') +
				'</span><a class="tu-btn tu-btn--primary" href="' + esc(cur.u) + '" target="_blank" rel="noopener">Open it on ' + esc(W.siteName(cur)) + ' ↗&#xFE0E;</a></div>');
		}
		syncSpeed(); paintCapOpt(); paintQ();
		if (S.cm) loadComments();
		if (S.pz !== false && !S.pzHint && !(finePtr && finePtr.matches) && /^(yt|hls|odysee|file|local|bitchute|xvid)$/.test(mode)) { S.pzHint = 1; save(); setTimeout(function () { toast('Tap the video to play / pause · pinch or double-tap to zoom'); }, 1500); }
	}
	function failed(text) {
		var stage = $('wt-stage');
		setStage('<div class="wt-empty"><b>' + esc(text) + '</b>' + (W.isLocal(cur) ? '<a class="tu-btn tu-btn--ghost" href="/convert-video" target="_blank" rel="noopener">Convert it to MP4 in the Video Converter ↗&#xFE0E;</a>' : '<a class="tu-btn tu-btn--ghost" href="' + esc(cur.u) + '" target="_blank" rel="noopener">Open it on ' + esc(W.siteName(cur)) + ' ↗&#xFE0E;</a>') +
			(S.i < S.q.length - 1 ? '<button type="button" class="tu-btn tu-btn--primary" data-act="next">Play the next one ⏭&#xFE0E;</button>' : '') + '</div>');
	}
	function ended() {
		if (cur && S.histOn !== false) { var p = position(); S.hist = W.touch(S.hist, cur, p ? p.dur : 0, p ? p.dur : 0); save(); }
		if (S.auto && S.i < S.q.length - 1) go(1);
		else { renderList(); toast(S.i < S.q.length - 1 ? 'Finished. Press ⏭ for the next one.' : 'That was the last one in Up next.'); }
	}
	function go(d) {
		var j = S.i + d; if (j < 0 || j >= S.q.length) { toast(d > 0 ? 'Nothing more in Up next' : 'This is the first one'); return; }
		play(S.q[j]);
	}
	var ytLoading = null;
	function ensureYT() {
		if (window.YT && window.YT.Player) return Promise.resolve();
		if (ytLoading) return ytLoading;
		ytLoading = new Promise(function (res, rej) {
			var prev = window.onYouTubeIframeAPIReady; window.onYouTubeIframeAPIReady = function () { if (prev) try { prev(); } catch (e) {} res(); };
			loadScript('https://www.youtube.com/iframe_api').catch(function () { ytLoading = null; rej(new Error('YouTube\'s player could not be loaded (a blocker may be stopping it).')); });
		});
		return ytLoading;
	}
	function showMeta() {
		var has = !!cur;
		$('wt-title').textContent = has ? W.label(cur) : '';
		$('wt-sub').textContent = has ? W.siteName(cur) + (W.isLocal(cur) && cur.sz ? ' · ' + W.size(cur.sz) : '') + (S.q.length > 1 ? ' · ' + (S.i + 1) + ' of ' + S.q.length + ' in Up next' : '') : '';
		var lo = has && W.isLocal(cur), o = $('wt-open'); o.hidden = !has || lo; if (has && !lo) o.href = cur.u;
		$('wt-copy').hidden = !has || lo; $('wt-star').hidden = !has;
		if (has) { var st = W.indexOf(S.saved, cur.key) >= 0; $('wt-star').textContent = st ? '★' : '☆'; $('wt-star').setAttribute('aria-pressed', String(st)); $('wt-star').title = st ? 'Remove from Saved' : 'Save for later'; }
		$('wt-prev').disabled = !has || S.i <= 0; $('wt-next').disabled = !has || S.i >= S.q.length - 1;
		if (has) document.title = W.label(cur) + ' · MES Watch';
	}

	/* ---------- speed ---------- */
	function setRate(r) {
		r = Math.round(Math.max(0.25, Math.min(W.SPEED_MAX, r)) * 100) / 100; S.rate = r; save();
		if (vid) { try { vid.playbackRate = r; } catch (e) {} if (r > 4 && Date.now() - rateNote > 4000) { rateNote = Date.now(); toast('Above 4× most browsers turn the sound off'); } }
		if (vm) { vm.p.setPlaybackRate(W.vmSpeed(r)).catch(function () { if (Date.now() - rateNote > 4000) { rateNote = Date.now(); toast('The owner of this Vimeo video has turned off speed control'); } }); if ((r < 0.5 || r > 2) && Date.now() - rateNote > 4000) { rateNote = Date.now(); toast('Vimeo\'s player goes from 0.5× to 2×'); } }
		if (yt && yt.setPlaybackRate) { try { yt.setPlaybackRate(W.ytSpeed(r)); } catch (e) {} if (ytFast()) ytPost({ mesvs: 'rate', r: r }); else if (r > W.ytMax && Date.now() - rateNote > 4000) { rateNote = Date.now(); toast('YouTube\'s embedded player stops at ' + W.ytMax + '×. Add the free MES Video Speed Controller (mes.fm/videospeed) to go up to 16× here.'); } }
		syncSpeed();
	}
	// 0.05 steps (snapped to the 0.05 grid so 1.07 goes to 1.10 / 1.05)
	function step(dir) {
		// start from the speed the player really uses (YouTube stops at 2x, Vimeo at 0.5x-2x), not a higher saved one
		var m = cur && W.mode(cur), base = m === 'yt' ? ytRate(S.rate) : m === 'vimeo' ? W.vmSpeed(S.rate) : S.rate;
		var q = base / 0.05, n = dir > 0 ? Math.floor(q + 1e-6) + 1 : Math.ceil(q - 1e-6) - 1;
		setRate(n * 0.05);
	}
	// press and hold = repeat (after 380 ms, then every 90 ms, faster after 1.5 s); the click that follows a press is swallowed,
	// so a keyboard Enter / Space (click with detail 0) still steps once
	function holdRepeat(el, test, fn) {
		var tmr = 0, t0 = 0, eat = false;
		function stop() { clearTimeout(tmr); tmr = 0; }
		function tick() { fn(test.btn); tmr = setTimeout(tick, Date.now() - t0 > 1500 ? 45 : 90); }
		el.addEventListener('pointerdown', function (e) {
			var b = test(e); if (!b || b.disabled || (e.button && e.button !== 0)) return;
			test.btn = b; stop(); eat = true; t0 = Date.now(); fn(b); tmr = setTimeout(tick, 380);
			try { b.setPointerCapture(e.pointerId); } catch (x) {}
		});
		['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { el.addEventListener(ev, stop); });
		el.addEventListener('click', function (e) { if (eat && e.detail !== 0 && test(e)) { eat = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
		el.addEventListener('contextmenu', function (e) { if (test(e)) e.preventDefault(); });
	}
	function syncSpeed() {
		var ok = cur && W.canSpeed(cur), shown = cur && W.mode(cur) === 'yt' ? ytRate(S.rate) : cur && W.mode(cur) === 'vimeo' ? W.vmSpeed(S.rate) : S.rate;
		$('wt-sv').textContent = shown.toFixed(2) + '×'; $('wt-speed').classList.toggle('wt-off', !ok);
		['wt-slower', 'wt-faster', 'wt-sv'].forEach(function (id) { $(id).disabled = !ok; });
		$('wt-speed').title = ok ? 'Speed: S slower, D faster, R normal' : 'This site\'s own player has its own speed setting';
		var sp = document.querySelector('#wt-stage .wt-spd');
		if (sp) { sp.hidden = !ok || spdGone || !!(WHOST && WHOST.outside && WHOST.outside(W.mode(cur))); sp.classList.toggle('wt-spdL', spdLeft()); placeSpd(); sp.querySelector('.wt-spdv').textContent = shown.toFixed(2) + '×'; }
		paintCC();
	}

	/* ---------- captions: our own CC button (YouTube's is out of reach while the picture is zoomed, or under the touch layer) ---------- */
	function ccAble() { var m = cur && W.mode(cur); return m === 'yt' || ((m === 'hls' || m === 'odysee' || m === 'file' || m === 'local' || m === 'bitchute' || m === 'xvid') && !!(vid && vid.textTracks && vid.textTracks.length)); }
	function paintCC() {
		var pip = $('wt-pip'); if (pip) pip.hidden = !(vid && document.pictureInPictureEnabled && vid.requestPictureInPicture);
		var on = !!S.cc, ok = ccAble() || canMakeCaps();
		[$('wt-cc')].concat([].slice.call(document.querySelectorAll('#wt-stage [data-c="cc"]'))).forEach(function (b) {
			if (!b) return; b.setAttribute('aria-pressed', String(on)); b.disabled = !ok;
			b.title = ok && !ccAble() ? 'No captions: make them with speech recognition in your browser' : ok ? (on ? 'Hide captions (Shift+C)' : 'Show captions / subtitles (Shift+C)') : 'This player has no captions the page can switch';
		});
	}
	function ccPick(say) {
		if (!yt || !yt.getOption) return;
		try {
			var tl = yt.getOption('captions', 'tracklist') || [], want = (navigator.language || 'en').slice(0, 2).toLowerCase(), t = null;
			if (!tl.length) { if (say) toast('No captions for this video (or YouTube has not sent them yet)'); return; }
			tl.forEach(function (x) { if (!t && String(x.languageCode || '').slice(0, 2).toLowerCase() === want) t = x; });
			t = t || tl[0]; yt.setOption('captions', 'track', { languageCode: t.languageCode });
			if (say) toast('Captions: ' + (t.displayName || t.languageName || t.languageCode));
		} catch (e) {}
	}
	/* YouTube turns captions on by itself (the choice of the last video, a video whose owner asks for them) and never says whether
	   they are showing: getOption('captions', 'track') names the language even when they are off, and its own CC button sends no
	   message. So S.cc is made true at the start of every video (ytCcStart, until the person touches YouTube's own buttons), and once
	   they have touched them our button asks "on or off?" instead of guessing (ytCcSure = false). */
	var ytCcSure = false, ytCcTill = 0;
	function ytCcSet() {
		if (!yt || !yt.setOption) return;
		try { if (S.cc) ccPick(false); else yt.setOption('captions', 'track', {}); } catch (e) {}
	}
	function ytCcStart() {
		if (Date.now() > ytCcTill) return;
		if (S.cc === undefined && !ytTouch()) return;   // a computer, and our button never used: YouTube's own CC button keeps its say
		ytCcSet(); ytCcSure = true;
	}
	function applyCC(quiet) {
		if (yt && yt.loadModule) {
			ytCcSure = true; ytCcTill = 0;
			try {
				if (S.cc) { yt.loadModule('captions'); var g = gen; setTimeout(function () { if (g === gen && S.cc) ccPick(!quiet); }, 700); }
				else yt.setOption('captions', 'track', {});
			} catch (e) {}
			return;
		}
		if (vid && vid.textTracks) {
			var tt = vid.textTracks, best = capTrack();
			for (var j = 0; j < tt.length; j++) if (tt[j] !== best) tt[j].mode = 'disabled';
			if (best) { best.mode = S.cc ? (vidFs() ? 'showing' : 'hidden') : 'disabled'; placeNative(best); }
			if (S.cc && !best && !quiet) toast('This video has no captions');
			paintCap();
		}
	}

	/* ---------- captions in our own <video> (3Speak, Odysee, files): drawn by the page in a box that can be dragged or placed
	   top / middle / bottom (Options -> Captions). 3Speak keeps its subtitles outside the video: translate.3speak.tv lists them
	   per video ({lang, cid} SRT files on IPFS), the same list 3Speak's own player reads. In the video element's own full screen
	   (iPhone, the player's ⛶ button) the browser draws them instead, at the same height (cue.line). */
	var CAP_LIST = ['https://translate.3speak.tv', 'https://3speak-translator.okinoko.io'];
	var CAP_FILE = ['https://ipfs-audio.3speak.tv/ipfs/', 'https://checker.3speak.tv/subtitle-proxy/', 'https://hotipfs-3speak-1.b-cdn.net/ipfs/'];
	var LANGS = { en: 'English', es: 'Spanish', fr: 'French', de: 'German', it: 'Italian', pt: 'Portuguese', ru: 'Russian', ja: 'Japanese', ko: 'Korean', zh: 'Chinese', ar: 'Arabic', hi: 'Hindi', nl: 'Dutch', pl: 'Polish', tr: 'Turkish', sv: 'Swedish', vi: 'Vietnamese', id: 'Indonesian', uk: 'Ukrainian', fa: 'Persian', th: 'Thai', tl: 'Filipino', ro: 'Romanian', cs: 'Czech', el: 'Greek', he: 'Hebrew', hu: 'Hungarian' };
	var capSrc = null;   // {g, list: [{lang, cid}], tracks: {lang: TextTrack}} for the 3Speak video playing now

	/* ---------- captions made here (speech recognition in the browser) ----------
	   For our own <video> players with no captions (X, BitChute, Odysee, plain files, files on this computer): the file is read
	   once (X's video.twimg.com and Odysee allow mes.fm to read it; the smallest X version is used), its sound decoded at 16 kHz
	   and turned into timed text by Whisper (transformers.js 3.7.6, same models and browser cache as mes.fm/transcript). Cues
	   are added to a TextTrack block by block, so they show while the rest is still being worked out. Nothing is uploaded. */
	var aiJob = null, aiAsr = null, aiAsrKey = '';
	var AI_TF = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js';
	var AI_MODELS = { tiny: ['onnx-community/whisper-tiny', 'Fast', 40], base: ['onnx-community/whisper-base', 'Better', 80], small: ['onnx-community/whisper-small', 'Best (slow)', 250] };
	function canMakeCaps() {
		var m = cur && W.mode(cur);
		return !!(vid && /^(xvid|bitchute|odysee|file|local)$/.test(m || '') && !(vid.textTracks && vid.textTracks.length) && !aiJob);
	}
	function offerMakeCaps() {
		var o = $('wt-opts'); if (o && !o.open) o.open = true;
		paintCapOpt();
		var box = $('wt-capmake'); if (box) { box.hidden = false; box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); var b = $('wt-capgo'); if (b) b.focus({ preventScroll: true }); }
		toast('This video has no captions: press "Make captions" to make them here');
	}
	function aiCapShow(t, f) {
		var st = $('wt-stage'); if (!st) return;
		var c = st.querySelector('.wt-capjob');
		if (!c) { c = document.createElement('div'); c.className = 'wt-capjob'; c.innerHTML = '<span></span><i><b></b></i><button type="button" title="Stop making captions">✕&#xFE0E;</button>'; c.querySelector('button').onclick = function () { if (aiJob) aiJob.cancel = true; }; ['pointerdown', 'dblclick', 'touchstart'].forEach(function (ev) { c.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); }); st.appendChild(c); }
		c.querySelector('span').textContent = t; c.querySelector('b').style.width = Math.round(Math.max(0, Math.min(1, f || 0)) * 100) + '%';
		var p = $('wt-capprog'); if (p) p.textContent = t;
	}
	function aiCapHide() { var c = document.querySelector('#wt-stage .wt-capjob'); if (c) c.remove(); }
	function aiBytes(it, mode, j) {
		var urlP;
		if (mode === 'local') return fileOf(it, true).then(function (f) { if (!f) throw new Error('The file is not open in this tab any more: drop it again.'); return f.arrayBuffer(); });
		if (mode === 'xvid') urlP = xGet(it).then(function (i) { var v = (i.variants || []).slice().sort(function (a, b) { return (a.br || 0) - (b.br || 0); })[0]; return (v && v.url) || i.url; });
		else urlP = Promise.resolve(vid && /^https?:/.test(vid.currentSrc || '') ? vid.currentSrc : '');
		return urlP.then(function (u) {
			if (!u) throw new Error('This video\'s file can\'t be read by the page.');
			return fetch(u, { credentials: 'omit', referrerPolicy: 'no-referrer' });
		}).then(function (r) {
			if (!r.ok) throw new Error('The video file answered ' + r.status + '.');
			var total = +r.headers.get('content-length') || 0;
			if (total > 700e6) throw new Error('The video file is too big (' + Math.round(total / 1e6) + ' MB) to read in the browser.');
			if (!r.body || !r.body.getReader) return r.arrayBuffer();
			var rd = r.body.getReader(), parts = [], got = 0;
			return (function pump() {
				return rd.read().then(function (x) {
					if (j.cancel) { try { rd.cancel(); } catch (e) {} throw new Error('Cancelled'); }
					if (x.done) { var out = new Uint8Array(got), o = 0; parts.forEach(function (p) { out.set(p, o); o += p.length; }); return out.buffer; }
					parts.push(x.value); got += x.value.length;
					aiCapShow('Reading the video… ' + (got / 1e6).toFixed(0) + (total ? ' of ' + (total / 1e6).toFixed(0) : '') + ' MB', total ? 0.3 * got / total : 0.1);
					return pump();
				});
			})();
		});
	}
	function aiDecode(buf) {
		var C = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!C) return Promise.reject(new Error('This browser can\'t decode sound.'));
		var ctx = new C(1, 16000, 16000);
		return new Promise(function (res, rej) { var p = ctx.decodeAudioData(buf, res, function () { rej(new Error('No sound could be read from this video.')); }); if (p && p.then) p.then(res, function () { rej(new Error('No sound could be read from this video.')); }); }).then(function (ab) {
			var n = ab.length, out = new Float32Array(n), ch = ab.numberOfChannels;
			for (var c = 0; c < ch; c++) { var d = ab.getChannelData(c); for (var i = 0; i < n; i++) out[i] += d[i] / ch; }
			return out;
		});
	}
	function aiLoad(model, j) {
		var M = AI_MODELS[model] || AI_MODELS.base, dyn = new Function('u', 'return import(u)');
		var gpuP = navigator.gpu ? navigator.gpu.requestAdapter().then(function (a) { return !!a; }, function () { return false; }) : Promise.resolve(false);
		return gpuP.then(function (gpu) {
			var key = M[0] + (gpu ? '|gpu' : '|cpu'); if (aiAsr && aiAsrKey === key) return aiAsr;
			aiCapShow('Loading speech recognition…', 0.3);
			return dyn(AI_TF).catch(function () { return dyn('https://unpkg.com/@huggingface/transformers@3.7.6/dist/transformers.min.js'); }).then(function (T) {
				var files = {}, cb = function (p) { if (j.cancel || p.status !== 'progress' || !p.file) return; files[p.file] = [p.loaded || 0, p.total || 0]; var a = 0, b = 0; for (var k in files) { a += files[k][0]; b += files[k][1]; } aiCapShow('Downloading the speech model (once; your browser keeps it)… ' + (a / 1e6).toFixed(0) + (b ? ' of ' + (b / 1e6).toFixed(0) : '') + ' MB', 0.3 + (b ? 0.1 * a / b : 0)); };
				var cpu = { device: 'wasm', dtype: 'q8', progress_callback: cb };
				var opts = gpu ? { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, progress_callback: cb } : cpu;
				return T.pipeline('automatic-speech-recognition', M[0], opts).catch(function (e) { if (!gpu) throw e; key = M[0] + '|cpu'; return T.pipeline('automatic-speech-recognition', M[0], cpu); });
			}).then(function (p) { aiAsr = p; aiAsrKey = key; p.__gpu = /gpu/.test(key); return p; });
		});
	}
	function aiFmt(s) { s = Math.max(0, Math.round(s)); var m = Math.floor(s / 60), x = s % 60; return m + ':' + (x < 10 ? '0' : '') + x; }
	function makeCaps() {
		if (aiJob || !canMakeCaps()) return;
		var it = cur, g = gen, mode = W.mode(it), j = aiJob = { cancel: false, cues: [] }, model = S.capModel || 'base';
		paintCC(); paintCapOpt(); $('wt-capgo').disabled = true;
		var stop = function () { if (j.cancel || g !== gen) throw new Error('Cancelled'); };
		aiCapShow('Reading the video…', 0);
		aiBytes(it, mode, j).then(function (buf) { stop(); aiCapShow('Getting the sound out of the video…', 0.3); return aiDecode(buf); }).then(function (audio) {
			stop(); var total = audio.length / 16000;
			if (total < 1) throw new Error('There is almost no sound in this video.');
			return aiLoad(model, j).then(function (p) {
				stop();
				var tr = vid.addTextTrack('subtitles', 'Made here (speech recognition)', ''); tr.mode = 'disabled'; tr.__mes = 1; tr.addEventListener('cuechange', paintCap); j.track = tr;
				var size = 60, ov = 5, s0 = 0, i = 0, t0 = Date.now(), blocks = [];
				while (s0 < total) { var e = Math.min(total, s0 + size); blocks.push({ s: Math.max(0, s0 - (blocks.length ? ov : 0)), e: e, from: blocks.length ? s0 - ov / 2 : 0, to: e >= total ? Infinity : e - ov / 2 }); s0 = e; }
				return (function next() {
					stop(); if (i >= blocks.length) return;
					var b = blocks[i++], done = b.s / total, el = (Date.now() - t0) / 1000, left = done > 0 ? el / done * (1 - done) : 0;
					aiCapShow('Listening (' + (p.__gpu ? 'graphics card' : 'processor') + ')… ' + aiFmt(b.s) + ' of ' + aiFmt(total) + (left ? ' · about ' + aiFmt(left) + ' left' : ''), 0.4 + 0.6 * done);
					return new Promise(function (r) { setTimeout(r, 30); }).then(function () {
						return p(audio.subarray(Math.floor(b.s * 16000), Math.floor(b.e * 16000)), { return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
					}).then(function (r) {
						stop();
						(r.chunks || []).forEach(function (c) {
							var ts = c.timestamp || [0, null], st = (ts[0] || 0) + b.s, en = ts[1] != null ? ts[1] + b.s : st + 3, tx = String(c.text || '').trim();
							if (!tx || /^\[?\(?(music|blank_audio|silence|applause)\)?\]?$/i.test(tx) || st < b.from || st >= b.to || en <= st) return;
							j.cues.push({ s: st, e: en, t: tx });
							try { tr.addCue(new (window.VTTCue || window.TextTrackCue)(st, en, tx)); } catch (x) {}
						});
						if (j.cues.length && !j.shown) { j.shown = true; S.cc = true; save(); applyCC(true); paintCC(); paintCapOpt(); }
						return next();
					});
				})();
			});
		}).then(function () {
			if (!j.cues.length) throw new Error('No speech was found in this video.');
			toast('Captions ready'); aiCapHide();
		}).catch(function (e) {
			aiCapHide();
			if (!/Cancelled/.test(e && e.message)) toast((e && e.message) || 'Captions could not be made');
			else if (g === gen && j.cues.length) toast('Stopped: the captions made so far stay');
		}).then(function () {
			if (aiJob === j) aiJob = null;
			if (g === gen) { $('wt-capgo').disabled = false; var pp = $('wt-capprog'); if (pp) pp.textContent = j.cues.length ? j.cues.length + ' captions made' : ''; $('wt-capsrt').hidden = !j.cues.length; aiLast = j; paintCC(); paintCapOpt(); }
		});
	}
	var aiLast = null;
	function aiSrt() {
		if (!aiLast || !aiLast.cues.length) return;
		var t = function (s) { var ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, x = Math.floor(ms / 1000) % 60, r = ms % 1000; return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x + ',' + ('00' + r).slice(-3); };
		var txt = aiLast.cues.map(function (c, i) { return (i + 1) + '\n' + t(c.s) + ' --> ' + t(c.e) + '\n' + c.t + '\n'; }).join('\n');
		var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' })); a.download = String((cur && cur.t) || 'captions').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80).trim() + '.srt';
		document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
	}
	function langName(l) { l = String(l || ''); return LANGS[l.slice(0, 2).toLowerCase()] || l || 'Captions'; }
	function firstOk(urls, kind) {
		var i = 0;
		function next() { if (i >= urls.length) return Promise.reject(new Error('no ' + kind)); var u = urls[i++];
			return fetch(u, { credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error(r.status); return kind === 'json' ? r.json() : r.text(); }).catch(next); }
		return next();
	}
	function speakSubs(info, g) {
		if (!info.owner || !info.vp) return;
		var path = '/subtitles/' + encodeURIComponent(info.owner) + '/' + encodeURIComponent(info.vp);
		firstOk(CAP_LIST.map(function (b) { return b + path; }), 'json').then(function (list) {
			if (g !== gen || !vid || !Array.isArray(list)) return;
			list = list.filter(function (x) { return x && /^[\w-]{2,12}$/.test(x.lang) && /^[\w]{20,80}$/.test(x.cid); });
			if (!list.length) return;
			capSrc = { g: g, list: list, tracks: {} };
			var want = S.capLang || (navigator.language || 'en').slice(0, 2), pick = list.filter(function (x) { return x.lang === want; })[0] || list.filter(function (x) { return x.lang === 'en'; })[0] || list[0];
			return speakTrack(pick.lang, g, true);
		}).catch(function () {}).then(function () { if (g === gen) { paintCC(); paintCapOpt(); } });
	}
	function speakTrack(lang, g, quiet) {
		if (!capSrc || capSrc.g !== g || !vid) return Promise.resolve();
		if (capSrc.tracks[lang]) { capSrc.cur = lang; applyCC(true); paintCapOpt(); return Promise.resolve(); }
		var it = capSrc.list.filter(function (x) { return x.lang === lang; })[0]; if (!it) return Promise.resolve();
		return firstOk(CAP_FILE.map(function (b) { return b + it.cid; }), 'text').then(function (txt) {
			if (g !== gen || !vid || !capSrc) return;
			var cues = W.parseSubs(txt); if (!cues.length) throw new Error('empty');
			var tr = vid.addTextTrack('subtitles', langName(lang), lang);
			tr.mode = 'disabled';
			cues.forEach(function (c) { try { tr.addCue(new (window.VTTCue || window.TextTrackCue)(c.s, c.e, c.t)); } catch (e) {} });
			tr.__mes = 1; tr.addEventListener('cuechange', paintCap);
			capSrc.tracks[lang] = tr; capSrc.cur = lang;
			applyCC(true); paintCC(); paintCapOpt();
		}).catch(function () { if (!quiet && g === gen) toast('Those captions could not be loaded'); });
	}
	// the text track the overlay reads: the chosen 3Speak language, else the video's own track in the person's language
	function capTrack() {
		if (!vid || !vid.textTracks) return null;
		if (capSrc && capSrc.g === gen && capSrc.cur && capSrc.tracks[capSrc.cur]) return capSrc.tracks[capSrc.cur];
		var tt = vid.textTracks, best = null, want = (S.capLang || navigator.language || 'en').slice(0, 2);
		for (var i = 0; i < tt.length; i++) if (/subtitles|captions/.test(tt[i].kind) && (!best || String(tt[i].language).slice(0, 2) === want)) best = tt[i];
		if (best && !best.__mesw) { best.__mesw = 1; best.addEventListener('cuechange', paintCap); }
		return best;
	}
	function vidFs() { return !!vid && (document.fullscreenElement === vid || document.webkitFullscreenElement === vid || !!vid.webkitDisplayingFullscreen); }
	function placeNative(tr) {
		var c = W.capPlace(S.cap), cues = tr && tr.cues; if (!cues) return;
		for (var i = 0; i < cues.length; i++) { try { cues[i].snapToLines = false; cues[i].line = c.y; cues[i].position = c.x; cues[i].align = 'center'; } catch (e) {} }
	}
	document.addEventListener('fullscreenchange', function () { if (vid) applyCC(true); });
	document.addEventListener('webkitfullscreenchange', function () { if (vid) applyCC(true); });
	function capBox() {
		var st = $('wt-stage'); if (!st) return null;
		var b = st.querySelector('.wt-cap');
		if (!b) {
			b = document.createElement('div'); b.className = 'wt-cap'; b.hidden = true; b.title = 'Drag to move the captions (Options -> Captions for top / middle / bottom)';
			b.innerHTML = '<span class="wt-capt"></span>'; st.appendChild(b); capDrag(b);
		}
		return b;
	}
	var CAP_K = { s: 0.042, m: 0.056, l: 0.072, xl: 0.092 };
	function paintCap() {
		var b = capBox(); if (!b) return;
		var tr = vid && S.cc && !vidFs() ? capTrack() : null, txt = '';
		if (tr && tr.activeCues) for (var i = 0; i < tr.activeCues.length; i++) txt += (txt ? '\n' : '') + String(tr.activeCues[i].text || '').replace(/<[^>]*>/g, '');
		b.hidden = !txt;
		if (!txt) return;
		var c = W.capPlace(S.cap), st = $('wt-stage'), h = st.clientHeight || 300;
		b.style.top = c.y + '%'; b.style.left = c.x + '%';
		b.style.fontSize = Math.max(12, Math.round(h * CAP_K[c.sz])) + 'px';
		var t = b.firstChild; if (t.textContent !== txt) t.textContent = txt;
	}
	window.addEventListener('resize', function () { if (vid) paintCap(); });
	function capDrag(b) {
		var d = null;
		b.addEventListener('pointerdown', function (e) {
			if (e.button) return; e.preventDefault(); e.stopPropagation();
			var r = $('wt-stage').getBoundingClientRect(), c = W.capPlace(S.cap);
			d = { id: e.pointerId, x0: e.clientX, y0: e.clientY, cx: c.x, cy: c.y, w: r.width, h: r.height, moved: false };
			try { b.setPointerCapture(e.pointerId); } catch (x) {} b.classList.add('wt-capdrag');
		});
		b.addEventListener('pointermove', function (e) {
			if (!d || e.pointerId !== d.id) return;
			var dx = e.clientX - d.x0, dy = e.clientY - d.y0; if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
			S.cap = W.capPlace({ x: d.cx + dx / d.w * 100, y: d.cy + dy / d.h * 100, sz: (S.cap || {}).sz });
			// a small pull towards the middle line so it is easy to keep the box centred
			if (Math.abs(S.cap.x - 50) < 2.5) S.cap.x = 50;
			paintCap();
		});
		function end(e) { if (!d || (e && e.pointerId !== d.id)) return; d = null; b.classList.remove('wt-capdrag'); save(); paintCapOpt(); var tr = capTrack(); if (tr) placeNative(tr); }
		b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
		b.addEventListener('click', function (e) { e.stopPropagation(); });
		b.addEventListener('dblclick', function (e) { e.stopPropagation(); S.cap = W.capPlace({ sz: (S.cap || {}).sz }); save(); paintCap(); paintCapOpt(); });
	}
	/* Options -> Captions: language (3Speak's list or the video's tracks), where, size */
	function paintCapOpt() {
		var box = $('wt-capopt'); if (!box) return;
		var c = W.capPlace(S.cap), pos = W.capName(c.y), m = cur && W.mode(cur), own = /^(hls|odysee|file|local|bitchute|xvid)$/.test(m || '');
		[].forEach.call(box.querySelectorAll('[data-cpos]'), function (x) { x.setAttribute('aria-pressed', String(x.dataset.cpos === pos)); });
		[].forEach.call(box.querySelectorAll('[data-csz]'), function (x) { x.setAttribute('aria-pressed', String(x.dataset.csz === c.sz)); });
		var sel = $('wt-caplang'), opts = [];
		if (own && capSrc && capSrc.g === gen) opts = capSrc.list.map(function (x) { return [x.lang, langName(x.lang) + ' (3Speak)']; });
		else if (own && vid && vid.textTracks) for (var i = 0; i < vid.textTracks.length; i++) { var t = vid.textTracks[i]; if (!t.__mes && /subtitles|captions/.test(t.kind)) opts.push([t.language || String(i), t.label || langName(t.language)]); }
		sel.innerHTML = opts.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('');
		$('wt-caplrow').hidden = opts.length < 2;
		$('wt-capmake').hidden = !canMakeCaps() && !aiJob;
		var curL = capSrc && capSrc.g === gen ? capSrc.cur : (capTrack() || {}).language; if (curL) sel.value = curL;
		$('wt-capnote').textContent = m === 'yt' ? 'YouTube draws its own captions inside its player, where this page can\'t move them. On a computer you can drag them with the mouse inside the picture (zoom at 100%); size and colour are in YouTube\'s ⚙ → Subtitles → Options.'
			: (m === 'embed' || m === 'vimeo') ? W.siteName(cur) + '\'s own player draws its captions; this page can\'t move them.'
			: 'Drag the captions on the picture to put them anywhere; double-click them to put them back at the bottom.';
	}
	(function () {
		var box = $('wt-capopt'); if (!box) return;
		box.addEventListener('click', function (e) {
			var b = e.target.closest('[data-cpos],[data-csz]'); if (!b) return;
			var c = W.capPlace(S.cap);
			if (b.dataset.cpos) { c.y = W.CAP_Y[b.dataset.cpos]; c.x = 50; } else c.sz = b.dataset.csz;
			S.cap = c; save(); paintCap(); paintCapOpt(); var tr = capTrack(); if (tr) placeNative(tr);
		});
		$('wt-caplang').onchange = function () {
			var l = this.value; S.capLang = l; save();
			if (capSrc && capSrc.g === gen) { if (!S.cc) { S.cc = true; save(); } speakTrack(l, gen, false); }
			else applyCC(false);
			paintCC();
		};
	})();
	function toggleCC(e) {
		if (yt && !ytCcSure && e && e.currentTarget) { ccAsk(e.currentTarget); return; }
		toggleCC1();
	}
	function ccAsk(btn) {
		var m = $('wt-lmenu'); if (!m.hidden) { closeMenu(); return; }
		m.innerHTML = '<b>YouTube captions</b><button type="button" role="menuitem" data-cc="0">Turn captions off</button><button type="button" role="menuitem" data-cc="1">Turn captions on</button>';
		[].forEach.call(m.querySelectorAll('[data-cc]'), function (b) { b.onclick = function () { S.cc = b.dataset.cc === '1'; save(); applyCC(false); paintCC(); closeMenu(); if (!S.cc) toast('Captions off'); }; });
		openMenu(btn);
	}
	function toggleCC1() { if (!ccAble() && canMakeCaps()) { offerMakeCaps(); return; } if (!ccAble()) { toast('This player has no captions the page can switch'); return; } S.cc = !S.cc; save(); applyCC(false); paintCC(); if (!S.cc) toast('Captions off'); }
	$('wt-cc').onclick = toggleCC;
	$('wt-pip').onclick = function () { if (!vid) return; (document.pictureInPictureElement ? document.exitPictureInPicture() : (function (v) { v.disablePictureInPicture = false; v.addEventListener('leavepictureinpicture', function () { v.disablePictureInPicture = true; }, { once: true }); return v.requestPictureInPicture(); })(vid)).catch(function () { toast('Picture-in-picture is not available for this video'); }); };
	$('wt-capgo').onclick = makeCaps; $('wt-capsrt').onclick = aiSrt;
	$('wt-capmodel').value = S.capModel || 'base'; $('wt-capmodel').onchange = function () { S.capModel = this.value; save(); };
	$('wt-slower').onclick = function () { step(-1); };
	$('wt-faster').onclick = function () { step(1); };
	holdRepeat($('wt-speed'), function (e) { return e.target.closest && e.target.closest('#wt-slower, #wt-faster'); }, function (b) { step(b.id === 'wt-faster' ? 1 : -1); });
	$('wt-sv').onclick = function () { setRate(1); };

	/* ---------- adding links ---------- */
	var taking = false;
	function take(then) {
		if (taking) return;
		var r = W.parseMany($('wt-in').value);
		if (r.channels.length) { r.channels.forEach(function (ch, i) { addChannel(ch, i === r.channels.length - 1); }); if (!r.items.length && !r.playlists.length) { $('wt-in').value = ''; grow(); msg(r.channels.length === 1 ? 'Channel added: its newest videos are below.' : r.channels.length + ' channels added.'); return; } }
		if (!r.items.length && !r.playlists.length) { msg(r.errors.length ? r.errors[0].reason : 'Paste a video link first.'); return; }
		var skipped = r.errors.length ? r.errors.length + ' link' + (r.errors.length > 1 ? 's' : '') + ' skipped (not a web link).' : '';
		msg(skipped); $('wt-in').value = ''; grow();
		if (!r.playlists.length) { then(r.items); return; }
		taking = true; msg('Getting the playlist from YouTube…');
		var all = r.items.slice(), bad = 0, made = [];
		r.playlists.reduce(function (pr, id) {
			return pr.then(function () { return ytPlaylist(id).then(function (pl) {
				all = W.add(all, pl.items);
				// keep it under My playlists (refresh the one imported before, if any)
				var old = S.lists.filter(function (l) { return l.src === id; })[0];
				if (old) { old.items = pl.items; if (pl.title) old.name = pl.title; } else { var nl = W.newList(pl.title || 'YouTube playlist', pl.items); nl.src = id; S.lists.unshift(nl); }
				made.push(pl.title || 'playlist');
			}, function () { bad++; }); });
		}, Promise.resolve()).then(function () {
			taking = false; save();
			msg((made.length ? 'Added "' + made.join('", "') + '" to My playlists. ' : '') + (bad ? bad + ' playlist' + (bad > 1 ? 's' : '') + ' could not be read (private: sign in with Google under My playlists to bring in your own; or a blocker stopped YouTube). ' : '') + skipped);
			if (all.length) then(all); else renderList();
		});
	}
	/* a YouTube playlist's video ids, from YouTube's own player (getPlaylist: up to 200), title from oEmbed */
	function ytPlaylist(id) {
		return ensureYT().then(function () {
			return new Promise(function (res, rej) {
				var box = document.createElement('div'), h = document.createElement('div'), done = false, pl;
				box.style.cssText = 'position:fixed;left:-10000px;top:0;width:320px;height:180px;overflow:hidden;'; box.setAttribute('aria-hidden', 'true');
				box.appendChild(h); document.body.appendChild(box);
				var to = setTimeout(function () { fin(null); }, 20000);
				function fin(ids) {
					if (done) return; done = true; clearTimeout(to); try { pl.destroy(); } catch (e) {} box.remove();
					if (!ids || !ids.length) { rej(new Error('no list')); return; }
					var items = ids.map(function (v) { return W.item('https://www.youtube.com/watch?v=' + v); }).filter(function (x) { return !x.err; });
					fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/playlist?list=' + id), { credentials: 'omit' })
						.then(function (r) { return r.ok ? r.json() : null; }, function () { return null; })
						.then(function (j) { res({ title: (j && j.title) || '', items: items }); });
				}
				pl = new YT.Player(h, { host: 'https://www.youtube-nocookie.com', width: 320, height: 180,
					playerVars: { listType: 'playlist', list: id, autoplay: 0, mute: 1, playsinline: 1 },
					events: {
						onReady: function () { var n = 0; (function poll() { var ids = null; try { ids = pl.getPlaylist(); } catch (e) {} if (ids && ids.length) return fin(ids); if (++n > 60) return fin(null); setTimeout(poll, 250); })(); },
						onError: function () { fin(null); }
					} });
			});
		});
	}
	$('wt-form').addEventListener('submit', function (e) {
		e.preventDefault();
		take(function (items) {
			var at = Math.max(0, S.i + 1), fresh = items.filter(function (x) { return W.indexOf(S.q, x.key) < 0; });
			S.q = S.q.slice(); Array.prototype.splice.apply(S.q, [at, 0].concat(fresh));
			play(items[0]); setTab('q');
		});
	});
	$('wt-qadd').onclick = function () { take(function (items) { queueAdd(items); save(); setTab('q'); showMeta(); toast(addedSay(items)); }); };
	$('wt-sadd').onclick = function () { take(function (items) { S.saved = W.add(S.saved, items, true); save(); setTab('saved'); toast(items.length === 1 ? 'Saved for later' : items.length + ' saved for later'); }); };
	function grow() { var t = $('wt-in'); t.style.height = ''; if (!t.value) return; t.style.height = 'auto'; t.style.height = Math.min(Math.max(t.scrollHeight + 2, t.offsetHeight), 200) + 'px'; }
	$('wt-in').addEventListener('input', grow);
	$('wt-in').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('wt-form').requestSubmit ? $('wt-form').requestSubmit() : $('wt-play').click(); } });

	/* ---------- Latest from: the two MES channels + the person's own (any YouTube channel, through /api/yt-latest) ---------- */
	var latestCh = null, latestCache = {};
	function latestOf(ch) {
		return latestCache[ch] || (latestCache[ch] = fetch('/api/yt-latest?ch=' + encodeURIComponent(ch)).then(function (r) { if (!r.ok) throw new Error(r.status === 400 ? 'That is not a YouTube channel link.' : 'YouTube did not answer.'); return r.json(); }));
	}
	function chPath(ch, id) { return ch === 'mes' || ch === 'mestruth' ? '@' + ch : /^@/.test(ch) ? ch : 'channel/' + (id || ch); }
	function renderChans() {
		$('wt-mychans').innerHTML = S.chans.map(function (c) {
			return '<span class="wt-chipw"><button type="button" class="wt-chip" data-ch="' + esc(c.k) + '" aria-pressed="' + (latestCh === c.k) + '">' + esc(c.n || c.k) + '</button><button type="button" class="wt-chipx" data-chx="' + esc(c.k) + '" title="Remove ' + esc(c.n || c.k) + '" aria-label="Remove ' + esc(c.n || c.k) + '">×</button></span>';
		}).join('');
		document.querySelectorAll('#wt-chans .wt-chip[data-ch]').forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.ch === latestCh)); });
	}
	function addChannel(ch, open) {
		var known = ch === 'mes' || ch === 'mestruth' || S.chans.some(function (c) { return c.k === ch; });
		if (!known) { S.chans = S.chans.concat([{ k: ch, n: '' }]).slice(-30); save(); }
		renderChans();
		if (open) showLatest(ch, true);
	}
	function showLatest(ch, force) {
		var box = $('wt-latest');
		if (latestCh === ch && !force) { latestCh = null; box.hidden = true; renderChans(); return; }
		latestCh = ch; box.hidden = false; box.innerHTML = '<p class="wt-loading">Loading…</p>'; renderChans();
		latestOf(ch).then(function (j) {
			if (latestCh !== ch) return;
			var c = S.chans.filter(function (x) { return x.k === ch; })[0];
			if (c && j.title && c.n !== j.title) { c.n = j.title; save(); renderChans(); }
			var name = j.title || (c && c.n) || ch, all = j.items || [], nShort = all.filter(function (v) { return v.short; }).length;
			var items = all.filter(function (v) { return S.shorts || !v.short; }).map(function (v) { var it = W.item('https://www.youtube.com/watch?v=' + v.id); it.t = v.title; return it; });
			box.innerHTML = '<div class="wt-lhead"><b>' + esc(name) + ' · ' + items.length + ' newest</b><span class="wt-lbtns">' +
				(nShort ? '<label class="wt-check"><input type="checkbox" data-lshorts' + (S.shorts ? ' checked' : '') + '> Shorts (' + nShort + ')</label>' : '') +
				(items.length ? '<button type="button" class="tu-btn tu-btn--ghost" data-lall>+ Add all to Up next</button><button type="button" class="tu-btn tu-btn--ghost" data-lsave>Save as a playlist</button>' : '') +
				'<a class="tu-btn tu-btn--ghost" href="https://www.youtube.com/' + esc(chPath(ch, j.id)) + '/videos" target="_blank" rel="noopener">All videos ↗&#xFE0E;</a></span></div>' +
				(items.length ? '<div class="wt-lgrid">' + items.map(function (it, i) { return '<button type="button" class="wt-lcard" data-li="' + i + '"><img alt="" loading="lazy" src="' + esc(it.th) + '"><span>' + esc(it.t) + '</span></button>'; }).join('') + '</div>' : '<p class="wt-loading">' + (nShort ? 'Only Shorts lately: tick Shorts to see them.' : 'No videos found.') + '</p>');
			box.onclick = function (e) {
				var cd = e.target.closest('[data-li]'); if (cd) { play(items[+cd.dataset.li]); setTab('q'); $('wt-player').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
				if (e.target.closest('[data-lall]')) { S.q = W.add(S.q, items); save(); setTab('q'); showMeta(); toast(items.length + ' added to Up next'); }
				if (e.target.closest('[data-lsave]')) { var l = W.newList(name + ' (newest)', items); S.lists.unshift(l); save(); openList = l.id; setTab('lists'); toast('Saved under My playlists'); }
			};
			box.onchange = function (e) { if (e.target.matches('[data-lshorts]')) { S.shorts = e.target.checked; save(); showLatest(ch, true); } };
		}).catch(function (e) { delete latestCache[ch]; if (latestCh === ch) box.innerHTML = '<p class="wt-loading">' + esc((e && e.message) || 'Could not load the list right now.') + '</p>'; });
	}
	$('wt-chans').addEventListener('click', function (e) {
		var x = e.target.closest('[data-chx]');
		if (x) { var k = x.dataset.chx; S.chans = S.chans.filter(function (c) { return c.k !== k; }); save(); if (latestCh === k) { latestCh = null; $('wt-latest').hidden = true; } renderChans(); return; }
		var b = e.target.closest('.wt-chip[data-ch]'); if (b) showLatest(b.dataset.ch);
	});
	$('wt-chadd').onclick = function () {
		var t = prompt('Paste a YouTube channel link, or its @handle:', '@'); if (!t) return;
		var ch = W.channelRef(t.trim()) || W.channelRef('@' + t.trim().replace(/^@/, ''));
		if (!ch) { toast('That is not a YouTube channel link or @handle'); return; }
		addChannel(ch, true);
	};
	renderChans();

	/* ---------- lists ---------- */
	function setTab(t) { if (t !== S.tab || t === 'lists') { selMode = false; sel = {}; selAnchor = null; } if (t !== 'lists') openList = null; S.tab = t; save(); document.querySelectorAll('.wt-tab').forEach(function (b) { b.setAttribute('aria-selected', String(b.dataset.tab === t)); }); renderList(); }
	document.querySelectorAll('.wt-tab').forEach(function (b) { b.onclick = function () { setTab(b.dataset.tab); }; });
	function listOf(t) { if (t === 'lists') { var l = openList && W.findList(S.lists, openList); return l ? l.items : S.lists; } return t === 'saved' ? S.saved : t === 'hist' ? S.hist : S.q; }
	function inList() { return S.tab === 'lists' && openList && W.findList(S.lists, openList); }
	/* the Up next list beside the picture (Fill window / full screen with the side panel showing) */
	function renderPq() {
		var box = $('wt-pq'); if (!box) return;
		$('wt-pqn').textContent = S.q.length;
		var L = S.q, ci = cur ? W.indexOf(L, cur.key) : -1;
		$('wt-pql').innerHTML = !L.length ? '<p class="wt-none">Up next is empty.</p>' : L.map(function (it, i) {
			var h = histRec(it), sub = W.siteName(it) + (h && h.dur ? ' · ' + (W.done(h) ? 'watched' : W.fmt(h.pos) + ' / ' + W.fmt(h.dur)) : '');
			return '<button type="button" class="wt-pqi' + (i === ci ? ' wt-cur' : '') + '" data-pq="' + i + '"' + (i === ci ? ' aria-current="true"' : '') + '>' +
				'<span class="wt-pqth">' + (it.th ? '<img alt="" loading="lazy" src="' + esc(it.th) + '">' : '') + (i === ci ? '<i>▶&#xFE0E;</i>' : '') + '</span>' +
				'<span class="wt-pqt"><b>' + esc(W.label(it)) + '</b><small>' + esc(sub) + '</small></span></button>';
		}).join('');
		if (ci >= 0 && !box._userScroll) { var el = $('wt-pql').children[ci]; if (el) requestAnimationFrame(function () { var l = $('wt-pql'); l.scrollTop = Math.max(0, el.offsetTop - l.offsetTop - l.clientHeight / 2 + el.offsetHeight / 2); }); }
	}
	$('wt-pql').addEventListener('click', function (e) { var b = e.target.closest('[data-pq]'); if (!b) return; var it = S.q[+b.dataset.pq]; if (it) play(it); });
	$('wt-pql').addEventListener('scroll', function () { var box = $('wt-pq'); box._userScroll = true; clearTimeout(box._us); box._us = setTimeout(function () { box._userScroll = false; }, 4000); }, { passive: true });
	$('wt-pqup').onclick = function () { $('wt-pql').scrollBy({ top: -$('wt-pql').clientHeight * 0.8, behavior: 'smooth' }); };
	$('wt-pqdn').onclick = function () { $('wt-pql').scrollBy({ top: $('wt-pql').clientHeight * 0.8, behavior: 'smooth' }); };

	/* undo for removals: a copy of the lists from just before, put back as it was */
	function snap() { return JSON.stringify({ q: S.q, saved: S.saved, hist: S.hist, lists: S.lists }); }
	function undoTo(copyOf, what) {
		toast(what, function () {
			var d = JSON.parse(copyOf), ck = cur && cur.key;
			S.q = d.q; S.saved = d.saved; S.hist = d.hist; S.lists = d.lists;
			S.i = ck ? W.indexOf(S.q, ck) : -1; if (S.i >= 0) cur = S.q[S.i];
			if (openList && !W.findList(S.lists, openList)) openList = null;
			save(); renderList(); showMeta(); toast('Put back');
		});
	}

	var selMode = false, sel = {}, selAnchor = null, shownKeys = [];
	var rlT = 0; function renderListSoon() { clearTimeout(rlT); rlT = setTimeout(renderList, 60); }
	function renderList() {
		renderPq();
		$('wt-nq').textContent = S.q.length; $('wt-ns').textContent = S.saved.length; $('wt-nh').textContent = S.hist.length; $('wt-nl').textContent = S.lists.length;
		var L = listOf(S.tab), box = $('wt-list'), now = Date.now(), ol = inList();
		$('wt-lnew').hidden = S.tab === 'hist' || !!ol;
		$('wt-lnew').textContent = S.tab === 'saved' ? '💾\uFE0E Save Saved as a playlist' : S.tab === 'q' ? '💾\uFE0E Save Up next as a playlist' : '+ New playlist from Up next';
		var yb = $('wt-ytacct'), ytOn = S.tab === 'lists' && !ol; if (yb) { if (ytOn && yb.hidden && ytApi && ytApi.shown) ytApi.shown(); yb.hidden = !ytOn; } $('wt-histwrap').hidden = S.tab !== 'hist'; $('wt-histon').checked = S.histOn !== false;
		$('wt-qopts').hidden = S.tab !== 'q'; [].forEach.call($('wt-qopts').querySelectorAll('[data-qat]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.qat === (S.qAt || 'end'))); }); [].forEach.call($('wt-qopts').querySelectorAll('[data-qrev]'), function (b) { b.setAttribute('aria-pressed', String((b.dataset.qrev === '1') === !!S.qRev)); });
		var listIdx = S.tab === 'lists' && !ol; if (listIdx || !L.length) selMode = false;
		$('wt-selbtn').hidden = listIdx || !L.length; $('wt-selbtn').setAttribute('aria-pressed', String(selMode)); $('wt-selbtn').innerHTML = selMode ? '✓\uFE0E Done picking' : '☑\uFE0E Select'; $('wt').classList.toggle('wt-selmode', selMode);
		paintBulk(L);
		if (S.tab === 'lists' && !ol) {
			$('wt-share').hidden = true; $('wt-clear').hidden = true;
			box.innerHTML = !S.lists.length ? '<p class="wt-none">No playlists yet. Paste a YouTube playlist link above, press <b>+ List</b> under a video, or make one from Up next.</p>' :
				S.lists.map(function (l, i) {
					var th = (l.items.filter(function (x) { return x.th; })[0] || {}).th;
					return '<div class="wt-row" data-i="' + i + '"><button type="button" class="wt-rmain" data-act="lopen" aria-label="Open ' + esc(l.name) + '">' +
						'<span class="wt-th">' + (th ? '<img alt="" loading="lazy" src="' + esc(th) + '">' : '<span class="wt-thx">Playlist</span>') + '<span class="wt-lcount">' + l.items.length + '</span></span>' +
						'<span class="wt-rtx"><b>' + esc(l.name) + '</b><small>' + l.items.length + ' video' + (l.items.length === 1 ? '' : 's') + (l.src ? ' · from YouTube' : '') + '</small></span></button>' +
						'<span class="wt-racts"><button type="button" class="wt-b" data-act="lplay" title="Play all (replaces Up next)" aria-label="Play all">▶&#xFE0E;</button>' +
						'<button type="button" class="wt-b" data-act="lqueue" title="Add all to Up next" aria-label="Add all to Up next">+</button>' +
						'<button type="button" class="wt-b" data-act="lren" title="Rename" aria-label="Rename">✎&#xFE0E;</button>' +
						'<button type="button" class="wt-b" data-act="lshare" title="Copy a link to this playlist" aria-label="Copy link">🔗&#xFE0E;</button>' +
						'<button type="button" class="wt-b" data-act="ldel" title="Delete this playlist" aria-label="Delete">✕</button></span></div>';
				}).join('');
			return;
		}
		var head = ol ? '<div class="wt-lback"><button type="button" class="wt-b" data-lback>← My playlists</button><b>' + esc(ol.name) + '</b><button type="button" class="wt-b" data-lplayall>▶&#xFE0E; Play all</button></div>' : '';
		if (!L.length) { box.innerHTML = head + '<p class="wt-none">' + (ol ? 'This playlist is empty. Press <b>+ List</b> under a video to add it here.' : S.tab === 'q' ? 'Up next is empty. Paste links above and press <b>+ Up next</b>.' : S.tab === 'saved' ? 'Nothing saved yet. Press ☆ on a video to keep it for later.' : 'Videos you watch show up here, with where you stopped.') + '</p>'; $('wt-share').hidden = $('wt-clear').hidden = true; return; }
		$('wt-share').hidden = S.tab === 'hist'; $('wt-clear').hidden = false;
		var movable = S.tab === 'q' || !!ol;
		// + button (2026-12-01): shows ✓ when the video is already in Up next, and flashes after a press, so a tap never looks like nothing happened
		var qBtn = function (it) {
			var qi = W.indexOf(S.q, it.key), inQ = qi >= 0 && S.tab !== 'q', fl = qFlash && qFlash.key === it.key && Date.now() - qFlash.t < 1800;
			var t = inQ ? 'In Up next (#' + (qi + 1) + ' of ' + S.q.length + ')' : 'Add to Up next';
			return '<button type="button" class="wt-b wt-qb' + (inQ ? ' wt-inq' : '') + (fl ? ' wt-qflash' : '') + '" data-act="queue" title="' + t + '" aria-label="' + t + '">' + (inQ ? '✓\uFE0E' : '+') + '</button>';
		};
		var order = L.map(function (x, i) { return i; }), rev = S.tab === 'q' && !!S.qRev; if (rev) order.reverse();
		shownKeys = order.map(function (i) { return L[i].key; });
		box.innerHTML = head + order.map(function (i) {
			var it = L[i]; needMeta(it); var picked = selMode && !!sel[it.key];
			var upA = rev ? 'down' : 'up', dnA = rev ? 'up' : 'down', upOff = rev ? i >= L.length - 1 : !i, dnOff = rev ? !i : i >= L.length - 1;
			var h = S.tab === 'hist' ? it : histRec(it), p = W.pct(h), isCur = cur && cur.key === it.key, stared = W.indexOf(S.saved, it.key) >= 0;
			var sub = [W.siteName(it)]; if (it.pv) sub.push('🔒\uFE0E private: opens on YouTube'); else if (it.ul) sub.push('unlisted');
			if (h && h.dur) sub.push(W.done(h) ? 'watched' : W.fmt(h.pos) + ' of ' + W.fmt(h.dur));
			if (S.tab === 'hist') sub.push(W.ago(it.at, now));
			return '<div class="wt-row' + (isCur ? ' wt-cur' : '') + (picked ? ' wt-picked' : '') + '" data-i="' + i + '">' +
				(selMode ? '<label class="wt-selc" title="Pick (Shift-click picks a range)"><input type="checkbox" data-pick' + (picked ? ' checked' : '') + ' aria-label="Pick ' + esc(W.label(it)) + '"></label>' : '') +
				'<button type="button" class="wt-rmain" data-act="play" aria-label="' + (selMode ? 'Pick ' : 'Play ') + esc(W.label(it)) + '">' +
				'<span class="wt-th">' + (it.th ? '<img alt="" loading="lazy" src="' + esc(it.th) + '">' : '<span class="wt-thx">' + esc(W.siteName(it)) + '</span>') + (p ? '<span class="wt-prog"><i style="width:' + p.toFixed(1) + '%"></i></span>' : '') + (isCur ? '<span class="wt-now">▶&#xFE0E; Playing</span>' : '') + '</span>' +
				'<span class="wt-rtx"><b>' + esc(W.label(it)) + '</b><small>' + esc(sub.join(' · ')) + '</small></span></button>' +
				'<span class="wt-racts">' +
				(movable ? (ol ? qBtn(it) : '') + '<button type="button" class="wt-b" data-act="' + upA + '" title="Move up" aria-label="Move up"' + (upOff ? ' disabled' : '') + '>↑</button><button type="button" class="wt-b" data-act="' + dnA + '" title="Move down" aria-label="Move down"' + (dnOff ? ' disabled' : '') + '>↓</button>' : qBtn(it)) +
				(S.tab !== 'saved' ? '<button type="button" class="wt-b" data-act="star" title="' + (stared ? 'Remove from Saved' : 'Save for later') + '" aria-pressed="' + stared + '">' + (stared ? '★' : '☆') + '</button>' : '') +
				(it.u && !W.isLocal(it) ? '<button type="button" class="wt-b" data-act="link" title="Copy the link to this video" aria-label="Copy link">🔗&#xFE0E;</button>' : '') +
				'<button type="button" class="wt-b" data-act="del" title="Remove from this list" aria-label="Remove">✕</button></span></div>';
		}).join('');
	}
	var qFlash = null;
	function loadList(l, replace) {
		if (!l.items.length) { toast('That playlist is empty'); return; }
		if (replace) { S.q = l.items.slice(); S.i = -1; play(S.q[0]); setTab('q'); $('wt-player').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
		else { queueAdd(l.items); save(); showMeta(); toast(addedSay(l.items)); renderList(); }
	}
	$('wt-list').addEventListener('click', function (e) {
		if (e.target.closest('[data-lback]')) { openList = null; renderList(); return; }
		if (e.target.closest('[data-lplayall]')) { var ol0 = inList(); if (ol0) loadList(ol0, true); return; }
		var row0 = e.target.closest('.wt-row');
		if (selMode && row0 && (e.target.closest('.wt-selc') || e.target.closest('[data-act=play]'))) { e.preventDefault(); var it0 = listOf(S.tab)[+row0.dataset.i]; if (it0) pick(it0.key, e.shiftKey); return; }
		var b = e.target.closest('[data-act]'), row = e.target.closest('.wt-row'); if (!b || !row) return;
		var L = listOf(S.tab), i = +row.dataset.i, it = L[i], a = b.dataset.act; if (!it) return;
		if (a === 'link') { copy(it.u); return; }
		if (/^l(open|play|queue|ren|share|del)$/.test(a)) {
			if (a === 'lopen') { openList = it.id; renderList(); return; }
			if (a === 'lplay') { loadList(it, true); return; }
			if (a === 'lqueue') { loadList(it, false); return; }
			if (a === 'lren') { var nm = prompt('Name of this playlist:', it.name); if (nm && nm.trim()) it.name = nm.trim().slice(0, 80); }
			if (a === 'lshare') { if (it.items.length) copy(W.shareUrl(location.origin + '/watch', it.items.slice(0, 50), 0, it.name)); return; }
			if (a === 'ldel') { var bk0 = snap(); S.lists = S.lists.filter(function (x) { return x.id !== it.id; }); save(); renderList(); undoTo(bk0, 'Deleted the playlist "' + it.name + '"'); return; }
			save(); renderList(); return;
		}
		var ol = inList();
		if (a === 'play') { if (S.tab !== 'q' && W.indexOf(S.q, it.key) < 0) { var c = {}; for (var k in it) if (!/^(pos|dur|at)$/.test(k)) c[k] = it[k]; it = c; } else if (S.tab !== 'q') it = S.q[W.indexOf(S.q, it.key)]; play(it); $('wt-player').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
		if (ol && (a === 'up' || a === 'down' || a === 'del')) {
			if (a === 'del') { var bk1 = snap(); ol.items = W.remove(ol.items, it.key); save(); renderList(); undoTo(bk1, 'Removed from "' + ol.name + '"'); return; } ol.items = W.move(ol.items, i, i + (a === 'up' ? -1 : 1));
			save(); renderList(); return;
		}
		if (a === 'up' || a === 'down') { var curKey = cur && cur.key; S.q = W.move(S.q, i, i + (a === 'up' ? -1 : 1)); S.i = curKey ? W.indexOf(S.q, curKey) : -1; }
		else if (a === 'queue') {
			var had = W.indexOf(S.q, it.key);
			if (had < 0) queueAdd([it]);
			var at = W.indexOf(S.q, it.key);
			toast(had >= 0 ? 'Already in Up next (#' + (had + 1) + ' of ' + S.q.length + ')' : at < 0 ? 'Up next is full' : 'Added to Up next (#' + (at + 1) + ' of ' + S.q.length + ')');
			qFlash = { key: it.key, t: Date.now() }; setTimeout(function () { if (qFlash && Date.now() - qFlash.t >= 1800) { qFlash = null; renderList(); } }, 1900);
		}
		else if (a === 'star') { if (W.indexOf(S.saved, it.key) >= 0) S.saved = W.remove(S.saved, it.key); else S.saved = W.add(S.saved, [it], true); }
		else if (a === 'del') {
			var bk2 = snap(), lname = { q: 'Up next', saved: 'Saved', hist: 'History' }[S.tab];
			setTimeout(function () { undoTo(bk2, 'Removed from ' + lname); }, 0);
			if (S.tab === 'q') { var ck = cur && cur.key; S.q = W.remove(S.q, it.key); S.i = ck ? W.indexOf(S.q, ck) : -1; }
			else if (S.tab === 'saved') S.saved = W.remove(S.saved, it.key); else S.hist = W.remove(S.hist, it.key);
		}
		save(); renderList(); showMeta();
	});
	$('wt-clear').onclick = function () {
		var names = { q: 'Up next', saved: 'Saved', hist: 'History' }, ol = inList();
		var bk3 = snap();
		if (ol) { ol.items = []; save(); renderList(); undoTo(bk3, 'Emptied "' + ol.name + '"'); return; }
		setTimeout(function () { undoTo(bk3, names[S.tab] + ' cleared'); }, 0);
		if (S.tab === 'q') { S.q = cur ? [cur] : []; S.i = cur ? 0 : -1; } else if (S.tab === 'saved') S.saved = []; else S.hist = [];
		save(); renderList(); showMeta();
	};
	$('wt-share').onclick = function () { var L = listOf(S.tab), ol = inList(); if (L.length) copy(W.shareUrl(location.origin + '/watch', L.slice(0, 50), 0, ol ? ol.name : '')); };
	$('wt-lnew').onclick = function () {
		var nm = prompt('Name of the new playlist:', (cur && S.tab === 'q' && cur.t ? cur.t.slice(0, 40) + ' and more' : 'My playlist ' + (S.lists.length + 1))); if (!nm || !nm.trim()) return;
		var from = S.tab === 'saved' ? S.saved : S.q, l = W.newList(nm.trim(), from.map(strip)); S.lists.unshift(l); save();
		if (S.tab === 'lists') { openList = l.id; renderList(); } else renderList();
		toast(l.items.length ? 'Saved as the playlist "' + l.name + '" (My playlists). Up next can now be cleared or changed.' : 'Empty playlist made: press + List under a video to fill it');
	};
	/* ---------- picking several videos (2026-12-09): tick boxes, Shift-click = a range, then one action for all ---------- */
	function pick(key, range) {
		var on = !sel[key];
		(range && selAnchor ? W.rangeKeys(shownKeys, selAnchor, key) : [key]).forEach(function (k) { if (on) sel[k] = 1; else delete sel[k]; });
		selAnchor = key; renderList();
	}
	function picked() { var L = listOf(S.tab); return shownKeys.filter(function (k) { return sel[k]; }).map(function (k) { return L[W.indexOf(L, k)]; }).filter(Boolean); }
	function paintBulk(L) {
		var bar = $('wt-bulk'), on = selMode && !(S.tab === 'lists' && !inList()); bar.hidden = !on; if (!on) return;
		var n = (L || []).filter(function (x) { return sel[x.key]; }).length;
		$('wt-bn').textContent = n + ' of ' + L.length + ' picked';
		[].forEach.call(bar.querySelectorAll('[data-bulk]'), function (b) { var k = b.dataset.bulk; b.disabled = !n && !/^(all|none|done)$/.test(k); if (k === 'end') b.hidden = S.tab === 'q'; if (k === 'save') b.hidden = S.tab === 'saved'; if (k === 'none') b.disabled = !n; if (k === 'all') b.disabled = n === L.length; });
		var s = $('wt-blist'), ol = inList(); s.disabled = !n;
		s.innerHTML = '<option value="">+ Add to a playlist…</option>' + S.lists.filter(function (l) { return !ol || l.id !== ol.id; }).map(function (l) { return '<option value="' + esc(l.id) + '">' + esc(l.name) + ' (' + l.items.length + ')</option>'; }).join('') + '<option value="new">+ New playlist…</option>';
	}
	$('wt-selbtn').onclick = function () { selMode = !selMode; if (!selMode) { sel = {}; selAnchor = null; } renderList(); if (selMode) toast('Tap videos to pick them · Shift-click picks a range'); };
	document.addEventListener('keydown', function (e) { if (selMode && e.key === 'Escape' && !e.target.closest('input, textarea, select')) { selMode = false; sel = {}; renderList(); } });
	$('wt-qopts').addEventListener('click', function (e) {
		var b = e.target.closest('button'); if (!b) return;
		if (b.dataset.qat) { S.qAt = b.dataset.qat; toast(S.qAt === 'next' ? 'New videos now go right after the one playing' : 'New videos now go at the end of Up next'); }
		if (b.dataset.qrev) S.qRev = b.dataset.qrev === '1';
		save(); renderList();
	});
	$('wt-bulk').addEventListener('click', function (e) {
		var b = e.target.closest('[data-bulk]'); if (!b || b.disabled) return; var k = b.dataset.bulk, items = picked(), ol = inList();
		if (k === 'all') { shownKeys.forEach(function (x) { sel[x] = 1; }); renderList(); return; }
		if (k === 'none') { sel = {}; selAnchor = null; renderList(); return; }
		if (k === 'done') { selMode = false; sel = {}; selAnchor = null; renderList(); return; }
		if (!items.length) return;
		if (k === 'copy') { var u = items.filter(function (x) { return x.u && !W.isLocal(x); }).map(function (x) { return x.u; }); if (!u.length) { toast('Files from this computer have no link'); return; } copy(u.join('\n'), u.length === 1 ? 'Link copied' : u.length + ' links copied (one per line)'); return; }
		if (k === 'share') { if (!items.some(function (x) { return x.u && !W.isLocal(x); })) { toast('Files from this computer have no link'); return; } copy(W.shareUrl(location.origin + '/watch', items.slice(0, 50), 0, ''), items.length > 50 ? 'Link copied (the first 50)' : 'Link copied: it opens all ' + items.length); return; }
		if (k === 'play') { queueAdd(items, 'next'); var f = S.q[W.indexOf(S.q, items[0].key)]; save(); if (f) play(f); $('wt-player').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); toast(items.length === 1 ? 'Playing' : 'Playing the first; the other ' + (items.length - 1) + ' come next'); return; }
		if (k === 'next' || k === 'end') { queueAdd(items, k); save(); renderList(); showMeta(); toast(addedSay(items, k)); return; }
		if (k === 'save') { S.saved = W.add(S.saved, items.map(strip), true); save(); renderList(); toast(items.length === 1 ? 'Saved for later' : items.length + ' saved for later'); return; }
		if (k === 'del') {
			var bk = snap(), keys = {}; items.forEach(function (x) { keys[x.key] = 1; }); var keep = function (x) { return !keys[x.key]; };
			if (ol) ol.items = ol.items.filter(keep);
			else if (S.tab === 'q') { var ck = cur && cur.key; S.q = S.q.filter(keep); S.i = ck ? W.indexOf(S.q, ck) : -1; }
			else if (S.tab === 'saved') S.saved = S.saved.filter(keep); else S.hist = S.hist.filter(keep);
			sel = {}; selAnchor = null; save(); renderList(); showMeta();
			undoTo(bk, items.length + ' removed from ' + (ol ? '"' + ol.name + '"' : { q: 'Up next', saved: 'Saved', hist: 'History' }[S.tab]));
		}
	});
	$('wt-blist').onchange = function () {
		var id = this.value, items = picked(), l; this.value = ''; if (!id || !items.length) return;
		if (id === 'new') { var nm = prompt('Name of the new playlist:', 'My playlist ' + (S.lists.length + 1)); if (!nm || !nm.trim()) { renderList(); return; } l = W.newList(nm.trim(), []); S.lists.unshift(l); }
		else l = W.findList(S.lists, id);
		if (!l) return; var before = l.items.length; l.items = W.add(l.items, items.map(strip)); save(); renderList();
		toast((l.items.length - before) + ' added to "' + l.name + '"' + (l.items.length - before < items.length ? ' (the rest were already in it)' : ''));
	};
	$('wt-histon').onchange = function () { S.histOn = this.checked; save(); toast(this.checked ? 'History is on' : 'History is off: nothing new is kept'); };
	$('wt-track').checked = !!S.keepTrack;
	$('wt-track').onchange = function () { S.keepTrack = this.checked; W.keepTrack = S.keepTrack; if (!S.keepTrack) cleanAll(); save(); renderList(); showMeta(); toast(S.keepTrack ? 'New links keep their tracking codes' : 'Tracking codes are removed from links'); };
	$('wt-leftck').checked = !S.leftOff;
	$('wt-leftck').onchange = function () { S.leftOff = !this.checked; save(); leftTick(); };
	$('wt-ytcov').checked = !!S.ytCov;
	$('wt-ytcov').onchange = function () { S.ytCov = this.checked; delete S.ytCover; save(); ytNote(); };
	$('wt-priv').checked = S.priv !== false;
	$('wt-priv').onchange = function () { S.priv = this.checked; save(); toast(this.checked ? 'Private: players load without your sign-in (from the next video)' : 'Players can now see your sign-in, so views count in your history'); if (cur && !/^(hls|odysee|file|local|bitchute|xvid)$/.test(W.mode(cur))) { var p = position(); play(cur, p ? { t: Math.floor(p.pos) } : {}); } };
	/* Up next: new videos go right after the one playing ("Next", like pasting a link and pressing Watch) or at the end; S.qAt picks the default */
	function queueAdd(items, how) {
		how = how || S.qAt || 'end'; var ck = cur && cur.key, c = items.map(strip);
		S.q = how === 'next' ? W.addNext(S.q, c, ck) : W.add(S.q, c);
		S.i = ck ? W.indexOf(S.q, ck) : -1;
	}
	function addedSay(items, how) { how = how || S.qAt || 'end'; return how === 'next' ? (items.length === 1 ? 'Plays next' : items.length + ' play next, in this order') : items.length + ' added to Up next'; }
	function strip(it) { var c = {}; for (var k in it) if (!/^(pos|dur|at)$/.test(k)) c[k] = it[k]; return c; }

	/* "+ List": add the playing video to one of my playlists */
	function closeMenu() { $('wt-lmenu').hidden = true; document.removeEventListener('pointerdown', menuOut, true); }
	function menuOut(e) { if (!e.target.closest('#wt-lmenu') && !e.target.closest('#wt-addl')) closeMenu(); }
	$('wt-addl').onclick = function () {
		var m = $('wt-lmenu'); if (!m.hidden) { closeMenu(); return; } if (!cur) return;
		m.innerHTML = '<b>Add to a playlist</b>' + S.lists.map(function (l) { var has = W.indexOf(l.items, cur.key) >= 0; return '<button type="button" role="menuitem" data-l="' + esc(l.id) + '"' + (has ? ' aria-checked="true"' : '') + '>' + (has ? '✓ ' : '') + esc(l.name) + ' <small>' + l.items.length + '</small></button>'; }).join('') +
			'<button type="button" role="menuitem" data-l="new">+ New playlist…</button>';
		openMenu(this);
	};
	function openMenu(btn) {
		var m = $('wt-lmenu'), r = btn.getBoundingClientRect(), fs = document.fullscreenElement;
		(fs && fs.contains(btn) ? fs : document.body).appendChild(m);
		m.hidden = false; m.style.left = Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.left)) + 'px';
		m.style.top = (r.bottom + m.offsetHeight + 8 < window.innerHeight ? r.bottom + 4 : Math.max(8, r.top - m.offsetHeight - 4)) + 'px';
		setTimeout(function () { document.addEventListener('pointerdown', menuOut, true); }, 0);
	}
	$('wt-lmenu').addEventListener('click', function (e) {
		var b = e.target.closest('[data-l]'); if (!b || !cur) return; var id = b.dataset.l, l;
		if (id === 'new') { var nm = prompt('Name of the new playlist:', 'My playlist ' + (S.lists.length + 1)); if (!nm || !nm.trim()) return; l = W.newList(nm.trim(), []); S.lists.unshift(l); }
		else l = W.findList(S.lists, id);
		if (!l) return;
		if (W.indexOf(l.items, cur.key) >= 0) { l.items = W.remove(l.items, cur.key); toast('Removed from "' + l.name + '"'); }
		else { l.items = W.add(l.items, [strip(cur)]); toast('Added to "' + l.name + '"'); }
		save(); closeMenu(); renderList();
	});

	/* ---------- quality ----------
	   Our own players with more than one version of the video (3Speak's stream through hls.js, X's files): a real choice, kept in S.vq (lines, 0 = auto).
	   YouTube: its API has not let a page read or set the quality since 2018 (setPlaybackQuality does nothing), so our button opens the way to YouTube's
	   own settings button instead: ytOwn() */
	var qSrc = null;   // {list: W.qList, set(q or null), now() = {h, auto}}
	function qHls(h) {
		var list = W.qList(h.levels.map(function (l, i) { return { w: l.width, h: l.height, br: l.bitrate, i: i }; }));
		qSrc = list.length < 2 ? null : { list: list, set: function (q) { if (q) h.nextLevel = q.i; else h.loadLevel = -1; },
			now: function () { var l = h.levels[h.currentLevel]; return { p: l ? W.qLines(l.width, l.height) : 0, auto: h.autoLevelEnabled }; } };
		var q = qSrc && W.qPick(list, S.vq); if (q) h.loadLevel = q.i;
		paintQ();
	}
	function qFiles(v, info, g) {
		if (!info.qs || info.qs.length < 2) return;
		function lines(u) { var q = info.qs.filter(function (x) { return x.url === u; })[0]; return q ? q.p : 0; }
		qSrc = { list: info.qs, now: function () { return { p: lines(info.url), auto: !S.vq }; }, set: function (q) {
			var u = q ? q.url : info.auto; if (u === info.url || g !== gen) return; var t = v.currentTime, on = !v.paused; info.url = u; v.src = u;
			v.addEventListener('loadedmetadata', function () { if (g !== gen) return; v.currentTime = t; v.playbackRate = S.rate; if (on) v.play().catch(function () {}); paintQ(); }, { once: true });
		} };
		paintQ();
	}
	function qSet(p) { S.vq = p; save(); if (qSrc) { qSrc.set(W.qPick(qSrc.list, p)); toast(p ? 'Quality: ' + p + 'p' : 'Quality: automatic'); } paintQ(); }
	function qChips(cls) {
		var on = W.qPick(qSrc.list, S.vq);
		return '<button type="button" ' + cls + ' data-q="0" aria-pressed="' + !on + '">Auto</button>' + qSrc.list.map(function (q) { return '<button type="button" ' + cls + ' data-q="' + q.p + '" aria-pressed="' + (on === q) + '">' + q.p + 'p</button>'; }).join('');
	}
	function paintQ() {
		var isYt = !!(cur && yt && W.mode(cur) === 'yt'), b = $('wt-q'), box = $('wt-qopt'), n = qSrc && qSrc.now();
		b.hidden = box.hidden = !isYt && !qSrc; b.setAttribute('aria-pressed', String(!!ytOwnOn));
		var t = ytOwnOn ? '✓ Done' : '⚙\uFE0E ' + (n && n.p ? (n.auto ? 'Auto ' : '') + n.p + 'p' : 'Quality'); if (b.textContent !== t) b.textContent = t;
		[].forEach.call(document.querySelectorAll('#wt-stage .wt-spdq, #wt-stage .wt-cq'), function (x) { x.hidden = b.hidden; });
		if (box.hidden) return;
		$('wt-qpick').innerHTML = isYt ? '<button type="button" class="wt-chip" data-q="yt">' + (ytOwnOn ? '✓ Done' : 'Open YouTube\'s settings') + '</button>' : qChips('class="wt-chip"');
		$('wt-qnote').textContent = isYt ? 'YouTube only lets you change the quality with the ⚙ inside its own player. This button stops the video, takes the zoom and our buttons off the picture and leaves YouTube\'s: tap the picture, then ⚙ at the top right, then Quality. ✓ Done brings everything back.'
			: 'Auto follows your connection. A choice is kept for the next videos too.';
	}
	function qPress(btn) {
		if (yt && cur && W.mode(cur) === 'yt') { ytOwn(!ytOwnOn); return; }
		if (!qSrc) return; var m = $('wt-lmenu'); if (!m.hidden) { closeMenu(); return; }
		m.innerHTML = '<b>Quality</b>' + qChips('role="menuitem"');
		[].forEach.call(m.querySelectorAll('[data-q]'), function (b) { if (b.getAttribute('aria-pressed') === 'true') { b.setAttribute('aria-checked', 'true'); b.textContent = '✓ ' + b.textContent; } b.removeAttribute('aria-pressed'); b.onclick = function () { closeMenu(); qSet(+b.dataset.q); }; });
		openMenu(btn);
	}
	$('wt-q').onclick = function () { qPress(this); };
	$('wt-qpick').addEventListener('click', function (e) { var b = e.target.closest('[data-q]'); if (!b) return; if (b.dataset.q === 'yt') { ytOwn(!ytOwnOn); if (ytOwnOn) $('wt-stage').scrollIntoView({ block: 'nearest' }); } else qSet(+b.dataset.q); });
	/* YouTube's own buttons, all of them: the zoom is off (a zoomed picture pushes them out of sight), nothing of ours lies on the picture, and the video
	   is paused, because YouTube then keeps its buttons showing (after one tap on the picture: a page can't make them show). Ends with ✓ Done, another video, or 12 s of playing without a press inside the player */
	var ytOwnOn = false, ownT = 0, ownAt = 0, ownPaused = false;
	function ytState() { try { return yt ? yt.getPlayerState() : -1; } catch (e) { return -1; } }
	function ytOwn(on) {
		if (on === ytOwnOn || (on && !yt)) return;
		if (on) {
			if (zMode) setZMode(false);
			ytOwnOn = true; ownAt = Date.now(); ownPaused = rolling(); if (ownPaused) try { yt.pauseVideo(); } catch (e) {}
			clearInterval(ownT); ownT = setInterval(function () { if (ytState() !== 1) ownAt = Math.max(ownAt, Date.now() - 6000); else if (Date.now() - ownAt > 12000) ytOwn(false); }, 1000);
			toast('Tap the picture: YouTube\'s buttons show. Then ⚙ at the top right, Quality. ✓ Done when finished', null, 5000);
		} else { var go = ownPaused && ytState() === 2; ytOwnOff(); if (go) try { yt.playVideo(); } catch (e) {} }
		$('wt-stage').classList.toggle('wt-ytown', ytOwnOn); applyZoom(); paintQ(); wake();
	}
	function ytOwnOff() { ytOwnOn = false; clearInterval(ownT); var st = $('wt-stage'); if (st) st.classList.remove('wt-ytown'); }

	/* ---------- zoom: scale / move the picture inside its box (pinch, drag, wheel, + / −) ---------- */
	var zMode = false, zPtr = {}, zStart = null, holdOn = null;
	/* press and hold the picture = 2x while held (like the YouTube app); our layer gets the touch, so YouTube's own bar stays hidden */
	function holdStart() {
		if (holdOn || !cur || !W.canSpeed(cur) || !playing()) return false;
		holdOn = { prev: S.rate };
		try { if (yt && ytFast()) ytPost({ mesvs: 'rate', r: Math.max(2, S.rate) }); if (yt && yt.setPlaybackRate) yt.setPlaybackRate(2); else if (vid) vid.playbackRate = Math.max(2, S.rate); } catch (e) {}
		var st = $('wt-stage'), b = st.querySelector('.wt-hold');
		if (!b) { b = document.createElement('div'); b.className = 'wt-hold'; b.setAttribute('aria-hidden', 'true'); st.appendChild(b); }
		b.textContent = '2× ▶▶\uFE0E'; b.hidden = false;
		if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
		return true;
	}
	function holdEnd() {
		if (!holdOn) return; var prev = holdOn.prev;
		try { if (yt && ytFast()) ytPost({ mesvs: 'rate', r: prev }); if (yt && yt.setPlaybackRate) yt.setPlaybackRate(W.ytSpeed(prev)); else if (vid) vid.playbackRate = prev; } catch (e) {}
		setTimeout(function () { holdOn = null; }, 50);
		var b = document.querySelector('#wt-stage .wt-hold'); if (b) b.hidden = true;
	}
	function stageBox() { var st = $('wt-stage'); return { w: st.clientWidth, h: st.clientHeight }; }
	function zoomLayer() {
		var st = $('wt-stage'); if (!st || st.querySelector('.wt-zov')) { applyZoom(); return; }
		var ov = document.createElement('div'); ov.className = 'wt-zov'; ov.hidden = !zMode;
		ov.innerHTML = '<div class="wt-zpill" role="toolbar" aria-label="Zoom">' +
			'<button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="reset" class="wt-zv" title="Back to 100%">100%</button><button type="button" data-z="in" aria-label="Zoom in">+</button>' +
			'<button type="button" data-z="fill" title="Fill the box (crops the black bars)">Fill</button><button type="button" data-z="done" class="wt-zdone">✓ Done</button></div>' +
			'<p class="wt-zhint">Pinch or drag to zoom and move · double-tap = Fill / 100%</p>';
		st.appendChild(ov); wireZoom(ov);
		// mouse computers: no layer over the player at 100% (so YouTube's own clicks, double-click full screen and caption dragging
		// work as on youtube.com); a small zoom strip shows on the right while the pointer is over the video instead
		var mini = document.createElement('div'); mini.className = 'wt-zmini'; mini.setAttribute('role', 'toolbar'); mini.setAttribute('aria-label', 'Zoom');
		mini.innerHTML = '<button type="button" data-z="in" title="Zoom in (+)" aria-label="Zoom in">+</button><button type="button" data-z="reset" class="wt-zv" title="Back to 100% (0)">100%</button><button type="button" data-z="out" title="Zoom out (−)" aria-label="Zoom out">−</button><button type="button" data-z="fill" title="Fill the box (crops the black bars)">Fill</button>' +
			'<button type="button" data-z="flip" class="wt-zmf" title="Switch sides" aria-label="Move the zoom buttons to the other side">⇄</button>' +
			'<button type="button" data-z="x" class="wt-zmf" title="Hide these buttons (click near this edge of the video to bring them back)" aria-label="Hide the zoom buttons">✕</button>';
		mini.addEventListener('click', function (e) { var b = e.target.closest('[data-z]'); if (!b) return; var z = b.dataset.z;
			if (z === 'flip') { S.zmL = !S.zmL; save(); paintZm(); return; } if (z === 'x') { zmGone = true; paintZm(); return; }
			var k = (S.zoom || {}).k || 1; if (z === 'in') zoomTo(k * 1.25); else if (z === 'out') zoomTo(k / 1.25); else if (z === 'reset') zoomTo(1); else zoomTo(fillK()); });
		mini.addEventListener('wheel', function (e) { e.preventDefault(); zoomTo(((S.zoom || {}).k || 1) * Math.pow(1.0015, -e.deltaY)); }, { passive: false });
		st.appendChild(mini); ctlBar(st); spdTab(st); leftPill(st); paintZm(); applyZoom();
	}
	var zmGone = false;
	/* YouTube's own notice panels (e.g. "Federal Emergency Management Agency · ...") sit inside YouTube's frame, where a page
	   cannot reach. Options -> "Cover YouTube's information panel" puts a dark patch over that corner (S.ytCov, off by default);
	   its ✕ turns it off again. Nothing is offered on the picture otherwise. */
	function ytNote() {
		var st = $('wt-stage'); if (!st) return;
		var old = st.querySelector('.wt-ytcover'); if (old) old.remove();
		if (!yt || !S.ytCov) return;
		var c = document.createElement('div'); c.className = 'wt-ytcover';
		c.innerHTML = '<button type="button" class="wt-ytcx" title="Remove the cover (turn it back on in Options)" aria-label="Remove the cover">✕</button>';
		['pointerdown', 'dblclick', 'touchstart'].forEach(function (ev) { c.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
		c.querySelector('button').addEventListener('click', function (e) { e.stopPropagation(); S.ytCov = false; save(); c.remove(); var ck = $('wt-ytcov'); if (ck) ck.checked = false; toast('Cover off. Turn it back on in Options.'); });
		st.appendChild(c);
	}
	/* time left at the current speed, top right of the picture (click: time left <-> clock time it ends) */
	var leftT = 0;
	function curRate() {
		if (yt && ytFast()) return ytRate(S.rate);
		try { if (yt && yt.getPlaybackRate) return yt.getPlaybackRate() || 1; } catch (e) {}
		if (vm) return vm.rate || 1;
		return vid && vid.playbackRate ? vid.playbackRate : 1;
	}
	function leftTick() {
		var el = document.querySelector('#wt-stage .wt-left'); if (!el) { clearInterval(leftT); leftT = 0; return; }
		var p = position(), r = curRate();
		if (S.leftOff || !p || !p.dur || p.dur - p.pos < 0.5) { el.hidden = true; return; }
		var sec = (p.dur - p.pos) / r, txt, sp = Math.abs(r - 1) > 0.001 ? '(' + r.toFixed(2) + '×)' : '';
		// S.leftClock: 0 = time left, 1 (or true) = end time 12-hour, 2 = end time 24-hour
		if (S.leftClock) {
			var end = new Date(Date.now() + sec * 1000);
			txt = '@ ' + (S.leftClock === 2
				? end.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
				: end.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }));
			if (sp) { txt += ' (' + (+r.toFixed(2)) + '×)'; sp = ''; }
		} else txt = '\u2212' + W.fmt(Math.ceil(sec));
		var key = txt + '|' + sp;
		if (el._k !== key) { el._k = key; el.innerHTML = ''; var a = document.createElement('span'); a.textContent = txt; el.appendChild(a);
			if (sp) { var b = document.createElement('span'); b.className = 'wt-leftr'; b.textContent = sp; el.appendChild(b); } }
		el.hidden = false; placeLeft(el);
	}
	/* The pill sits on YouTube's own buttons (settings, CC) on a phone, so it can be moved: drag it anywhere, the place is kept
	   (S.leftPos = {x, y} in % of the free room; none = its corner). The outline + "drag to move" shows for 3 s after a tap.
	   On a touch screen its first place is just below YouTube's top row of buttons. */
	function placeLeft(el) {
		if (!el.parentNode) return;
		var p = W.pillPlace(S.leftPos), under = !p && (ytTouch() || window.matchMedia('(pointer: coarse)').matches);
		el.classList.toggle('is-placed', !!p); el.classList.toggle('is-under', under);
		el.style.left = p ? 'calc((100% - ' + el.offsetWidth + 'px) * ' + (p.x / 100) + ')' : '';
		el.style.top = p ? 'calc((100% - ' + el.offsetHeight + 'px) * ' + (p.y / 100) + ')' : '';
	}
	function leftPill(st) {
		var el = document.createElement('button'), d = null, gripT = 0, moved = false; el.type = 'button'; el.className = 'wt-left'; el.hidden = true;
		el.title = 'Time left at the current speed. Drag it to move it. Click: the time it ends (12-hour), click again: 24-hour, again: time left. Hide it in Options.';
		function room() { return [st.clientWidth - el.offsetWidth, st.clientHeight - el.offsetHeight]; }
		function here() { var r = el.getBoundingClientRect(), b = st.getBoundingClientRect(); return [r.left - b.left, r.top - b.top]; }
		function grip() { el.classList.add('is-grip'); clearTimeout(gripT); gripT = setTimeout(function () { el.classList.remove('is-grip'); }, 3000); }
		['touchstart', 'dblclick'].forEach(function (ev) { el.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
		el.addEventListener('pointerdown', function (e) {
			e.stopPropagation(); if (e.button) return; moved = false;
			var h = here(); d = { x: e.clientX, y: e.clientY, l: h[0], t: h[1], id: e.pointerId };
			try { el.setPointerCapture(e.pointerId); } catch (er) {}
		});
		el.addEventListener('pointermove', function (e) {
			if (!d || e.pointerId !== d.id) return;
			var dx = e.clientX - d.x, dy = e.clientY - d.y; if (!moved && dx * dx + dy * dy < 36) return;
			moved = true; clearTimeout(gripT); el.classList.add('is-grip'); e.preventDefault();
			var r = room(); S.leftPos = W.pillPct(d.l + dx, d.t + dy, r[0], r[1]); placeLeft(el);
		});
		function up(e) { if (!d || e.pointerId !== d.id) return; d = null; if (moved) { save(); grip(); } }
		el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
		el.addEventListener('click', function (e) { e.stopPropagation(); if (moved) { moved = false; return; } S.leftClock = !S.leftClock ? 1 : (S.leftClock === 2 ? 0 : 2); save(); leftTick(); grip(); });
		el.addEventListener('keydown', function (e) {   // the arrow keys move it too
			var k = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key]; if (!k) return;
			e.preventDefault(); e.stopPropagation(); var h = here(), r = room(), p = W.pillPct(h[0], h[1], r[0], r[1]);
			S.leftPos = W.pillPlace({ x: p.x + k[0], y: p.y + k[1] }); save(); placeLeft(el); grip();
		});
		st.appendChild(el); clearInterval(leftT); leftT = setInterval(leftTick, 500); leftTick();
	}
	function paintZm() { var m = document.querySelector('#wt-stage .wt-zmini'); if (m) { m.hidden = zmGone; m.classList.toggle('wt-zmL', !!S.zmL); } }
	/* speed tab on the picture's edge (opposite the panel's › tab) in Fill window / full screen: +, −, 2×, 1×, ✕ hides it */
	var spdGone = false;
	// with the side panel (Fill window) the tab sits opposite the panel; on the normal page it is S.spdL's side
	function spdLeft() { var pl = $('wt-player'); return pl && pl.classList.contains('mes-pside') ? pl.classList.contains('mes-pright') : !!S.spdL; }
	function spdTab(st) {
		var t = document.createElement('div'); t.className = 'wt-spd'; t.setAttribute('role', 'toolbar'); t.setAttribute('aria-label', 'Speed');
		t.innerHTML = '<span class="wt-spdv" aria-live="polite" title="Drag to move these buttons">1.00×</span>' +
			'<button type="button" data-sp="up" title="Faster (D)" aria-label="Faster">+</button>' +
			'<button type="button" data-sp="down" title="Slower (S)" aria-label="Slower">−</button>' +
			'<button type="button" data-sp="2" title="Speed 2×">2×</button>' +
			'<button type="button" data-sp="1" title="Normal speed (R)">1×</button>' +
			'<button type="button" data-sp="q" class="wt-spdq" title="Quality" aria-label="Quality" hidden>⚙\uFE0E</button>' +
			'<button type="button" data-sp="flip" class="wt-spdf" title="Switch sides (in Fill window the panel moves to the other side too)" aria-label="Switch sides">⇄</button>' +
			'<button type="button" data-sp="x" class="wt-spdx" title="Hide these buttons (tap the edge to bring them back)" aria-label="Hide the speed buttons">✕</button>';
		['pointerdown', 'dblclick', 'wheel', 'touchstart'].forEach(function (ev) { t.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
		t.addEventListener('click', function (e) {
			var b = e.target.closest('[data-sp]'); if (!b) return; var k = b.dataset.sp;
			if (k === 'x') { spdGone = true; syncSpeed(); return; }
			if (k === 'q') { qPress(b); return; }
			if (k === 'flip') {
				var pl = $('wt-player'), q = pl.__mesSide;
				if (pl.classList.contains('mes-pside') && q && q.flip) q.flip.click(); else { S.spdL = !S.spdL; save(); }
				syncSpeed(); return;
			}
			if (!cur || !W.canSpeed(cur)) return;
			if (k === 'up') step(1); else if (k === 'down') step(-1); else setRate(+k);
		});
		holdRepeat(t, function (e) { var b = e.target.closest && e.target.closest('[data-sp="up"], [data-sp="down"]'); return b && cur && W.canSpeed(cur) ? b : null; }, function (b) { step(b.dataset.sp === 'up' ? 1 : -1); });
		// drag the readout: up / down anywhere, across the middle = the other side (S.spdY = % of the free height, S.spdL = side)
		var v = t.querySelector('.wt-spdv'), d = null;
		v.addEventListener('pointerdown', function (e) { if (e.button) return; d = { x0: e.clientX, y0: e.clientY, dy: e.clientY - t.getBoundingClientRect().top, id: e.pointerId }; try { v.setPointerCapture(e.pointerId); } catch (x) {} });
		v.addEventListener('pointermove', function (e) {
			if (!d || e.pointerId !== d.id || (!d.on && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6)) return;
			var b = st.getBoundingClientRect(), pl = $('wt-player');
			d.on = true; t.classList.add('is-grip'); e.preventDefault();
			S.spdY = W.pillPct(0, e.clientY - b.top - d.dy, 1, st.clientHeight - t.offsetHeight).y;
			if (!pl.classList.contains('mes-pside')) S.spdL = e.clientX - b.left < b.width / 2;
			t.classList.toggle('wt-spdL', spdLeft()); placeSpd(); leftTick();
		});
		['pointerup', 'pointercancel'].forEach(function (ev) { v.addEventListener(ev, function () { if (d && d.on) save(); d = null; t.classList.remove('is-grip'); }); });
		st.appendChild(t); syncSpeed(); paintQ();
		var dn = document.createElement('button'); dn.type = 'button'; dn.className = 'wt-ytdone'; dn.textContent = '✓ Done'; dn.onclick = function () { ytOwn(false); }; st.appendChild(dn);   // shows only where the buttons above the picture are hidden
	}
	function placeSpd() {
		var st = $('wt-stage'), t = st.querySelector('.wt-spd'); if (!t) return;
		var y = typeof S.spdY === 'number' && isFinite(S.spdY) ? Math.max(0, Math.min(100, S.spdY)) : null;
		t.classList.toggle('is-placed', y !== null); t.style.top = y === null ? '' : 'calc((100% - ' + t.offsetHeight + 'px) * ' + (y / 100) + ')';
		st.classList.toggle('wt-spdR', !t.hidden && !t.classList.contains('wt-spdL'));
	}
	/* our own control bar while zoomed in: the zoom scales the player's own controls with the picture (YouTube's bar moves off
	   the screen), and a page can't separate them, so this one sits at the bottom of the box, unscaled */
	var ctlT = 0;
	/* What lies on the picture goes away while the video plays: our bottom bar, and on a touch screen also the time left, the speed column
	   and the panel's small tab. A rule that is looked at again and again (W.calm), not one timer: on a phone the button pressed last keeps
	   :hover and the focus, and one short stop to load used to bring the bar back for the rest of the video. */
	var wokeAt = Date.now(), wokeIdle = false, wakeT = 0, menuT = 0;
	function mouseNow() { return !!(finePtr && finePtr.matches); }
	function wake(e) {
		var pl = $('wt-player'), was = pl.classList.contains('wt-idle'); wokeAt = Date.now();
		if (e && e.type === 'pointerdown') wokeIdle = was;
		if (!was) return;
		pl.classList.remove('wt-idle'); pl.classList.add('wt-waking');   // the tap that brings the buttons back must not press one of them
		clearTimeout(wakeT); wakeT = setTimeout(function () { pl.classList.remove('wt-waking'); }, 380);
	}
	function calm() {   // only while a tap can bring it all back: with our tap layer over the picture, or our bar
		var pl = $('wt-player'), st = $('wt-stage'), c = st.querySelector('.wt-zbar'), bar = !!c && !c.hidden, mouse = mouseNow(), m = $('wt-lmenu'), ov = st.querySelector('.wt-zov');
		if (m && !m.hidden) menuT = Date.now();
		var idle = W.calm({ on: !!cur && !document.hidden && (bar || (!mouse && !!ov && !ov.hidden)), playing: rolling(), still: Date.now() - Math.max(wokeAt, menuT),
			busy: zMode || (bar && c.__drag()) || !!st.querySelector('.is-grip, .wt-capdrag') || (mouse && bar && c.matches(':hover')) });
		if (idle && !pl.classList.contains('wt-idle')) { var a = document.activeElement; if (a && a.closest && a.closest('.wt-zbar, .wt-spd, .wt-left')) a.blur(); }
		pl.classList.toggle('wt-idle', idle);
	}
	setInterval(calm, 300);
	['pointerdown', 'pointermove', 'pointerup'].forEach(function (ev) { $('wt-player').addEventListener(ev, wake, true); });
	document.addEventListener('keydown', function () { wake(); }, true);
	function ctlBar(st) {
		var c = document.createElement('div'); c.className = 'wt-zbar'; c.hidden = true; c.setAttribute('role', 'toolbar'); c.setAttribute('aria-label', 'Player');
		c.innerHTML = '<button type="button" data-c="play" class="wt-cplay" aria-label="Play or pause (K)">▶&#xFE0E;</button>' +
			'<button type="button" data-c="back" aria-label="Back 10 seconds" title="Back 10 s">−10</button>' +
			'<button type="button" data-c="fwd" aria-label="Forward 10 seconds" title="Forward 10 s">+10</button>' +
			'<span class="wt-ctime">0:00 / 0:00</span>' +
			'<input type="range" class="wt-cseek" min="0" max="1000" step="1" value="0" aria-label="Seek">' +
			'<button type="button" data-c="cc" class="wt-ccb" aria-label="Captions" aria-pressed="false">CC</button>' +
			'<button type="button" data-c="q" class="wt-cq" aria-label="Quality" title="Quality" hidden>⚙\uFE0E</button>' +
			'<button type="button" data-c="mute" class="wt-cmute" aria-label="Mute or unmute">🔊&#xFE0E;</button>';
		['pointerdown', 'dblclick', 'wheel', 'touchstart'].forEach(function (ev) { c.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
		c.addEventListener('click', function (e) {
			var b = e.target.closest('[data-c]'); if (!b) return; var k = b.dataset.c;
			if (k === 'cc') toggleCC({ currentTarget: b }); else if (k === 'q') qPress(b); else if (k === 'play') togglePlay(); else if (k === 'back') seekBy(-10); else if (k === 'fwd') seekBy(10);
			else if (k === 'mute') {
				try { if (yt && yt.isMuted) { if (yt.isMuted()) yt.unMute(); else yt.mute(); } else if (vid) vid.muted = !vid.muted; } catch (x) {}
			}
			setTimeout(ctlTick, 60); wake();
		});
		var sk = c.querySelector('.wt-cseek'), dragging = false;
		sk.addEventListener('input', function () {
			dragging = true; var p = position(); if (!p || !p.dur) return; var t = p.dur * sk.value / 1000;
			c.querySelector('.wt-ctime').textContent = W.fmt(t) + ' / ' + W.fmt(p.dur); wake();
		});
		sk.addEventListener('change', function () {
			dragging = false; wake(); var p = position(); if (!p || !p.dur) return; var t = p.dur * sk.value / 1000;
			try { if (yt && yt.seekTo) yt.seekTo(t, true); else if (vm) vm.p.setCurrentTime(t).catch(function () {}); else if (vid) vid.currentTime = t; } catch (x) {}
			setTimeout(ctlTick, 120);
		});
		['pointerup', 'pointercancel', 'blur'].forEach(function (ev) { sk.addEventListener(ev, function () { setTimeout(function () { dragging = false; }, 60); }); });   // a drag back to where it began sends no change
		c.__drag = function () { return dragging; };
		st.appendChild(c); paintCC(); paintQ();
	}
	function playing() {
		try { if (yt && yt.getPlayerState) return yt.getPlayerState() === 1; } catch (e) {}
		if (vm) return !vm.paused;
		return !!(vid && !vid.paused && !vid.ended);
	}
	/* playing, or only loading the next bit */
	function rolling() {
		try { if (yt && yt.getPlayerState) { var q = yt.getPlayerState(); return q === 1 || q === 3; } } catch (e) {}
		return playing();
	}
	function ctlTick() {
		var c = document.querySelector('#wt-stage .wt-zbar'); if (!c || c.hidden) return;
		var p = position() || { pos: 0, dur: 0 }, on = playing();
		c.querySelector('.wt-cplay').innerHTML = on ? '❚❚' : '▶&#xFE0E;';
		if (!c.__drag()) {
			c.querySelector('.wt-ctime').textContent = W.fmt(p.pos) + ' / ' + (p.dur ? W.fmt(p.dur) : '0:00');
			var sk = c.querySelector('.wt-cseek'); sk.value = p.dur ? Math.round(p.pos / p.dur * 1000) : 0;
			sk.style.setProperty('--p', (p.dur ? p.pos / p.dur * 100 : 0) + '%');
		}
		var m = false; try { m = yt && yt.isMuted ? yt.isMuted() : !!(vid && vid.muted); } catch (e) {}
		c.querySelector('.wt-cmute').innerHTML = m ? '🔇&#xFE0E;' : '🔊&#xFE0E;';
	}
	function ctlSync(st, z) {
		var c = st.querySelector('.wt-zbar'); if (!c) return;
		var want = z.k > 1.001 && !zMode && S.zctl !== false && !!cur && /^(yt|hls|odysee|file|local|bitchute|xvid)$/.test(W.mode(cur)) && !!st.querySelector('iframe#wt-yt, video');
		if (c.hidden === !want) { if (want) ctlTick(); return; }
		c.hidden = !want; st.classList.toggle('wt-hasctl', want); clearInterval(ctlT);
		if (vid) vid.controls = !want;   // the video's own bar would show, scaled and moved, under ours
		if (want) { ctlTick(); wake(); ctlT = setInterval(ctlTick, 300); }
	}
	var finePtr = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
	if (finePtr && finePtr.addEventListener) finePtr.addEventListener('change', function () { applyZoom(); });
	function applyZoom() {
		var st = $('wt-stage'), b = stageBox(), z = W.clampZoom(S.zoom || {}, b.w, b.h); S.zoom = z; if (ytOwnOn) z = { k: 1, x: 0, y: 0 };
		st.style.setProperty('--zk', z.k); st.style.setProperty('--zx', z.x + 'px'); st.style.setProperty('--zy', z.y + 'px');
		st.classList.toggle('wt-zoomed', z.k > 1.001);
		var pct = Math.round(z.k * 100) + '%'; st.querySelectorAll('.wt-zv').forEach(function (v) { v.textContent = pct; });
		var zb = $('wt-zoom'); zb.innerHTML = '🔍&#xFE0E; ' + (z.k > 1.001 ? pct : 'Zoom'); zb.setAttribute('aria-pressed', String(zMode));
		// the layer is always over a playing video (pinch / drag / double-tap zoom, tap = play / pause); it leaves the player's
		// own control bar at the bottom free, except in zoom mode. Not over Rumble / BitChute / X: their play button is inside
		// their own player, which a page can't press for you.
		var ov = st.querySelector('.wt-zov'), touch = touchOn(), fill = $('wt-player').classList.contains('mes-pfill');
		if (ov) {
			ov.hidden = !(zMode || touch) || ytOwnOn;
			ov.classList.toggle('wt-zfull', zMode);
			ov.style.touchAction = zMode || fill || z.k > 1.001 ? 'none' : 'pan-y';   // a swipe over the video still scrolls the page
		}
		st.classList.toggle('wt-ztouch', touch && !zMode);
		var ytt = ytTouch() && !zMode && z.k <= 1.001;
		if (st.classList.contains('wt-ytt') !== ytt) { st.classList.toggle('wt-ytt', ytt); placeSpd(); leftTick(); }
		ctlSync(st, z);
	}
	/* YouTube on a touch screen. Its own buttons (sound, CC, settings, full screen) sit along the top right and the right edge of
	   the picture, inside its frame. So there our tap layer has a gap (.wt-ytt in app.css), the speed column and the time left start
	   below YouTube's top row, and both step aside while YouTube's buttons can be used:
	   wt-ytpeek = its controls are showing (paused, or just after a tap on the picture): the speed column hides
	   wt-ythand = the person is pressing something inside YouTube's frame (it takes the focus: the only sign a page gets):
	   everything of ours is out of the way for 9 s after the last press, so its menus can be used too */
	var peekT = 0, handT = 0;
	function ytTouch() { return !!cur && W.mode(cur) === 'yt' && !(finePtr && finePtr.matches); }
	function ytPeek(ms) {
		var st = $('wt-stage'); clearTimeout(peekT); if (!yt) { st.classList.remove('wt-ytpeek'); return; }
		if (ms > 1) st.classList.add('wt-ytpeek');
		peekT = setTimeout(function () { var s = -1; try { s = yt ? yt.getPlayerState() : -1; } catch (e) {} st.classList.toggle('wt-ytpeek', s === 2); }, ms > 1 ? ms : 3200);
	}
	function ytHand(on) {
		clearTimeout(handT); $('wt-stage').classList.toggle('wt-ythand', on);
		if (on) handT = setTimeout(function () { ytHand(false); }, 9000);
	}
	function ytFocus() {
		var f = document.getElementById('wt-yt'); if (!f || document.activeElement !== f || !yt) return;
		ownAt = Date.now(); ytCcSure = false; ytCcTill = 0;   // the person may have pressed YouTube's CC
		if (!ytTouch()) return;
		ytHand(true);
		setTimeout(function () { if (document.activeElement === f) { f.blur(); window.focus(); } }, 350);   // so the next press is noticed too
	}
	window.addEventListener('blur', function () { setTimeout(ytFocus, 0); });
	setInterval(function () { if (yt && !document.hidden) ytFocus(); }, 400);   // iPhone: no blur event for a press inside a frame
	function touchOn() {
		if (S.pz === false || !cur) return false;
		var m = W.mode(cur); if (!/^(yt|hls|odysee|file|local|bitchute|xvid)$/.test(m)) return false;
		if (finePtr && finePtr.matches && ((S.zoom || {}).k || 1) <= 1.001) return false;   // mouse at 100%: leave the player alone
		return !!$('wt-stage').querySelector('iframe#wt-yt, video');
	}
	var zSave = 0; function zoomTo(k, px, py) {
		// keep the point (px, py) (from the box centre) still while the scale changes
		var z = S.zoom || { k: 1, x: 0, y: 0 }; k = Math.max(1, Math.min(4, k)); px = px || 0; py = py || 0;
		S.zoom = { k: k, x: px - (px - z.x) / z.k * k, y: py - (py - z.y) / z.k * k }; applyZoom();
		clearTimeout(zSave); zSave = setTimeout(save, 400);
	}
	function fillK() { var b = stageBox(), ar = vid && vid.videoWidth ? vid.videoWidth / vid.videoHeight : 16 / 9; return W.fillZoom(b.w, b.h, ar); }
	function zprevH() { var pl = $('wt-player'); if (pl.classList.contains('wt-zprev')) pl.style.setProperty('--wt-zh', pl.clientHeight + 'px'); else pl.style.removeProperty('--wt-zh'); }
	window.addEventListener('resize', function () { zprevH(); });
	function setZMode(on) {
		if (on && ytOwnOn) ytOwn(false);
		zMode = on;
		// Fill window / full screen with the side panel showing: while zooming, the picture takes the whole window under a
		// see-through panel, so what you frame is exactly what you get with the panel hidden
		var pl = $('wt-player'), prev = on && pl.classList.contains('mes-pside') && !pl.classList.contains('mes-pmini');
		pl.classList.toggle('wt-zprev', prev); if (prev) pl.scrollTop = 0; zprevH();
		if (pl.__mesSide) requestAnimationFrame(function () { pl.__mesSide.apply(); applyZoom(); });   // panel padding changed: re-size the stage
		if (on) toast(prev ? 'Zooming over the whole window (the panel is see-through) · Done when finished' : 'Pinch or drag on the picture · + / − · Done when finished');
		applyZoom(); requestAnimationFrame(applyZoom);
	}
	function wireZoom(ov) {
		ov.querySelector('.wt-zpill').addEventListener('pointerdown', function (e) { e.stopPropagation(); });
		ov.addEventListener('click', function (e) {
			var b = e.target.closest('[data-z]'); if (!b) return; var z = b.dataset.z, k = (S.zoom || {}).k || 1;
			if (z === 'in') zoomTo(k * 1.25); else if (z === 'out') zoomTo(k / 1.25); else if (z === 'reset') zoomTo(1); else if (z === 'fill') zoomTo(fillK()); else if (z === 'done') setZMode(false);
		});
		function rel(e) { var r = ov.getBoundingClientRect(); return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }; }
		var st0 = $('wt-stage'), lastTap = null, tapT = 0, g = null;   // g = this gesture: start time / place, moved, more than one finger
		ov.addEventListener('pointerdown', function (e) {
			try { ov.setPointerCapture(e.pointerId); } catch (x) {} zPtr[e.pointerId] = rel(e);
			var ids = Object.keys(zPtr), z = S.zoom || { k: 1, x: 0, y: 0 };
			if (ids.length === 1) {
				// the layer takes the taps, so a menu the player opened itself (its ⋮ button) would never see a tap outside it and stay
				// open: switching the controls off and on closes it
				if (vid && vid.controls && e.pointerType !== 'mouse') { vid.controls = false; vid.controls = true; }
				g = { idle: wokeIdle && st0.classList.contains('wt-hasctl'), t: Date.now(), x: e.clientX, y: e.clientY, moved: false, multi: false, held: false };
				zStart = { p: zPtr[ids[0]], z: z };
				var gg = g; clearTimeout(g.ht);
				if (!zMode && e.pointerType !== 'mouse') g.ht = setTimeout(function () { if (g === gg && !gg.moved && !gg.multi && Object.keys(zPtr).length === 1 && holdStart()) gg.held = true; }, 450);
			} else if (ids.length === 2) {
				if (g) { g.multi = true; clearTimeout(g.ht); if (g.held) { holdEnd(); g.held = false; } }
				var a = zPtr[ids[0]], c = zPtr[ids[1]];
				zStart = { mid: { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, d: Math.hypot(a.x - c.x, a.y - c.y) || 1, z: z };
			}
		});
		ov.addEventListener('pointermove', function (e) {
			if (!zPtr[e.pointerId] || !zStart) return; zPtr[e.pointerId] = rel(e);
			if (g && g.held) return;   // holding for 2x: sliding the finger doesn't move the picture
			if (g && !g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 8) g.moved = true;
			if (g && !g.moved) return;
			var ids = Object.keys(zPtr), z0 = zStart.z;
			if (ids.length === 1 && zStart.p) { var p = zPtr[ids[0]]; S.zoom = { k: z0.k, x: z0.x + p.x - zStart.p.x, y: z0.y + p.y - zStart.p.y }; }
			else if (ids.length >= 2 && zStart.mid) {
				var a = zPtr[ids[0]], c = zPtr[ids[1]], mid = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, k = Math.max(1, Math.min(4, z0.k * (Math.hypot(a.x - c.x, a.y - c.y) || 1) / zStart.d));
				S.zoom = { k: k, x: mid.x - (zStart.mid.x - z0.x) / z0.k * k, y: mid.y - (zStart.mid.y - z0.y) / z0.k * k };
			}
			applyZoom();
		});
		function up(e) {
			if (g) clearTimeout(g.ht);
			if (g && g.held) { holdEnd(); delete zPtr[e.pointerId]; if (!Object.keys(zPtr).length) g = null; zStart = null; return; }
			if (e.type === 'pointerup' && g && !g.moved && !g.multi && Date.now() - g.t < 400 && Object.keys(zPtr).length === 1) tap(e);
			delete zPtr[e.pointerId];
			if (!Object.keys(zPtr).length) g = null; var ids = Object.keys(zPtr); zStart = ids.length === 1 ? { p: zPtr[ids[0]], z: S.zoom } : null; clearTimeout(zSave); zSave = setTimeout(save, 400); }
		ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up);
		ov.addEventListener('contextmenu', function (e) { if (e.pointerType !== 'mouse' || (g && g.held)) e.preventDefault(); });
		// one tap = play / pause (after a moment, in case a second tap follows); two taps = Fill / back to 100%
		function tap(e) {
			var now = Date.now(), p = rel(e);
			if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
				clearTimeout(tapT); lastTap = null;
				var k = (S.zoom || {}).k || 1; if (k > 1.05) zoomTo(1); else zoomTo(fillK(), p.x, p.y);
				return;
			}
			lastTap = { t: now, x: e.clientX, y: e.clientY };
			if (g && (g.idle || g.t - menuT < 450)) { clearTimeout(tapT); return; }   // our bar was hidden, or a menu open: this tap only shows the one / closes the other
			clearTimeout(tapT); tapT = setTimeout(function () { lastTap = null; if (!zMode) { togglePlay(); ytPeek(3200); } }, 300);
		}
		ov.addEventListener('wheel', function (e) {
			// plain wheel scrolls the page, unless the video fills the window or zoom mode is on; Ctrl + wheel / trackpad pinch always zooms
			if (!(zMode || e.ctrlKey || $('wt-player').classList.contains('mes-pfill'))) return;
			e.preventDefault(); var p = rel(e); zoomTo(((S.zoom || {}).k || 1) * Math.pow(1.0015, -e.deltaY), p.x, p.y); }, { passive: false });
	}
	$('wt-zoom').onclick = function () { setZMode(!zMode); };
	if (window.ResizeObserver) new ResizeObserver(function () { applyZoom(); }).observe($('wt-stage'));
	if (window.MutationObserver) new MutationObserver(function () { applyZoom(); }).observe($('wt-stage'), { childList: true });
	$('wt-opts').open = !!S.opts;
	$('wt-opts').addEventListener('toggle', function () { if (S.opts !== $('wt-opts').open) { S.opts = $('wt-opts').open; save(); } });
	$('wt-pz').checked = S.pz !== false;
	$('wt-pz').onchange = function () { S.pz = this.checked; save(); applyZoom(); };
	$('wt-zctl').checked = S.zctl !== false;
	$('wt-zctl').onchange = function () { S.zctl = this.checked; save(); applyZoom(); };

	/* ---------- player bar ---------- */
	$('wt-prev').onclick = function () { go(-1); };
	$('wt-next').onclick = function () { go(1); };
	$('wt-stage').addEventListener('click', function (e) { if (e.target.closest('[data-act=next]')) go(1); });
	$('wt-star').onclick = function () { if (!cur) return; if (W.indexOf(S.saved, cur.key) >= 0) { S.saved = W.remove(S.saved, cur.key); toast('Removed from Saved'); } else { S.saved = W.add(S.saved, [cur], true); toast('Saved for later'); } save(); showMeta(); renderList(); };
	$('wt-copy').onclick = function () { if (!cur) return; var p = position(); copy(W.shareUrl(location.origin + '/watch', [cur], p && W.mode(cur) !== 'embed' ? p.pos : 0)); };
	$('wt-auto').checked = S.auto !== false;
	$('wt-auto').onchange = function () { S.auto = this.checked; save(); };

	/* ---------- keys ---------- */
	function togglePlay() {
		if (yt && yt.getPlayerState) { try { if (yt.getPlayerState() === 1) yt.pauseVideo(); else yt.playVideo(); } catch (e) {} return true; }
		if (vm) { if (vm.paused) vm.p.play().catch(function () {}); else vm.p.pause().catch(function () {}); return true; }
		if (vid) { if (vid.paused) vid.play().catch(function () {}); else vid.pause(); return true; }
		return false;
	}
	function seekBy(d) {
		var p = position(); if (!p) return;
		var t = Math.max(0, Math.min((p.dur || 1e9) - 0.5, p.pos + d));
		if (yt && yt.seekTo) yt.seekTo(t, true); else if (vm) vm.p.setCurrentTime(t).catch(function () {}); else if (vid) vid.currentTime = t;
		toast((d > 0 ? '+' : '−') + Math.abs(d) + ' s · ' + W.fmt(t));
	}
	document.addEventListener('keydown', function (e) {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		var tg = e.target; if (tg && (tg.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName))) return;
		if (tg && tg.tagName === 'VIDEO' && /^(\s|ArrowLeft|ArrowRight)$/.test(e.key)) return;   // the video's own controls handle these
		var k = e.key.toLowerCase(), used = true;
		if (k === ' ' || k === 'k') used = togglePlay();
		else if (k === 'j') seekBy(-10); else if (k === 'l') seekBy(10);
		else if (e.key === 'ArrowLeft' && cur) seekBy(-5); else if (e.key === 'ArrowRight' && cur) seekBy(5);
		else if (k === 's' && cur && W.canSpeed(cur)) step(-1); else if (k === 'd' && cur && W.canSpeed(cur)) step(1); else if (k === 'r' && cur && W.canSpeed(cur)) setRate(1);
		else if (k === 'n') go(e.shiftKey ? -1 : 1);
		else if (k === 'z') setZMode(!zMode);
		else if (k === 'c' && e.shiftKey) toggleCC({ currentTarget: $('wt-cc') });
		else if (k === 'c') $('wt-cmbtn').click();
		else if ((e.key === '+' || e.key === '=') && cur) zoomTo(((S.zoom || {}).k || 1) * 1.25);
		else if ((e.key === '-' || e.key === '_') && cur) zoomTo(((S.zoom || {}).k || 1) / 1.25);
		else if (k === '0' && cur) zoomTo(1);
		else if (e.key === 'Escape' && zMode) setZMode(false);
		else if (k === 'w') { var fb = $('wt-pbtns').querySelector('button'); if (fb) fb.click(); }
		else used = false;
		if (used) e.preventDefault();
	});

	/* ---------- start ---------- */
	/* ---------- files from this computer ----------
	   A file plays from a blob: URL in our own <video>; nothing is uploaded. The File lives in LOCAL for this tab; where the browser
	   gives a file handle (Chrome / Edge / Opera: picked with the file picker, dropped, or sent from Gallery) it is kept in IndexedDB
	   "mes-watch", so after a reload one click of "Open it again" brings the same file back. Other browsers: drop it again. */
	var LOCAL = {}, LURL = null, WHOST = window.MESWatchHost || null;   // WHOST: the MES Gallery apps hand over files that are not File objects ({name, size, lastModified, src()})
	function fdb() { return new Promise(function (res, rej) { if (typeof indexedDB === 'undefined') return rej(new Error('no IndexedDB')); var r = indexedDB.open('mes-watch', 1); r.onupgradeneeded = function () { r.result.createObjectStore('fh'); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function fput(key, h) { return fdb().then(function (db) { return new Promise(function (res) { var t = db.transaction('fh', 'readwrite'); t.objectStore('fh').put(h, key); t.oncomplete = res; t.onerror = t.onabort = res; }); }).catch(function () {}); }
	function fget(key) { return fdb().then(function (db) { return new Promise(function (res) { var r = db.transaction('fh').objectStore('fh').get(key); r.onsuccess = function () { res(r.result || null); }; r.onerror = function () { res(null); }; }); }).catch(function () { return null; }); }
	// the File for an item: this tab's copy, else the remembered handle (asks permission when `ask` and we are inside a click)
	function fileOf(it, ask) {
		if (LOCAL[it.key]) return Promise.resolve(LOCAL[it.key]);
		if (WHOST) return Promise.resolve(WHOST.file(it)).then(function (f) { if (f) LOCAL[it.key] = f; return f || null; }, function () { return null; });
		return fget(it.key).then(function (h) {
			if (!h || !h.getFile) return null;
			var perm = h.queryPermission ? h.queryPermission({ mode: 'read' }) : Promise.resolve('granted');
			return perm.then(function (p) {
				if (p === 'granted') return h.getFile();
				if (!ask || !h.requestPermission) return null;
				return h.requestPermission({ mode: 'read' }).then(function (p2) { return p2 === 'granted' ? h.getFile() : null; });
			}).then(function (f) { if (f) LOCAL[it.key] = f; return f || null; }, function () { return null; });
		});
	}
	function localSrc(it) {
		return fileOf(it, true).then(function (f) {
			if (!f) { var e = new Error('missing'); e.missing = true; throw e; }
			if (LURL) { try { URL.revokeObjectURL(LURL); } catch (x) {} }
			if (f.src) { LURL = null; return Promise.resolve(f.src()).then(function (u) { return { url: u }; }); }
			LURL = URL.createObjectURL(f);
			return { url: LURL };
		});
	}
	function localMissing(g) {
		fget(cur.key).then(function (h) {
			if (g !== gen) return;
			var name = esc(W.label(cur));
			if (h && h.requestPermission) {
				setStage('<div class="wt-empty"><b>' + name + '</b><span>This file is on your computer. The browser asks once after the page was closed before MES Watch may open it again.</span><button type="button" class="tu-btn tu-btn--primary" data-lact="again">▶&#xFE0E; Open it again</button><button type="button" class="tu-btn tu-btn--ghost" data-lact="pick">📁&#xFE0E; Pick it myself</button></div>');
			} else {
				setStage('<div class="wt-empty"><b>' + name + '</b><span>This file is on your computer and the browser forgot it when the page was closed. Drop it here or pick it again; it carries on where you stopped.' + (window.showOpenFilePicker ? '' : ' (Chrome, Edge and Opera can remember files: then it is one click.)') + '</span><button type="button" class="tu-btn tu-btn--primary" data-lact="pick">📁&#xFE0E; Pick the file</button></div>');
			}
		});
	}
	$('wt-stage').addEventListener('click', function (e) {
		var b = e.target.closest('[data-lact]'); if (!b || !cur) return;
		if (b.dataset.lact === 'again') { fileOf(cur, true).then(function (f) { if (f) play(cur); else toast('The browser did not allow it. Pick the file instead.'); }); }
		else pickFiles('play');
	});
	// a small picture for the lists, taken from the video a few seconds in
	function grabThumb(v, g) {
		function grab() {
			if (g !== gen || cur.th) { v.removeEventListener('timeupdate', grab); return; }
			if (!v.videoWidth || (v.currentTime < 2 && (v.duration || 0) > 6)) return;
			v.removeEventListener('timeupdate', grab);
			try {
				var w = 192, h = Math.round(w * v.videoHeight / v.videoWidth), c = document.createElement('canvas'); c.width = w; c.height = Math.max(1, Math.min(h, 192));
				c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
				setMeta(cur.key, '', c.toDataURL('image/jpeg', 0.6));
			} catch (x) {}
		}
		v.addEventListener('timeupdate', grab);
	}
	/* entries [{f: File, h: handle|null}] -> items, then play / Up next / Saved like pasted links */
	function addFiles(entries, how, opts) {
		var items = [], skipped = 0;
		entries.forEach(function (e) {
			if (!e || !e.f) return;
			if (!W.isMediaFile(e.f.name, e.f.type)) { skipped++; return; }
			var it = W.localItem(e.f); LOCAL[it.key] = e.f; if (e.h && e.h.kind === 'file') fput(it.key, e.h);
			if (!items.some(function (x) { return x.key === it.key; })) items.push(it);
		});
		if (!items.length) { msg(skipped ? 'Those files are not videos or sound (MES Watch plays video and audio files).' : 'No files came through.'); return; }
		msg(skipped ? skipped + ' file' + (skipped > 1 ? 's' : '') + ' skipped (not video or sound).' : '');
		if (how === 'next') { queueAdd(items); save(); setTab('q'); showMeta(); toast(addedSay(items)); return; }
		if (how === 'save') { S.saved = W.add(S.saved, items, true); save(); setTab('saved'); toast(items.length === 1 ? 'Saved for later' : items.length + ' saved for later'); return; }
		// the same files already in the lists keep their place; the first one plays
		var at = Math.max(0, S.i + 1), fresh = items.filter(function (x) { return W.indexOf(S.q, x.key) < 0; });
		S.q = S.q.slice(); Array.prototype.splice.apply(S.q, [at, 0].concat(fresh));
		play(S.q[W.indexOf(S.q, items[0].key)], opts && opts.t ? { t: opts.t } : {}); setTab('q');
		if (items.length > 1) toast('Playing ' + W.label(items[0]) + ' · ' + (items.length - 1) + ' more in Up next');
	}
	var ACCEPT = 'video/*,audio/*,.mkv,.avi,.mov,.m4v,.flac,.opus';
	function pickFiles(how) {
		if (window.showOpenFilePicker) {
			window.showOpenFilePicker({ multiple: true, id: 'mes-watch', types: [{ description: 'Videos and sound', accept: { 'video/*': ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.ogv', '.avi'], 'audio/*': ['.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg', '.opus'] } }], excludeAcceptAllOption: false })
				.then(function (hs) { return Promise.all(hs.map(function (h) { return h.getFile().then(function (f) { return { f: f, h: h }; }); })); })
				.then(function (es) { addFiles(es, how); }, function (e) { if (e && e.name !== 'AbortError') pickInput(how); });
			return;
		}
		pickInput(how);
	}
	function pickInput(how) {
		var inp = document.createElement('input'); inp.type = 'file'; inp.multiple = true; inp.accept = ACCEPT;
		inp.onchange = function () { addFiles(Array.prototype.map.call(inp.files || [], function (f) { return { f: f, h: null }; }), how); };
		inp.click();
	}
	$('wt-file').onclick = function () { pickFiles('play'); };
	// dropping files (or a folder) anywhere on the page
	var dragN = 0;
	function hasFiles(e) { var t = e.dataTransfer && e.dataTransfer.types; return !!t && Array.prototype.indexOf.call(t, 'Files') >= 0; }
	document.addEventListener('dragenter', function (e) { if (!hasFiles(e)) return; dragN++; $('wt').classList.add('wt-dropping'); });
	document.addEventListener('dragleave', function () { if (dragN && --dragN === 0) $('wt').classList.remove('wt-dropping'); });
	document.addEventListener('dragover', function (e) { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
	document.addEventListener('drop', function (e) {
		if (!hasFiles(e)) return;
		e.preventDefault(); dragN = 0; $('wt').classList.remove('wt-dropping');
		var how = e.target.closest && e.target.closest('#wt-tabs, #wt-list') ? 'next' : 'play';
		// every handle / entry must be asked for during the drop event itself
		var its = Array.prototype.slice.call(e.dataTransfer.items || []).filter(function (x) { return x.kind === 'file'; });
		var jobs = its.map(function (x) {
			var hp = x.getAsFileSystemHandle ? x.getAsFileSystemHandle().catch(function () { return null; }) : Promise.resolve(null);
			var en = x.webkitGetAsEntry ? x.webkitGetAsEntry() : null, f = x.getAsFile();
			return hp.then(function (h) {
				if (h && h.kind === 'directory') return fromDirHandle(h);
				if (!h && en && en.isDirectory) return fromDirEntry(en);
				return f ? [{ f: f, h: h }] : [];
			});
		});
		if (!jobs.length) { addFiles(Array.prototype.map.call(e.dataTransfer.files || [], function (f) { return { f: f, h: null }; }), how); return; }
		Promise.all(jobs).then(function (arr) {
			var all = [].concat.apply([], arr), folder = arr.some(function (a, i) { return a.length && a._dir; });
			addFiles(all, how);
			if (folder) setTimeout(function () { toast('A whole folder? Browse it with thumbnails in MES Gallery (mes.fm/gallery).'); }, 2600);
		});
	});
	function natural(a, b) { return a.f.name.localeCompare(b.f.name, undefined, { numeric: true, sensitivity: 'base' }); }
	function fromDirHandle(dir) {
		var out = [];
		function walk(d, depth) {
			return (async function () { for await (var ent of d.values()) { if (out.length >= 500) break; if (ent.kind === 'file' && W.isMediaFile(ent.name)) { try { out.push({ f: await ent.getFile(), h: ent }); } catch (x) {} } else if (ent.kind === 'directory' && depth < 3 && ent.name[0] !== '.') await walk(ent, depth + 1); } })();
		}
		return walk(dir, 0).then(function () { out.sort(natural); out._dir = 1; return out; }, function () { out._dir = 1; return out; });
	}
	function fromDirEntry(dir) {
		var out = [];
		function readAll(rd) { return new Promise(function (res) { var all = []; (function more() { rd.readEntries(function (es) { if (!es.length) return res(all); all = all.concat(es); more(); }, function () { res(all); }); })(); }); }
		function walk(d, depth) {
			return readAll(d.createReader()).then(function (es) {
				return es.reduce(function (p, en) { return p.then(function () {
					if (out.length >= 500) return;
					if (en.isFile && W.isMediaFile(en.name)) return new Promise(function (res) { en.file(function (f) { out.push({ f: f, h: null }); res(); }, function () { res(); }); });
					if (en.isDirectory && depth < 3 && en.name[0] !== '.') return walk(en, depth + 1);
				}); }, Promise.resolve());
			});
		}
		return walk(dir, 0).then(function () { out.sort(natural); out._dir = 1; return out; });
	}
	// pasting files (copied in the file manager) into the link box
	$('wt-in').addEventListener('paste', function (e) {
		var fs = e.clipboardData && e.clipboardData.files; if (!fs || !fs.length) return;
		e.preventDefault(); addFiles(Array.prototype.map.call(fs, function (f) { return { f: f, h: null }; }), 'play');
	});
	// MES Gallery's "Play in Watch": ?from=gallery&id=… -> ask that tab for the files over a BroadcastChannel (nothing is copied)
	function fromGallery() {
		var q = new URLSearchParams(location.search), id = q.get('id');
		if (q.get('from') !== 'gallery' || !id) return false;
		try { history.replaceState(null, '', location.pathname); } catch (e) {}
		if (typeof BroadcastChannel === 'undefined') { msg('This browser can\'t take files from Gallery: drop the video here instead.'); return true; }
		var ch = new BroadcastChannel('mes-gallery-watch'), got = false, tries = 0;
		setStage('<p class="wt-loading">Getting the video from Gallery…</p>');
		ch.onmessage = function (e) {
			var d = e.data || {}; if (d.id !== id || got) return; got = true; ch.close();
			if (d.err || !d.list || !d.list.length) { setStage(''); msg('Gallery could not hand the video over. Drop it here instead.'); return; }
			addFiles(d.list, 'play', { t: d.at || 0 });
		};
		(function ask() { if (got) return; ch.postMessage({ want: id }); if (++tries < 12) setTimeout(ask, 400); else { ch.close(); setStage(''); msg('Gallery did not answer (was its tab closed?). Drop the video here instead.'); } })();
		return true;
	}

	function boot() {
		// phones with a camera notch: without viewport-fit=cover the full-screen picture is pushed off centre by the notch's width
		var vp = document.querySelector('meta[name=viewport]'); if (vp && !/viewport-fit/.test(vp.content)) vp.content += ', viewport-fit=cover';
		$('wt-player').addEventListener('pointerdown', function (e) {
			if (!spdGone && !zmGone) return;
			var r = $('wt-stage').getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom) return;
			function near(left) { var d = left ? e.clientX - r.left : r.right - e.clientX; return d >= 0 && d < 36; }
			if (spdGone && near(spdLeft())) { spdGone = false; syncSpeed(); }
			if (zmGone && near(!!S.zmL)) { zmGone = false; paintZm(); }
		}, true);
		if (window.MESPanel) window.MESPanel.add($('wt-player'), { bar: $('wt-pbtns'), stage: $('wt-stage'), onChange: function () { var pl = $('wt-player'); if (!pl.classList.contains('mes-pfill') && spdGone) spdGone = false; syncSpeed(); if (pl.classList.contains('wt-zprev') && (!pl.classList.contains('mes-pside') || pl.classList.contains('mes-pmini'))) pl.classList.remove('wt-zprev'); else if (zMode && pl.classList.contains('mes-pside') && !pl.classList.contains('mes-pmini')) pl.classList.add('wt-zprev'); zprevH(); setTimeout(applyZoom, 60); } });
		zoomLayer();
		renderList(); showMeta(); syncSpeed(); setTab(S.tab || 'q'); paintCmBtn();
		if (/[?&]debug=1/.test(location.search)) window.MESWatchDebug = { S: S, play: play, go: go, position: position, cur: function () { return cur; } };
		var fromG = fromGallery();
		var Q = W.fromQuery(location.search);
		if (Q.links.length) {
			var r = W.parseMany(Q.links.join(' '));
			if (r.items.length) {
				S.q = W.add(r.items, S.q.filter(function (x) { return !r.items.some(function (y) { return y.key === x.key; }); }));
				S.i = -1;
				if (Q.name) { var nl = W.newList(Q.name, r.items); S.lists.unshift(nl); toast('Saved under My playlists: ' + Q.name); }
				save();
				// browsers only allow sound after a click, so the first video waits for the press of its own play button
				play(S.q[0], Q.t ? { t: Q.t } : {});
			}
			try { history.replaceState(null, '', location.pathname); } catch (e) {}
		} else if (!fromG && S.i >= 0 && S.q[S.i]) {
			cur = S.q[S.i]; showMeta(); renderList();
			setStage('<div class="wt-empty"><b>' + esc(W.label(cur)) + '</b><span>' + (histRec(cur) && histRec(cur).pos > 20 && !W.done(histRec(cur)) ? 'You stopped at ' + W.fmt(histRec(cur).pos) + '.' : 'Ready to play.') + '</span><button type="button" class="tu-btn tu-btn--primary" id="wt-resume">▶&#xFE0E; ' + (histRec(cur) && histRec(cur).pos > 20 && !W.done(histRec(cur)) ? 'Continue' : 'Play') + '</button></div>');
			$('wt-resume').onclick = function () { play(cur); };
		}
		if (S.cm && cur && !$('wt-cm').innerHTML) loadComments();
	}
	/* ---------- comments (off by default; S.cm) ---------- */
	var cmGen = 0, cmState = null;
	function paintCmBtn() { var b = $('wt-cmbtn'); b.setAttribute('aria-pressed', String(!!S.cm)); b.innerHTML = '💬&#xFE0E; ' + (S.cm ? 'Hide comments' : 'Comments'); $('wt-cm').hidden = !S.cm; }
	$('wt-cmbtn').onclick = function () { S.cm = !S.cm; save(); paintCmBtn(); if (S.cm) loadComments(); else { cmGen++; $('wt-cm').innerHTML = ''; } };
	function cmText(t, md) {
		t = String(t || '');
		if (md) t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, '[picture]').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/[*_`#>]+/g, '');
		t = t.trim(); var long = t.length > 900;
		return { html: esc(long ? t.slice(0, 900) + '…' : t).replace(/\n{3,}/g, '\n\n').replace(/\n/g, '<br>'), long: long };
	}
	function cmRow(c, site, idx) {
		var tx = cmText(c.text, c.md), canOpen = idx != null && c.rep;
		return '<li class="wt-cmi"><div class="wt-cmh"><b>' + esc(c.author || 'Someone') + '</b>' + (c.creator ? ' <span class="wt-cmc">creator</span>' : '') + (c.when ? ' <span class="wt-cmw">' + esc(c.when) + '</span>' : '') + '</div>' +
			'<div class="wt-cmt">' + tx.html + '</div><div class="wt-cmf">' + [
				c.likes ? '♥ ' + c.likes.toLocaleString() : '',
				c.replies ? (canOpen ? '<button type="button" class="wt-cmrb" data-cmrep="' + idx + '" aria-expanded="' + !!c.rOpen + '">' + (c.rOpen ? '▴ Hide ' : '▾ ') + c.replies.toLocaleString() + (c.replies === 1 ? ' reply' : ' replies') + '</button>' : (c.url ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">' : '') + c.replies + (c.replies === 1 ? ' reply' : ' replies') + (c.url ? ' ↗&#xFE0E;</a>' : '')) : '',
				tx.long && c.url ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">Read all on ' + esc(site) + ' ↗&#xFE0E;</a>' : ''
			].filter(Boolean).join(' · ') + '</div>' + (canOpen && c.rOpen ? cmReplies(c, site, idx) : '') + '</li>';
	}
	function cmReplies(c, site, idx) {
		return '<div class="wt-cmr">' + (c.rItems && c.rItems.length ? '<ul class="wt-cml">' + c.rItems.map(function (x) { return cmRow(x, site); }).join('') + '</ul>' : '') +
			(c.rErr ? '<p class="wt-cmmsg">' + esc(c.rErr) + (c.url ? ' <a href="' + esc(c.url) + '" target="_blank" rel="noopener">Open on ' + esc(site) + ' ↗&#xFE0E;</a>' : '') + '</p>' : '') +
			(c.rBusy ? '<p class="wt-cmmsg">Loading replies…</p>' : c.rMore ? '<button type="button" class="wt-cmrb" data-cmrmore="' + idx + '">More replies</button>' : '') + '</div>';
	}
	function cmLoadReplies(c, more) {
		var g = cmGen; c.rBusy = true; c.rErr = ''; cmPaint();
		c.rep(more ? c.rMore : null).then(function (r) {
			if (g !== cmGen) return; c.rBusy = false;
			c.rItems = (more ? c.rItems || [] : []).concat(r.items); c.rMore = r.more || null;
			if (!c.rItems.length) c.rErr = 'No replies could be shown here.';
			cmPaint();
		}, function () { if (g !== cmGen) return; c.rBusy = false; c.rErr = 'Could not load the replies right now.'; cmPaint(); });
	}
	function cmPaint() {
		var box = $('wt-cm'), c = cmState; if (!c) return;
		var head = '<div class="wt-cmhead"><b>Comments' + (c.count != null ? ' (' + Number(c.count).toLocaleString() + ')' : '') + '</b><span class="wt-cmsrc">from ' + esc(c.site) + '</span>' +
			(cur ? '<a class="wt-cmopen" href="' + esc(cur.u) + '" target="_blank" rel="noopener">Reply on ' + esc(c.site) + ' ↗&#xFE0E;</a>' : '') + '<button type="button" class="wt-b wt-cmhide" data-cmhide title="Hide the comments (C)">▴ Hide</button></div>';
		// the bottom button only folds the list away (and becomes "Show comments"); the top one closes the whole box
		var fold = c.items.length > 3 ? '<button type="button" class="wt-b wt-cmhide wt-cmhide2" data-cmfold aria-expanded="' + !c.fold + '">' + (c.fold ? '▾ Show comments' : '▴ Hide comments') + '</button>' : '';
		if (c.fold) { box.innerHTML = head + fold; return; }
		box.innerHTML = head + (c.msg ? '<p class="wt-cmmsg">' + c.msg + '</p>' : '') + (c.items.length ? '<ul class="wt-cml">' + c.items.map(function (x, i) { return cmRow(x, c.site, i); }).join('') + '</ul>' : '') +
			(c.more ? '<button type="button" class="tu-btn tu-btn--ghost wt-cmmore" data-cmmore' + (c.busy ? ' disabled' : '') + '>' + (c.busy ? 'Loading…' : 'Load more') + '</button>' : (c.busy ? '<p class="wt-cmmsg">Loading…</p>' : '')) + fold;
	}
	$('wt-cm').addEventListener('click', function (e) {
		if (e.target.closest('[data-cmhide]')) { var cm = $('wt-cm'), top = cm.getBoundingClientRect().top; $('wt-cmbtn').click(); if (top < 0) $('wt-player').scrollIntoView({ block: 'nearest' }); return; }
		if (e.target.closest('[data-cmfold]') && cmState) {
			cmState.fold = !cmState.fold; cmPaint();
			var fb = $('wt-cm').querySelector('[data-cmfold]'); if (fb) { fb.focus({ preventScroll: true }); if (cmState.fold) fb.scrollIntoView({ block: 'nearest' }); }
			return;
		}
		if (e.target.closest('[data-cmmore]') && cmState && cmState.more && !cmState.busy) { cmState.more(); return; }
		var b = e.target.closest('[data-cmrep],[data-cmrmore]'); if (!b || !cmState) return;
		var c = cmState.items[+(b.dataset.cmrep || b.dataset.cmrmore)]; if (!c || !c.rep || c.rBusy) return;
		if (b.dataset.cmrmore != null) { cmLoadReplies(c, true); return; }
		c.rOpen = !c.rOpen; if (c.rOpen && !c.rItems) cmLoadReplies(c, false); else cmPaint();
	});
	function hivePost(author, permlink) {
		var nodes = ['https://api.hive.blog', 'https://api.deathwing.me', 'https://api.openhive.network'];
		function tryN(i) {
			return fetch(nodes[i], { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'bridge.get_discussion', params: { author: author, permlink: permlink }, id: 1 }) })
				.then(function (r) { return r.json(); }).then(function (j) { if (!j || !j.result) throw new Error('no answer'); return j.result; })
				.catch(function (e) { if (i + 1 < nodes.length) return tryN(i + 1); throw e; });
		}
		return tryN(0);
	}
	function loadComments() {
		var g = ++cmGen, it = cur, box = $('wt-cm'); if (!it) { box.innerHTML = '<p class="wt-cmmsg">Play a video to see its comments.</p>'; return; }
		var mode = W.mode(it), site = W.siteName(it);
		cmState = { site: site, items: [], count: null, msg: '', more: null, busy: true }; cmPaint();
		function done() { if (g === cmGen) { cmState.busy = false; cmPaint(); } }
		function fail(t) { if (g !== cmGen) return; cmState.msg = esc(t); done(); }
		if (W.isLocal(it)) { cmState.msg = 'This video is a file on your computer, so it has no comments.'; done(); return; }
		if (it.k === 'youtube') {
			var ytPage = function (c, ver) {
				cmState.busy = true; cmPaint();
				fetch('/api/yt-comments?v=' + encodeURIComponent(it.id) + (c ? '&c=' + encodeURIComponent(c) + '&ver=' + encodeURIComponent(ver) : '')).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (j) {
					if (g !== cmGen) return;
					if (j.count != null) cmState.count = j.count;
					cmState.items = cmState.items.concat((j.items || []).map(function (x) { return { author: x.author, creator: x.creator, when: x.when, text: x.text, likes: x.likes, replies: x.replies, url: 'https://www.youtube.com/watch?v=' + it.id + '&lc=' + x.id, rep: x.rt ? ytRep(x.rt, j.ver) : null }; }));
					cmState.more = j.next ? function () { ytPage(j.next, j.ver); } : null;
					if (!cmState.items.length) cmState.msg = j.off ? 'Comments are turned off for this video.' : 'No comments yet.';
					done();
				}).catch(function () { fail('Could not load the comments right now.'); });
			};
			var ytRep = function (rt, ver) {
				return function (tok) {
					return fetch('/api/yt-comments?r=1&v=' + encodeURIComponent(it.id) + '&c=' + encodeURIComponent(tok || rt) + '&ver=' + encodeURIComponent(ver)).then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
						.then(function (j) { return { items: (j.items || []).map(function (x) { return { author: x.author, creator: x.creator, when: x.when, text: x.text, likes: x.likes, url: 'https://www.youtube.com/watch?v=' + it.id + '&lc=' + x.id }; }), more: j.next || null }; });
				};
			};
			ytPage();
		} else if (it.k === '3speak') {
			var ap = String(it.id).split('/');
			// newer 3Speak uploads sit on a Hive post with another address (the embed answer's hivePermlink)
			speakInfo(it).then(function (i) { if (i.owner) ap[0] = i.owner; if (i.hive) ap[1] = i.hive; }, function () {}).then(function () { return hivePost(ap[0], ap[1]); }).then(function (all) {
				if (g !== cmGen) return;
				var top = Object.keys(all).map(function (k) { return all[k]; }).filter(function (p) { return p.depth === 1 && p.parent_author === ap[0] && p.parent_permlink === ap[1]; })
					.sort(function (a, b) { return (b.net_votes || (b.stats || {}).total_votes || 0) - (a.net_votes || (a.stats || {}).total_votes || 0) || String(b.created).localeCompare(String(a.created)); });
				cmState.count = top.length; cmState.site = '3Speak (Hive)';
				var hiveRow = function (p) { return { author: '@' + p.author, creator: p.author === ap[0], when: W.ago(Date.parse(p.created + 'Z')), text: p.body, md: true, likes: (p.stats || {}).total_votes || 0, replies: p.children || 0, url: 'https://peakd.com/@' + p.author + '/' + p.permlink }; };
				var kids = function (p) { return Object.keys(all).map(function (k) { return all[k]; }).filter(function (q) { return q.parent_author === p.author && q.parent_permlink === p.permlink; }).sort(function (a, b) { return String(a.created).localeCompare(String(b.created)); }); };
				cmState.items = top.map(function (p) { var r = hiveRow(p); if (r.replies) r.rep = function () { return Promise.resolve({ items: kids(p).map(function (q) { var x = hiveRow(q); x.creator = q.author === ap[0]; return x; }) }); }; return r; });
				if (!top.length) cmState.msg = 'No comments yet.';
				done();
			}).catch(function () { fail('Could not reach Hive for the comments right now.'); });
		} else if (it.k === 'odysee' && it.id) {
			var uri = 'lbry://' + String(it.id).split('/').map(function (x) { return x.replace(/:([0-9a-f]+)$/i, '#$1'); }).join('/');
			fetch('https://api.na-backend.odysee.com/api/v1/proxy?m=resolve', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'resolve', params: { urls: [uri] }, id: 1 }) })
				.then(function (r) { return r.json(); }).then(function (j) {
					var c = j && j.result && j.result[uri]; if (!c || !c.claim_id) throw new Error();
					var odRep = function (pid) {
						return function (tok) {
							var p2 = tok || 1;
							return fetch('https://comments.odysee.tv/api/v2?m=comment.List', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'comment.List', params: { claim_id: c.claim_id, parent_id: pid, page: p2, page_size: 20, sort_by: 0, top_level: false } }) })
								.then(function (r) { return r.json(); }).then(function (k) { var r = (k && k.result) || {};
									return { items: (r.items || []).map(function (x) { return { author: x.channel_name || 'Anonymous', creator: !!x.is_creator, when: x.timestamp ? W.ago(x.timestamp * 1000) : '', text: x.comment, md: true, likes: 0, url: it.u + '?lc=' + x.comment_id }; }), more: r.total_pages && p2 < r.total_pages ? p2 + 1 : null }; });
						};
					};
					var pg = 0, odPage = function () {
						pg++; cmState.busy = true; cmPaint();
						fetch('https://comments.odysee.tv/api/v2?m=comment.List', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'comment.List', params: { claim_id: c.claim_id, page: pg, page_size: 20, sort_by: 3, top_level: true } }) })
							.then(function (r) { return r.json(); }).then(function (k) {
								if (g !== cmGen) return; var r = (k && k.result) || {};
								if (r.total_items != null) cmState.count = r.total_items;
								cmState.items = cmState.items.concat((r.items || []).map(function (x) { return { author: x.channel_name || 'Anonymous', creator: !!x.is_creator, when: x.timestamp ? W.ago(x.timestamp * 1000) : '', text: x.comment, md: true, likes: 0, replies: x.replies || 0, url: it.u + '?lc=' + x.comment_id, rep: x.replies ? odRep(x.comment_id) : null }; }));
								cmState.more = r.total_pages && pg < r.total_pages ? odPage : null;
								if (!cmState.items.length) cmState.msg = 'No comments yet.';
								done();
							}).catch(function () { fail('Could not load the comments right now.'); });
					};
					odPage();
				}).catch(function () { fail('Could not find this video on Odysee.'); });
		} else {
			cmState.msg = esc(site) + ' comments can only be read on ' + esc(site) + ': <a href="' + esc(it.u) + '" target="_blank" rel="noopener">open the video there ↗&#xFE0E;</a>'; done();
		}
	}

	/* ☁ Sync & backup (sync.js): it reads / replaces the shared lists through this */
	function applySnap(d) {
		var ck = cur && cur.key;
		function keepLocal(oldL, newL) { var out = (newL || []).slice(); (oldL || []).forEach(function (x, i) { if (W.isLocal(x) && W.indexOf(out, x.key) < 0) out.splice(Math.min(i, out.length), 0, x); }); return out; }
		var oldLists = {}; S.lists.forEach(function (l) { oldLists[l.id] = l.items; });
		S.q = keepLocal(S.q, d.q); S.saved = keepLocal(S.saved, d.saved); S.chans = d.chans || []; if (d.hist) S.hist = keepLocal(S.hist, d.hist);
		S.lists = (d.lists || []).map(function (l) { if (oldLists[l.id]) l.items = keepLocal(oldLists[l.id], l.items); return l; });
		S.i = ck ? W.indexOf(S.q, ck) : -1; if (S.i >= 0) cur = S.q[S.i];
		if (openList && !W.findList(S.lists, openList)) openList = null;
		save(); renderList(); renderChans(); showMeta();
	}
	function upsertList(src, name, items) {
		var old = null; S.lists.forEach(function (l) { if (l.src === src) old = l; });
		if (old) { old.items = items.slice(0, W.MAX_LIST); if (name) old.name = String(name).slice(0, 80); return old; }
		var nl = W.newList(name || 'YouTube playlist', items); nl.src = src; S.lists.unshift(nl); return nl;
	}
	var ytApi = (window.WTYouTube && window.WTYouTube({ S: S, esc: esc, toast: toast, upsertList: upsertList, changed: function () { save(); renderList(); } })) || {};
	if (WHOST && WHOST.ready) WHOST.ready({ addFiles: addFiles, toast: toast, pause: function () { var v = $('wt-stage').querySelector('video'); if (v) v.pause(); else if (yt && yt.pauseVideo) try { yt.pauseVideo(); } catch (e) {} } });
	if (window.WTSync) window.WTSync({ S: S, esc: esc, toast: toast, save: save, apply: applySnap, onSave: function (f) { saveHooks.push(f); } });
	if (document.readyState === 'complete') boot(); else window.addEventListener('load', boot);
})();
