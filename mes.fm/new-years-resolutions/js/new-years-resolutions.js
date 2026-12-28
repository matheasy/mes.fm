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

/* MES New Year's Resolutions -- mes.fm/new-years-resolutions (UI; rules in lib.js, global NR). Notes: claude-notes/new-years-resolutions.md
 * Everything is kept in localStorage "mes-new-years-resolutions:v1" = NR.state. Debug: window.__nr = {S, today(day), render} */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); }, root = $("nr"); if (!root || !window.NR) return;
	var KEY = "mes-new-years-resolutions:v1", fake = "", S, year, open = {}, edit = null, catF = "", still = window.matchMedia && matchMedia("(prefers-reduced-motion:reduce)").matches;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function T() { return fake || NR.today(); }
	function toast(m, undo) { var t = $("nr-toast"); t.innerHTML = esc(m); t.style.pointerEvents = undo ? "auto" : ""; if (undo) { var b = document.createElement("button"); b.type = "button"; b.textContent = "Undo"; b.style.cssText = "margin-left:.8em;background:transparent;border:1px solid #fff;color:#fff;border-radius:1em;padding:.2em .8em;cursor:pointer"; b.onclick = function () { undo(); t.classList.remove("tu-toast--show"); }; t.appendChild(b); } t.classList.add("tu-toast--show"); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("tu-toast--show"); t.style.pointerEvents = ""; }, undo ? 6000 : 2200); }
	function load() { var o = null; try { o = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {} S = NR.state(o, T()); }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("This browser does not let the page save. Your goals will be lost when you close it."); } }
	load(); year = NR.planYear(T()); if (!S.goals.some(function (g) { return g.y === year; }) && S.goals.some(function (g) { return g.y === year - 1; })) year = +T().slice(0, 4);
	addEventListener("storage", function (e) { if (e.key === KEY) { load(); render(); } });
	function mine() { return S.goals.filter(function (g) { return g.y === year; }); }
	function find(id) { return S.goals.filter(function (g) { return g.id === id; })[0]; }
	function day(k, o) { return NR.parse(k).toLocaleDateString(undefined, Object.assign({ timeZone: "UTC" }, o)); }

	/* ---------- the goals ---------- */
	var CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l5 5L20 7" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
	function plural(n, w) { return NR.fmt(n) + " " + w + (n === 1 ? "" : "s"); }
	function yearSvg(g) {   // one square a day, a column a week
		var a = g.y + "-01-01", b = g.y + "-12-31", m0 = NR.monday(a), k = a, t = T(), h = "", mx = 1, x, y, v; for (x in g.log) mx = Math.max(mx, g.log[x]);
		for (; k <= b; k = NR.add(k, 1)) { x = Math.floor(NR.diff(m0, k) / 7) * 11 + 2; y = ((NR.parse(k).getUTCDay() + 6) % 7) * 11 + 13; v = g.log[k] || 0; h += '<rect data-d="' + k + '" x="' + x + '" y="' + y + '" width="9" height="9" rx="2" ' + (v ? 'style="fill:var(--c);fill-opacity:' + (g.k === "total" ? (.4 + .6 * v / mx).toFixed(2) : 1) + '"' : 'class="' + (k > t ? "nr-cx" : "nr-c0") + '"') + "><title>" + esc(day(k, { weekday: "short", day: "numeric", month: "short" })) + (v ? g.k === "total" ? ": " + NR.fmt(v) + " " + esc(g.u) : ": done" : "") + "</title></rect>"; if (k.slice(8) === "01") h += '<text x="' + x + '" y="8">' + esc(day(k, { month: "short" })) + "</text>"; }
		return '<div class="nr-year"><svg viewBox="0 0 586 92" role="img" aria-label="The year day by day">' + h + "</svg></div>";
	}
	function card(g) {
		var t = T(), c = NR.cat(g.c), p = NR.progress(g, t), s = NR.streak(g, t), on = g.k === "once" ? !!g.done : g.log[t] > 0, live = t >= g.s && t <= g.y + "-12-31", i, k, h, d = "";
		h = '<article class="nr-g" data-id="' + g.id + '" style="--c:' + c.c + '"><div class="nr-g__top"><button type="button" class="nr-tick" data-a="tick" aria-pressed="' + on + '" aria-label="' + (g.k === "total" ? "Add " + NR.fmt(g.step) + " " + esc(g.u) : on ? "Done, tap to undo" : "Mark as done " + (g.k === "once" ? "" : "today")) + '">' + (g.k === "total" ? "+" + NR.fmt(g.step) : on ? CHECK : "") + '</button><div class="nr-g__t"><b>' + c.i + " " + esc(g.t) + "</b><small>" + esc(NR.rhythm(g)) + (g.cue ? " · " + esc(g.cue) : "") + "</small></div></div>";
		if (g.k !== "once") {
			h += '<div class="nr-bar"><i style="width:' + (p.f * 100).toFixed(1) + '%"></i>' + (p.pace !== null && p.expect < p.target ? '<u style="left:' + Math.min(100, p.expect / p.target * 100).toFixed(1) + '%" title="Where an even pace would be today"></u>' : "") + '</div><div class="nr-stat"><span><b>' + NR.fmt(p.done) + "</b> of " + NR.fmt(p.target) + " " + esc(g.k === "total" ? g.u : "times") + "</span>";
			if (p.f >= 1) h += "<span>🏆 Goal reached</span>"; else if (p.pace !== null) h += "<span>" + (p.pace > 0 ? "▲ ahead" : p.pace < 0 ? "▼ behind" : "● on track") + "</span>";
			if (s) h += "<span>🔥 " + plural(s.n, s.u) + " in a row</span>" + (g.n < 7 && live ? "<span>" + NR.weekDone(g, t) + " of " + g.n + " this week</span>" : "") + (NR.best(g) > s.n ? "<span>best " + NR.best(g) + "</span>" : ""); h += "</div>";
			if (!live && t < g.s) h += '<div class="nr-stat"><span>Starts in ' + plural(NR.diff(t, g.s), "day") + ' (' + esc(day(g.s, { day: "numeric", month: "long" })) + ")</span></div>";
			if (g.k === "week") { for (i = 6; i >= 0; i--) { k = NR.add(t, -i); d += '<button type="button" data-d="' + k + '" class="' + (g.log[k] ? "is-on" : "") + (i ? "" : " is-today") + '" aria-pressed="' + !!g.log[k] + '" aria-label="' + esc(day(k, { weekday: "long", day: "numeric", month: "long" })) + '"><i>' + (g.log[k] ? "✓" : "") + "</i>" + esc(i ? day(k, { weekday: "short" }) : "Today") + "</button>"; } h += '<div class="nr-days">' + d + "</div>"; }
			if (open[g.id] === "amt") h += '<div class="nr-amt"><input class="tu-input" inputmode="decimal" aria-label="Total for today" value="' + (g.log[t] || "") + '" placeholder="0"><span>' + esc(g.u) + ' today</span><button type="button" class="tu-btn" data-a="amtok">Set</button></div>';
			if (open[g.id] === "year") h += yearSvg(g);
		} else h += '<div class="nr-stat" style="margin-top:.6em"><span>' + (g.done ? "Done on " + esc(day(g.done, { day: "numeric", month: "long" })) : "Tap the circle when you have done it") + "</span></div>";
		return h + '<div class="nr-act">' + (g.k !== "once" ? '<button type="button" data-a="year">' + (open[g.id] === "year" ? "Hide the year" : "Whole year") + "</button>" : "") + (g.k === "total" ? '<button type="button" data-a="amt">Type a number</button>' : "") + '<button type="button" data-a="ics">Remind me</button><button type="button" data-a="edit">Change</button><button type="button" data-a="del">Remove</button></div></article>';
	}
	function render() {
		var t = T(), gs = mine(), ys = {}, ty = +t.slice(0, 4), py = NR.planYear(t), a, left = NR.diff(t, year + "-12-31"), before = t < year + "-01-01"; ys[ty] = ys[py] = ys[year] = 1; S.goals.forEach(function (g) { ys[g.y] = 1; }); ys = Object.keys(ys).sort();
		$("nr-title").textContent = "My " + year + " resolutions"; $("nr-years").innerHTML = ys.map(function (y) { return '<button type="button" data-y="' + y + '" aria-pressed="' + (+y === year) + '">' + y + "</button>"; }).join("");
		$("nr-goals").innerHTML = gs.map(card).join(""); $("nr-empty").hidden = !!gs.length; a = gs.filter(function (g) { return g.k === "week"; }); var due = a.filter(function (g) { return t >= g.s && !g.log[t]; }).length, prev = S.goals.filter(function (g) { return g.y === year - 1; });
		$("nr-sum").innerHTML = (gs.length ? before ? "<b>" + plural(NR.diff(t, year + "-01-01"), "day") + "</b> until " + year + ". " + plural(gs.length, "goal") + ' ready. <a href="/new-year-countdown">See the countdown</a>' : year < ty ? "The year " + year + " in review: " + gs.filter(function (g) { return NR.progress(g, t).f >= 1; }).length + " of " + plural(gs.length, "goal") + " reached." : esc(day(t, { weekday: "long", day: "numeric", month: "long" })) + ": " + (a.length ? due ? "<b>" + due + "</b> of " + plural(a.length, "habit") + " still open today." : "<b>all habits done today.</b>" : "") + " " + plural(left, "day") + " left in " + year + "." : "") + (prev.length && !gs.length ? '<button type="button" class="tu-btn" id="nr-copy">Bring over my ' + (year - 1) + " goals</button>" : "");
		if ($("nr-copy")) $("nr-copy").onclick = function () { prev.forEach(function (g) { var n = JSON.parse(JSON.stringify(g)); n.id = ""; n.y = year; n.s = ""; n.log = {}; n.done = ""; S.goals.push(NR.goal(n, t)); }); save(); render(); };
		[].forEach.call(root.querySelectorAll(".nr-year"), function (d) { d.scrollLeft = NR.diff(year + "-01-01", t) / 7 * 11 - d.clientWidth / 2; });   // today in the middle on a phone
		paint();
	}
	$("nr-years").onclick = function (e) { var b = e.target.closest("[data-y]"); if (b) { year = +b.dataset.y; if (!edit) $("nr-s").value = startDay(); render(); } };
	function startDay() { var t = T(); return t > year + "-01-01" && t <= year + "-12-31" ? t : year + "-01-01"; }
	function toggle(g, k) { if (k > T()) { toast("That day is still to come"); return; } if (g.log[k]) delete g.log[k]; else { g.log[k] = g.k === "total" ? g.step : 1; if (k < g.s) g.s = k < g.y + "-01-01" ? g.s : k; } }
	$("nr-goals").onclick = function (e) {
		var el = e.target.closest("[data-id]"), g = el && find(el.dataset.id), b = e.target.closest("[data-a]"), d = e.target.closest("[data-d]"), t = T(), f0; if (!g) return;
		f0 = NR.progress(g, t).f; var s0 = NR.streak(g, t);
		if (d) { toggle(g, d.dataset.d); after(); return; } if (!b) return;
		switch (b.dataset.a) {
			case "tick": if (g.k === "once") g.done = g.done ? "" : t; else if (g.k === "total") { g.log[t] = Math.round(((g.log[t] || 0) + g.step) * 100) / 100; toast("Added " + NR.fmt(g.step) + " " + g.u, function () { var v = Math.round((g.log[t] - g.step) * 100) / 100; if (v > 0) g.log[t] = v; else delete g.log[t]; save(); render(); }); } else toggle(g, t); after(); break;
			case "year": open[g.id] = open[g.id] === "year" ? "" : "year"; render(); break;
			case "amt": open[g.id] = open[g.id] === "amt" ? "" : "amt"; render(); var i = root.querySelector('[data-id="' + g.id + '"] .nr-amt input'); if (i) { i.focus(); i.select(); } break;
			case "amtok": setAmt(g, el); break;
			case "ics": remind(g); break;
			case "edit": startEdit(g); break;
			case "del": var ix = S.goals.indexOf(g); S.goals.splice(ix, 1); if (edit === g.id) stopEdit(); save(); render(); toast("Removed", function () { S.goals.splice(ix, 0, g); save(); render(); }); break;
		}
		function after() { save(); render(); var p = NR.progress(g, t), s = NR.streak(g, t); if (p.f >= 1 && f0 < 1) party(160); else if (s && s0 && s.n > s0.n && (s.u === "week" || s.n % 7 === 0)) party(50); }
	};
	function setAmt(g, el) { var v = NR.num(el.querySelector(".nr-amt input").value || "0"), t = T(); if (!(v >= 0)) { toast("Please type a number"); return; } var f0 = NR.progress(g, t).f; if (v) g.log[t] = v; else delete g.log[t]; open[g.id] = ""; save(); render(); if (NR.progress(g, t).f >= 1 && f0 < 1) party(160); }
	$("nr-goals").addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.closest(".nr-amt") && e.target.tagName === "INPUT") { var el = e.target.closest("[data-id]"); setAmt(find(el.dataset.id), el); } });
	function dl(blob, n) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = n; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }
	function remind(g) { var h = prompt("At what time should your calendar remind you? (24-hour clock, e.g. 07:30)", "08:00"), m = /^\s*(\d{1,2})[:.h]?(\d\d)?\s*$/.exec(h || ""); if (!h) return; if (!m || +m[1] > 23 || +(m[2] || 0) > 59) { toast("Please type a time like 07:30"); return; } dl(new Blob([NR.ics(g, (m[1].length < 2 ? "0" : "") + m[1] + ":" + (m[2] || "00"), T())], { type: "text/calendar" }), "resolution.ics"); toast("Calendar file saved: open it to add the reminder"); }
	function party(n) {
		if (still) return; var c = document.createElement("canvas"), x, P = [], t0 = performance.now(), W = c.width = innerWidth, H = c.height = innerHeight; c.className = "nr-conf"; (document.querySelector("#nr .mes-pfill") || root).appendChild(c); x = c.getContext("2d");
		for (var i = 0; i < n; i++) P.push({ x: W * Math.random(), y: -20 - Math.random() * H * .3, v: 200 + Math.random() * 260, w: Math.random() * 6, c: NR.CATS[i % NR.CATS.length].c, r: 5 + Math.random() * 6 });
		(function f(t) { var s = (t - t0) / 1000; x.clearRect(0, 0, W, H); P.forEach(function (p) { x.save(); x.translate(p.x + Math.sin(s * 3 + p.w) * 24, p.y + p.v * s); x.rotate(s * 4 + p.w); x.fillStyle = p.c; x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); x.restore(); }); if (s < 4) requestAnimationFrame(f); else c.remove(); })(t0);
	}

	/* ---------- add / change ---------- */
	var K = "week";
	$("nr-c").innerHTML = NR.CATS.map(function (c) { return '<option value="' + c.id + '">' + c.i + " " + c.n + "</option>"; }).join(""); $("nr-c").value = "own"; if (window.MESSelect) MESSelect.enhance($("nr-c"), { placeholder: "Search…", noun: "kinds" });
	function kind(k) { K = k; [].forEach.call($("nr-k").children, function (b) { b.setAttribute("aria-pressed", String(b.dataset.k === k)); }); root.querySelector(".nr-w").hidden = k !== "week"; root.querySelector(".nr-tt").hidden = k !== "total"; }
	$("nr-k").onclick = function (e) { var b = e.target.closest("[data-k]"); if (b) kind(b.dataset.k); };
	$("nr-n").oninput = function () { $("nr-nv").textContent = NR.rhythm({ k: "week", n: +this.value }); };
	function fill(o) { $("nr-t").value = o.t || ""; kind(o.k || "week"); $("nr-n").value = o.k === "week" ? o.n : 3; $("nr-n").oninput(); $("nr-total").value = o.k === "total" ? o.n : ""; $("nr-u").value = o.u || ""; $("nr-step").value = o.k === "total" ? o.step : ""; $("nr-cue").value = o.cue || ""; $("nr-c").value = o.c || "own"; $("nr-s").value = o.s || startDay(); }
	function startEdit(g) { edit = g.id; fill(g); $("nr-ft").textContent = "Change this goal"; $("nr-go").textContent = "Save"; $("nr-cancel").hidden = false; if (window.MESPanel) MESPanel.close(); $("nr-form").scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" }); $("nr-t").focus({ preventScroll: true }); }
	function stopEdit() { edit = null; fill({}); $("nr-ft").textContent = "Add a goal"; $("nr-go").textContent = "Add goal"; $("nr-cancel").hidden = true; }
	$("nr-cancel").onclick = stopEdit;
	$("nr-form").onsubmit = function (e) {
		e.preventDefault(); var old = edit && find(edit), o = { t: $("nr-t").value, k: K, n: K === "week" ? +$("nr-n").value : NR.num($("nr-total").value), u: $("nr-u").value, step: NR.num($("nr-step").value) || 1, cue: $("nr-cue").value, c: $("nr-c").value, s: $("nr-s").value, y: year };
		if (!o.t.trim()) { toast("Write what you want to do first"); $("nr-t").focus(); return; } if (K === "total" && !(o.n > 0)) { toast("How many this year? Type a number"); $("nr-total").focus(); return; }
		if (old) { o.id = old.id; o.log = old.log; o.done = old.done; o.y = old.y; S.goals[S.goals.indexOf(old)] = NR.goal(o, T()); } else { if (S.goals.length >= 60) { toast("That is enough goals: 60 is the limit"); return; } S.goals.push(NR.goal(o, T())); }
		save(); stopEdit(); render(); toast(old ? "Saved" : "Added to your " + year + " resolutions"); if (!old) $("nr-main").scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
	};
	function ideas() {
		$("nr-cats").innerHTML = [{ id: "", n: "All", i: "" }].concat(NR.CATS.filter(function (c) { return c.id !== "own"; })).map(function (c) { return '<button type="button" class="tu-chip" data-c="' + c.id + '" aria-pressed="' + (c.id === catF) + '">' + (c.i ? c.i + " " : "") + c.n + "</button>"; }).join("");
		var q = $("nr-q").value.trim().toLowerCase(); $("nr-ideas").innerHTML = NR.IDEAS.map(function (x, i) { var c = NR.cat(x.c); return (catF && x.c !== catF) || (q && (x.t + " " + c.n).toLowerCase().indexOf(q) < 0) ? "" : '<button type="button" data-i="' + i + '" style="--c:' + c.c + '">' + c.i + " " + esc(x.t) + "<small>" + esc(NR.rhythm(x)) + "</small></button>"; }).join("") || "<p>No idea found. Write your own above.</p>";
	}
	$("nr-q").oninput = ideas; $("nr-cats").onclick = function (e) { var b = e.target.closest("[data-c]"); if (b) { catF = b.dataset.c; ideas(); } };
	function take(i) { if (edit) stopEdit(); fill(NR.IDEAS[i]); $("nr-form").scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" }); toast("Change it to fit you, then press Add goal"); }
	$("nr-ideas").onclick = function (e) { var b = e.target.closest("[data-i]"); if (b) take(+b.dataset.i); };
	$("nr-luck").onclick = function () { take(Math.floor(Math.random() * NR.IDEAS.length)); };

	/* ---------- the card (A4) ---------- */
	var TH = { night: { n: "Night sky", bg: ["#0a0d33", "#3b2a6b"], ink: "#ffffff", hi: "#ffd873", ln: "rgba(255,255,255,.55)" }, paper: { n: "Paper", bg: ["#fffdf6", "#f6efdd"], ink: "#2b2620", hi: "#a3541a", ln: "#a89c86" }, mint: { n: "Mint", bg: ["#e5f6ee", "#c5e8da"], ink: "#143d30", hi: "#0c7a55", ln: "#5f9c86" }, sunrise: { n: "Sunrise", bg: ["#fff1df", "#ffc6b3"], ink: "#4a2130", hi: "#b7305f", ln: "#b9808a" }, ink: { n: "Save ink", bg: ["#ffffff", "#ffffff"], ink: "#111111", hi: "#111111", ln: "#777777" } };
	$("nr-th").innerHTML = Object.keys(TH).map(function (k) { return '<button type="button" class="tu-chip" data-t="' + k + '">' + TH[k].n + "</button>"; }).join("");
	$("nr-th").onclick = function (e) { var b = e.target.closest("[data-t]"); if (b) { S.th = b.dataset.t; save(); paint(); } };
	$("nr-name").value = S.name; $("nr-name").oninput = function () { S.name = this.value; save(); paint(); };
	function wrap(g, s, w) { var out = [], l = ""; s.split(/\s+/).forEach(function (x) { while (g.measureText(x).width > w && x.length > 1) { var n = x.length; while (n > 1 && g.measureText(x.slice(0, n)).width > w) n--; if (l) { out.push(l); l = ""; } out.push(x.slice(0, n)); x = x.slice(n); } var z = l ? l + " " + x : x; if (g.measureText(z).width > w && l) { out.push(l); l = x; } else l = z; }); if (l) out.push(l); return out; }
	function paint() {
		var th = TH[S.th] || TH.night, c = $("nr-card"), g = c.getContext("2d"), W = c.width, H = c.height, F = "system-ui, -apple-system, 'Segoe UI', sans-serif", a = g.createLinearGradient(0, 0, 0, H), gs = mine().slice(0, 12), sample = !gs.length, i, r = 7;
		[].forEach.call($("nr-th").children, function (b) { b.setAttribute("aria-pressed", String(TH[S.th] ? b.dataset.t === S.th : b.dataset.t === "night")); });
		a.addColorStop(0, th.bg[0]); a.addColorStop(1, th.bg[1]); g.fillStyle = a; g.fillRect(0, 0, W, H);
		function rnd() { r = r * 16807 % 2147483647; return r / 2147483647; }
		if (S.th !== "ink") for (i = 0; i < 3; i++) { var bx = [170, 1080, 960][i], by = [180, 150, 330][i], R = [120, 140, 70][i]; g.globalAlpha = .55; for (var k = 0; k < 26; k++) { var an = k / 26 * 6.283, q = R * (.75 + rnd() * .3); g.strokeStyle = [th.hi, "#ff6f91", "#5fb8e6"][i]; g.lineWidth = 4; g.lineCap = "round"; g.beginPath(); g.moveTo(bx + Math.cos(an) * q * .45, by + Math.sin(an) * q * .45); g.lineTo(bx + Math.cos(an) * q, by + Math.sin(an) * q); g.stroke(); } } g.globalAlpha = 1;
		g.textAlign = "center"; g.fillStyle = th.hi; g.font = "800 210px " + F; g.fillText(year, W / 2, 300); g.fillStyle = th.ink; var nm = S.name.trim(), head = (nm ? nm + (/s$/i.test(nm) ? "’ " : "’s ") : "My ") + "resolutions", fs = 74; do { g.font = "600 " + fs + "px " + F; fs -= 4; } while (g.measureText(head).width > W - 160); g.fillText(head, W / 2, 400);
		if (sample) gs = [{ t: "Your goals appear here", k: "week", n: 3, c: "own", cue: "" }]; g.textAlign = "left"; var top = 480, room = (H - 130 - top) / Math.max(4, gs.length), big = Math.min(50, room * .3);
		gs.forEach(function (o, i) {
			var y = top + i * room, ct = NR.cat(o.c), L, m, once = o.k === "once", dot = Math.min(15, room * .1), size = big; do { g.font = "700 " + size + "px " + F; L = wrap(g, o.t, W - 300); size -= 3; } while (L.length > (room > 170 ? 2 : 1) && size > 18); if (L.length > 2) L = L.slice(0, 2);
			g.font = Math.min(76, room * .42) + "px " + F; g.fillText(ct.i, 90, y + room * .42); g.font = "700 " + (size + 3) + "px " + F; g.fillStyle = th.ink; L.forEach(function (l, j) { g.fillText(l, 210, y + big + j * (size + 3) * 1.12); }); m = y + big + (L.length - 1) * (size + 3) * 1.12;
			g.font = "400 " + Math.max(20, big * .56) + "px " + F; g.fillStyle = th.hi; var sub = NR.rhythm(o) + (o.cue ? " · " + o.cue : ""); while (g.measureText(sub).width > W - 300 && sub.length > 4) sub = sub.slice(0, -2).replace(/…?$/, "…"); g.fillText(sub, 210, m + big * .82);
			g.strokeStyle = th.ln; g.lineWidth = 3; for (k = 0; k < (once ? 1 : 12); k++) { g.beginPath(); g.arc(210 + dot + k * (dot * 2 + 22), m + big * .82 + dot + Math.min(24, room * .12), dot, 0, 7); g.stroke(); }
		});
		g.textAlign = "center"; g.fillStyle = th.ink; g.globalAlpha = .8; g.font = "400 28px " + F; g.fillText((mine().length > 12 ? "and " + (mine().length - 12) + " more · " : "") + "mes.fm/new-years-resolutions", W / 2, H - 48); g.globalAlpha = 1;
	}
	$("nr-print").onclick = function () { var i = $("nr-paper") || document.createElement("img"); i.id = "nr-paper"; i.alt = ""; i.onload = function () { document.body.classList.add("nr-printing"); window.print(); setTimeout(function () { document.body.classList.remove("nr-printing"); }, 500); }; document.body.appendChild(i); i.src = $("nr-card").toDataURL("image/png"); };
	$("nr-save").onclick = function () { $("nr-card").toBlob(function (b) { var n = "resolutions-" + year + ".png", f; try { f = new File([b], n, { type: "image/png" }); } catch (e) {} if (f && matchMedia("(pointer:coarse)").matches && navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f] }).catch(function () {}); else { dl(b, n); toast("Picture saved"); } }, "image/png"); };
	$("nr-exp").onclick = function () { dl(new Blob([JSON.stringify(S, null, 1)], { type: "application/json" }), "resolutions-copy.json"); toast("Copy saved"); };
	$("nr-imp").onclick = function () { $("nr-file").click(); };
	$("nr-file").onchange = function () { var f = this.files[0], inp = this; if (!f) return; f.text().then(function (x) { var n = NR.state(JSON.parse(x), T()), old = JSON.stringify(S), c = 0; n.goals.forEach(function (g) { var h = find(g.id); if (h) { Object.keys(g.log).forEach(function (k) { if (!h.log[k]) h.log[k] = g.log[k]; }); h.done = h.done || g.done; } else { S.goals.push(g); c++; } }); if (!S.name && n.name) { S.name = n.name; $("nr-name").value = n.name; } if (n.goals.length) year = n.goals[n.goals.length - 1].y; save(); render(); toast(n.goals.length ? "Opened: " + c + " new, " + (n.goals.length - c) + " brought together" : "No goals in this file", function () { S = NR.state(JSON.parse(old), T()); save(); render(); }); }).catch(function () { toast("This is not a copy from this page"); }).then(function () { inp.value = ""; }); };

	if (window.MESPanel) { MESPanel.add($("nr-main"), { bar: $("nr-head"), title: "My resolutions" }); MESPanel.add($("nr-cardbox"), { bar: root.querySelector(".nr-ch"), title: "Card" }); }
	fill({}); ideas(); render(); var seen = T(); setInterval(function () { if (T() !== seen) { seen = T(); render(); } }, 30000);
	window.__nr = { get S() { return S; }, today: function (d) { fake = d; year = NR.planYear(d); render(); }, render: render, party: party };
})();
