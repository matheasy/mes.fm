// node tool_apps_src/weather-tests.js  -- MES Weather: rounding, parsing recorded answers, days, words, warnings, town search, the server function with network and Redis faked
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const D = path.join(__dirname, 'weather'), SITE = path.join(__dirname, '..', 'mes.fm');
const W = require('./weather/lib.js'), CK = require('./clock/lib.js'), MP = require('../mes.fm/moon/js/moon-phase.js'), tzOf = require('../mes.fm/api/_tz-lookup.js'), Z = require('../mes.fm/main_js/zone-fix.js'), MF = require('./weather/moon.js'), AQ = require('../mes.fm/api/_air-lib.js');
const fx = (f) => JSON.parse(fs.readFileSync(path.join(D, 'fixtures', f), 'utf8'));
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m || 'failed'); }, eq = (a, b, m) => { n++; try { assert.deepStrictEqual(a, b); } catch (e) { if (m) e.message = m + '\n' + e.message; throw e; } };
const HR = 36e5, VAN = (ms) => CK.partsIn(new Date(ms), 'America/Vancouver');
const C = W.cleanUnits({ temp: 'c', wind: 'kmh', rain: 'mm', pres: 'hpa', clock: '12' }, 'en-CA'), US = W.defaults('en-US');

// --- chance of rain in %
eq(W.parsePopNws({ properties: { probabilityOfPrecipitation: { values: [{ validTime: '2026-12-25T13:00:00+00:00/PT2H', value: 75 }, { validTime: '2026-12-26T00:00:00+00:00/P1DT6H', value: 4 }, { validTime: 'x', value: 9 }, { validTime: '2026-12-26T00:00:00+00:00/PT1H', value: null }] } } }), [[Date.UTC(2026, 11, 25, 13) / HR, 2, 75], [Date.UTC(2026, 11, 26) / HR, 30, 4]]);
{ const F = (n, t) => ({ period: { value: { en: n } }, textSummary: { en: t } }), near = { geometry: { coordinates: [-123.12, 49.24] }, properties: { hourlyForecastGroup: { hourlyForecasts: [{ timestamp: '2026-12-26T07:00:00Z', lop: { value: { en: 20 } } }] }, forecastGroup: { timestamp: { en: '2026-12-26T01:13:00Z' }, forecasts: [F('Friday night', 'Showers ending.'), F('Saturday', 'Cloudy with 70 percent chance of showers. High 8.'), F('Saturday night', 'Rain. Risk of a thunderstorm.'), F('Sunday', 'Cloudy. Low plus 4.')] } } };
  const far = { geometry: { coordinates: [-122.3, 49.05] }, properties: {} }, v = W.parsePopEccc({ features: [far, near] }, 49.25, -123.1, -8), sat = Date.UTC(2026, 11, 26, 14) / HR;
  eq(v, [[Date.UTC(2026, 11, 26, 5) / HR, 3, 20], [sat, 12, 70, 0], [sat + 12, 12, 80, 1], [sat + 24, 12, 20, -1]], 'hours first, then days in local time');
  eq(W.parsePopEccc({ features: [] }, 49, -123, -8), []); eq([W.popText(80, 1), W.popText(20, -1), W.popText(41.6, 0), W.popText(null)], ['80%+', '≤20%', '42%', '']);
  const st = W.steps({ rows: [[sat, 5, 5, 80, 1, 50, 0, 0, 1, 1, 1, 1000, 'rain', 1, null, null, null, null, null, null], [sat + 1, 5, 5, 80, 1, 50, 0, 0, 1, 1, 1, 1000, 'rain', 1, 33, null, null, null, null, null]] }, v); eq(st[0].pop, 70); eq(st[1].pop, 33, 'the forecast\'s own number wins');
  eq(W.popSource(40.71, -74.01)[0], 'nws'); eq(W.popSource(48.85, 2.35), []); }

// --- copies, privacy
eq(fs.readFileSync(path.join(D, 'lib.js'), 'utf8'), fs.readFileSync(path.join(SITE, 'api/_weather-lib.js'), 'utf8'), 'api copy of lib.js is stale: cp tool_apps_src/weather/lib.js mes.fm/api/_weather-lib.js');
eq(W.cell(49.260812, -123.113952), { lat: 49.26, lon: -123.11, key: '49.26,-123.11' });
eq(W.cell(-0.001, 0.004).key, '0.00,0.00'); eq(W.cell(91, 0), null); eq(W.cell('', ''), null); eq(W.cell('x', 1), null);
ok(W.validCell('49.26', '-123.1')); eq(W.validCell('49.2608', '-123.1'), null, 'the server refuses finer positions'); eq(W.validCell('49.26; drop', '1'), null);
eq(W.parseQuery('?lat=49.260812&lon=-123.113952&n=Home%3Cb%3E').lat, 49.26); eq(W.parseQuery('?lat=49.26&lon=-123.11&n=%3Cimg%3E').n, 'img'); eq(W.parseQuery('?q=1'), null);
ok(/^https:\/\/mes\.fm\/weather\?lat=49\.26&lon=-123\.11&n=/.test(W.link({ lat: 49.26, lon: -123.11, n: 'A b' })));
{ // run the real visit counter on a link with a position: nothing of it may be sent
  const run = (search, ref) => { let sent = null; const q = { pathname: '/weather', search, hostname: 'mes.fm', hash: '' };
    new Function('navigator', 'location', 'document', 'window', 'localStorage', 'history', 'matchMedia', 'addEventListener', 'removeEventListener', fs.readFileSync(path.join(SITE, 'main_js/track.js'), 'utf8'))(
      { sendBeacon: (u, d) => { sent = d.toString(); } }, q, { referrer: ref }, {}, { getItem: () => null, setItem() {}, removeItem() {} }, null, null, () => {}, () => {}); return sent; };
  const s = run('?lat=49.26&lon=-123.11&n=Home', 'https://example.com/'); ok(s && /path=%2Fweather&/.test(s), s); ok(!/49|123|Home/.test(s), 'position in the statistics: ' + s);
}
ok(/history\.replaceState/.test(fs.readFileSync(path.join(D, 'app.js'), 'utf8')));

function mkNight() { const t = Date.UTC(2026, 5, 11, 5) / HR, rows = []; for (let i = 0; i < 9; i++) rows.push(W.COLS.map((k) => ({ t: t + i, temp: 10, r1: 0, s1: 'clearsky_night', wind: 1 })[k] ?? null)); return W.days(W.steps({ rows }), VAN)[0].sym; }   // 10 pm: only two hours of the day are left

// --- the recorded Vancouver forecast
const d = W.slim(fx('met-vancouver.json')), st = W.steps(d), days = W.days(st, VAN);
eq(d.rows.length, 92); ok(JSON.stringify(d).length < 12000, 'small enough to keep'); eq(d.rows[0].length, W.COLS.length);
ok(st.slice(0, 60).every((x) => x.hrs === 1)); eq(st[70].hrs, 6); eq(st[st.length - 1].hrs, 0);
eq(days.length, 9); eq(days[0].key, '2026-12-22'); eq(days[1].key, '2026-12-23'); ok(!days[0].part); eq(W.days(W.steps(d), (ms) => CK.partsIn(new Date(ms), 'Asia/Tokyo')).length, 10);
days.forEach((x) => ok(x.hi >= x.lo && x.sym && x.mm >= 0 && x.wind != null, x.key));
{ // rain over all days = rain over all steps (blocks over midnight are shared, not counted twice)
  const a = st.reduce((s, x) => s + (x.mm || 0), 0), b = days.reduce((s, x) => s + x.mm, 0); ok(Math.abs(a - b) < 0.8, a + ' vs ' + b); }
ok(W.sym(days.filter((x) => x.mm > 5)[0].sym).wet, 'a wet day gets a wet picture');
{ const s = mkNight(); eq(s, 'clearsky_night'); }
assert.throws(() => W.slim({}), /no forecast/);
eq(VAN(Date.UTC(2027, 0, 15, 12)).h, 5, 'B.C. stays on UTC-7');

// --- clocks that changed for good in 2026 (main_js/zone-fix.js, its own tests: zone-fix-tests.js)
[['America/Edmonton', 2], ['America/Winnipeg', 3], ['America/Vancouver', 1], ['America/Havana', 4], ['Africa/Casablanca', 8]].forEach(([z, h]) => { const t = Date.UTC(2026, 11, 22, 8); eq(CK.partsIn(new Date(t), z).h, h, z); });

// --- symbols: every code MET Norway documents
const kinds = ['clearsky', 'fair', 'partlycloudy', 'cloudy', 'fog'];
['rain', 'sleet', 'snow'].forEach((k) => ['light', '', 'heavy'].forEach((f) => ['', 'showers'].forEach((s) => ['', 'andthunder'].forEach((t) => kinds.push(f + k + s + t)))));
kinds.push('lightssleetshowersandthunder', 'lightssnowshowersandthunder'); eq(kinds.length, 43);
kinds.forEach((k) => ['', '_day', '_night', '_polartwilight'].forEach((v) => { const o = W.sym(k + v); eq(o.wet, /rain|sleet|snow/.test(k), k); eq(o.thunder, /thunder/.test(k)); ok(/^[A-Z][a-z ]+$/.test(o.text), o.text); ok(/^<svg.*<\/svg>$/.test(W.icon(k + v, 40)) && !/NaN|undefined|CC"/.test(W.icon(k + v)), k + v); }));
eq(W.sym('heavysnowshowersandthunder_day').text, 'Heavy snow showers and thunder'); eq(W.sym('clearsky_day').text, 'Sunny'); eq(W.sym('clearsky_night').text, 'Clear'); eq(W.sym(null).kind, 'cloudy');

// --- units
eq(W.F.deg(-0.4, C), '0°'); eq(W.F.deg(-3.6, C), '−4°'); eq(W.F.deg(20, US), '68°'); eq(W.F.wind(10, C), '36 km/h'); eq(W.F.wind(10, US), '22 mph'); eq(W.F.wind(10, { wind: 'bft' }), 'force 5');
eq(W.F.rain(0, C), '0 mm'); eq(W.F.rain(2.54, US), '0.10 in'); eq(W.F.rain(0.1, US), '<0.01 in'); eq(W.F.pres(1013.25, US), '29.92 inHg'); eq(W.F.hour({ h: 0, m: 5 }, C), '12:05 am'); eq(W.F.hour({ h: 15, m: 0 }, { clock: '24' }), '15:00');
eq([0.2, 1, 12, 33].map(W.bft), [0, 1, 6, 12]); eq(W.compass(350), 'N'); eq(W.compass(225), 'SW');
eq(W.defaults('en-US', 'America/Vancouver').temp, 'c'); eq(W.defaults('en-US', 'America/Toronto').wind, 'kmh'); eq(W.defaults('en-CA', 'America/Los_Angeles').temp, 'f'); eq(W.defaults('de', 'America/Indiana/Knox').temp, 'f'); eq(W.defaults('en-US', 'Europe/London').wind, 'mph'); eq(W.defaults('en-US', 'Europe/London').temp, 'c');
eq(W.F.deg(0, { temp: 'b' }), '0°C (32°F)'); eq(W.F.deg(-10, { temp: 'b' }), '−10°C (14°F)'); eq(W.F.deg(null, { temp: 'b' }), '–'); eq(W.F.degF(20), '68°F');
eq(US, { temp: 'f', wind: 'mph', rain: 'in', pres: 'inhg', clock: '12' }); eq(W.defaults('en-GB').wind, 'mph'); eq(W.defaults('de-DE').clock, '24'); eq(W.cleanUnits({ temp: 'x', wind: 'kn' }, 'en-CA').wind, 'kn'); eq(W.cleanUnits({ temp: 'constructor' }, 'en-CA').temp, 'c');
ok(Math.abs(W.feels(-10, 50, 30 / 3.6) - -19.5) < 0.2, 'wind chill table: -10 at 30 km/h = -20'); ok(Math.abs(W.feels(32.2, 70, 1) - 41) < 0.7, 'heat index: 90 F at 70% = 106 F'); eq(W.feels(15, 50, 3), 15);

// --- words. mk(hours, fn) = hourly steps from a moment
const T0 = Date.UTC(2026, 5, 10, 17);   // 10 am in Vancouver, Wednesday
const mk = (f, h) => { const rows = []; for (let i = 0; i <= (h || 40); i++) { const o = Object.assign({ temp: 18, feel: 18, hum: 60, dew: 9, cloud: 50, wind: 3, dir: 200, pres: 1015, uv: 3, r1: 0, s1: 'cloudy' }, f(i)); o.t = T0 / HR + i; rows.push(W.COLS.map((k) => (o[k] === undefined ? null : o[k]))); } return W.steps({ rows }); };
const say = (s, now, u) => W.summary(s, W.days(s, VAN), now || T0, VAN, u || C);
eq(say(mk(() => ({}))).lines[0], 'Dry for the next 24 hours.');
let r = say(mk((i) => (i >= 6 && i < 11 ? { r1: 1.2, s1: 'rain' } : {}))); eq(r.lines[0], 'Rain starts about 4 pm and stops about 9 pm.'); eq(r.lines[1], 'About 6 mm in all.'); eq(r.tips[0], ['☔', 'Take an umbrella']);
/* a second, bigger spell is named; a trace of rain later is not */
r = say(mk((i) => (i === 3 ? { r1: 0.2, s1: 'rain' } : i >= 8 && i < 11 ? { r1: 1.5, s1: 'rain' } : {}))); eq(r.lines[1], 'More rain from about 6 pm until about 9 pm.'); eq(r.lines[2], 'About 4.7 mm in all.');
r = say(mk((i) => (i >= 3 && i < 6 ? { r1: 2, s1: 'rain' } : i === 9 ? { r1: 0.2, s1: 'rain' } : {}))); eq(r.lines[1].slice(0, 5), 'About');
r = say(mk((i) => (i < 3 ? { r1: 1, s1: 'lightrain' } : {}))); eq(r.lines[0], 'Rain now, easing off about 1 pm.');
r = say(mk(() => ({ r1: 1, s1: 'rain' }))); eq(r.lines[0], 'Rain on and off for the next 24 hours.');
r = say(mk((i) => (i === 5 ? { r1: 0.2, s1: 'lightrain' } : {}))); eq(r.lines[0], 'Mostly dry, with a little rain possible about 3 pm.'); ok(!r.tips.some((t) => /umbrella/.test(t[1])));
r = say(mk((i) => (i >= 21 ? { r1: 1, s1: 'rainshowersandthunder_day' } : {}))); eq(r.lines[0], 'Rain starts about 7 am tomorrow and carries on after that.'); ok(/thunder/.test(r.lines[1]));
r = say(mk((i) => ({ temp: 3 - i / 3, feel: -2 - i / 2, r1: i > 8 ? 0.5 : 0, s1: i > 8 ? 'snow' : 'cloudy', wind: 14 }))); ok(/^Snow starts about 7 pm/.test(r.lines[0]), r.lines[0]); ok(/falling mostly as snow/.test(r.lines[1])); ok(r.lines.some((l) => /below freezing about 7 pm|below freezing about 8 pm/.test(l)), r.lines.join('|')); ok(r.lines.some((l) => /^Strong wind, up to 50 km\/h/.test(l))); ok(r.tips.some((t) => /gloves/.test(t[1])) && !r.tips.some((t) => /mbrella/.test(t[1])));
r = say(mk((i) => ({ temp: 33, feel: 36, uv: i === 3 ? 8.6 : 5 }))); ok(r.tips.some((t) => /UV up to 9/.test(t[1])) && r.tips.some((t) => /Hot/.test(t[1]))); ok(/stays near 33°/.test(r.lines[1]));
r = say(mk((i) => ({ temp: i < 14 ? 18 : 26 })), T0 - 0); ok(!/undefined|NaN/.test(r.lines.join())); eq(say(mk(() => ({}), 3), T0 + 90 * HR).lines.length, 1);
eq(W.when(T0 + 14 * HR, T0, VAN, C), 'about midnight'); eq(W.when(T0 + 15 * HR, T0, VAN, C), 'about 1 am tonight'); eq(W.when(T0 + 50 * HR, T0, VAN, C), 'about noon on Friday'); eq(W.when(T0 + 20 * HR, T0, VAN, C, true), 'tomorrow morning');
r = W.summary(st, days, st[0].t, VAN, C); ok(r.lines.length >= 2 && r.lines.every((l) => /^[A-Z].*\.$/.test(l) && !/undefined|NaN|null/.test(l)), r.lines.join('|'));
{ const s = mk(() => ({ uv: undefined, feel: undefined, wind: undefined, hum: undefined })); ok(say(s).lines.length); }

// --- warnings
const nws = W.parseNws(fx('nws.json')); eq(nws[0].ev, 'Freeze Warning'); eq(nws[0].sev, 2); ok(nws[0].off > nws[0].on && /plants/.test(nws[0].tip)); ok(/WHERE/.test(nws[0].text));
const ec = fx('eccc.json'); eq(W.parseEccc(ec, 51, -115.6).length, 0, 'an ended warning is not shown'); eq(W.parseEccc(ec, 49.25, -123.1).length, 0, 'outside the area');
const g = ec.features[1].geometry.coordinates[0], mid = [g.reduce((a, p) => a + p[1], 0) / g.length, g.reduce((a, p) => a + p[0], 0) / g.length]; const e1 = W.parseEccc(ec, mid[0], mid[1]); eq(e1.length, 1); eq(e1[0].ev, 'Special weather statement'); eq(e1[0].sev, 0);
{ const j = JSON.parse(JSON.stringify(ec)); Object.assign(j.features[1].properties, { alert_type: 'warning', risk_colour_en: 'orange' }); eq(W.parseEccc(j, mid[0], mid[1])[0].sev, 2); j.features[1].properties.risk_colour_en = 'red'; eq(W.parseEccc(j, mid[0], mid[1])[0].sev, 3); }
const no = W.parseMet(fx('metalerts.json')); eq([no[0].ev, no[0].sev, no[0].src], ['Gale', 1, 'MET Norway']); ok(no[0].off > no[0].on);
eq(W.sortAlerts(nws.concat(nws, no, e1), Date.UTC(2026, 11, 22)).map((a) => a.sev)[0], 2); eq(W.sortAlerts(nws, Date.UTC(2027, 1, 1)).length, 0); eq(W.sortAlerts(nws.concat(nws), 0).length, nws.length);
eq(W.parseNws({ features: [{ properties: { status: 'Test', event: 'x' } }] }).length, 0); eq(W.parseNws({ features: [{ properties: { status: 'Actual', event: '<b>x', severity: 'Severe' } }] })[0].ev, 'bx');
eq(W.sources(49.25, -123.1).sort(), ['eccc', 'nws']); eq(W.sources(34, -118), ['nws']); eq(W.sources(59.9, 10.7), ['met']); eq(W.sources(-33.9, 151.2), []); eq(W.sources(21.3, -157.8), ['nws']);

// --- towns
const raw = JSON.parse(fs.readFileSync(path.join(SITE, 'gallery/data/places.json'), 'utf8')), T = new W.Towns(raw), first = (q) => { const x = T.find(q)[0]; return x && x.n + ' | ' + x.r; };
ok(/^Vancouver \| British Columbia/.test(first('vancouver'))); ok(/Washington/.test(first('Vancouver, WA'))); ok(/Texas/.test(first('paris texas'))); ok(/Ontario/.test(first('london, ontario'))); ok(/^São Paulo/.test(first('sao paulo'))); ok(/^New York City/.test(first('new york'))); ok(/Richmond \| British/.test(first('richmond bc'))); ok(/^Toronto/.test(first('toron')));
for (const [q, n, r] of [['tromso', 'Tromsø', 'Norway'], ['Tromsø', 'Tromsø', 'Norway'], ['lodz', 'Łódź', 'Poland'], ['Diyarbakir', 'Diyarbakır', 'Türkiye|Turkey'], ['malmo', 'Malmö', 'Sweden']]) { const f = first(q); ok(f && f.startsWith(n) && new RegExp(r).test(f), q + ' -> ' + f); } // letters normalize() leaves alone
eq(T.find('zzzzqq').length, 0); eq(T.find('a').length, 0); ok(T.find('san').length === 8); { const t = Date.now(); for (let i = 0; i < 20; i++) T.find('springf'); ok((Date.now() - t) / 20 < 60, 'quick enough while typing'); }
const zones = JSON.parse(fs.readFileSync(path.join(SITE, 'weather/data/zones.json'), 'utf8')); ['America/Vancouver', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Calcutta', 'Asia/Ho_Chi_Minh', 'Europe/Kyiv', 'Australia/Sydney'].forEach((z) => { ok(zones[z], z); const t = tzOf(zones[z][0], zones[z][1]); ok(CK.offsetMin(new Date(), t) === CK.offsetMin(new Date(), z), z + ' -> ' + t); });

// --- the Moon, shared with mes.fm/moon
eq(MP.name(0.5, true), 'First Quarter'); eq(MP.name(0.2, false), 'Waning Crescent'); eq(MP.name(0.995, true), 'Full Moon'); ok(/^<svg/.test(MP.svg(0.4, true, 30)));
{ const A = require('../mes.fm/moon/js/astronomy.browser.min.js'), m = MP.now(A, new Date(Date.UTC(2026, 11, 22))); ok(m.lit > 0.9 && m.wax, JSON.stringify(m)); eq(m.full.toISOString().slice(0, 10), '2026-12-24'); }
ok(/MESMoonPhase/.test(fs.readFileSync(path.join(SITE, 'moon/js/moon-dash.js'), 'utf8')));

// --- mes.fm/moon's view of the same answer (moon.js)
{ const P = (ms) => CK.partsIn(new Date(ms), 'America/Vancouver'), up = (ms) => { const h = P(ms).h; return h >= 8 && h < 16; }, body = { v: 1, tz: 'America/Vancouver', t: 1, d }, t0 = st[0].t;
  const now = t0 + 90 * 60e3, f = MF.shape(body, now, P, up), h = f.hourly, dd = f.daily; ok(f.ok); eq(f.tz, body.tz);
  ok(Math.abs(f.curTempF - (W.lerp(st, now, 'temp') * 9 / 5 + 32)) < 1e-9); ok(Math.abs(f.wind - W.lerp(st, now, 'wind') * 2.236936) < 1e-9);
  ok(h.time.length >= 72 && Object.keys(h).every((k) => h[k].length === h.time.length), 'every hour has every column'); eq(new Set(h.time).size, h.time.length); ok(h.time.every((x) => /^\d{4}-\d\d-\d\dT\d\d:00$/.test(x)));
  ok(h.time.includes(f.curTime), 'the page finds the present hour'); ok(h.tF.every((x) => x != null) && h.code.every((x) => x != null) && h.cloud.every((x) => x != null)); ok(h.pop.every((x) => x == null), 'no chance of rain outside the Nordic countries');
  eq(dd.time.length, 7); eq(dd.time[0], W.dayKey(P(now))); ok(dd.hiF.every((x, i) => x >= dd.loF[i])); eq(f.hiF, dd.hiF[0]); ok(Object.keys(dd).every((k) => dd[k].length === 7));
  { const a = st.filter((x) => x.t >= t0 && x.t < t0 + 48 * HR).reduce((q, x) => q + x.mm, 0), b = h.mm.slice(0, 48).reduce((q, x) => q + x, 0); ok(Math.abs(a - b) < 0.5, 'rain by the hour ' + a + ' ' + b); }
  // 9 am: today's before nine; tomorrow's in the evening when nothing earlier is known; today's again when an earlier forecast had it
  const nine = days[1].key, at = (hh) => { let t = t0; while (!(W.dayKey(P(t)) === nine && P(t).h === hh)) t += HR; return t; }, eve = at(20), cut = { v: 1, tz: body.tz, d: { alt: 1, rows: d.rows.filter((r) => r[0] * HR >= eve) } }, t9 = W.at(st, at(9)).temp * 9 / 5 + 32;
  let g2 = MF.shape(body, at(7), P, up); eq([g2.nineDay, g2.temp9F], [0, t9]); g2 = MF.shape(cut, eve, P, up); eq(g2.nineDay, 1); ok(g2.temp9F != null); eq([g2.from, g2.uvMax], [20, null], 'opened late: the evening is not the day'); eq(g2.daily.time[0], nine);
  g2 = MF.shape(Object.assign({ past: d.rows.filter((r) => r[0] * HR < eve && r[0] * HR >= eve - 26 * HR) }, cut), eve, P, up); eq([g2.nineDay, g2.temp9F], [0, t9]); eq(g2.daily.time[0], nine, 'yesterday is not a card'); ok(g2.hiF >= t9);
  const no = JSON.parse(JSON.stringify(body)); no.d.rows.forEach((r) => { r[14] = 40; r[19] = 70; }); g2 = MF.shape(no, now, P, up); eq(g2.popMax != null && g2.hourly.pop[0], 40, 'Norway: a chance');
  const wmo = fs.readFileSync(path.join(SITE, 'moon/js/moon-dash.js'), 'utf8'); kinds.forEach((k) => ['', '_day'].forEach((v) => { const c = MF.code(k + v); ok(Number.isInteger(c) && new RegExp('\\b' + c + ': \'').test(wmo), k + ' -> ' + c); }));
  eq(['clearsky_day', 'lightrain', 'heavysnow', 'sleetshowers_day', 'rainandthunder', 'fog'].map(MF.code), [0, 61, 75, 84, 95, 45]); eq(MF.code(null), null); }
{ const m = fs.readFileSync(path.join(SITE, 'moon/index.html'), 'utf8') + fs.readFileSync(path.join(SITE, 'moon/js/moon-dash.js'), 'utf8'); ok(!/open-?meteo/i.test(m), 'the ad-supported /moon page must not use Open-Meteo'); ok(/api\.met\.no[^]{0,200}CC BY 4\.0/.test(m) && /Finnish Meteorological Institute<\/a> \(<a[^>]*>CC BY 4\.0/.test(m), 'credits');
  ok(fs.readFileSync(path.join(SITE, 'weather/js/moon-data.js'), 'utf8').includes(fs.readFileSync(path.join(D, 'moon.js'), 'utf8').slice(-400).trim()), 'moon-data.js is stale: build weather'); }

// --- air quality (api/_air-lib.js)
eq(AQ.cell(49.25, -123.15), { lat: 49.2, lon: -123.2, key: '49.2,-123.2' }); eq(AQ.cell(90, 179.95).lat, 89.6); eq(AQ.cell(90, 179.95).lon, -180); eq(AQ.cell(-0.05, 0.02).key, '0.0,0.0');
eq([0, 9, 9.1, 35.4, 35.49, 55.5, 125.4, 225.5, 900].map((x) => AQ.sub('pm25', x)), [0, 50, 51, 100, 100, 151, 200, 301, 500], 'EPA table, fine dust'); eq([54, 55, 70, 71, 105, 201].map((x) => AQ.sub('o3', x)), [50, 51, 100, 101, 200, 300]); eq(AQ.sub('no2', 53), 50); eq(AQ.sub('pm10', 154), 100); eq(AQ.sub('pm10', null), null);
const airCsv = (now) => 'time,station,latitude[unit="degrees_north"],longitude[unit="degrees_east"],cnc_PM2_5[unit="kg/m3"],cnc_PM10[unit="kg/m3"],vmr_O3_gas[unit="mole/mole"],vmr_NO2_gas[unit="mole/mole"],air_dens[unit="kg/m3"],AQI[unit=""]\n' + Array.from({ length: 24 }, (_, i) => [new Date(Math.floor(now / HR) * HR - i * HR).toISOString().slice(0, 13) + ':00:00Z', 'x', 49.2, -123.2, '1.2E-8', '2.0E-8', '3.0E-8', '1.0E-8', '1.2', '2.0'].join(',')).join('\n');
{ const now = Date.UTC(2026, 11, 22, 8, 20), r = AQ.parse(airCsv(now)), s = AQ.summary(r); eq(r.length, 24); eq(s.t, Date.UTC(2026, 11, 22, 8)); eq([s.us, s.from, s.eu, s.pm25, s.pm10], [AQ.sub('pm25', 12), 'pm25', 2, 12, 20]); ok(Math.abs(s.o3 - 59.7) < 0.2, 'ppb to ug/m3 ' + s.o3);
  assert.throws(() => AQ.parse('<html>'), /table/); assert.throws(() => AQ.summary([]), /no air/); ok(/time_start=2026-12-21T09:00:00Z&time_end=2026-12-22T08:00:00Z/.test(AQ.url(AQ.cell(49.25, -123.1), now)));
  eq(AQ.summary(r.slice(-10)).from, 'o3', 'too few hours for a day average: the other parts still count'); }

// --- the server function
(async () => {
  const api = require('../mes.fm/api/weather.js'), store = new Map(), calls = []; let mode = 'ok', alertMode = 'ok', now = Date.UTC(2026, 11, 22, 8); const RN = Date.now; Date.now = () => now;
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test'; process.env.UPSTASH_REDIS_REST_TOKEN = 't';
  const H = (o) => ({ get: (k) => o[k] || null }), exp = () => new Date(now + 30 * 60e3).toUTCString();
  global.fetch = async (u, o) => {
    if (u.startsWith('https://redis.test')) return { ok: true, json: async () => JSON.parse(o.body).map(([c, k, v]) => { if (c === 'GET') return { result: store.get(k) || null }; if (c === 'SET') { store.set(k, v); return { result: 'OK' }; } if (c === 'INCR') { store.set(k, (+store.get(k) || 0) + 1); return { result: store.get(k) }; } return { result: 1 }; }) };
    calls.push([u, o.headers]);
    if (u.includes('locationforecast')) { if (mode === 'down') throw new Error('x'); if (mode === '304') return { status: 304, headers: H({ expires: exp() }), json: async () => null }; if (mode === '429') return { status: 429, headers: H({}) }; return { status: 200, headers: H({ expires: exp(), 'last-modified': 'LM' }), json: async () => fx('met-vancouver.json') }; }
    if (u.includes('silam')) { if (mode === 'down') throw new Error('x'); return { status: 200, headers: H({}), text: async () => airCsv(now) }; }
    if (alertMode === 'down') return { status: 500, headers: H({}) };
    if (u.includes('weather.gov')) return { status: 200, headers: H({}), json: async () => fx('nws.json') };
    return { status: 200, headers: H({}), json: async () => ({ features: [] }) };
  };
  const air = () => calls.filter((c) => c[0].includes('silam')).length, met = () => calls.filter((c) => c[0].includes('locationforecast')).length, Q = { lat: '49.25', lon: '-123.1' };
  let a = await api.answer(Q, '1.2.3.4'); eq(a.status, 200); eq(a.body.tz, 'America/Vancouver'); eq(a.body.d.rows.length, 92); eq(a.body.as, { eccc: 'ok', nws: 'ok' }); eq(a.body.al[0].ev, 'Freeze Warning'); ok(a.body.next >= now + 30 * 60e3 && a.ttl <= 300);
  ok(calls.every((c) => /^mes\.fm-weather\/1\.0 \(\+https:\/\/mes\.fm\/weather\)$/.test(c[1]['user-agent'])), 'identifies the site, no personal address');
  ok(![...store.entries()].some(([k, v]) => /1\.2\.3\.4/.test(k + v)), 'no plain address stored');
  await api.answer(Q, ''); eq(met(), 1, 'kept in memory'); api._reset(); await api.answer(Q, ''); eq(met(), 1, 'kept in Redis: never asked again before Expires');
  now += 40 * 60e3; mode = '304'; api._reset(); a = await api.answer(Q, ''); eq(met(), 2); eq(calls.filter((c) => c[0].includes('locationforecast'))[1][1]['if-modified-since'], 'LM'); eq(a.body.t, now); eq(a.body.stale, undefined); ok(a.body.next > now);
  now += 40 * 60e3; mode = 'down'; alertMode = 'down'; api._reset(); a = await api.answer(Q, ''); eq(a.status, 200); ok(a.body.stale); eq(a.body.as.nws, 'error'); eq(a.body.al.length >= 1, true, 'the last warnings stay when the service does not answer'); ok(a.body.t < now);
  mode = '429'; a = await api.answer(Q, ''); ok(a.body.stale); const m0 = met(); a = await api.answer(Q, ''); eq(met(), m0, 'told to slow down: no new question for five minutes'); eq(a.body.stale, 'busy');
  api._reset(); store.clear(); mode = 'down'; eq((await api.answer(Q, '')).status, 503);
  for (const q of [{}, { lat: '49.2512', lon: '-123.1' }, { lat: '99', lon: '0' }, { lat: ['1'], lon: '2x' }]) eq((await api.answer(q, '')).status, 400);
  mode = 'ok'; alertMode = 'ok'; api._reset(); let last; for (let i = 0; i < 245; i++) last = await api.answer({ lat: '-20.' + String(10 + (i % 80)), lon: String(20 + Math.floor(i / 80)) }, '9.9.9.9'); eq(last.status, 429, 'one address cannot walk the whole map'); eq((await api.answer({ lat: '-20.10', lon: '20' }, '9.9.9.9')).status, 200, 'kept places still answer');
  // hours gone by stay known for a day
  api._reset(); store.clear(); now = Date.UTC(2026, 11, 22, 8); a = await api.answer(Q, ''); eq(a.body.past, undefined); { const real = fx('met-vancouver.json'), ts = real.properties.timeseries, keepFetch = global.fetch; real.properties.timeseries = ts.slice(5);
    global.fetch = async (u, o) => (u.includes('locationforecast') ? { status: 200, headers: H({ expires: exp() }), json: async () => real } : keepFetch(u, o)); now += 5 * HR; api._reset(); a = await api.answer(Q, ''); const first = a.body.d.rows[0][0]; eq(a.body.past.map((r) => r[0]), [5, 4, 3, 2, 1].map((x) => first - x)); global.fetch = keepFetch; }
  // the air: kept an hour, neighbours share, an old answer for a few hours when the service is down, then nothing
  api._reset(); store.clear(); const AQQ = { lat: '49.25', lon: '-123.1', air: '1' }; a = await api.answer(AQQ, '1.2.3.4'); eq(a.status, 200); eq(a.body.air.eu, 2); eq(air(), 1); await api.answer({ lat: '49.22', lon: '-123.05', air: '1' }, ''); eq(air(), 1); api._reset(); await api.answer(AQQ, ''); eq(air(), 1, 'kept in Redis');
  now += 2 * HR; mode = 'down'; a = await api.answer(AQQ, ''); eq(a.status, 200); eq(air(), 2); await api.answer(AQQ, ''); eq(air(), 2, 'not asked again at once'); now += 6 * HR; eq((await api.answer(AQQ, '')).status, 503); eq((await api.answer({ lat: 'x', air: '1' }, '')).status, 400); mode = 'ok';
  const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(s) { this.s = s; return this; }, json(j) { this.j = j; } }; await api({ method: 'POST', headers: {} }, res); eq(res.s, 405); await api({ method: 'GET', headers: {}, query: Q }, res); eq(res.s, 200); ok(/s-maxage/.test(res.h['Cache-Control'])); eq(res.h['Access-Control-Allow-Origin'], '*');
  Date.now = RN; console.log('weather: all ' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
