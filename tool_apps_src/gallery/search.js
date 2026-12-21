/* MES Gallery: the search box in plain words (pure, node-tested in gallery-tests.js). Exposed as MESGallerySearch.
   parse("beach photos last summer in Vancouver 4+ stars -screenshots", opt) -> {els: [...], text, phrases}: every part it understood is an element with
   a label (shown as a chip under the box) and where it stands in the text (so the chip's x can take it out again); words left over are looked for in names,
   folders, tags, places and cameras, and (when the AI search is on) in what the picture shows. match(item, parsed, ctx) says whether one file fits.
   All parts must fit; "or" between two parts means either; "-", "not", "no", "without" in front leaves out. */
var MESGallerySearch = (function () {
	'use strict';
	var MON = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
	var MSH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	var DAYN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
	var NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, couple: 2, few: 3 };
	var FILL = {}; 'a an the my our me i we of in on at from by with to and all any some show find see get give please taken took made shot was were is are that which this these those for file files photo photos picture pictures pic pics image images video videos where when during it'.split(' ').forEach(function (w) { FILL[w] = 1; });
	/* same length in and out, so positions in the folded text are positions in what was typed */
	function fold(s) {
		s = String(s || ''); var o = '';
		for (var i = 0; i < s.length; i++) { var c = s[i].toLowerCase(), d = c; try { d = c.normalize('NFD')[0]; } catch (e) {} o += d === '\u2019' ? "'" : d === '\u201c' || d === '\u201d' ? '"' : d === '\u2013' || d === '\u2014' ? '-' : (d && d.length === 1 ? d : c[0]); }
		return o;
	}
	function day(y, m, d) { return new Date(y, m, d).getTime(); }
	function pad(n) { return (n < 10 ? '0' : '') + n; }
	function easter(y) { var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), x = h + l - 7 * m + 114; return [Math.floor(x / 31) - 1, x % 31 + 1]; }
	function nth(y, m, wd, n) { var f = new Date(y, m, 1).getDay(); return 1 + (wd - f + 7) % 7 + (n - 1) * 7; }
	/* holidays: year -> [from, to) */
	var HOL = {
		'christmas eve': function (y) { return [day(y, 11, 24), day(y, 11, 25)]; },
		'christmas': function (y) { return [day(y, 11, 24), day(y, 11, 27)]; },
		"new year's eve": function (y) { return [day(y, 11, 31), day(y + 1, 0, 1)]; },
		"new year's": function (y) { return [day(y - 1, 11, 31), day(y, 0, 2)]; },
		"valentine's day": function (y) { return [day(y, 1, 14), day(y, 1, 15)]; },
		'halloween': function (y) { return [day(y, 9, 31), day(y, 10, 1)]; },
		'canada day': function (y) { return [day(y, 6, 1), day(y, 6, 2)]; },
		'independence day': function (y) { return [day(y, 6, 4), day(y, 6, 5)]; },
		'easter': function (y) { var e = easter(y); return [day(y, e[0], e[1] - 2), day(y, e[0], e[1] + 2)]; },
		'thanksgiving': function (y, o) { var d = o && o.ca ? [9, nth(y, 9, 1, 2)] : [10, nth(y, 10, 4, 4)]; return [day(y, d[0], d[1] - (o && o.ca ? 2 : 0)), day(y, d[0], d[1] + (o && o.ca ? 1 : 4))]; }
	};
	var HOLRE = "christmas eve|christmas|xmas|new years? eve|new year's eve|new year's day|new years? day|new year's|new years|valentine'?s? day|valentines|halloween|canada day|independence day|4th of july|easter|thanksgiving";
	function holKey(s) { if (/eve$/.test(s) && /new/.test(s)) return "new year's eve"; if (/^new/.test(s)) return "new year's"; if (/^val/.test(s)) return "valentine's day"; if (s === 'xmas') return 'christmas'; if (/^4th/.test(s)) return 'independence day'; return s; }
	var MRE = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?', MFULL = 'january|february|march|april|may|june|july|august|september|october|november|december';
	var SEA = 'spring|summer|autumn|fall|winter', YR = '(?:19|20)\\d\\d', UN = 'days?|weeks?|months?|years?', NRE = '\\d{1,3}|an?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|a couple(?: of)?|a few|few', WD = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday';
	var DX = [
		YR + '[-/.]\\d{1,2}[-/.]\\d{1,2}', YR + '-(?:0\\d|1[0-2])(?!\\d)', '\\d{1,2}/\\d{1,2}/(?:' + YR + '|\\d\\d)',
		'(?:' + MRE + ')\\.? \\d{1,2}(?:st|nd|rd|th)?(?:,? ' + YR + ')?(?!\\d)', '\\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:' + MRE + ')\\.?(?:,? ' + YR + ')?', '(?:' + MRE + ')\\.?,? ' + YR,
		'(?:' + SEA + ')(?: of)? ' + YR + '(?:[-/]\\d{2,4})?', '(?:' + HOLRE + ')(?: of)? ' + YR, YR + ' (?:' + HOLRE + '|' + SEA + ')',
		'(?:the )?(?:last|past|previous) (?:' + NRE + ') (?:' + UN + ')', '(?:' + NRE + ') (?:' + UN + ') ago',
		'(?:last|past|previous|this) (?:weekend|week|month|year|' + SEA + '|' + HOLRE + '|' + WD + '|' + MFULL + ')', 'the day before yesterday', 'yesterday', 'today', 'tonight',
		'(?:early|late|mid)[- ]?' + YR, '(?:the )?(?:(?:19|20)\\d0|[0-9]0)\'?s', YR
	].join('|');
	function numOf(s) { s = s.replace(/^a (couple|few).*/, '$1'); return NUM[s] || +s || 1; }
	function mon(s) { return MSH.map(function (x) { return x.toLowerCase(); }).indexOf(s.slice(0, 3)); }
	function yy(s) { s = +s; return s < 100 ? (s < 60 ? 2000 + s : 1900 + s) : s; }
	function okDay(y, m, d) { var x = new Date(y, m, d); return m >= 0 && m < 12 && x.getMonth() === m && x.getDate() === d; }
	function season(name, y, south) {   // [from, to) of the season that starts in year y
		var i = { spring: 0, summer: 1, autumn: 2, fall: 2, winter: 3 }[name], m = [2, 5, 8, 11][(i + (south ? 2 : 0)) % 4];
		return [day(y, m, 1), day(y, m + 3, 1), m];
	}
	/* one date expression (the whole string) -> {a, b} in ms, b not included; or {pa: true, ...} when it comes back every year; null = not a date */
	function dateExpr(s, o) {
		var now = o.now, N = new Date(now), Y = N.getFullYear(), M = N.getMonth(), D = N.getDate(), m, t0 = day(Y, M, D), r, k, i;
		s = s.trim().replace(/^the (?!day)/, '').replace(/\s+/g, ' ');
		if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s))) return okDay(+m[1], m[2] - 1, +m[3]) ? { a: day(+m[1], m[2] - 1, +m[3]), b: day(+m[1], m[2] - 1, +m[3] + 1) } : null;
		if ((m = /^(\d{4})-(\d\d)$/.exec(s))) return { a: day(+m[1], m[2] - 1, 1), b: day(+m[1], +m[2], 1) };
		if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s))) {
			var p = +m[1], q = +m[2], y3 = yy(m[3]), dm = o.dmy ? p <= 31 && q <= 12 : p > 12, mo = dm ? q - 1 : p - 1, dd = dm ? p : q;
			return okDay(y3, mo, dd) ? { a: day(y3, mo, dd), b: day(y3, mo, dd + 1) } : null;
		}
		if ((m = new RegExp('^(' + MRE + ')\\.? (\\d{1,2})(?:st|nd|rd|th)?(?:,? (' + YR + '))?$').exec(s)) || (m = new RegExp('^(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(' + MRE + ')\\.?(?:,? (' + YR + '))?$').exec(s))) {
			var ms = /^\d/.test(m[1]) ? [mon(m[2]), +m[1]] : [mon(m[1]), +m[2]]; if (!okDay(2024, ms[0], ms[1])) return null;
			return m[3] ? (okDay(+m[3], ms[0], ms[1]) ? { a: day(+m[3], ms[0], ms[1]), b: day(+m[3], ms[0], ms[1] + 1) } : null) : { every: function (y) { return [day(y, ms[0], ms[1]), day(y, ms[0], ms[1] + 1)]; }, m: ms[0], lab: MSH[ms[0]] + ' ' + ms[1] + ', any year' };
		}
		if ((m = new RegExp('^(' + MRE + ')\\.?,? (' + YR + ')$').exec(s))) return { a: day(+m[2], mon(m[1]), 1), b: day(+m[2], mon(m[1]) + 1, 1) };
		if ((m = new RegExp('^(' + MRE + ')$').exec(s))) return { every: function (y) { return [day(y, mon(m[1]), 1), day(y, mon(m[1]) + 1, 1)]; }, m: mon(m[1]), lab: cap(MON[mon(m[1])]) + ', any year' };
		if ((m = new RegExp('^(' + YR + ') (.+)$').exec(s))) { s = m[2] + ' ' + m[1]; }
		if ((m = new RegExp('^(' + SEA + ')(?: of)? (' + YR + ')(?:[-/](\\d{2,4}))?$').exec(s))) {
			r = season(m[1], +m[2], o.south); if (r[2] === 11 && !m[3]) return { multi: [[day(+m[2], 0, 1), day(+m[2], 2, 1)], [day(+m[2], 11, 1), day(+m[2] + 1, 0, 1)]], a: day(+m[2], 0, 1), b: day(+m[2] + 1, 0, 1), lab: cap(m[1]) + ' ' + m[2] + ': Jan, Feb and Dec ' + m[2] };
			return { a: r[0], b: r[1] };
		}
		if ((m = new RegExp('^(' + SEA + ')$').exec(s))) { k = m[1]; return { every: function (y) { return season(k, y, o.south); }, m: season(k, 2024, o.south)[2], lab: cap(k) + ', any year' }; }
		if ((m = new RegExp('^(' + HOLRE + ')(?:(?: of)? (' + YR + '))?$').exec(s))) { k = holKey(m[1]); if (m[2]) { r = HOL[k](+m[2], o); return { a: r[0], b: r[1] }; } return { every: function (y) { return HOL[k](y, o); }, m: new Date(HOL[k](2024, o)[0]).getMonth(), lab: cap(k) + ', any year' }; }
		if ((m = new RegExp('^(?:last|past|previous) (' + NRE + ') (' + UN + ')$').exec(s))) { i = numOf(m[1]); var u0 = m[2][0]; return { a: u0 === 'd' ? day(Y, M, D - i) : u0 === 'w' ? day(Y, M, D - 7 * i) : u0 === 'm' ? day(Y, M - i, D) : day(Y - i, M, D), b: day(Y, M, D + 1) }; }
		if ((m = new RegExp('^(' + NRE + ') (' + UN + ') ago$').exec(s))) {
			i = numOf(m[1]); var u1 = m[2][0];
			if (u1 === 'd') return { a: day(Y, M, D - i), b: day(Y, M, D - i + 1) };
			if (u1 === 'w') { var w0 = D - (N.getDay() - o.ws + 7) % 7 - 7 * i; return { a: day(Y, M, w0), b: day(Y, M, w0 + 7) }; }
			if (u1 === 'm') return { a: day(Y, M - i, 1), b: day(Y, M - i + 1, 1) };
			return { a: day(Y - i, 0, 1), b: day(Y - i + 1, 0, 1) };
		}
		if ((m = /^(last|past|previous|this) (.+)$/.exec(s))) {
			var th = m[1] === 'this', w = m[2], back = (N.getDay() - o.ws + 7) % 7;
			if (w === 'week') return m[1] === 'past' ? { a: day(Y, M, D - 7), b: day(Y, M, D + 1) } : { a: day(Y, M, D - back - (th ? 0 : 7)), b: day(Y, M, D - back + (th ? 7 : 0)) };
			if (w === 'month') return m[1] === 'past' ? { a: day(Y, M - 1, D), b: day(Y, M, D + 1) } : { a: day(Y, M - (th ? 0 : 1), 1), b: day(Y, M + (th ? 1 : 0), 1) };
			if (w === 'year') return m[1] === 'past' ? { a: day(Y - 1, M, D), b: day(Y, M, D + 1) } : { a: day(Y - (th ? 0 : 1), 0, 1), b: day(Y + (th ? 1 : 0), 0, 1) };
			if (w === 'weekend') { var sat = D - (N.getDay() + 1) % 7; if (th) { if (N.getDay() !== 6 && N.getDay() !== 0) sat += 7; } else if (N.getDay() === 6 || N.getDay() === 0) sat -= 7; return { a: day(Y, M, sat), b: day(Y, M, sat + 2) }; }
			i = DAYN.indexOf(w); if (i >= 0) { var dd0 = (N.getDay() - i + 7) % 7; if (!th && dd0 === 0) dd0 = 7; return { a: day(Y, M, D - dd0), b: day(Y, M, D - dd0 + 1) }; }
			var gen = new RegExp('^(?:' + SEA + ')$').test(w) ? function (y) { return season(w, y, o.south); } : new RegExp('^(?:' + MFULL + ')$').test(w) ? function (y) { return [day(y, MON.indexOf(w), 1), day(y, MON.indexOf(w) + 1, 1)]; } : new RegExp('^(?:' + HOLRE + ')$').test(w) ? function (y) { return HOL[holKey(w)](y, o); } : null;
			if (!gen) return null;
			if (th) { for (i = Y - 1; i <= Y + 1; i++) { r = gen(i); if (now >= r[0] && now < r[1]) return { a: r[0], b: r[1] }; } r = gen(Y); return { a: r[0], b: r[1] }; }
			for (i = Y + 1; i > Y - 3; i--) { r = gen(i); if (r[1] <= now) return { a: r[0], b: r[1] }; }   // the last one that is over
			return null;
		}
		if (s === 'today' || s === 'tonight') return { a: t0, b: day(Y, M, D + 1) };
		if (s === 'yesterday') return { a: day(Y, M, D - 1), b: t0 };
		if (s === 'the day before yesterday' || s === 'day before yesterday') return { a: day(Y, M, D - 2), b: day(Y, M, D - 1) };
		if ((m = new RegExp('^(early|late|mid)[- ]?(' + YR + ')$').exec(s))) { i = { early: 0, mid: 4, late: 8 }[m[1]]; return { a: day(+m[2], i, 1), b: day(+m[2], i + 4, 1) }; }
		if ((m = /^((?:19|20)\d0|\d0)'?s$/.exec(s))) { i = m[1].length === 4 ? +m[1] : +m[1] < 30 ? 2000 + +m[1] : 1900 + +m[1]; return { a: day(i, 0, 1), b: day(i + 10, 0, 1) }; }
		if (new RegExp('^' + YR + '$').test(s)) return { a: day(+s, 0, 1), b: day(+s + 1, 0, 1), year: true };
		return null;
	}
	function cap(s) { return s.replace(/(^| )([a-z])/g, function (x, a, b) { return a + b.toUpperCase(); }); }
	function fmtRange(a, b) {
		var A = new Date(a), B = new Date(b - 1), ay = A.getFullYear(), by = B.getFullYear(), whole = A.getDate() === 1 && new Date(b).getDate() === 1 && A.getHours() === 0;
		if (whole && A.getMonth() === 0 && new Date(b).getMonth() === 0) return ay === by ? '' + ay : ay + '\u2013' + by;
		if (whole) return ay === by && A.getMonth() === B.getMonth() ? MSH[A.getMonth()] + ' ' + ay : MSH[A.getMonth()] + (ay === by ? '' : ' ' + ay) + ' \u2013 ' + MSH[B.getMonth()] + ' ' + by;
		if (ay === by && A.getMonth() === B.getMonth() && A.getDate() === B.getDate()) return MSH[A.getMonth()] + ' ' + A.getDate() + ', ' + ay;
		return MSH[A.getMonth()] + ' ' + A.getDate() + (ay === by ? '' : ', ' + ay) + ' \u2013 ' + MSH[B.getMonth()] + ' ' + B.getDate() + ', ' + by;
	}
	function bytesOf(n, u) { u = (u || 'mb')[0]; return n * (u === 'k' ? 1e3 : u === 'g' ? 1e9 : u === 'b' ? 1 : 1e6); }
	function fmtB(n) { return n >= 1e9 ? +(n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? +(n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1e3) + ' KB'; }
	function secs(n, u) { return n * (/^h/.test(u) ? 3600 : /^m/.test(u) ? 60 : 1); }
	function fmtS(s) { return s >= 3600 ? +(s / 3600).toFixed(1) + ' h' : s >= 60 ? +(s / 60).toFixed(1) + ' min' : s + ' s'; }

	var MORE = '(?:over|above|more than|bigger than|larger than|greater than|longer than|at least|min(?:imum)?|>=?)', LESS = '(?:under|below|less than|smaller than|shorter than|at most|up to|max(?:imum)?|<=?)';
	/* words that name a kind of file */
	var KINDW = [
		[/screen ?(?:shots?|captures?|grabs?)/, { t: 'name', re: 'screen ?shot|screen[-_ ]?capture|bildschirmfoto|captura de pantalla|capture d.?.cran|schermafbeelding|snipping|^scr[_-]?\\d', label: 'Screenshots' }],
		[/screen ?recordings?/, { t: 'name', re: 'screen[-_ ]?record|rpreplay', label: 'Screen recordings' }],
		[/selfies?/, { t: 'selfie', label: 'Selfies' }],
		[/panoramas?|panoramic/, { t: 'orient', o: 'pano', label: 'Panoramas' }],
		[/animated gifs?|gifs?/, { t: 'ext', e: ['gif'], label: 'GIFs' }],
		[/whatsapp/, { t: 'name', re: 'whatsapp|[-_]wa\\d{4}', label: 'From WhatsApp' }]
	];

	/* opt: {now, south, ws (first day of the week, 0 = Sunday), dmy, ca, tags: [...], cams: [...], places: [{city, admin, country, cc}], find(name) -> {name, lat, lon} | null, ai} */
	function parse(q, opt) {
		var o = Object.assign({ now: Date.now(), south: false, ws: 0, dmy: false, ca: false, tags: [], cams: [], places: [], find: null }, opt || {});
		q = String(q || '').slice(0, 400);
		var src = q, s = fold(q), els = [];
		/* try a pattern everywhere; make(match) returns the element (or null to leave the text alone). What was used is blanked out so nothing reads it twice. */
		function take(re, make) {
			var rx = new RegExp('(^-?|[\\s,;(]-?)(' + re + ')(?=$|[\\s,;.!?)])', 'g'), m;
			while ((m = rx.exec(s))) {
				var a = m.index + m[1].length, b = a + m[2].length, inner = new RegExp('^(?:' + re + ')$').exec(m[2]), e = inner && make(inner);
				if (!e) { rx.lastIndex = a + 1; continue; }
				add(e, a, b); rx.lastIndex = b;
			}
		}
		function add(e, a, b) {
			var pre = /(^|\s)(-|not |no |without |except(?: for)? |excluding |but not |but no )$/.exec(s.slice(0, a)), a0 = a;
			if (pre) { a0 = pre.index + pre[1].length; e.neg = !e.neg; }
			var lead = /(^|\s)((?:in|on|from|during|of|at|with|taken|shot|made|by|the|around|near|for|using)\s+)+$/.exec(s.slice(0, a0)); if (lead && e.t !== 'text' && !pre) a0 = lead.index + lead[1].length;
			e.a = a0; e.b = b; e.src = src.slice(a0, b); els.push(e);
			s = s.slice(0, a0) + new Array(b - a0 + 1).join('\u0001') + s.slice(b);
		}
		function unq(v) { return v.replace(/^"|"$/g, '').trim(); }
		var V = '"[^"]*"|[^\\s"]+';
		/* key:value and #tag */
		take('(tag|tags|camera|cam|lens|place|city|country|folder|album|name|ext|type|near):(' + V + ')', function (m) {
			var k = m[1], v = unq(m[2]); if (!v) return null;
			if (/^tags?$/.test(k)) return v === 'none' ? { t: 'notag', label: 'No tags' } : { t: 'tag', v: v, label: '\ud83c\udff7 ' + tagName(v, o) };
			if (/^cam|^lens/.test(k)) return { t: 'cam', v: v, label: '\ud83d\udcf7 ' + v };
			if (/^(place|city|country)$/.test(k)) return v === 'none' ? { t: 'gps', has: false, label: 'No location' } : { t: 'place', v: v, label: '\ud83d\udccd ' + cap(v) };
			if (/^(folder|album)$/.test(k)) return { t: 'folder', v: v, label: '\ud83d\udcc1 ' + v };
			if (k === 'name') return { t: 'fname', v: v, label: 'Name: ' + v };
			if (k === 'near') return near(v);
			if (k === 'type' && kindEl(v)) return kindEl(v);
			return { t: 'ext', e: [v.replace(/^\./, '')], label: '.' + v.replace(/^\./, '') };
		});
		take('"([^"]+)"', function (m) { return { t: 'text', words: [m[1].trim()], exact: true, label: '\u201c' + m[1].trim() + '\u201d' }; });
		take('#([^\\s#,]+)', function (m) { return { t: 'tag', v: m[1], label: '\ud83c\udff7 ' + tagName(m[1], o) }; });
		take('tagged(?: (?:as|with))? ([^\\s,]+)', function (m) { return { t: 'tag', v: m[1], label: '\ud83c\udff7 ' + tagName(m[1], o) }; });
		take('untagged|(?:without|with no|no) tags?', function () { return { t: 'notag', label: 'No tags' }; });
		take('\\.([a-z0-9]{2,5})(?: files?)?|(heic|heif|jpe?g|png|webp|avif|mp4|mov|mkv|webm|avi|mp3|wav|flac|svg|bmp|tiff?) files?', function (m) { var e = m[1] || m[2]; return { t: 'ext', e: e === 'jpg' || e === 'jpeg' ? ['jpg', 'jpeg'] : e === 'tif' || e === 'tiff' ? ['tif', 'tiff'] : [e], label: '.' + e }; });
		/* stars and favourites */
		take('(?:rated |' + MORE + ' )?([1-5]) ?(\\+|or more|and up|plus)? ?(?:stars?|\u2605+)(?: (\\+|or more|and up|or better|plus))?', function (m) {
			var n = +m[1], up = !!(m[2] || m[3] || new RegExp('^' + MORE).test(m[0])); return { t: 'stars', min: n, max: up ? 5 : n, label: '\u2605'.repeat(n) + (up && n < 5 ? ' or more' : '') };
		});
		take('\u2605{1,5}', function (m) { return { t: 'stars', min: m[0].length, max: 5, label: m[0] + ' or more' }; });
		take('unrated|(?:no|without) stars?', function () { return { t: 'stars', min: 0, max: 0, label: 'No stars' }; });
		take('starred|rated', function () { return { t: 'stars', min: 1, max: 5, label: 'Any stars' }; });
		take("(?:my )?favou?rites?|(?:i )?(?:liked|loved)|\u2665|\u2764\ufe0f?", function () { return { t: 'fav', label: '\u2665 Favourites' }; });
		/* length, size, resolution (numbers first, before years) */
		var TU = '(seconds?|secs?|s|minutes?|mins?|hours?|hrs?)', N = '(\\d+(?:\\.\\d+)?)';
		take('(' + MORE + '|' + LESS + ') ?' + N + ' ?' + TU + '(?: long)?', function (m) { return lim('dur', m[1], secs(+m[2], m[3]), fmtS); });
		take('(' + MORE + '|' + LESS + ') (?:an?|one) (minute|hour)(?: long)?', function (m) { return lim('dur', m[1], secs(1, m[2]), fmtS); });
		take('(' + MORE + '|' + LESS + ') ?' + N + ' ?(kb|mb|gb|megabytes?|gigabytes?|kilobytes?)', function (m) { return lim('size', m[1], bytesOf(+m[2], m[3]), fmtB); });
		take('(' + MORE + '|' + LESS + ') ?' + N + ' ?(?:mp|megapixels?)', function (m) { return lim('mp', m[1], +m[2], function (n) { return n + ' MP'; }); });
		take(N + ' ?(?:mp|megapixels?)\\+?', function (m) { return /\+$/.test(m[0]) ? { t: 'mp', min: +m[1], label: '\u2265 ' + m[1] + ' MP' } : { t: 'mp', min: +m[1] - 0.6, max: +m[1] + 0.9, label: m[1] + ' MP' }; });
		take('(\\d{2,5}) ?[x\u00d7] ?(\\d{2,5})', function (m) { return { t: 'dims', w: +m[1], h: +m[2], label: m[1] + ' \u00d7 ' + m[2] }; });
		take('8k|4k|uhd|1440p|1080p|720p|480p|full hd', function (m) { var p = { '8k': 4320, '4k': 2160, uhd: 2160, '1440p': 1440, '1080p': 1080, 'full hd': 1080, '720p': 720, '480p': 480 }[m[0]]; return { t: 'short', min: p * 0.97, max: /p$|hd$/.test(m[0]) && m[0] !== 'uhd' ? p * 1.03 : 1e9, label: m[0] === 'full hd' ? '1080p' : m[0] }; });
		take('(?:big|large|huge) files?', function () { return { t: 'size', min: 2e7, label: 'Over 20 MB' }; });
		take('(?:small|tiny) files?', function () { return { t: 'size', max: 5e5, label: 'Under 500 KB' }; });
		take('long (?:videos?|clips?|movies?)', function () { return { t: 'dur', min: 300, label: 'Longer than 5 min' }; });
		take('short (?:videos?|clips?)', function () { return { t: 'dur', max: 30, min: 0.01, label: 'Shorter than 30 s' }; });
		take('high[- ]res(?:olution)?', function () { return { t: 'mp', min: 8, label: 'High resolution (8 MP or more)' }; });
		take('low[- ]res(?:olution)?', function () { return { t: 'mp', max: 1, min: 0.001, label: 'Low resolution (under 1 MP)' }; });
		/* dates: ranges, before / after, single */
		function d1(x, ya) { var r = dateExpr(x, o); if (r && r.every && ya) { var e = r.every(ya); return { a: e[0], b: e[1] }; } return r; }
		var D1 = '(' + DX + '|' + MFULL + '|' + SEA + ')', D0 = '(' + DX + '|' + MRE + '|\\d{1,2})';
		take('(?:from |between )' + D0 + '(?: to | until | till | through | and | ?- ?)' + D1 + '|' + D0 + '(?: to | until | through | ?- ?)' + D1, function (m) {
			var x = m[1] || m[3], y = m[2] || m[4], B = d1(y), A, md;
			if (!B) return null;
			if (/^\d{1,2}$/.test(x)) { if (!(md = new RegExp('^(?:(' + MRE + ')\\.? )?(\\d{1,2})').exec(y)) || !B.a || B.b - B.a > 9e7) return null; var bd = new Date(B.a); A = { a: day(bd.getFullYear(), bd.getMonth(), +x) }; }
			else A = d1(x);
			if (!A) return null;
			if (A.every && B.every) { var from = A.m, to = B.m; if (from == null) return null; return { t: 'months', from: from, to: to, label: MSH[from] + ' \u2013 ' + MSH[to] + ', any year' }; }
			if (A.every) { var r = A.every(new Date(B.b - 1).getFullYear()); if (r[0] > B.b) r = A.every(new Date(B.b - 1).getFullYear() - 1); A = { a: r[0], b: r[1] }; }
			if (B.every) { var r2 = B.every(new Date(A.a).getFullYear()); if (r2[1] < A.a) r2 = B.every(new Date(A.a).getFullYear() + 1); B = { a: r2[0], b: r2[1] }; }
			var lo = Math.min(A.a, B.a), hi = Math.max(A.b || A.a, B.b); return { t: 'date', from: lo, to: hi, label: fmtRange(lo, hi) };
		});
		take('(before|until|till|up to|older than|earlier than|prior to|after|since|newer than|later than|from) ' + D1 + '( on(?:wards?)?| onwards?)?', function (m) {
			if (m[1] === 'from' && !m[3]) return null;
			var r = d1(m[2]); if (!r) return null;
			if (/^(older|newer) than/.test(m[1])) { var ag = new RegExp('^(' + NRE + ') (' + UN + ')').exec(m[2]); if (ag) return null; }
			if (r.every) { var y = new Date(o.now).getFullYear(), e = r.every(y); if (e[0] > o.now) e = r.every(y - 1); r = { a: e[0], b: e[1] }; }
			if (/^(before|older|earlier|prior)/.test(m[1])) return { t: 'date', to: r.a, label: 'Before ' + fmtRange(r.a, r.b) };
			if (/^(until|till|up)/.test(m[1])) return { t: 'date', to: r.b, label: 'Until ' + fmtRange(r.a, r.b) };
			if (/^(since|from)/.test(m[1])) return { t: 'date', from: r.a, label: 'Since ' + fmtRange(r.a, r.b) };
			return { t: 'date', from: r.b, label: 'After ' + fmtRange(r.a, r.b) };
		});
		take('(older|newer) than (' + NRE + ') (' + UN + ')(?: old)?', function (m) { var r = dateExpr('last ' + m[2] + ' ' + m[3], o); return r && (m[1] === 'older' ? { t: 'date', to: r.a, label: 'Before ' + fmtRange(r.a, r.a + 1) } : { t: 'date', from: r.a, label: 'Since ' + fmtRange(r.a, r.a + 1) }); });
		take('(' + MRE + ')\\.? (\\d{1,2})(?:st|nd|rd|th)? ?(?:-|to) ?(\\d{1,2})(?:st|nd|rd|th)?,? (' + YR + ')', function (m) { var mo = mon(m[1]); if (!okDay(+m[4], mo, +m[2]) || !okDay(+m[4], mo, +m[3]) || +m[3] < +m[2]) return null; var f = day(+m[4], mo, +m[2]), t = day(+m[4], mo, +m[3] + 1); return { t: 'date', from: f, to: t, label: fmtRange(f, t) }; });
		function single(m) {
			var r = dateExpr(m[0], o); if (!r) return null;
			if (r.every) return { t: 'every', fn: r.every, label: r.lab, alt: m[0] };
			if (r.multi) return { t: 'multi', r: r.multi, label: r.lab };
			return { t: 'date', from: r.a, to: r.b, label: /^\d{4}$/.test(m[0]) ? m[0] : fmtRange(r.a, r.b), alt: r.year ? m[0] : '' };
		}
		take(DX, single);
		take(HOLRE, single);
		take(MFULL + '|' + SEA, single);
		take('(?:in|during) (?:' + MRE + ')', function (m) { return single([m[0].replace(/^\w+ /, '')]); });
		take('(?:on )?(?:' + WD + ')s?', function (m) { var i = DAYN.indexOf(m[0].replace(/^on /, '').replace(/ys$/, 'y')); return { t: 'wday', d: [i], label: cap(DAYN[i]) + 's' }; });
		take('(?:on )?(?:the )?weekends?', function () { return { t: 'wday', d: [0, 6], label: 'Weekends' }; });
		take('(?:in the |at )?(mornings?|afternoons?|evenings?|nights?|noon|midnight)', function (m) { var h = { m: [5, 12], a: [12, 17], e: [17, 22], n: [21, 5] }[m[1][0]]; if (m[1] === 'noon') h = [11, 14]; if (m[1] === 'midnight') h = [23, 2]; if (/^nights?$/.test(m[1]) && !/^at /.test(m[0])) return null; return { t: 'hours', h: h, label: cap(m[1]) }; });
		/* shape and kind */
		take('portraits?|vertical|upright', function () { return { t: 'orient', o: 'port', label: 'Portrait' }; });
		take('landscape|horizontal|sideways', function () { return { t: 'orient', o: 'land', label: 'Landscape' }; });
		take('square', function () { return { t: 'orient', o: 'sq', label: 'Square' }; });
		KINDW.forEach(function (k) { take(k[0].source, function () { return Object.assign({}, k[1]); }); });
		take('(?:with|has|have) (?:a )?(?:gps|locations?)|geotagged', function () { return { t: 'gps', has: true, label: 'With a location' }; });
		take('(?:no|without(?: a)?) (?:gps|locations?)', function () { return { t: 'gps', has: false, label: 'No location' }; });
		take('photos?|pictures?|pics?|images?|videos?|movies?|clips?|sounds?|music|songs?|audio', function (m) { return kindEl(m[0]); });
		function near(v) { var f = o.find && o.find(v); return f ? { t: 'near', lat: f.lat, lon: f.lon, km: 50, label: '\ud83d\udccd Near ' + f.name } : null; }
		take('(?:near|around|close to) ([a-z][a-z\'. -]{2,30}?)', function (m) { return near(m[1]); });
		/* words that are a place, a camera or a tag of this library */
		var vocab = [];
		o.places.forEach(function (p) { if (p.city) vocab.push([fold(p.city), 'place', p.city]); if (p.admin) vocab.push([fold(p.admin), 'place', p.admin]); if (p.country) vocab.push([fold(p.country), 'place', p.country]); if (AB[p.admin]) vocab.push([AB[p.admin], 'place', p.admin]); if (p.cc === 'US') vocab.push(['usa', 'place', p.country]); if (p.cc === 'GB') vocab.push(['uk', 'place', p.country]); });
		o.cams.forEach(function (c) { var f = fold(c); vocab.push([f, 'cam', c]); var br = f.split(' ')[0], rest = f.slice(br.length + 1); if (br.length > 2) vocab.push([br, 'cam', c.split(' ')[0]]); if (rest.length > 2) vocab.push([rest, 'cam', c.slice(br.length + 1)]); if (/iphone|ipad|pixel|galaxy/.test(f)) { var g = /iphone|ipad|pixel|galaxy/.exec(f)[0]; vocab.push([g, 'cam', { iphone: 'iPhone', ipad: 'iPad', pixel: 'Pixel', galaxy: 'Galaxy' }[g]]); } });
		o.tags.forEach(function (t) { vocab.push([fold(t), 'tag', t]); });
		var seen = {}; vocab = vocab.filter(function (v) { var k = v[0] + '|' + v[1]; if (!v[0] || seen[k]) return false; seen[k] = 1; return true; }).sort(function (a, b) { return b[0].length - a[0].length; });
		vocab.forEach(function (v) {
			if (s.indexOf(v[0]) < 0) return;
			take(v[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), function (m) { return { t: v[1], v: v[0], soft: true, alt: v[0], label: (v[1] === 'place' ? '\ud83d\udccd ' : v[1] === 'cam' ? '\ud83d\udcf7 ' : '\ud83c\udff7 ') + v[2] }; });
		});
		/* what is left: runs of words */
		var rx = /[^\s\u0001,;()]+/g, m, runs = [], cur = null;
		while ((m = rx.exec(s))) {
			var w = m[0].replace(/[.!?]+$/, ''), neg = false, a = m.index; if (!w || w === '-' || w === '&' || w === '+') continue;
			if (w === 'or' || w === '|') { cur = null; continue; }
			if (w[0] === '-' && w.length > 1) { neg = true; w = w.slice(1); }
			var before = s.slice(cur ? cur.b : 0, a);
			if (/^(not|no|without|except|excluding)$/.test(w)) { cur = { a: a, b: a + m[0].length, words: [], toks: [], neg: true, open: true }; runs.push(cur); continue; }
			if (cur && !neg && !cur.dash && !/[\u0001,;]/.test(before) && !(cur.neg && cur.words.length && FILL[w])) { cur.b = a + m[0].length; }
			else { cur = { a: a, b: a + m[0].length, words: [], toks: [], neg: neg, dash: neg }; runs.push(cur); }
			cur.toks.push(w); if (!FILL[w]) cur.words.push(w);
		}
		runs.forEach(function (r) {
			if (!r.words.length) return;
			var tk = r.toks.slice(); while (tk.length && FILL[tk[0]]) tk.shift(); while (tk.length && FILL[tk[tk.length - 1]]) tk.pop();
			els.push({ t: 'text', words: r.words, phrase: tk.join(' '), neg: r.neg, a: r.a, b: r.b, src: src.slice(r.a, r.b), label: tk.join(' ') });
		});
		els.sort(function (x, y) { return x.a - y.a; });
		/* "or" (or a slash) between two neighbours joins them; everything else must all fit */
		var groups = [], last = null;
		els.forEach(function (e) { var gap = last ? fold(src.slice(last.b, e.a)).trim() : ''; if (last && /^(or|\||\/|, or)$/.test(gap) && !e.neg && !last.neg) groups[groups.length - 1].push(e); else groups.push([e]); last = e; });
		/* two kinds side by side ("photos and videos") mean either */
		var kinds = groups.filter(function (g) { return g.length === 1 && g[0].t === 'kind' && !g[0].neg; }); if (kinds.length > 1) { groups = groups.filter(function (g) { return kinds.indexOf(g) < 0; }); groups.push(kinds.map(function (g) { return g[0]; })); }
		return { q: q, els: els, groups: groups, phrases: els.filter(function (e) { return e.t === 'text' && !e.exact; }).map(function (e) { return e.phrase; }) };
		function lim(t, w, n, f) { var up = new RegExp('^' + MORE + '$').test(w), e = { t: t, label: (up ? '\u2265 ' : '\u2264 ') + f(n) }; if (up) e.min = n; else { e.max = n; e.min = t === 'size' ? 0 : 0.001; } return e; }
	}
	function kindEl(w) {
		if (/^(photos?|pictures?|pics?|images?)$/.test(w)) return { t: 'kind', k: 'image', label: 'Photos' };
		if (/^(videos?|movies?|clips?)$/.test(w)) return { t: 'kind', k: 'video', label: 'Videos' };
		if (/^(sounds?|music|songs?|audio)$/.test(w)) return { t: 'kind', k: 'audio', label: 'Sounds' };
		return null;
	}
	function tagName(v, o) { for (var i = 0; i < o.tags.length; i++) if (fold(o.tags[i]) === v) return o.tags[i]; return v; }
	var AB = { 'British Columbia': 'bc', 'Alberta': 'ab', 'Ontario': 'ontario', 'Quebec': 'quebec', 'Nova Scotia': 'nova scotia', 'New York': 'ny', 'California': 'california' };

	/* everything the plain words look in: name, folder, tags, place, camera */
	function hay(it, tags) {
		var p = it.place, k = (tags ? tags.join('|') : '') + '|' + (p ? 1 : 0) + '|' + (it.cam || '') + '|' + it.path;
		if (it._hk === k) return it._hay;
		it._hk = k; return (it._hay = fold([it.path || it.name, tags ? tags.join(' ') : '', p ? [p.city, p.admin, p.country].join(' ') : '', it.cam || '', it.desc || ''].join(' \n ')));
	}
	function dateOf(it) { return it.taken || it.named || it.mtime || 0; }
	function num(v, e) { return v > 0 && (e.min == null || v >= e.min) && (e.max == null || v <= e.max); }
	/* ctx: {rate(it) -> {f, r}, tags(it) -> [...], ai(phrase) -> {has(it)} | null} */
	function test(e, it, c) {
		var d, i, r, h;
		switch (e.t) {
			case 'date': d = dateOf(it); r = !!d && (e.from == null || d >= e.from) && (e.to == null || d < e.to); break;
			case 'multi': d = dateOf(it); r = e.r.some(function (x) { return d >= x[0] && d < x[1]; }); break;
			case 'every': d = dateOf(it); r = false; if (d) { i = new Date(d).getFullYear(); [i - 1, i, i + 1].forEach(function (y) { var x = e.fn(y); if (d >= x[0] && d < x[1]) r = true; }); } break;
			case 'months': d = dateOf(it); if (!d) { r = false; break; } i = new Date(d).getMonth(); r = e.from <= e.to ? i >= e.from && i <= e.to : i >= e.from || i <= e.to; break;
			case 'wday': d = dateOf(it); r = !!d && e.d.indexOf(new Date(d).getDay()) >= 0; break;
			case 'hours': d = it.taken || it.named; i = d ? new Date(d).getHours() : -1; r = i >= 0 && (e.h[0] < e.h[1] ? i >= e.h[0] && i < e.h[1] : i >= e.h[0] || i < e.h[1]); break;
			case 'kind': r = it.kind === e.k; break;
			case 'ext': r = e.e.indexOf(it.ext) >= 0; break;
			case 'size': r = (e.min == null || it.size >= e.min) && (e.max == null || it.size <= e.max); break;
			case 'dur': r = it.kind !== 'image' && num(it.dur || 0, e); break;
			case 'mp': r = it.kind === 'image' && num((it.w || 0) * (it.h || 0) / 1e6, e); break;
			case 'dims': r = (it.w === e.w && it.h === e.h) || (it.w === e.h && it.h === e.w); break;
			case 'short': r = num(Math.min(it.w || 0, it.h || 0), e); break;
			case 'orient': h = it.w && it.h ? it.w / it.h : 0; r = !!h && it.kind !== 'audio' && (e.o === 'port' ? h < 0.97 : e.o === 'land' ? h > 1.03 : e.o === 'pano' ? h >= 2.2 || h <= 0.4 : h >= 0.97 && h <= 1.03); break;
			case 'stars': i = (c.rate(it) || {}).r || 0; r = i >= e.min && i <= e.max; break;
			case 'fav': r = !!(c.rate(it) || {}).f; break;
			case 'notag': r = !(c.tags(it) || []).length; break;
			case 'tag': r = (c.tags(it) || []).some(function (t) { return fold(t) === e.v; }); break;
			case 'cam': r = fold(it.cam || '').indexOf(e.v) >= 0; break;
			case 'place': r = !!it.place && [it.place.city, it.place.admin, it.place.country].some(function (p) { return p && fold(p).indexOf(e.v) >= 0; }) || (e.v === 'bc' && !!it.place && it.place.admin === 'British Columbia') || (e.v === 'ab' && !!it.place && it.place.admin === 'Alberta') || (e.v === 'ny' && !!it.place && it.place.admin === 'New York') || (e.v === 'usa' && !!it.place && it.place.cc === 'US') || (e.v === 'uk' && !!it.place && it.place.cc === 'GB'); break;
			case 'near': r = !!it.gps && km(it.gps[0], it.gps[1], e.lat, e.lon) <= e.km; break;
			case 'gps': r = !!it.gps === e.has; break;
			case 'folder': r = fold(it.folder || '').indexOf(e.v) >= 0; break;
			case 'fname': r = fold(it.name).indexOf(e.v) >= 0; break;
			case 'name': r = (!!it.shot && e.label === 'Screenshots') || new RegExp(e.re, 'i').test(it.name) || /screen/.test(e.re) && /(^|\/)screenshots?(\/|$)/i.test(it.folder || ''); break;
			case 'selfie': r = !!it.front || /selfie/i.test(it.path || it.name); break;
			case 'text':
				h = hay(it, c.tags(it)); r = e.words.every(function (w) { return h.indexOf(w) >= 0; });
				if (!r && !e.exact && c.ai) { var set = c.ai(e.phrase); r = !!set && set.has(it); }
				break;
			default: r = true;
		}
		if (!r && e.alt) r = fold(it.path || it.name).indexOf(e.alt) >= 0;
		return e.neg ? !r : r;
	}
	function km(a, b, c, d) { var r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2), h = x * x + Math.cos(a * r) * Math.cos(c * r) * y * y; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); }
	function match(it, p, c) { for (var i = 0; i < p.groups.length; i++) { var g = p.groups[i], ok = false; for (var j = 0; j < g.length && !ok; j++) ok = test(g[j], it, c); if (!ok) return false; } return true; }
	/* the text without one element (its chip's x), with a dangling "or" cleaned up */
	function without(q, e) { return (q.slice(0, e.a) + ' ' + q.slice(e.b)).replace(/\s+/g, ' ').replace(/^\s*(or|and)\s+|\s+(or|and)\s*$/gi, '').replace(/\b(or|and) (or|and)\b/gi, '$1').trim(); }
	/* counts for the Filters panel: {years, cams, places, countries, tags, exts} as [[name, n], ...], most first (years newest first) */
	function facets(items, tagsOf) {
		var F = { years: {}, cams: {}, places: {}, countries: {}, tags: {}, exts: {} };
		function inc(o, k) { if (k) o[k] = (o[k] || 0) + 1; }
		items.forEach(function (it) { var d = dateOf(it); if (d) inc(F.years, new Date(d).getFullYear()); inc(F.cams, it.cam); if (it.place) { inc(F.places, it.place.city || it.place.admin); inc(F.countries, it.place.country); } (tagsOf(it) || []).forEach(function (t) { inc(F.tags, t); }); inc(F.exts, it.ext); });
		var out = {}; Object.keys(F).forEach(function (k) { out[k] = Object.keys(F[k]).map(function (n) { return [n, F[k][n]]; }).sort(function (a, b) { return k === 'years' ? b[0] - a[0] : b[1] - a[1] || (a[0] < b[0] ? -1 : 1); }); });
		return out;
	}
	/* AI scores -> which pictures count as a hit. scores = [[key, cosine]], base = the same pictures against neutral words ("a photo"): what matters is how much
	   better the words fit than nothing in particular, and how far a picture stands out from the rest of the library. */
	function pickHits(scores, opt) {
		var n = scores.length; if (!n) return [];
		opt = opt || {}; var sum = 0, sq = 0; scores.forEach(function (s) { sum += s[1]; sq += s[1] * s[1]; });
		var mean = sum / n, sd = Math.sqrt(Math.max(1e-9, sq / n - mean * mean)), srt = scores.slice().sort(function (a, b) { return b[1] - a[1]; }), top = srt[0][1];
		var floor = opt.floor == null ? 0.01 : opt.floor, cut = Math.max(floor, n >= 12 ? mean + 1.2 * sd : floor, top - (opt.drop == null ? 0.055 : opt.drop));
		return srt.filter(function (s) { return s[1] >= cut; }).slice(0, opt.max || 500);
	}
	function cleanTag(s) { return String(s || '').replace(/[#",;]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); }

	return { parse: parse, match: match, dateExpr: dateExpr, fold: fold, without: without, facets: facets, pickHits: pickHits, fmtRange: fmtRange, cleanTag: cleanTag };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MESGallerySearch;
