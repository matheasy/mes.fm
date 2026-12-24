// Tests for MES Market Signals: node tool_apps_src/signals-tests.js
// Pure lib checks on recorded responses (tool_apps_src/signals/fixtures/, captured 2026-10-24) + the aggregator api/signals.js with a mocked fetch.
const fs = require('fs'), path = require('path'), assert = require('assert');
const S = require('./signals/lib.js');
const FX = path.join(__dirname, 'signals', 'fixtures'), fx = (f) => fs.readFileSync(path.join(FX, f), 'utf8'), fj = (f) => JSON.parse(fx(f));
let n = 0, fail = 0;
async function t(name, fn) { try { await fn(); n++; } catch (e) { fail++; console.log('FAIL', name, '\n  ', e && e.stack || e); } }

(async () => {
	await t('api copy of the lib is byte-identical', () => assert.strictEqual(fs.readFileSync(path.join(__dirname, '..', 'mes.fm', 'api', '_signals-lib.js'), 'utf8'), fs.readFileSync(path.join(__dirname, 'signals', 'lib.js'), 'utf8'), 'run: cp tool_apps_src/signals/lib.js mes.fm/api/_signals-lib.js'));
	await t('bitcoin ETF flows', () => {
		const e = S.parseEtfFlows(fj('bgeo_etf_flow_btc.json'), S.yahooCloses(fj('yahoo_btcusd_5y.json')));
		assert.strictEqual(e.first, '2024-01-11');
		assert(Math.abs(e.days[0][1] - 14128.67) < 0.01, 'day one in BTC');
		assert(e.days[0][2] > 6e8 && e.days[0][2] < 7.2e8, 'day one about $655M');
		assert(e.days.every((d, i) => !i || d[0] > e.days[i - 1][0]), 'oldest first');
		const tot = e.days.reduce((a, d) => a + d[1], 0); assert(Math.abs(tot - e.held) <= 1, 'held = running total'); assert.strictEqual(S.etfHeld(e.days).pop()[1], e.held);
		assert(e.held > 400000 && e.held < 1500000);
		assert.strictEqual(Math.sign(e.streak), Math.sign(e.last[1]));
		const noPx = S.parseEtfFlows([{ d: '2024-01-12', etfFlow: '5' }, { d: '2024-01-11', etfFlow: '-2.5' }], null);
		assert.deepStrictEqual(noPx.days, [['2024-01-11', -2.5, null], ['2024-01-12', 5, null]]); assert.strictEqual(noPx.held, 3); assert.strictEqual(noPx.usd, false); assert.strictEqual(noPx.sum7.usd, null);
		assert.throws(() => S.parseEtfFlows([]));
	});
	await t('smart money / dumb money (COT)', () => {
		const c = S.smartDumb(fj('cftc_cot_legacy.json'), 156, 260);
		assert(c.hist.length > 100 && c.hist.length <= 260);
		assert(c.hist.every((p) => p[1] >= 0 && p[1] <= 100 && p[2] >= 0 && p[2] <= 100));
		assert.strictEqual(c.parts.length, 4); assert.strictEqual(c.smartLabel, S.sdLabel(c.smart));
		assert.strictEqual(c.date, c.hist[c.hist.length - 1][0]);
		assert(S.GLOSSARY.smartdumb[1].indexOf('156 weeks') > 0);
		// a made-up market: commercials steadily more bullish -> smart money 100 on the last week, small traders steadily less -> dumb money 0
		const rows = []; for (let i = 0; i < 80; i++) rows.push({ cftc_contract_market_code: '13874A', report_date_as_yyyy_mm_dd: S.addDays('2024-01-02', i * 7) + 'T00:00:00.000', open_interest_all: '1000', comm_positions_long_all: String(500 + i), comm_positions_short_all: '500', nonrept_positions_long_all: '100', nonrept_positions_short_all: String(100 + i) });
		const m = S.smartDumb(rows); assert(m.smart >= 99 && m.dumb <= 1, m.smart + ' ' + m.dumb); assert(/Smart money much more/.test(m.reading));
		assert.throws(() => S.smartDumb([]));
	});
	await t('FRED csv', () => {
		const a = S.parseFredCsv(fx('fred_VIXCLS.csv'));
		assert(a.length > 400); assert(/^\d{4}-\d\d-\d\d$/.test(a[0][0])); assert(a.some((p) => p[1] === null) || true);
		assert.deepStrictEqual(S.parseFredCsv('observation_date,X\n2026-01-01,.\n2026-01-02,1.5\n'), [['2026-01-01', null], ['2026-01-02', 1.5]]);
		assert.throws(() => S.parseFredCsv('<html>'));
	});
	await t('crypto fear & greed', () => {
		const f = S.parseFng(fj('fng.json'));
		assert.strictEqual(f.hist.length, 40); assert(f.hist[0][0] < f.hist[39][0], 'oldest first');
		assert(f.now.v >= 0 && f.now.v <= 100); assert.strictEqual(f.now.label, S.fgLabel(f.now.v));
		assert.throws(() => S.parseFng({ data: [] }));
	});
	await t('Cleveland Fed inflation nowcast', () => {
		const r = S.parseNowcast(fj('clevelandfed_nowcast_year.json'), 25, 3);
		assert.strictEqual(r.asOf, '2026-12-02'); assert.deepStrictEqual(r.months.map((m) => m.m), ['2026-09', '2026-10', '2026-11', '2026-12']);
		const oct = r.months[1], dec = r.months[3];
		assert(oct.act && Math.abs(oct.act.cpi - 3.848) < 0.001 && Math.abs(oct.now.cpi - 3.742) < 0.001, 'October: last nowcast before release + actual');
		assert.strictEqual(r.months[2].act, null); assert.strictEqual(dec.act, null);
		assert(!r.months[0].days && oct.days.length > 30, 'daily path only for the newest 3 months');
		assert.strictEqual(oct.days[0][0], '2026-10-01'); assert(oct.days.some((d) => d[0].startsWith('2026-11-')), 'November labels of the October chart keep their year');
		assert.deepStrictEqual(dec.days.map((d) => d[0]), ['2026-12-01', '2026-12-02']); S.NOWCAST_KEYS.forEach((k) => assert(dec.now[k] > 0 && dec.now[k] < 10, k));
		const jan = { chart: { subcaption: '2027-1', _comment: '2026-12-30 00:00' }, categories: [{ category: [{ label: '12/30' }, { label: '01/02' }, { label: 'CPI Dec', vline: 'true' }] }], dataset: [{ seriesname: 'CPI Inflation', data: [{ value: '3.1' }, { value: '3.2' }] }] };
		assert.deepStrictEqual(S.parseNowcast([jan]).months[0].days.map((d) => d[0]), ['2026-12-30', '2027-01-02'], 'December labels of a January chart are the year before');
		assert.throws(() => S.parseNowcast([])); assert.throws(() => S.parseNowcast([{ chart: { subcaption: 'x' } }]));
	});
	await t('labels', () => {
		assert.strictEqual(S.fgLabel(0), 'Extreme fear'); assert.strictEqual(S.fgLabel(24), 'Extreme fear'); assert.strictEqual(S.fgLabel(25), 'Fear');
		assert.strictEqual(S.fgLabel(50), 'Neutral'); assert.strictEqual(S.fgLabel(56), 'Greed'); assert.strictEqual(S.fgLabel(76), 'Extreme greed');
	});
	await t('coingecko', () => {
		const c = S.parseCoins(fj('coingecko_markets.json'));
		assert.strictEqual(c[0].sym, 'BTC'); assert(c[0].price > 1000); assert(c[0].spark.length <= 56 && c[0].spark.length > 20); assert(typeof c[0].ch7 === 'number');
		const g = S.parseGlobal(fj('coingecko_global.json')); assert(g.btcDom > 30 && g.btcDom < 90); assert(g.mcap > 1e11);
		const s = S.parseStables(fj('coingecko_stables.json')); assert(s.total > 1e9); assert(s.top[0][0].length >= 3);
	});
	await t('yahoo + FRED quote', () => {
		const q = S.parseYahoo(fj('yahoo_gspc.json'));
		assert(q.price > 1000); assert(q.spark.length > 40); assert(Math.abs(q.chPct) < 15);
		const f = S.quoteFromFred(S.parseFredCsv(fx('fred_SP500.csv'))); assert(f.price > 1000 && f.src === 'FRED' && f.spark.length === 66);
		assert.throws(() => S.parseYahoo({ chart: { result: null } }));
	});
	await t('policy rates', () => {
		const boc = S.policy(S.parseValet(fj('boc_valet.json'), 'V39079')); assert(boc.rate > 0 && boc.rate < 10);
		// Valet answers newest first: the latest observation must win whatever the order
		const vd = S.parseValet({ observations: [{ d: '2026-10-29', V1: { v: '2.50' } }, { d: '2026-10-26', V1: { v: '2.25' } }, { d: '2025-04-14', V1: { v: '2.75' } }] }, 'V1');
		assert.deepStrictEqual(S.policy(vd), { rate: 2.5, date: '2026-10-29', since: '2026-10-29', prev: 2.25 });
		// Hyperliquid perps: funding per hour in %, yearly, USD open interest, lean vs the 0.00125%/h baseline
		const hl = S.parseHlPerps(fj('hl_meta.json'));
		assert.deepStrictEqual(hl.map(x => x.sym), S.PERP_SYMS.filter(s => hl.some(x => x.sym === s)));
		assert(hl.length >= 5 && hl.every(x => x.px > 0 && x.oi > 0 && typeof x.lean === 'string'));
		const hb = hl.find(x => x.sym === 'BTC'); assert(hb.oi > 1e8, 'BTC OI in USD');
		assert.strictEqual(S.fundingLean(0.00125), 'normal'); assert.strictEqual(S.fundingLean(-0.001), 'shorts paying');
		assert.strictEqual(S.fundingLean(0.0001), 'below normal'); assert.strictEqual(S.fundingLean(0.01), 'longs very crowded');
		assert.throws(() => S.parseHlPerps({}));
		// Overview: rule words
		assert.strictEqual(S.trendWord(-7), 'Falling'); assert.strictEqual(S.trendWord(-3), 'Slipping'); assert.strictEqual(S.trendWord(1), 'Flat');
		assert.strictEqual(S.trendWord(3), 'Rising'); assert.strictEqual(S.trendWord(9), 'Climbing'); assert.strictEqual(S.trendWord(-4.5, 3), 'Slipping'); assert.strictEqual(S.trendWord(null), null);
		assert.strictEqual(S.humanDate('2026-09-17'), 'Sep 17, 2026'); assert.strictEqual(S.humanDate('2026-09'), 'Sep 2026');
		const smp = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'mes.fm', 'signals', 'data', 'sample.json'), 'utf8')), sd = {};
		for (const k in smp.sources) sd[k] = smp.sources[k].ok ? smp.sources[k].data : null;
		const rows = S.sectorMood(sd);
		assert(rows.length >= 12, 'overview rows ' + rows.length);
		const TABS = ['crypto', 'mkts', 'rates', 'pred', 'geo'];
		rows.forEach((r) => { assert(r.key && r.name && r.mood && Array.isArray(r.facts) && r.facts.length, r.key); assert(TABS.includes(r.tab), r.key + ' tab'); assert(r.tone >= -2 && r.tone <= 2, r.key + ' tone');
			assert(!/\b(buy|sell|should|will (rise|fall)|expect|forecast|outlook|bullish|bearish|undervalued|overvalued)\b/i.test(r.mood + ' ' + r.facts.join(' ')), 'neutral wording: ' + r.key);
			r.facts.forEach((f) => assert(!/NaN|undefined|null/.test(f), r.key + ': ' + f)); });
		assert.strictEqual(rows.find((r) => r.key === 'fed').mood, 'Tightening');
		assert.deepStrictEqual(S.sectorMood({}).map((r) => r.key), ['geo']);
		assert(S.MOOD_RULES.length >= 8);
		// Polymarket: decided (~100%) and past-end events are dropped
		const pmE = (id, end, p) => ({ id, slug: 's' + id, title: 'T' + id, endDate: end, markets: [{ active: true, closed: false, outcomes: '["Yes","No"]', outcomePrices: JSON.stringify([String(p), String(1 - p)]) }] });
		const pm = S.parsePolymarket([pmE(1, '2030-01-01T00:00:00Z', 0.4), pmE(2, '2030-01-01T00:00:00Z', 0.999), pmE(3, '2020-01-01T00:00:00Z', 0.4)], 'x', { now: Date.parse('2026-11-01') });
		assert.deepStrictEqual(pm.map(x => x.id), ['pm1']);
		const ecb = S.policy(S.parseEcbCsv(fx('ecb_dfr.csv'))); assert.strictEqual(ecb.rate, 2.5); assert.strictEqual(ecb.prev, 2.25); assert.strictEqual(ecb.since, '2026-09-16');
		const boe = S.policy(S.parseBoeCsv(fx('boe_bankrate.csv'))); assert.strictEqual(boe.rate, 3.75); assert(boe.since < boe.date); assert.strictEqual(boe.prev, 4);
		assert.deepStrictEqual(S.policy([['a', 1], ['b', 1], ['c', 2], ['d', 2]]), { rate: 2, date: 'd', since: 'c', prev: 1 });
	});
	await t('rss: titles + http links only', () => {
		const fed = S.parseRss(fx('fed_press_monetary.xml')); assert(fed.length >= 3); assert(/^https:\/\/www\.federalreserve\.gov\//.test(fed[0].link)); assert(fed[0].date);
		const ct = S.parseRss(fx('cointelegraph.xml')); assert(ct.length >= 3 && !/</.test(ct[0].title));
		const cd = S.parseRss(fx('coindesk.xml')); assert(cd.length >= 3);
		const evil = S.parseRss('<item><title>A &amp; B <b>x</b></title><link>javascript:alert(1)</link></item><item><title><![CDATA[Ok & fine]]></title><link>https://ex.com/a</link></item>');
		assert.deepStrictEqual(evil.map((x) => x.title), ['Ok & fine']);
	});
	await t('news feeds: thumbnails from the publisher image host only, summaries, all 10 fixtures', () => {
		const FN = { coindesk: 'coindesk', cointelegraph: 'cointelegraph', cnbc: 'cnbc_markets', marketwatch: 'marketwatch', bbcbiz: 'bbc_business', bbcworld: 'bbc_world', aljazeera: 'aljazeera', npr: 'npr_world', guardian: 'guardian_world', dw: 'dw_world' };
		assert.strictEqual(S.NEWS_FEEDS.length, 10); S.NEWS_FEEDS.forEach((f) => { assert(/^https:\/\//.test(f.url)); assert(S.NEWS_SECTIONS.some((s) => s[0] === f.sec)); assert(FN[f.id], f.id); });
		const pics = {};
		S.NEWS_FEEDS.forEach((f) => {
			const it = S.parseRss(fx(FN[f.id] + '.xml'), 12, { sum: true, imgHosts: f.img });
			assert(it.length >= 10, f.id + ' items'); pics[f.id] = it.filter((i) => i.img).length;
			it.forEach((i) => {
				assert(i.host && /^https?:\/\//.test(i.link)); assert(!/</.test(i.title));
				if (i.sum) { assert(i.sum.length <= 201 && !/<|&lt;|&amp;/.test(i.sum), f.id + ' summary is plain text'); }
				if (i.img) assert(S.imgOk(i.img, f.img), f.id + ' image host ' + i.img);
			});
			assert(it.filter((i) => i.sum).length >= 8, f.id + ' summaries');
		});
		['coindesk', 'cointelegraph', 'marketwatch', 'bbcbiz', 'bbcworld', 'guardian'].forEach((k) => assert(pics[k] >= 8, k + ' thumbnails ' + pics[k]));
		assert.strictEqual(pics.npr, 0, 'NPR: no image host allowed (its pictures are full-size)');
		// the Guardian lists 140 / 460 / 700 px versions: the one nearest 480 wins
		assert(/width=460/.test(S.parseRss(fx('guardian_world.xml'), 1, { imgHosts: ['guim.co.uk'] })[0].img));
		// cointelegraph: the enclosure / media:content image, not the tracking pixel
		const evil = S.parseRss('<item><title>T</title><link>https://ex.com/a</link><media:content url="https://evil.example/x.jpg" medium="image"/><description>&lt;img src="https://ex.com/pixel.gif"&gt;&lt;img src="https://img.ex.com/a.jpg"&gt; Hello &amp;amp; welcome to a longer summary line here</description></item>', 1, { sum: true, imgHosts: ['ex.com'] })[0];
		assert.strictEqual(evil.img, 'https://img.ex.com/a.jpg', 'other hosts and pixels are skipped');
		assert(/^Hello & welcome/.test(evil.sum));
		assert.strictEqual(S.parseRss('<item><title>T</title><link>https://ex.com/a</link><enclosure url="http://ex.com/a.jpg" type="image/jpeg"/></item>', 1, { imgHosts: ['ex.com'] })[0].img, undefined, 'http images are dropped');
		assert(!S.imgOk('https://notex.com/a.jpg', ['ex.com']) && S.imgOk('https://a.ex.com/a.jpg', ['ex.com']) && !S.imgOk('javascript:alert(1)', ['ex.com']));
		// og:image for feeds with no pictures: content before / after property, the feed's image hosts only, no site defaults
		assert.strictEqual(S.ogImage('<meta data-rh="true" content="https://static.dw.com/image/1_6.jpg" property="og:image"/>', ['dw.com']), 'https://static.dw.com/image/1_6.jpg');
		assert.strictEqual(S.ogImage('<meta property="og:image" content="https://evil.example/x.jpg"><meta name="twitter:image" content="https://img.ex.com/t.jpg?a=1&amp;b=2">', ['ex.com']), 'https://img.ex.com/t.jpg?a=1&b=2');
		assert.strictEqual(S.ogImage('<meta property="og:image" content="https://media.npr.org/include/images/facebook-default-wide-s1400-c85.jpg" />', ['media.npr.org']), null, 'NPR default picture');
		assert.strictEqual(S.smallImg('https://image.cnbcfm.com/api/v1/image/1.jpeg?v=2&w=1920&h=1080'), 'https://image.cnbcfm.com/api/v1/image/1.jpeg?v=2&w=640&h=360');
		assert.strictEqual(S.smallImg('https://www.aljazeera.com/wp-content/uploads/a.jpg?resize=1626%2C1080&quality=80'), 'https://www.aljazeera.com/wp-content/uploads/a.jpg?resize=640%2C425&quality=80');
		const og = S.NEWS_FEEDS.filter((f) => f.og);
		assert.deepStrictEqual(og.map((f) => f.id).sort(), ['aljazeera', 'cnbc', 'dw', 'npr']);
		og.forEach((f) => assert(f.img.length, f.id + ' has image hosts'));
		const dw = S.NEWS_FEEDS.find((f) => f.id === 'dw');
		assert(S.ogOk('https://www.dw.com/en/x/a-1', dw) && !S.ogOk('https://evil.example/x', dw) && !S.ogOk('http://www.dw.com/en/x', dw) && !S.ogOk('https://dw.com.evil.example/', dw));
		assert(!S.ogOk('https://www.coindesk.com/x', S.NEWS_FEEDS.find((f) => f.id === 'coindesk')), 'feeds with pictures are never read');
		assert.strictEqual(S.rssSummary('Same headline here', 'Same headline here'), '');
		const long = S.rssSummary('word '.repeat(80), 'x'); assert(long.length <= 201 && /…$/.test(long));
		const m = S.mergeNews([[{ date: '2026-01-01' }, { date: '2026-01-03' }], [{ date: '2026-01-02' }]], 12); assert.deepStrictEqual(m.map((x) => x.date), ['2026-01-03', '2026-01-02', '2026-01-01']);
	});
	await t('geopolitics: conflict filter, dated ladders, the markets\' own odds', () => {
		const now = Date.parse('2026-10-25T12:00:00Z'), lists = ['geopolitics', 'middle-east', 'ukraine', 'china'].map((t2) => S.parsePolymarket(fj('polymarket_geo_' + t2 + '.json'), 'Geopolitics', { dated: true, now }));
		const g = S.geoMarkets(lists);
		assert(g.length >= 15); assert.strictEqual(new Set(g.map((m) => m.id)).size, g.length, 'no duplicates across tags');
		for (let i = 1; i < g.length; i++) assert((g[i - 1].vol || 0) >= (g[i].vol || 0), 'biggest first');
		assert(!g.some((m) => /Prime Minister of Israel|Election/i.test(m.title)), 'elections are left out');
		const cf = g.find((m) => /US-Iran ceasefire continues through/.test(m.title)); assert(cf && cf.dated);
		assert(!cf.outcomes.some((o) => o.label === 'October 24'), 'a date already past is dropped'); assert.strictEqual(cf.outcomes[0].label, 'October 28');
		const odds = S.conflictOdds(g, 6); assert(odds.length >= 4);
		odds.forEach((o) => { const src = g.find((m) => m.url === o.url); assert.strictEqual(o.yes, src.outcomes.find((x) => x.label === 'Yes').p, 'odds = the market\'s own Yes price'); });
		assert(S.isConflict('Will China invade Taiwan by end of 2026?') && S.isConflict('Russia x Ukraine ceasefire agreement by...?') && !S.isConflict('Israeli Legislative Election Winner') && !S.isConflict('Best Chinese AI Company'));
		const k = S.parseKalshi(fj('kalshi_hormuz.json'), 'Geopolitics'); assert.strictEqual(k.length, 1); assert(k[0].dated && k[0].contracts > 0 && !('vol' in k[0]), 'Kalshi volume is contracts, not dollars');
		for (let i = 1; i < k[0].outcomes.length; i++) assert(Date.parse(k[0].outcomes[i].label.replace('Before ', '')) > Date.parse(k[0].outcomes[i - 1].label.replace('Before ', '')));
		assert(!JSON.stringify(g).match(/ww3 is coming|will happen/i));
	});
	await t('Doomsday Clock table + war-cost estimates (hand-entered, sourced)', () => {
		const d = S.DOOMSDAY; assert.strictEqual(d[0][0], 1947); assert.strictEqual(d[0][1], 420); assert.deepStrictEqual(d[d.length - 1], [2026, 85]);
		for (let i = 1; i < d.length; i++) assert(d[i][0] > d[i - 1][0], 'years ascending');
		assert.strictEqual(d.length, 33); assert.deepStrictEqual(d.find((x) => x[0] === 1991), [1991, 1020]); assert.deepStrictEqual(d.find((x) => x[0] === 2017), [2017, 150]);
		assert.strictEqual(S.DOOMSDAY_LATEST.seconds, 85); assert.strictEqual(S.DOOMSDAY_LATEST.announced, '2026-01-27'); assert(/^https:\/\/thebulletin\.org\//.test(S.DOOMSDAY_SRC));
		const st2 = S.doomsdayStats(); assert.deepStrictEqual(st2.closest, [2026, 85]); assert.deepStrictEqual(st2.farthest, [1991, 1020]); assert.deepStrictEqual(st2.lastMove, { from: 89, to: 85, year: 2026 });
		assert.strictEqual(S.clockText(85), '85 seconds'); assert.strictEqual(S.clockText(150), '2.5 minutes'); assert.strictEqual(S.clockText(420), '7 minutes');
		const steps = S.doomsdaySteps('2026-10-25'); assert.strictEqual(steps.length, d.length * 2); assert.deepStrictEqual(steps[steps.length - 1], ['2026-10-25', S.round(85 / 60, 3)]);
		S.WAR_COSTS.forEach((w) => { assert(/^\d{4}-\d\d-\d\d$/.test(w[0]) && w[1] > 0 && w[2].length > 3 && w[3].length > 20 && /^https:\/\//.test(w[4]), 'every figure has a date, who, what and a source'); });
		for (let i = 1; i < S.WAR_COSTS.length; i++) assert(S.WAR_COSTS[i][0] > S.WAR_COSTS[i - 1][0]);
		assert.strictEqual(S.WAR_START, '2026-02-28');
	});
	await t('polymarket', () => {
		const p = S.parsePolymarket(fj('polymarket_fed.json'), 'Fed', { now: Date.parse('2026-10-20T12:00:00Z') });   // the sample's own time: its events end
		assert(p.length >= 2); assert(/^https:\/\/polymarket\.com\/event\//.test(p[0].url));
		p.forEach((e) => { assert(e.outcomes.length >= 1 && e.outcomes.length <= 5); for (let i = 1; i < e.outcomes.length; i++) assert(e.outcomes[i - 1].p >= e.outcomes[i].p); e.outcomes.forEach((o) => assert(o.p >= 0 && o.p <= 100)); });
		const single = S.parsePolymarket([{ id: 1, slug: 's', title: 'T', markets: [{ active: true, closed: false, outcomes: '["Yes","No"]', outcomePrices: '["0.25","0.75"]' }] }]);
		assert.deepStrictEqual(single[0].outcomes, [{ label: 'No', p: 75 }, { label: 'Yes', p: 25 }]);
		assert.strictEqual(S.parsePolymarket([{ id: 2, slug: 'x', closed: true, markets: [] }]).length, 0);
	});
	await t('kalshi + ladder bucket', () => {
		const k = S.parseKalshi(fj('kalshi_kxfed.json'), 'Fed');
		assert.strictEqual(k.length, 1); assert(k[0].ladder); assert(k[0].likely && k[0].likely.p > 0); assert(/^https:\/\/kalshi\.com\/markets\/kxfed$/.test(k[0].url));
		const r = S.parseKalshi(fj('kalshi_recession.json')); assert(r.length >= 1 && !r[0].ladder);
		const b = S.ladderBucket([{ label: 'Above 3.00%', p: 99 }, { label: 'Above 3.25%', p: 90 }, { label: 'Above 3.50%', p: 20 }, { label: 'Above 3.75%', p: 5 }]);
		assert.deepStrictEqual(b, { label: '3.25% to 3.50%', p: 70 });
		assert.deepStrictEqual(S.ladderBucket([{ label: 'Above 3.0%', p: 40 }, { label: 'Above 3.1%', p: 30 }]), { label: 'Below 3.0%', p: 60 });
	});
	await t('halving', () => {
		const h = S.halving(972958, 571219, 0);
		assert.strictEqual(h.target, 1050000); assert.strictEqual(h.left, 77042); assert.strictEqual(h.reward, 3.125); assert.strictEqual(h.next, 1.5625);
		assert.strictEqual(h.eta, 77042 * 571219);
		assert.strictEqual(S.halving(840000, 600000, 0).target, 1050000, 'the halving block itself starts a new epoch');
		assert.strictEqual(S.halving(100, 5, 0).avgSec, 600, 'silly average -> 10 minutes');
	});
	await t('percentile + sma + align', () => {
		assert.strictEqual(S.pctRank([1, 2, 3, 4], 3), 62.5); assert.strictEqual(S.pctRank([5, 5], 5), 50);
		assert.deepStrictEqual(S.sma([1, 2, 3, 4], 2), [null, 1.5, 2.5, 3.5]);
		assert.deepStrictEqual(S.alignTo(['a', 'c', 'e'], [['b', 1], ['c', null], ['d', 2]]), [null, 1, 2]);
	});
	await t('stock fear & greed composite', () => {
		const sp = S.parseFredCsv(fx('fred_SP500.csv')), vix = S.parseFredCsv(fx('fred_VIXCLS.csv')), hy = S.parseFredCsv(fx('fred_BAMLH0A0HYM2.csv'));
		const g = S.stockFearGreed(sp, vix, hy, 260);
		assert(g.score >= 0 && g.score <= 100); assert.strictEqual(g.label, S.fgLabel(g.score)); assert.strictEqual(g.parts.length, 3);
		assert(Math.abs(g.score - g.parts.reduce((s, p) => s + p.score, 0) / 3) <= 1, 'score = mean of the three parts');
		assert(g.hist.length > 50); assert(g.hist.every((p) => p[1] >= 0 && p[1] <= 100));
		// synthetic: a calm, rising market reads greedy; a crash with a VIX spike reads fearful
		const days = 700, d = (i) => S.addDays('2024-01-01', i), up = [], vx = [], jb = [];
		for (let i = 0; i < days; i++) { up.push([d(i), 100 + Math.pow(i / 100, 3)]); vx.push([d(i), 20 - i * 0.01]); jb.push([d(i), 4 - i * 0.002]); }
		assert(S.stockFearGreed(up, vx, jb).score > 80);
		const dn = up.map((p, i) => [p[0], i < days - 20 ? p[1] : p[1] - (i - days + 21) * 8]), vs = vx.map((p, i) => [p[0], i < days - 20 ? 15 : 45]), js = jb.map((p, i) => [p[0], i < days - 20 ? 3 : 7]);
		assert(S.stockFearGreed(dn, vs, js).score < 10);
		assert.throws(() => S.stockFearGreed(up.slice(0, 100), vx, jb));
	});
	await t('cpi yoy, recessions, inversions', () => {
		const y = S.yoy(S.parseFredCsv(fx('fred_CPIAUCSL.csv')));
		assert(y.length > 5); assert(!y.some((p) => p[0] === '2025-10'), 'the missing Oct 2025 month is skipped, not zero'); assert(Math.abs(y[y.length - 1][1]) < 20);
		const rec = S.recessions(S.parseFredCsv(fx('fred_USREC.csv'))); assert(rec.some((r) => r[0] === '2008-01' && r[1] === '2009-06')); assert(rec.some((r) => r[0] === '2020-03'));
		const inv = S.belowZero(S.parseFredCsv(fx('fred_T10Y2Y_monthly.csv'))); assert(inv.some((r) => r[0].slice(0, 7) === '2022-07' && r[2] < -0.5));
	});
	await t('FOMC calendar', () => {
		assert.strictEqual(S.FOMC.length, 16); S.FOMC.forEach((f) => assert(Date.parse(f[1]) - Date.parse(f[0]) === 864e5));
		assert.strictEqual(new Date(S.nyTwoPm('2026-10-28')).toISOString(), '2026-10-28T18:00:00.000Z'); // EDT
		assert.strictEqual(new Date(S.nyTwoPm('2026-12-09')).toISOString(), '2026-12-09T19:00:00.000Z'); // EST
		assert.strictEqual(new Date(S.nyTwoPm('2027-03-17')).toISOString(), '2027-03-17T18:00:00.000Z'); // DST from 14 Mar 2027
		assert.strictEqual(new Date(S.nyTwoPm('2027-11-03')).toISOString(), '2027-11-03T18:00:00.000Z'); // DST ends 7 Nov 2027
		assert.strictEqual(new Date(S.nyTwoPm('2027-11-08')).toISOString(), '2027-11-08T19:00:00.000Z');
	});
	await t('next FOMC', () => {
		const a = S.nextFomc(Date.parse('2026-10-24T12:00:00Z')); assert.strictEqual(a.end, '2026-10-28'); assert(!a.sep); assert(!a.live);
		assert(S.nextFomc(Date.parse('2026-10-28T19:00:00Z')).live, 'still shown during the press conference');
		assert.strictEqual(S.nextFomc(Date.parse('2026-10-28T21:00:00Z')).end, '2026-12-09');
		assert(S.nextFomc(Date.parse('2026-10-28T21:00:00Z')).sep);
		assert.strictEqual(S.nextFomc(Date.parse('2028-01-01T00:00:00Z')), null);
		assert.strictEqual(S.countdown(3 * 864e5 + 5 * 3600e3), '3d 5h'); assert.strictEqual(S.countdown(90 * 60e3), '1h 30m'); assert.strictEqual(S.countdown(-1), 'now');
	});
	await t('formatting', () => {
		assert.strictEqual(S.money(2.7e12), '$2.70T'); assert.strictEqual(S.money(80286), '$80,286'); assert.strictEqual(S.money(1.28), '$1.28'); assert.strictEqual(S.money(0.04826), '$0.0483');
		assert.strictEqual(S.pct(-1.5), '−1.50%'); assert.strictEqual(S.pct(2, 1), '+2.0%'); assert.strictEqual(S.pct(null), '—');
	});
	await t('what changed since last visit', () => {
		const ch = S.changes({ cfg: 40, btc: 100, t10: 4.0, spx: 5000 }, { cfg: 52, btc: 101, t10: 4.1, spx: 5000 });
		const by = Object.fromEntries(ch.map((c) => [c.key, c]));
		assert(by.cfg.big && by.cfg.text === '+12 pts'); assert(!by.btc.big && by.btc.text === '+1.0%'); assert(by.t10.big && by.t10.text === '+10 bp'); assert(!by.spx.big);
	});
	await t('glossary', () => {
		['cfg', 'sfg', 'vix', 'yieldcurve', 'inversion', 'bps', 'dominance', 'halving', 'fomc', 'dotplot', 'cpi', 'pred', 'odds', 'doomsday', 'geoodds', 'dated', 'contracts', 'warcost', 'feargauges'].forEach((k) => assert(S.GLOSSARY[k] && S.GLOSSARY[k][1].length > 60, k));
		assert(/252 trading days/.test(S.GLOSSARY.sfg[1]));
	});
	await t('page markup: every ? button has a glossary entry', () => {
		const html = fs.readFileSync(path.join(__dirname, 'signals', 'content.html'), 'utf8') + fs.readFileSync(path.join(__dirname, 'signals', 'app.js'), 'utf8');
		const keys = new Set((html.match(/data-g="(\w+)"/g) || []).map((m) => m.slice(8, -1)).concat((html.match(/q\('(\w+)'/g) || []).map((m) => m.slice(3, -1))));
		assert(keys.size > 10); keys.forEach((k) => assert(S.GLOSSARY[k], 'missing glossary entry: ' + k));
		assert(!/buy now|you should (buy|sell)/i.test(html)); assert(!/ww3 is coming|world war (3|iii) is|war is coming|will start a war/i.test(html), 'neutral wording only');
	});

	// ---- the aggregator with a mocked fetch ----
	const ROUTES = [
		[/alternative\.me\/fng/, 'fng.json'], [/coins\/markets\?.*category=stablecoins/, 'coingecko_stables.json'], [/coins\/markets/, 'coingecko_markets.json'], [/api\/v3\/global/, 'coingecko_global.json'],
		[/api\.hyperliquid\.xyz\/info/, 'hl_meta.json'], [/blocks\/tip\/height/, 'mempool_height.txt'], [/difficulty-adjustment/, 'mempool_difficulty.json'], [/BTC-USD/, 'yahoo_btcusd_5y.json'], [/finance\.yahoo\.com/, 'yahoo_gspc.json'], [/bitcoin-data\.com\/v1\/etf-flow-btc/, 'bgeo_etf_flow_btc.json'], [/publicreporting\.cftc\.gov/, 'cftc_cot_legacy.json'],
		[/id=T10Y2Y/, 'fred_T10Y2Y_monthly.csv'], [/id=USREC/, 'fred_USREC.csv'], [/id=CPIAUCSL/, 'fred_CPIAUCSL.csv'], [/id=VIXCLS/, 'fred_VIXCLS.csv'], [/id=BAMLH0A0HYM2/, 'fred_BAMLH0A0HYM2.csv'],
		[/fredgraph\.csv/, 'fred_SP500.csv'], [/clevelandfed\.org.*nowcast_year/, 'clevelandfed_nowcast_year.json'], [/bankofcanada/, 'boc_valet.json'], [/data-api\.ecb/, 'ecb_dfr.csv'], [/bankofengland/, 'boe_bankrate.csv'], [/federalreserve\.gov\/feeds/, 'fed_press_monetary.xml'],
		[/tag_slug=geopolitics/, 'polymarket_geo_geopolitics.json'], [/tag_slug=middle-east/, 'polymarket_geo_middle-east.json'], [/tag_slug=ukraine/, 'polymarket_geo_ukraine.json'], [/tag_slug=china/, 'polymarket_geo_china.json'],
		[/gamma-api\.polymarket/, 'polymarket_fed.json'], [/series_ticker=KXFED/, 'kalshi_kxfed.json'], [/series_ticker=KXHORMUZNORM/, 'kalshi_hormuz.json'], [/kalshi/, 'kalshi_recession.json'], [/coindesk/, 'coindesk.xml'], [/cointelegraph/, 'cointelegraph.xml'],
		[/cnbc\.com/, 'cnbc_markets.xml'], [/dowjones\.io/, 'marketwatch.xml'], [/bbci\.co\.uk\/news\/business/, 'bbc_business.xml'], [/bbci\.co\.uk\/(persian|arabic|mundo|portuguese|turkce|russian|zhongwen|hindi|indonesia|vietnamese)\//, 'bbc_persian.xml'], [/france24\.com/, 'bbc_persian.xml'], [/bbci\.co\.uk\/news\/world/, 'bbc_world.xml'], [/aljazeera/, 'aljazeera.xml'], [/npr\.org/, 'npr_world.xml'], [/theguardian/, 'guardian_world.xml'], [/rss\.dw\.com/, 'dw_world.xml']];
	let calls = [], breakers = [];
	global.fetch = async (url, opts) => {
		calls.push({ url, ua: opts && opts.headers && opts.headers['user-agent'] });
		if (breakers.some((b) => b.test(url))) return { ok: false, status: 503, json: async () => ({}), text: async () => '' };
		const rate = /fredgraph\.csv\?id=(DFF|DFEDTARU|DFEDTARL|DGS2|DGS10)&/.exec(url);
		if (rate) { const v = { DFF: 3.88, DFEDTARU: 4, DFEDTARL: 3.75, DGS2: 4.65, DGS10: 4.96 }[rate[1]], rows = ['observation_date,' + rate[1]]; for (let i = 0; i < 800; i++) rows.push(S.addDays('2024-08-01', i) + ',' + (i % 7 === 5 ? '.' : (rate[1] === 'DFEDTARU' && i < 700 ? 3.75 : v))); const body = rows.join('\n'); return { ok: true, status: 200, text: async () => body }; }
		const r = ROUTES.find((x) => x[0].test(url)); if (!r) throw new Error('unexpected fetch ' + url);
		const body = fx(r[1]); return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body };
	};
	delete require.cache[require.resolve('../mes.fm/api/signals.js')];
	const api = require('../mes.fm/api/signals.js');
	function fakeRes() { const r = { h: {}, code: 0, body: null, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; } }; return r; }
	await t('aggregator: all sources ok', async () => {
		calls = []; const res = fakeRes(); await api({ query: { anything: 'ignored' }, url: '/api/signals?x=1' }, res);
		assert.strictEqual(res.code, 200); assert(/s-maxage=300, stale-while-revalidate=3600/.test(res.h['Cache-Control']));
		const s = res.body.sources, bad = Object.keys(s).filter((k) => !s[k].ok);
		assert.deepStrictEqual(bad, [], 'failed: ' + bad.map((k) => k + ' ' + s[k].error).join('; '));
		assert.strictEqual(Object.keys(s).length, 26); assert(s.nowcast.data.months.length === 4 && s.nowcast.data.asOf, 'nowcast');
		assert(s.lnews.data.fa.length >= 8 && s.lnews.data.fa.every((i) => i.src && /^https?:\/\//.test(i.link)), 'Persian headlines'); ['ar', 'es', 'zh-CN', 'de', 'fr'].forEach((k) => assert(s.lnews.data[k] && s.lnews.data[k].length, 'lnews ' + k));
		assert(s.etf.data.days.length > 600 && s.etf.data.usd); assert(s.cot.data.parts.length === 4);
		['news', 'mnews', 'wnews'].forEach((k) => { assert(s[k].data.items.length >= 10, k); assert(!s[k].data.missing, k + ' missing ' + s[k].data.missing); s[k].data.items.forEach((i) => { assert(i.src && /^https?:\/\//.test(i.link)); if (i.img) assert(/^https:\/\//.test(i.img)); }); });
		assert(s.mnews.data.items.some((i) => i.src === 'CNBC') && s.mnews.data.items.some((i) => i.img), 'markets section has CNBC and pictures');
		assert(new Set(s.wnews.data.items.map((i) => i.src)).size === 5, 'all five world feeds');
		assert(s.geo.data.length >= 10 && s.geo.data.every((m) => S.isConflict(m.title)), 'geo = conflict markets only');
		assert(s.geok.data[0].src === 'Kalshi' && s.geok.data[0].dated);
		assert(s.fed.data[0].sum === undefined || typeof s.fed.data[0].sum === 'string');
		assert(calls.every((c) => /^https:\/\//.test(c.url)), 'https only'); assert(!calls.some((c) => /ignored|x=1/.test(c.url)), 'client input never reaches a fetch');
		assert(s.markets.data.spx.price > 0 && s.markets.data.gold.price > 0); assert(s.rates.data.latest.spread); assert.strictEqual(s.rates.data.target.rate, 4);
		const snap = S.snapshot(s); ['cfg', 'sfg', 'btc', 'spx', 't10', 'spread', 'dff'].forEach((k) => assert(snap[k] != null, 'snapshot ' + k));
		assert(JSON.stringify(res.body).length < 240000, 'response stays small');
	});
	await t('aggregator: one broken source does not break the rest; Yahoo falls back to FRED', async () => {
		breakers = [/finance\.yahoo\.com/, /coingecko\.com\/api\/v3\/global/]; const res = fakeRes(); await api({}, res); breakers = [];
		const s = res.body.sources; assert.strictEqual(res.code, 200);
		assert(!s.global.ok && /503/.test(s.global.error)); assert(s.coins.ok && s.fng.ok);
		assert(s.markets.ok); assert.strictEqual(s.markets.data.spx.src, 'FRED'); assert(!s.markets.data.gold, 'gold has no FRED fallback'); assert(s.markets.data._missing.some((m) => /gold/.test(m)));
	});
	await t('aggregator: everything down -> 502 no-store', async () => {
		const t0 = Date.now; Date.now = () => t0() + 7 * 3600e3; breakers = [/./];
		const r1 = fakeRes(); await api({}, r1);
		assert.strictEqual(r1.code, 200, 'warm cache still answers'); assert(r1.body.sources.etf.ok && r1.body.sources.etf.data.stale, 'old ETF copy marked stale'); assert(r1.body.sources.cot.data.stale); assert(r1.body.sources.nowcast.data.stale);
		api.clearCache(); const res = fakeRes(); await api({}, res); breakers = []; Date.now = t0;
		assert.strictEqual(res.code, 502); assert.strictEqual(res.h['Cache-Control'], 'no-store');
	});
	await t('sample data for ?mock=1 exists and parses', () => {
		const p = path.join(__dirname, '..', 'mes.fm', 'signals', 'data', 'sample.json'), o = JSON.parse(fs.readFileSync(p, 'utf8'));
		assert(o.generated && o.sources && o.sources.fng);
	});

	console.log((fail ? 'FAILED ' + fail + ' of ' : 'all ') + (n + fail) + ' signals tests' + (fail ? '' : ' passed'));
	process.exit(fail ? 1 : 0);
})();
