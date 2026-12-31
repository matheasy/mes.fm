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
		{ id: 'mideast', name: 'Iran and the Middle East', re: /\b(iran|israel x turkey)\b/i },
		{ id: 'americas', name: 'Cuba and Latin America', re: /\b(cuba|venezuela|colombia|mexico|panama)\b/i }
	];
	W.SKIP = /\b(resolution|congress|election|elections|nominee|nomination|premier|president of|out as|out before|impeach|deal|agreement|accord|talks|diplomatic|meeting|meet|visit|visits|summit|ceasefire|cease-fire|truce|peace|enrich\w*|uranium|stockpile|reactor|license|npt|iaea|recogni[sz]e|join|joins|leave|leaves|withdraw|dissolve|ambassador|peacekeeping|airspace|leader|regime|tariff|sanction|inflation|oil|hormuz|blockade of iran|iranian blockade|ai\b|chip|bitcoin|recapture|blames?|number of)\b/i;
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

	// ---------- the settings model (a model, not a forecast: every number comes from the settings the visitor picks) ----------
	// Wars counted for the historical base rate (start years). 'ww' = the two world wars only; the broad definition adds the earlier wars
	// fought among most of the great powers of their day on several continents.
	W.WARS = [
		[1618, "Thirty Years' War", 1], [1688, "Nine Years' War", 1], [1701, 'War of the Spanish Succession', 1], [1740, 'War of the Austrian Succession', 1],
		[1756, "Seven Years' War", 1], [1792, 'French Revolutionary and Napoleonic Wars', 1], [1914, 'First World War', 0], [1939, 'Second World War', 0]
	];
	// This year's attacks by one of the big powers on another country, shown beside "Today's tension" for the visitor to weigh. They do NOT change
	// a number by themselves: the model counts world wars only, and how much an event matters is the visitor's judgement.
	// [date, what happened, source name, source URL], newest first; keep to what the source says and who says it.
	W.EVENTS = [
		['2026-12-28', 'The US bombed a naval shipyard in Havana, Cuba. President Trump said 32 bombs were dropped on a drone and missile site; Cuba said one person was hurt, denied having such weapons and cut diplomatic ties. Russia and China condemned the strike; no military reply by either was reported in the first two days.', 'Al Jazeera', 'https://www.aljazeera.com/news/2026/12/28/us-launches-strike-on-cuba-what-we-know'],
		['2026-02-28', 'The US and Israel began the 2026 war on Iran.', 'Al Jazeera', 'https://www.aljazeera.com/news/2026/3/6/cost-to-us-for-war-on-iran-is-3-7bn-in-first-100-hours-says-think-tank'],
		['2026-01-03', 'The US struck Venezuela and captured President Nicolás Maduro.', 'Defense News', 'https://www.defensenews.com/pentagon/2026/01/03/us-strikes-venezuela-says-nicolas-maduro-has-been-captured/']
	];
	W.EVENTS_CHECKED = '2026-12-30';
	W.HORIZONS = [1, 5, 10, 25];
	// settings: all whole numbers, so a set of settings is a short code and the same settings always give the same code.
	//   y0 = first year of the history counted, def = 0 world wars only / 1 broad, nuc = nuclear-age factor %, ten = today's tension %,
	//   clk = weight % of the Doomsday Clock signal, mkt = weight % of a live world-war market, tr = yearly change in risk in tenths of a %.
	W.FIELDS = [
		{ k: 'y0', min: 1600, max: 1990, def: 1815 }, { k: 'def', min: 0, max: 1, def: 0 }, { k: 'nuc', min: 10, max: 300, def: 50 },
		{ k: 'ten', min: 25, max: 500, def: 150 }, { k: 'clk', min: 0, max: 100, def: 0 }, { k: 'mkt', min: 0, max: 100, def: 0 }, { k: 'tr', min: -100, max: 100, def: 0 }
	];
	W.DEFAULTS = {}; W.FIELDS.forEach(function (f) { W.DEFAULTS[f.k] = f.def; });
	W.modelClean = function (s) {
		var o = {}; s = s && typeof s === 'object' ? s : {};
		W.FIELDS.forEach(function (f) { var v = Math.round(+s[f.k]); o[f.k] = isFinite(v) ? Math.max(f.min, Math.min(f.max, v)) : f.def; });
		return o;
	};
	W.modelEncode = function (s) { var c = W.modelClean(s); return W.FIELDS.map(function (f) { return c[f.k]; }).join('_'); };
	W.modelDecode = function (str) {
		var a = String(str || '').split('_');
		if (a.length !== W.FIELDS.length || a.some(function (x) { return !/^-?\d{1,4}$/.test(x); })) return null;
		var o = {}; W.FIELDS.forEach(function (f, i) { o[f.k] = +a[i]; });
		var c = W.modelClean(o);
		return W.modelEncode(c) === String(str) ? c : null;     // out-of-range codes are refused, not quietly changed
	};
	W.sameSettings = function (a, b) { return W.modelEncode(a) === W.modelEncode(b); };
	// ready-made settings ("models") the visitor can flip between; 'mes' is the page's suggested starting point
	W.PRESETS = [
		{ id: 'mes', name: 'Suggested', s: { y0: 1815, def: 0, nuc: 50, ten: 150 }, note: 'World wars since 1815, halved for the nuclear age, raised by half for today\'s tensions.' },
		{ id: 'hist', name: 'History only', s: { y0: 1815, def: 0, nuc: 100, ten: 100 }, note: 'Just the 1815-today rate of world wars, nothing added or taken away.' },
		{ id: 'long', name: 'Long history', s: { y0: 1600, def: 1, nuc: 50, ten: 100 }, note: 'Every war among most of the great powers since 1600, halved for the nuclear age.' },
		{ id: 'nuke', name: 'Nuclear peace', s: { y0: 1946, def: 0, nuc: 100, ten: 100 }, note: 'Counts only the years since 1946, when there has been no world war.' },
		{ id: 'clock', name: 'Doomsday Clock', s: { y0: 1815, def: 0, nuc: 50, ten: 100, clk: 50 }, note: 'Lets the Doomsday Clock (closer than its average) raise the risk.' },
		{ id: 'rise', name: 'Rising', s: { y0: 1815, def: 0, nuc: 50, ten: 150, tr: 30 }, note: 'The suggested settings with the risk growing 3% a year.' },
		{ id: 'cool', name: 'Cooling', s: { y0: 1815, def: 0, nuc: 50, ten: 100, tr: -30 }, note: 'No extra tension, and the risk easing 3% a year.' },
		{ id: 'mkt', name: 'With the market', s: { y0: 1815, def: 0, nuc: 50, ten: 150, mkt: 50 }, note: 'Half the suggested settings, half a live world-war market (when one is open).' }
	].map(function (p) { p.s = W.modelClean(Object.assign({}, W.DEFAULTS, p.s)); return p; });
	W.presetOf = function (s) { var c = W.modelEncode(s); for (var i = 0; i < W.PRESETS.length; i++) if (W.modelEncode(W.PRESETS[i].s) === c) return W.PRESETS[i]; return null; };

	// the Doomsday Clock's average setting, weighted by how long each setting stood (seconds), from a [[year, seconds], ...] list
	W.clockAvg = function (list, year) {
		var tot = 0, w = 0; list = list || [];
		for (var i = 0; i < list.length; i++) { var a = list[i][0], b = i + 1 < list.length ? list[i + 1][0] : (year || a + 1); if (b > a) { tot += list[i][1] * (b - a); w += b - a; } }
		return w ? tot / w : null;
	};
	// a live market's Yes price turned into a yearly rate: p% by a date that is `years` away -> -ln(1 - p) / years
	W.marketRate = function (p, years) {
		if (!(p > 0) || !(years > 0)) return null;
		return -Math.log(1 - Math.min(0.99, p / 100)) / Math.max(0.25, years);
	};
	// chance within T years when the yearly rate starts at h and changes by g a year (g = 0.03 for +3%): 1 - exp(-cumulative rate)
	W.chanceWithin = function (h, g, T) {
		if (!(h > 0) || !(T > 0)) return 0;
		var H = Math.abs(g) < 1e-9 ? h * T : h * (Math.pow(1 + g, T) - 1) / Math.log(1 + g);
		return (1 - Math.exp(-H)) * 100;
	};
	// ctx = {year, clock: {now: seconds, avg: seconds}, market: {p, years, title}}; returns every step so the page can show the working
	W.model = function (settings, ctx) {
		var s = W.modelClean(settings), c = ctx || {}, year = c.year || new Date().getFullYear(), steps = [];
		var wars = W.WARS.filter(function (x) { return x[0] >= s.y0 && x[0] < year && (s.def || !x[2]); });
		var T = Math.max(1, year - s.y0), base = (wars.length + 0.5) / T;
		steps.push(wars.length + ' war' + (wars.length === 1 ? '' : 's') + ' of that kind started in the ' + T + ' years from ' + s.y0 + ' to ' + year + ': (' + wars.length + ' + 0.5) ÷ ' + T + ' = ' + fp(base * 100) + ' a year');
		var h = base * s.nuc / 100;
		if (s.nuc !== 100) steps.push('× nuclear-age factor ' + s.nuc + '% = ' + fp(h * 100) + ' a year');
		h *= s.ten / 100;
		if (s.ten !== 100) steps.push('× today\'s tension ' + s.ten + '% = ' + fp(h * 100) + ' a year');
		var clockF = 1;
		if (s.clk && c.clock && c.clock.now > 0 && c.clock.avg > 0) {
			clockF = Math.pow(c.clock.avg / c.clock.now, s.clk / 100); h *= clockF;
			steps.push('× Doomsday Clock (average ' + r(c.clock.avg / 60, 1) + ' min ÷ now ' + r(c.clock.now / 60, 2) + ' min)^' + r(s.clk / 100, 2) + ' = ×' + r(clockF, 2) + ' → ' + fp(h * 100) + ' a year');
		}
		var mRate = c.market ? W.marketRate(c.market.p, c.market.years) : null, usedM = false;
		if (s.mkt && mRate) {
			h = Math.exp((1 - s.mkt / 100) * Math.log(h) + s.mkt / 100 * Math.log(mRate)); usedM = true;
			steps.push('blended ' + s.mkt + '% with the market (' + fp(c.market.p) + ' within ' + r(c.market.years, 2) + ' years = ' + fp(mRate * 100) + ' a year) → ' + fp(h * 100) + ' a year');
		} else if (s.mkt) steps.push('market weight ' + s.mkt + '% not used: no world-war market is open right now');
		var g = s.tr / 1000;
		if (g) steps.push('the yearly rate changes by ' + (g > 0 ? '+' : '') + r(g * 100, 1) + '% each year');
		var p = {};
		W.HORIZONS.forEach(function (Y) { p[Y] = W.chanceWithin(h, g, Y); });
		steps.push('chance within T years = 1 − e^(−total rate over T years): ' + W.HORIZONS.map(function (Y) { return Y + ' yr ' + fp(p[Y]); }).join(', '));
		return { s: s, wars: wars, years: T, base: base, h: h, g: g, clockF: clockF, market: usedM, p: p, steps: steps,
			at: function (Y) { return W.chanceWithin(h, g, Y); } };
	};

	// ---------- the shared settings board (api/ww-model.js) ----------
	W.HIVE_ID = 'mes_wwodds';
	W.HIVE_W = 3;                       // a Hive-signed vote counts 3 times an anonymous one
	W.boardScore = function (e) { return (e.a | 0) + W.HIVE_W * (e.h | 0); };
	W.entryId = function (s) { var c = W.modelEncode(s), x = 5381; for (var i = 0; i < c.length; i++) x = ((x * 33) ^ c.charCodeAt(i)) >>> 0; return 'm' + x.toString(36); };
	W.cleanName = function (n) {
		var t = String(n == null ? '' : n).normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
		if (/(https?:|www\.|\.(com|net|org|io|xyz|ru|cn)\b|@[a-z0-9]|t\.me\/)/i.test(t)) return null;   // no links or handles in names
		return t;
	};
	// slurs are refused in names (same list as api/poll.js); letters spelled out one by one and leetspeak are folded first
	var SLUR = /(^|[^a-z])(n+i+g+(?:e+r+|a+h?|u+h)s?|f+a+g+(?:o+t+)?s?|k+i+k+e+s?|s+p+i+c+k?s?|w+e+t+b+a+c+k+s?|t+r+a+n+n+(?:y|i+e)s?|r+e+t+a+r+d+s?|g+o+o+k+s?)(?=$|[^a-z])/;
	var LEET = { '1': 'i', '!': 'i', '|': 'i', '3': 'e', '0': 'o', '@': 'a', '4': 'a', '$': 's', '5': 's', '7': 't' };
	W.hasSlur = function (t) {
		var x = String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[1!|30@4$57]/g, function (c) { return LEET[c]; }).replace(/[._*~+-]/g, ' ');
		x = x.replace(/(?:^|\s)((?:[a-z] ){2,}[a-z])(?=\s|$)/g, function (m, run) { return m.replace(run, run.replace(/ /g, '')); });
		return SLUR.test(x);
	};
	// a Hive custom_json the page asks Keychain to sign: {v:1, a:'pub', s:<code>, n:<name>} or {v:1, a:'vote', id, up}
	W.hivePub = function (s, name) { return JSON.stringify({ v: 1, a: 'pub', s: W.modelEncode(s), n: W.cleanName(name) || '' }); };
	W.hiveVote = function (id, up) { return JSON.stringify({ v: 1, a: 'vote', id: String(id), up: up === false ? 0 : 1 }); };
	// account history -> our ops signed by acct with its posting key alone
	W.parseHistory = function (entries, acct) {
		var out = [];
		(entries || []).forEach(function (e) {
			var x = e && e[1] || {}, op = x.op;
			if (!op || op[0] !== 'custom_json' || !op[1] || op[1].id !== W.HIVE_ID) return;
			var au = op[1].required_posting_auths || [];
			if (au.length !== 1 || au[0] !== acct || (op[1].required_auths || []).length) return;
			var j; try { j = typeof op[1].json === 'string' ? JSON.parse(op[1].json) : op[1].json; } catch (er) { return; }
			if (!j || typeof j !== 'object' || j.v !== 1) return;
			var ts = String(x.timestamp || '');
			out.push({ trx: x.trx_id || '', ts: Date.parse(ts + (/Z$/.test(ts) ? '' : 'Z')) || 0, j: j });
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
