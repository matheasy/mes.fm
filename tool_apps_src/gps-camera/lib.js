/* MES GPS Camera: pure helpers (node-testable). Exposed as MESGeoCam.
 * Coordinates in many formats (DD, DMS, DDM, UTM, MGRS, Plus Code), headings, dates with a zone, address lines from
 * Photon / BigDataCloud answers, the stamp's lines, and a JPEG EXIF writer (GPS, date, direction, note). */
var MESGeoCam = (function () {
	'use strict';
	var D2R = Math.PI / 180;

	/* ---------- coordinates ---------- */
	function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
	function fix(x, d) { var s = (Math.round(x * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d); return s === '-0' || /^-0\.0*$/.test(s) ? s.slice(1) : s; }
	function hemi(v, lat) { return lat ? (v < 0 ? 'S' : 'N') : (v < 0 ? 'W' : 'E'); }
	/* split into whole degrees / minutes / seconds, carrying 60s and 60' upwards after rounding */
	function dmsParts(v, secDec) {
		var a = Math.abs(v), d = Math.floor(a), mf = (a - d) * 60, m = Math.floor(mf), s = (mf - m) * 60, k = Math.pow(10, secDec);
		s = Math.round(s * k) / k; if (s >= 60) { s -= 60; m++; } if (m >= 60) { m -= 60; d++; }
		return { d: d, m: m, s: s };
	}
	function fmtDD(lat, lon, dec) { dec = dec == null ? 6 : dec; return fix(lat, dec) + ', ' + fix(lon, dec); }
	function fmtDDh(v, lat, dec) { return fix(Math.abs(v), dec == null ? 6 : dec) + '° ' + hemi(v, lat); }
	function fmtDMS1(v, lat, secDec) { secDec = secDec == null ? 1 : secDec; var p = dmsParts(v, secDec); return p.d + '°' + pad(p.m, 2) + '\'' + (p.s < 10 ? '0' : '') + p.s.toFixed(secDec) + '" ' + hemi(v, lat); }
	function fmtDDM1(v, lat, minDec) { minDec = minDec == null ? 3 : minDec; var a = Math.abs(v), d = Math.floor(a), m = Math.round((a - d) * 60 * Math.pow(10, minDec)) / Math.pow(10, minDec); if (m >= 60) { m -= 60; d++; } return d + '° ' + (m < 10 ? '0' : '') + m.toFixed(minDec) + '\' ' + hemi(v, lat); }

	/* UTM (WGS84, Krüger series as in Snyder) with the Norway / Svalbard zone exceptions */
	var A = 6378137, F = 1 / 298.257223563, K0 = 0.9996, E2 = F * (2 - F), EP2 = E2 / (1 - E2);
	function utmZone(lat, lon) {
		var z = Math.floor((lon + 180) / 6) + 1; if (lon === 180) z = 60;
		if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) z = 32;
		if (lat >= 72 && lat < 84) { if (lon >= 0 && lon < 9) z = 31; else if (lon >= 9 && lon < 21) z = 33; else if (lon >= 21 && lon < 33) z = 35; else if (lon >= 33 && lon < 42) z = 37; }
		return z;
	}
	var BANDS = 'CDEFGHJKLMNPQRSTUVWXX';
	function band(lat) { return lat < -80 || lat > 84 ? null : BANDS.charAt(Math.floor((lat + 80) / 8)); }
	function toUTM(lat, lon, zone) {
		if (!(lat >= -80 && lat <= 84)) return null;
		var z = zone || utmZone(lat, lon), lon0 = (z - 1) * 6 - 180 + 3, phi = lat * D2R, lam = (lon - lon0) * D2R;
		var sn = Math.sin(phi), cs = Math.cos(phi), tn = Math.tan(phi);
		var N = A / Math.sqrt(1 - E2 * sn * sn), T = tn * tn, C = EP2 * cs * cs, Aa = cs * lam;
		var M = A * ((1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 * E2 * E2 / 256) * phi - (3 * E2 / 8 + 3 * E2 * E2 / 32 + 45 * E2 * E2 * E2 / 1024) * Math.sin(2 * phi)
			+ (15 * E2 * E2 / 256 + 45 * E2 * E2 * E2 / 1024) * Math.sin(4 * phi) - (35 * E2 * E2 * E2 / 3072) * Math.sin(6 * phi));
		var x = K0 * N * (Aa + (1 - T + C) * Math.pow(Aa, 3) / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Math.pow(Aa, 5) / 120) + 500000;
		var y = K0 * (M + N * tn * (Aa * Aa / 2 + (5 - T + 9 * C + 4 * C * C) * Math.pow(Aa, 4) / 24 + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Math.pow(Aa, 6) / 720));
		if (lat < 0) y += 10000000;
		return { zone: z, band: band(lat), e: x, n: y, south: lat < 0 };
	}
	function fmtUTM(lat, lon) { var u = toUTM(lat, lon); return u ? u.zone + u.band + ' ' + Math.round(u.e) + 'E ' + Math.round(u.n) + 'N' : '(outside UTM)'; }
	/* MGRS 100 km square letters (AA scheme, WGS84) */
	function toMGRS(lat, lon, digits) {
		var u = toUTM(lat, lon); if (!u) return null; digits = digits == null ? 5 : digits;
		var set = ((u.zone - 1) % 6) + 1, col = Math.floor(u.e / 100000), row = Math.floor(u.n / 100000) % 20;
		var cols = ['ABCDEFGH', 'JKLMNPQR', 'STUVWXYZ'][(set - 1) % 3], rows = 'ABCDEFGHJKLMNPQRSTUV';
		var c = cols.charAt(col - 1), r = rows.charAt((row + (set % 2 === 0 ? 5 : 0)) % 20);
		var k = Math.pow(10, 5 - digits), e = Math.floor((u.e % 100000) / k), n = Math.floor((u.n % 100000) / k);
		return u.zone + u.band + ' ' + c + r + ' ' + pad(e, digits) + ' ' + pad(n, digits);
	}
	/* Open Location Code (Plus Code), 10 or 11 digits */
	var OLC = '23456789CFGHJMPQRVWX';
	function plusCode(lat, lon, len) {
		len = len || 11; lat = Math.min(90, Math.max(-90, lat)); while (lon < -180) lon += 360; while (lon >= 180) lon -= 360;
		var la = Math.floor((lat + 90) * 2.5e7 + 1e-7), lo = Math.floor((lon + 180) * 8192000 + 1e-7), code = '', i;
		if (la >= 180 * 2.5e7) la = 180 * 2.5e7 - 1;
		for (i = 0; i < 5; i++) { code = OLC.charAt((la % 5) * 4 + (lo % 4)) + code; la = Math.floor(la / 5); lo = Math.floor(lo / 4); }
		var pairs = '';
		for (i = 0; i < 5; i++) { pairs = OLC.charAt(la % 20) + OLC.charAt(lo % 20) + pairs; la = Math.floor(la / 20); lo = Math.floor(lo / 20); }
		var full = pairs + code;
		return full.slice(0, 8) + '+' + full.slice(8, len);
	}
	var FORMATS = { dd: 'Decimal degrees', ddh: 'Decimal with N/S/E/W', dms: 'Degrees, minutes, seconds', ddm: 'Degrees and decimal minutes', utm: 'UTM', mgrs: 'MGRS', plus: 'Plus Code' };
	/* -> {lat, lon, both} strings for the chosen format (both = one line) */
	function fmtCoords(lat, lon, f, dec) {
		var a, b;
		if (f === 'dms') { a = fmtDMS1(lat, true, dec == null ? 1 : dec); b = fmtDMS1(lon, false, dec == null ? 1 : dec); }
		else if (f === 'ddm') { a = fmtDDM1(lat, true); b = fmtDDM1(lon, false); }
		else if (f === 'ddh') { a = fmtDDh(lat, true, dec); b = fmtDDh(lon, false, dec); }
		else if (f === 'utm') return { lat: '', lon: '', both: fmtUTM(lat, lon), one: true };
		else if (f === 'mgrs') return { lat: '', lon: '', both: toMGRS(lat, lon) || '(outside MGRS)', one: true };
		else if (f === 'plus') return { lat: '', lon: '', both: plusCode(lat, lon), one: true };
		else { a = fix(lat, dec == null ? 6 : dec) + '°'; b = fix(lon, dec == null ? 6 : dec) + '°'; }
		return { lat: a, lon: b, both: a + ', ' + b };
	}
	/* typed coordinates: "49.28, -123.12", "49°16'48\"N 123°07'12\"W", "N 49 16.8 W 123 7.2" */
	function parseCoords(s) {
		s = String(s || '').trim().replace(/[′’']/g, "'").replace(/[″”"]/g, '"').replace(/º/g, '°');
		if (!s) return null;
		var m = /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(s);
		if (m) { var la = +m[1], lo = +m[2]; return Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? { lat: la, lon: lo } : null; }
		var re = /([NSEW])?\s*(-?\d+(?:\.\d+)?)\s*(?:°|\s|d)\s*(?:(\d+(?:\.\d+)?)\s*(?:'|\s|m|$)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|s)?)?)?\s*([NSEW])?/gi, parts = [], r;
		while ((r = re.exec(s)) && parts.length < 2) {
			if (r[0].trim() === '') { re.lastIndex++; continue; }
			if (r[1] && r[5]) { re.lastIndex = r.index + r[0].lastIndexOf(r[5]); r[5] = ''; }
			var v = Math.abs(+r[2]) + (r[3] ? +r[3] / 60 : 0) + (r[4] ? +r[4] / 3600 : 0), h = (r[1] || r[5] || '').toUpperCase();
			if (+r[2] < 0 || h === 'S' || h === 'W') v = -v;
			parts.push({ v: v, h: h });
		}
		if (parts.length !== 2) return null;
		var lat = parts[0], lon = parts[1];
		if ((lat.h === 'E' || lat.h === 'W') || (lon.h === 'N' || lon.h === 'S')) { var t = lat; lat = lon; lon = t; }
		return Math.abs(lat.v) <= 90 && Math.abs(lon.v) <= 180 ? { lat: lat.v, lon: lon.v } : null;
	}

	/* ---------- distance / heading ---------- */
	function dist(a, b) {
		var p1 = a.lat * D2R, p2 = b.lat * D2R, dp = p2 - p1, dl = (b.lon - a.lon) * D2R;
		var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
		return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
	}
	var CARD = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
	function cardinal(deg) { deg = ((deg % 360) + 360) % 360; return CARD[Math.round(deg / 22.5) % 16]; }
	/* heading from a DeviceOrientation event: iOS gives webkitCompassHeading; absolute alpha elsewhere (counter-clockwise), corrected for the screen turn */
	function headingFrom(ev, screenAngle) {
		if (ev && typeof ev.webkitCompassHeading === 'number' && !isNaN(ev.webkitCompassHeading)) return ((ev.webkitCompassHeading + (screenAngle || 0)) % 360 + 360) % 360;
		if (!ev || ev.alpha == null || (ev.absolute === false)) return null;
		return (((360 - ev.alpha) + (screenAngle || 0)) % 360 + 360) % 360;
	}
	/* smooth headings across the 0/360 seam */
	function smoothHeading(prev, next, k) { if (prev == null) return next; if (next == null) return prev; var d = ((next - prev + 540) % 360) - 180; return ((prev + d * (k == null ? 0.25 : k)) % 360 + 360) % 360; }

	/* ---------- units ---------- */
	function fmtAlt(m, units) { if (m == null || isNaN(m)) return ''; return units === 'imp' ? Math.round(m * 3.28084).toLocaleString('en-US') + ' ft' : (Math.round(m * 10) / 10).toLocaleString('en-US') + ' m'; }
	function fmtAcc(m, units) { if (m == null || isNaN(m)) return ''; return '±' + (units === 'imp' ? Math.max(1, Math.round(m * 3.28084)) + ' ft' : Math.max(1, Math.round(m)) + ' m'); }
	function fmtSpeed(ms, units) { if (ms == null || isNaN(ms)) return ''; return units === 'imp' ? (Math.round(ms * 2.236936 * 10) / 10) + ' mph' : (Math.round(ms * 3.6 * 10) / 10) + ' km/h'; }

	/* ---------- dates in a chosen zone ---------- */
	function zoneParts(date, tz) {
		var o = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' };
		if (typeof MESZone !== 'undefined') o.timeZone = MESZone.at(tz, date);   // main_js/zone-fix.js
		else if (tz) o.timeZone = tz;
		var p = {};
		try { new Intl.DateTimeFormat('en-US', o).formatToParts(date).forEach(function (x) { p[x.type] = x.value; }); }
		catch (e) { o.timeZone = undefined; new Intl.DateTimeFormat('en-US', o).formatToParts(date).forEach(function (x) { p[x.type] = x.value; }); }
		if (p.hour === '24') p.hour = '00';
		var y = +p.year, mo = +p.month, d = +p.day, h = +p.hour, mi = +p.minute, s = +p.second;
		var off = Math.round((Date.UTC(y, mo - 1, d, h, mi, s) - Math.floor(date.getTime() / 1000) * 1000) / 60000);
		return { y: y, mo: mo, d: d, h: h, mi: mi, s: s, off: off, dow: new Date(Date.UTC(y, mo - 1, d)).getUTCDay() };
	}
	function offStr(off, colon) { var s = off < 0 ? '-' : '+', a = Math.abs(off); return s + pad(Math.floor(a / 60), 2) + (colon === false ? '' : ':') + pad(a % 60, 2); }
	function zoneAbbr(date, tz) {
		var nm = typeof MESZone !== 'undefined' && MESZone.name(tz, date); if (nm) return nm;
		try { var p = new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, timeZoneName: 'short' }).formatToParts(date); for (var i = 0; i < p.length; i++) if (p[i].type === 'timeZoneName') return p[i].value; } catch (e) {}
		return '';
	}
	var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
	var DATEF = { dmy: '14/12/2026', mdy: '12/14/2026', ymd: '2026-12-14', long: 'Mon, 14 Dec 2026', us: 'Mon, Dec 14, 2026' };
	/* -> "Mon, 14 Dec 2026 15:04:09 GMT-08:00" style text */
	function fmtDate(date, o) {
		o = o || {}; var p = zoneParts(date, o.tz), d;
		if (o.date === 'mdy') d = pad(p.mo, 2) + '/' + pad(p.d, 2) + '/' + p.y;
		else if (o.date === 'ymd') d = p.y + '-' + pad(p.mo, 2) + '-' + pad(p.d, 2);
		else if (o.date === 'long') d = DOW[p.dow] + ', ' + p.d + ' ' + MON[p.mo - 1] + ' ' + p.y;
		else if (o.date === 'us') d = DOW[p.dow] + ', ' + MON[p.mo - 1] + ' ' + p.d + ', ' + p.y;
		else d = pad(p.d, 2) + '/' + pad(p.mo, 2) + '/' + p.y;
		var t;
		if (o.h12) { var hh = p.h % 12 || 12; t = hh + ':' + pad(p.mi, 2) + (o.sec === false ? '' : ':' + pad(p.s, 2)) + ' ' + (p.h < 12 ? 'AM' : 'PM'); }
		else t = pad(p.h, 2) + ':' + pad(p.mi, 2) + (o.sec === false ? '' : ':' + pad(p.s, 2));
		var z = o.zone === 'none' ? '' : o.zone === 'abbr' ? (zoneAbbr(date, o.tz) || ('GMT' + offStr(p.off))) : 'GMT' + offStr(p.off);
		return d + ' ' + t + (z ? ' ' + z : '');
	}
	function exifDate(date, tz) { var p = zoneParts(date, tz); return { s: p.y + ':' + pad(p.mo, 2) + ':' + pad(p.d, 2) + ' ' + pad(p.h, 2) + ':' + pad(p.mi, 2) + ':' + pad(p.s, 2), off: offStr(p.off) }; }
	/* "2026:12:14 15:04:09" (+ optional "+01:00") -> Date. Without an offset it is read as local time of the device. */
	function parseExifDate(s, off) {
		var m = /^(\d{4})[:\-](\d\d)[:\-](\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(String(s || '')); if (!m) return null;
		var o = /^([+-])(\d\d):?(\d\d)$/.exec(String(off || ''));
		if (o) { var mins = (+o[2] * 60 + +o[3]) * (o[1] === '-' ? -1 : 1); return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - mins * 60000); }
		return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
	}

	/* ---------- addresses ---------- */
	function flag(cc) { cc = String(cc || '').toUpperCase(); if (!/^[A-Z]{2}$/.test(cc)) return ''; return String.fromCodePoint(0x1F1E6 + cc.charCodeAt(0) - 65, 0x1F1E6 + cc.charCodeAt(1) - 65); }
	function uniq(a) { var seen = {}, out = []; a.forEach(function (x) { x = String(x || '').trim(); var k = x.toLowerCase(); if (x && !seen[k]) { seen[k] = 1; out.push(x); } }); return out; }
	/* Photon (komoot, OSM data) -> {title, line, cc} */
	function fromPhoton(j) {
		var f = j && j.features && j.features[0]; if (!f || !f.properties) return null; var p = f.properties;
		var street = p.street ? (p.housenumber ? p.housenumber + ' ' + p.street : p.street) : '';
		var place = p.city || p.town || p.village || p.locality || p.district || p.county || '';
		var first = street || (p.name && p.name !== place ? p.name : '');
		var title = uniq([place, p.state, p.country]).join(', ');
		var line = uniq([first, p.district && p.district !== place ? p.district : '', place, p.state, p.postcode, p.country]).join(', ');
		return { title: title || line, line: line || title, cc: (p.countrycode || '').toUpperCase(), src: 'photon' };
	}
	/* BigDataCloud reverse-geocode-client -> {title, line, cc} */
	function fromBDC(j) {
		if (!j || (!j.city && !j.locality && !j.countryName)) return null;
		var place = j.city || j.locality || '', title = uniq([place, j.principalSubdivision, j.countryName]).join(', ');
		var line = uniq([j.locality !== place ? j.locality : '', place, j.principalSubdivision, j.postcode, j.countryName]).join(', ');
		return { title: title, line: line, cc: (j.countryCode || '').toUpperCase(), src: 'bdc' };
	}

	/* ---------- the stamp's text ---------- */
	var FIELDS = [['title', 'Place (city, region, country)'], ['address', 'Street address'], ['coords', 'Latitude / longitude'], ['alt', 'Altitude'], ['acc', 'Accuracy'],
		['heading', 'Compass direction'], ['speed', 'Speed'], ['date', 'Date and time'], ['project', 'Project name'], ['note', 'Note'], ['extra', 'Extra line'], ['map', 'Small map'], ['logo', 'My logo'], ['flag', 'Country flag']];
	var TEMPLATES = {
		classic: { name: 'Classic', desc: 'Map on the left, details in a dark box', map: true },
		card: { name: 'Card', desc: 'A compact card in a corner', map: true },
		survey: { name: 'Survey', desc: 'Labelled table for site reports', map: false },
		ticker: { name: 'Bar', desc: 'One thin bar across the bottom', map: false },
		minimal: { name: 'Minimal', desc: 'Just text with a shadow', map: false },
		bold: { name: 'Big numbers', desc: 'Large coordinates for reading at a glance', map: false }
	};
	/* d = {lat, lon, alt, acc, heading, speed, date, place:{title,line,cc}, project, note, extra} ; o = settings
	 * -> {title, rows:[{k, label, v}]} */
	function stampRows(d, o) {
		o = o || {}; var on = o.show || {}, rows = [], u = o.units, has = d && d.lat != null && d.lon != null;
		function want(k) { return on[k] !== false; }
		var title = '';
		if (want('title')) title = d.place && d.place.title ? d.place.title : (has ? '' : 'Waiting for location…');
		if (o.title) title = o.title;
		if (want('project') && d.project) rows.push({ k: 'project', label: 'Project', v: d.project });
		if (want('address') && d.place && d.place.line && d.place.line !== title) rows.push({ k: 'address', label: 'Address', v: d.place.line });
		if (want('coords') && has) {
			var c = fmtCoords(d.lat, d.lon, o.fmt || 'dd', o.dec);
			if (c.one) rows.push({ k: 'coords', label: FORMATS[o.fmt] || 'Position', v: c.both });
			else if (o.split) { rows.push({ k: 'lat', label: 'Latitude', v: c.lat }); rows.push({ k: 'lon', label: 'Longitude', v: c.lon }); }
			else rows.push({ k: 'coords', label: 'Lat, Long', v: 'Lat ' + c.lat + '  Long ' + c.lon });
		}
		var extra = [];
		if (want('alt') && d.alt != null) extra.push({ k: 'alt', label: 'Altitude', v: fmtAlt(d.alt, u) });
		if (want('acc') && d.acc != null) extra.push({ k: 'acc', label: 'Accuracy', v: fmtAcc(d.acc, u) });
		if (want('heading') && d.heading != null) extra.push({ k: 'heading', label: 'Facing', v: Math.round(d.heading) % 360 + '° ' + cardinal(d.heading) });
		if (want('speed') && d.speed != null && d.speed > 0.5) extra.push({ k: 'speed', label: 'Speed', v: fmtSpeed(d.speed, u) });
		if (extra.length) { if (o.split) rows = rows.concat(extra); else rows.push({ k: 'misc', label: extra.map(function (x) { return x.label; }).join(' · '), v: extra.map(function (x) { return x.label + ' ' + x.v; }).join('  ·  ') }); }
		if (want('date') && d.date) rows.push({ k: 'date', label: 'Date', v: fmtDate(d.date, o) });
		if (want('note') && d.note) rows.push({ k: 'note', label: 'Note', v: d.note });
		if (want('extra') && d.extra) rows.push({ k: 'extra', label: o.extraLabel || 'Info', v: d.extra });
		return { title: title, flag: want('flag') && d.place ? flag(d.place.cc) : '', rows: rows };
	}

	/* ---------- word wrap (measure = function(text) -> width) ---------- */
	function wrap(text, maxW, measure, maxLines) {
		var words = String(text || '').split(/\s+/), lines = [], cur = '';
		words.forEach(function (w) {
			if (!w) return; var t = cur ? cur + ' ' + w : w;
			if (measure(t) <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
		});
		if (cur) lines.push(cur);
		if (maxLines && lines.length > maxLines) { lines = lines.slice(0, maxLines); var last = lines[maxLines - 1]; while (last.length > 1 && measure(last + '…') > maxW) last = last.slice(0, -1); lines[maxLines - 1] = last + '…'; }
		return lines;
	}

	/* ---------- JPEG EXIF writer ---------- */
	function asciiBytes(s) { s = String(s); var out = []; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); out.push(c < 128 ? c : 63); } out.push(0); return out; }
	function rat(x, den) { den = den || 1; var n = Math.round(Math.abs(x) * den); return [n, den]; }
	/* entry: [tag, type, values] ; type 1 BYTE, 2 ASCII, 3 SHORT, 4 LONG, 5 RATIONAL, 7 UNDEFINED */
	function ifdSize(entries) { var s = 2 + entries.length * 12 + 4; entries.forEach(function (e) { var n = valBytes(e).length; if (n > 4) s += n + (n & 1); }); return s; }
	function valBytes(e) {
		var t = e[1], v = e[2], out = [], i;
		if (t === 2 || t === 1 || t === 7) return v.slice();
		for (i = 0; i < v.length; i++) {
			if (t === 3) out.push((v[i] >> 8) & 255, v[i] & 255);
			else if (t === 4) out.push((v[i] >>> 24) & 255, (v[i] >> 16) & 255, (v[i] >> 8) & 255, v[i] & 255);
			else if (t === 5) { var a = v[i][0] >>> 0, b = v[i][1] >>> 0; out.push((a >>> 24) & 255, (a >> 16) & 255, (a >> 8) & 255, a & 255, (b >>> 24) & 255, (b >> 16) & 255, (b >> 8) & 255, b & 255); }
		}
		return out;
	}
	function count(e) { var t = e[1]; if (t === 1 || t === 2 || t === 7) return e[2].length; return e[2].length; }
	function writeIFD(buf, at, entries, next) {
		entries.sort(function (a, b) { return a[0] - b[0]; });
		var p = at, extra = at + 2 + entries.length * 12 + 4;
		function u16(x) { buf[p++] = (x >> 8) & 255; buf[p++] = x & 255; }
		function u32(x) { buf[p++] = (x >>> 24) & 255; buf[p++] = (x >> 16) & 255; buf[p++] = (x >> 8) & 255; buf[p++] = x & 255; }
		u16(entries.length);
		entries.forEach(function (e) {
			var b = valBytes(e); u16(e[0]); u16(e[1]); u32(count(e));
			if (b.length <= 4) { for (var i = 0; i < 4; i++) buf[p++] = b[i] || 0; }
			else { u32(extra); for (var j = 0; j < b.length; j++) buf[extra + j] = b[j]; extra += b.length + (b.length & 1); }
		});
		u32(next || 0);
		return extra;
	}
	/* m = {lat, lon, alt, acc, heading, headingRef 'T'|'M', speed, date (Date), tz, desc, comment, make, model, software, artist, copyright, w, h}
	 * -> Uint8Array of the TIFF body (after "Exif\0\0") */
	function exifTiff(m) {
		var ifd0 = [], exif = [], gps = [];
		if (m.desc) ifd0.push([0x010E, 2, asciiBytes(m.desc.slice(0, 1800))]);
		ifd0.push([0x010F, 2, asciiBytes(m.make || 'MES')]);
		ifd0.push([0x0110, 2, asciiBytes(m.model || 'MES GPS Camera')]);
		ifd0.push([0x0112, 3, [1]]);
		ifd0.push([0x0131, 2, asciiBytes(m.software || 'mes.fm/gps-camera')]);
		var dt = m.date ? exifDate(m.date, m.tz) : null;
		if (dt) ifd0.push([0x0132, 2, asciiBytes(dt.s)]);
		if (m.artist) ifd0.push([0x013B, 2, asciiBytes(m.artist.slice(0, 200))]);
		if (m.copyright) ifd0.push([0x8298, 2, asciiBytes(m.copyright.slice(0, 200))]);
		exif.push([0x9000, 7, [48, 50, 51, 50]]);
		if (dt) { exif.push([0x9003, 2, asciiBytes(dt.s)]); exif.push([0x9004, 2, asciiBytes(dt.s)]); exif.push([0x9010, 2, asciiBytes(dt.off)]); exif.push([0x9011, 2, asciiBytes(dt.off)]); }
		if (m.comment) { var cm = m.comment.slice(0, 900); exif.push([0x9286, 7, /[^\x00-\x7f]/.test(cm) ? [85, 78, 73, 67, 79, 68, 69, 0].concat(ucs2(cm)) : [65, 83, 67, 73, 73, 0, 0, 0].concat(asciiBytes(cm).slice(0, -1))]); }
		if (m.w) exif.push([0xA002, 4, [m.w]]); if (m.h) exif.push([0xA003, 4, [m.h]]);
		var hasGps = m.lat != null && m.lon != null && isFinite(m.lat) && isFinite(m.lon);
		if (hasGps) {
			var la = dmsParts(m.lat, 4), lo = dmsParts(m.lon, 4);
			gps.push([0, 1, [2, 3, 0, 0]]);
			gps.push([1, 2, asciiBytes(m.lat < 0 ? 'S' : 'N')]); gps.push([2, 5, [[la.d, 1], [la.m, 1], rat(la.s, 10000)]]);
			gps.push([3, 2, asciiBytes(m.lon < 0 ? 'W' : 'E')]); gps.push([4, 5, [[lo.d, 1], [lo.m, 1], rat(lo.s, 10000)]]);
			if (m.alt != null && isFinite(m.alt)) { gps.push([5, 1, [m.alt < 0 ? 1 : 0]]); gps.push([6, 5, [rat(m.alt, 100)]]); }
			if (m.date) { var u = m.date; gps.push([7, 5, [[u.getUTCHours(), 1], [u.getUTCMinutes(), 1], rat(u.getUTCSeconds() + u.getUTCMilliseconds() / 1000, 1000)]]); gps.push([0x1D, 2, asciiBytes(u.getUTCFullYear() + ':' + pad(u.getUTCMonth() + 1, 2) + ':' + pad(u.getUTCDate(), 2))]); }
			if (m.speed != null && isFinite(m.speed)) { gps.push([0x0C, 2, asciiBytes('K')]); gps.push([0x0D, 5, [rat(m.speed * 3.6, 100)]]); }
			if (m.heading != null && isFinite(m.heading)) { gps.push([0x10, 2, asciiBytes(m.headingRef === 'T' ? 'T' : 'M')]); gps.push([0x11, 5, [rat(((m.heading % 360) + 360) % 360, 100)]]); }
			gps.push([0x12, 2, asciiBytes('WGS-84')]);
			if (m.acc != null && isFinite(m.acc)) gps.push([0x1F, 5, [rat(m.acc, 100)]]);
		}
		ifd0.push([0x8769, 4, [0]]); if (hasGps) ifd0.push([0x8825, 4, [0]]);
		var o0 = 8, oE = o0 + ifdSize(ifd0), oG = oE + ifdSize(exif), total = oG + (hasGps ? ifdSize(gps) : 0);
		ifd0.forEach(function (e) { if (e[0] === 0x8769) e[2] = [oE]; if (e[0] === 0x8825) e[2] = [oG]; });
		var buf = new Uint8Array(total);
		buf[0] = 0x4D; buf[1] = 0x4D; buf[2] = 0; buf[3] = 42; buf[4] = 0; buf[5] = 0; buf[6] = 0; buf[7] = 8;
		writeIFD(buf, o0, ifd0, 0); writeIFD(buf, oE, exif, 0); if (hasGps) writeIFD(buf, oG, gps, 0);
		return buf;
	}
	function ucs2(s) { var out = []; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); out.push((c >> 8) & 255, c & 255); } return out; }
	/* put an Exif APP1 into a JPEG: drops any old Exif APP1 and the JFIF APP0, keeps everything else */
	function jpegWithExif(jpeg, m) {
		var u8 = jpeg instanceof Uint8Array ? jpeg : new Uint8Array(jpeg);
		if (u8[0] !== 0xFF || u8[1] !== 0xD8) throw new Error('not a JPEG');
		var tiff = exifTiff(m), len = tiff.length + 8;
		if (len > 65533) throw new Error('Exif too big');
		var keep = [], i = 2;
		while (i + 4 <= u8.length && u8[i] === 0xFF) {
			var mk = u8[i + 1]; if (mk === 0xDA || mk === 0xD9) break;
			if (mk === 0xFF) { i++; continue; }
			var L = (u8[i + 2] << 8) | u8[i + 3];
			var isExif = mk === 0xE1 && u8[i + 4] === 0x45 && u8[i + 5] === 0x78 && u8[i + 6] === 0x69 && u8[i + 7] === 0x66;
			var isJfif = mk === 0xE0 && u8[i + 4] === 0x4A && u8[i + 5] === 0x46;
			if (!isExif && !isJfif) keep.push(u8.subarray(i, i + 2 + L));
			i += 2 + L;
		}
		var rest = u8.subarray(i), head = new Uint8Array(4 + 6 + tiff.length);
		head[0] = 0xFF; head[1] = 0xE1; head[2] = (len >> 8) & 255; head[3] = len & 255;
		head.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4); head.set(tiff, 10);
		var size = 2 + head.length + rest.length; keep.forEach(function (k) { size += k.length; });
		var out = new Uint8Array(size), p = 0; out[p++] = 0xFF; out[p++] = 0xD8; out.set(head, p); p += head.length;
		keep.forEach(function (k) { out.set(k, p); p += k.length; }); out.set(rest, p);
		return out;
	}

	/* ---------- exports of the points ---------- */
	function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
	function csvCell(s) { s = String(s == null ? '' : s); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
	/* items: [{name, lat, lon, alt, acc, heading, t (ms), address, project, note}] */
	function toCSV(items) {
		var head = ['file', 'latitude', 'longitude', 'altitude_m', 'accuracy_m', 'heading_deg', 'time_utc', 'address', 'project', 'note'];
		return head.join(',') + '\n' + items.map(function (x) {
			return [x.name, x.lat == null ? '' : fix(x.lat, 7), x.lon == null ? '' : fix(x.lon, 7), x.alt == null ? '' : fix(x.alt, 1), x.acc == null ? '' : fix(x.acc, 1), x.heading == null ? '' : Math.round(x.heading),
				x.t ? new Date(x.t).toISOString() : '', x.address, x.project, x.note].map(csvCell).join(',');
		}).join('\n') + '\n';
	}
	function toGPX(items, name) {
		return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="MES GPS Camera (mes.fm/gps-camera)" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>' + esc(name || 'MES GPS Camera') + '</name></metadata>\n' +
			items.filter(function (x) { return x.lat != null; }).map(function (x) {
				return '<wpt lat="' + fix(x.lat, 7) + '" lon="' + fix(x.lon, 7) + '">' + (x.alt != null ? '<ele>' + fix(x.alt, 1) + '</ele>' : '') + (x.t ? '<time>' + new Date(x.t).toISOString() + '</time>' : '') +
					'<name>' + esc(x.name) + '</name>' + (x.note || x.address ? '<desc>' + esc([x.note, x.address].filter(Boolean).join(' | ')) + '</desc>' : '') + '</wpt>';
			}).join('\n') + '\n</gpx>\n';
	}
	function toKML(items, name) {
		return '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' + esc(name || 'MES GPS Camera') + '</name>\n' +
			items.filter(function (x) { return x.lat != null; }).map(function (x) {
				return '<Placemark><name>' + esc(x.name) + '</name>' + (x.t ? '<TimeStamp><when>' + new Date(x.t).toISOString() + '</when></TimeStamp>' : '') +
					'<description>' + esc([x.project, x.note, x.address].filter(Boolean).join(' | ')) + '</description><Point><coordinates>' + fix(x.lon, 7) + ',' + fix(x.lat, 7) + (x.alt != null ? ',' + fix(x.alt, 1) : '') + '</coordinates></Point></Placemark>';
			}).join('\n') + '\n</Document></kml>\n';
	}
	/* file name for a photo: {project}_{date}_{time} */
	function fileName(o, date, n, tz) {
		var p = zoneParts(date || new Date(), tz), base = (o.prefix || 'GPS') + '_' + p.y + pad(p.mo, 2) + pad(p.d, 2) + '_' + pad(p.h, 2) + pad(p.mi, 2) + pad(p.s, 2);
		if (o.project) base = String(o.project).replace(/[\\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, '-').slice(0, 40) + '_' + base;
		return base + (n ? '_' + n : '') + '.jpg';
	}

	/* ---------- map helpers ---------- */
	function zoomFor(acc) { if (acc == null) return 16; return acc > 2000 ? 12 : acc > 500 ? 14 : acc > 100 ? 15 : 17; }

	return {
		FORMATS: FORMATS, TEMPLATES: TEMPLATES, FIELDS: FIELDS, DATEF: DATEF, fix: fix, dmsParts: dmsParts, fmtCoords: fmtCoords, fmtDMS1: fmtDMS1, fmtDDM1: fmtDDM1,
		toUTM: toUTM, utmZone: utmZone, fmtUTM: fmtUTM, toMGRS: toMGRS, plusCode: plusCode, parseCoords: parseCoords, dist: dist, cardinal: cardinal, headingFrom: headingFrom,
		smoothHeading: smoothHeading, fmtAlt: fmtAlt, fmtAcc: fmtAcc, fmtSpeed: fmtSpeed, zoneParts: zoneParts, offStr: offStr, fmtDate: fmtDate, exifDate: exifDate, parseExifDate: parseExifDate,
		flag: flag, fromPhoton: fromPhoton, fromBDC: fromBDC, stampRows: stampRows, wrap: wrap, exifTiff: exifTiff, jpegWithExif: jpegWithExif,
		toCSV: toCSV, toGPX: toGPX, toKML: toKML, fileName: fileName, zoomFor: zoomFor
	};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MESGeoCam;
