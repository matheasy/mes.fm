/* node tool_apps_src/gps-camera-tests.js */
var G = require('./gps-camera/lib.js'), X = require('./exif-viewer/lib.js'), n = 0, bad = 0;
function ok(c, m) { n++; if (!c) { bad++; console.log('FAIL', m); } }
function near(a, b, e, m) { ok(Math.abs(a - b) <= e, m + ' got ' + a + ' want ' + b); }
// DMS
ok(G.fmtDMS1(49.28, true) === '49°16\'48.0" N', 'dms ' + G.fmtDMS1(49.28, true));
ok(G.fmtDMS1(-123.12, false) === '123°07\'12.0" W', 'dms w ' + G.fmtDMS1(-123.12, false));
ok(G.fmtDMS1(10.9999999, true) === '11°00\'00.0" N', 'carry ' + G.fmtDMS1(10.9999999, true));
ok(G.fmtDDM1(49.28, true) === '49° 16.800\' N', 'ddm');
ok(G.fmtCoords(49.28, -123.12, 'dd').both === '49.280000°, -123.120000°', 'dd');
// UTM: known points (Vancouver city hall approx; Eiffel tower)
var u = G.toUTM(48.8583, 2.2945); ok(u.zone === 31 && u.band === 'U', 'eiffel zone'); near(u.e, 448252, 3, 'eiffel e'); near(u.n, 5411944, 3, 'eiffel n');
u = G.toUTM(-33.8568, 151.2153); ok(u.zone === 56 && u.band === 'H', 'sydney zone'); near(u.e, 334901, 4, 'sydney e'); near(u.n, 6252289, 4, 'sydney n');
ok(G.utmZone(60, 5) === 32, 'norway'); ok(G.utmZone(78, 15) === 33, 'svalbard');
ok(G.toMGRS(48.8583, 2.2945) === '31U DQ 48251 11943', 'mgrs ' + G.toMGRS(48.8583, 2.2945));
ok(G.toMGRS(38.8977, -77.0365) === '18S UJ 23394 07395', 'mgrs wh ' + G.toMGRS(38.8977, -77.0365));
ok(G.plusCode(49.28, -123.12) === '84XR7VJJ+222', 'olc van ' + G.plusCode(49.28, -123.12));
// Plus codes (Google examples)
ok(G.plusCode(47.365590, 8.524997, 10) === '8FVC9G8F+6X', 'olc ' + G.plusCode(47.365590, 8.524997, 10));
ok(G.plusCode(47.365590, 8.524997, 11) === '8FVC9G8F+6XQ', 'olc11 ' + G.plusCode(47.365590, 8.524997, 11));
ok(G.plusCode(-41.2730625, 174.7859375, 10) === '4VCPPQGP+Q9', 'olc nz ' + G.plusCode(-41.2730625, 174.7859375, 10));
// parse
var p = G.parseCoords('49.28, -123.12'); ok(p && p.lat === 49.28 && p.lon === -123.12, 'parse dd');
p = G.parseCoords('49°16\'48"N 123°07\'12"W'); ok(p && Math.abs(p.lat - 49.28) < 1e-9 && Math.abs(p.lon + 123.12) < 1e-9, 'parse dms ' + JSON.stringify(p));
p = G.parseCoords('N 49 16.8 W 123 7.2'); ok(p && Math.abs(p.lat - 49.28) < 1e-9 && Math.abs(p.lon + 123.12) < 1e-9, 'parse ddm ' + JSON.stringify(p));
ok(G.parseCoords('hello') === null, 'parse junk'); ok(G.parseCoords('95, 10') === null, 'parse range');
// distance, heading
near(G.dist({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }), 111195, 2, 'dist');
ok(G.cardinal(0) === 'N' && G.cardinal(359) === 'N' && G.cardinal(95) === 'E' && G.cardinal(225) === 'SW', 'cardinal');
ok(G.headingFrom({ webkitCompassHeading: 90 }, 0) === 90, 'ios heading'); ok(G.headingFrom({ alpha: 90, absolute: true }, 90) === 0, 'android heading');
near(G.smoothHeading(350, 10, 0.5), 0, 1e-9, 'smooth seam');
// dates
var d = new Date(Date.UTC(2026, 11, 14, 23, 4, 9));
ok(G.fmtDate(d, { tz: 'America/Vancouver', date: 'ymd' }) === '2026-12-14 15:04:09 GMT-08:00', 'date ' + G.fmtDate(d, { tz: 'America/Vancouver', date: 'ymd' }));
ok(G.fmtDate(d, { tz: 'Asia/Kolkata', date: 'long', h12: true }) === 'Tue, 15 Dec 2026 4:34:09 AM GMT+05:30', 'date2 ' + G.fmtDate(d, { tz: 'Asia/Kolkata', date: 'long', h12: true }));
var ed = G.exifDate(d, 'Europe/Paris'); ok(ed.s === '2026:12:15 00:04:09' && ed.off === '+01:00', 'exifdate');
ok(G.parseExifDate('2026:12:15 00:04:09', '+01:00').getTime() === d.getTime(), 'parseexif');
// addresses
var ph = G.fromPhoton({ features: [{ properties: { housenumber: '453', street: 'West 12th Avenue', city: 'Vancouver', state: 'British Columbia', postcode: 'V5Y 1V4', country: 'Canada', countrycode: 'CA' } }] });
ok(ph.title === 'Vancouver, British Columbia, Canada' && /^453 West 12th Avenue, Vancouver/.test(ph.line) && ph.cc === 'CA', 'photon ' + JSON.stringify(ph));
var bd = G.fromBDC({ city: 'Hanoi', locality: 'Hoan Kiem', principalSubdivision: 'Hanoi', countryName: 'Vietnam', countryCode: 'VN' });
ok(bd.title === 'Hanoi, Vietnam' && bd.line === 'Hoan Kiem, Hanoi, Vietnam', 'bdc ' + JSON.stringify(bd));
ok(G.flag('ca') === '🇨🇦', 'flag');
// stamp rows
var r = G.stampRows({ lat: 49.28, lon: -123.12, alt: 70, acc: 5, heading: 92, date: d, place: ph, project: 'Site A', note: 'Crack in wall' }, { fmt: 'dms', tz: 'UTC' });
ok(r.title === ph.title && r.rows[0].v === 'Site A' && r.rows.some(function (x) { return /Lat 49°16/.test(x.v); }) && r.rows.some(function (x) { return /92° E/.test(x.v); }), 'rows ' + JSON.stringify(r));
r = G.stampRows({ lat: 1, lon: 2 }, { show: { coords: false, date: false } }); ok(r.rows.length === 0, 'rows off');
// wrap
var w = G.wrap('one two three four five', 9, function (t) { return t.length; }); ok(w.join('|') === 'one two|three|four five', 'wrap ' + w.join('|'));
// EXIF writer round trip through MESExif
var jpg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0, 16, 0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xFF, 0xDB, 0, 4, 1, 2, 0xFF, 0xDA, 0, 2, 9, 9, 0xFF, 0xD9]);
var out = G.jpegWithExif(jpg, { lat: -33.8568, lon: 151.2153, alt: -12.5, acc: 4.2, heading: 271.3, speed: 2, date: d, tz: 'Australia/Sydney', desc: 'Opera House', comment: 'Note é', w: 4000, h: 3000 });
var ex = X.parse(out);
ok(ex.hasExif && ex.gps && Math.abs(ex.gps.lat + 33.8568) < 1e-6 && Math.abs(ex.gps.lon - 151.2153) < 1e-6 && Math.abs(ex.gps.alt + 12.5) < 1e-6, 'exif gps ' + JSON.stringify(ex.gps));
function row(nm) { var x = ex.rows.filter(function (r) { return r.name === nm; })[0]; return x && x.value; }
ok(/2026.12.15 10:04:09/.test(String(row('Date taken'))), 'exif date ' + row('Date taken'));
ok(row('Description') === 'Opera House' && row('Camera model') === 'MES GPS Camera', 'exif ifd0');
ok(/271/.test(String(row('Direction'))), 'exif dir ' + row('Direction'));
ok(out[2] === 0xFF && out[3] === 0xE1 && !(out[out.indexOf(0xE0) - 1] === 0xFF), 'app1 first');
var again = G.jpegWithExif(out, { lat: 1, lon: 2 }); var ex2 = X.parse(again); ok(Math.abs(ex2.gps.lat - 1) < 1e-9 && again.length < out.length, 'replace exif');
ok(G.toCSV([{ name: 'a.jpg', lat: 1, lon: 2, note: 'x, "y"' }]).split('\n')[1] === 'a.jpg,1.0000000,2.0000000,,,,,,,"x, ""y"""', 'csv');
ok(/<wpt lat="1.0000000" lon="2.0000000">/.test(G.toGPX([{ name: 'a', lat: 1, lon: 2 }])), 'gpx');
ok(/<coordinates>2.0000000,1.0000000<\/coordinates>/.test(G.toKML([{ name: 'a', lat: 1, lon: 2 }])), 'kml');
ok(G.fileName({ project: 'Site A/1' }, d, 0, 'UTC') === 'Site-A1_GPS_20261214_230409.jpg', 'filename ' + G.fileName({ project: 'Site A/1' }, d, 0, 'UTC'));
console.log(bad ? bad + ' of ' + n + ' failed' : 'all ' + n + ' passed'); process.exit(bad ? 1 : 0);
