// Tests for MES World War Odds: node tool_apps_src/world-war-odds-tests.js
const assert = require('assert'), fs = require('fs'), path = require('path');
const W = require('./world-war-odds/lib.js');
let fails = 0, n = 0;
function t(name, fn) { n++; try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n  ', e.message); } }
const root = path.join(__dirname, '..');

t('lib copy is byte-identical', () => {
	assert.strictEqual(fs.readFileSync(path.join(__dirname, 'world-war-odds/lib.js'), 'utf8'), fs.readFileSync(path.join(root, 'mes.fm/api/_ww-lib.js'), 'utf8'), 'cp tool_apps_src/world-war-odds/lib.js mes.fm/api/_ww-lib.js');
});

t('groups: what belongs and what does not', () => {
	const g = W.groupOf;
	assert.strictEqual(g('World War 3 before 2027?'), 'ww');
	assert.strictEqual(g('Will WW3 start by...?'), 'ww');
	assert.strictEqual(g('Russia nuclear test by...?'), 'nuclear');
	assert.strictEqual(g('Iran Nuke before 2027?'), 'nuclear');
	assert.strictEqual(g('NATO x Russia military clash by...?'), 'nato');
	assert.strictEqual(g('Will Russia invade a NATO country by...?'), 'nato');
	assert.strictEqual(g('Russian missile or drone impact in an EU country by...?'), 'nato');
	assert.strictEqual(g('US x Russia military clash by...?'), 'nato');
	assert.strictEqual(g('Will China invade Taiwan by end of 2026?'), 'asia');
	assert.strictEqual(g('China blockades Taiwan by...?'), 'asia');
	assert.strictEqual(g('US x China Military clash before 2027?'), 'asia');
	assert.strictEqual(g('Will North Korea invade South Korea before 2027?'), 'asia');
	assert.strictEqual(g('Will the U.S. invade Iran before 2027?'), 'mideast');
	[
		'US-Iran Final Nuclear Deal by…?', 'US-China-Russia Nuclear Deal by…?', 'Ukraine joins NATO before 2027?', 'NATO dissolves before 2027?',
		'2026 Taiwanese Local Elections: Party Winner', 'Russia x Ukraine Ceasefire by...?', 'Putin out as President of Russia by...?',
		'Iran agrees to surrender enriched uranium stockpile by...?', 'Ambassador to NATO', 'Russian nuclear warhead stockpile estimate in 2027?',
		'Number of North Korea Missile Tests in December 2026?', 'EU country blames Russia for new sabotage attack by...?', 'Best Chinese AI Company',
		'Iran full airspace closure by...?', 'Strait of Hormuz traffic returns to normal by December 31?', 'Lai Ching-te out as President of Taiwan'
	].forEach((x) => assert.strictEqual(g(x), null, x));
});

const mk = (id, title, o) => Object.assign({ id, title, src: 'Polymarket', url: 'https://polymarket.com/event/' + id, outcomes: [{ label: 'Yes', p: 3 }, { label: 'No', p: 97 }], binary: true, vol: 100 }, o || {});
t('pick: dedupe, only yes/no or dated, group order then volume', () => {
	const a = [mk('a', 'Will China invade Taiwan by end of 2026?', { vol: 5 }), mk('b', 'Russia nuclear test by...?', { vol: 1 }), mk('c', 'NATO x Russia military clash by...?', { vol: 9 })];
	const b = [mk('a', 'Will China invade Taiwan by end of 2026?'), mk('d', 'China x Japan military clash before 2027?', { vol: 50 }),
		mk('e', 'Some ladder about Taiwan invasion', { binary: false, outcomes: [{ label: '3', p: 40 }] }), mk('f', 'Taiwan election')];
	const p = W.pick([a, b, null]);
	assert.deepStrictEqual(p.map((m) => m.id), ['b', 'c', 'd', 'a']);
	assert.deepStrictEqual(p.map((m) => m.grp), ['nuclear', 'nato', 'asia', 'asia']);
});

t('choices and headline', () => {
	const bin = mk('x', 'Russia nuclear test by...?', { outcomes: [{ label: 'No', p: 99 }, { label: 'Yes', p: 1 }] });
	assert.deepStrictEqual(W.choices(bin), [{ label: 'Yes', p: 1 }]);
	assert.deepStrictEqual(W.headline(bin), { label: 'Yes', p: 1, i: 0 });
	const dated = mk('y', 'Russia military action against EU country by...?', { binary: false, dated: true, outcomes: [{ label: 'December 31', p: 4 }, { label: 'June 30, 2027', p: 15 }, { label: 'December 31, 2027', p: 31 }] });
	assert.strictEqual(W.choices(dated).length, 3);
	assert.deepStrictEqual(W.headline(dated), { label: 'December 31, 2027', p: 31, i: 2 });
	assert.strictEqual(W.headline({ outcomes: [] }), null);
});

t('combine: chain and highest, with the arithmetic shown', () => {
	const c = W.combine([{ p: 10, w: 50, label: 'A' }, { p: 20, w: 25, label: 'B' }, { p: 0, w: 90 }, { p: 30, w: 0 }]);
	// 1 - (1 - 0.05)(1 - 0.05) = 0.0975
	assert(Math.abs(c.p - 9.75) < 1e-9, c.p); assert.strictEqual(c.n, 2); assert.strictEqual(c.method, 'chain');
	assert(c.steps[0].startsWith('A: 10% × 50% = 5%'), c.steps[0]);
	assert(/= 9\.75%$/.test(c.steps[c.steps.length - 1]), c.steps[c.steps.length - 1]);
	const h = W.combine([{ p: 10, w: 50 }, { p: 20, w: 40 }], 'highest'); assert(Math.abs(h.p - 8) < 1e-9);
	assert.strictEqual(W.combine([], 'chain').p, 0);
	assert(Math.abs(W.combine([{ p: 150, w: 100 }]).p - 100) < 1e-9, 'clamped to 100');
	// chain never exceeds 100 and is never below the highest single one
	for (let i = 0; i < 200; i++) {
		const rows = Array.from({ length: 1 + (i % 6) }, (_, k) => ({ p: ((i * 37 + k * 13) % 100) + 0.5, w: ((i * 11 + k * 29) % 100) + 0.5 }));
		const ch = W.combine(rows).p, hi = W.combine(rows, 'highest').p;
		assert(ch <= 100 && ch >= hi - 1e-9);
	}
});

t('share link round trip, junk refused', () => {
	const sel = [{ id: 'pm123', c: 2, w: 40 }, { id: 'own', c: 0, w: 100, p: 3.25 }];
	const s = W.encode(sel); assert.strictEqual(s, 'pm123.2.40,own.0.100.3.25');
	assert.deepStrictEqual(W.decode(s), [{ id: 'pm123', c: 2, w: 40 }, { id: 'own', c: 0, w: 100, p: 3.25 }]);
	assert.deepStrictEqual(W.decode('<script>.1.2,x.y.z,pm1.1.500'), [{ id: 'pm1', c: 1, w: 100 }]);
	assert.deepStrictEqual(W.decode(''), []);
});

t('helpers', () => {
	assert.strictEqual(W.money(48721730), '$48.7M'); assert.strictEqual(W.money(0), '');
	assert.strictEqual(W.daysLeft('2027-01-01T00:00:00Z', Date.parse('2026-12-11T00:00:00Z')), 21);
	assert.strictEqual(W.fp(0.05), '0.05%'); assert.strictEqual(W.fp(12.345), '12.3%');
});

t('neutral wording in the page text', () => {
	const files = ['world-war-odds/content.html', 'world-war-odds/app.js', 'world-war-odds/seo/en.html', 'world-war-odds/lib.js'].map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
	assert(!/ww3 is coming|world war (3|iii) is (coming|near|likely|inevitable)|war is coming|will start a war|doomed|imminent|prepare for war|buy now|you should (buy|sell|bet)/i.test(files), 'neutral wording only');
	assert(!/\b(our|MES) (forecast|prediction|odds of)\b/i.test(files), 'no forecast of our own');
});

t('sample data for local previews parses and fits', () => {
	const p = path.join(root, 'mes.fm/world-war-odds/data/sample.json');
	const j = JSON.parse(fs.readFileSync(p, 'utf8'));
	assert(j.sources.poly.ok && j.sources.poly.data.length >= 5);
	j.sources.poly.data.forEach((m) => { assert(W.groupOf(m.title) === m.grp, m.title); assert(/^https:\/\/polymarket\.com\//.test(m.url)); assert(W.headline(m)); });
});

(async () => {
	n++;
	try {
		const fix = JSON.parse(fs.readFileSync(path.join(root, 'mes.fm/world-war-odds/data/sample.json'), 'utf8'));
		// rebuild gamma-like events from the sample so the job sees what Polymarket sends
		const ev = fix.sources.poly.data.slice(0, 6).map((m, i) => ({ id: 900 + i, slug: 's' + i, title: m.title, endDate: '2030-01-01T00:00:00Z', volume: 10 - i,
			markets: [{ active: true, closed: false, outcomes: '["Yes","No"]', outcomePrices: JSON.stringify(['0.03', '0.97']) }] }));
		const realFetch = global.fetch; let calls = 0;
		global.fetch = async (u) => { calls++; return { ok: true, json: async () => (/public-search/.test(u) ? { events: ev } : ev.concat([{ id: 1, slug: 'x', title: 'Taiwan election winner', markets: [] }])) }; };
		delete require.cache[require.resolve(path.join(root, 'mes.fm/api/world-war.js'))];
		const api = require(path.join(root, 'mes.fm/api/world-war.js'));
		const o = await api.collect();
		assert(o.sources.poly.ok && o.sources.poly.data.length === 6, JSON.stringify(o.sources.poly).slice(0, 200));
		assert(calls >= 10);
		let code = 0, hdr = {}; await api({}, { setHeader: (k, v) => { hdr[k] = v; }, status: (c) => { code = c; return { json: () => {} }; } });
		global.fetch = realFetch;
		assert.strictEqual(code, 200); assert(/s-maxage=600/.test(hdr['Cache-Control']));
		console.log('ok   aggregator with a fake Polymarket');
	} catch (e) { fails++; console.log('FAIL aggregator\n  ', e.message); }
	console.log(fails ? 'FAILED ' + fails + ' of ' + n + ' tests' : 'all ' + n + ' world-war-odds tests passed');
	process.exit(fails ? 1 : 0);
})();
