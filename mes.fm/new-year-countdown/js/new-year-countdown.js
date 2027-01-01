/* MES Clock -- pure helpers (no DOM). Browser global `CK`; node: require('./tool_apps_src/clock/lib.js'); tests: node tool_apps_src/clock-tests.js */
(function (root) {
	"use strict";
	if (!root.MESZone && typeof module !== "undefined" && module.exports) { try { require("../../mes.fm/main_js/zone-fix.js"); } catch (e) { /* the page loads it itself */ } }
	var FMT = {};
	function fmt(tz) {
		if (!FMT[tz]) FMT[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" });
		return FMT[tz];
	}
	function valid(tz) { try { fmt(tz); return true; } catch (e) { return false; } }
	var WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
	// Places that stopped changing their clocks in 2026 (B.C., Alberta ...): the shared list in main_js/zone-fix.js (pre_js of every page that uses CK).
	// -> the IANA name to hand Intl for `tz` at `date` ("" = the browser's own zone)
	function zoneAt(tz, date) {
		if (root.MESZone) return root.MESZone.at(tz, date);
		return tz || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	}
	// wall-clock parts of `date` in time zone `tz` ("" / null = the browser's own zone)
	function partsIn(date, tz) {
		var o = {}, ms = ((date.getTime() % 1000) + 1000) % 1000;
		var f = fmt(zoneAt(tz, date));
		f.formatToParts(date).forEach(function (p) { o[p.type] = p.value; });
		var h = +o.hour; if (h === 24) h = 0;
		return { y: +o.year, mo: +o.month, d: +o.day, h: h, m: +o.minute, s: +o.second, ms: ms, wd: WD[o.weekday] };
	}
	// UTC offset in minutes (east positive), from the wall clock vs the real instant
	function offsetMin(date, tz) {
		var p = partsIn(date, tz), asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.m, p.s);
		return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
	}
	function offsetLabel(min) { var sign = min < 0 ? "-" : "+", a = Math.abs(min), h = Math.floor(a / 60), m = a % 60; return "UTC" + sign + h + (m ? ":" + (m < 10 ? "0" : "") + m : ""); }
	function pad(n) { return (n < 10 ? "0" : "") + n; }
	// "3:45:07 PM" / "15:45:07" / "3:45 PM"
	function timeText(p, h12, sec) {
		var h = p.h, suffix = "";
		if (h12) { suffix = h >= 12 ? " PM" : " AM"; h = h % 12; if (h === 0) h = 12; }
		return (h12 ? h : pad(h)) + ":" + pad(p.m) + (sec ? ":" + pad(p.s) : "") + suffix;
	}
	function angles(p, smooth) {
		var s = p.s + (smooth ? p.ms / 1000 : 0), m = p.m + s / 60, h = (p.h % 12) + m / 60;
		return { hour: h * 30, min: m * 6, sec: s * 6 };
	}
	function dayOfYear(y, mo, d) { return Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(y, 0, 0)) / 86400000); }
	function isoWeek(y, mo, d) {
		var t = new Date(Date.UTC(y, mo - 1, d)), dow = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dow);
		return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
	}
	function city(tz) { return String(tz || "").split("/").pop().replace(/_/g, " "); }
	// "3 h ahead of", "5 h 30 min behind", "same time as"
	function diffText(minOther, minMain) {
		var d = minOther - minMain; if (d === 0) return "same time as";
		var a = Math.abs(d), h = Math.floor(a / 60), m = a % 60, s = (h ? h + " h" : "") + (h && m ? " " : "") + (m ? m + " min" : "");
		return s + (d > 0 ? " ahead of" : " behind");
	}
	function isDay(p) { return p.h >= 6 && p.h < 18; }
	var POPULAR = ["America/Vancouver", "America/Los_Angeles", "America/New_York", "America/Sao_Paulo", "Europe/London", "Europe/Paris", "Africa/Cairo", "Asia/Dubai", "Asia/Kolkata", "Asia/Bangkok", "Asia/Ho_Chi_Minh", "Asia/Shanghai", "Asia/Tokyo", "Australia/Sydney", "Pacific/Auckland"];
	var CK = { zoneAt: zoneAt, valid: valid, partsIn: partsIn, offsetMin: offsetMin, offsetLabel: offsetLabel, timeText: timeText, angles: angles, dayOfYear: dayOfYear, isoWeek: isoWeek, city: city, diffText: diffText, isDay: isDay, pad: pad, POPULAR: POPULAR };
	if (typeof module !== "undefined" && module.exports) module.exports = CK; else root.CK = CK;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Calendar engine: moon phases, seasons, holidays. Pure functions, no DOM. Exposed as window.MESCal (and module.exports for tests). */
(function (root) {
    "use strict";
    var RAD = Math.PI / 180;
    function sin(d) { return Math.sin(d * RAD); }
    function cos(d) { return Math.cos(d * RAD); }

    /* ---- time helpers ---- */
    function deltaT(y) {                      // TT - UT in seconds (Espenak & Meeus, good to a few seconds 1900-2100)
        var t;
        if (y >= 2005 && y < 2050) { t = y - 2000; return 62.92 + 0.32217 * t + 0.005589 * t * t; }
        if (y >= 1986 && y < 2005) { t = y - 2000; return 63.86 + 0.3345 * t - 0.060374 * t * t + 0.0017275 * t * t * t + 0.000651814 * Math.pow(t, 4) + 0.00002373599 * Math.pow(t, 5); }
        if (y >= 1900 && y < 1986) { t = y - 1920; return -2.79 + 1.494119 * t - 0.0598939 * t * t + 0.0061966 * t * t * t - 0.000197 * Math.pow(t, 4); }
        if (y >= 2050 && y < 2150) return -20 + 32 * Math.pow((y - 1820) / 100, 2) - 0.5628 * (2150 - y);
        t = (y - 1820) / 100; return -20 + 32 * t * t;
    }
    function jdeToMs(jde, y) { return (jde - 2440587.5) * 86400000 - deltaT(y) * 1000; }

    /* ---- moon phases (Meeus, Astronomical Algorithms ch. 49) ---- */
    var A_COEF = [[299.77, 0.107408, 0.000325], [251.88, 0.016321, 0.000165], [251.83, 26.651886, 0.000164], [349.42, 36.412478, 0.000126],
        [84.66, 18.206239, 0.000110], [141.74, 53.303771, 0.000062], [207.14, 2.453732, 0.000060], [154.84, 7.306860, 0.000056],
        [34.52, 27.261239, 0.000047], [207.19, 0.121824, 0.000042], [291.34, 1.844379, 0.000040], [161.72, 24.198154, 0.000037],
        [239.56, 25.513099, 0.000035], [331.55, 3.592518, 0.000023]];
    function phaseJDE(k, ph) {                // ph: 0 new, 1 first quarter, 2 full, 3 last quarter
        k = k + ph / 4;
        var T = k / 1236.85, T2 = T * T, T3 = T2 * T, T4 = T3 * T;
        var jde = 2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.00000015 * T3 + 0.00000000073 * T4;
        var E = 1 - 0.002516 * T - 0.0000074 * T2;
        var M = 2.5534 + 29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3;
        var Mp = 201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4;
        var F = 160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4;
        var Om = 124.7746 - 1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3;
        var E2 = E * E, c;
        if (ph === 0) {
            c = -0.40720 * sin(Mp) + 0.17241 * E * sin(M) + 0.01608 * sin(2 * Mp) + 0.01039 * sin(2 * F) + 0.00739 * E * sin(Mp - M) - 0.00514 * E * sin(Mp + M)
              + 0.00208 * E2 * sin(2 * M) - 0.00111 * sin(Mp - 2 * F) - 0.00057 * sin(Mp + 2 * F) + 0.00056 * E * sin(2 * Mp + M) - 0.00042 * sin(3 * Mp)
              + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F) - 0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(Om) - 0.00007 * sin(Mp + 2 * M)
              + 0.00004 * sin(2 * Mp - 2 * F) + 0.00004 * sin(3 * M) + 0.00003 * sin(Mp + M - 2 * F) + 0.00003 * sin(2 * Mp + 2 * F) - 0.00003 * sin(Mp + M + 2 * F)
              + 0.00003 * sin(Mp - M + 2 * F) - 0.00002 * sin(Mp - M - 2 * F) - 0.00002 * sin(3 * Mp + M) + 0.00002 * sin(4 * Mp);
        } else if (ph === 2) {
            c = -0.40614 * sin(Mp) + 0.17302 * E * sin(M) + 0.01614 * sin(2 * Mp) + 0.01043 * sin(2 * F) + 0.00734 * E * sin(Mp - M) - 0.00515 * E * sin(Mp + M)
              + 0.00209 * E2 * sin(2 * M) - 0.00111 * sin(Mp - 2 * F) - 0.00057 * sin(Mp + 2 * F) + 0.00056 * E * sin(2 * Mp + M) - 0.00042 * sin(3 * Mp)
              + 0.00042 * E * sin(M + 2 * F) + 0.00038 * E * sin(M - 2 * F) - 0.00024 * E * sin(2 * Mp - M) - 0.00017 * sin(Om) - 0.00007 * sin(Mp + 2 * M)
              + 0.00004 * sin(2 * Mp - 2 * F) + 0.00004 * sin(3 * M) + 0.00003 * sin(Mp + M - 2 * F) + 0.00003 * sin(2 * Mp + 2 * F) - 0.00003 * sin(Mp + M + 2 * F)
              + 0.00003 * sin(Mp - M + 2 * F) - 0.00002 * sin(Mp - M - 2 * F) - 0.00002 * sin(3 * Mp + M) + 0.00002 * sin(4 * Mp);
        } else {
            c = -0.62801 * sin(Mp) + 0.17172 * E * sin(M) - 0.01183 * E * sin(Mp + M) + 0.00862 * sin(2 * Mp) + 0.00804 * sin(2 * F) + 0.00454 * E * sin(Mp - M)
              + 0.00204 * E2 * sin(2 * M) - 0.00180 * sin(Mp - 2 * F) - 0.00070 * sin(Mp + 2 * F) - 0.00040 * sin(3 * Mp) - 0.00034 * E * sin(2 * Mp - M)
              + 0.00032 * E * sin(M + 2 * F) + 0.00032 * E * sin(M - 2 * F) - 0.00028 * E2 * sin(Mp + 2 * M) + 0.00027 * E * sin(2 * Mp + M) - 0.00017 * sin(Om)
              - 0.00005 * sin(Mp - M - 2 * F) + 0.00004 * sin(2 * Mp + 2 * F) - 0.00004 * sin(Mp + M + 2 * F) + 0.00004 * sin(Mp - 2 * M) + 0.00003 * sin(Mp + M - 2 * F)
              + 0.00003 * sin(3 * M) + 0.00002 * sin(2 * Mp - 2 * F) + 0.00002 * sin(Mp - M + 2 * F) - 0.00002 * sin(3 * Mp + M);
            var W = 0.00306 - 0.00038 * E * cos(M) + 0.00026 * cos(Mp) - 0.00002 * cos(Mp - M) + 0.00002 * cos(Mp + M) + 0.00002 * cos(2 * F);
            c += ph === 1 ? W : -W;
        }
        var add = 0;
        for (var i = 0; i < A_COEF.length; i++) {
            var a = A_COEF[i][0] + A_COEF[i][1] * k;
            if (i === 0) a -= 0.009173 * T2;
            add += A_COEF[i][2] * sin(a);
        }
        return jde + c + add;
    }
    /* all phases between two years (inclusive), as [{ms, ph}] sorted by time */
    function moonPhases(y0, y1) {
        var out = [], k0 = Math.floor((y0 - 2000) * 12.3685) - 2, k1 = Math.ceil((y1 + 1 - 2000) * 12.3685) + 2;
        for (var k = k0; k <= k1; k++) for (var ph = 0; ph < 4; ph++) {
            var jde = phaseJDE(k, ph), yr = 2000 + (jde - 2451545) / 365.25;
            out.push({ ms: jdeToMs(jde, yr), ph: ph });
        }
        return out;
    }

    /* ---- equinoxes / solstices (Meeus ch. 27) ---- */
    var SEASON_JDE0 = [[2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057], [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.00030],
        [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078], [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032]];
    var SEASON_TERMS = [[485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112], [156, 73.14, 45036.886],
        [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906], [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678],
        [50, 21.02, 2281.226], [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328], [17, 288.79, 4562.452],
        [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848], [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114],
        [8, 15.45, 16859.074]];
    function season(year, i) {                // i: 0 March equinox, 1 June solstice, 2 Sept equinox, 3 Dec solstice -> epoch ms
        var Y = (year - 2000) / 1000, c = SEASON_JDE0[i];
        var j0 = c[0] + c[1] * Y + c[2] * Y * Y + c[3] * Y * Y * Y + c[4] * Y * Y * Y * Y;
        var T = (j0 - 2451545) / 36525, W = 35999.373 * T - 2.47, dl = 1 + 0.0334 * cos(W) + 0.0007 * cos(2 * W), S = 0;
        for (var n = 0; n < SEASON_TERMS.length; n++) S += SEASON_TERMS[n][0] * cos(SEASON_TERMS[n][1] + SEASON_TERMS[n][2] * T);
        return jdeToMs(j0 + 0.00001 * S / dl, year);
    }

    /* ---- date helpers (all plain calendar dates: y, m = 0-11, d; "key" = YYYY-MM-DD) ---- */
    function pad(n) { return n < 10 ? "0" + n : "" + n; }
    function keyOf(dt) { var y = dt.getUTCFullYear(); return (y < 1000 ? ("000" + y).slice(-4) : y) + "-" + pad(dt.getUTCMonth() + 1) + "-" + pad(dt.getUTCDate()); }
    function utc(y, m, d) { var dt = new Date(Date.UTC(2000, m, d)); dt.setUTCFullYear(y, m, d); return dt; }
    function dow(y, m, d) { return utc(y, m, d).getUTCDay(); }
    function nthDow(y, m, wd, n) {            // nth (1-based) weekday wd of month m -> day of month
        var first = dow(y, m, 1), d = 1 + ((wd - first + 7) % 7) + (n - 1) * 7; return d;
    }
    function lastDow(y, m, wd) {
        var len = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), last = dow(y, m, len); return len - ((last - wd + 7) % 7);
    }
    function mondayOnOrBefore(y, m, d) { var w = dow(y, m, d); return d - ((w + 6) % 7); }   // Monday on/before (Victoria Day: Monday before May 25)
    function addDays(y, m, d, n) { var dt = utc(y, m, d); dt.setUTCDate(dt.getUTCDate() + n); return dt; }
    function easter(y) {                      // Western (Gregorian) Easter Sunday, Meeus/Jones/Butcher
        var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
            h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
            mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
        return { m: mo - 1, d: da };
    }

    /* ---- event builder ----
       add(map, group, y, m, d, title, kind): groups are the filter chips; kind = "holiday" | "obs" | "astro" | "moon" | "fun" */
    function add(map, g, dt, title, kind, note) {
        var k = keyOf(dt);
        (map[k] || (map[k] = [])).push({ g: g, t: title, k: kind || "holiday", n: note || "" });
    }
    function at(y, m, d) { return utc(y, m, d); }

    /* "observed" rule: Sat -> Fri & Sun -> Mon (US federal), Sat/Sun -> Mon (Canada, AU, UK simple) */
    function observed(map, g, y, m, d, title, rule) {
        var w = dow(y, m, d), shift = 0;
        if (rule === "us") shift = w === 6 ? -1 : (w === 0 ? 1 : 0);
        else shift = w === 6 ? 2 : (w === 0 ? 1 : 0);
        add(map, g, at(y, m, d), title, "holiday");
        if (shift) add(map, g, addDays(y, m, d, shift), title + " (observed)", "holiday");
    }

    var LNY_CN_FIX = { 1916: [1, 3], 1920: [1, 20], 1985: [1, 20] };   // China (UTC+8): years the Jan 21 - Feb 20 new-moon rule gets wrong (same table as zodiac/lib.js LNY_FIX; Vietnam's 1985 Tet really was Jan 21)
    function lunarNewYear(y, tzHours) {       // the new moon falling on Jan 21 - Feb 20 (in the given UTC offset) -> Date (UTC midnight of that day)
        if (tzHours === 8 && LNY_CN_FIX[y]) return utc(y, LNY_CN_FIX[y][0], LNY_CN_FIX[y][1]);
        var ph = moonPhases(y, y);
        for (var i = 0; i < ph.length; i++) {
            if (ph[i].ph !== 0) continue;
            var t = new Date(ph[i].ms + tzHours * 3600000), m = t.getUTCMonth(), d = t.getUTCDate();
            if (t.getUTCFullYear() === y && ((m === 0 && d >= 21) || (m === 1 && d <= 20))) return utc(y, m, d);
        }
        return null;
    }

    /* Hebrew / Islamic holidays by scanning the year with Intl's calendars (no data tables) */
    function scanCalendar(y, cal, cb) {
        var fmt;
        try { fmt = new Intl.DateTimeFormat("en-u-ca-" + cal + "-nu-latn", { calendar: cal, day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); } catch (e) { return; }
        for (var i = 0; i < 366; i++) {
            var dt = utc(y, 0, 1 + i); if (dt.getUTCFullYear() !== y) break;
            var parts = fmt.formatToParts(dt), o = {};
            for (var p = 0; p < parts.length; p++) o[parts[p].type] = parts[p].value;
            cb(dt, o.month, parseInt(o.day, 10));
        }
    }

    function buildYear(y) {
        var M = {}, i, e, d;
        /* --- moon & astronomy (times are UTC instants; the UI maps them to local days) are handled separately; here only date-based data --- */
        /* --- Canada --- */
        var ca = "ca";
        observed(M, ca, y, 0, 1, "New Year's Day (Canada)", "ca");
        add(M, ca, at(y, 1, nthDow(y, 1, 1, 3)), "Family Day / Louis Riel Day (most provinces)");
        e = easter(y); add(M, ca, at(y, e.m, e.d - 2), "Good Friday (Canada)");
        add(M, ca, at(y, 4, mondayOnOrBefore(y, 4, 24)), "Victoria Day (Canada)");
        add(M, ca, at(y, 5, 24), "Fête nationale du Québec", "holiday");
        observed(M, ca, y, 6, 1, "Canada Day", "ca");
        add(M, ca, at(y, 7, nthDow(y, 7, 1, 1)), "Civic Holiday / BC Day (most provinces)");
        add(M, ca, at(y, 8, nthDow(y, 8, 1, 1)), "Labour Day (Canada)");
        if (y >= 2021) add(M, ca, at(y, 8, 30), "National Day for Truth and Reconciliation");
        add(M, ca, at(y, 9, nthDow(y, 9, 1, 2)), "Thanksgiving (Canada)");
        add(M, ca, at(y, 10, 11), "Remembrance Day (Canada)");
        add(M, ca, at(y, 11, 25), "Christmas Day (Canada)"); add(M, ca, at(y, 11, 26), "Boxing Day (Canada)");
        d = dow(y, 11, 25);                   // weekend Christmas / Boxing Day: the observed days are the next free weekdays
        if (d === 6) { add(M, ca, at(y, 11, 27), "Christmas Day (Canada) (observed)"); add(M, ca, at(y, 11, 28), "Boxing Day (Canada) (observed)"); }
        else if (d === 0) { add(M, ca, at(y, 11, 27), "Christmas Day (Canada) (observed)"); }
        else if (d === 5) { add(M, ca, at(y, 11, 28), "Boxing Day (Canada) (observed)"); }
        /* --- USA --- */
        var us = "us";
        observed(M, us, y, 0, 1, "New Year's Day (USA)", "us");
        add(M, us, at(y, 0, nthDow(y, 0, 1, 3)), "Martin Luther King Jr. Day");
        add(M, us, at(y, 1, nthDow(y, 1, 1, 3)), "Presidents' Day");
        add(M, us, at(y, 4, lastDow(y, 4, 1)), "Memorial Day");
        if (y >= 2021) observed(M, us, y, 5, 19, "Juneteenth", "us");
        observed(M, us, y, 6, 4, "Independence Day (USA)", "us");
        add(M, us, at(y, 8, nthDow(y, 8, 1, 1)), "Labor Day (USA)");
        add(M, us, at(y, 9, nthDow(y, 9, 1, 2)), "Columbus Day / Indigenous Peoples' Day");
        observed(M, us, y, 10, 11, "Veterans Day", "us");
        add(M, us, at(y, 10, nthDow(y, 10, 4, 4)), "Thanksgiving (USA)");
        observed(M, us, y, 11, 25, "Christmas Day (USA)", "us");
        if (y % 2 === 0) add(M, us, at(y, 10, nthDow(y, 10, 1, 1) + 1), "Election Day (USA)", "obs");
        /* --- UK --- */
        var uk = "uk";
        add(M, uk, at(y, 0, 1), "New Year's Day (UK)"); if (dow(y, 0, 1) === 6) add(M, uk, at(y, 0, 3), "New Year's Day (UK) (substitute)"); if (dow(y, 0, 1) === 0) add(M, uk, at(y, 0, 2), "New Year's Day (UK) (substitute)");
        e = easter(y); add(M, uk, at(y, e.m, e.d - 2), "Good Friday (UK)"); add(M, uk, at(y, e.m, e.d + 1), "Easter Monday (UK)");
        add(M, uk, at(y, 4, nthDow(y, 4, 1, 1)), "Early May bank holiday (UK)");
        add(M, uk, at(y, 4, lastDow(y, 4, 1)), "Spring bank holiday (UK)");
        add(M, uk, at(y, 7, lastDow(y, 7, 1)), "Summer bank holiday (England, Wales, NI)");
        add(M, uk, at(y, 11, 25), "Christmas Day (UK)"); add(M, uk, at(y, 11, 26), "Boxing Day (UK)");
        d = dow(y, 11, 25);
        if (d === 6) { add(M, uk, at(y, 11, 27), "Christmas Day (UK) (substitute)"); add(M, uk, at(y, 11, 28), "Boxing Day (UK) (substitute)"); }
        else if (d === 0) { add(M, uk, at(y, 11, 27), "Christmas Day (UK) (substitute)"); }
        else if (d === 5) { add(M, uk, at(y, 11, 28), "Boxing Day (UK) (substitute)"); }
        /* --- Australia --- */
        var au = "au";
        observed(M, au, y, 0, 1, "New Year's Day (Australia)", "ca");
        observed(M, au, y, 0, 26, "Australia Day", "ca");
        e = easter(y); add(M, au, at(y, e.m, e.d - 2), "Good Friday (Australia)"); add(M, au, at(y, e.m, e.d + 1), "Easter Monday (Australia)");
        add(M, au, at(y, 3, 25), "Anzac Day");
        add(M, au, at(y, 5, nthDow(y, 5, 1, 2)), "King's Birthday (most states)");
        add(M, au, at(y, 11, 25), "Christmas Day (Australia)"); add(M, au, at(y, 11, 26), "Boxing Day (Australia)");
        /* --- Vietnam --- */
        var vn = "vn", vt = lunarNewYear(y, 7);
        add(M, vn, at(y, 0, 1), "New Year's Day (Vietnam)");
        if (vt) { add(M, vn, new Date(vt.getTime() - 86400000), "Tết Eve (Vietnam)"); add(M, vn, vt, "Tết Nguyên Đán – Lunar New Year (Vietnam)"); }
        add(M, vn, at(y, 3, 30), "Reunification Day (Vietnam)"); add(M, vn, at(y, 4, 1), "International Labour Day (Vietnam)");
        add(M, vn, at(y, 8, 2), "National Day (Vietnam)");
        /* --- Christian --- */
        var ch = "christian"; e = easter(y);
        add(M, ch, at(y, e.m, e.d - 46), "Ash Wednesday", "obs"); add(M, ch, at(y, e.m, e.d - 7), "Palm Sunday", "obs"); add(M, ch, at(y, e.m, e.d - 2), "Good Friday", "obs");
        add(M, ch, at(y, e.m, e.d), "Easter Sunday", "obs"); add(M, ch, at(y, e.m, e.d + 39), "Ascension Day", "obs"); add(M, ch, at(y, e.m, e.d + 49), "Pentecost", "obs");
        add(M, ch, at(y, 0, 6), "Epiphany", "obs"); add(M, ch, at(y, 10, 1), "All Saints' Day", "obs");
        add(M, ch, at(y, 11, 24), "Christmas Eve", "obs"); add(M, ch, at(y, 11, 25), "Christmas Day", "obs");
        var adv = at(y, 11, 25 - ((dow(y, 11, 25) + 6) % 7 + 1 + 21)); add(M, ch, adv, "First Sunday of Advent", "obs");
        /* --- Lunar New Year (China, Singapore, etc.) --- */
        var cn = lunarNewYear(y, 8);
        if (cn) { add(M, "lunar", new Date(cn.getTime() - 86400000), "Chinese New Year's Eve", "obs"); add(M, "lunar", cn, "Lunar New Year (Chinese New Year)", "obs"); add(M, "lunar", new Date(cn.getTime() + 14 * 86400000), "Lantern Festival", "obs"); }
        /* --- Jewish (Hebrew calendar via Intl; dates are the daytime date, holidays start at the sunset before) --- */
        var leap = false;
        scanCalendar(y, "hebrew", function (dt, mon, day) { if (/Adar II/.test(mon)) leap = true; });
        scanCalendar(y, "hebrew", function (dt, mon, day) {
            if (mon === "Tishri" && day === 1) add(M, "jewish", dt, "Rosh Hashanah (begins at sunset the day before)", "obs");
            else if (mon === "Tishri" && day === 10) add(M, "jewish", dt, "Yom Kippur", "obs");
            else if (mon === "Tishri" && day === 15) add(M, "jewish", dt, "Sukkot (first day)", "obs");
            else if (mon === "Tishri" && day === 23) add(M, "jewish", dt, "Simchat Torah", "obs");
            else if (mon === "Kislev" && day === 25) add(M, "jewish", dt, "Hanukkah (first day)", "obs");
            else if (mon === (leap ? "Adar II" : "Adar") && day === 14) add(M, "jewish", dt, "Purim", "obs");
            else if (mon === "Nisan" && day === 15) add(M, "jewish", dt, "Passover (first day)", "obs");
            else if (mon === "Sivan" && day === 6) add(M, "jewish", dt, "Shavuot", "obs");
        });
        /* --- Islamic (Umm al-Qura calendar; real dates depend on moon sighting and can differ by a day) --- */
        scanCalendar(y, "islamic-umalqura", function (dt, mon, day) {
            var n = mon; // long month names: Muharram, Safar, Rabiʻ I, Rabiʻ II, Jumada I, Jumada II, Rajab, Shaʻban, Ramadan, Shawwal, Dhuʻl-Qiʻdah, Dhuʻl-Hijjah
            if (/^Muharram/.test(n) && day === 1) add(M, "islamic", dt, "Islamic New Year (approx.)", "obs");
            else if (/^Muharram/.test(n) && day === 10) add(M, "islamic", dt, "Ashura (approx.)", "obs");
            else if (/^Rabi.* I$/.test(n) && day === 12) add(M, "islamic", dt, "Mawlid (approx.)", "obs");
            else if (/^Ramadan/.test(n) && day === 1) add(M, "islamic", dt, "Ramadan begins (approx.)", "obs");
            else if (/^Shawwal/.test(n) && day === 1) add(M, "islamic", dt, "Eid al-Fitr (approx.)", "obs");
            else if (/Hijjah/.test(n) && day === 10) add(M, "islamic", dt, "Eid al-Adha (approx.)", "obs");
        });
        /* --- Everyday observances & fun --- */
        var fn = "everyday";
        add(M, fn, at(y, 0, 1), "New Year's Day", "fun"); add(M, fn, at(y, 1, 2), "Groundhog Day", "fun"); add(M, fn, at(y, 1, 14), "Valentine's Day", "fun");
        if (new Date(Date.UTC(y, 2, 0)).getUTCDate() === 29) add(M, fn, at(y, 1, 29), "Leap Day", "fun");
        add(M, fn, at(y, 2, 14), "Pi Day (3.14)", "fun"); add(M, fn, at(y, 2, 17), "St. Patrick's Day", "fun"); add(M, fn, at(y, 3, 1), "April Fools' Day", "fun");
        add(M, fn, at(y, 3, 22), "Earth Day", "fun"); add(M, fn, at(y, 4, 4), "Star Wars Day (May the 4th)", "fun");
        add(M, fn, at(y, 4, nthDow(y, 4, 0, 2)), "Mother's Day (Canada, USA)", "fun"); add(M, fn, at(y, 5, nthDow(y, 5, 0, 3)), "Father's Day (Canada, USA)", "fun");
        add(M, fn, at(y, 6, 22), "Pi Approximation Day (22/7)", "fun");
        add(M, fn, at(y, 9, 31), "Halloween", "fun"); add(M, fn, at(y, 11, 31), "New Year's Eve", "fun");
        for (i = 1; i <= 12; i++) { if (dow(y, i - 1, 13) === 5) add(M, fn, at(y, i - 1, 13), "Friday the 13th", "fun"); }
        /* --- Money dates --- */
        var mn = "money";
        add(M, mn, at(y, 2, 1), "RRSP contribution deadline (Canada, usual)", "obs"); add(M, mn, at(y, 3, 30), "Tax filing deadline (Canada, individuals)", "obs");
        add(M, mn, at(y, 5, 15), "Tax filing deadline (Canada, self-employed)", "obs");
        add(M, mn, at(y, 3, 15), "Tax Day (USA)", "obs"); add(M, mn, at(y, 5, 15), "Q2 estimated tax due (USA)", "obs"); add(M, mn, at(y, 8, 15), "Q3 estimated tax due (USA)", "obs"); add(M, mn, at(y, 0, 15), "Q4 estimated tax due (USA)", "obs");
        add(M, mn, at(y, 0, 31), "Tax-slip deadline: T4 / T5 (Canada)", "obs");
        add(M, mn, at(y, 11, 31), "Year end: last day for tax-year contributions and gifts", "obs");
        /* --- Astronomy: eclipses (selected 2026-2028) --- */
        var EC = { "2026-02-17": "Annular solar eclipse", "2026-03-03": "Total lunar eclipse", "2026-08-12": "Total solar eclipse (Greenland, Iceland, Spain)", "2026-08-28": "Partial lunar eclipse",
                   "2027-02-06": "Annular solar eclipse", "2027-08-02": "Total solar eclipse (Spain, Egypt, Saudi Arabia)", "2028-01-12": "Partial lunar eclipse",
                   "2028-01-26": "Annular solar eclipse", "2028-07-22": "Total solar eclipse (Australia, New Zealand)", "2028-12-31": "Total lunar eclipse" };
        for (var ek in EC) if (ek.slice(0, 4) === String(y)) { (M[ek] || (M[ek] = [])).push({ g: "astro", t: EC[ek], k: "astro", n: "" }); }
        return M;
    }

    /* month-number 0-11 helper for the UI */
    var api = { moonPhases: moonPhases, season: season, buildYear: buildYear, easter: easter, key: keyOf, utc: utc, dow: dow, lunarNewYear: lunarNewYear, nthDow: nthDow };
    if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESCal = api;
})(typeof window !== "undefined" ? window : globalThis);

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

/* MES New Year Countdown -- mes.fm/new-year-countdown (UI; time maths in lib.js, global NY). Notes: claude-notes/new-year-countdown.md
 * Links: ?in=tokyo (city) or ?tz=Asia/Tokyo, ?e=lunar (other New Years), the message in the #m= part so that it never reaches a server.
 * Debug: window.__ny = {to(ms before midnight), draw(n), S} */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); }, root = $("ny"); if (!root || !window.NY) return;
	var KEY = "mes-new-year-countdown:v1", CK = window.CK, still = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function toast(m) { var t = $("ny-toast"); t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2200); }
	var own = window.MESZone ? MESZone.own() : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	var S = { tz: "", city: -1, e: "ny", m: "", snd: false }, shift = 0;   // tz "" = own zone; shift = rehearsal: how far our clock runs ahead of the real one
	try { var o = JSON.parse(localStorage.getItem(KEY) || "{}"); if (o.e) S.e = NY.event(o.e).id; S.m = String(o.m || "").slice(0, 80); if (typeof o.city === "string") { S.city = NY.cityBySlug(o.city); } } catch (e) {}
	(function () {
		var q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1)), c = NY.cityBySlug(q.get("in") || ""), z = q.get("tz");
		if (q.has("in") || z || q.has("e")) { S.city = -1; S.e = NY.event(q.get("e")).id; S.m = ""; }
		if (c >= 0) S.city = c; else if (z && CK.valid(z)) S.tz = z;
		if (h.get("m")) S.m = h.get("m").slice(0, 80);
	})();
	function save() { try { localStorage.setItem(KEY, JSON.stringify({ e: S.e, m: S.m, city: S.city >= 0 ? NY.slug(NY.CITIES[S.city][0]) : "" })); } catch (e) {} }
	function zone() { return S.city >= 0 ? NY.CITIES[S.city][2] : S.tz || own; }
	function placeName() { return S.city >= 0 ? NY.CITIES[S.city][0] : CK.city(zone()); }
	function now() { return Date.now() + shift; }
	function text(ms, opts, tz) { opts = opts || {}; return window.MESZone ? MESZone.text(ms, tz || own, opts, undefined) : new Intl.DateTimeFormat(undefined, Object.assign({ timeZone: tz || own }, opts)).format(new Date(ms)); }

	/* ---------- choices ---------- */
	$("ny-event").innerHTML = NY.EVENTS.map(function (e) { return '<option value="' + e.id + '">' + esc(e.name) + "</option>"; }).join("");
	function fillPlaces() {
		var h = '<option value="own">My time zone (' + esc(CK.city(own)) + ")</option>"; if (S.tz && S.tz !== own) h += '<option value="tz">' + esc(CK.city(S.tz)) + "</option>";
		h += NY.CITIES.map(function (c, i) { return [c[0] + ", " + c[1], i, c[2]]; }).sort(function (a, b) { return a[0].localeCompare(b[0]); }).map(function (c) { return '<option value="' + c[1] + '" data-search="' + esc(c[2].replace(/[\/_]/g, " ")) + '">' + esc(c[0]) + "</option>"; }).join("");
		$("ny-place").innerHTML = h;
	}
	fillPlaces();
	function sync() { $("ny-event").value = S.e; $("ny-place").value = S.city >= 0 ? String(S.city) : S.tz && S.tz !== own ? "tz" : "own"; $("ny-text").value = S.m; }
	sync(); if (window.MESSelect) MESSelect.enhance($("ny-place"), { placeholder: "Search a city or country…", noun: "places" });
	function choose(city) { S.city = city; if (city < 0) S.tz = ""; real(); save(); sync(); tick(true); }
	$("ny-event").onchange = function () { S.e = this.value; real(); save(); tick(true); };
	$("ny-place").onchange = function () { if (this.value === "own") choose(-1); else if (this.value !== "tz") choose(+this.value); };
	$("ny-text").oninput = function () { S.m = this.value.slice(0, 80); save(); tick(true); };

	/* ---------- the countdown ---------- */
	var KEEP = NY.HOUR, cur = null, shown = "", bigN = -1;
	function tick(force) {
		var t = now(), tz = zone();
		if (!cur || force || t >= cur.ms + KEEP || t < cur.from) { cur = NY.occurrence(S.e, tz, t, KEEP); cur.from = t; }
		var left = cur.ms - t, p = NY.split(left), done = left <= 0, last = !done && p.total <= 10, ny = S.e === "ny";
		var key = done ? "done" : last ? "l" + p.s : p.total; if (key === shown && !force) return; shown = key;
		$("ny-top").textContent = done ? "" : last ? "" : ny ? "Countdown to " + cur.y : cur.greet + " · " + NY.event(S.e).name + (cur.label ? " · " + cur.label : "");
		var N = $("ny-num"); N.className = "ny-num ny-n" + (p.d ? 4 : p.h ? 3 : 2) + (done ? " is-done" : last ? " is-last" : "");
		if (done) N.innerHTML = "<div><b>" + esc(cur.greet) + (ny ? " " + cur.y + "!" : "!") + "</b></div>";
		else if (last) { N.innerHTML = "<div><b>" + p.s + "</b></div>"; }
		else N.innerHTML = [[p.d, "day"], [p.h, "hour"], [p.m, "minute"], [p.s, "second"]].filter(function (x, i) { return i > 1 || p.d || (i && p.h); }).map(function (x, i) { return "<div><b>" + (i ? CK.pad(x[0]) : x[0]) + "</b><span>" + x[1] + (x[0] === 1 ? "" : "s") + "</span></div>"; }).join("");
		$("ny-when").textContent = last || done ? (done ? placeName() : "") : placeName() + ": " + text(cur.ms, { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }, tz) + (Math.abs(CK.offsetMin(new Date(cur.ms), tz) - CK.offsetMin(new Date(cur.ms), own)) > 0 ? " (" + text(cur.ms, { weekday: "short", hour: "numeric", minute: "2-digit" }) + " your time)" : "");
		$("ny-msg").hidden = !S.m || last; $("ny-msg").textContent = S.m;
		var w = NY.world(t), nx = w.next, line = "";
		if (ny && !last) line = nx ? "Next midnight on Earth: " + names(nx, 2) + " in " + NY.words(nx.ms - t) + (w.done ? " · " + w.done + " of " + w.total + " places are in " + w.year : "") : "The whole world is in " + w.year + ".";
		else if (!last) line = NY.event(S.e).note;
		$("ny-next").textContent = line; $("ny-next").hidden = !!prac || !line;
		if (window.__nyWorld) window.__nyWorld();
		if (last && p.s !== bigN) { bigN = p.s; tock(p.s); }
		if (done && !tick.party) { tick.party = true; boomUntil = Date.now() + 90000; }
		if (!done) tick.party = false;
		// the running clock goes in the tab's name only while another tab is open: Google keeps the name it sees, so the visible page keeps its real title with the year
		var ev = NY.event(S.e).name.replace(/ \(.*/, ""), real2 = ny ? "New Year Countdown " + cur.y + ": Live New Year's Eve Clock" : ev + " Countdown" + (cur.label && !/^\d+$/.test(cur.label) ? " " + cur.day[0] + ": " + cur.label : " " + cur.y), run = done ? cur.greet + "!" : (p.d ? p.d + "d " : "") + CK.pad(p.h) + ":" + CK.pad(p.m) + ":" + CK.pad(p.s) + " to " + (ny ? cur.y : ev), want = document.hidden ? run : real2;
		if (document.title !== want) document.title = want;
		var an = $("ny-ans"); if (an && (force || p.s === 0)) an.textContent = done ? cur.greet + (ny ? " " + cur.y : "") + "! It is past midnight in " + placeName() + "." : "It is " + NY.words(left) + " until " + (ny ? "New Year " + cur.y : ev) + " in " + placeName() + ". The clock at the top of this page counts the seconds.";
	}
	function names(g, n) { var a = g.cities.map(function (i) { return NY.CITIES[i][0]; }); return a.slice(0, n).join(" and ") + (a.length > n ? " (+" + (a.length - n) + ")" : ""); }

	/* ---------- rehearsal ---------- */
	var prac = 0;
	function pracUi() { $("ny-sim").hidden = !prac; $("ny-try").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(+b.dataset.s === prac)); }); }
	function real() { shift = 0; prac = 0; pracUi(); boomUntil = 0; tick.party = false; bigN = -1; cur = null; }
	function rehearse(before) { real(); tick(true); var target = cur.ms <= Date.now() ? NY.occurrence(S.e, zone(), Date.now(), 0).ms : cur.ms; shift = target - before - Date.now(); cur = null; prac = -1; pracUi(); tick(true); }
	$("ny-try").onclick = function (e) { var b = e.target.closest("button"), n; if (!b) return; n = +b.dataset.s; if (!n) { real(); tick(true); return; } rehearse(n * 1000 + 900); prac = n; pracUi(); tick(true); if (!filled) $("ny-stage").scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" }); else menu(false); };
	$("ny-simx").onclick = function (e) { e.stopPropagation(); real(); tick(true); };

	/* ---------- sound (made in the browser, no files) ---------- */
	var ac = null;
	function audio() { if (!S.snd) return null; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); } catch (e) { return null; } return ac; }
	function tone(f, t0, len, vol) { var a = audio(); if (!a) return; var o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; o.type = "sine"; g.gain.setValueAtTime(vol, a.currentTime + t0); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + t0 + len); o.connect(g).connect(a.destination); o.start(a.currentTime + t0); o.stop(a.currentTime + t0 + len); }
	function tock(s) { if (S.snd) tone(s <= 3 ? 880 : 587, 0, .25, .25); }
	var noise = null;
	function bang(size) {
		var a = audio(); if (!a) return; if (!noise) { noise = a.createBuffer(1, a.sampleRate, a.sampleRate); var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
		var s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime; s.buffer = noise; f.type = "lowpass"; f.frequency.setValueAtTime(900 * size, t); f.frequency.exponentialRampToValueAtTime(90, t + .7);
		g.gain.setValueAtTime(.32 * size, t); g.gain.exponentialRampToValueAtTime(.0001, t + .9); s.connect(f).connect(g).connect(a.destination); s.start(t); s.stop(t + 1);
	}
	$("ny-snd").onclick = function () { S.snd = !S.snd; this.setAttribute("aria-pressed", String(S.snd)); this.textContent = S.snd ? "🔊 Sound on" : "🔇 Sound off"; if (S.snd) { audio(); tone(660, 0, .2, .2); tone(990, .12, .3, .2); } };

	/* ---------- the sky ---------- */
	var C = $("ny-c"), X = C.getContext("2d"), W = 0, H = 0, D = 1, rockets = [], sparks = [], boomUntil = 0, bg = null;
	var COL = ["#ffd873", "#ff6f91", "#7ad7ff", "#9dff9d", "#d6a2ff", "#ffb066", "#ffffff"];
	function rnd(seed) { var s = seed; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
	// stars, glow and skyline: drawn once per size, the same every time
	function scene(g, w, h) {
		var r = rnd(20260), i, x, k, bw, bh, a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, "#05071f"); a.addColorStop(.6, "#151a52"); a.addColorStop(.86, "#4a2c6b"); a.addColorStop(1, "#8a4a63"); g.fillStyle = a; g.fillRect(0, 0, w, h);
		for (i = 0; i < 150; i++) { g.globalAlpha = .25 + r() * .7; g.fillStyle = "#fff"; k = (.4 + r() * 1.1) * Math.max(1, h / 700); g.beginPath(); g.arc(r() * w, r() * h * .72, k, 0, 7); g.fill(); } g.globalAlpha = 1;
		for (var layer = 0; layer < 2; layer++) {
			g.fillStyle = layer ? "#070a1f" : "#1b1c48"; x = -10;
			while (x < w + 10) { bw = h * (.035 + r() * .05); bh = h * (layer ? .05 + r() * .11 : .1 + r() * .13); g.fillStyle = layer ? "#070a1f" : "#1b1c48"; g.fillRect(x, h - bh, bw + 1, bh); if (r() > .72) g.fillRect(x + bw / 2 - 1, h - bh - h * .03, 2, h * .03);
				if (layer) for (var yy = h - bh + h * .012; yy < h - 4; yy += h * .017) for (var xx = x + bw * .14; xx < x + bw * .85; xx += bw * .24) if (r() > .55) { g.fillStyle = r() > .3 ? "rgba(255,214,130,.75)" : "rgba(160,200,255,.6)"; g.fillRect(xx, yy, bw * .11, h * .007); }
				x += bw + (layer ? r() * 3 : 0); }
		}
	}
	function size() {
		var b = $("ny-stage"), w = b.clientWidth, h = b.clientHeight, d = Math.min(2, window.devicePixelRatio || 1); if (!w || !h) return; if (w === W && h === H && d === D && bg) return;
		W = w; H = h; D = d; C.width = w * d; C.height = h * d; bg = document.createElement("canvas"); bg.width = w * d; bg.height = h * d; var g = bg.getContext("2d"); g.scale(d, d); scene(g, w, h); draw(0);
	}
	function launch(x, y) { rockets.push({ x: x + (Math.random() - .5) * 40, y: H, tx: x, ty: y, t: 0, c: COL[Math.floor(Math.random() * COL.length)] }); }
	function burst(x, y, c) {
		var n = still ? 40 : 90, kind = Math.random(), sp = Math.min(W, H * 1.6) * (.16 + Math.random() * .14), c2 = COL[Math.floor(Math.random() * COL.length)];
		for (var i = 0; i < n; i++) { var a = i / n * 6.283 + Math.random() * .05, v = kind < .35 ? sp : sp * Math.sqrt(Math.random()); sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 1.2 + Math.random() * .9, c: kind > .65 && i % 2 ? c2 : c }); }
		bang(.6 + Math.random() * .4);
	}
	function ball(g, w, h, left) {   // the ball comes down its pole during the last minute
		if (S.e !== "ny" || left > 60000 || left <= 0) return; var x = w * .9, top = h * .2, bot = h * .8, f = 1 - left / 60000, y = top + (bot - top) * f, r = Math.max(7, h * .028);
		g.strokeStyle = "rgba(255,255,255,.6)"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, top - r * 2); g.lineTo(x, h); g.stroke();
		var q = g.createRadialGradient(x, y, 0, x, y, r * 3); q.addColorStop(0, "rgba(255,240,190,1)"); q.addColorStop(.33, "rgba(255,216,115,.95)"); q.addColorStop(.36, "rgba(255,216,115,.35)"); q.addColorStop(1, "rgba(255,216,115,0)"); g.fillStyle = q; g.beginPath(); g.arc(x, y, r * 3, 0, 7); g.fill();
	}
	function draw(dt) {
		if (!bg) return; X.setTransform(1, 0, 0, 1, 0, 0); X.drawImage(bg, 0, 0); X.setTransform(D, 0, 0, D, 0, 0);
		if (cur) ball(X, W, H, cur.ms - now());
		X.globalCompositeOperation = "lighter";
		rockets = rockets.filter(function (r) { r.t += dt / .85; if (r.t >= 1) { burst(r.tx, r.ty, r.c); return false; } var e = 1 - Math.pow(1 - r.t, 2), x = r.x + (r.tx - r.x) * e, y = H + (r.ty - H) * e; X.strokeStyle = r.c; X.lineWidth = 2; X.beginPath(); X.moveTo(x, y); X.lineTo(x - (r.tx - r.x) * .03, y + 16); X.stroke(); return true; });
		sparks = sparks.filter(function (s) {
			s.t += dt; if (s.t > s.life) return false; var k = Math.exp(-1.9 * dt); s.vx *= k; s.vy = s.vy * k + H * .11 * dt; s.x += s.vx * dt; s.y += s.vy * dt; X.globalAlpha = Math.max(0, 1 - s.t / s.life) * (s.t > s.life * .6 && Math.random() < .3 ? .3 : 1);
			X.strokeStyle = s.c; X.lineWidth = 2; X.beginPath(); X.moveTo(s.x, s.y); X.lineTo(s.x - s.vx * .05, s.y - s.vy * .05); X.stroke(); return true;
		});
		X.globalAlpha = 1; X.globalCompositeOperation = "source-over";
	}
	var lastT = 0, nextR = 0, visible = true, raf = 0;
	function frame(t) {
		raf = 0; var dt = Math.min(.05, (t - lastT) / 1000 || 0); lastT = t;
		if (boomUntil && Date.now() < boomUntil && t > nextR) { launch(W * (.08 + Math.random() * .84), H * (.1 + Math.random() * .38)); nextR = t + (still ? 1500 : 180 + Math.random() * 480); }
		draw(dt); if (alive()) go();
	}
	function alive() { return visible && (rockets.length || sparks.length || Date.now() < boomUntil || (cur && cur.ms - now() < 61000 && cur.ms > now())); }
	function go() { if (!raf) raf = requestAnimationFrame(frame); }
	if (window.IntersectionObserver) new IntersectionObserver(function (e) { visible = e[0].isIntersecting; if (visible) go(); }).observe($("ny-stage"));
	$("ny-stage").addEventListener("click", function (e) { if (e.target.closest("button")) return; var b = this.getBoundingClientRect(); launch(e.clientX - b.left, Math.min(e.clientY - b.top, H * .7)); go(); });
	$("ny-fire").onclick = function () { for (var i = 0; i < 6; i++) setTimeout(function () { launch(W * (.1 + Math.random() * .8), H * (.1 + Math.random() * .35)); go(); }, i * 260); };
	size(); if (window.ResizeObserver) new ResizeObserver(size).observe($("ny-stage")); else addEventListener("resize", size);

	/* ---------- fill window / full screen, screen stays awake ---------- */
	var lock = null, filled = false;
	function awake(on) { filled = on; if (on && navigator.wakeLock && !lock) navigator.wakeLock.request("screen").then(function (l) { lock = l; l.addEventListener("release", function () { lock = null; }); if (!filled) l.release(); }, function () {}); if (!on && lock) lock.release(); }
	document.addEventListener("visibilitychange", function () { if (document.hidden) tick(true); else { if (filled) awake(true); tick(true); worldDraw(); go(); } });
	// the menu lies over the sky while the card fills the screen: it opens hidden; the tab pulls it down (drag, tap or the H key)
	var M = $("ny-menu"), idle = 0, pull = null;
	function menu(on) { M.classList.toggle("is-up", !on); M.style.marginTop = on ? "" : -$("ny-bar").offsetHeight + "px"; $("ny-pullb").textContent = on ? "▲ Hide menu" : "▼ Menu"; $("ny-pullb").setAttribute("aria-expanded", String(on)); $("ny-bar").inert = filled2() && !on; var mh = M.offsetHeight; $("ny-stage").querySelector(".ny-over").style.paddingTop = on && filled2() && innerHeight - mh > 260 ? mh + "px" : ""; }
	function filled2() { return $("ny-view").classList.contains("mes-pfill"); }
	function wake() { M.classList.remove("is-idle"); clearTimeout(idle); idle = setTimeout(function () { if (M.classList.contains("is-up")) M.classList.add("is-idle"); }, 3500); }
	["pointermove", "pointerdown", "keydown", "focusin"].forEach(function (n) { $("ny-view").addEventListener(n, wake); });
	$("ny-pull").addEventListener("pointerdown", function (e) { if (e.target.id === "ny-quit") return; pull = { y: e.clientY, m: M.classList.contains("is-up") ? -$("ny-bar").offsetHeight : 0, moved: false }; try { this.setPointerCapture(e.pointerId); } catch (x) {} });
	$("ny-pull").addEventListener("pointermove", function (e) { if (!pull) return; var d = e.clientY - pull.y; if (Math.abs(d) > 5) pull.moved = true; if (pull.moved) { M.classList.add("is-drag"); M.style.marginTop = Math.max(-$("ny-bar").offsetHeight, Math.min(0, pull.m + d)) + "px"; } });
	function drop(e) { if (!pull) return; var d = e.clientY - pull.y, was = pull.m === 0; M.classList.remove("is-drag"); menu(pull.moved && e.type !== "pointercancel" ? d > 0 ? d > 30 || was : !(d < -30 || !was) : e.type === "pointercancel" ? was : !was); pull = null; }
	$("ny-pull").addEventListener("pointerup", drop); $("ny-pull").addEventListener("pointercancel", drop);
	$("ny-pullb").onclick = function (e) { if (!e.detail) menu(M.classList.contains("is-up")); };   // keyboard; a pointer is handled above
	$("ny-quit").onclick = function () { var b = M.querySelector('.mes-pbtn[aria-pressed="true"]'); if (b) b.click(); };
	document.addEventListener("keydown", function (e) { if (filled2() && /^h$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); menu(M.classList.contains("is-up")); } });
	addEventListener("resize", function () { if (filled2() && M.classList.contains("is-up")) menu(false); });
	if (window.MESPanel) {
		MESPanel.add($("ny-view"), { bar: $("ny-bar"), title: "Countdown", onChange: function (on) { on = $("ny-view").classList.contains("mes-pfill"); if (on !== filled) { menu(!on); (on ? $("ny-view") : root).appendChild($("ny-toast")); } awake(on); wake(); size(); } });
		MESPanel.add($("ny-world"), { bar: root.querySelector(".ny-wh"), title: "Around the world", onChange: function () { worldDraw(); } });
	}

	/* ---------- the world ---------- */
	var G = NY.world(Date.now()), follow = true, sel = 0, T = $("ny-t"), land = null, Mc = $("ny-map"), Mx = Mc.getContext("2d"), playing = 0, A = 83, B = -57;
	function px(lon, lat, w, h) { return [(lon + 180) / 360 * w, (A - lat) / (A - B) * h]; }
	fetch("/maps/data/countries-110m.json").then(function (r) { return r.json(); }).then(function (t) {   // TopoJSON (Natural Earth), read by hand
		var s = t.transform.scale, o = t.transform.translate, arcs = t.arcs.map(function (a) { var x = 0, y = 0; return a.map(function (p) { x += p[0]; y += p[1]; return [x * s[0] + o[0], y * s[1] + o[1]]; }); });
		land = []; t.objects.countries.geometries.forEach(function (g) { (g.type === "Polygon" ? [g.arcs] : g.arcs || []).forEach(function (poly) { poly.forEach(function (ring) { var pts = []; ring.forEach(function (i) { var a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; pts = pts.concat(pts.length ? a.slice(1) : a); }); land.push(pts); }); }); }); worldDraw();
	}).catch(function () {});
	function moment() { return follow ? Date.now() : G.groups[sel].ms; }
	function nextI() { var t = Date.now(), i = 0; while (i < G.groups.length && G.groups[i].ms <= t) i++; return Math.min(i, G.groups.length - 1); }   // whose midnight comes next
	function worldDraw() {
		var w0 = NY.world(Date.now()); if (w0.year !== G.year) { G = w0; follow = true; }
		if (follow) sel = nextI(); T.max = G.groups.length - 1; T.value = sel;
		var t = moment(), inn = [], i;
		$("ny-wt").textContent = "New Year " + G.year + " around the world";
		G.groups.forEach(function (g) { g.cities.forEach(function (c) { inn[c] = g.ms <= t ? (t - g.ms < 36e5 ? 2 : 1) : 0; }); });
		var n = inn.filter(Boolean).length;
		$("ny-ws").innerHTML = "<b>" + (follow ? "Now" : "At that moment") + ":</b> " + (n === NY.CITIES.length ? "the whole world is in " + G.year + "." : n ? n + " of " + NY.CITIES.length + " places are in " + G.year + "." : "no place is in " + G.year + " yet.");
		$("ny-now").setAttribute("aria-pressed", String(follow)); $("ny-prev").disabled = sel === 0; $("ny-nextb").disabled = sel === G.groups.length - 1;
		var W2 = $("ny-mapbox").clientWidth, H2 = Math.round(W2 / 2.3), d = Math.min(2, window.devicePixelRatio || 1); if (Mc.style.maxWidth !== undefined && Mc.clientWidth && Mc.clientWidth < W2) { W2 = Mc.clientWidth; H2 = Math.round(W2 / 2.3); } if (!W2) return;
		if (Mc.width !== W2 * d) { Mc.width = W2 * d; Mc.height = H2 * d; } Mx.setTransform(d, 0, 0, d, 0, 0); Mx.fillStyle = "#0c1230"; Mx.fillRect(0, 0, W2, H2);
		if (land) { Mx.fillStyle = "#33407a"; Mx.beginPath(); land.forEach(function (r) { var prev = null; r.forEach(function (p, k) { var q = px(p[0], p[1], W2, H2); if (k && Math.abs(q[0] - prev[0]) < W2 / 2) Mx.lineTo(q[0], q[1]); else Mx.moveTo(q[0], q[1]); prev = q; }); }); Mx.fill(); }
		for (i = 0; i < NY.CITIES.length; i++) {
			var c = NY.CITIES[i], p = px(c[4], c[3], W2, H2), r = Math.max(2.5, W2 / 260) * (inn[i] === 2 ? 1.5 : 1);
			if (inn[i]) { var g = Mx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 4); g.addColorStop(0, inn[i] === 2 ? "rgba(255,216,115,.85)" : "rgba(255,216,115,.4)"); g.addColorStop(1, "rgba(255,216,115,0)"); Mx.fillStyle = g; Mx.beginPath(); Mx.arc(p[0], p[1], r * 4, 0, 7); Mx.fill(); }
			Mx.fillStyle = inn[i] ? "#ffd873" : "#8fb4ff"; Mx.beginPath(); Mx.arc(p[0], p[1], r, 0, 7); Mx.fill();
			if (i === S.city) { Mx.strokeStyle = "#fff"; Mx.lineWidth = 2; Mx.beginPath(); Mx.arc(p[0], p[1], r + 4, 0, 7); Mx.stroke(); }
		}
		if (!follow) G.groups[sel].cities.forEach(function (c) { var p = px(NY.CITIES[c][4], NY.CITIES[c][3], W2, H2); Mx.strokeStyle = "#fff"; Mx.lineWidth = 1.5; Mx.beginPath(); Mx.arc(p[0], p[1], Math.max(5, W2 / 130), 0, 7); Mx.stroke(); });
		card(); list();
	}
	function near(e) { var b = Mc.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, best = -1, bd = 22 * 22; NY.CITIES.forEach(function (c, i) { var p = px(c[4], c[3], b.width, b.height), q = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y); if (q < bd) { bd = q; best = i; } }); return best; }
	function tip(e) { var i = near(e), t = $("ny-tip"); t.hidden = i < 0; Mc.style.cursor = i < 0 ? "default" : "pointer"; if (i < 0) return; var c = NY.CITIES[i], b = Mc.getBoundingClientRect(), o = $("ny-mapbox").getBoundingClientRect(), p = px(c[4], c[3], b.width, b.height), tw; t.textContent = c[0] + ": " + text(moment(), { weekday: "short", hour: "numeric", minute: "2-digit" }, c[2]); tw = t.offsetWidth / 2 + 4; t.style.left = Math.max(tw, Math.min(o.width - tw, p[0] + b.left - o.left)) + "px"; t.style.top = Math.max(42, p[1]) + "px"; }
	Mc.addEventListener("pointermove", tip); Mc.addEventListener("pointerleave", function () { $("ny-tip").hidden = true; });
	Mc.addEventListener("click", function (e) { var i = near(e); if (i >= 0) { choose(i); worldDraw(); toast("Counting down for " + NY.CITIES[i][0]); } });
	function when(g) { var d = g.ms - Date.now(); return d > 0 ? "in " + NY.words(d) : -d < 60000 ? "just now" : NY.words(Math.floor(-d / 60000) * 60000) + " ago"; }
	function lands(g) { var a = []; g.cities.forEach(function (i) { var c = NY.CITIES[i][1]; if (a.indexOf(c) < 0) a.push(c); }); return a; }
	function clock(g) { return text(g.ms, { weekday: "short", hour: "numeric", minute: "2-digit" }); }
	var CKY = "";
	function card() {
		var g = G.groups[sel], k = G.year + "|" + sel, nx = nextI(), d = g.ms > Date.now();
		if (k !== CKY) { CKY = k; $("ny-card").innerHTML = '<div class="ny-rank">' + medal(sel) + '</div><div class="ny-cwho"></div><div class="ny-cwhen"></div><div class="ny-chips">' + g.cities.map(function (i) { return '<button type="button" data-c="' + i + '" title="Count down for ' + esc(NY.CITIES[i][0]) + '">' + esc(NY.CITIES[i][0]) + "</button>"; }).join("") + "</div>"; $("ny-card").querySelector(".ny-cwho").textContent = lands(g).join(", "); }
		$("ny-card").querySelector(".ny-cwhen").innerHTML = "<b>" + (d && sel === nx ? "Next: " : "") + esc(when(g)) + "</b> · " + esc(clock(g)) + " your time";
	}
	function medal(i) { return (["🥇 ", "🥈 ", "🥉 "][i] || "") + "No. " + (i + 1) + " of " + G.groups.length; }
	function go2(i) { i = Math.max(0, Math.min(G.groups.length - 1, i)); follow = false; sel = i; worldDraw(); }
	window.__nyWorld = function () { if (!document.hidden) { if (follow && nextI() !== sel) worldDraw(); else card(); } };
	var LK = "", LS = -1;
	function plain(s) { return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
	function list() {
		var q = plain($("ny-q").value.trim()), k = q + "|" + G.year, L = $("ny-list"), nx = nextI(), any = Date.now() < G.groups[nx].ms, row;
		if (k !== LK) {
			LK = k; LS = -1;
			L.innerHTML = G.groups.map(function (g, n) {
				var hit = g.cities.filter(function (i) { return !q || plain(NY.CITIES[i][0] + " " + NY.CITIES[i][1]).indexOf(q) >= 0; }); if (!hit.length) return "";
				return '<li><button type="button" data-g="' + n + '"><span class="ny-no">' + (["🥇", "🥈", "🥉"][n] || n + 1) + '</span><span class="ny-who"><b>' + esc(lands(g).join(", ")) + "</b><small>" + esc((q ? hit : g.cities).map(function (i) { return NY.CITIES[i][0]; }).join(", ")) + '</small></span><span class="ny-at"><b>' + esc(clock(g)) + "</b><small></small></span></button></li>";
			}).join("") || "<li class=\"ny-none\">No place found. Pick the nearest big city in the same time zone.</li>";
		}
		L.querySelectorAll("[data-g]").forEach(function (b) { var n = +b.dataset.g, g = G.groups[n], isIn = g.ms <= Date.now(); b.className = (isIn ? "is-in" : any && n === nx ? "is-next" : "") + (n === sel ? " is-sel" : ""); b.querySelector(".ny-at small").textContent = isIn ? "✓ already " + G.year : any && n === nx ? "next" : g.ms - Date.now() < 864e5 ? "in " + NY.words(g.ms - Date.now()).replace(/ hours?/, " h").replace(/ minutes?/, " min").replace(" and ", " ") : "UTC" + CK.offsetLabel(g.off).replace("UTC", ""); if (n === sel) row = b; });
		if (row && LS !== sel) { LS = sel; L.scrollTop += row.getBoundingClientRect().top - L.getBoundingClientRect().top - (L.clientHeight - row.offsetHeight) / 2; }   // only the list scrolls, never the page
	}
	$("ny-q").oninput = function () { list(); var f = $("ny-list").querySelectorAll("[data-g]"); if (this.value.trim() && f.length === 1) { stopPlay(); go2(+f[0].dataset.g); } };
	$("ny-list").onclick = function (e) { var b = e.target.closest("[data-g]"); if (b) { stopPlay(); go2(+b.dataset.g); } };
	$("ny-card").onclick = function (e) { var b = e.target.closest("[data-c]"); if (!b) return; choose(+b.dataset.c); worldDraw(); toast("The big clock now counts down for " + NY.CITIES[+b.dataset.c][0]); if (!$("ny-world").classList.contains("mes-pfill")) $("ny-stage").scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" }); };
	$("ny-prev").onclick = function () { stopPlay(); go2(sel - 1); }; $("ny-nextb").onclick = function () { stopPlay(); go2(sel + 1); };
	T.oninput = function () { stopPlay(); go2(+T.value); };
	$("ny-now").onclick = function () { follow = true; stopPlay(); worldDraw(); };
	function stopPlay() { clearInterval(playing); playing = 0; $("ny-play").textContent = "▶ Play the night"; }
	$("ny-play").onclick = function () { if (playing) return stopPlay(); go2(follow || sel === G.groups.length - 1 ? 0 : sel); this.textContent = "⏸ Pause"; playing = setInterval(function () { if (sel >= G.groups.length - 1) return stopPlay(); go2(sel + 1); }, 700); };
	if (window.ResizeObserver) new ResizeObserver(function () { worldDraw(); }).observe($("ny-mapbox"));

	/* ---------- share ---------- */
	function link() { var q = new URLSearchParams(); if (S.city >= 0) q.set("in", NY.slug(NY.CITIES[S.city][0])); else if (S.tz) q.set("tz", S.tz); if (S.e !== "ny") q.set("e", S.e); q = q.toString().replace(/%2F/g, "/"); return "https://mes.fm/new-year-countdown" + (q ? "?" + q : "") + (S.m ? "#m=" + encodeURIComponent(S.m) : ""); }
	function copy(t, m) { function fb() { var a = document.createElement("textarea"); a.value = t; a.style.cssText = "position:fixed;left:-9999px"; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); toast(m); } catch (e) { toast("Copy did not work"); } a.remove(); } if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { toast(m); }, fb); else fb(); }
	$("ny-link").onclick = function () { var u = link(), t = S.e === "ny" ? "New Year countdown" : NY.event(S.e).name; if (navigator.share && matchMedia("(pointer:coarse)").matches) navigator.share({ title: t, text: S.m || t, url: u }).catch(function () {}); else copy(u, S.city < 0 && !S.tz ? "Link copied. Everyone sees their own time zone." : "Link copied."); };
	function picture() {
		var c = document.createElement("canvas"), g = c.getContext("2d"), w = 1080, h = 1080, p, t = cur, left = t.ms - Date.now(), big, small; c.width = w; c.height = h; scene(g, w, h);
		var r = rnd(77); g.globalCompositeOperation = "lighter";
		for (var k = 0; k < 7; k++) { var bx = w * (.1 + r() * .8), by = h * (.08 + r() * .22), R = 60 + r() * 90, col = COL[k % COL.length]; for (var i = 0; i < 44; i++) { var a = i / 44 * 6.283, q = R * (.75 + r() * .3); g.strokeStyle = col; g.globalAlpha = .75; g.lineWidth = 3; g.beginPath(); g.moveTo(bx + Math.cos(a) * q * .55, by + Math.sin(a) * q * .55); g.lineTo(bx + Math.cos(a) * q, by + Math.sin(a) * q); g.stroke(); } }
		g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.textAlign = "center"; g.shadowColor = "rgba(0,0,0,.7)"; g.shadowBlur = 18;
		function fit(s, y, px2, col, wt) { do { g.font = (wt || 700) + " " + px2 + "px system-ui, -apple-system, 'Segoe UI', sans-serif"; px2 -= 4; } while (g.measureText(s).width > w * .88 && px2 > 20); g.fillStyle = col; g.fillText(s, w / 2, y); }
		p = NY.split(left); if (left <= 0) { fit(t.greet + "!", 560, 150, "#ffd873", 800); if (S.e === "ny") fit(String(t.y), 740, 200, "#fff", 800); }
		else { big = p.d ? String(p.d) : p.h ? p.h + ":" + CK.pad(p.m) : p.m + ":" + CK.pad(p.s); small = p.d ? (p.d === 1 ? "day" : "days") : p.h ? "hours" : "minutes"; fit(big, 640, 380, "#fff", 800); fit(small + " to " + (S.e === "ny" ? t.y : NY.event(S.e).name.replace(/ \(.*/, "")), 745, 76, "#ffd873", 800); }
		if (S.m) fit(S.m, 830, 46, "#fff", 500); g.shadowBlur = 8; fit("mes.fm/new-year-countdown", h - 28, 30, "#fff", 600); return c;
	}
	$("ny-pic").onclick = function () { picture().toBlob(function (b) { var f; try { f = new File([b], "new-year-countdown.png", { type: "image/png" }); } catch (e) {} if (f && matchMedia("(pointer:coarse)").matches && navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(function () {}); return; } save2(b, "new-year-countdown.png"); toast("Picture saved"); }, "image/png"); };
	function save2(b, n) { var a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = n; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }
	function upcoming() { return NY.occurrence(S.e, zone(), Date.now(), 0); }
	function title(o) { return S.e === "ny" ? "New Year " + o.y + (S.city >= 0 ? " in " + placeName() : "") : NY.event(S.e).name; }
	$("ny-ics").onclick = function () { var o = upcoming(); save2(new Blob([NY.ics(title(o), o.ms, "https://mes.fm/new-year-countdown")], { type: "text/calendar" }), "new-year.ics"); toast("Calendar file saved: open it to add the date"); };
	$("ny-rem").addEventListener("click", function () { var o = upcoming(), z = zone(), p = CK.partsIn(new Date(o.ms), z); this.href = "/reminder?" + new URLSearchParams({ title: title(o), t: p.y + "-" + CK.pad(p.mo) + "-" + CK.pad(p.d) + "T" + CK.pad(p.h) + ":" + CK.pad(p.m), tz: z }); });

	tick(true); worldDraw(); go(); setInterval(function () { tick(); if (alive()) go(); }, 100); setInterval(function () { if (follow && !document.hidden) worldDraw(); }, 20000);
	window.__ny = { S: S, to: rehearse, real: real, tick: tick, pic: picture, draw: function (n) { for (var i = 0; i < (n || 1); i++) draw(.03); }, fire: launch, party: function () { return boomUntil; } };
})();
