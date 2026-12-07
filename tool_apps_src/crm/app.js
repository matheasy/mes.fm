/* MES CRM page (mes.fm/crm). Logic in lib.js (window.MESCRM). Data in localStorage "mes-crm:v1", view prefs "mes-crm:ui".
   Saving: cloud file (MESCloud, folder "MES Apps/CRM"), Hive (MESHiveStore app "mes-crm" name "all"), JSON backup files. */
(function () {
	"use strict";
	var M = window.MESCRM, root = document.getElementById("cr");
	if (!M || !root) return;
	function $(id) { return document.getElementById(id); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	var KEY = "mes-crm:v1", UKEY = "mes-crm:ui";
	var mock = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
	var db, ui = { tab: "today", tag: { contacts: "", companies: "" }, sort: { contacts: "name", companies: "name", deals: "val" }, ak: "", aopen: false };
	try { var u0 = JSON.parse(localStorage.getItem(UKEY) || "null"); if (u0) ui = Object.assign(ui, u0); } catch (e) { /* ignore */ }
	try { var raw = localStorage.getItem(KEY); db = raw ? M.normalize(JSON.parse(raw)) : null; } catch (e) { db = null; }
	var fresh = !db;
	if (!db) db = M.empty();
	var LOC = undefined;

	function toast(msg, undo) {
		var t = $("cr-toast"); if (!t) { t = document.createElement("div"); t.id = "cr-toast"; t.className = "tu-toast cr-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
		t.innerHTML = esc(msg) + (undo ? ' <button type="button" class="cr-undo">Undo</button>' : "");
		t.classList.add("tu-toast--show"); t.style.pointerEvents = undo ? "auto" : "none";
		if (undo) t.querySelector(".cr-undo").onclick = function () { undo(); t.classList.remove("tu-toast--show"); };
		clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("tu-toast--show"); }, undo ? 6000 : 2200);
	}
	function saveUi() { try { localStorage.setItem(UKEY, JSON.stringify(ui)); } catch (e) { /* ignore */ } }
	var onSave = [];
	function save() {
		try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast("Could not save in this browser (storage full?). Download a backup."); }
		onSave.forEach(function (f) { f(); });
	}
	function snapshot() { return JSON.stringify(db); }
	function undoTo(snap, what) { return function () { db = M.normalize(JSON.parse(snap)); save(); render(); toast(what + " undone"); }; }
	function changed() { save(); render(); }

	/* ---------- formatting ---------- */
	function money(v) { return M.money(v, db.cur, LOC); }
	function initials(n) { var p = String(n || "?").trim().split(/\s+/); return esc(((p[0] || "?")[0] + (p.length > 1 ? p[p.length - 1][0] : "")).toUpperCase()); }
	function hue(s) { var h = 0; s = String(s || ""); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
	function avatar(n) { return '<span class="cr-av" style="--h:' + hue(n) + '" aria-hidden="true">' + initials(n) + "</span>"; }
	function kindOf(k) { for (var i = 0; i < M.ACT_KINDS.length; i++) if (M.ACT_KINDS[i][0] === k) return M.ACT_KINDS[i]; return M.ACT_KINDS[3]; }
	function when(t) { var d = new Date(t); return d.toLocaleDateString(LOC, { month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" }); }
	function dueText(due) {
		var n = M.daysBetween(M.today(), due);
		if (n === 0) return "today"; if (n === 1) return "tomorrow"; if (n === -1) return "yesterday";
		if (n < 0) return -n + " days overdue"; if (n < 7) return "in " + n + " days";
		var p = due.split("-"); return "on " + new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString(LOC, { month: "short", day: "numeric" });
	}
	function ago(t) { if (!t) return "never"; var d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? "today" : d === 1 ? "yesterday" : d < 60 ? d + " days ago" : when(t); }
	function link(kind, id, text) { return '<button type="button" class="cr-link" data-open="' + kind + ":" + esc(id) + '">' + esc(text) + "</button>"; }
	function tagsHtml(tags) { return (tags || []).map(function (t) { return '<span class="cr-tag">' + esc(t) + "</span>"; }).join(""); }

	/* ---------- tabs ---------- */
	function counts() {
		[].forEach.call(root.querySelectorAll("[data-n]"), function (s) {
			var k = s.dataset.n, n;
			if (k === "due") { var f = M.followups(db); n = f.overdue.length + f.today.length; s.textContent = n ? n : ""; s.classList.toggle("is-due", !!f.overdue.length); return; }
			n = k === "deals" ? M.pipeline(db).nOpen : db[k].length; s.textContent = n ? n : "";
		});
	}
	function showTab(t) {
		ui.tab = t; saveUi();
		[].forEach.call($("cr-tabs").querySelectorAll("[data-tab]"), function (b) { var on = b.dataset.tab === t; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
		["today", "contacts", "companies", "deals", "acts"].forEach(function (k) { $("cr-p-" + k).hidden = k !== t; });
		render();
	}
	$("cr-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-tab]"); if (b) showTab(b.dataset.tab); });
	$("cr-tabs").addEventListener("keydown", function (e) {
		if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
		var bs = [].slice.call(this.querySelectorAll("[data-tab]")), i = bs.findIndex(function (b) { return b.getAttribute("aria-selected") === "true"; });
		i = (i + (e.key === "ArrowRight" ? 1 : bs.length - 1)) % bs.length; showTab(bs[i].dataset.tab); bs[i].focus(); e.preventDefault();
	});

	/* ---------- render ---------- */
	function q() { return $("cr-q").value.trim(); }
	function render() {
		counts();
		var t = ui.tab;
		if (t === "today") renderToday(); else if (t === "contacts") renderList("contacts"); else if (t === "companies") renderList("companies");
		else if (t === "deals") renderDeals(); else renderActs();
	}
	function fuRow(a) {
		var k = kindOf(a.k), ct = M.byId(db, "contacts", a.ct), co = M.byId(db, "companies", a.co), dl = M.byId(db, "deals", a.dl);
		var od = M.daysBetween(M.today(), a.due) < 0;
		return '<li class="cr-fu' + (od ? " is-over" : "") + '"><span class="cr-fuk" title="' + k[2] + '">' + k[1] + '</span><div class="cr-fut"><button type="button" class="cr-link cr-fumain" data-open="acts:' + a.id + '">' + esc(a.t || k[2]) + '</button>' +
			'<span class="cr-sub">' + esc(dueText(a.due)) + (ct ? " · " + link("contacts", ct.id, ct.name) : "") + (co ? " · " + link("companies", co.id, co.name) : "") + (dl ? " · " + link("deals", dl.id, dl.title) : "") + "</span></div>" +
			'<span class="cr-fubtns"><button type="button" class="tu-btn tu-btn--ghost" data-fu="done:' + a.id + '" title="Mark done">✓ Done</button><button type="button" class="tu-btn tu-btn--ghost" data-fu="snooze:' + a.id + '" title="Move to tomorrow">Tomorrow</button></span></li>';
	}
	function searchAll(s) {
		var h = "";
		[["contacts", "👤 Contacts", "name"], ["companies", "🏢 Companies", "name"], ["deals", "💼 Deals", "title"], ["acts", "📝 Activity", "t"]].forEach(function (x) {
			var r = M.find(db, x[0], s); if (!r.length) return;
			h += '<h3 class="cr-h3">' + x[1] + ' <span class="cr-sub">' + r.length + "</span></h3><ul class=\"cr-hits\">" + r.slice(0, 12).map(function (it) {
				var sub = x[0] === "contacts" ? [it.title, (M.byId(db, "companies", it.co) || {}).name, it.emails[0]].filter(Boolean).join(" · ") : x[0] === "deals" ? money(it.val) + " · " + M.stage(db, it.stage).name : x[0] === "acts" ? kindOf(it.k)[2] + " · " + when(it.done || it.at) : it.ind || it.web;
				return "<li>" + link(x[0], it.id, (it[x[2]] || "").slice(0, 90) || "(empty)") + (sub ? ' <span class="cr-sub">' + esc(sub) + "</span>" : "") + "</li>";
			}).join("") + (r.length > 12 ? '<li><button type="button" class="cr-link" data-goto="' + x[0] + '">Show all ' + r.length + " in " + x[1].slice(3) + "</button></li>" : "") + "</ul>";
		});
		return h || '<p class="cr-empty">Nothing matches “' + esc(s) + "”.</p>";
	}
	function renderToday() {
		var el = $("cr-p-today"), s = q();
		if (s) { el.innerHTML = '<div class="tu-card cr-card">' + searchAll(s) + "</div>"; return; }
		var p = M.pipeline(db), f = M.followups(db), last = M.lastTouch(db);
		var stale = db.contacts.filter(function (c) { return c.tags.some(function (t) { return /^(customer|client|vip|lead)$/i.test(t); }) && (!last[c.id] || Date.now() - last[c.id] > 30 * 864e5); }).slice(0, 6);
		var h = '<div class="tu-stats cr-stats">' +
			'<div class="tu-stat tu-stat--hero"><div class="tu-stat__label">Follow-ups due</div><div class="tu-stat__value">' + (f.overdue.length + f.today.length) + '</div><div class="tu-stat__sub">' + (f.overdue.length ? f.overdue.length + " overdue" : "none overdue") + '</div></div>' +
			'<div class="tu-stat"><div class="tu-stat__label">Open deals</div><div class="tu-stat__value">' + money(p.open) + '</div><div class="tu-stat__sub">' + p.nOpen + " deal" + (p.nOpen === 1 ? "" : "s") + '</div></div>' +
			'<div class="tu-stat"><div class="tu-stat__label">Forecast</div><div class="tu-stat__value">' + money(p.forecast) + '</div><div class="tu-stat__sub">value × each stage\'s chance</div></div>' +
			'<div class="tu-stat"><div class="tu-stat__label">Won</div><div class="tu-stat__value">' + money(p.won) + '</div><div class="tu-stat__sub">' + db.contacts.length + " contacts · " + db.companies.length + " companies</div></div></div>";
		if (!db.contacts.length && !db.deals.length && !db.companies.length) {
			h += '<div class="tu-card cr-card cr-start"><h3 class="cr-h3">Start here</h3><p>Add your first contact, import your contacts from Google, Outlook or your phone, or look around with the example first.</p><div class="cr-acts">' +
				'<button type="button" class="tu-btn tu-btn--primary" data-new="contacts">👤 Add a contact</button><button type="button" class="tu-btn" data-io="import">⬆ Import contacts</button><button type="button" class="tu-btn tu-btn--ghost" data-io="example">Load the example</button></div></div>';
		}
		h += '<div class="cr-today">';
		h += '<section class="tu-card cr-card"><div class="cr-hrow"><h3 class="cr-h3">⏰ Follow-ups</h3><button type="button" class="tu-btn tu-btn--ghost" data-new="follow">＋ Follow-up</button></div>';
		if (!f.overdue.length && !f.today.length && !f.soon.length) h += '<p class="cr-empty">Nothing due this week. Open a contact and give a note a date to make it a follow-up.</p>';
		[["Overdue", f.overdue], ["Today", f.today], ["This week", f.soon]].forEach(function (g) { if (g[1].length) h += '<h4 class="cr-h4">' + g[0] + ' <span class="cr-sub">' + g[1].length + '</span></h4><ul class="cr-fus">' + g[1].map(fuRow).join("") + "</ul>"; });
		if (f.later.length) h += '<p class="tu-note">' + f.later.length + ' later. <button type="button" class="cr-link" data-goto="acts">See all</button></p>';
		h += "</section>";
		var recent = db.acts.filter(function (a) { return !a.due || a.done; }).sort(function (a, b) { return (b.done || b.at) - (a.done || a.at); }).slice(0, 8);
		h += '<section class="tu-card cr-card"><h3 class="cr-h3">🕑 Recent activity</h3>' + (recent.length ? '<ul class="cr-tl">' + recent.map(actRow).join("") + "</ul>" : '<p class="cr-empty">Calls, emails and notes you log show up here.</p>');
		if (stale.length) h += '<h4 class="cr-h4">Not heard from in 30+ days</h4><ul class="cr-hits">' + stale.map(function (c) { return "<li>" + link("contacts", c.id, c.name) + ' <span class="cr-sub">last contact ' + esc(ago(last[c.id])) + "</span></li>"; }).join("") + "</ul>";
		h += "</section></div>";
		el.innerHTML = h;
	}
	function actRow(a) {
		var k = kindOf(a.k), ct = M.byId(db, "contacts", a.ct), co = M.byId(db, "companies", a.co), dl = M.byId(db, "deals", a.dl);
		var meta = [a.due && !a.done ? "due " + dueText(a.due) : when(a.done || a.at)];
		return '<li class="cr-act' + (a.due && !a.done ? " is-open" : "") + '"><span class="cr-fuk" title="' + k[2] + '">' + (a.due && a.done ? "✔️" : k[1]) + '</span><div class="cr-fut"><button type="button" class="cr-link cr-acttext" data-open="acts:' + a.id + '">' + esc(a.t || k[2]) + "</button>" +
			'<span class="cr-sub">' + esc(meta.join(" · ")) + (ct ? " · " + link("contacts", ct.id, ct.name) : "") + (co ? " · " + link("companies", co.id, co.name) : "") + (dl ? " · " + link("deals", dl.id, dl.title) : "") + "</span></div>" +
			(a.due && !a.done ? '<span class="cr-fubtns"><button type="button" class="tu-btn tu-btn--ghost" data-fu="done:' + a.id + '">✓ Done</button></span>' : "") + "</li>";
	}

	var sel = {};
	function renderList(kind) {
		var el = $("cr-p-" + kind), tags = M.allTags(db, kind), tag = ui.tag[kind] || "", sort = ui.sort[kind] || "name";
		if (tag && !tags.some(function (t) { return t.tag.toLowerCase() === tag.toLowerCase(); })) tag = ui.tag[kind] = "";
		var list = M.find(db, kind, q(), { tag: tag, sort: sort }), last = M.lastTouch(db);
		var nSel = list.filter(function (r) { return sel[r.id]; }).length;
		var h = '<div class="cr-tools"><div class="cr-chips" role="group" aria-label="Filter by tag"><button type="button" class="tu-chip" data-tag="" aria-pressed="' + !tag + '">All ' + db[kind].length + "</button>" +
			tags.slice(0, 24).map(function (t) { return '<button type="button" class="tu-chip" data-tag="' + esc(t.tag) + '" aria-pressed="' + (t.tag.toLowerCase() === tag.toLowerCase()) + '">' + esc(t.tag) + " " + t.n + "</button>"; }).join("") + "</div>" +
			'<label class="cr-sort">Sort <select class="tu-select" data-sort="' + kind + '"><option value="name">A-Z</option><option value="new">Newest</option><option value="upd">Last changed</option><option value="touch">Longest without contact</option></select></label>' +
			'<button type="button" class="tu-btn tu-btn--primary" data-new="' + kind + '">＋ ' + (kind === "contacts" ? "Contact" : "Company") + "</button></div>";
		if (nSel) h += '<div class="cr-bulk"><b>' + nSel + ' selected</b> <button type="button" class="tu-btn tu-btn--ghost" data-bulk="tag">🏷 Add a tag</button>' + (kind === "contacts" ? '<button type="button" class="tu-btn tu-btn--ghost" data-bulk="csv">⬇ CSV</button><button type="button" class="tu-btn tu-btn--ghost" data-bulk="vcf">⬇ vCard</button><button type="button" class="tu-btn tu-btn--ghost" data-bulk="mail">✉️ Email them</button>' : "") +
			'<button type="button" class="tu-btn tu-btn--ghost cr-danger" data-bulk="del">🗑 Delete</button><button type="button" class="tu-btn tu-btn--ghost" data-bulk="none">Clear</button></div>';
		if (!list.length) h += '<p class="cr-empty">' + (q() || tag ? "Nothing matches." : kind === "contacts" ? "No contacts yet. Add one, or import a CSV / vCard from 💾 Save & sync." : "No companies yet. They are also made for you when a contact has a company name.") + "</p>";
		else {
			h += '<div class="cr-list" role="list">' + list.slice(0, 500).map(function (r) {
				var sub, extra = "";
				if (kind === "contacts") {
					var co = M.byId(db, "companies", r.co);
					sub = [r.title, co ? co.name : ""].filter(Boolean).join(" · ");
					extra = (r.emails[0] ? '<a class="cr-ml" href="mailto:' + esc(r.emails[0]) + '">' + esc(r.emails[0]) + "</a>" : "") + (r.phones[0] ? '<a class="cr-ml" href="tel:' + esc(r.phones[0].replace(/[^\d+]/g, "")) + '">' + esc(r.phones[0]) + "</a>" : "");
				} else {
					var n = db.contacts.filter(function (c) { return c.co === r.id; }).length, dv = db.deals.filter(function (d) { return d.co === r.id && !M.stage(db, d.stage).end; }).reduce(function (a, d) { return a + d.val; }, 0);
					sub = [r.ind, n ? n + " contact" + (n === 1 ? "" : "s") : "", dv ? money(dv) + " open" : ""].filter(Boolean).join(" · ");
					extra = r.web ? '<a class="cr-ml" href="' + esc(/^https?:/i.test(r.web) ? r.web : "https://" + r.web) + '" target="_blank" rel="noopener nofollow">' + esc(r.web.replace(/^https?:\/\//, "")) + "</a>" : "";
				}
				return '<div class="cr-row" role="listitem"><input type="checkbox" class="cr-ck" data-sel="' + r.id + '" aria-label="Select ' + esc(r.name) + '"' + (sel[r.id] ? " checked" : "") + ">" + avatar(r.name) +
					'<div class="cr-rmain"><button type="button" class="cr-link cr-rname" data-open="' + kind + ":" + r.id + '">' + esc(r.name) + "</button>" + (sub ? '<span class="cr-sub">' + esc(sub) + "</span>" : "") + '<span class="cr-rtags">' + tagsHtml(r.tags) + "</span></div>" +
					'<div class="cr-rlinks">' + extra + "</div><div class=\"cr-rlast\"><span class=\"cr-sub\">" + esc(ago(last[r.id])) + "</span></div></div>";
			}).join("") + "</div>" + (list.length > 500 ? '<p class="tu-note">Showing the first 500 of ' + list.length + ". Search to narrow it down.</p>" : "");
		}
		el.innerHTML = h;
		var ss = el.querySelector("[data-sort]"); if (ss) ss.value = sort;
	}

	/* ---------- deals board ---------- */
	function renderDeals() {
		var el = $("cr-p-deals"), p = M.pipeline(db), s = q();
		var h = '<div class="cr-tools"><div class="cr-dsum"><b>' + money(p.open) + '</b> open in ' + p.nOpen + ' deal' + (p.nOpen === 1 ? "" : "s") + ' · forecast <b>' + money(p.forecast) + '</b> · won <b>' + money(p.won) + '</b></div>' +
			'<label class="cr-sort">Currency <input class="tu-input cr-curin" id="cr-cur" maxlength="3" value="' + esc(db.cur) + '" aria-label="Currency code, e.g. USD"></label>' +
			'<button type="button" class="tu-btn tu-btn--ghost" data-x="stages">⚙ Stages</button><button type="button" class="tu-btn tu-btn--primary" data-new="deals">＋ Deal</button></div>' +
			'<p class="tu-note cr-hint">Drag a card to another column (on a phone: press and hold, then drag), or use ◀ ▶ on the card.</p><div class="cr-board" id="cr-board">';
		p.cols.forEach(function (c, ci) {
			var ds = s ? c.deals.filter(function (d) { return M.matches(M.hay(db, "deals", d), s); }) : c.deals;
			h += '<section class="cr-col' + (c.stage.end ? " is-" + c.stage.end : "") + '" data-stage="' + c.stage.id + '" aria-label="' + esc(c.stage.name) + '"><header class="cr-colh"><b>' + esc(c.stage.name) + '</b> <span class="cr-sub">' + c.deals.length + ' · ' + money(c.sum) + (c.stage.end ? "" : " · " + c.stage.p + "%") + '</span></header><div class="cr-cards">' +
				ds.map(function (d) {
					var ct = M.byId(db, "contacts", d.ct), co = M.byId(db, "companies", d.co), late = d.close && !c.stage.end && M.daysBetween(M.today(), d.close) < 0;
					return '<article class="cr-deal" tabindex="0" data-deal="' + d.id + '" aria-label="' + esc(d.title) + ', ' + esc(money(d.val)) + '"><div class="cr-dt">' + esc(d.title) + '</div><div class="cr-dv">' + money(d.val) + "</div>" +
						'<div class="cr-sub">' + esc([ct ? ct.name : "", co ? co.name : ""].filter(Boolean).join(" · ")) + (d.close ? '<span class="' + (late ? "cr-late" : "") + '"> · close ' + esc(when(new Date(d.close + "T12:00").getTime())) + "</span>" : "") + "</div>" +
						'<div class="cr-dmove">' + (ci > 0 ? '<button type="button" data-mv="-1" aria-label="Move to ' + esc(p.cols[ci - 1].stage.name) + '">◀</button>' : "<span></span>") + (ci < p.cols.length - 1 ? '<button type="button" data-mv="1" aria-label="Move to ' + esc(p.cols[ci + 1].stage.name) + '">▶</button>' : "") + "</div></article>";
				}).join("") + "</div></section>";
		});
		el.innerHTML = h + "</div>";
		$("cr-cur").addEventListener("change", function () { var v = this.value.trim().toUpperCase(); if (/^[A-Z]{3}$/.test(v)) { db.cur = v; db.su = Date.now(); changed(); } else { this.value = db.cur; toast("Use a 3-letter currency code, e.g. USD, CAD, EUR"); } });
	}
	function moveBy(id, dir) {
		var d = M.byId(db, "deals", id); if (!d) return;
		var i = db.stages.findIndex(function (s) { return s.id === d.stage; }), j = i + dir; if (j < 0 || j >= db.stages.length) return;
		M.moveDeal(db, id, db.stages[j].id, null); changed(); toast("Moved to " + db.stages[j].name);
		var c = root.querySelector('[data-deal="' + id + '"]'); if (c) c.focus();
	}
	// drag and drop on the board (pointer events; a finger must hold 300 ms first so the page still scrolls)
	(function () {
		var drag = null;
		function start(card, e) {
			var r = card.getBoundingClientRect();
			var g = card.cloneNode(true); g.className = "cr-deal cr-ghost"; g.style.width = r.width + "px"; document.body.appendChild(g);
			var ph = document.createElement("div"); ph.className = "cr-ph"; ph.style.height = r.height + "px"; card.parentNode.insertBefore(ph, card);
			card.classList.add("is-dragging");
			drag.on = true; drag.g = g; drag.ph = ph; drag.dx = e.clientX - r.left; drag.dy = e.clientY - r.top; move(e);
		}
		function move(e) {
			drag.g.style.transform = "translate(" + (e.clientX - drag.dx) + "px," + (e.clientY - drag.dy) + "px)";
			drag.g.style.visibility = "hidden"; var under = document.elementFromPoint(e.clientX, e.clientY); drag.g.style.visibility = "";
			var col = under && under.closest(".cr-col"); if (!col) return;
			var cards = [].slice.call(col.querySelectorAll(".cr-deal:not(.is-dragging)")), before = null;
			for (var i = 0; i < cards.length; i++) { var b = cards[i].getBoundingClientRect(); if (e.clientY < b.top + b.height / 2) { before = cards[i]; break; } }
			var box = col.querySelector(".cr-cards"); if (before) box.insertBefore(drag.ph, before); else box.appendChild(drag.ph);
			var sc = $("cr-board"); var br = sc.getBoundingClientRect();
			if (e.clientX > br.right - 40) sc.scrollLeft += 14; else if (e.clientX < br.left + 40) sc.scrollLeft -= 14;
		}
		function end(ok) {
			var d = drag; drag = null; clearTimeout(d && d.t);
			if (!d || !d.on) return;
			d.g.remove(); d.card.classList.remove("is-dragging");
			if (ok) {
				var col = d.ph.closest(".cr-col"), nx = d.ph.nextElementSibling;
				while (nx && !nx.dataset.deal) nx = nx.nextElementSibling;
				var before = nx ? nx.dataset.deal : null, old = M.byId(db, "deals", d.id).stage;
				M.moveDeal(db, d.id, col.dataset.stage, before); d.ph.remove(); changed();
				if (old !== col.dataset.stage) toast("Moved to " + M.stage(db, col.dataset.stage).name);
			} else { d.ph.remove(); render(); }
			d.card.suppress = true; setTimeout(function () { d.card.suppress = false; }, 50);
		}
		root.addEventListener("pointerdown", function (e) {
			var card = e.target.closest(".cr-deal"); if (!card || e.target.closest("button") || e.button > 0) return;
			drag = { card: card, id: card.dataset.deal, x: e.clientX, y: e.clientY, on: false, touch: e.pointerType === "touch", pid: e.pointerId };
			if (drag.touch) drag.t = setTimeout(function () { if (drag && !drag.on) { drag.ready = true; try { navigator.vibrate && navigator.vibrate(15); } catch (x) { /* ignore */ } card.classList.add("is-hold"); } }, 300);
		});
		window.addEventListener("pointermove", function (e) {
			if (!drag || e.pointerId !== drag.pid) return;
			if (drag.on) { move(e); e.preventDefault(); return; }
			var far = Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 6;
			if (drag.touch) { if (drag.ready && far) start(drag.card, e); else if (!drag.ready && far) { clearTimeout(drag.t); drag = null; } return; }
			if (far) start(drag.card, e);
		}, { passive: false });
		window.addEventListener("touchmove", function (e) { if (drag && (drag.on || drag.ready)) e.preventDefault(); }, { passive: false });
		window.addEventListener("pointerup", function (e) { if (drag) { if (drag.card) drag.card.classList.remove("is-hold"); end(true); } });
		window.addEventListener("pointercancel", function () { if (drag) { if (drag.card) drag.card.classList.remove("is-hold"); end(false); } });
		window.addEventListener("keydown", function (e) { if (e.key === "Escape" && drag && drag.on) end(false); });
	})();

	/* ---------- activity tab ---------- */
	function renderActs() {
		var el = $("cr-p-acts"), s = q();
		var list = db.acts.filter(function (a) { return (!ui.ak || a.k === ui.ak) && (!ui.aopen || (a.due && !a.done)) && (!s || M.matches(M.hay(db, "acts", a), s)); });
		list.sort(function (a, b) { var A = a.due && !a.done, B = b.due && !b.done; if (A !== B) return A ? -1 : 1; if (A) return a.due < b.due ? -1 : 1; return (b.done || b.at) - (a.done || a.at); });
		var h = '<div class="cr-tools"><div class="cr-chips" role="group" aria-label="Kind"><button type="button" class="tu-chip" data-ak="" aria-pressed="' + !ui.ak + '">All</button>' +
			M.ACT_KINDS.map(function (k) { return '<button type="button" class="tu-chip" data-ak="' + k[0] + '" aria-pressed="' + (ui.ak === k[0]) + '">' + k[1] + " " + k[2] + "</button>"; }).join("") + "</div>" +
			'<label class="cr-tick"><input type="checkbox" id="cr-aopen"' + (ui.aopen ? " checked" : "") + '> Open follow-ups only</label><button type="button" class="tu-btn tu-btn--primary" data-new="acts">＋ Log</button></div>';
		h += list.length ? '<ul class="cr-tl cr-tl--big">' + list.slice(0, 400).map(actRow).join("") + "</ul>" : '<p class="cr-empty">Nothing here yet.</p>';
		el.innerHTML = h;
		$("cr-aopen").onchange = function () { ui.aopen = this.checked; saveUi(); renderActs(); };
	}

	/* ---------- the record window (edit + its timeline) ---------- */
	var dlg = { kind: null, id: null, back: null };
	function opt(list, cur, none, lab) { return '<option value="">' + none + "</option>" + list.map(function (r) { return '<option value="' + r.id + '"' + (r.id === cur ? " selected" : "") + ">" + esc(r[lab]) + "</option>"; }).join(""); }
	function sorted(kind, lab) { return db[kind].slice().sort(function (a, b) { return String(a[lab]).localeCompare(String(b[lab]), undefined, { sensitivity: "base" }); }); }
	function fld(id, label, html, wide) { return '<div class="tu-field' + (wide ? " cr-wide" : "") + '"><label for="' + id + '">' + label + "</label>" + html + "</div>"; }
	function inp(id, v, attrs) { return '<input class="tu-input" id="' + id + '" value="' + esc(v || "") + '" ' + (attrs || "") + ">"; }
	function area(id, v, rows) { return '<textarea class="tu-input cr-ta" id="' + id + '" rows="' + (rows || 3) + '">' + esc(v || "") + "</textarea>"; }
	function openRec(kind, id, preset) {
		var r = id ? M.byId(db, kind, id) : null; if (id && !r) return;
		var isNew = !r; r = r || Object.assign({}, preset || {});
		dlg.kind = kind; dlg.id = id || null; dlg.preset = preset || {};
		var title = { contacts: "👤 ", companies: "🏢 ", deals: "💼 ", acts: kindOf(r.k || "note")[1] + " " }[kind] + (isNew ? { contacts: "New contact", companies: "New company", deals: "New deal", acts: preset && preset.due ? "New follow-up" : "Log a note or call" }[kind] : esc(r.name || r.title || kindOf(r.k)[2]));
		$("cr-dlg-title").innerHTML = title;
		var h = '<form id="cr-form" class="cr-form" autocomplete="off"><div class="cr-fgrid">';
		if (kind === "contacts") {
			var coName = r.co ? (M.byId(db, "companies", r.co) || {}).name : (r.company || "");
			h += fld("f-name", "Name", inp("f-name", r.name, 'maxlength="120" required')) + fld("f-co", "Company", inp("f-co", coName, 'list="cr-colist" maxlength="120"') + '<datalist id="cr-colist">' + sorted("companies", "name").map(function (c) { return '<option value="' + esc(c.name) + '">'; }).join("") + "</datalist>") +
				fld("f-title", "Job title", inp("f-title", r.title, 'maxlength="120"')) + fld("f-tags", "Tags (comma between)", inp("f-tags", (r.tags || []).join(", "), 'placeholder="lead, customer, vip"')) +
				fld("f-em", "Email (several: comma between)", inp("f-em", (r.emails || []).join(", "), 'type="text" inputmode="email"')) + fld("f-ph", "Phone (several: comma between)", inp("f-ph", (r.phones || []).join(", "), 'type="text" inputmode="tel"')) +
				fld("f-web", "Website", inp("f-web", r.web)) + fld("f-addr", "Address", inp("f-addr", r.addr)) + fld("f-notes", "Notes", area("f-notes", r.notes, 4), true);
		} else if (kind === "companies") {
			h += fld("f-name", "Company name", inp("f-name", r.name, 'maxlength="120" required')) + fld("f-ind", "Industry", inp("f-ind", r.ind)) + fld("f-web", "Website", inp("f-web", r.web)) + fld("f-phone", "Phone", inp("f-phone", r.phone, 'inputmode="tel"')) +
				fld("f-tags", "Tags (comma between)", inp("f-tags", (r.tags || []).join(", "))) + fld("f-addr", "Address", inp("f-addr", r.addr)) + fld("f-notes", "Notes", area("f-notes", r.notes, 4), true);
		} else if (kind === "deals") {
			h += fld("f-title", "Deal", inp("f-title", r.title, 'maxlength="160" required placeholder="What are you selling?"')) + fld("f-val", "Value (" + esc(db.cur) + ")", inp("f-val", r.val || "", 'inputmode="decimal"')) +
				fld("f-stage", "Stage", '<select class="tu-select" id="f-stage">' + db.stages.map(function (s) { return '<option value="' + s.id + '"' + (s.id === (r.stage || db.stages[0].id) ? " selected" : "") + ">" + esc(s.name) + "</option>"; }).join("") + "</select>") +
				fld("f-close", "Expected close", inp("f-close", r.close, 'type="date"')) +
				fld("f-ct", "Contact", '<select class="tu-select" id="f-ct">' + opt(sorted("contacts", "name"), r.ct, "None", "name") + "</select>") + fld("f-cosel", "Company", '<select class="tu-select" id="f-cosel">' + opt(sorted("companies", "name"), r.co, "None", "name") + "</select>") +
				fld("f-notes", "Notes", area("f-notes", r.notes, 3), true);
		} else {
			h += fld("f-k", "Kind", '<select class="tu-select" id="f-k">' + M.ACT_KINDS.map(function (k) { return '<option value="' + k[0] + '"' + (k[0] === (r.k || "note") ? " selected" : "") + ">" + k[1] + " " + k[2] + "</option>"; }).join("") + "</select>") +
				fld("f-due", "Follow up on (leave empty for a past note)", inp("f-due", r.due, 'type="date"')) + fld("f-t", "What happened / what to do", area("f-t", r.t, 3), true) +
				fld("f-ct", "Contact", '<select class="tu-select" id="f-ct">' + opt(sorted("contacts", "name"), r.ct, "None", "name") + "</select>") + fld("f-cosel", "Company", '<select class="tu-select" id="f-cosel">' + opt(sorted("companies", "name"), r.co, "None", "name") + "</select>") +
				fld("f-dl", "Deal", '<select class="tu-select" id="f-dl">' + opt(sorted("deals", "title"), r.dl, "None", "title") + "</select>") +
				(r.due ? '<label class="cr-tick cr-wide"><input type="checkbox" id="f-done"' + (r.done ? " checked" : "") + "> Done</label>" : "");
		}
		h += '</div><div class="cr-acts cr-formacts"><button type="submit" class="tu-btn tu-btn--primary">' + (isNew ? "Add" : "Save") + '</button><button type="button" class="tu-btn tu-btn--ghost" data-x="close">Cancel</button>' + (isNew ? "" : '<button type="button" class="tu-btn tu-btn--ghost cr-danger" data-x="del">🗑 Delete</button>') + "</div></form>";
		if (!isNew && kind !== "acts") {
			var f = kind === "contacts" ? { ct: id } : kind === "companies" ? { co: id } : { dl: id };
			var tl = M.timeline(db, f);
			h += '<section class="cr-dsec"><h3 class="cr-h3">Log a call, email or note</h3><div class="cr-log"><select class="tu-select" id="l-k" aria-label="Kind">' + M.ACT_KINDS.map(function (k) { return '<option value="' + k[0] + '">' + k[1] + " " + k[2] + "</option>"; }).join("") + "</select>" +
				'<textarea class="tu-input cr-ta" id="l-t" rows="2" placeholder="What happened, or what to do next"></textarea><label class="cr-ldue">Follow up on <input class="tu-input" id="l-due" type="date"></label>' +
				'<div class="cr-chips cr-quick"><button type="button" class="tu-chip" data-due="1">Tomorrow</button><button type="button" class="tu-chip" data-due="3">In 3 days</button><button type="button" class="tu-chip" data-due="7">Next week</button><button type="button" class="tu-chip" data-due="30">In a month</button></div>' +
				'<button type="button" class="tu-btn tu-btn--primary" data-x="log">Add</button></div></section>';
			if (kind === "contacts" || kind === "companies") {
				var deals = db.deals.filter(function (d) { return kind === "contacts" ? d.ct === id : d.co === id; });
				h += '<section class="cr-dsec"><div class="cr-hrow"><h3 class="cr-h3">💼 Deals</h3><button type="button" class="tu-btn tu-btn--ghost" data-x="newdeal">＋ Deal</button></div>' + (deals.length ? '<ul class="cr-hits">' + deals.map(function (d) { return "<li>" + link("deals", d.id, d.title) + ' <span class="cr-sub">' + money(d.val) + " · " + esc(M.stage(db, d.stage).name) + "</span></li>"; }).join("") + "</ul>" : '<p class="cr-empty">None yet.</p>') + "</section>";
			}
			if (kind === "companies") {
				var people = db.contacts.filter(function (c) { return c.co === id; });
				h += '<section class="cr-dsec"><div class="cr-hrow"><h3 class="cr-h3">👤 People</h3><button type="button" class="tu-btn tu-btn--ghost" data-x="newperson">＋ Contact</button></div>' + (people.length ? '<ul class="cr-hits">' + people.map(function (c) { return "<li>" + link("contacts", c.id, c.name) + (c.title ? ' <span class="cr-sub">' + esc(c.title) + "</span>" : "") + "</li>"; }).join("") + "</ul>" : '<p class="cr-empty">None yet.</p>') + "</section>";
			}
			h += '<section class="cr-dsec"><h3 class="cr-h3">🕑 History</h3>' + (tl.length ? '<ul class="cr-tl">' + tl.map(actRow).join("") + "</ul>" : '<p class="cr-empty">Nothing logged yet.</p>') + "</section>";
			if (kind === "contacts" && r.emails && r.emails.length) h = h.replace('<div class="cr-acts cr-formacts">', '<div class="cr-acts cr-formacts"><a class="tu-btn tu-btn--ghost" href="mailto:' + esc(r.emails[0]) + '">✉️ Email</a>' + (r.phones[0] ? '<a class="tu-btn tu-btn--ghost" href="tel:' + esc(r.phones[0].replace(/[^\d+]/g, "")) + '">📞 Call</a>' : ""));
		}
		$("cr-dlg-body").innerHTML = h;
		$("cr-modal").hidden = false; document.body.classList.add("cr-modal-open");
		if (window.MESSelect) ["f-ct", "f-cosel", "f-dl"].forEach(function (s) { var e = $(s); if (e && e.options.length >= 10) window.MESSelect.enhance(e, { noun: "items" }); });
		var first = $("cr-dlg-body").querySelector(isNew ? "input, textarea, select" : "#l-t") || $("cr-dlg"); setTimeout(function () { first.focus(); }, 30);
	}
	function closeDlg() { $("cr-modal").hidden = true; document.body.classList.remove("cr-modal-open"); dlg.kind = null; var b = dlg.back; dlg.back = null; if (b && document.body.contains(b)) b.focus(); }
	function val(id) { var e = $(id); return e ? e.value : ""; }
	function submitRec() {
		var kind = dlg.kind, old = dlg.id ? M.byId(db, kind, dlg.id) : null, snap = snapshot();
		var r = Object.assign({}, old || dlg.preset || {});
		if (kind === "contacts") {
			if (!val("f-name").trim() && !val("f-em").trim()) { toast("Type a name"); $("f-name").focus(); return; }
			r.name = val("f-name"); r.co = val("f-co").trim() ? M.ensureCompany(db, val("f-co")) : ""; r.title = val("f-title"); r.tags = val("f-tags"); r.emails = val("f-em"); r.phones = val("f-ph"); r.web = val("f-web"); r.addr = val("f-addr"); r.notes = val("f-notes");
		} else if (kind === "companies") {
			r.name = val("f-name"); r.ind = val("f-ind"); r.web = val("f-web"); r.phone = val("f-phone"); r.tags = val("f-tags"); r.addr = val("f-addr"); r.notes = val("f-notes");
		} else if (kind === "deals") {
			r.title = val("f-title"); r.val = val("f-val"); r.close = val("f-close"); r.ct = val("f-ct"); r.co = val("f-cosel"); r.notes = val("f-notes");
			if (!r.co && r.ct) r.co = (M.byId(db, "contacts", r.ct) || {}).co || "";
			var st = val("f-stage"); if (old && st !== old.stage) { r.stage = st; r.ord = 1e6; } else r.stage = st;
		} else {
			r.k = val("f-k"); r.t = val("f-t"); r.due = val("f-due"); r.ct = val("f-ct"); r.co = val("f-cosel"); r.dl = val("f-dl");
			if (!r.co && r.ct) r.co = (M.byId(db, "contacts", r.ct) || {}).co || "";
			if ($("f-done")) r.done = $("f-done").checked ? (old && old.done) || Date.now() : 0;
			if (!r.t.trim() && !r.due) { toast("Write what happened, or pick a follow-up date"); $("f-t").focus(); return; }
		}
		var saved = M.put(db, kind, r);
		if (kind === "deals" && (!old || old.stage !== saved.stage)) M.moveDeal(db, saved.id, saved.stage, null);
		changed();
		if (old) { closeDlg(); toast("Saved", undoTo(snap, "Change")); }
		else if (kind === "acts") { closeDlg(); toast(saved.due ? "Follow-up added for " + dueText(saved.due) : "Logged"); }
		else { toast("Added"); openRec(kind, saved.id); }
	}
	root.addEventListener("submit", function (e) { if (e.target.id === "cr-form") { e.preventDefault(); submitRec(); } });
	$("cr-modal").addEventListener("mousedown", function (e) { if (e.target === this) closeDlg(); });
	$("cr-modal").addEventListener("keydown", function (e) {
		if (e.key === "Escape") { e.preventDefault(); closeDlg(); return; }
		if (e.key === "Tab") { var f = [].filter.call($("cr-dlg").querySelectorAll("button, input, select, textarea, a[href]"), function (x) { return !x.disabled && x.offsetParent; }); if (!f.length) return; var a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { z.focus(); e.preventDefault(); } else if (!e.shiftKey && document.activeElement === z) { a.focus(); e.preventDefault(); } }
		if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { if (e.target.id === "l-t" || e.target.id === "l-due") root.querySelector('[data-x="log"]').click(); else if ($("cr-form")) submitRec(); e.preventDefault(); }
	});

	/* ---------- clicks ---------- */
	function newRec(what, preset) {
		$("cr-newmenu").hidden = true; $("cr-newbtn").setAttribute("aria-expanded", "false");
		if (what === "follow") return openRec("acts", null, Object.assign({ k: "task", due: M.addDays(M.today(), 1) }, preset || {}));
		openRec(what, null, preset);
	}
	function ioAct(a) {
		if (a === "backup") download("MES CRM backup " + M.today() + ".json", JSON.stringify(M.backup(db), null, 1), "application/json");
		else if (a === "restore") pick(".json,application/json", function (f) { f.text().then(function (t) { mergeIn(M.readBackup(t), "Restored"); }).catch(function (e) { toast(e.message); }); });
		else if (a === "import") pick(".csv,.vcf,.vcard,.txt,text/csv,text/vcard", importFile);
		else if (a === "csv-google" || a === "csv-outlook") { if (!db.contacts.length) return toast("No contacts yet"); download("contacts-" + (a === "csv-google" ? "google" : "outlook") + ".csv", M.contactsCSV(db, null, a.slice(4)), "text/csv"); }
		else if (a === "vcf") { if (!db.contacts.length) return toast("No contacts yet"); download("contacts.vcf", M.toVCard(db), "text/vcard"); }
		else if (a === "deals") { if (!db.deals.length) return toast("No deals yet"); download("deals.csv", M.dealsCSV(db), "text/csv"); }
		else if (a === "example") { var s = snapshot(), r = M.merge(db, M.example()); db = r.db; changed(); toast("Example added: " + r.added + " records", undoTo(s, "Example")); }
		else if (a === "wipe") { if (!confirm("Delete every contact, company, deal and note on this device?\n\nYour cloud file and Hive saves are not touched. Download a backup first if you are not sure.")) return; var s2 = snapshot(); db = M.empty(); db.su = Date.now(); changed(); toast("Everything deleted", undoTo(s2, "Delete")); }
	}
	function bulk(a, kind) {
		var ids = Object.keys(sel).filter(function (id) { return sel[id] && M.byId(db, kind, id); }), list = ids.map(function (id) { return M.byId(db, kind, id); });
		if (a === "none") { sel = {}; return render(); }
		if (!ids.length) return;
		if (a === "del") { if (!confirm("Delete " + ids.length + " " + kind + "?")) return; var s = snapshot(); ids.forEach(function (id) { M.remove(db, kind, id); }); sel = {}; changed(); toast(ids.length + " deleted", undoTo(s, "Delete")); }
		else if (a === "tag") { var t = prompt("Tag to add to " + ids.length + " " + kind + ":"); if (!t || !t.trim()) return; var s3 = snapshot(); list.forEach(function (r) { M.put(db, kind, Object.assign({}, r, { tags: r.tags.concat([t.trim()]) })); }); changed(); toast("Tagged", undoTo(s3, "Tag")); }
		else if (a === "csv") download("contacts.csv", M.contactsCSV(db, list, "google"), "text/csv");
		else if (a === "vcf") download("contacts.vcf", M.toVCard(db, list), "text/vcard");
		else if (a === "mail") { var em = list.map(function (c) { return c.emails[0]; }).filter(Boolean); if (!em.length) return toast("None of them has an email"); copy(em.join(", "), em.length + " addresses copied: paste them in BCC"); }
	}
	function copy(t, m) { if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(function () { toast(m); }, function () { prompt("Copy:", t); }); else prompt("Copy:", t); }
	root.addEventListener("click", function (e) {
		var b = e.target.closest("button, [data-open]");
		if (!b) return;
		if (b.dataset.new) { e.preventDefault(); dlg.back = b; return newRec(b.dataset.new); }
		if (b.dataset.open) { var p = b.dataset.open.split(":"); dlg.back = dlg.kind ? dlg.back : b; return openRec(p[0], p[1]); }
		if (b.dataset.goto) { showTab(b.dataset.goto); return; }
		if (b.dataset.io) return ioAct(b.dataset.io);
		if (b.dataset.tag != null && b.closest("#cr-p-contacts, #cr-p-companies")) { var k = ui.tab; ui.tag[k] = b.dataset.tag; saveUi(); return render(); }
		if (b.dataset.ak != null) { ui.ak = b.dataset.ak; saveUi(); return renderActs(); }
		if (b.dataset.bulk) return bulk(b.dataset.bulk, ui.tab);
		if (b.dataset.mv) { var card = b.closest("[data-deal]"); return moveBy(card.dataset.deal, +b.dataset.mv); }
		if (b.dataset.fu) {
			var x = b.dataset.fu.split(":"), a = M.byId(db, "acts", x[1]); if (!a) return; var s = snapshot();
			if (x[0] === "done") { M.put(db, "acts", Object.assign({}, a, { done: Date.now() })); changed(); toast("Done ✓", undoTo(s, "Done")); }
			else { M.put(db, "acts", Object.assign({}, a, { due: M.addDays(M.today() > a.due ? M.today() : a.due, 1) })); changed(); toast("Moved to " + dueText(M.byId(db, "acts", a.id).due), undoTo(s, "Move")); }
			if (dlg.kind) openRec(dlg.kind, dlg.id);
			return;
		}
		if (b.dataset.due) { $("l-due").value = M.addDays(M.today(), +b.dataset.due); if ($("l-k").value === "note") $("l-k").value = "task"; return; }
		var x2 = b.dataset.x;
		if (x2 === "close") return closeDlg();
		if (x2 === "del") {
			var kind = dlg.kind, rec = M.byId(db, kind, dlg.id), s4 = snapshot();
			M.remove(db, kind, dlg.id); closeDlg(); changed(); toast("Deleted " + (rec.name || rec.title || "it"), undoTo(s4, "Delete")); return;
		}
		if (x2 === "log") {
			var t = $("l-t").value, due = $("l-due").value; if (!t.trim() && !due) { $("l-t").focus(); return toast("Write what happened first"); }
			var f = dlg.kind === "contacts" ? { ct: dlg.id, co: (M.byId(db, "contacts", dlg.id) || {}).co || "" } : dlg.kind === "companies" ? { co: dlg.id } : { dl: dlg.id, ct: (M.byId(db, "deals", dlg.id) || {}).ct || "", co: (M.byId(db, "deals", dlg.id) || {}).co || "" };
			M.put(db, "acts", Object.assign({ k: $("l-k").value, t: t, due: due }, f)); changed(); toast(due ? "Follow-up added for " + dueText(due) : "Logged"); openRec(dlg.kind, dlg.id); return;
		}
		if (x2 === "newdeal") { var pr = dlg.kind === "contacts" ? { ct: dlg.id, co: (M.byId(db, "contacts", dlg.id) || {}).co || "" } : { co: dlg.id }; return openRec("deals", null, pr); }
		if (x2 === "newperson") { var cn = (M.byId(db, "companies", dlg.id) || {}).name; return openRec("contacts", null, { company: cn }); }
		if (x2 === "stages") return editStages();
	});
	root.addEventListener("change", function (e) {
		var t = e.target;
		if (t.dataset.sel) { sel[t.dataset.sel] = t.checked; render(); var c = root.querySelector('[data-sel="' + t.dataset.sel + '"]'); if (c) c.focus(); }
		if (t.dataset.sort) { ui.sort[t.dataset.sort] = t.value; saveUi(); render(); }
	});
	root.addEventListener("keydown", function (e) {
		var card = e.target.closest && e.target.closest(".cr-deal");
		if (card && e.target === card) {
			if (e.key === "Enter" || e.key === " ") { e.preventDefault(); dlg.back = card; openRec("deals", card.dataset.deal); }
			else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); moveBy(card.dataset.deal, e.key === "ArrowRight" ? 1 : -1); }
		}
	});
	root.addEventListener("click", function (e) { var card = e.target.closest(".cr-deal"); if (card && !e.target.closest("button") && !card.suppress) { dlg.back = card; openRec("deals", card.dataset.deal); } });
	$("cr-newbtn").addEventListener("click", function () { var m = $("cr-newmenu"); m.hidden = !m.hidden; this.setAttribute("aria-expanded", !m.hidden); if (!m.hidden) m.querySelector("button").focus(); });
	document.addEventListener("click", function (e) { if (!e.target.closest(".cr-new")) { $("cr-newmenu").hidden = true; $("cr-newbtn").setAttribute("aria-expanded", "false"); } });
	var qt; $("cr-q").addEventListener("input", function () { clearTimeout(qt); qt = setTimeout(render, 120); });
	document.addEventListener("keydown", function (e) { if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "") && !document.activeElement.isContentEditable && $("cr-modal").hidden) { e.preventDefault(); $("cr-q").focus(); } });

	function editStages() {
		$("cr-dlg-title").textContent = "⚙ Pipeline stages";
		$("cr-dlg-body").innerHTML = '<p class="tu-note">One stage a line: <code>Name, chance %</code>. End with Won and Lost lines (names starting with "Won" / "Lost" count as closed). Deals in a stage you remove move to the first stage.</p>' +
			'<textarea class="tu-input cr-ta" id="st-t" rows="8">' + esc(db.stages.map(function (s) { return s.name + ", " + s.p; }).join("\n")) + '</textarea><div class="cr-acts cr-formacts"><button type="button" class="tu-btn tu-btn--primary" id="st-save">Save</button><button type="button" class="tu-btn tu-btn--ghost" id="st-reset">Back to the default stages</button><button type="button" class="tu-btn tu-btn--ghost" data-x="close">Cancel</button></div>';
		$("cr-modal").hidden = false; dlg.kind = "stages";
		$("st-reset").onclick = function () { $("st-t").value = M.DEFAULT_STAGES.map(function (s) { return s.name + ", " + s.p; }).join("\n"); };
		$("st-save").onclick = function () {
			var used = {}, list = $("st-t").value.split("\n").map(function (l) { var m = l.split(","), name = m[0].trim(); if (!name) return null; var id = M.fold(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "s"; var old = db.stages.filter(function (s) { return s.name.toLowerCase() === name.toLowerCase(); })[0]; if (old) id = old.id; while (used[id]) id += "x"; used[id] = 1; return { id: id, name: name, p: m[1] != null ? +m[1].replace(/[^\d.]/g, "") : 50, end: /^won/i.test(name) ? "won" : /^lost/i.test(name) ? "lost" : undefined }; }).filter(Boolean);
			if (!list.length) return toast("Add at least one stage");
			var s = snapshot(); db.stages = M.cleanStages(list); db.su = Date.now();
			db.deals.forEach(function (d) { if (!db.stages.some(function (x) { return x.id === d.stage; })) { d.stage = db.stages[0].id; d.u = Date.now(); } });
			closeDlg(); changed(); toast("Stages saved", undoTo(s, "Stages"));
		};
	}

	/* ---------- files ---------- */
	function download(name, text, type) { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }
	function pick(accept, fn) { var f = $("cr-file"); f.accept = accept; f.value = ""; f.onchange = function () { if (f.files[0]) fn(f.files[0]); }; f.click(); }
	function importText(t, name) {
		var list = /BEGIN:VCARD/i.test(t) ? M.parseVCard(t) : M.contactsFromCSV(t).list;
		if (!list.length) { toast("No contacts found in " + (name || "that file")); return; }
		var s = snapshot(), r = M.importContacts(db, list); changed(); if (ui.tab !== "contacts") showTab("contacts");
		toast(r.added + " added" + (r.merged ? ", " + r.merged + " merged with people you had" : ""), undoTo(s, "Import"));
	}
	function importFile(f) { f.text().then(function (t) { importText(t, f.name); }); }
	function mergeIn(other, how) {
		var s = snapshot(), r = M.merge(db, other); db = r.db; changed();
		var body = (r.added || r.updated || r.removed) ? r.added + " new, " + r.updated + " updated" + (r.removed ? ", " + r.removed + " removed" : "") : "you already had everything";
		toast(how + ": " + body, (r.added || r.updated || r.removed) ? undoTo(s, how) : null);
		return how + ": " + body;
	}
	root.addEventListener("dragover", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) { e.preventDefault(); root.classList.add("is-drop"); } });
	root.addEventListener("dragleave", function (e) { if (e.target === root) root.classList.remove("is-drop"); });
	root.addEventListener("drop", function (e) {
		var f = e.dataTransfer && e.dataTransfer.files[0]; root.classList.remove("is-drop"); if (!f) return; e.preventDefault();
		f.text().then(function (t) { if (/^\s*\{/.test(t)) { try { mergeIn(M.readBackup(t), "Restored"); } catch (x) { toast(x.message); } } else importText(t, f.name); });
	});

	/* ---------- save panel ---------- */
	function setSave(open) { $("cr-save").hidden = !open; $("cr-savebtn").setAttribute("aria-expanded", open); if (open) paintHv(); }
	$("cr-savebtn").addEventListener("click", function () { setSave($("cr-save").hidden); });
	$("cr-saveclose").addEventListener("click", function () { setSave(false); $("cr-savebtn").focus(); });

	// cloud: one file "MES CRM.json", auto-saved a few seconds after each change
	var cdoc = { name: "MES CRM.json" }, cloudSig = null, CKEY = "mes-crm:cloud";
	function cloudKeep() {
		var l = cloud && cloud.link(cdoc);
		try { if (!l) localStorage.removeItem(CKEY); else localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.p === "file" ? null : l.ref, hid: l.hid || null, name: l.name, ver: l.ver, dir: l.dir })); } catch (e) { /* ignore */ }
	}
	var cloud = window.MESCloud ? window.MESCloud.attach({
		app: "crm", folder: "MES Apps/CRM", what: "CRM file", title: "MES CRM", defExt: "json", btnClass: "tu-btn tu-btn--ghost", mount: $("cr-cloudrow"), replaces: true,
		toast: function (t) { toast(t); },
		exts: [".json"], accept: [{ description: "MES CRM", accept: { "application/json": [".json"] } }],
		doc: function () { return cdoc; },
		name: function (d) { return d.name || "MES CRM.json"; },
		bytes: function () { return Promise.resolve(new TextEncoder().encode(JSON.stringify(M.backup(db)))); },
		open: function (u8, name) {
			var other = M.readBackup(new TextDecoder().decode(u8));
			cdoc = { name: name }; cloudSig = null;
			setTimeout(function () { mergeIn(other, "From " + name); cloudKeep(); paintState(); if (cloud) cloud.changed(cdoc); }, 0);
			return cdoc;
		},
		dirty: function () { return cloudSig !== M.sig(db); },
		markDirty: function () { cloudSig = null; },
		saved: function (d, name) { d.name = name; cloudSig = M.sig(db); cloudKeep(); paintState(); }
	}) : null;
	(function () { // the cloud link survives a reload
		var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) { /* ignore */ }
		if (!k || !cloud) return;
		function put(ref) { cdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; cloudSig = M.sig(db); cloud.refresh(); paintState(); }
		if (k.p !== "file") return put(k.ref);
		if (!k.hid || !window.indexedDB) return;
		var rq = indexedDB.open("mes-cloud", 1);
		rq.onupgradeneeded = function () { rq.result.createObjectStore("h"); };
		rq.onsuccess = function () { try { var g = rq.result.transaction("h").objectStore("h").get(k.hid); g.onsuccess = function () { if (g.result) { g.result.__mclId = k.hid; put(g.result); } }; } catch (e) { /* ignore */ } };
	})();
	if (!cloud) $("cr-cloudrow").innerHTML = '<p class="tu-note">The cloud script did not load. Reload the page to try again.</p>';
	onSave.push(function () { if (cloud && cloud.linked(cdoc)) cloud.changed(cdoc); paintState(); });
	function paintState() {
		var l = cloud && cloud.link(cdoc), parts = [];
		if (l) parts.push("☁ " + (cloudSig === M.sig(db) ? "saved to " : "saving to ") + (l.p === "file" ? l.name : (cloud.providers && cloud.providers[l.p] ? cloud.providers[l.p].name : l.p)));
		var hv = null; try { hv = +localStorage.getItem("mes-crm:hvat") || 0; } catch (e) { /* ignore */ }
		if (hv) parts.push("🐝 Hive " + ago(hv));
		$("cr-state").textContent = parts.length ? parts.join(" · ") : (db.contacts.length > 3 ? "Only in this browser" : "");
	}

	// Hive: MESHiveStore app "mes-crm", name "all"; encrypted by default ("mes-crm:hiveenc" "0" = off)
	var HAPP = "mes-crm", ENC = "mes-crm:hiveenc", hvList = null, hvBusy = false;
	function HV() { return window.MESHive; } function HS() { return window.MESHiveStore; }
	function hmsg(t, cls) { var m = $("cr-hv-msg"); m.textContent = t || ""; m.className = "tu-note cr-msg" + (cls ? " is-" + cls : ""); }
	function hvErr(e) { return e && e.code === "cancel" ? "Cancelled." : e && e.code === "toobig" ? "Too big for one Hive save (about 150 KB packed). Use the cloud file instead." : (e && e.message) || "Something went wrong."; }
	function kb(n) { return n < 1024 ? n + " bytes" : (n / 1024).toFixed(1) + " KB"; }
	function paintWarn() {
		var w = $("cr-hv-warn"), enc = $("cr-hv-enc").checked;
		if (HS() && HS().canEncrypt && !HS().canEncrypt() && !(HS().lockMode && HS().lockMode() === "pass")) w.innerHTML = "⚠ <b>Logged in with the Keychain phone app:</b> it can't use your memo key, so pick <b>🛡 Passphrase</b> under the Encrypt tick, or the save would be public.";
		else w.innerHTML = enc ? (HS() && HS().lockMode && HS().lockMode() === "pass" ? "🛡 Locked with your passphrase (quantum-safe): only the passphrase opens it." : "🔒 Encrypted with your memo key: only you can open it.") + " Others can see that a backup exists, when, and its size."
			: "⚠ <b>Public:</b> every contact, phone number and note would be readable by anyone on the Hive blockchain, forever. Don't do this with other people's details.";
		w.className = "cr-warn" + (enc ? "" : " is-open");
	}
	function paintHv() {
		var box = $("cr-hv-user");
		if (!HV() || !HS()) { box.innerHTML = '<p class="cr-warn is-open">The Hive scripts did not load (blocked or offline). Reload the page to try again.</p>'; $("cr-hv-main").hidden = true; return; }
		var u = HV().user();
		if (u) {
			box.innerHTML = '<span class="cr-who"><img src="' + HV().avatar(u.name) + '" alt="" width="24" height="24" loading="lazy"> Logged in as <b>@' + esc(u.name) + '</b></span> <span class="cr-sw"></span> <button type="button" class="tu-btn tu-btn--ghost" id="cr-hv-out">Log out</button>';
			var sw = box.querySelector(".cr-sw"); if (sw && HV().switcher) HV().switcher(sw, { onSwitch: function () { hvList = null; $("cr-hv-list").innerHTML = ""; paintHv(); }, onError: function (e) { hmsg(e.message, "err"); } });
			$("cr-hv-out").onclick = function () { HV().logout(); hvList = null; $("cr-hv-list").innerHTML = ""; hmsg(""); paintHv(); };
			$("cr-hv-main").hidden = false; $("cr-hv-help").innerHTML = ""; paintWarn();
		} else {
			box.innerHTML = '<div class="cr-login"><input class="tu-input" id="cr-hv-name" type="text" placeholder="Your Hive username" aria-label="Your Hive username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="17"> <button type="button" class="tu-btn tu-btn--primary" id="cr-hv-in">Log in with Keychain</button></div>';
			$("cr-hv-main").hidden = true;
			$("cr-hv-in").onclick = function () {
				var name = $("cr-hv-name").value.trim(); if (!name) { $("cr-hv-name").focus(); return hmsg("Type your Hive username first.", "err"); }
				if (mock) return hmsg("Local preview: Hive log-in is switched off here.", "err");
				hmsg("Confirm the login in Hive Keychain…");
				HV().login(name).then(function () { hmsg(""); paintHv(); }).catch(function (x) { hmsg(x.code === "nokeychain" ? "Hive Keychain is not installed in this browser (see below)." : hvErr(x), "err"); if (x.code === "nokeychain") $("cr-hv-help").innerHTML = HV().helpHtml(); });
			};
			$("cr-hv-name").onkeydown = function (e) { if (e.key === "Enter") $("cr-hv-in").click(); };
		}
	}
	$("cr-hv-enc").checked = (function () { try { return localStorage.getItem(ENC) !== "0"; } catch (e) { return true; } })();
	$("cr-hv-enc").addEventListener("change", function () { try { localStorage.setItem(ENC, this.checked ? "1" : "0"); } catch (e) { /* ignore */ } paintWarn(); });
	if (HS() && HS().encModeUI) HS().encModeUI($("cr-hv-enc"), paintWarn);
	if (HV() && HV().onChange) HV().onChange(function () { if (!$("cr-save").hidden) paintHv(); });
	function hvBusySet(b) { hvBusy = b; $("cr-hv-save").disabled = b; $("cr-hv-load").disabled = b; }
	$("cr-hv-save").addEventListener("click", function () {
		if (hvBusy || !HV() || !HV().user()) return; var u = HV().user();
		var enc = $("cr-hv-enc").checked;
		if (!enc && !confirm("Save WITHOUT encryption?\n\nEvery name, email, phone number and note will be public on the Hive blockchain, readable by anyone, and can never be deleted.")) return;
		hvBusySet(true);
		HS().save(HAPP, "all", M.backup(db), { encrypt: enc, onProgress: function (m) { hmsg(m); } }).then(function (r) {
			try { localStorage.setItem("mes-crm:hvat", Date.now()); } catch (e) { /* ignore */ }
			hmsg("Saved to @" + u.name + " on Hive (" + kb(r.bytes) + ", " + (enc ? "encrypted" : "public") + ").", "ok"); paintState();
			hvList = null; setTimeout(function () { hvLoad(true); }, 4000);
		}).catch(function (e) { hmsg(hvErr(e), "err"); }).then(function () { hvBusySet(false); });
	});
	function hvWhen(t) { var d = new Date(/Z$/.test(t) ? t : t + "Z"); return isNaN(d) ? t : d.toLocaleString(LOC, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
	function hvLoad(quiet) {
		if (!HV() || !HV().user() || (hvBusy && !quiet)) return; var u = HV().user();
		hvBusySet(true); if (!quiet) hmsg("Looking for your saves on Hive…");
		HS().list(u.name, { app: HAPP, pages: 30 }).then(function (saves) {
			hvList = saves.filter(function (e) { return e.name === "all"; }).slice(0, 12);
			$("cr-hv-list").innerHTML = hvList.length ? '<ul class="cr-hvl">' + hvList.map(function (e, i) {
				return "<li><span><b>" + esc(hvWhen(e.time)) + '</b> <span class="cr-sub">' + esc(HS().lockLabel ? HS().lockLabel(e) : (e.encrypted ? "encrypted" : "public")) + " · " + kb(e.bytes) + (e.complete ? "" : " · incomplete") + "</span></span>" + (e.complete ? '<button type="button" class="tu-btn tu-btn--ghost" data-hv="' + i + '">Add to mine</button>' : "") + "</li>";
			}).join("") + "</ul>" : "";
			if (!quiet) hmsg(hvList.length ? "Pick a save to add its records to yours (newest copy of each record wins)." : "No MES CRM saves found on @" + u.name + " yet.", hvList.length ? "" : "err");
		}).catch(function (e) { hmsg("Could not read from Hive: " + hvErr(e), "err"); }).then(function () { hvBusySet(false); });
	}
	$("cr-hv-load").addEventListener("click", function () { hvLoad(false); });
	$("cr-hv-list").addEventListener("click", function (e) {
		var b = e.target.closest("[data-hv]"); if (!b || hvBusy) return;
		var it = hvList[+b.dataset.hv]; hvBusySet(true);
		hmsg(it.lock === "pass" ? "Unlocking with your passphrase…" : it.encrypted ? "Confirm in Keychain: decrypt with your memo key…" : "Opening the save…");
		HS().load(it).then(function (d) { hmsg(mergeIn(M.readBackup(d), "Loaded from Hive"), "ok"); }).catch(function (x) { hmsg(hvErr(x), "err"); }).then(function () { hvBusySet(false); });
	});

	/* ---------- Fill window ---------- */
	function addPanel() { if (window.MESPanel) window.MESPanel.add(root, { bar: $("cr-bar") }); }
	if (window.MESPanel) addPanel(); else window.addEventListener("load", addPanel);

	/* ---------- start ---------- */
	if (fresh && /[?&]example=1/.test(location.search)) db = M.example();
	render(); showTab(ui.tab); paintState();
	window.MESCRMDebug = { db: function () { return db; }, set: function (d) { db = M.normalize(d); changed(); }, open: openRec, importText: importText, mergeIn: mergeIn };
})();
