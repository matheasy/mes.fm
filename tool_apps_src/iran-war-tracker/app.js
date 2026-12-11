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
			tiles.push(['', T('Ships through Hormuz a day'), nfmt(now7, 0), T('last 7 days; {n} a day before the war', { n: nfmt(pre, 0) }), 'hormuz']);
		}
		var p = src('prices'), br = p && p.filter(function (x) { return x.k === 'brent'; })[0];
		if (br) tiles.push(['', T('Brent crude'), '$' + nfmt(br.price, 2), T('{p} since 27 Feb 2026', { p: pctSince(br.spark, '2026-02-27') }), 'energy']);
		if (SG && SG.WAR_COSTS) { var w = SG.WAR_COSTS[SG.WAR_COSTS.length - 1]; tiles.push(['', T('Latest US cost estimate'), '$' + nfmt(w[1], w[1] % 1 ? 1 : 0) + ' ' + T('billion'), dfmt(w[0]), 'costs']); }
		$('iw-strip').innerHTML = tiles.map(function (x) { return '<button type="button" class="iw-tile" data-go="' + x[4] + '"><span class="iw-tile__l">' + esc(x[1]) + '</span><span class="iw-tile__v">' + esc(x[2]) + '</span><span class="iw-tile__s">' + esc(x[3]) + '</span></button>'; }).join('');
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
	async function loadML() { for (var i = 0; i < ML.length; i++) { try { loadCss(ML[i] + 'maplibre-gl.css'); await loadScript(ML[i] + 'maplibre-gl.js'); if (window.maplibregl) return; } catch (e) { /* next */ } } throw new Error('map'); }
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
		legend(); listTable(); details();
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
		var pickEn = function (pt) { var f = map.queryRenderedFeatures([[pt.x - 10, pt.y - 10], [pt.x + 10, pt.y + 10]], { layers: ['iw-en'] }); return f.length ? f[0].properties.n : null; };
		map.on('click', function (e) { var id = pick(e.point); if (id) select(id, false); else { var n = pickEn(e.point); if (n != null) energyPopup(+n, e.lngLat); else if (sel) select(null); } });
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
	function evById(id) { for (var i = 0; i < EV.length; i++) if (EV[i].id === id) return EV[i]; return null; }
	function flyTo(id) { var e = evById(id); if (e && map) map.flyTo({ center: [e.lon, e.lat], zoom: Math.max(map.getZoom(), 6), duration: 700 }); }
	function select(id, fly) {
		sel = id;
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
	function drawHormuz() {
		var h = src('hormuz');
		if (!h) { $('iw-htiles').innerHTML = ''; $('iw-hchart').innerHTML = data ? errBox('hormuz') : ''; }
		else {
			var r = h.rows, last = r[r.length - 1][0], start = SG ? SG.WAR_START : '2026-02-28';
			var pre = I.avg(r, I.addDays(start, -90), I.addDays(start, -1)), w7 = I.avg(r, I.addDays(last, -6), last), t7 = I.avg(r, I.addDays(last, -6), last, 2), tpre = I.avg(r, I.addDays(start, -90), I.addDays(start, -1), 2);
			var ch = pre ? (w7 / pre - 1) * 100 : null;
			$('iw-htiles').innerHTML = tile(T('Ships a day, last 7 days'), nfmt(w7, 1), T('to {d}', { d: dfmt(last) })) + tile(T('Ships a day before the war'), nfmt(pre, 0), T('average of the 90 days before 28 Feb 2026')) +
				tile(T('Change'), ch == null ? '—' : (ch > 0 ? '+' : '−') + nfmt(Math.abs(ch), 0) + '%', '') + tile(T('Tankers a day, last 7 days'), nfmt(t7, 1), T('{n} before the war', { n: nfmt(tpre, 0) }));
			var rows = cut(r, st.hr);
			lineChart($('iw-hchart'), [{ name: T('All ships'), col: '#2563eb', pts: rows.map(function (x) { return [x[0], x[1]]; }) }, { name: T('Tankers'), col: '#ea580c', pts: rows.map(function (x) { return [x[0], x[2]]; }) }], { zero: true, label: T('Ships through the Strait of Hormuz each day') });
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
			$('iw-pk').innerHTML = p.map(function (x) { return '<button type="button" data-k="' + x.k + '" aria-pressed="' + (x.k === st.pk) + '">' + esc(T(x.name)) + '</button>'; }).join('');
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
		W.forEach(function (x, i) { var y = 8 + i * (bh + 8), bw = (w - lw - 70) * x[1] / mx; s += '<text x="' + (lw - 8) + '" y="' + (y + bh / 2 + 4) + '" class="iw-tick iw-r">' + esc(dfmt(x[0])) + '</text><rect x="' + lw + '" y="' + y + '" width="' + bw.toFixed(1) + '" height="' + bh + '" rx="4" fill="#9b1c31"/><text x="' + (lw + bw + 6).toFixed(1) + '" y="' + (y + bh / 2 + 4) + '" class="iw-tick">$' + esc(nfmt(x[1], x[1] % 1 ? 1 : 0)) + ' ' + esc(T('billion')) + '</text>'; });
		el.innerHTML = s + '</svg>';
		$('iw-clist').innerHTML = '<ul class="iw-items">' + W.slice().reverse().map(function (x) { return '<li><span class="iw-d">' + esc(dfmt(x[0])) + '</span><b>$' + esc(nfmt(x[1], x[1] % 1 ? 1 : 0)) + ' ' + esc(T('billion')) + '</b> · ' + esc(T(x[2])) + ': ' + esc(T(x[3])) + ' ' + ext(x[4], esc(T('Source')) + ' &#8599;') + '</li>'; }).join('') + '</ul>';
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
	strip();
	showTab(st.tab);
	load();
	setInterval(function () { if (!document.hidden && !MOCK) load(); }, 600000);
	var rT = 0; window.addEventListener('resize', function () { clearTimeout(rT); rT = setTimeout(function () { if (st.tab !== 'map') drawTab(st.tab); else timeline(); }, 200); });
	window.MESIranDebug = { st: st, select: select, showTab: showTab, get map() { return map; }, get data() { return data; } };
})();
