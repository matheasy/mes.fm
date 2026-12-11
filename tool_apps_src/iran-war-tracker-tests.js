// Tests for MES Iran War Tracker: node tool_apps_src/iran-war-tracker-tests.js
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const I = require('./iran-war-tracker/lib.js');
const D = require('./iran-war-tracker/data.js').DATA;
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// the API's copy of the lib must be byte-identical
ok(fs.readFileSync(path.join(__dirname, 'iran-war-tracker/lib.js'), 'utf8') === fs.readFileSync(path.join(__dirname, '../mes.fm/api/_iran-lib.js'), 'utf8'), 'mes.fm/api/_iran-lib.js differs: cp tool_apps_src/iran-war-tracker/lib.js mes.fm/api/_iran-lib.js');

// ---------- data ----------
const ymd = /^\d{4}-\d\d-\d\d$/, url = /^https:\/\/[^\s"<>]+$/;
ok(ymd.test(D.checked), 'checked date');
const ids = {};
ok(D.events.length >= 30, 'enough events: ' + D.events.length);
D.events.forEach((e) => {
	const w = 'event ' + e.id;
	ok(/^[a-z0-9-]{3,60}$/.test(e.id) && !ids[e.id], w + ': id unique + url-safe'); ids[e.id] = 1;
	ok(ymd.test(e.date) && e.date >= '2025-06-01' && e.date <= D.checked, w + ': date ' + e.date);
	ok(I.SIDES[e.by], w + ': by ' + e.by);
	ok(I.TYPES[e.type], w + ': type ' + e.type);
	ok(I.COUNTRY[e.cc], w + ': country ' + e.cc);
	ok(isFinite(e.lat) && isFinite(e.lon) && e.lat > -10 && e.lat < 45 && e.lon > 25 && e.lon < 85, w + ': coordinates in the region ' + e.lat + ',' + e.lon);
	ok(e.place && e.place.length < 80, w + ': place');
	ok(e.desc && e.desc.length >= 20 && e.desc.length < 420, w + ': description length');
	ok(url.test(e.src) && e.srcName, w + ': source link');
	// neutral wording: no loaded words in the hand-written descriptions
	ok(!/\b(heroic|cowardly|terrorist regime|zionist entity|evil|glorious|martyrs?|brutal|savage|aggressor|criminal)\b/i.test(e.desc), w + ': neutral wording');
});
// both directions and both wars are represented
ok(D.events.some((e) => I.grpOf(e) === 'on') && D.events.some((e) => I.grpOf(e) === 'by'), 'both directions');
ok(D.events.some((e) => I.warOf(e) === '2025') && D.events.some((e) => I.warOf(e) === '2026'), 'both wars');
// coordinates of a few known places (within ~0.3 degrees) where they are listed
const KNOWN = { fordow: [34.88, 50.99], natanz: [33.72, 51.73], 'al udeid': [25.12, 51.32] };
D.events.forEach((e) => { Object.keys(KNOWN).forEach((k) => { if (e.place.toLowerCase().indexOf(k) >= 0) ok(Math.abs(e.lat - KNOWN[k][0]) < 0.35 && Math.abs(e.lon - KNOWN[k][1]) < 0.35, e.id + ': ' + k + ' coordinates'); }); });
(D.phases || []).forEach((p) => { ok(ymd.test(p.from) && (!p.to || ymd.test(p.to)) && p.label && (!p.src || url.test(p.src)), 'phase ' + p.label); });
['energy', 'effects', 'statements'].forEach((k) => (D[k] || []).forEach((x) => { ok(ymd.test(x.date) && url.test(x.source_url) && x.source_name, k + ' item ' + x.date + ' ' + (x.place || x.who || '')); }));
(D.energy || []).forEach((x) => ok(isFinite(x.lat) && isFinite(x.lon) && x.what && x.place, 'energy ' + x.place));
(D.statements || []).forEach((x) => ok(x.who && x.summary && x.summary.length < 400, 'statement ' + x.who));
(D.accounts || []).forEach((a) => ok(a.name && url.test(a.url), 'account ' + a.name));

// ---------- helpers ----------
const ev = [
	{ id: 'a', date: '2025-06-13', by: 'israel', type: 'nuclear', cc: 'IR', place: 'Natanz', desc: 'x', lat: 33.7, lon: 51.7 },
	{ id: 'b', date: '2026-03-01', by: 'iran', type: 'air-base', cc: 'QA', place: 'Al Udeid', desc: 'y', lat: 25.1, lon: 51.3 },
	{ id: 'c', date: '2026-03-03', by: 'us', type: 'military', cc: 'IR', place: 'Bandar Abbas', desc: 'z', lat: 27.2, lon: 56.3 }];
ok(I.filter(ev, { war: '2025' }).length === 1, 'war filter');
ok(I.filter(ev, { side: 'on' }).map((e) => e.id).join() === 'a,c', 'side filter');
ok(I.filter(ev, { types: { nuclear: false } }).length === 2, 'type filter');
ok(I.filter(ev, { q: 'qatar' }).length === 1 && I.filter(ev, { q: 'bandar abbas' })[0].id === 'c', 'search by country name and words');
ok(I.sortEvents(ev, 'desc')[0].id === 'c' && I.sortEvents(ev, 'asc')[0].id === 'a', 'sort');
const pd = I.perDay(ev.slice(1)); ok(pd.length === 3 && pd[0][2] === 1 && pd[2][1] === 1 && pd[1][1] === 0, 'per day');
const c = I.counts(ev); ok(c.on === 2 && c.by === 1 && c.countries === 2, 'counts');
const sp = I.spread([ev[0], Object.assign({}, ev[0], { id: 'a2' })]); ok(sp[0].lat === 33.7 && sp[1].lat !== 33.7, 'spread duplicates');
ok(I.geojson(ev).features.length === 3 && I.geojson(ev).features[1].properties.col === I.SIDES.iran.col, 'geojson');
ok(JSON.stringify(I.parseQuery('?tab=hormuz&war=2025&side=by&e=2026-03-01-al-udeid&x=<b>')) === '{"tab":"hormuz","war":"2025","side":"by","e":"2026-03-01-al-udeid"}', 'query');
ok(!I.parseQuery('?tab=evil&e=<script>').tab && !I.parseQuery('?e=<script>').e, 'query refuses bad values');
ok(I.phaseAt([{ from: '2026-02-28', to: '2026-04-07', label: 'x' }], '2026-03-10').label === 'x' && !I.phaseAt([{ from: '2026-02-28', to: '2026-04-07', label: 'x' }], '2026-05-01'), 'phase at');
// news / market filters
ok(I.isWarNews('US strikes hit Isfahan', '') && I.isWarNews('Talks on Iran nuclear deal', ''), 'iran news');
ok(!I.isWarNews('Hezbollah protests enter 10th day', '') && I.isWarNews('Houthi drones strike tanker', ''), 'ally news needs a war word');
ok(!I.isWarNews('Iranian scholar publishes new book', '', null, true) && I.isWarNews('Iran says missile strikes will continue', '', null, true), 'strict feeds');
ok(I.isWarNews('حمله به تهران', '', 'fa') && !I.isWarNews('Bolsa sobe', '', 'pt-BR'), 'language headlines');
ok(I.isWarMarket('Will the U.S. invade Iran before 2027?') && I.isWarMarket('Strait of Hormuz traffic returns to normal') && !I.isWarMarket('Fed rate cut in March?'), 'markets');
// PortWatch
const pw = I.parsePortWatch({ features: [{ attributes: { date: Date.UTC(2026, 1, 27), n_total: 60, n_tanker: 30 } }, { attributes: { date: '2026-02-26', n_total: 62, n_tanker: 31 } }, { attributes: { date: Date.UTC(2026, 1, 27), n_total: 60, n_tanker: 30 } }, { attributes: { date: Date.UTC(2026, 2, 2), n_total: 3, n_tanker: 1 } }] });
ok(pw.length === 3 && pw[0][0] === '2026-02-26' && pw[2][1] === 3, 'portwatch parse + dedupe + sort');
ok(I.avg(pw, '2026-02-26', '2026-02-27') === 61 && I.avg(pw, '2026-02-26', '2026-02-27', 2) === 30.5 && I.avg(pw, '2030-01-01', '2030-01-02') === null, 'avg');
assert.throws(() => I.parsePortWatch({}));
ok(I.addDays('2026-02-28', 1) === '2026-03-01', 'addDays');
const bk = I.bucket([['2026-12-07', 2, 1], ['2026-12-08', 4, 3], ['2026-12-14', 6, null]], 'week'); ok(bk.length === 2 && bk[0][0] === '2026-12-07' && bk[0][1] === 3 && bk[0][2] === 2 && bk[1][2] === null, 'weekly buckets');
const bm = I.bucket([['2026-11-30', 2], ['2026-12-01', 4], ['2026-12-31', 6]], 'month'); ok(bm.length === 2 && bm[1][0] === '2026-12-01' && bm[1][1] === 5 && bm[1].days === 2, 'monthly buckets');
const pw2 = I.parsePortWatch({ features: [{ attributes: { date: '2026-12-06', n_total: 2, n_tanker: 1, n_container: 0, n_dry_bulk: 0, n_general_cargo: 1, n_roro: 0, capacity_tanker: 39815 } }] }); ok(pw2[0].join() === '2026-12-06,2,1,0,0,1,0,39815', 'portwatch ship types');
// T
I.L = { s: { 'Up to {d}': 'تا {d}' } }; ok(I.T('Up to {d}', { d: 'x' }) === 'تا x' && I.T('Other') === 'Other', 'T'); I.L = null;

// ---------- translations: every language file complete, same placeholders ----------
const { execFileSync } = require('child_process');
try { execFileSync('node', [path.join(__dirname, 'iran-war-tracker/i18n/extract.js'), '--check'], { stdio: 'pipe' }); n++; }
catch (e) { throw new Error('translations incomplete:\n' + (e.stdout || '') + (e.stderr || '')); }

// ---------- the API with fetch mocked ----------
(async () => {
	const API = require('../mes.fm/api/iran-war.js');
	const real = global.fetch;
	global.fetch = async (u) => {
		const s = String(u);
		const R = (body, type) => ({ ok: true, status: 200, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
		if (s.indexOf('arcgis') >= 0) return R({ features: [{ attributes: { date: Date.UTC(2026, 1, 20), n_total: 64, n_tanker: 30 } }, { attributes: { date: Date.UTC(2026, 2, 5), n_total: 3, n_tanker: 1 } }] });
		if (s.indexOf('yahoo') >= 0) return R({ chart: { result: [{ meta: { regularMarketPrice: 80, chartPreviousClose: 79, regularMarketTime: 1765000000 }, timestamp: [1764900000, 1765000000], indicators: { quote: [{ close: [79, 80] }] } }] } });
		if (s.indexOf('polymarket') >= 0) return R([{ id: '1', slug: 'us-iran', title: 'Will the U.S. invade Iran before 2027?', endDate: '2027-01-01T00:00:00Z', markets: [{ active: true, closed: false, outcomes: '["Yes","No"]', outcomePrices: '["0.1","0.9"]', volume: '1000' }] }, { id: '2', slug: 'fed', title: 'Fed cut?', endDate: '2027-01-01T00:00:00Z', markets: [{ active: true, closed: false, outcomes: '["Yes","No"]', outcomePrices: '["0.5","0.5"]' }] }]);
		if (s.indexOf('kalshi') >= 0) return R({ events: [] });
		return R('<rss><channel><item><title>Iran says strikes on Isfahan continue</title><link>https://example.org/a</link><pubDate>Wed, 09 Dec 2026 10:00:00 GMT</pubDate></item><item><title>Football results</title><link>https://example.org/b</link></item></channel></rss>');
	};
	const o = await API.collect();
	global.fetch = real;
	ok(o.sources.hormuz.ok && o.sources.hormuz.data.rows.length === 2, 'api hormuz');
	ok(o.sources.prices.ok && o.sources.prices.data.length === API.PRICES.length, 'api prices');
	ok(o.sources.poly.ok && o.sources.poly.data.length === 1 && /Iran/.test(o.sources.poly.data[0].title), 'api markets filtered to the war');
	ok(o.sources.news.ok && o.sources.news.data.items.every((i) => /Iran/.test(i.title)), 'api news filtered');
	console.log('iran-war-tracker: ' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
