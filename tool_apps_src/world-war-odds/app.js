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
	function dshort(s) { var t = Date.parse(s || ''); return isFinite(t) ? new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: /^\d{4}-\d\d-\d\d$/.test(s) ? 'UTC' : undefined }) : ''; }   // a date without a time is that day everywhere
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

	function events() {
		$('ww-events').innerHTML = W.EVENTS.map(function (e) {
			return '<li><b>' + esc(dshort(e[0])) + '</b> <span>' + esc(e[1]) + '</span> <a href="' + esc(e[3]) + '" rel="noopener" target="_blank">' + esc(e[2]) + '</a></li>';
		}).join('');
		$('ww-evchk').textContent = dshort(W.EVENTS_CHECKED);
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
	doom(); costs(); events(); calc();
	fetch(MOCK ? '/world-war-odds/data/sample.json' : '/api/world-war').then(function (r) { if (!r.ok && r.status !== 502) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) {
		var p = j.sources && j.sources.poly;
		M = p && p.ok ? p.data : [];
		// drop picks whose market is gone (closed or renamed)
		Object.keys(st.sel).forEach(function (id) { if (!M.some(function (m) { return m.id === id; })) delete st.sel[id]; });
		all();
		if (window.WWModelUI) window.WWModelUI.markets(M);
		$('ww-upd').textContent = (p && p.ok ? 'Polymarket prices as of ' + new Date(j.generated).toLocaleString() + (MOCK ? ' (sample data)' : '') + '.' : 'Polymarket did not answer just now: ' + (p && p.error || 'no answer') + '.');
	}).catch(function (e) { all(); $('ww-list').innerHTML = '<p class="tu-note">Could not load the markets (' + esc(e.message) + '). Try again in a minute.</p>'; });
	window.MESWWDebug = { state: function () { return st; }, markets: function () { return M; } };
})();
