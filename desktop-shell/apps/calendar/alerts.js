/* MES Calendar on a computer: window.MESAlerts for calendar-app/app.js. No system scheduler here: the page itself watches the clock (its window may be closed, the program goes on
   in the menu bar / tray). What came due while the computer slept or the program was not running is shown as missed. */
(function () {
	"use strict";
	var D = window.MESDesk, SEEN = "mes-calendar-app:seen", ASKED = "mes-calendar-app:asked", SNOOZE = "mes-calendar-app:snooze", LATE = 5 * 60000, WEEK = 7 * 864e5, items = [], opt = {}, timer = 0, keep = true; if (!D) return;
	function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } } function put(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } }
	function snoozed() { try { return JSON.parse(get(SNOOZE) || "[]"); } catch (e) { return []; } }
	function list(from, days) { return CP.plan(items, { now: from, patterns: false, max: 2000, per: 400, days: days, h24: opt.h24 }).list.concat(snoozed().filter(function (s) { return s.at > from; })).sort(function (a, b) { return a.at - b.at; }); }
	function notify(n) { return D.call("notify", n).catch(function () { }); }
	function check() {
		var now = Date.now(), seen = Math.min(now, Math.max(+get(SEEN) || now, now - WEEK)), due = list(seen, 8).filter(function (x) { return x.at <= now; }), old = due.filter(function (x) { return now - x.at > LATE; });
		put(SEEN, String(now)); if (due.length) put(SNOOZE, JSON.stringify(snoozed().filter(function (s) { return s.at > now; })));
		due.filter(function (x) { return now - x.at <= LATE; }).forEach(function (x) { notify({ id: x.item, title: x.title, body: x.body, acts: [["snooze10", "Snooze 10 min"]] }); });
		if (old.length) { var one = {}; old.forEach(function (x) { one[x.item] = x; }); one = Object.keys(one).map(function (k) { return one[k]; }); notify(one.length === 1 ? { id: one[0].item, title: "Missed: " + one[0].title, body: one[0].body, acts: [] } : { id: "", title: one.length + " reminders came while MES Calendar was not running", body: one.map(function (x) { return x.title; }).join(", ").slice(0, 200), acts: [] }); }
		next();
	}
	function next() {
		clearTimeout(timer); var now = Date.now(), l = list(now, 400), seen = {}, first = []; timer = setTimeout(check, l.length ? Math.max(20, Math.min(30000, l[0].at - now + 5)) : 30000);
		l.forEach(function (x) { if (!seen[x.item] && first.length < 6) { seen[x.item] = 1; first.push(x); } });
		var st = { items: first.map(function (x) { var p = CK.partsIn(new Date(x.at), ""), gap = Math.round((Date.UTC(p.y, p.mo - 1, p.d) - (function (q) { return Date.UTC(q.y, q.mo - 1, q.d); })(CK.partsIn(new Date(now), ""))) / 864e5); return { key: x.item, label: x.title, kind: "r", far: true, state: "run", time: (gap === 0 ? "" : gap === 1 ? "tomorrow " : new Date(x.at).toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " ") + CP.clock(p, opt.h24), acts: [["show", "Show"]] }; }), title: "", ring: [], run: false, alarm: keep && l.length > 0 };   /* alarm: quitting asks first. Not when the person chose to let it end with its window */
		var s = JSON.stringify(st); if (s !== next.last) { next.last = s; D.call("live", st).catch(function () { }); }
		var k = keep && l.length > 0; if (k !== next.keep) { next.keep = k; D.call("tray", { opts: { keep: k } }).catch(function () { }); }
	}
	window.MESAlerts = {
		state: function () { return Promise.resolve({ notes: get(ASKED) ? "yes" : "ask", exact: true }); },
		/* the system asks for permission with the first notification: that one is shown when the first reminder is saved, not when it rings */
		ask: function () { put(ASKED, "1"); return notify({ id: "", title: "MES Calendar will remind you like this", body: "If nothing shows up, allow notifications for MES Calendar in the system settings.", acts: [] }).then(function () { return { notes: "yes" }; }); },
		plan: function (l, o) { items = l; opt = o; check(); return Promise.resolve(); }, share: function (t) { return navigator.clipboard.writeText(t).then(function () { return "copied"; }); },
		words: "Alerts arrive while MES Calendar is running, also with its window closed: it stays in the " + (D.mac ? "menu bar" : "tray") + " while reminders are waiting. If you quit it or the computer is off or asleep, nothing can alert you; what you missed is shown when it runs again.",
		setKeep: function (v) { keep = !!v; put("mes-calendar-app:keep", v ? "1" : "0"); next(); }, getKeep: function () { return keep; }, check: check, wake: check,
		snooze: function (id, min) { var x = items.filter(function (i) { return i.id === id; })[0]; if (!x) return; var l = snoozed(); l.push({ id: id + ".s", item: id, at: Date.now() + min * 60000, title: x.title, body: "Snoozed" }); put(SNOOZE, JSON.stringify(l)); next(); }
	};
	keep = get("mes-calendar-app:keep") !== "0";
})();
