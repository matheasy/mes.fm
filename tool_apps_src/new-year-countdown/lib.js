/* MES New Year Countdown -- pure helpers (no DOM). Browser global `NY` (needs the Clock's `CK` and the Calendar's `MESCal`, both through lib_from).
 * node: require('./tool_apps_src/new-year-countdown/lib.js'); tests: node tool_apps_src/new-year-countdown-tests.js */
(function (root) {
	"use strict";
	var CK = root.CK || (typeof require !== "undefined" ? require("../clock/lib.js") : null);
	var CAL = root.MESCal || (typeof require !== "undefined" ? require("../calendar/lib.js") : null);
	var pad = CK.pad, MIN = 60000, HOUR = 3600000, DAY = 86400000;
	// [city, country, IANA zone, latitude, longitude]: at least one place for every time zone people live in
	var CITIES = [
		["Kiritimati", "Kiribati", "Pacific/Kiritimati", 1.9, -157.4], ["Tarawa", "Kiribati", "Pacific/Tarawa", 1.4, 173], ["Nukuʻalofa", "Tonga", "Pacific/Tongatapu", -21.1, -175.2], ["Apia", "Samoa", "Pacific/Apia", -13.8, -171.8],
		["Auckland", "New Zealand", "Pacific/Auckland", -36.8, 174.8], ["Wellington", "New Zealand", "Pacific/Auckland", -41.3, 174.8], ["Chatham Islands", "New Zealand", "Pacific/Chatham", -43.9, -176.5], ["Suva", "Fiji", "Pacific/Fiji", -18.1, 178.4],
		["Sydney", "Australia", "Australia/Sydney", -33.9, 151.2], ["Melbourne", "Australia", "Australia/Melbourne", -37.8, 145], ["Brisbane", "Australia", "Australia/Brisbane", -27.5, 153], ["Adelaide", "Australia", "Australia/Adelaide", -34.9, 138.6],
		["Darwin", "Australia", "Australia/Darwin", -12.5, 130.8], ["Perth", "Australia", "Australia/Perth", -31.95, 115.9], ["Eucla", "Australia", "Australia/Eucla", -31.7, 128.9], ["Lord Howe Island", "Australia", "Australia/Lord_Howe", -31.6, 159.1],
		["Nouméa", "New Caledonia", "Pacific/Noumea", -22.3, 166.4], ["Port Moresby", "Papua New Guinea", "Pacific/Port_Moresby", -9.4, 147.2], ["Guam", "USA", "Pacific/Guam", 13.4, 144.8], ["Vladivostok", "Russia", "Asia/Vladivostok", 43.1, 131.9],
		["Petropavlovsk-Kamchatsky", "Russia", "Asia/Kamchatka", 53, 158.7],
		["Tokyo", "Japan", "Asia/Tokyo", 35.7, 139.7], ["Seoul", "South Korea", "Asia/Seoul", 37.6, 127], ["Beijing", "China", "Asia/Shanghai", 39.9, 116.4], ["Shanghai", "China", "Asia/Shanghai", 31.2, 121.5], ["Hong Kong", "China", "Asia/Hong_Kong", 22.3, 114.2],
		["Taipei", "Taiwan", "Asia/Taipei", 25, 121.6], ["Manila", "Philippines", "Asia/Manila", 14.6, 121], ["Singapore", "Singapore", "Asia/Singapore", 1.35, 103.8], ["Kuala Lumpur", "Malaysia", "Asia/Kuala_Lumpur", 3.1, 101.7],
		["Bangkok", "Thailand", "Asia/Bangkok", 13.8, 100.5], ["Hanoi", "Vietnam", "Asia/Ho_Chi_Minh", 21, 105.8], ["Ho Chi Minh City", "Vietnam", "Asia/Ho_Chi_Minh", 10.8, 106.7], ["Jakarta", "Indonesia", "Asia/Jakarta", -6.2, 106.8], ["Bali", "Indonesia", "Asia/Makassar", -8.7, 115.2],
		["Yangon", "Myanmar", "Asia/Yangon", 16.8, 96.2], ["Dhaka", "Bangladesh", "Asia/Dhaka", 23.8, 90.4], ["Kathmandu", "Nepal", "Asia/Kathmandu", 27.7, 85.3], ["Delhi", "India", "Asia/Kolkata", 28.6, 77.2], ["Mumbai", "India", "Asia/Kolkata", 19.1, 72.9],
		["Colombo", "Sri Lanka", "Asia/Colombo", 6.9, 79.9], ["Karachi", "Pakistan", "Asia/Karachi", 24.9, 67], ["Tashkent", "Uzbekistan", "Asia/Tashkent", 41.3, 69.2], ["Almaty", "Kazakhstan", "Asia/Almaty", 43.2, 76.9], ["Kabul", "Afghanistan", "Asia/Kabul", 34.5, 69.2],
		["Dubai", "United Arab Emirates", "Asia/Dubai", 25.2, 55.3], ["Baku", "Azerbaijan", "Asia/Baku", 40.4, 49.9], ["Tbilisi", "Georgia", "Asia/Tbilisi", 41.7, 44.8], ["Tehran", "Iran", "Asia/Tehran", 35.7, 51.4], ["Moscow", "Russia", "Europe/Moscow", 55.8, 37.6],
		["Istanbul", "Türkiye", "Europe/Istanbul", 41, 29], ["Riyadh", "Saudi Arabia", "Asia/Riyadh", 24.7, 46.7], ["Baghdad", "Iraq", "Asia/Baghdad", 33.3, 44.4], ["Nairobi", "Kenya", "Africa/Nairobi", -1.3, 36.8], ["Addis Ababa", "Ethiopia", "Africa/Addis_Ababa", 9, 38.7],
		["Cairo", "Egypt", "Africa/Cairo", 30, 31.2], ["Jerusalem", "Israel", "Asia/Jerusalem", 31.8, 35.2], ["Beirut", "Lebanon", "Asia/Beirut", 33.9, 35.5], ["Athens", "Greece", "Europe/Athens", 38, 23.7], ["Kyiv", "Ukraine", "Europe/Kyiv", 50.5, 30.5],
		["Helsinki", "Finland", "Europe/Helsinki", 60.2, 24.9], ["Bucharest", "Romania", "Europe/Bucharest", 44.4, 26.1], ["Johannesburg", "South Africa", "Africa/Johannesburg", -26.2, 28], ["Cape Town", "South Africa", "Africa/Johannesburg", -33.9, 18.4],
		["Lagos", "Nigeria", "Africa/Lagos", 6.5, 3.4], ["Algiers", "Algeria", "Africa/Algiers", 36.8, 3.1], ["Paris", "France", "Europe/Paris", 48.9, 2.35], ["Berlin", "Germany", "Europe/Berlin", 52.5, 13.4], ["Rome", "Italy", "Europe/Rome", 41.9, 12.5],
		["Madrid", "Spain", "Europe/Madrid", 40.4, -3.7], ["Amsterdam", "Netherlands", "Europe/Amsterdam", 52.4, 4.9], ["Brussels", "Belgium", "Europe/Brussels", 50.8, 4.4], ["Vienna", "Austria", "Europe/Vienna", 48.2, 16.4], ["Zurich", "Switzerland", "Europe/Zurich", 47.4, 8.5],
		["Stockholm", "Sweden", "Europe/Stockholm", 59.3, 18.1], ["Oslo", "Norway", "Europe/Oslo", 59.9, 10.8], ["Copenhagen", "Denmark", "Europe/Copenhagen", 55.7, 12.6], ["Warsaw", "Poland", "Europe/Warsaw", 52.2, 21], ["Prague", "Czechia", "Europe/Prague", 50.1, 14.4],
		["Budapest", "Hungary", "Europe/Budapest", 47.5, 19], ["London", "United Kingdom", "Europe/London", 51.5, -0.1], ["Edinburgh", "United Kingdom", "Europe/London", 55.95, -3.2], ["Dublin", "Ireland", "Europe/Dublin", 53.3, -6.3], ["Lisbon", "Portugal", "Europe/Lisbon", 38.7, -9.1],
		["Reykjavík", "Iceland", "Atlantic/Reykjavik", 64.1, -21.9], ["Casablanca", "Morocco", "Africa/Casablanca", 33.6, -7.6], ["Accra", "Ghana", "Africa/Accra", 5.6, -0.2], ["Azores", "Portugal", "Atlantic/Azores", 37.7, -25.7], ["Praia", "Cape Verde", "Atlantic/Cape_Verde", 14.9, -23.5],
		["Fernando de Noronha", "Brazil", "America/Noronha", -3.9, -32.4], ["Nuuk", "Greenland", "America/Nuuk", 64.2, -51.7], ["Rio de Janeiro", "Brazil", "America/Sao_Paulo", -22.9, -43.2], ["São Paulo", "Brazil", "America/Sao_Paulo", -23.6, -46.6],
		["Buenos Aires", "Argentina", "America/Argentina/Buenos_Aires", -34.6, -58.4], ["Montevideo", "Uruguay", "America/Montevideo", -34.9, -56.2], ["Santiago", "Chile", "America/Santiago", -33.4, -70.7], ["St. John's", "Canada", "America/St_Johns", 47.6, -52.7],
		["Halifax", "Canada", "America/Halifax", 44.6, -63.6], ["San Juan", "Puerto Rico", "America/Puerto_Rico", 18.5, -66.1], ["Caracas", "Venezuela", "America/Caracas", 10.5, -66.9], ["La Paz", "Bolivia", "America/La_Paz", -16.5, -68.1], ["Manaus", "Brazil", "America/Manaus", -3.1, -60],
		["Havana", "Cuba", "America/Havana", 23.1, -82.4], ["New York", "USA", "America/New_York", 40.7, -74], ["Miami", "USA", "America/New_York", 25.8, -80.2], ["Toronto", "Canada", "America/Toronto", 43.7, -79.4], ["Montréal", "Canada", "America/Toronto", 45.5, -73.6],
		["Winnipeg", "Canada", "America/Winnipeg", 49.9, -97.1], ["Bogotá", "Colombia", "America/Bogota", 4.7, -74.1], ["Lima", "Peru", "America/Lima", -12, -77], ["Kingston", "Jamaica", "America/Jamaica", 18, -76.8],
		["Chicago", "USA", "America/Chicago", 41.9, -87.6], ["Dallas", "USA", "America/Chicago", 32.8, -96.8], ["New Orleans", "USA", "America/Chicago", 30, -90.1], ["Mexico City", "Mexico", "America/Mexico_City", 19.4, -99.1], ["Regina", "Canada", "America/Regina", 50.4, -104.6],
		["Calgary", "Canada", "America/Edmonton", 51, -114.1], ["Edmonton", "Canada", "America/Edmonton", 53.5, -113.5], ["Guatemala City", "Guatemala", "America/Guatemala", 14.6, -90.5], ["Denver", "USA", "America/Denver", 39.7, -105], ["Phoenix", "USA", "America/Phoenix", 33.4, -112.1],
		["Vancouver", "Canada", "America/Vancouver", 49.3, -123.1], ["Victoria", "Canada", "America/Vancouver", 48.4, -123.4], ["Whitehorse", "Canada", "America/Whitehorse", 60.7, -135.1], ["Los Angeles", "USA", "America/Los_Angeles", 34.1, -118.2], ["Las Vegas", "USA", "America/Los_Angeles", 36.2, -115.1],
		["San Francisco", "USA", "America/Los_Angeles", 37.8, -122.4], ["Seattle", "USA", "America/Los_Angeles", 47.6, -122.3], ["Tijuana", "Mexico", "America/Tijuana", 32.5, -117], ["Anchorage", "USA", "America/Anchorage", 61.2, -149.9],
		["Marquesas Islands", "French Polynesia", "Pacific/Marquesas", -8.9, -140.1], ["Papeete", "Tahiti", "Pacific/Tahiti", -17.5, -149.6], ["Honolulu", "Hawaii, USA", "Pacific/Honolulu", 21.3, -157.9], ["Pago Pago", "American Samoa", "Pacific/Pago_Pago", -14.3, -170.7]
	];
	// the moment the clocks of `tz` show y-mo-d h:mi
	function wallToMs(y, mo, d, h, mi, tz) {
		var want = Date.UTC(y, mo - 1, d, h, mi), t = want, i;
		for (i = 0; i < 3; i++) t = want - CK.offsetMin(new Date(t), tz) * MIN;
		return t;
	}
	function newYearMs(y, tz) { return wallToMs(y, 1, 1, 0, 0, tz); }
	// where a place is: the year it is in, how long ago that began, and the next New Year
	function state(tz, now) {
		var y = CK.partsIn(new Date(now), tz).y;
		return { year: y, since: now - newYearMs(y, tz), next: y + 1, ms: newYearMs(y + 1, tz) };
	}
	function split(ms) {
		var s = Math.max(0, Math.ceil(ms / 1000));   // rounded up, so that "0" shows exactly at midnight
		return { d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60, total: s };
	}
	var GC = {};
	// all places grouped by the moment they reach year y: [{ms, off (minutes), cities: [index...]}], first to last
	function groups(y) {
		if (GC[y]) return GC[y];
		var by = {};
		CITIES.forEach(function (c, i) { var ms = newYearMs(y, c[2]); (by[ms] = by[ms] || { ms: ms, off: (Date.UTC(y, 0, 1) - ms) / MIN, cities: [] }).cities.push(i); });
		return (GC[y] = Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return a.ms - b.ms; }));
	}
	// the New Year the world is heading for (or going through): until its last place has had midnight for an hour
	function worldYear(now) { var y = new Date(now).getUTCFullYear(), g = groups(y); return now < g[g.length - 1].ms + HOUR ? y : y + 1; }
	function world(now) {
		var y = worldYear(now), g = groups(y), next = null, last = null, i, done = 0;
		for (i = 0; i < g.length; i++) { if (g[i].ms <= now) { last = g[i]; done += g[i].cities.length; } else if (!next) next = g[i]; }
		return { year: y, groups: g, next: next, last: last, done: done, total: CITIES.length };
	}

	/* ---------- other New Years ---------- */
	function scan(y, cal, test) {   // the day of year y whose month / day in another calendar passes `test`
		var f, i, dt, o; try { f = new Intl.DateTimeFormat("en-u-ca-" + cal + "-nu-latn", { calendar: cal, day: "numeric", month: "long", timeZone: "UTC" }); } catch (e) { return []; }
		var out = [];
		for (i = 0; i < 366; i++) { dt = new Date(Date.UTC(y, 0, 1 + i)); if (dt.getUTCFullYear() !== y) break; o = {}; f.formatToParts(dt).forEach(function (p) { o[p.type] = p.value; }); if (test(o.month, +o.day)) out.push([y, dt.getUTCMonth() + 1, dt.getUTCDate()]); }
		return out;
	}
	function leap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
	function before(d) { var t = new Date(Date.UTC(d[0], d[1] - 1, d[2] - 1)); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; }
	var ANIMAL = ["Rat", "Ox", "Tiger", "Rabbit", "Dragon", "Snake", "Horse", "Goat", "Monkey", "Rooster", "Dog", "Pig"];
	// id, name, greeting, note, days(y) -> [[y, m, d], ...]; `eve` = begins at sunset the evening before (counted to 6 pm); `at(y)` = one moment for the whole world
	var EVENTS = [
		{ id: "ny", name: "New Year's Day", greet: "Happy New Year", note: "Midnight at the start of 1 January, in the place you chose.", days: function (y) { return [[y, 1, 1]]; } },
		{ id: "old", name: "Old New Year (Orthodox)", greet: "Happy Old New Year", note: "1 January of the old Julian calendar. It falls on 14 January until the year 2100.", days: function (y) { return [[y, 1, y > 2100 ? 15 : 14]]; } },
		{ id: "lunar", name: "Lunar New Year (Chinese New Year)", greet: "Happy Lunar New Year", note: "The new moon between 21 January and 20 February, by Beijing time.", days: function (y) { var d = CAL.lunarNewYear(y, 8); return d ? [[y, d.getUTCMonth() + 1, d.getUTCDate()]] : []; }, label: function (y) { return "Year of the " + ANIMAL[((y - 4) % 12 + 12) % 12]; } },
		{ id: "nowruz", name: "Nowruz (Persian New Year)", greet: "Nowruz Mubarak", note: "The exact moment of the March equinox, the same moment everywhere on Earth.", at: function (y) { return CAL.season(y, 0); }, label: function (y) { return "Persian year " + (y - 621); } },
		{ id: "songkran", name: "Songkran (Thai New Year)", greet: "Happy Songkran", note: "13 April, with water festivals until 15 April.", days: function (y) { return [[y, 4, 13]]; } },
		{ id: "islamic", name: "Islamic New Year (Hijri)", greet: "Happy Islamic New Year", note: "Begins at sunset the evening before 1 Muharram, counted here to 6 pm. The real day depends on the moon being seen and can differ by a day.", eve: true, days: function (y) { return scan(y, "islamic-umalqura", function (m, d) { return /^Muharram/.test(m) && d === 1; }); } },
		{ id: "enkutatash", name: "Enkutatash (Ethiopian New Year)", greet: "Melkam Addis Amet", note: "11 September, or 12 September before a leap year.", days: function (y) { return [[y, 9, leap(y + 1) ? 12 : 11]]; }, label: function (y) { return "Ethiopian year " + (y - 7); } },
		{ id: "rosh", name: "Rosh Hashanah (Jewish New Year)", greet: "Shanah Tovah", note: "Begins at sunset the evening before, counted here to 6 pm.", eve: true, days: function (y) { return scan(y, "hebrew", function (m, d) { return m === "Tishri" && d === 1; }); }, label: function (y) { return "Jewish year " + (y + 3761); } }
	];
	function event(id) { return EVENTS.filter(function (e) { return e.id === id; })[0] || EVENTS[0]; }
	// next (or, for `keep` ms after it began, the current) occurrence of an event in tz -> {ms, y, day: [y,m,d], greet, label}
	function occurrence(id, tz, now, keep) {
		var e = event(id), y0 = CK.partsIn(new Date(now), tz).y, y, i, list = [];
		for (y = y0 - 1; y <= y0 + 2; y++) {
			if (e.at) { var ms = e.at(y), p = CK.partsIn(new Date(ms), tz); list.push({ ms: ms, y: y, day: [p.y, p.mo, p.d] }); }
			else e.days(y).forEach(function (d) { var b = e.eve ? before(d) : d; list.push({ ms: wallToMs(b[0], b[1], b[2], e.eve ? 18 : 0, 0, tz), y: y, day: d }); });
		}
		list.sort(function (a, b) { return a.ms - b.ms; });
		for (i = 0; i < list.length; i++) if (list[i].ms + (keep || 0) > now) { var o = list[i]; o.label = e.id === "ny" ? String(o.y) : e.label ? e.label(o.y) : String(o.y); o.greet = e.greet; return o; }
		return null;
	}
	function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }
	// "4 days, 3 hours and 5 minutes" (the two or three biggest parts)
	function words(ms) {
		var p = split(ms), a = [];
		if (p.d) a.push(plural(p.d, "day")); if (p.h) a.push(plural(p.h, "hour")); if (p.m && p.d < 30) a.push(plural(p.m, "minute")); if (!p.d && !p.h && (p.s || !a.length)) a.push(plural(p.s, "second"));
		return a.length < 2 ? a[0] || "0 seconds" : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
	}
	// a calendar file with one entry at the moment, with an alert 10 minutes before
	function ics(title, ms, url) {
		function z(t) { return new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, ""); }
		function e(s) { return String(s).replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n"); }
		return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//mes.fm//New Year Countdown//EN", "BEGIN:VEVENT", "UID:ny-" + ms + "@mes.fm", "DTSTAMP:" + z(Date.UTC(2026, 0, 1)), "DTSTART:" + z(ms), "DTEND:" + z(ms + HOUR), "SUMMARY:" + e(title), "URL:" + url, "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + e(title), "TRIGGER:-PT10M", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
	}
	function slug(s) { return s.normalize("NFD").replace(/[^A-Za-z0-9 -]/g, "").trim().toLowerCase().replace(/ +/g, "-"); }
	function cityBySlug(s) { for (var i = 0; i < CITIES.length; i++) if (slug(CITIES[i][0]) === s) return i; return -1; }
	var api = { CITIES: CITIES, EVENTS: EVENTS, event: event, wallToMs: wallToMs, newYearMs: newYearMs, state: state, split: split, groups: groups, worldYear: worldYear, world: world, occurrence: occurrence, words: words, ics: ics, slug: slug, cityBySlug: cityBySlug, HOUR: HOUR, DAY: DAY };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NY = api;
})(typeof window !== "undefined" ? window : globalThis);
