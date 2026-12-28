/* MES New Year's Resolutions -- pure helpers (no DOM). Browser global `NR`; tests: node tool_apps_src/new-years-resolutions-tests.js
 * A goal = { id, t (text), c (category id), k: "week" (n times a week, n = 1..7) | "total" (reach n of `u` this year) | "once",
 *            n, u (unit), step (what one press adds), y (year), s (start day), cue (when / where), log: { "2027-01-03": amount }, done ("" | day) } */
(function (root) {
	"use strict";
	var DAY = 86400000;
	function pad(n) { return (n < 10 ? "0" : "") + n; }
	function key(dt) { return dt.getUTCFullYear() + "-" + pad(dt.getUTCMonth() + 1) + "-" + pad(dt.getUTCDate()); }
	function parse(k) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(k || ""); if (!m) return null; var d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3])); return key(d) === k ? d : null; }
	function today(d) { d = d || new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
	function add(k, n) { return key(new Date(parse(k).getTime() + n * DAY)); }
	function diff(a, b) { return Math.round((parse(b) - parse(a)) / DAY); }
	function monday(k) { return add(k, -((parse(k).getUTCDay() + 6) % 7)); }
	// before October people mean this year, from October on the next one
	function planYear(k) { var d = parse(k); return d.getUTCFullYear() + (d.getUTCMonth() >= 9 ? 1 : 0); }
	function sum(g, a, b) { var s = 0, k; for (k in g.log) if ((!a || k >= a) && (!b || k <= b)) s += g.log[k]; return Math.round(s * 100) / 100; }
	function daysIn(g, a, b) { var n = 0, k; for (k in g.log) if (g.log[k] > 0 && k >= a && k <= b) n++; return n; }
	function weekDone(g, k) { var m = monday(k); return daysIn(g, m, add(m, 6)); }
	// days in a row (today not ticked yet does not break it)
	function dayStreak(g, t) { var k = g.log[t] > 0 ? t : add(t, -1), n = 0; while (g.log[k] > 0) { n++; k = add(k, -1); } return n; }
	// weeks in a row with the target reached (the running week counts once it is reached and never breaks it)
	function weekStreak(g, t) { var m = monday(t), n = 0; if (weekDone(g, m) >= g.n) n++; m = add(m, -7); while (weekDone(g, m) >= g.n) { n++; m = add(m, -7); } return n; }
	function streak(g, t) { if (g.k !== "week") return null; return g.n >= 7 ? { n: dayStreak(g, t), u: "day" } : { n: weekStreak(g, t), u: "week" }; }
	function best(g) {   // the longest streak ever, in the same unit
		var ks = Object.keys(g.log).filter(function (k) { return g.log[k] > 0; }).sort(), b = 0, r = 0, prev = null, i, w;
		if (g.n >= 7) { ks.forEach(function (k) { r = prev && diff(prev, k) === 1 ? r + 1 : 1; prev = k; b = Math.max(b, r); }); return b; }
		if (!ks.length) return 0; w = monday(ks[0]); var end = monday(ks[ks.length - 1]);
		for (i = 0; w <= end && i < 600; i++) { r = weekDone(g, w) >= g.n ? r + 1 : 0; b = Math.max(b, r); w = add(w, 7); } return b;
	}
	function endOf(g) { return g.y + "-12-31"; }
	// how far a goal is: {done, target, f (0..1), pace: -1 behind | 0 on track | 1 ahead | null, expect}
	function progress(g, t) {
		var end = endOf(g), span = diff(g.s, end) + 1, past = Math.max(0, Math.min(span, diff(g.s, t))), out;   // whole days already behind us, today not counted
		if (g.k === "once") return { done: g.done ? 1 : 0, target: 1, f: g.done ? 1 : 0, pace: null, expect: 0 };
		if (g.k === "total") { out = { done: sum(g, g.s, end), target: g.n }; out.expect = g.n * past / span; }
		else { out = { done: daysIn(g, g.s, end), target: Math.max(1, Math.round(span / 7 * g.n)) }; out.expect = past / 7 * g.n; }
		out.f = Math.max(0, Math.min(1, out.done / out.target)); var tol = g.k === "total" ? g.n * .02 : Math.max(1, g.n * .5);
		out.pace = past < 1 ? null : out.done >= out.target ? 1 : out.done > out.expect + tol ? 1 : out.done < out.expect - tol ? -1 : 0; return out;
	}
	function num(x) { var n = parseFloat(String(x).replace(/[^\d.,-]/g, "").replace(/,(?=\d{3}\b)/g, "").replace(",", ".")); return isFinite(n) ? n : NaN; }
	function fmt(n) { return (Math.round(n * 100) / 100).toLocaleString("en-US"); }
	function rhythm(g) { return g.k === "once" ? "once this year" : g.k === "total" ? fmt(g.n) + (g.u ? " " + g.u : "") + " this year" : g.n >= 7 ? "every day" : g.n === 1 ? "once a week" : g.n + " times a week"; }
	function goal(o, t) {   // anything (typed, saved, imported) -> a clean goal, or null
		if (!o || typeof o !== "object") return null; var text = String(o.t || "").trim().slice(0, 120); if (!text) return null;
		var g = { id: typeof o.id === "string" && /^[a-z0-9]{4,12}$/.test(o.id) ? o.id : Math.random().toString(36).slice(2, 10).padEnd(6, "0"), t: text, c: CATS.some(function (c) { return c.id === o.c; }) ? o.c : "own", k: ["week", "total", "once"].indexOf(o.k) >= 0 ? o.k : "week" };
		g.n = g.k === "week" ? Math.max(1, Math.min(7, Math.round(+o.n) || 3)) : g.k === "total" ? (+o.n > 0 && isFinite(+o.n) ? Math.min(1e9, +o.n) : 12) : 1;
		g.u = String(o.u || "").trim().slice(0, 20); g.step = +o.step > 0 && isFinite(+o.step) ? Math.min(1e9, +o.step) : 1; g.y = +o.y >= 2000 && +o.y < 2200 ? Math.round(+o.y) : planYear(t);
		g.s = parse(o.s) && o.s <= g.y + "-12-31" ? o.s : (t > g.y + "-01-01" && t <= g.y + "-12-31" ? t : g.y + "-01-01"); g.cue = String(o.cue || "").trim().slice(0, 140); g.done = parse(o.done) ? o.done : ""; g.log = {};
		if (o.log && typeof o.log === "object") Object.keys(o.log).forEach(function (k) { var v = +o.log[k]; if (parse(k) && v > 0 && isFinite(v)) g.log[k] = Math.min(1e9, v); }); return g;
	}
	function state(o, t) { o = o && typeof o === "object" ? o : {}; return { v: 1, name: String(o.name || "").slice(0, 40), th: String(o.th || "night").slice(0, 12), goals: (Array.isArray(o.goals) ? o.goals : []).map(function (g) { return goal(g, t); }).filter(Boolean).slice(0, 60) }; }
	// a repeating calendar entry: daily, or on evenly spread days of the week; `hm` = "07:30"
	var SPREAD = { 1: ["MO"], 2: ["MO", "TH"], 3: ["MO", "WE", "FR"], 4: ["MO", "TU", "TH", "SA"], 5: ["MO", "TU", "WE", "TH", "FR"], 6: ["MO", "TU", "WE", "TH", "FR", "SA"] }, WD = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
	function ics(g, hm, t) {
		function e(s) { return String(s).replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n"); }
		var first = g.s > t ? g.s : t, days = g.k === "week" && g.n < 7 ? SPREAD[g.n] : null, rule, c = first.replace(/-/g, ""); if (g.k !== "week") days = ["SU"];
		if (days) { while (days.indexOf(WD[parse(first).getUTCDay()]) < 0) first = add(first, 1); c = first.replace(/-/g, ""); } rule = (days ? "FREQ=WEEKLY;BYDAY=" + days.join(",") : "FREQ=DAILY") + ";UNTIL=" + g.y + "1231T235959";
		return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//mes.fm//Resolutions//EN", "BEGIN:VEVENT", "UID:nr-" + g.id + "@mes.fm", "DTSTAMP:" + t.replace(/-/g, "") + "T000000Z", "DTSTART:" + c + "T" + hm.replace(":", "") + "00", "DURATION:PT15M", "RRULE:" + rule, "SUMMARY:" + e(g.t), "DESCRIPTION:" + e((g.cue ? g.cue + "\n" : "") + "https://mes.fm/new-years-resolutions"), "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + e(g.t), "TRIGGER:PT0M", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
	}
	var CATS = [{ id: "health", n: "Health", i: "🍎", c: "#1f8a4c" }, { id: "move", n: "Exercise", i: "🏃", c: "#c2410c" }, { id: "mind", n: "Calm", i: "🧘", c: "#6d4bc4" }, { id: "learn", n: "Learning", i: "📚", c: "#1d63c7" }, { id: "money", n: "Money", i: "💰", c: "#8a6500" }, { id: "people", n: "People", i: "❤️", c: "#be2456" }, { id: "home", n: "Home", i: "🏠", c: "#0f766e" }, { id: "work", n: "Work", i: "💼", c: "#475569" }, { id: "fun", n: "Fun", i: "🎨", c: "#a21caf" }, { id: "own", n: "My own", i: "⭐", c: "#37508f" }];
	// [text, category, kind, n, unit, step]
	var IDEAS = [
		["Drink water with every meal", "health", "week", 7], ["Eat vegetables at lunch and dinner", "health", "week", 6], ["Cook at home", "health", "week", 5], ["Be in bed by 10:30 pm", "health", "week", 6], ["No sugary drinks", "health", "week", 6], ["Book a health check-up", "health", "once"], ["See the dentist", "health", "once"], ["Smoke-free days", "health", "week", 7], ["Alcohol-free days", "health", "week", 5],
		["Walk for 30 minutes", "move", "week", 5], ["Go to the gym", "move", "week", 3], ["Run", "move", "week", 3], ["Run 500 km", "move", "total", 500, "km", 5], ["Stretch for 10 minutes", "move", "week", 7], ["Swim", "move", "week", 1], ["Cycle 1,000 km", "move", "total", 1000, "km", 10], ["Do 20 push-ups", "move", "week", 5], ["Finish a 5 km run", "move", "once"], ["Take the stairs", "move", "week", 5],
		["Meditate for 10 minutes", "mind", "week", 7], ["Write three good things of the day", "mind", "week", 7], ["No phone in the bedroom", "mind", "week", 7], ["One evening without screens", "mind", "week", 1], ["Keep a journal", "mind", "week", 4], ["Spend an hour in nature", "mind", "week", 1], ["Social media for 30 minutes at most", "mind", "week", 6],
		["Read 12 books", "learn", "total", 12, "books", 1], ["Read for 20 minutes", "learn", "week", 7], ["Practise a language", "learn", "week", 5], ["Practise an instrument", "learn", "week", 4], ["Finish an online course", "learn", "once"], ["Learn to cook 10 new dishes", "learn", "total", 10, "dishes", 1], ["Solve a maths problem", "learn", "week", 5], ["Learn first aid", "learn", "once"],
		["Save 1,200 dollars", "money", "total", 1200, "dollars", 100], ["Write down what I spend", "money", "week", 7], ["A week with no takeaway food", "money", "total", 26, "weeks", 1], ["Pay off a debt", "money", "once"], ["Cancel subscriptions I don't use", "money", "once"], ["Make a monthly budget", "money", "total", 12, "months", 1], ["Bring lunch to work", "money", "week", 4],
		["Call my parents", "people", "week", 1], ["Dinner together without phones", "people", "week", 4], ["Meet a friend", "people", "week", 1], ["Volunteer 24 hours", "people", "total", 24, "hours", 2], ["Write 12 letters or cards", "people", "total", 12, "letters", 1], ["Say thank you to someone", "people", "week", 7], ["Give blood", "people", "total", 3, "times", 1],
		["Tidy for 10 minutes", "home", "week", 7], ["Clear out one drawer or shelf", "home", "week", 1], ["Give away 50 things", "home", "total", 50, "things", 1], ["Back up my photos", "home", "total", 12, "months", 1], ["Grow vegetables or herbs", "home", "once"], ["Fix what has been broken for months", "home", "once"],
		["Stop work on time", "work", "week", 4], ["Update my CV", "work", "once"], ["Learn a new skill for my job", "work", "once"], ["Plan the week on Monday", "work", "week", 1], ["Do the hardest task first", "work", "week", 5], ["Take a real lunch break", "work", "week", 5],
		["Make something: draw, sew, build", "fun", "week", 1], ["Visit 6 new places", "fun", "total", 6, "places", 1], ["See 12 films I always wanted to see", "fun", "total", 12, "films", 1], ["Take a photo a day", "fun", "week", 7], ["Play a board game", "fun", "week", 1], ["Try 12 new recipes", "fun", "total", 12, "recipes", 1], ["Go to a concert", "fun", "once"]
	].map(function (a) { return { t: a[0], c: a[1], k: a[2], n: a[3] || 1, u: a[4] || "", step: a[5] || 1 }; });
	function cat(id) { return CATS.filter(function (c) { return c.id === id; })[0] || CATS[CATS.length - 1]; }
	var api = { key: key, parse: parse, today: today, add: add, diff: diff, monday: monday, planYear: planYear, sum: sum, weekDone: weekDone, streak: streak, best: best, progress: progress, num: num, fmt: fmt, rhythm: rhythm, goal: goal, state: state, ics: ics, CATS: CATS, IDEAS: IDEAS, cat: cat };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.NR = api;
})(typeof window !== "undefined" ? window : globalThis);
