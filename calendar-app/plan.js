/* MES Calendar -- the reminders' arithmetic (no DOM), shared by the phone app and the desktop app. Global `CP`; uses the Reminder page's RM and the Clock's CK.
 * Tests: node tool_apps_src/calendar-app-tests.js (also runs the phones' own Java and Swift code against this file).
 *
 * A reminder = { id, title, t: "2027-01-05T09:00" (wall time), tz: IANA zone ("" = wherever the device is), all: 1 for a whole day (t's time = when it alerts),
 *   rep: "" daily weekdays weekly weekly2 monthly yearly, until: "2027-06-30" | "", leads: [minutes before], len: minutes, u: link, d: notes, off: 1 = no alerts, added: ms }
 * Rules: a repeat keeps its wall-clock time across daylight saving. A lead of whole days is the same clock time that many days earlier; shorter leads are real
 *   minutes. A day that a month doesn't have (31, Feb 29) becomes that month's last day.
 * plan() = what the phone is asked to do while the app is closed: "rep" = the phone repeats it by itself for ever (a clock pattern), "once" = one moment.
 *   A repeat becomes a pattern only if the pattern gives exactly the same moments as the reminder for the next 400 days; else its next alerts go in one by one. */
(function (root) {
	"use strict";
	var node = typeof module !== "undefined" && module.exports, CK = root.CK || (node ? require("../tool_apps_src/clock/lib.js") : null), RM = root.RM || (node ? require("../tool_apps_src/reminder/lib.js") : null), Z = root.MESZone;
	var DAY = 86400000, MIN = 60000, REPS = ["", "daily", "weekdays", "weekly", "weekly2", "monthly", "yearly"], LEADS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080], pad = CK.pad;
	function here() { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; }
	function dn(w) { return Math.round(Date.UTC(w.y, w.mo - 1, w.d) / DAY); }
	function ofDn(n, w) { var x = new Date(n * DAY); return { y: x.getUTCFullYear(), mo: x.getUTCMonth() + 1, d: x.getUTCDate(), h: w ? w.h : 0, m: w ? w.m : 0 }; }
	function wdOf(w) { return (dn(w) + 4) % 7; }                 // 0 = Sunday (day 0 was a Thursday)
	function dayStr(w) { return w.y + "-" + pad(w.mo) + "-" + pad(w.d); }
	function dim(y, mo) { return new Date(Date.UTC(y, mo, 0)).getUTCDate(); }

	/* wall time -> moment; days without a clock change near them take the short way (one look-up per day and zone) */
	var offs = {}, nOff = 0;
	function offNoon(n, tz) { var k = tz + n; if (offs[k] === undefined) { if (++nOff > 20000) { offs = {}; nOff = 1; } offs[k] = CK.offsetMin(new Date(n * DAY + DAY / 2), tz); } return offs[k]; }
	function utc(w, tz) { var n = dn(w), a = offNoon(n - 1, tz); if (a === offNoon(n + 1, tz)) return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.m) - a * MIN; return RM.wallToUtc(w, tz); }
	/* does this wall time happen exactly once on its day? (not skipped, not repeated by a clock change) */
	function plain(w, tz) {
		var n = dn(w); if (offNoon(n - 1, tz) === offNoon(n + 1, tz)) return true;
		function same(ms) { var p = CK.partsIn(new Date(ms), tz); return p.h === w.h && p.m === w.m && p.d === w.d; }
		var t = utc(w, tz); return same(t) && ![-120, -60, -30, 30, 60, 120].some(function (x) { return same(t + x * MIN); });
	}
	function zoneOf(it, local) { return it.tz || local || here(); }

	/* ---------- a clean reminder ---------- */
	var seq = 0;
	function newId() { return Date.now().toString(36) + (seq++ % 1296).toString(36) + Math.floor(Math.random() * 1e6).toString(36); }
	function clean(x) {
		x = x || {}; var e = RM.clean(x), w = RM.parseWall(x.t), tz = String(x.tz || ""), it;
		if (!w && /(Z|[+-]\d{2}:?\d{2})$/.test(x.t || "")) { var a = Date.parse(x.t); if (!isNaN(a)) { var p = CK.partsIn(new Date(a), tz && CK.valid(tz) ? tz : ""); tz = tz && CK.valid(tz) ? tz : here(); w = { y: p.y, mo: p.mo, d: p.d, h: p.h, m: p.m }; } }
		if (!w || w.d > dim(w.y, w.mo) || (tz && !CK.valid(tz))) return null;
		it = { id: String(x.id || newId()).replace(/[^\w-]/g, "").slice(0, 40) || newId(), title: e.title || "Reminder", t: RM.wallText(w), tz: x.all ? "" : tz, all: x.all ? 1 : 0, rep: REPS.indexOf(x.rep || x.r || "") > 0 ? (x.rep || x.r) : "",
			until: /^\d{4}-\d{2}-\d{2}$/.test(x.until || "") ? x.until : "", leads: (Array.isArray(x.leads) ? x.leads : [15, 0]).map(function (n) { return Math.round(+n); }).filter(function (n, i, a) { return n >= 0 && n <= 60 * 1440 && a.indexOf(n) === i; }).sort(function (a, b) { return b - a; }).slice(0, 8),
			len: e.len, u: e.u, d: e.d, off: x.off ? 1 : 0, added: +x.added || Date.now() };
		if (it.all) it.leads = it.leads.filter(function (n) { return n % 1440 === 0; });
		if (it.until && it.until < it.t.slice(0, 10)) it.until = "";
		return it;
	}

	/* ---------- when it happens ---------- */
	/* the days (wall times) of `it` from day number a to b, at most `max` */
	function walls(it, a, b, max) {
		var w = RM.parseWall(it.t), s = dn(w), out = [], k, n, step = { daily: 1, weekdays: 1, weekly: 7, weekly2: 14 }[it.rep];
		if (it.until) b = Math.min(b, dn(RM.parseWall(it.until + "T00:00"))); a = Math.max(a, s);
		if (!it.rep) return s >= a && s <= b ? [w] : [];
		if (step) { for (n = s + Math.ceil((a - s) / step) * step; n <= b && out.length < max; n += step) { var x = ofDn(n, w), d = (n + 4) % 7; if (it.rep !== "weekdays" || (d > 0 && d < 6)) out.push(x); } return out; }
		var by = it.rep === "yearly" ? 12 : 1, m0 = w.y * 12 + w.mo - 1, A = ofDn(a), k0 = Math.max(0, Math.floor((A.y * 12 + A.mo - 1 - m0) / by) - 1);
		for (k = k0; out.length < max; k++) { var t = m0 + k * by, y = Math.floor(t / 12), mo = t % 12 + 1, v = { y: y, mo: mo, d: Math.min(w.d, dim(y, mo)), h: w.h, m: w.m }; n = dn(v); if (n > b) break; if (n >= a) out.push(v); }
		return out;
	}
	/* occurrences whose start lies in [from, to): [{it, w, ms, day (where the device is)}] */
	function between(list, from, to, local, max) {
		var out = [], L = local || here(); max = max || 1000;
		list.forEach(function (it) {
			var tz = zoneOf(it, L);
			walls(it, Math.floor(from / DAY) - 2, Math.ceil(to / DAY) + 2, max).forEach(function (w) {
				var ms = utc(w, tz); if (ms < from || ms >= to) return;
				var day = dayStr(w); if (it.tz && it.tz !== L) { var p = CK.partsIn(new Date(ms), L); day = p.y + "-" + pad(p.mo) + "-" + pad(p.d); }
				out.push({ it: it, w: w, ms: ms, day: day });
			});
		});
		return out.sort(function (x, y) { return x.ms - y.ms; });
	}
	/* the occurrence to show: the first whose end is still ahead; null when all are over */
	function next(it, now, local) {
		var L = local || here(), len = it.all ? DAY : (it.len || 60) * MIN, tz = zoneOf(it, L), a = Math.floor((now - len) / DAY) - 1, list = walls(it, a, a + 900, 1200), i;
		for (i = 0; i < list.length; i++) { var ms = utc(list[i], tz), start = it.all ? utc({ y: list[i].y, mo: list[i].mo, d: list[i].d, h: 0, m: 0 }, tz) : ms; if (start + len > now) return { it: it, w: list[i], ms: ms, end: start + len }; }
		if (it.rep || dn(RM.parseWall(it.t)) <= a + 900) return null;
		var w = RM.parseWall(it.t); return { it: it, w: w, ms: utc(w, tz), end: utc(w, tz) + len };
	}
	function alertWall(w, lead) { return lead % 1440 === 0 ? ofDn(dn(w) - lead / 1440, w) : null; }
	function alertAt(w, lead, tz) { var a = alertWall(w, lead); return a ? utc(a, tz) : utc(w, tz) - lead * MIN; }

	/* ---------- words ---------- */
	function inText(lead) { if (!lead) return "Now"; if (lead < 60) return "In " + lead + " minutes"; if (lead % 1440 === 0) { var d = lead / 1440; return d === 1 ? "Tomorrow" : d % 7 === 0 ? "In " + (d === 7 ? "1 week" : d / 7 + " weeks") : "In " + d + " days"; } var h = Math.floor(lead / 60), m = lead % 60; return "In " + h + (h === 1 ? " hour" : " hours") + (m ? " " + m + " min" : ""); }
	function leadText(it, lead) { if (!it.all) return RM.leadText(lead).replace(/^(\d+)\.\d+ hours before$/, function () { return Math.floor(lead / 60) + " h " + lead % 60 + " min before"; }); return lead ? (lead / 1440 === 7 ? "1 week" : lead / 1440 === 1 ? "1 day" : lead / 1440 + " days") + " before" : "on the day"; }
	function clock(w, h24) { return h24 ? pad(w.h) + ":" + pad(w.m) : (w.h % 12 || 12) + ":" + pad(w.m) + (w.h < 12 ? " AM" : " PM"); }
	var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WDS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
	function repText(it) {
		var w = RM.parseWall(it.t), r = { "": "Once", daily: "Every day", weekdays: "Monday to Friday", weekly: "Every " + WDS[wdOf(w)], weekly2: "Every second " + WDS[wdOf(w)], monthly: w.d > 28 ? "Every month on day " + w.d + " (or the last day)" : "Every month on day " + w.d, yearly: "Every year on " + MON[w.mo - 1] + " " + w.d }[it.rep];
		return r + (it.rep && it.until ? " until " + it.until : "");
	}
	/* the second line of an alert. withDate: one moment (its date is known); a pattern says it without a date */
	function body(it, w, lead, L, withDate, h24) {
		if (it.all) return !lead ? "Today" : inText(lead) + (withDate ? " · " + WDS[wdOf(w)].slice(0, 3) + ", " + MON[w.mo - 1] + " " + w.d : "");
		return (lead ? inText(lead) + " · " : "") + (withDate && lead > 1440 ? WDS[wdOf(w)].slice(0, 3) + ", " + MON[w.mo - 1] + " " + w.d + ", " : "") + clock(w, h24) + (it.tz && it.tz !== L ? " in " + CK.city(it.tz) : "") + (lead ? "" : " · Now");
	}

	/* ---------- the plan ---------- */
	/* the moments a clock pattern {h, m, wd? (0 = Sunday), d?, mo?} in zone tz gives from day a to b */
	function matches(p, tz, a, b) {
		var out = [], n; for (n = a; n <= b; n++) { var w = ofDn(n, p); if ((p.wd == null || p.wd < 0 || (n + 4) % 7 === p.wd) && (!p.d || w.d === p.d) && (!p.mo || w.mo === p.mo)) out.push(w); }
		return out;
	}
	function patternsOf(it, lead) {        // -> clock patterns for one lead, or null
		var w = RM.parseWall(it.t), a = alertWall(w, lead), back = 0; if (it.rep === "weekly2" || it.until || !it.rep) return null;
		if (!a) { var x = new Date(Date.UTC(w.y, w.mo - 1, w.d, w.h, w.m) - lead * MIN); a = { y: x.getUTCFullYear(), mo: x.getUTCMonth() + 1, d: x.getUTCDate(), h: x.getUTCHours(), m: x.getUTCMinutes() }; }
		back = dn(w) - dn(a);
		if (it.rep === "daily") return [{ h: a.h, m: a.m }]; if (it.rep === "weekly") return [{ h: a.h, m: a.m, wd: wdOf(a) }];
		if (it.rep === "weekdays") return [1, 2, 3, 4, 5].map(function (d) { return { h: a.h, m: a.m, wd: (((d - back) % 7) + 7) % 7 }; });
		if (it.rep === "monthly") return w.d > 28 || w.d - back < 1 ? null : [{ h: a.h, m: a.m, d: a.d }];
		return w.d > 28 && w.mo === 2 || a.d === 29 && a.mo === 2 || (w.mo > 2 && a.mo < 3 && a.y === w.y) ? null : [{ h: a.h, m: a.m, d: a.d, mo: a.mo }];     // yearly
	}
	/* {list, dropped}: o = {now, here, max, patterns (false = moments only), from (true = the phone can hold a pattern back until its first day: Android), h24, days, per} */
	function plan(items, o) {
		o = o || {}; var now = o.now || Date.now(), L = o.here || here(), max = o.max || 60, days = o.days || 400, per = o.per || 30, out = [], cut = 0, a0 = Math.floor(now / DAY) - 1, end = now + days * DAY;
		items.forEach(function (it) {
			if (it.off) return;
			var tz = zoneOf(it, L), fixed = Z ? Z.at(tz, now) : tz, stable = !Z || Z.at(tz, end) === fixed, float = !it.tz && fixed === tz;       // float: the phone's own clock decides, wherever it is
			it.leads.forEach(function (lead) {
				var far = Math.ceil(lead / 1440), al = [], one = !it.rep, ws = walls(it, one ? -1e6 : a0, one ? 1e7 : a0 + days + far + 2, 1000);
				ws.forEach(function (w) { var at = alertAt(w, lead, tz); if (at > now && (one || at <= end)) al.push({ at: at, w: w }); });
				if (!al.length) return;
				var ps = o.patterns === false || !stable ? null : patternsOf(it, lead);
				if (ps) {
					var got = [], ok = true; ps.forEach(function (p) { matches(p, tz, a0, a0 + days + 3).forEach(function (w) { if (!plain(w, tz)) ok = false; var at = utc(w, tz); if (at > now && at <= end) got.push(at); }); });
					got.sort(function (x, y) { return x - y; }); if (o.from) got = got.filter(function (x) { return x >= al[0].at; });
					if (ok && got.length === al.length && got.every(function (x, i) { return x === al[i].at; })) {
						ps.forEach(function (p, i) { var nx = matches(p, tz, a0, a0 + 800).map(function (w) { return utc(w, tz); }).filter(function (x) { return x > now && x >= al[0].at; })[0]; out.push({ id: it.id + "." + lead + "." + i, item: it.id, kind: "rep", h: p.h, m: p.m, wd: p.wd == null ? -1 : p.wd, d: p.d || 0, mo: p.mo || 0, tz: float ? "" : fixed, at: nx, from: al[0].at, title: it.title, body: body(it, al[0].w, lead, L, false, o.h24) }); });
						return;
					}
				}
				if (al.length > per) cut = Math.min(cut || Infinity, al[per - 1].at);
				al.slice(0, per).forEach(function (x) { var aw = float && alertWall(x.w, lead); out.push({ id: it.id + "." + lead + "." + dayStr(x.w), item: it.id, kind: "once", at: x.at, wall: aw ? RM.wallText(aw) : "", title: it.title, body: body(it, x.w, lead, L, true, o.h24) }); });
			});
		});
		out.sort(function (x, y) { return x.at - y.at || (x.id < y.id ? -1 : 1); });
		var dropped = Math.max(0, out.length - max);
		if (dropped) { out = out.slice(0, max - 1); dropped++; cut = Math.min(cut || Infinity, out[out.length - 1].at); }
		if (cut && o.patterns !== false) { if (out.length >= max) { out.pop(); dropped++; } out.push({ id: "more", item: "", kind: "once", at: cut + MIN, wall: "", title: "More reminders are waiting", body: "Open MES Calendar once, so that it can set up your next reminders." }); out.sort(function (x, y) { return x.at - y.at; }); }
		return { list: out, dropped: dropped };
	}

	/* ---------- links and files ---------- */
	/* pasted text -> {short: id} | {item} | null */
	function fromText(s) {
		var m = /(?:https?:\/\/)?(?:www\.)?mes\.fm(\/r\/[a-z0-9]{7}\b|\/(?:reminder|remind|remindme|remind-me|reminders|notify)\/?\?[^\s<>"]+)/i.exec(String(s || "")); if (!m) return null;
		var q = m[1].indexOf("?"), path = q < 0 ? m[1].toLowerCase() : m[1].slice(0, q), search = q < 0 ? "" : m[1].slice(q), id = RM.shortId(path, search); if (id) return { short: id };
		var e = RM.fromQuery(search); return e ? { item: fromEvent(e) } : null;
	}
	function fromEvent(e) { return clean({ title: e.title, t: e.t, tz: e.tz, u: e.u, d: e.d, rep: e.r, len: e.len, leads: [15, 0] }); }
	/* the event a link can hold: links know "once" and "every week"; any other repeat is shared as its next time */
	function toEvent(it, now, local) { var n = it.rep && it.rep !== "weekly" ? next(it, now, local) : null; return RM.clean({ title: it.title, t: n ? RM.wallText(n.w) : it.t, tz: it.tz || local || here(), u: it.u, d: it.d, r: it.rep === "weekly" ? "weekly" : "", len: it.len }); }
	function esc(s) { return String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
	function fold(l) { var out = "", n = 0, i, c, b; for (i = 0; i < l.length; i++) { c = l[i]; if (/[\ud800-\udbff]/.test(c) && i + 1 < l.length) c += l[++i]; b = unescape(encodeURIComponent(c)).length; if (n + b > 74) { out += "\r\n "; n = 1; } out += c; n += b; } return out; }
	function wallStamp(w) { return w.y + pad(w.mo) + pad(w.d) + "T" + pad(w.h) + pad(w.m) + "00"; }
	function dur(min) { var neg = min < 0 ? "-" : "", a = Math.abs(min), d = Math.floor(a / 1440), h = Math.floor(a % 1440 / 60), m = a % 60; return neg + "P" + (d ? d + "D" : "") + (h || m || !d ? "T" + (h ? h + "H" : "") + (m || (!h && !d) ? m + "M" : "") : ""); }
	function rule(it) {
		var w = RM.parseWall(it.t), last = [], i; for (i = 28; i <= w.d; i++) last.push(i);
		var r = { daily: "FREQ=DAILY", weekdays: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", weekly: "FREQ=WEEKLY", weekly2: "FREQ=WEEKLY;INTERVAL=2", monthly: "FREQ=MONTHLY" + (w.d > 28 ? ";BYMONTHDAY=" + last.join() + ";BYSETPOS=-1" : ""), yearly: "FREQ=YEARLY" + (w.mo === 2 && w.d === 29 ? ";BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1" : "") }[it.rep]; if (!r) return "";
		if (it.until) r += ";UNTIL=" + (it.all ? it.until.replace(/-/g, "") : RM.utcStamp(utc({ y: +it.until.slice(0, 4), mo: +it.until.slice(5, 7), d: +it.until.slice(8, 10), h: 23, m: 59 }, it.tz || here())));
		return r;
	}
	function ics(items, now) {
		var L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MES//Calendar//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
		items.forEach(function (it) {
			var w = RM.parseWall(it.t), r = rule(it), s, e; if (it.rep === "weekdays") { var f = walls(it, dn(w), dn(w) + 7, 1)[0]; if (f) w = f; }     // a first day that is no weekday would count as an extra one
			L.push("BEGIN:VEVENT", "UID:" + it.id + "@calendar.mes.fm", "DTSTAMP:" + RM.utcStamp(now || Date.now()));
			if (it.all) L.push("DTSTART;VALUE=DATE:" + wallStamp(w).slice(0, 8), "DTEND;VALUE=DATE:" + wallStamp(ofDn(dn(w) + 1)).slice(0, 8), "TRANSP:TRANSPARENT");
			else { s = utc(w, it.tz || here()); if (r && (it.tz || here()) !== "UTC") { e = new Date(Date.UTC(w.y, w.mo - 1, w.d, w.h, w.m) + it.len * MIN); L.push("DTSTART;TZID=" + (it.tz || here()) + ":" + wallStamp(w), "DTEND;TZID=" + (it.tz || here()) + ":" + wallStamp({ y: e.getUTCFullYear(), mo: e.getUTCMonth() + 1, d: e.getUTCDate(), h: e.getUTCHours(), m: e.getUTCMinutes() })); } else L.push("DTSTART:" + RM.utcStamp(s), "DTEND:" + RM.utcStamp(s + it.len * MIN)); }
			if (r) L.push("RRULE:" + r); L.push("SUMMARY:" + esc(it.title)); var t = [it.u, it.d].filter(Boolean).join("\n\n"); if (t) L.push("DESCRIPTION:" + esc(t)); if (it.u) L.push("URL:" + it.u);
			if (!it.off) it.leads.forEach(function (m) { L.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(it.title), "TRIGGER:" + dur(it.all ? w.h * 60 + w.m - m : -m), "END:VALARM"); });
			L.push("END:VEVENT");
		});
		return L.concat("END:VCALENDAR").map(fold).join("\r\n") + "\r\n";
	}
	var CP = { REPS: REPS, LEADS: LEADS, here: here, newId: newId, clean: clean, walls: walls, between: between, next: next, alertAt: alertAt, plan: plan, matches: matches, patternsOf: patternsOf, body: body, clock: clock, leadText: leadText, repText: repText, inText: inText, fromText: fromText, fromEvent: fromEvent, toEvent: toEvent, ics: ics, utc: utc, plain: plain, dn: dn, ofDn: ofDn, dayStr: dayStr };
	if (node) module.exports = CP; else root.CP = CP;
})(typeof window !== "undefined" ? window : globalThis);
