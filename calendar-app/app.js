/* MES Calendar, phone and desktop: tabs, sheets and the reminders. The arithmetic is in plan.js (CP); the month and year views are mes.fm/calendar's own
   script, loaded after this file, which asks MESCalApp.day(date) for the reminders of a day and offers MESCalView = {render, sel(), select(date)}.
   Alerts: window.MESAlerts = {state(), ask(), plan(items), keep(text), kept(), settings(), share(text), get(url), post(url, body), words} from phone.js or the desktop's page.js. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); }, root = $("cl"), A = window.MESAlerts || null, KEY = "mes-calendar-app:items", TABS = ["cal", "rem", "dates"], items = [], cache = {}, tab = "cal", open = null, h24 = null, draft = null, shown = null, note = null;
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function get(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } } function put(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } }
	function toast(t) { [].forEach.call(document.querySelectorAll(".ca-toast"), function (x) { x.remove(); }); var d = document.createElement("div"); d.className = "ca-toast"; d.setAttribute("role", "status"); d.textContent = t; root.appendChild(d); setTimeout(function () { d.remove(); }, 3800); }
	var BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V10.500a6 6 0 0 1 12 0V16l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0"/></svg>';

	/* ---------- the reminders ---------- */
	function read(text) { try { var d = JSON.parse(text || "null"); return d && Array.isArray(d.items) ? d.items.map(CP.clean).filter(Boolean) : null; } catch (e) { return null; } }
	function text() { return JSON.stringify({ v: 1, items: items }); }
	function byId(id) { return items.filter(function (x) { return x.id === id; })[0] || null; }
	function changed() { put(KEY, text()); if (A && A.keep) A.keep(text()); refresh(); replan(); }
	function refresh() { cache = {}; if (window.MESCalView) MESCalView.render(); list(); }
	function use24() { if (h24 == null) { try { h24 = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 === false; } catch (e) { h24 = false; } } return h24; }
	var planT = 0;
	function replan() { clearTimeout(planT); planT = setTimeout(function () { if (A) Promise.resolve(A.plan(items, { h24: use24() })).then(state, state); }, 150); }
	function state() { if (!A) return Promise.resolve(null); return Promise.resolve(A.state()).then(function (s) { note = s; if (s && typeof s.h24 === "boolean" && s.h24 !== h24) { h24 = s.h24; list(); } warn(); return s; }).catch(function () { }); }
	function warn() {
		var w = $("ca-warn"), any = items.some(function (x) { return !x.off && x.leads.length && CP.next(x, Date.now()); }), t = "";
		if (any && note && note.notes === "no") t = "<b>Notifications are off for MES Calendar</b>, so your reminders can't alert you.<br><button type='button' class='ca-b' data-set>Open settings</button>";
		else if (any && note && note.notes === "ask") t = "<b>MES Calendar may not send notifications yet</b>, so your reminders can't alert you.<br><button type='button' class='ca-b' data-ask>Allow notifications</button>";
		else if (any && note && note.exact === false) t = "This device does not let the app be exactly on time: alerts can be some minutes late. Allow “Alarms &amp; reminders” for MES Calendar in the settings.";
		w.innerHTML = t; w.hidden = !t;
	}
	/* permission is asked for with the first reminder that has an alert, never before */
	function permission(it) { if (!A || it.off || !it.leads.length) return Promise.resolve(); return state().then(function (s) { return s && s.notes === "ask" ? Promise.resolve(A.ask()).then(function (r) { note = r; warn(); if (r && r.notes === "no") toast("Saved, but without notifications it can't alert you."); }) : null; }); }

	/* ---------- on the calendar ---------- */
	function day(k) {
		var y = k.slice(0, 4), m = cache[y]; if (!m) { m = cache[y] = {}; var a = Date.UTC(+y, 0, 1) - 2 * 864e5, b = Date.UTC(+y + 1, 0, 1) + 2 * 864e5; if (+y >= 1900) CP.between(items, a, b).forEach(function (o) { (m[o.day] = m[o.day] || []).push({ t: o.it.title, k: "mine", gs: ["mine"], time: o.it.all ? "" : clock(o.ms), icon: "", ms: o.ms, id: o.it.id }); }); }
		return m[k] || [];
	}
	function clock(ms, tz) { var p = CK.partsIn(new Date(ms), tz || ""); return CP.clock(p, use24()); }
	function dateText(ms, tz, year) { return MESZone.text(ms, tz || "", { weekday: "long", month: "long", day: "numeric", year: year === false ? undefined : "numeric" }); }

	/* ---------- the list ---------- */
	function left(ms) { if (ms <= 0) return "now"; var m = Math.ceil(ms / 6e4), d = Math.floor(m / 1440), h = Math.floor(m / 60); return d >= 1 ? d + (d === 1 ? " day" : " days") : h >= 1 ? h + " h " + (m % 60 ? m % 60 + " min" : "") : m + " min"; }
	function dayGap(ms) { var a = CK.partsIn(new Date(), ""), b = CK.partsIn(new Date(ms), ""); return CP.dn(b) - CP.dn(a); }
	function row(it, n) {
		var w = n ? CK.partsIn(new Date(n.ms), "") : RM.parseWall(it.t), mon = new Date(2024, w.mo - 1, 15).toLocaleDateString(undefined, { month: "short" }), sub = (it.all ? "Whole day" : n ? clock(n.ms) : CP.clock(w, use24())) + (it.tz && it.tz !== CP.here() ? " · set in " + CK.city(it.tz) + " time" : "") + (it.rep ? " · " + CP.repText(it) : "");
		var gap = n ? dayGap(n.ms) : 0, cd = !n ? "" : it.all ? (gap <= 0 ? "today" : gap === 1 ? "tomorrow" : gap + " days") : left(n.ms - Date.now());
		return '<button type="button" class="ca-row' + (n ? "" : " past") + '" data-rem="' + esc(it.id) + '"><span class="ca-tile"><b>' + esc(mon) + "</b><span>" + w.d + '</span></span><span class="ca-mid"><b>' + esc(it.title) + "</b><span>" + esc(sub) + "</span><span>" + (it.off || !it.leads.length ? "No alert" : "🔔 " + esc(it.leads.map(function (m) { return CP.leadText(it, m); }).join(", "))) + "</span></span>" + '<span class="ca-cd">' + esc(cd) + "</span></button>";
	}
	function list() {
		var now = Date.now(), q = $("ca-find").value.trim().toLowerCase(), G = [["Today", []], ["Tomorrow", []], ["Next 7 days", []], ["Later", []], ["Past", []]];
		$("ca-find").hidden = items.length < 10; if (items.length < 10) q = "";
		items.filter(function (x) { return !q || (x.title + " " + x.d).toLowerCase().indexOf(q) >= 0; }).map(function (x) { return [x, CP.next(x, now)]; }).sort(function (a, b) { return a[1] && b[1] ? a[1].ms - b[1].ms : a[1] ? -1 : b[1] ? 1 : a[0].t < b[0].t ? 1 : -1; })
			.forEach(function (p) { var g = p[1] ? dayGap(p[1].ms) : 0; G[!p[1] ? 4 : g <= 0 ? 0 : g === 1 ? 1 : g <= 7 ? 2 : 3][1].push(row(p[0], p[1])); });
		$("ca-list").innerHTML = items.length ? G.filter(function (g) { return g[1].length; }).map(function (g) { return '<h3 class="ca-grp"><span>' + g[0] + "</span>" + (g[0] === "Past" && !q ? '<button type="button" class="ca-b" data-clear>Clear past</button>' : "") + "</h3>" + g[1].join(""); }).join("") || '<p class="tu-note">Nothing found.</p>'
			: '<div class="ca-empty">' + BELL + "<p>No reminders yet. Make one here, press <b>＋ Reminder</b> on a day of the calendar, or press the bell beside a holiday or a full moon.</p><button type='button' class='ca-b ca-p' data-new>＋ New reminder</button></div>";
		$("ca-export").disabled = !items.length; warn();
	}

	/* ---------- tabs and sheets ---------- */
	function show(id) { if (TABS.indexOf(id) < 0) return; closeSheet(); tab = id; TABS.forEach(function (x) { $("p-" + x).hidden = x !== id; var t = $("tab-" + x); t.setAttribute("aria-selected", x === id ? "true" : "false"); t.tabIndex = x === id ? 0 : -1; }); [].forEach.call(document.querySelectorAll("[data-web]"), function (a) { a.style.order = a.dataset.web === id ? -1 : ""; }); put("mes-calendar-app:tab", id); if (id === "rem") { list(); state(); } window.dispatchEvent(new Event("mes-tab")); }
	var from = null;
	function sheet(id) { if (open) closeSheet(); from = document.activeElement; open = id; $("s-" + id).classList.add("open"); $("s-" + id).querySelector(".ca-in").scrollTop = 0; }
	function closeSheet() { if (!open) return false; var s = $("s-" + open); if (s.contains(document.activeElement)) document.activeElement.blur(); s.classList.remove("open", "fill"); open = null; shown = null; clearInterval(tick.t); if (from && from.isConnected && from.focus) from.focus({ preventScroll: true }); return true; }
	function back() { if (open === "view" && $("s-view").classList.contains("fill")) { $("s-view").classList.remove("fill"); return true; } return closeSheet(); }

	/* ---------- making and changing one ---------- */
	function wall() { return $("ed-date").value + "T" + ($("ed-time").value || "").slice(0, 5); }
	function pad(n) { return (n < 10 ? "0" : "") + n; }
	function soon(min) { var p = CK.partsIn(new Date(Date.now() + min * 6e4), $("ed-tz").value || ""); return [p.y + "-" + pad(p.mo) + "-" + pad(p.d), pad(p.h) + ":" + pad(p.m)]; }
	function plus(d, n) { var w = CP.ofDn(CP.dn(RM.parseWall(d + "T00:00")) + n); return CP.dayStr(w); }
	function zones() {
		var s = $("ed-tz"); if (s.options.length) return; var l = []; try { l = Intl.supportedValuesOf("timeZone"); } catch (e) { l = CK.POPULAR.slice(); } [CP.here(), "UTC"].forEach(function (z) { if (l.indexOf(z) < 0) l.push(z); });
		s.innerHTML = l.sort().map(function (z) { return '<option value="' + esc(z) + '">' + esc(z.replace(/_/g, " ").replace(/\//g, " / ")) + "</option>"; }).join(""); if (window.MESSelect) MESSelect.enhance(s, { placeholder: "Search a city…", noun: "time zones" });
	}
	function zone(z) { zones(); var s = $("ed-tz"); z = z || CP.here(); if (![].some.call(s.options, function (o) { return o.value === z; })) s.add(new Option(z.replace(/_/g, " "), z)); s.value = z; s.dispatchEvent(new Event("change", { bubbles: true })); }
	function edit(it, isNew) {
		draft = { id: it.id, added: it.added, leads: it.leads.slice(), isNew: isNew, off: it.off }; sheet("edit");
		$("ed-h").textContent = isNew ? "New reminder" : "Change the reminder"; $("ed-title").value = it.title === "Reminder" && isNew ? "" : it.title; $("ed-date").value = it.t.slice(0, 10); $("ed-time").value = it.t.slice(11); $("ed-all").checked = !!it.all; $("ed-until").value = it.until; $("ed-url").value = it.u; $("ed-d").value = it.d;
		if (![].some.call($("ed-len").options, function (o) { return +o.value === it.len; })) $("ed-len").add(new Option(it.len + " min", it.len)); $("ed-len").value = String(it.len); $("ed-own").hidden = true; zone(it.tz); reps(it.rep); $("ed-more").open = !!(it.u || it.d || (it.tz && it.tz !== CP.here())); var w = document.querySelector("#s-edit .mes-when__in"); if (w) { w.value = ""; w.dispatchEvent(new Event("input")); } leads(); say(); if (isNew && matchMedia("(hover:hover)").matches) $("ed-title").focus();
	}
	function make(o) { var t = soon(60), d = window.MESCalView && MESCalView.sel(), today = t[0]; o = o || {}; edit(Object.assign({ id: CP.newId(), title: "", t: (o.day || (tab === "cal" && d && d >= plus(today, 0) ? d : today)) + "T" + (tab === "cal" && d && d > today ? "09:00" : t[1].slice(0, 3) + "00"), tz: "", all: 0, rep: "", until: "", leads: [15, 0], len: 30, u: "", d: "", off: 0, added: Date.now() }, o), true); }
	function reps(v) { var s = $("ed-rep"), t = RM.parseWall(wall()) ? wall() : CP.dayStr(CP.ofDn(0)) + "T09:00"; v = v == null ? s.value : v; s.innerHTML = CP.REPS.map(function (r) { return '<option value="' + r + '">' + esc(CP.repText({ rep: r, t: t, until: "" })) + "</option>"; }).join(""); s.value = v; $("ed-untilf").hidden = !v; }
	function leads() {
		var all = $("ed-all").checked, L = (all ? [0, 1440, 2880, 10080] : [0, 5, 15, 30, 60, 120, 1440]); if (all) draft.leads = draft.leads.filter(function (m) { return m % 1440 === 0; }); draft.leads.forEach(function (m) { if (L.indexOf(m) < 0) L.push(m); }); L.sort(function (a, b) { return a - b; });
		$("ed-leads").innerHTML = L.map(function (m) { var t = CP.leadText({ all: all }, m); return '<button type="button" class="tu-chip" data-lead="' + m + '" aria-pressed="' + (draft.leads.indexOf(m) >= 0) + '">' + esc(t.charAt(0).toUpperCase() + t.slice(1)) + "</button>"; }).join("") + '<button type="button" class="tu-chip" data-own>Other…</button>';
		$("ed-timel").textContent = all ? "Alert at" : "Time"; $("ed-tzf").hidden = $("ed-lenf").hidden = all; $("ed-ownu").querySelectorAll("option").forEach(function (o) { o.disabled = o.hidden = all && o.value !== "1440"; }); if (all) $("ed-ownu").value = "1440"; [].forEach.call($("ed-quick").children, function (b) { b.hidden = all && /^[mh]/.test(b.dataset.q); });
	}
	function value() { var all = $("ed-all").checked, r = $("ed-rep").value; return CP.clean({ id: draft.id, added: draft.added, title: $("ed-title").value, t: wall(), tz: all ? "" : $("ed-tz").value, all: all, rep: r, until: r ? $("ed-until").value : "", leads: draft.leads, len: +$("ed-len").value, u: $("ed-url").value, d: $("ed-d").value }); }
	function say() {
		var it = value(), s = $("ed-say"); if (!it) { s.textContent = "Pick a date and a time."; return; } var n = CP.next(it, Date.now()); if (!n || (!it.all && n.ms <= Date.now())) { s.textContent = "That time has already passed."; return; }
		s.textContent = (it.rep ? "Next: " : "") + dateText(n.ms) + (it.all ? "" : ", " + clock(n.ms) + (it.tz && it.tz !== CP.here() ? " where you are" : "")) + (it.rep ? ". " + CP.repText(it) : "") + (it.leads.length ? "." : ". No alert is chosen.");
	}
	/* words typed but not used yet: Save uses them, unless a date, a time or a button was chosen after them */
	var words = null, used = ""; function taken() { if (words) used = words.input.value; }
	function saveEdit(e) {
		e.preventDefault(); if (words && words.input.value.trim() && words.input.value !== used) { words.render(); words.apply(); if (words.input.value !== used) { toast("The time in words was not understood. Change it or empty that box."); words.input.focus(); return; } } var it = value(); if (!it) { toast("Pick a date and a time first."); return; } if ($("ed-url").value.trim() && !it.u) { toast("That link does not look like a web address."); $("ed-more").open = true; return; }
		var nx = CP.next(it, Date.now()); if (!it.rep && draft.isNew && (!nx || (!it.all && nx.ms <= Date.now()))) { toast("That time has already passed."); return; }
		var old = byId(it.id); if (old) items[items.indexOf(old)] = it; else items.push(it); closeSheet(); changed(); toast(old ? "Changed" : "Saved: " + it.title); permission(it).then(replan);
	}

	/* ---------- one reminder ---------- */
	function view(it, foreign) {
		sheet("view"); shown = { it: it, foreign: foreign }; var n = CP.next(it, Date.now()), w = n || { ms: CP.utc(RM.parseWall(it.t), it.tz || CP.here()) }, far = it.tz && it.tz !== CP.here();
		$("vw-edit").hidden = !!foreign; $("ca-view").innerHTML = "<h2>" + esc(it.title) + '</h2><div class="vw-cd" id="vw-cd"></div><p class="vw-when">' + esc(dateText(w.ms) + (it.all ? "" : ", " + clock(w.ms))) + "</p>" + (far ? '<p class="tu-note">' + esc("That is " + clock(w.ms, it.tz) + " on " + dateText(w.ms, it.tz, false) + " in " + CK.city(it.tz) + ".") + "</p>" : "") + (it.rep ? '<p class="tu-note">' + esc(CP.repText(it)) + "</p>" : "") + '<p class="tu-note vw-al">' + (it.leads.length && !it.off ? "🔔 " + esc(it.leads.map(function (m) { return CP.leadText(it, m); }).join(", ")) : "No alert") + "</p>"
			+ (it.u ? '<a class="ca-b ca-p vw-go" target="_blank" rel="noopener" href="' + esc(it.u) + '">Open ' + esc(RM.host(it.u) || "the link") + "</a>" : "") + (it.d ? '<div class="vw-notes">' + esc(it.d) + "</div>" : "")
			+ '<div class="vw-act">' + (foreign ? '<button type="button" class="ca-b ca-p" data-act="keep">Remind me</button><button type="button" class="ca-b" data-act="change">Change it first</button>' : '<button type="button" class="ca-b" data-act="short">Share a short link</button><button type="button" class="ca-b" data-act="long">Share the full link</button>') + '<button type="button" class="ca-b" data-act="ics">Calendar file (.ics)</button><a class="ca-b" target="_blank" rel="noopener" href="' + esc(RM.googleUrl(CP.toEvent(it, Date.now()))) + '">Google Calendar</a>' + (foreign ? "" : '<button type="button" class="ca-b" data-act="copy">Make a copy</button><button type="button" class="ca-b ca-x" data-act="del">Delete</button>') + "</div>";
		tick(); clearInterval(tick.t); tick.t = setInterval(tick, 1000);
	}
	function tick() {
		if (!shown || !$("vw-cd")) return; var it = shown.it, now = Date.now(), n = CP.next(it, now), b = $("vw-cd"); if (!n) { b.innerHTML = '<span class="vw-now">This is over</span>'; return; }
		if (it.all ? dayGap(n.ms) <= 0 : n.ms <= now) { b.innerHTML = '<span class="vw-now">' + (it.all ? "Today" : "Happening now") + "</span>"; return; }
		if (it.all) { var g = dayGap(n.ms); b.innerHTML = "<span><b>" + g + "</b><i>" + (g === 1 ? "day" : "days") + "</i></span>"; return; }
		var c = RM.countdown(n.ms - now); b.innerHTML = [[c.d, c.d === 1 ? "day" : "days"], [c.h, c.h === 1 ? "hour" : "hours"], [c.m, "min"], [c.s, "sec"]].filter(function (x, i) { return i || x[0]; }).map(function (x) { return "<span><b>" + x[0] + "</b><i>" + x[1] + "</i></span>"; }).join("");
	}
	function send(t, what) { if (A && A.share) return Promise.resolve(A.share(t)).then(function (r) { if (r !== "copied") return; toast(what + " copied"); }); return navigator.clipboard.writeText(t).then(function () { toast(what + " copied"); }, function () { toast(t); }); }
	function sharedAs(it) { return it.rep && it.rep !== "weekly" ? " (a link holds one date: the next one)" : ""; }
	function save(name, list) { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([CP.ics(list)], { type: "text/calendar;charset=utf-8" })); a.download = name.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 60) + ".ics"; if (window.MESSaveFile) MESSaveFile(a); else { document.body.appendChild(a); a.click(); a.remove(); } setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000); }
	function act(what, b) {
		var it = shown.it;
		if (what === "del") { if (b.dataset.sure) { items = items.filter(function (x) { return x.id !== it.id; }); closeSheet(); changed(); toast("Deleted: " + it.title); } else { b.dataset.sure = 1; b.textContent = "Press again to delete"; setTimeout(function () { if (b.isConnected) { delete b.dataset.sure; b.textContent = "Delete"; } }, 4000); } }
		else if (what === "ics") save(it.title, [it]); else if (what === "copy") { closeSheet(); edit(Object.assign({}, it, { id: CP.newId(), added: Date.now() }), true); } else if (what === "change") { closeSheet(); edit(it, true); }
		else if (what === "keep") { if (!CP.next(it, Date.now())) return toast("This is over already."); items.push(it); closeSheet(); changed(); show("rem"); toast("Saved: " + it.title); permission(it).then(replan); }
		else if (what === "long") send("https://mes.fm/reminder?" + RM.toQuery(CP.toEvent(it, Date.now())), "Link" + sharedAs(it));
		else if (what === "short") { b.disabled = true; b.textContent = "Making the link…"; var ev = CP.toEvent(it, Date.now()); A_post("https://mes.fm/api/reminder-link", RM.apiBody(ev)).then(function (r) { if (!r || !r.id) throw 0; return send("https://mes.fm/r/" + r.id, "Short link" + sharedAs(it)); }).catch(function () { toast("The short link needs a connection. The full link works without one."); }).then(function () { b.disabled = false; b.textContent = "Share a short link"; }); }
	}
	function A_get(u) { return A && A.get ? A.get(u) : fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
	function A_post(u, o) { return A && A.post ? A.post(u, o) : fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(o) }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }

	/* ---------- links from outside ---------- */
	function openText(t) {
		var r = CP.fromText(t), m = $("ln-msg"); if (!r) { if (open !== "link") { sheet("link"); $("ln-in").value = String(t || "").slice(0, 2000); } m.textContent = "There is no reminder link in that text. Links look like mes.fm/r/abc1234 or mes.fm/reminder?title=…"; return; }
		if (r.item) return foreign(r.item); if (open !== "link") { sheet("link"); $("ln-in").value = "https://mes.fm/r/" + r.short; } m.textContent = "Loading the reminder…";
		A_get("https://mes.fm/api/reminder-link?id=" + r.short).then(function (j) { var e = RM.fromApi(j), it = e && CP.fromEvent(e); if (!it) throw new Error("404"); foreign(it); }).catch(function (e) { m.textContent = /404/.test(e && e.message) ? "This link was not found: it may have expired (links are kept for a year after the event) or been mistyped." : "The reminder could not be loaded. Check your connection and press Open again."; });
	}
	function foreign(it) { var same = items.filter(function (x) { return x.title === it.title && x.t === it.t && x.tz === it.tz; })[0]; view(same || it, !same); }
	function openItem(id) { var it = byId(id); if (it) { show("rem"); view(it); } else show("rem"); }

	/* ---------- presses ---------- */
	root.addEventListener("click", function (e) {
		var t = e.target.closest && e.target.closest("button,a,[data-rem]"); if (e.target.classList && e.target.classList.contains("ca-sheet")) { if (open !== "edit") back(); return; } if (!t) return; var d = t.dataset;
		if (d.tab) show(d.tab); else if ("close" in d) back(); else if (d.rem) { var it = byId(d.rem); if (it) view(it); } else if ("new" in d) make(d.day ? { day: d.day } : null); else if (d.act) act(d.act, t);
		else if ("clear" in d) { var now = Date.now(), n = items.length; items = items.filter(function (x) { return CP.next(x, now); }); changed(); toast(n - items.length + " removed"); } else if ("ask" in d) Promise.resolve(A.ask()).then(function () { return state(); }).then(replan); else if ("set" in d) A.settings();
		else if (d.lead) { var m = +d.lead, i = draft.leads.indexOf(m); if (i < 0) { if (draft.leads.length >= 8) return toast("At most 8 alerts for one reminder."); draft.leads.push(m); } else draft.leads.splice(i, 1); leads(); say(); } else if ("own" in d) { $("ed-own").hidden = false; $("ed-ownn").focus(); }
		else if (d.q) quick(d.q); else if (d.bell) { var x = JSON.parse(d.bell), p = x.ms ? CK.partsIn(new Date(x.ms), "") : null; make({ title: x.t, day: x.k, all: p ? 0 : 1, t: p ? p.y + "-" + pad(p.mo) + "-" + pad(p.d) + "T" + pad(p.h) + ":" + pad(p.m) : x.k + "T09:00", leads: p ? [60, 0] : [1440, 0] }); }
	});
	function quick(q) { taken();
		var today = soon(0)[0]; if (q === "m15" || q === "h1") { var s = soon(q === "m15" ? 15 : 60); $("ed-date").value = s[0]; $("ed-time").value = s[1]; } else if (q === "d1" || q === "d7") $("ed-date").value = plus(today, +q.slice(1)); else { $("ed-time").value = q.slice(1) + ":00"; if (!$("ed-date").value) $("ed-date").value = today; if ($("ed-date").value === today && $("ed-time").value <= soon(0)[1]) $("ed-date").value = plus(today, 1); } reps(); say();
	}
	$("ca-jump").addEventListener("click", function () { sheet("jump"); }); $("ca-show").addEventListener("click", function () { sheet("show"); }); $("ca-paste").addEventListener("click", function () { sheet("link"); $("ln-in").value = ""; $("ln-msg").textContent = "Links look like mes.fm/r/abc1234 or mes.fm/reminder?title=…"; $("ln-in").focus(); });
	$("ca-lform").addEventListener("submit", function (e) { e.preventDefault(); openText($("ln-in").value); }); $("ln-in").addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); openText(this.value); } });
	$("ca-export").addEventListener("click", function () { save("MES Calendar reminders", items); }); $("ca-find").addEventListener("input", list); $("ca-form").addEventListener("submit", saveEdit);
	["ed-date", "ed-time", "ed-tz", "ed-rep", "ed-until", "ed-all"].forEach(function (id) { $(id).addEventListener("change", function () { if (id === "ed-date" || id === "ed-time") taken(); if (id === "ed-all") leads(); if (id !== "ed-until") reps(); say(); }); });
	$("ed-ownb").addEventListener("click", function () { var m = Math.round(+$("ed-ownn").value * +$("ed-ownu").value); if (!(m > 0 && m <= 86400)) return toast("At most 60 days before."); if (draft.leads.indexOf(m) < 0) draft.leads.push(m); $("ed-own").hidden = true; leads(); say(); });
	$("vw-edit").addEventListener("click", function () { var it = shown.it; closeSheet(); edit(it, false); }); $("vw-fill").addEventListener("click", function () { var on = $("s-view").classList.toggle("fill"); this.textContent = on ? "Leave" : "Fill window"; });
	new MutationObserver(function () { if (!$("s-view").classList.contains("fill")) $("vw-fill").textContent = "Fill window"; }).observe($("s-view"), { attributes: true, attributeFilter: ["class"] });
	/* the day and the list beside (or under) the month */
	/* with the side hidden, a pressed day opens as a sheet: the same card, moved */
	function side(on) { var d = $("cl-daysec"); if (on) $("ca-side").insertBefore(d, $("ca-side").firstChild); else $("ca-daybox").appendChild(d); root.classList.toggle("noside", !on); $("ca-sidebtn").setAttribute("aria-pressed", on ? "true" : "false"); put("mes-calendar-app:side", on ? "1" : "0"); } $("ca-sidebtn").addEventListener("click", function () { side(root.classList.contains("noside")); }); side(get("mes-calendar-app:side", "1") === "1");
	/* the edge between month and side panel: drag it, arrow keys, double-click = normal width; dragged almost shut it hides the panel */
	(function () {
		var g = $("ca-grip"), a = $("ca-side"), b = $("ca-body"), K = "mes-calendar-app:sidew", from = null, last = 0;
		function now() { return Math.round(a.getBoundingClientRect().width); }
		function tell() { var w = now(); g.setAttribute("aria-valuemin", 200); g.setAttribute("aria-valuemax", Math.max(200, b.clientWidth - 280)); g.setAttribute("aria-valuenow", w); }
		function width(w, keep) { if (w) root.style.setProperty("--ca-sw", Math.round(Math.max(200, Math.min(b.clientWidth - 280, w))) + "px"); else root.style.removeProperty("--ca-sw"); if (keep) put(K, w ? String(now()) : ""); tell(); }
		function end(e) { if (!from) return; var hide = from.w + from.x - last < 110; from = null; root.classList.remove("sizing"); if (hide && e.type === "pointerup") { width(+get(K, "") || 0); side(false); } else width(now(), true); }
		g.addEventListener("pointerdown", function (e) { if (e.button) return; e.preventDefault(); g.setPointerCapture(e.pointerId); from = { x: e.clientX, w: now(), moved: false }; last = e.clientX; root.classList.add("sizing"); });
		g.addEventListener("pointermove", function (e) { if (!from) return; last = e.clientX; if (Math.abs(last - from.x) > 3) from.moved = true; if (from.moved) width(from.w + from.x - last); });
		g.addEventListener("pointerup", function (e) { if (from && !from.moved) { from = null; root.classList.remove("sizing"); } else end(e); }); g.addEventListener("pointercancel", end);
		g.addEventListener("dblclick", function () { width(0, true); });
		g.addEventListener("keydown", function (e) { var s = e.shiftKey ? 80 : 20, d = { ArrowLeft: s, ArrowRight: -s }[e.key]; if (d) width(now() + d, true); else if (e.key === "Enter" || e.key === "Home") width(0, true); else return; e.preventDefault(); e.stopPropagation(); });
		var w = +get(K, ""); if (w > 0) root.style.setProperty("--ca-sw", w + "px"); g.addEventListener("focus", tell);
	})();
	$("cl-main").addEventListener("click", function (e) { if (root.classList.contains("noside") && e.target.closest(".cl-grid [data-k]")) setTimeout(function () { sheet("day"); }, 0); });
	$("ca-tabs").addEventListener("keydown", function (e) { var s = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!s || !e.target.dataset.tab) return; e.preventDefault(); e.stopPropagation(); show(TABS[(TABS.indexOf(tab) + s + 3) % 3]); $("tab-" + tab).focus(); });
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !document.querySelector(".ss-pop:popover-open") && back()) { e.preventDefault(); e.stopImmediatePropagation(); } else if ((e.key === "n" || e.key === "N") && !open && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName || "")) { e.preventDefault(); make(); } }, true);
	/* a new minute, a new day, coming back to the app */
	var dayNow = new Date().toDateString(); function wake() { var d = new Date().toDateString(); if (d !== dayNow) { dayNow = d; refresh(); replan(); } else if (tab === "rem" && !open) list(); } setInterval(wake, 30000);
	document.addEventListener("visibilitychange", function () { if (!document.hidden) { cache = {}; wake(); state(); replan(); } });
	window.addEventListener("storage", function (e) { if (e.key === KEY) { items = read(e.newValue) || items; refresh(); } });

	window.MESCalApp = {
		day: day, show: show, tab: function () { return tab; }, busy: function () { return tab !== "cal" || !!open; }, back: back, make: make, view: view, openText: openText, openItem: openItem, sheet: sheet, toast: toast, bell: BELL, items: function () { return items; }, replan: replan, state: state,
		bellFor: function (e, k) { return '<button type="button" class="ca-bell" aria-label="Remind me: ' + esc(e.t) + '" title="Remind me" data-bell="' + esc(JSON.stringify({ t: e.t, k: k, ms: e.ms || 0 })) + '">' + BELL + "</button>"; },
		mine: function (e) { return '<button type="button" class="ca-mine" data-rem="' + esc(e.id) + '"><b>' + esc(e.t) + "</b>" + (e.time ? " · " + esc(e.time) : "") + "</button>"; },
		exportAll: function () { if (items.length) save("MES Calendar reminders", items); }, set: function (l) { items = l.map(CP.clean).filter(Boolean); changed(); },
		start: function () {
			var mine = read(get(KEY, "")); items = mine || []; if (A && A.words) { $("ca-honest").textContent = A.words; $("ca-help-alerts").textContent = A.words; } if (window.MESWhen) words = MESWhen.attach({ mic: false, after: $("ed-when"), getZone: function () { return $("ed-tz").value || CP.here(); }, label: "Or type it in words", placeholder: "next Friday 3 pm, Dec 25", onApply: function (r) { taken(); if (r.zone && r.zone !== $("ed-tz").value && r.time) zone(r.zone); if (r.date) $("ed-date").value = r.date; if (r.time) { $("ed-time").value = r.time; if ($("ed-all").checked) { $("ed-all").checked = false; leads(); } } reps(); say(); } });
			show(get("mes-calendar-app:tab", "cal")); refresh();
			/* the web view's own store can be emptied by the system: the phone keeps a second copy */
			(!mine && A && A.kept ? Promise.resolve(A.kept()).then(function (t) { var l = read(t); if (l && l.length) { items = l; put(KEY, text()); refresh(); } }).catch(function () { }) : Promise.resolve()).then(function () { state(); replan(); });
		}
	};
})();
