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
