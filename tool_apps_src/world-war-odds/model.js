/* MES World War Odds: the settings model at the top of the page (big numbers for 1, 5, 10 and 25 years), its settings, saving them
   (this browser, a link, Hive) and the shared settings board (api/ww-model.js). Runs before app.js; app.js hands over the live markets
   with window.WWModelUI.markets(list) so the "with the market" setting can use a world-war market when one is open.
   Every number here comes from MESWW.model() and the settings shown next to it: a model, not a forecast.
   Local previews (127.0.0.1 / localhost) and ?mock=1 use an in-browser stand-in for the API (localStorage mes-world-war-odds:mock) and
   a pretend Hive account. Storage: mes-world-war-odds:model (current code), :models (saved list), :vid (browser id), :votes. */
(function () {
	'use strict';
	var W = window.MESWW, S = window.MESSig, root = document.getElementById('ww');
	if (!W || !root || !document.getElementById('ww-hero')) return;
	var $ = function (id) { return document.getElementById(id); };
	var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
	var MOCK = new URLSearchParams(location.search).get('mock') === '1' || /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
	var K = 'mes-world-war-odds:', T0 = Date.now(), HV = window.MESHive || null, HS = window.MESHiveStore || null;
	var get = function (k, d) { try { var v = JSON.parse(localStorage.getItem(K + k)); return v == null ? d : v; } catch (e) { return d; } };
	var put = function (k, v) { try { localStorage.setItem(K + k, JSON.stringify(v)); } catch (e) {} };
	var vid = get('vid', '');
	if (!/^[a-f0-9]{32}$/.test(vid)) { var a = new Uint8Array(16); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (x, i) { a[i] = Math.random() * 256; }); vid = Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); put('vid', vid); }

	var SUG = W.PRESETS[0].s;
	var cur = W.modelDecode(get('model', '')) || SUG;
	var qs = new URLSearchParams(location.search);
	if (qs.get('m')) { var fromLink = W.modelDecode(qs.get('m')); if (fromLink) cur = fromLink; qs.delete('m'); try { history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash); } catch (e) {} }
	var market = null, board = [], boardOk = false, boardSort = 'score', votes = get('votes', {}), year = new Date().getFullYear();
	var clock = S && S.DOOMSDAY ? { now: S.DOOMSDAY_LATEST.seconds, avg: W.clockAvg(S.DOOMSDAY, year) } : null;
	function ctx() { return { year: year, clock: clock, market: market }; }
	function big(p) { return p >= 99.95 ? '>99.9%' : (p < 0.1 && p > 0 ? '<0.1' : p < 10 ? (Math.round(p * 10) / 10).toFixed(1) : String(Math.round(p * 10) / 10)) + '%'; }
	function oneIn(p) { if (!(p > 0)) return ''; var n = 100 / p; return n < 1.05 ? '' : 'about 1 in ' + (n < 10 ? Math.round(n * 10) / 10 : Math.round(n)); }
	function nameOf(s, n) { var p = W.presetOf(s); return n || (p ? p.name : 'Own settings'); }
	function toast(t) { var d = $('ww-toast'); d.textContent = t; d.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { d.hidden = true; }, 2600); }

	/* ---------- the big numbers ---------- */
	function ring(p) {
		var C = 2 * Math.PI * 42, f = Math.max(0.004, Math.min(1, p / 100));
		return '<svg class="ww-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" class="ww-ring__bg"/><circle cx="50" cy="50" r="42" class="ww-ring__fg" stroke-dasharray="' + (C * f).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 50 50)"/></svg>';
	}
	function hero() {
		var m = W.model(cur, ctx()), base = W.model(SUG, ctx()), isSug = W.sameSettings(cur, SUG), pre = W.presetOf(cur);
		$('ww-hset').textContent = pre ? pre.name : 'your own';
		$('ww-hgrid').innerHTML = W.HORIZONS.map(function (Y) {
			var p = m.p[Y], d = p - base.p[Y];
			return '<div class="ww-hz"><div class="ww-hz__ring">' + ring(p) + '<b class="ww-hz__v">' + big(p) + '</b></div><span class="ww-hz__l">within ' + Y + ' year' + (Y === 1 ? '' : 's') + '</span><span class="ww-hz__s">' + esc(oneIn(p)) +
				(isSug ? '' : '<br><em class="' + (d >= 0 ? 'ww-up' : 'ww-dn') + '">' + (d >= 0 ? '+' : '−') + big(Math.abs(d)).replace('%', '') + ' pts vs Suggested</em>') + '</span></div>';
		}).join('');
		$('ww-hrate').innerHTML = 'Yearly rate in this model: <b>' + W.fp(m.h * 100) + '</b>' + (m.g ? ', changing ' + (m.g > 0 ? '+' : '') + Math.round(m.g * 1000) / 10 + '% a year' : '') + (pre ? ' · ' + esc(pre.note) : '');
		curve(m, isSug ? null : base);
		Array.prototype.forEach.call(document.querySelectorAll('#ww-presets [data-pre]'), function (b) { b.setAttribute('aria-pressed', String(!!pre && b.getAttribute('data-pre') === pre.id)); });
		$('ww-steps2').innerHTML = m.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
		$('ww-warsl').innerHTML = m.wars.length ? m.wars.map(function (x) { return esc(x[1]) + ' (' + x[0] + ')'; }).join(', ') : 'none';
	}
	function curve(m, base) {
		var box = $('ww-hcurve'), w = Math.max(280, box.clientWidth || 600), h = 170, pl = 36, pr = 26, pt = 12, pb = 24, Ymax = 50;
		var top = Math.max(m.at(Ymax), base ? base.at(Ymax) : 0), cap = top > 60 ? 100 : top > 30 ? 60 : top > 15 ? 30 : 15;
		var X = function (y) { return pl + y / Ymax * (w - pl - pr); }, Yp = function (p) { return pt + (1 - p / cap) * (h - pt - pb); };
		var path = function (mm) { var d = ''; for (var y = 0; y <= Ymax; y += 0.5) d += (y ? 'L' : 'M') + X(y).toFixed(1) + ' ' + Yp(mm.at(y)).toFixed(1); return d; };
		var g = '';
		for (var k = 0; k <= 4; k++) { var v = cap * k / 4; g += '<line x1="' + pl + '" x2="' + (w - pr) + '" y1="' + Yp(v) + '" y2="' + Yp(v) + '" class="ww-gl"/><text x="' + (pl - 4) + '" y="' + (Yp(v) + 4) + '" text-anchor="end" class="ww-ax">' + v + '%</text>'; }
		[0, 10, 20, 30, 40, 50].forEach(function (y) { g += '<text x="' + X(y) + '" y="' + (h - 7) + '" text-anchor="middle" class="ww-ax">' + (y ? '+' + y + ' yr' : 'now') + '</text>'; });
		var fill = path(m) + 'L' + X(Ymax) + ' ' + Yp(0) + 'L' + X(0) + ' ' + Yp(0) + 'Z';
		var dots = W.HORIZONS.map(function (Y) { return '<circle cx="' + X(Y) + '" cy="' + Yp(m.p[Y]) + '" r="4" class="ww-cdot"/>'; }).join('');
		box.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" role="img" aria-label="Model chance of a world war over the next 50 years with these settings">' + g +
			'<path d="' + fill + '" class="ww-carea"/>' + (base ? '<path d="' + path(base) + '" class="ww-cbase"/>' : '') + '<path d="' + path(m) + '" class="ww-cline"/>' + dots +
			'<line class="ww-chair" y1="' + pt + '" y2="' + (h - pb) + '" x1="-9" x2="-9"/></svg><div class="ww-ctip" hidden></div>' +
			(base ? '<p class="ww-ckey"><span class="ww-k1"></span> these settings <span class="ww-k2"></span> Suggested</p>' : '');
		var svg = box.querySelector('svg'), tip = box.querySelector('.ww-ctip'), hair = box.querySelector('.ww-chair');
		var move = function (e) {
			var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * w, y = Math.max(0, Math.min(Ymax, Math.round((x - pl) / (w - pl - pr) * Ymax)));
			hair.setAttribute('x1', X(y)); hair.setAttribute('x2', X(y));
			tip.hidden = false; tip.style.left = Math.min(r.width - 150, Math.max(0, X(y) / w * r.width - 60)) + 'px';
			tip.innerHTML = 'Within ' + y + ' year' + (y === 1 ? '' : 's') + ': <b>' + big(m.at(y)) + '</b>' + (base ? '<br>Suggested: ' + big(base.at(y)) : '');
		};
		svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move);
		svg.addEventListener('pointerleave', function () { tip.hidden = true; hair.setAttribute('x1', -9); hair.setAttribute('x2', -9); });
	}

	/* ---------- settings ---------- */
	var SL = {
		y0: { min: 1600, max: 1990, step: 1, txt: function (v) { return 'from ' + v; } },
		nuc: { min: 10, max: 300, step: 5, txt: function (v) { return '×' + (v / 100).toFixed(2); } },
		ten: { min: 25, max: 500, step: 5, txt: function (v) { return '×' + (v / 100).toFixed(2); } },
		clk: { min: 0, max: 100, step: 5, txt: function (v) { return v + '%'; } },
		mkt: { min: 0, max: 100, step: 5, txt: function (v) { return v + '%'; } },
		tr: { min: -100, max: 100, step: 5, txt: function (v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v / 10).toFixed(1) + '% a year'; } }
	};
	function paintControls() {
		Object.keys(SL).forEach(function (k) { var i = $('ww-s-' + k); if (i && +i.value !== cur[k]) i.value = cur[k]; var o = $('ww-o-' + k); if (o) o.textContent = SL[k].txt(cur[k]); });
		Array.prototype.forEach.call($('ww-s-def').children, function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-v') === cur.def)); });
		if (clock) $('ww-clkn').textContent = 'The clock stands at ' + Math.round(clock.now) + ' seconds to midnight; its average since 1947 is about ' + Math.round(clock.avg / 60 * 10) / 10 + ' minutes.';
		$('ww-mktn').textContent = market ? 'Market used: “' + market.title + '” at ' + W.fp(market.p) + ' (Yes).' : 'No world-war market is open on Polymarket right now, so this setting has no effect.';
	}
	function setCur(s, noSave) { cur = W.modelClean(s); if (!noSave) put('model', W.modelEncode(cur)); paintControls(); hero(); paintBoard(); }
	$('ww-presets').innerHTML = W.PRESETS.map(function (p) { return '<button type="button" class="ww-pre" data-pre="' + p.id + '" aria-pressed="false" title="' + esc(p.note) + '">' + esc(p.name) + '</button>'; }).join('');
	Object.keys(SL).forEach(function (k) { var i = $('ww-s-' + k); i.min = SL[k].min; i.max = SL[k].max; i.step = SL[k].step; });

	/* ---------- saving: this browser, a link, Hive ---------- */
	function paintSaved() {
		var L = get('models', []);
		$('ww-saved').innerHTML = L.length ? L.map(function (x, i) {
			var s = W.modelDecode(x.s); if (!s) return '';
			return '<span class="ww-sv"><button type="button" class="ww-svb" data-load="' + i + '">' + esc(x.n) + ' <small>' + big(W.model(s, ctx()).p[10]) + ' in 10 yr</small></button><button type="button" class="ww-svx" data-del="' + i + '" aria-label="Delete ' + esc(x.n) + '">✕</button></span>';
		}).join('') : '<span class="tu-note">Nothing saved in this browser yet.</span>';
	}
	function saveLocal() {
		var n = ($('ww-sname').value || '').trim().slice(0, 40) || nameOf(cur) + ' ' + new Date().toLocaleDateString();
		var L = get('models', []).filter(function (x) { return x.n !== n; });
		L.unshift({ n: n, s: W.modelEncode(cur), at: Date.now() }); put('models', L.slice(0, 30)); paintSaved(); toast('Saved in this browser as “' + n + '”.');
	}
	function link() { return location.origin + location.pathname + '?m=' + W.modelEncode(cur); }

	/* Hive: login, keep the saved list on Hive (MESHiveStore), sign a publish / a vote (custom_json mes_wwodds) */
	function me() { var u = HV && HV.user && HV.user(); return u ? u.name : (MOCK ? (sessionStorage.getItem(K + 'mockacct') || '') : ''); }
	function paintHive() {
		var u = me(), box = $('ww-hive');
		if (u) { box.innerHTML = '<span>Signed in as <b>@' + esc(u) + '</b></span> <button type="button" class="tu-btn tu-btn--ghost" data-h="out">Log out</button>'; }
		else box.innerHTML = '<input class="tu-input" id="ww-huser" placeholder="Hive username" autocomplete="username" spellcheck="false" aria-label="Hive username"> <button type="button" class="tu-btn" data-h="in">Log in with Hive</button>' +
			(MOCK ? ' <span class="tu-note">Test copy: any username works and nothing is signed.</span>' : '');
		Array.prototype.forEach.call(document.querySelectorAll('[data-needhive]'), function (b) { b.disabled = !u; b.title = u ? '' : 'Log in with Hive first'; });
	}
	function login() {
		var n = ($('ww-huser').value || '').trim().replace(/^@/, '').toLowerCase();
		if (!/^[a-z][a-z0-9.-]{2,15}$/.test(n)) return toast('That is not a Hive username.');
		if (MOCK && !HV) { sessionStorage.setItem(K + 'mockacct', n); paintHive(); return; }
		if (MOCK) { sessionStorage.setItem(K + 'mockacct', n); paintHive(); return; }
		if (!HV) return toast('The Hive helpers did not load: reload the page.');
		HV.login(n).then(function () { paintHive(); toast('Logged in.'); }, function (e) { toast((e && e.message) || 'Could not log in.'); });
	}
	if (HV && HV.onChange) HV.onChange(paintHive);
	function signJson(json, what) {
		var u = me();
		if (MOCK) return Promise.resolve({ trx: 'mock' + Date.now().toString(16), json: json, acct: u });
		return HV.keychain().then(function (kc) {
			if (!kc) throw new Error('Hive Keychain is not installed in this browser.');
			return new Promise(function (ok, no) {
				kc.requestCustomJson(u, W.HIVE_ID, 'Posting', json, what, function (r) {
					if (r && r.success) { var x = r.result || {}; ok({ trx: x.id || x.tx_id || x.trx_id || '', acct: u }); }
					else no(new Error((r && (r.message || (r.error && (r.error.message || r.error)))) || 'Cancelled in Keychain'));
				});
			});
		});
	}
	function hiveCheck(act, signed, tries) {
		var body = MOCK ? { act: act, acct: signed.acct, trx: signed.trx, mockJson: signed.json } : { act: act, acct: signed.acct, trx: signed.trx };
		return api('POST', body).then(function (r) {
			if (r.code === 404 && (tries | 0) < 8) return new Promise(function (ok) { setTimeout(function () { ok(hiveCheck(act, signed, (tries | 0) + 1)); }, 3500); });
			return r;
		});
	}
	function hiveSaveList() {
		var u = me(), data = { v: 1, list: get('models', []), cur: W.modelEncode(cur) };
		if (MOCK) { localStorage.setItem(K + 'mockhive:' + u, JSON.stringify(data)); return toast('Saved on (pretend) Hive.'); }
		if (!HS) return toast('The Hive save helper did not load.');
		$('ww-hmsg').textContent = 'Waiting for Keychain…';
		HS.save('world-war-odds', 'models', data, { encrypt: false }).then(function () { $('ww-hmsg').textContent = 'Your saved settings are on Hive (public, under @' + u + ').'; }, function (e) { $('ww-hmsg').textContent = (e && e.message) || 'Not saved.'; });
	}
	function mergeLoaded(d) {
		if (!d || !Array.isArray(d.list)) return toast('No saved settings found.');
		var L = get('models', []), have = {};
		L.forEach(function (x) { have[x.n + '|' + x.s] = 1; });
		d.list.forEach(function (x) { if (x && W.modelDecode(x.s) && !have[x.n + '|' + x.s]) L.push({ n: String(x.n || '').slice(0, 40), s: x.s, at: x.at || Date.now() }); });
		put('models', L.slice(0, 30)); paintSaved();
		if (d.cur && W.modelDecode(d.cur)) setCur(W.modelDecode(d.cur));
		toast('Loaded ' + d.list.length + ' saved setting' + (d.list.length === 1 ? '' : 's') + ' from Hive.');
	}
	function hiveLoadList() {
		var u = me();
		if (MOCK) return mergeLoaded(JSON.parse(localStorage.getItem(K + 'mockhive:' + u) || 'null'));
		if (!HS) return toast('The Hive save helper did not load.');
		$('ww-hmsg').textContent = 'Reading your Hive history…';
		HS.list(u, { app: 'world-war-odds', name: 'models' }).then(function (es) {
			es = (es || []).filter(function (e) { return e.complete; }).sort(function (a, b) { return (b.block || 0) - (a.block || 0); });
			if (!es.length) { $('ww-hmsg').textContent = 'No saved settings found on Hive for @' + u + '.'; return; }
			return HS.load(es[0]).then(function (d) { $('ww-hmsg').textContent = ''; mergeLoaded(d); });
		}).catch(function (e) { $('ww-hmsg').textContent = (e && e.message) || 'Could not read Hive.'; });
	}

	/* ---------- the shared settings board ---------- */
	function api(method, body) {
		if (MOCK) return Promise.resolve(mockApi(method, body));
		var opt = method === 'POST' ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
		return fetch('/api/ww-model' + (method === 'GET' ? '?list=1' : ''), opt).then(function (r) {
			return r.json().catch(function () { return {}; }).then(function (j) { j.code = r.status; j.ok = r.ok && j.ok !== false; if (!r.ok && !j.error) j.error = 'HTTP ' + r.status; return j; });
		}, function () { return { ok: false, code: 0, error: 'Could not reach mes.fm' }; });
	}
	function mockApi(method, b) {
		var db = get('mock', null);
		if (!db) { db = { rows: [] }; [['mes', '', 12, 3, ''], ['nuke', 'Long peace', 6, 1, 'hiveuser'], ['rise', '', 4, 2, ''], ['clock', 'Clock watcher', 2, 0, '']].forEach(function (x) { var p = W.PRESETS.filter(function (q) { return q.id === x[0]; })[0]; db.rows.push({ id: W.entryId(p.s), s: W.modelEncode(p.s), n: x[1], by: x[4], hb: x[4] ? 1 : 0, c: Date.now() - db.rows.length * 864e5, a: x[2], h: x[3], av: [], hv: [] }); }); }
		var out;
		if (method === 'GET') out = { ok: true, hw: W.HIVE_W, rows: db.rows };
		else {
			var j = b.mockJson ? JSON.parse(b.mockJson) : null, act = b.act;
			if (act === 'pub' || act === 'hpub') {
				var code = act === 'pub' ? b.s : j.s, s = W.modelDecode(code), n = W.cleanName(act === 'pub' ? b.n : j.n);
				if (!s) out = { ok: false, code: 400, error: 'Those settings are not valid.' };
				else if (n === null || (n && W.hasSlur(n))) out = { ok: false, code: 400, error: 'Please choose another name (no links or handles).' };
				else if (act === 'pub' && Date.now() - T0 < 3000) out = { ok: false, code: 400, error: 'Too fast: give it a few seconds.' };
				else {
					var id = W.entryId(s), row = db.rows.filter(function (x) { return x.id === id; })[0];
					if (!row) { row = { id: id, s: W.modelEncode(s), n: n || '', by: act === 'hpub' ? b.acct : '', hb: act === 'hpub' ? 1 : 0, c: Date.now(), a: 0, h: 0, av: [], hv: [] }; db.rows.push(row); }
					else if (act === 'hpub' && !row.by) { row.by = b.acct; row.hb = 1; }
					out = { ok: true, id: id, row: row };
				}
			} else {
				var vid2 = act === 'vote' ? b.id : j.id, r2 = db.rows.filter(function (x) { return x.id === vid2; })[0], up = act === 'vote' ? b.up !== false : !!j.up;
				if (!r2) out = { ok: false, code: 404, error: 'No such entry.' };
				else {
					var lst = act === 'vote' ? (r2.av = r2.av || []) : (r2.hv = r2.hv || []), who = act === 'vote' ? vid : b.acct, i = lst.indexOf(who);
					if (up && i < 0) lst.push(who); if (!up && i >= 0) lst.splice(i, 1);
					r2[act === 'vote' ? 'a' : 'h'] = Math.max(0, (r2[act === 'vote' ? 'a' : 'h'] | 0) + (up && i < 0 ? 1 : !up && i >= 0 ? -1 : 0));
					out = { ok: true, mine: up, a: r2.a, h: r2.h };
				}
			}
			put('mock', db);
		}
		out.code = out.code || 200; return JSON.parse(JSON.stringify(out));
	}
	function loadBoard() {
		$('ww-blist').innerHTML = '<p class="tu-note">Loading…</p>';
		api('GET').then(function (r) {
			if (!r.ok) { board = []; $('ww-blist').innerHTML = '<p class="tu-note">The board could not be loaded (' + esc(r.error || 'error') + ').</p>'; return; }
			board = (r.rows || []).filter(function (x) { return W.modelDecode(x.s); }); boardOk = true; paintBoard();
		});
	}
	function paintBoard() {
		if (!boardOk) return;
		if (!board.length) { $('ww-bsum').textContent = ''; $('ww-blist').innerHTML = '<p class="tu-note">No settings shared yet: be the first (“Save and share” above).</p>'; return; }
		var mine = W.modelEncode(cur), rows = board.map(function (x) { return { x: x, m: W.model(W.modelDecode(x.s), ctx()), sc: W.boardScore(x) }; });
		var tot = rows.reduce(function (a, r) { return a + r.sc; }, 0);
		rows.sort(boardSort === 'hive' ? function (a, b) { return b.x.h - a.x.h || b.sc - a.sc; } : boardSort === 'new' ? function (a, b) { return b.x.c - a.x.c; } :
			boardSort === 'lo' ? function (a, b) { return a.m.p[10] - b.m.p[10]; } : boardSort === 'hi' ? function (a, b) { return b.m.p[10] - a.m.p[10]; } : function (a, b) { return b.sc - a.sc || b.x.c - a.x.c; });
		// the support-weighted middle of everyone's 10-year numbers (a summary of what people chose, not a forecast)
		var w = rows.filter(function (r) { return r.sc > 0; }).map(function (r) { return [r.m.p[10], r.sc]; }).sort(function (a, b) { return a[0] - b[0]; }), half = tot / 2, acc = 0, med = null;
		for (var i = 0; i < w.length; i++) { acc += w[i][1]; if (acc >= half) { med = w[i][0]; break; } }
		$('ww-bsum').innerHTML = rows.length + ' shared setting' + (rows.length === 1 ? '' : 's') + ' · ' + tot + ' support point' + (tot === 1 ? '' : 's') + (med != null ? ' · support-weighted middle of their 10-year numbers: <b>' + big(med) + '</b>' : '');
		var max10 = Math.max.apply(null, rows.map(function (r) { return r.m.p[10]; }).concat([1]));
		$('ww-blist').innerHTML = rows.map(function (r, k) {
			var x = r.x, v = votes[x.id] || {}, me1 = x.s === mine;
			return '<div class="ww-brow' + (me1 ? ' is-cur' : '') + '"><span class="ww-brk">' + (k + 1) + '</span>' +
				'<div class="ww-bmain"><b class="ww-bname">' + esc(nameOf(W.modelDecode(x.s), x.n)) + '</b> <span class="ww-bby">' + (x.by ? '<span class="ww-hv">✓ Hive</span> @' + esc(x.by) : 'anonymous') + '</span>' +
				'<div class="ww-bnums">' + W.HORIZONS.map(function (Y) { return '<span><small>' + Y + ' yr</small> ' + big(r.m.p[Y]) + '</span>'; }).join('') + '</div>' +
				'<span class="ww-bar ww-bbar" aria-hidden="true"><i style="width:' + Math.max(1, r.m.p[10] / max10 * 100) + '%"></i></span></div>' +
				'<div class="ww-bact"><span class="ww-bsc" title="' + x.a + ' anonymous + ' + x.h + ' Hive × ' + W.HIVE_W + '"><b>' + r.sc + '</b> <small>' + x.a + ' anon · ' + x.h + ' Hive</small></span>' +
				'<button type="button" class="ww-bb" data-try="' + esc(x.id) + '">' + (me1 ? '✓ Showing' : 'Try it') + '</button>' +
				'<button type="button" class="ww-bb' + (v.a ? ' is-on' : '') + '" data-vote="' + esc(x.id) + '" aria-pressed="' + !!v.a + '">▲ Support</button>' +
				'<button type="button" class="ww-bb ww-bbh' + (v.h ? ' is-on' : '') + '" data-hvote="' + esc(x.id) + '" aria-pressed="' + !!v.h + '">▲ with Hive</button></div></div>';
		}).join('');
	}
	function vote(id, hive) {
		var v = votes[id] = votes[id] || {}, up = !(hive ? v.h : v.a);
		if (hive) {
			if (!me()) { toast('Log in with Hive first (in “Save and share”).'); $('ww-huser') && $('ww-huser').focus(); return; }
			toast('Waiting for Keychain…');
			signJson(W.hiveVote(id, up), (up ? 'Support' : 'Take back support for') + ' a World War Odds setting').then(function (sg) { toast('Signed. Checking it on Hive…'); return hiveCheck('hvote', sg); }).then(function (r) {
				if (!r.ok) return toast(r.error || 'Not counted.');
				v.h = up ? 1 : 0; put('votes', votes); upd(id, r); toast(up ? 'Your Hive vote counts ×' + W.HIVE_W + '.' : 'Hive vote taken back.');
			}, function (e) { toast((e && e.message) || 'Not signed.'); });
			return;
		}
		api('POST', { act: 'vote', id: id, up: up, vid: vid, t: Date.now() - T0, hp: $('ww-hp').value }).then(function (r) {
			if (!r.ok) return toast(r.error || 'Not counted.');
			v.a = up ? 1 : 0; put('votes', votes); upd(id, r);
		});
	}
	function upd(id, r) { board.forEach(function (x) { if (x.id === id) { x.a = r.a; x.h = r.h; } }); paintBoard(); }
	function publish(hive) {
		var n = ($('ww-pname').value || '').trim();
		if (W.cleanName(n) === null) return toast('Names can\'t have links or @handles in them.');
		if (hive) {
			if (!me()) return toast('Log in with Hive first.');
			signJson(W.hivePub(cur, n), 'Share World War Odds settings').then(function (sg) { toast('Signed. Checking it on Hive…'); return hiveCheck('hpub', sg); }).then(done, function (e) { toast((e && e.message) || 'Not signed.'); });
		} else api('POST', { act: 'pub', s: W.modelEncode(cur), n: n, vid: vid, t: Date.now() - T0, hp: $('ww-hp').value }).then(done);
		function done(r) {
			if (!r || !r.ok) return toast((r && r.error) || 'Not shared.');
			var have = board.some(function (x) { return x.id === r.id; });
			if (!have && r.row) board.push(r.row); else if (r.row) board.forEach(function (x, i) { if (x.id === r.id) board[i] = Object.assign({}, x, r.row); });
			paintBoard(); toast(have ? 'These settings were already on the board.' : 'Shared on the board.');
			document.getElementById('ww-board').scrollIntoView({ behavior: 'smooth', block: 'start' });
		}
	}

	/* ---------- events ---------- */
	root.addEventListener('click', function (e) {
		var t = e.target.closest('[data-pre]'); if (t) { setCur(W.PRESETS.filter(function (p) { return p.id === t.getAttribute('data-pre'); })[0].s); return; }
		t = e.target.closest('#ww-s-def button'); if (t) { cur.def = +t.getAttribute('data-v'); setCur(cur); return; }
		t = e.target.closest('[data-load]'); if (t) { var x = get('models', [])[+t.getAttribute('data-load')]; if (x && W.modelDecode(x.s)) { setCur(W.modelDecode(x.s)); toast('Showing “' + x.n + '”.'); } return; }
		t = e.target.closest('[data-del]'); if (t) { var L = get('models', []); L.splice(+t.getAttribute('data-del'), 1); put('models', L); paintSaved(); return; }
		t = e.target.closest('[data-try]'); if (t) { var row = board.filter(function (x) { return x.id === t.getAttribute('data-try'); })[0]; if (row) { setCur(W.modelDecode(row.s)); $('ww-hero').scrollIntoView({ behavior: 'smooth', block: 'start' }); } return; }
		t = e.target.closest('[data-vote]'); if (t) { vote(t.getAttribute('data-vote'), false); return; }
		t = e.target.closest('[data-hvote]'); if (t) { vote(t.getAttribute('data-hvote'), true); return; }
		t = e.target.closest('[data-bsort]'); if (t) { boardSort = t.getAttribute('data-bsort'); Array.prototype.forEach.call(document.querySelectorAll('[data-bsort]'), function (b) { b.setAttribute('aria-pressed', String(b === t)); }); paintBoard(); return; }
		t = e.target.closest('[data-h]'); if (t) { var h = t.getAttribute('data-h'); if (h === 'in') login(); else if (h === 'out') { if (MOCK) sessionStorage.removeItem(K + 'mockacct'); if (HV && HV.user && HV.user()) HV.logout(); paintHive(); } return; }
		switch (e.target.closest('button') && e.target.closest('button').id) {
			case 'ww-reset': setCur(SUG); toast('Back to the suggested settings.'); break;
			case 'ww-ssave': saveLocal(); break;
			case 'ww-slink': var u = link(); if (navigator.clipboard) navigator.clipboard.writeText(u).then(function () { toast('Link copied.'); }, function () { prompt('Copy this link', u); }); else prompt('Copy this link', u); break;
			case 'ww-hsave': hiveSaveList(); break;
			case 'ww-hload': hiveLoadList(); break;
			case 'ww-pub': publish(false); break;
			case 'ww-hpub': publish(true); break;
			case 'ww-goset': $('ww-model').open = true; $('ww-model').scrollIntoView({ behavior: 'smooth', block: 'start' }); break;
		}
	});
	root.addEventListener('input', function (e) { var k = (e.target.id || '').replace('ww-s-', ''); if (SL[k]) { cur[k] = +e.target.value; setCur(cur); } });
	root.addEventListener('keydown', function (e) { if (e.target.id === 'ww-huser' && e.key === 'Enter') login(); });
	var rz; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(hero, 150); });

	paintControls(); hero(); paintSaved(); paintHive(); loadBoard();
	window.WWModelUI = {
		markets: function (list) {
			var now = Date.now(), best = null;
			(list || []).forEach(function (m) {
				if (m.grp !== 'ww' || !m.binary) return;
				var h = W.headline(m), d = W.daysLeft(m.end, now);
				if (h && d > 0 && (!best || (m.vol || 0) > best.vol)) best = { p: h.p, years: d / 365.25, title: m.title, vol: m.vol || 0 };
			});
			market = best; paintControls(); hero(); paintBoard(); paintSaved();
		},
		state: function () { return { cur: cur, board: board, market: market }; },
		set: function (s) { setCur(s); }
	};
})();
