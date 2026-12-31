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
	assert.strictEqual(g('Will the U.S. invade Cuba in 2026?'), 'americas');
	assert.strictEqual(g('US strike on Mexico by...?'), 'americas');
	assert.strictEqual(g('US-Cuba effective ceasefire continues through...?'), null);
	assert.strictEqual(g('Congress Passes Cuba War Powers Resolution by...?'), null);
	assert.strictEqual(g('Marco Rubio visits Cuba by...?'), null);
	assert.strictEqual(g('Miguel Díaz-Canel out as leader of Cuba by...?'), null);
	[
		'US-Iran Final Nuclear Deal by…?', 'US-China-Russia Nuclear Deal by…?', 'Ukraine joins NATO before 2027?', 'NATO dissolves before 2027?',
		'2026 Taiwanese Local Elections: Party Winner', 'Russia x Ukraine Ceasefire by...?', 'Putin out as President of Russia by...?',
		'Iran agrees to surrender enriched uranium stockpile by...?', 'Ambassador to NATO', 'Russian nuclear warhead stockpile estimate in 2027?',
		'Number of North Korea Missile Tests in December 2026?', 'EU country blames Russia for new sabotage attack by...?', 'Best Chinese AI Company',
		'Iran full airspace closure by...?', 'Strait of Hormuz traffic returns to normal by December 31?', 'Lai Ching-te out as President of Taiwan'
	].forEach((x) => assert.strictEqual(g(x), null, x));
});

t('events: dated, newest first, each with a source; the model does not use them', () => {
	W.EVENTS.forEach((e, i) => { assert(/^\d{4}-\d\d-\d\d$/.test(e[0]) && e[1].length > 20 && e[2] && /^https:\/\//.test(e[3])); if (i) assert(W.EVENTS[i - 1][0] > e[0]); });
	assert(W.EVENTS_CHECKED >= W.EVENTS[0][0]);
	const a = W.model({}, { year: 2026 }).p[10], keep = W.EVENTS; W.EVENTS = []; assert.strictEqual(W.model({}, { year: 2026 }).p[10], a); W.EVENTS = keep;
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
	const files = ['world-war-odds/content.html', 'world-war-odds/app.js', 'world-war-odds/seo/en.html', 'world-war-odds/lib.js', 'world-war-odds/model.js'].map((f) => fs.readFileSync(path.join(__dirname, f), 'utf8')).join('\n');
	assert(!/ww3 is coming|world war (3|iii) is (coming|near|likely|inevitable)|war is coming|will start a war|doomed|imminent|prepare for war|buy now|you should (buy|sell|bet)/i.test(files), 'neutral wording only');
	assert(!/\b(our|MES) (forecast|prediction|odds of)\b/i.test(files), 'no forecast of our own');
});

t('sample data for local previews parses and fits', () => {
	const p = path.join(root, 'mes.fm/world-war-odds/data/sample.json');
	const j = JSON.parse(fs.readFileSync(p, 'utf8'));
	assert(j.sources.poly.ok && j.sources.poly.data.length >= 5);
	j.sources.poly.data.forEach((m) => { assert(W.groupOf(m.title) === m.grp, m.title); assert(/^https:\/\/polymarket\.com\//.test(m.url)); assert(W.headline(m)); });
});

// ---------- the settings model ----------
const ctx0 = { year: 2026, clock: { now: 85, avg: 405 } };
t('model: suggested settings give the documented numbers', () => {
	const m = W.model(W.PRESETS[0].s, ctx0);
	assert.strictEqual(m.wars.length, 2); assert.strictEqual(m.years, 211);
	assert(Math.abs(m.base - 2.5 / 211) < 1e-12);
	assert(Math.abs(m.h - 2.5 / 211 * 0.5 * 1.5) < 1e-12);
	[[1, 0.885], [5, 4.35], [10, 8.5], [25, 19.9]].forEach(([y, v]) => assert(Math.abs(m.p[y] - v) < 0.05, y + ': ' + m.p[y]));
	assert(m.steps.length >= 3 && /211 years/.test(m.steps[0]));
});
t('model: chanceWithin is 1 - e^-H, rises with time, trend math', () => {
	assert(Math.abs(W.chanceWithin(0.01, 0, 10) - (1 - Math.exp(-0.1)) * 100) < 1e-9);
	assert.strictEqual(W.chanceWithin(0, 0, 10), 0);
	let last = 0; for (let y = 1; y <= 100; y++) { const p = W.chanceWithin(0.01, 0.02, y); assert(p > last && p < 100); last = p; }
	// a +g trend sums h(1+g)^t over time: compare with a fine numeric sum
	let H = 0; const g = 0.05, h = 0.01, dt = 1e-4; for (let i = 0; i < 200000; i++) H += h * Math.pow(1 + g, (i + 0.5) * dt) * dt;
	assert(Math.abs(W.chanceWithin(h, g, 20) - (1 - Math.exp(-H)) * 100) < 1e-4);
	assert(W.chanceWithin(h, -0.05, 25) < W.chanceWithin(h, 0, 25));
});
t('model: each setting moves the numbers the right way', () => {
	const b = W.model(W.DEFAULTS, ctx0).p[10], set = (k, v) => W.model(Object.assign({}, W.DEFAULTS, { [k]: v }), ctx0).p[10];
	assert(set('nuc', 100) > b && set('nuc', 20) < b);
	assert(set('ten', 300) > b && set('ten', 50) < b);
	assert(W.model(Object.assign({}, W.DEFAULTS, { y0: 1700, def: 1 }), ctx0).p[10] > W.model(Object.assign({}, W.DEFAULTS, { y0: 1700 }), ctx0).p[10]);
	assert(W.model(Object.assign({}, W.DEFAULTS, { y0: 1600, def: 1 }), ctx0).wars.length === 8);
	assert(W.model(Object.assign({}, W.DEFAULTS, { y0: 1946 }), ctx0).wars.length === 0);
	assert(set('clk', 100) > b);                                   // the clock (85 s) is closer than its average
	assert.strictEqual(W.model(Object.assign({}, W.DEFAULTS, { clk: 100 }), { year: 2026 }).p[10], b);   // no clock data: no effect
	assert(set('tr', 50) > b && set('tr', -50) < b);
	// market blend: 50% weight lands between the model and the market (log scale)
	const mk = { p: 40, years: 1, title: 'x' }, m0 = W.model(W.DEFAULTS, ctx0), mb = W.model(Object.assign({}, W.DEFAULTS, { mkt: 50 }), Object.assign({ market: mk }, ctx0));
	assert(mb.market && mb.h > m0.h && mb.h < W.marketRate(40, 1));
	assert(Math.abs(mb.h - Math.sqrt(m0.h * W.marketRate(40, 1))) < 1e-12);
	assert(!W.model(Object.assign({}, W.DEFAULTS, { mkt: 50 }), ctx0).market);
	W.PRESETS.forEach((p) => { const m = W.model(p.s, ctx0); W.HORIZONS.forEach((y) => assert(m.p[y] > 0 && m.p[y] < 100, p.id)); });
});
t('model: settings codes round-trip and refuse junk', () => {
	W.PRESETS.forEach((p) => { const c = W.modelEncode(p.s); assert.deepStrictEqual(W.modelDecode(c), p.s, c); assert.strictEqual(W.presetOf(W.modelDecode(c)).id, p.id === 'mkt' ? 'mkt' : p.id); });
	assert.strictEqual(W.modelEncode(W.PRESETS[0].s), '1815_0_50_150_0_0_0');
	['', 'x', '1815_0_50_150_0_0', '1815_0_50_150_0_0_0_1', '1815_0_5000_150_0_0_0', '1815_0_50_150_0_0_0.5', '<b>', '1815_0_50_-150_0_0_0'].forEach((c) => assert.strictEqual(W.modelDecode(c), null, c));
	assert.deepStrictEqual(W.modelClean({ y0: 99999, nuc: 'x', tr: -500 }), Object.assign({}, W.DEFAULTS, { y0: 1990, tr: -100 }));
	const ids = new Set(W.PRESETS.map((p) => W.entryId(p.s))); assert.strictEqual(ids.size, W.PRESETS.length);
	W.PRESETS.forEach((p) => assert(/^m[0-9a-z]{1,8}$/.test(W.entryId(p.s))));
});
t('names, slurs, Hive JSON and history parsing', () => {
	assert.strictEqual(W.cleanName('  My  <b>view</b> '), 'My bview/b');
	['see https://x.y', 'www.spam', 'buy at spam.com', 'follow @bob', 't.me/x'].forEach((n) => assert.strictEqual(W.cleanName(n), null, n));
	assert(W.hasSlur('f a g') && W.hasSlur('r3tard') && !W.hasSlur('Long peace') && !W.hasSlur('Scunthorpe'));
	assert.deepStrictEqual(JSON.parse(W.hivePub(W.PRESETS[1].s, 'Hist')), { v: 1, a: 'pub', s: '1815_0_100_100_0_0_0', n: 'Hist' });
	assert.deepStrictEqual(JSON.parse(W.hiveVote('mabc', false)), { v: 1, a: 'vote', id: 'mabc', up: 0 });
	const e = (acct, j, extra) => [1, Object.assign({ trx_id: 'a'.repeat(40), timestamp: '2026-12-12T10:00:00', op: ['custom_json', { id: W.HIVE_ID, required_auths: [], required_posting_auths: [acct], json: JSON.stringify(j) }] }, extra || {})];
	assert.strictEqual(W.parseHistory([e('bob', { v: 1, a: 'vote' })], 'bob').length, 1);
	assert.strictEqual(W.parseHistory([e('eve', { v: 1 })], 'bob').length, 0);
	assert.strictEqual(W.parseHistory([e('bob', { v: 2 })], 'bob').length, 0);
	const act = e('bob', { v: 1 }); act[1].op[1].required_auths = ['bob']; assert.strictEqual(W.parseHistory([act], 'bob').length, 0);
	assert.strictEqual(W.parseHistory([e('bob', { v: 1 })], 'bob')[0].ts, Date.parse('2026-12-12T10:00:00Z'));
	assert.strictEqual(W.boardScore({ a: 4, h: 2 }), 4 + 2 * W.HIVE_W);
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

	// ---------- settings board API (api/ww-model.js) with a fake Redis + Hive node ----------
	n++;
	try {
		process.env.UPSTASH_REDIS_REST_URL = 'http://redis.test'; process.env.UPSTASH_REDIS_REST_TOKEN = 't';
		const store = new Map(), sets = new Map(), hs = new Map(), chain = {};
		const H = (k) => { if (!hs.has(k)) hs.set(k, new Map()); return hs.get(k); }, Z = (k) => { if (!sets.has(k)) sets.set(k, new Set()); return sets.get(k); };
		const realFetch = global.fetch;
		global.fetch = async (url, opts) => {
			if (!/redis\.test/.test(url)) { const q = JSON.parse(opts.body); return { json: async () => ({ result: chain[q.params[0]] || [] }) }; }
			const out = JSON.parse(opts.body).map((c) => {
				const [op, k] = c;
				switch (op) {
					case 'INCR': { const v = (+store.get(k) || 0) + 1; store.set(k, String(v)); return { result: v }; }
					case 'EXPIRE': return { result: 1 };
					case 'SET': if (c.includes('NX') && store.has(k)) return { result: null }; store.set(k, c[2]); return { result: 'OK' };
					case 'HGET': return { result: H(k).has(c[2]) ? H(k).get(c[2]) : null };
					case 'HSET': H(k).set(c[2], c[3]); return { result: 1 };
					case 'HLEN': return { result: H(k).size };
					case 'HGETALL': return { result: [].concat(...[...H(k).entries()]) };
					case 'HINCRBY': { const v = (+H(k).get(c[2]) || 0) + +c[3]; H(k).set(c[2], String(v)); return { result: v }; }
					case 'SADD': { const s = Z(k), had = s.has(c[2]); s.add(c[2]); return { result: had ? 0 : 1 }; }
					case 'SREM': return { result: Z(k).delete(c[2]) ? 1 : 0 };
					case 'SISMEMBER': return { result: Z(k).has(c[2]) ? 1 : 0 };
					case 'SCARD': return { result: Z(k).size };
				}
				return { result: null };
			});
			return { json: async () => out };
		};
		const api = require(path.join(root, 'mes.fm/api/ww-model.js'));
		const call = async (method, body, ip) => {
			const res = { code: 0, headers: {}, body: null, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
			await api({ method, query: {}, headers: { 'x-forwarded-for': ip || '1.1.1.1', 'content-type': 'application/json' }, body }, res); return res;
		};
		const vid = (i) => String(i).padStart(32, '0').replace(/[^0-9a-f]/g, 'a');
		const sug = W.modelEncode(W.PRESETS[0].s), idS = W.entryId(W.PRESETS[0].s);
		let r = await call('POST', { act: 'pub', s: sug, n: 'Mine', vid: vid(1), t: 500 });
		assert.strictEqual(r.code, 400, 'too fast');
		r = await call('POST', { act: 'pub', s: sug, n: 'Mine', vid: vid(1), t: 5000, hp: 'x' });
		assert(r.code === 200 && !H('wwm:e').size, 'honeypot stores nothing');
		r = await call('POST', { act: 'pub', s: '1815_0_9999_150_0_0_0', n: '', vid: vid(1), t: 5000 }); assert.strictEqual(r.code, 400, 'bad settings');
		r = await call('POST', { act: 'pub', s: sug, n: 'visit spam.com', vid: vid(1), t: 5000 }); assert.strictEqual(r.code, 400, 'link in name');
		r = await call('POST', { act: 'pub', s: sug, n: 'k i k e', vid: vid(1), t: 5000 }); assert.strictEqual(r.code, 400, 'slur');
		r = await call('POST', { act: 'pub', s: sug, n: 'Mine', vid: vid(1), t: 5000 });
		assert(r.code === 200 && r.body.id === idS && r.body.row.n === 'Mine' && r.body.row.by === '');
		r = await call('POST', { act: 'pub', s: sug, n: 'Other name', vid: vid(2), t: 5000 });
		assert.strictEqual(r.body.row.n, 'Mine', 'first name stays');
		// anonymous votes: one per browser, three browsers per network, take back works
		r = await call('POST', { act: 'vote', id: idS, up: true, vid: vid(1), t: 5000 }); assert.deepStrictEqual([r.code, r.body.a], [200, 1]);
		r = await call('POST', { act: 'vote', id: idS, up: true, vid: vid(1), t: 5000 }); assert.strictEqual(r.body.a, 1, 'same browser twice');
		await call('POST', { act: 'vote', id: idS, vid: vid(2), t: 5000 }); await call('POST', { act: 'vote', id: idS, vid: vid(3), t: 5000 });
		r = await call('POST', { act: 'vote', id: idS, vid: vid(4), t: 5000 }); assert.strictEqual(r.code, 409, 'fourth browser on one network');
		r = await call('POST', { act: 'vote', id: idS, vid: vid(4), t: 5000 }, '2.2.2.2'); assert.strictEqual(r.body.a, 4, 'another network');
		r = await call('POST', { act: 'vote', id: idS, up: false, vid: vid(1), t: 5000 }); assert.strictEqual(r.body.a, 3, 'taken back');
		r = await call('POST', { act: 'vote', id: 'mnope', vid: vid(1), t: 5000 }); assert.strictEqual(r.code, 404);
		// Hive: publish and vote from the chain
		let tn = 0; const putOp = (acct, j, ts) => { const trx = (++tn).toString(16).padStart(40, '0'); (chain[acct] = chain[acct] || []).push([tn, { trx_id: trx, timestamp: new Date(ts || Date.now()).toISOString().slice(0, 19), op: ['custom_json', { id: W.HIVE_ID, required_auths: [], required_posting_auths: [acct], json: JSON.stringify(j) }] }]); return trx; };
		r = await call('POST', { act: 'hvote', acct: 'alice', trx: 'f'.repeat(40) }); assert.strictEqual(r.code, 404, 'not on chain yet');
		const tv = putOp('alice', JSON.parse(W.hiveVote(idS, true)));
		r = await call('POST', { act: 'hvote', acct: 'alice', trx: tv }); assert.deepStrictEqual([r.code, r.body.h, r.body.a], [200, 1, 3]);
		r = await call('POST', { act: 'hvote', acct: 'alice', trx: tv }); assert.strictEqual(r.code, 409, 'same trx twice');
		r = await call('POST', { act: 'hvote', acct: 'bob', trx: tv }); assert.strictEqual(r.code, 404, 'someone else\'s trx');
		r = await call('POST', { act: 'hvote', acct: 'alice', trx: putOp('alice', JSON.parse(W.hiveVote(idS, true))) }); assert.strictEqual(r.body.h, 1, 'one Hive vote per account');
		r = await call('POST', { act: 'hvote', acct: 'alice', trx: putOp('alice', JSON.parse(W.hiveVote(idS, true)), Date.now() - 3 * 3600e3) }); assert.strictEqual(r.code, 422, 'too old');
		r = await call('POST', { act: 'hpub', acct: 'alice', trx: putOp('alice', JSON.parse(W.hiveVote(idS, true))) }); assert.strictEqual(r.code, 422, 'wrong kind');
		const s2 = W.PRESETS[3].s;
		r = await call('POST', { act: 'hpub', acct: 'bob', trx: putOp('bob', JSON.parse(W.hivePub(s2, 'Peace'))) });
		assert(r.code === 200 && r.body.row.by === 'bob' && r.body.row.hb === 1 && r.body.row.n === 'Peace');
		r = await call('POST', { act: 'hpub', acct: 'carol', trx: putOp('carol', JSON.parse(W.hivePub(W.PRESETS[0].s, ''))) });
		assert.strictEqual(r.body.row.by, 'carol', 'a Hive share claims an anonymous entry');
		r = await call('POST', { act: 'hvote', acct: 'alice', trx: putOp('alice', JSON.parse(W.hiveVote(idS, false))) }); assert.strictEqual(r.body.h, 0, 'Hive vote taken back');
		r = await call('GET');
		assert(r.code === 200 && r.body.hw === W.HIVE_W && r.body.rows.length === 2);
		const row = r.body.rows.find((x) => x.id === idS); assert.deepStrictEqual([row.a, row.h, row.s], [3, 0, sug]);
		// rate limit: publishes per network per hour
		let last; for (let i = 0; i < 8; i++) last = await call('POST', { act: 'pub', s: W.modelEncode(W.PRESETS[i % 8].s), n: '', vid: vid(9), t: 5000 }, '9.9.9.9');
		assert.strictEqual(last.code, 429, 'publish limit');
		r = await call('POST', 'x'.repeat(700)); assert.strictEqual(r.code, 400, 'too big');
		global.fetch = realFetch;
		console.log('ok   settings board API with a fake Redis + Hive node');
	} catch (e) { fails++; console.log('FAIL settings board API\n  ', e.stack); }
	console.log(fails ? 'FAILED ' + fails + ' of ' + n + ' tests' : 'all ' + n + ' world-war-odds tests passed');
	process.exit(fails ? 1 : 0);
})();
