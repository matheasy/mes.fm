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
