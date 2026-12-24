/* MES Stream Prep page (mes.fm/stream-prep, private). Rules in lib.js (MESStreamPrep). */
(function () {
	"use strict";
	var P = window.MESStreamPrep, KEY = "mes-stream-prep:v1", UIKEY = "mes-stream-prep:ui";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("sp");
	if (!root || !P) return;
	try { localStorage.setItem("mes-owner", "1"); } catch (e) {}

	var S, UI = { edit: false, hide: false, fold: {} };
	try { S = P.normalize(JSON.parse(localStorage.getItem(KEY) || "null")); } catch (e) { S = P.normalize(null); }
	try { Object.assign(UI, JSON.parse(localStorage.getItem(UIKEY) || "{}")); UI.edit = false; } catch (e) {}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("Could not save in this browser."); } }
	function saveUI() { try { localStorage.setItem(UIKEY, JSON.stringify({ hide: UI.hide, fold: UI.fold })); } catch (e) {} }

	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function linkify(s) {
		return esc(s).replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:)"]/g, function (u) {
			return /<template>|&lt;/.test(u) ? u : '<a href="' + u + '" target="_blank" rel="noopener">' + u + "</a>";
		});
	}
	function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
	function fmtDate(d) { if (!d) return ""; var x = new Date(d + "T12:00:00"); return x.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" }); }
	var tt;
	function toast(msg, undo) {
		var t = $("sp-toast");
		if (!t) { t = document.createElement("div"); t.id = "sp-toast"; t.className = "sp-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
		t.innerHTML = esc(msg) + (undo ? ' <button type="button">Undo</button>' : "");
		if (undo) t.querySelector("button").onclick = function () { undo(); t.hidden = true; };
		t.hidden = false;
		clearTimeout(tt); tt = setTimeout(function () { t.hidden = true; }, 6000);
	}
	function snapshot() { return JSON.stringify(S); }
	function restoreSnap(j) { S = P.normalize(JSON.parse(j)); save(); render(); }

	// ---------- render ----------
	function render() {
		var r = P.run(S);
		var ch = S.ch;
		[].forEach.call($("sp-chan").querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.ch === ch)); });
		root.dataset.ch = ch;
		$("sp-empty").hidden = !!r;
		[$("sp-name"), $("sp-date"), $("sp-notes")].forEach(function (el) { el.disabled = !r; });
		if (document.activeElement !== $("sp-name")) $("sp-name").value = r ? r.name : "";
		if (document.activeElement !== $("sp-date")) $("sp-date").value = r ? r.date : "";
		if (document.activeElement !== $("sp-notes")) $("sp-notes").value = r ? r.notes : "";
		$("sp-edit").setAttribute("aria-pressed", String(UI.edit));
		$("sp-hide").setAttribute("aria-pressed", String(UI.hide));
		$("sp-edithint").hidden = !UI.edit;
		$("sp-chname").textContent = P.CHANNELS[ch].short;
		root.classList.toggle("sp-editing", UI.edit);
		var pr = P.progress(r);
		$("sp-prog").hidden = !r;
		$("sp-barfill").style.width = pr.all ? (100 * pr.done / pr.all).toFixed(1) + "%" : "0";
		$("sp-progtxt").textContent = pr.done + " of " + pr.all + " done";
		var nx = r && P.next(r);
		$("sp-next").hidden = !r;
		$("sp-next").innerHTML = nx ? "Next: <b>" + esc(nx.t) + "</b>" + (nx.url ? ' <a class="sp-go" href="' + esc(nx.url) + '" target="_blank" rel="noopener">Open ↗</a>' : "") : "All done ✓";
		renderPhases(r, pr);
		renderHist();
		document.title = (r && r.name ? r.name + " · " : "") + "Stream Prep | MES";
	}

	// a finished section folds itself; opening or closing one by hand wins, per stream
	function isFolded(r, ph, complete) { var f = UI.fold[r.id + ":" + ph]; return UI.edit ? false : f === undefined ? !!complete : f; }
	function renderPhases(r, pr) {
		var box = $("sp-phases");
		if (!r) { box.innerHTML = ""; return; }
		var h = "";
		P.PHASES.forEach(function (ph) {
			var items = r.items.filter(function (i) { return i.ph === ph[0]; });
			var p = pr.ph[ph[0]] || { done: 0, all: 0 };
			if (!items.length && !UI.edit) return;
			var complete = p.all && p.done === p.all;
			var folded = isFolded(r, ph[0], complete);
			h += '<section class="tu-card sp-ph' + (complete ? " is-done" : "") + '" data-ph="' + ph[0] + '">' +
				'<button type="button" class="sp-phh" data-fold="' + ph[0] + '" aria-expanded="' + !folded + '"><span class="sp-arr">' + (folded ? "▸" : "▾") + "</span>" +
				"<h2>" + esc(ph[1]) + '</h2><span class="sp-phc">' + p.done + " / " + p.all + (complete ? " ✓" : "") + "</span></button>";
			if (!folded) {
				h += '<ul class="sp-list">';
				items.forEach(function (it, k) {
					var on = !!r.done[it.id];
					if (UI.hide && on && !UI.edit) return;
					h += '<li class="sp-it' + (on ? " is-on" : "") + '" data-id="' + esc(it.id) + '">';
					if (UI.edit && UI.editing === it.id) {
						h += '<div class="sp-ed"><label class="sp-f"><span>Item</span><input class="tu-input" data-e="t" value="' + esc(it.t) + '"></label>' +
							'<label class="sp-f"><span>How</span><textarea class="tu-input" data-e="how" rows="3">' + esc(it.how) + "</textarea></label>" +
							'<label class="sp-f"><span>Link</span><input class="tu-input" data-e="url" value="' + esc(it.url) + '" placeholder="https://…"></label>' +
							'<label class="sp-f"><span>Phase</span><select class="tu-select" data-e="ph">' + P.PHASES.map(function (q) { return '<option value="' + q[0] + '"' + (q[0] === it.ph ? " selected" : "") + ">" + esc(q[1]) + "</option>"; }).join("") + "</select></label>" +
							'<div class="sp-row"><button type="button" class="tu-btn tu-btn--primary" data-a="esave">Save</button><button type="button" class="tu-btn tu-btn--ghost" data-a="ecancel">Cancel</button></div></div>';
					} else {
						h += '<label class="sp-ck"><input type="checkbox"' + (on ? " checked" : "") + ' data-a="tick"><span class="sp-t">' + esc(it.t) + "</span></label>";
						if (it.url) h += '<a class="sp-go" href="' + esc(it.url) + '" target="_blank" rel="noopener" title="' + esc(it.url) + '">Open ↗</a>';
						if (UI.edit) h += '<span class="sp-eb"><button type="button" data-a="up" title="Move up"' + (k ? "" : " disabled") + '>↑</button><button type="button" data-a="down" title="Move down"' + (k < items.length - 1 ? "" : " disabled") + '>↓</button><button type="button" data-a="edit" title="Edit">✎</button><button type="button" data-a="del" title="Remove">🗑</button></span>';
						if (it.how) h += '<p class="sp-how">' + linkify(it.how) + "</p>";
					}
					h += "</li>";
				});
				h += "</ul>";
				if (UI.edit) h += '<form class="sp-add" data-ph="' + ph[0] + '"><input class="tu-input" name="t" placeholder="Add an item to ' + esc(ph[1]) + '…" autocomplete="off"><button type="submit" class="tu-btn">＋ Add</button></form>';
			}
			h += "</section>";
		});
		box.innerHTML = h;
	}

	function renderHist() {
		var h = "";
		if (!S.runs.length) { $("sp-hist").innerHTML = '<p class="tu-note">None yet.</p>'; return; }
		h += '<ul class="sp-hl">';
		S.runs.forEach(function (r) {
			var p = P.progress(r);
			h += '<li class="' + (r.id === S.curs[S.ch] ? "is-cur" : "") + '" data-run="' + esc(r.id) + '"><button type="button" class="sp-hopen" data-a="open">' +
				'<b>' + esc(r.name || "(no name)") + "</b> <span>" + esc(P.CHANNELS[r.ch].short) + (r.date ? " · " + esc(fmtDate(r.date)) : "") + " · " + p.done + "/" + p.all + "</span></button>" +
				'<button type="button" class="sp-hdel" data-a="rdel" title="Delete this stream\'s list">🗑</button></li>';
		});
		$("sp-hist").innerHTML = h + "</ul>";
	}

	// ---------- events ----------
	$("sp-chan").addEventListener("click", function (e) {
		var b = e.target.closest("button[data-ch]"); if (!b) return;
		if (S.ch === b.dataset.ch) return;
		S.ch = b.dataset.ch; UI.editing = null; save(); render();
	});
	$("sp-new").addEventListener("click", function () {
		var r0 = P.run(S);
		var ch = S.ch, up = P.upcoming(S, ch, upc);
		var r = P.newRun(S, ch, up ? up.name : "", up ? up.date : today());
		save(); render();
		if (!up) $("sp-name").focus();
		toast("New " + P.CHANNELS[ch].short + " stream. Earlier ones are under Past streams.", function () { P.removeRun(S, r.id); if (r0) P.open(S, r0.id); save(); render(); });
	});
	function field(id, key) {
		$(id).addEventListener("input", function () { var r = P.run(S); if (!r) return; r[key] = this.value; r.u = Date.now(); save(); if (key !== "notes") renderHist(); });
	}
	field("sp-name", "name"); field("sp-date", "date"); field("sp-notes", "notes");
	$("sp-edit").addEventListener("click", function () { UI.edit = !UI.edit; UI.editing = null; render(); });
	$("sp-hide").addEventListener("click", function () { UI.hide = !UI.hide; saveUI(); render(); });
	$("sp-untick").addEventListener("click", function () {
		var r = P.run(S); if (!r || !Object.keys(r.done).length) return;
		var snap = snapshot(); r.done = {}; r.u = Date.now(); save(); render();
		toast("Unticked everything.", function () { restoreSnap(snap); });
	});
	$("sp-reset").addEventListener("click", function () {
		var ch = S.ch;
		if (!confirm("Put the " + P.CHANNELS[ch].short + " list back to the default? This stream's list stays as it is.")) return;
		var snap = snapshot(); P.resetTemplate(S, ch); save(); render();
		toast("Default list back for new " + P.CHANNELS[ch].short + " streams.", function () { restoreSnap(snap); });
	});

	$("sp-phases").addEventListener("click", function (e) {
		var f = e.target.closest("[data-fold]");
		if (f) { var r1 = P.run(S), pf = f.dataset.fold, q = P.progress(r1).ph[pf] || { done: 0, all: 0 }; UI.fold[r1.id + ":" + pf] = !isFolded(r1, pf, q.all && q.done === q.all); saveUI(); render(); return; }
		var a = e.target.closest("[data-a]"); if (!a) return;
		var li = a.closest("[data-id]"), r = P.run(S); if (!li || !r) return;
		var id = li.dataset.id, act = a.dataset.a;
		if (act === "tick") return; // handled on change
		if (act === "up" || act === "down") { P.moveItem(S, r, id, act === "up" ? -1 : 1); save(); render(); focusItem(id, act); }
		else if (act === "edit") { UI.editing = id; render(); var i = $("sp-phases").querySelector('[data-id="' + cssq(id) + '"] [data-e="t"]'); if (i) i.focus(); }
		else if (act === "ecancel") { UI.editing = null; render(); }
		else if (act === "esave") {
			var g = function (k) { return li.querySelector('[data-e="' + k + '"]').value; };
			if (!P.editItem(S, r, id, { t: g("t"), how: g("how"), url: g("url"), ph: g("ph") })) { toast("An item needs a name."); return; }
			UI.editing = null; save(); render();
		} else if (act === "del") {
			var snap = snapshot(), t = (r.items.find(function (x) { return x.id === id; }) || {}).t;
			P.removeItem(S, r, id); save(); render();
			toast("Removed \"" + t + "\".", function () { restoreSnap(snap); });
		}
	});
	function cssq(s) { return String(s).replace(/["\\]/g, "\\$&"); }
	function focusItem(id, act) { var b = $("sp-phases").querySelector('[data-id="' + cssq(id) + '"] [data-a="' + act + '"]'); if (b && !b.disabled) b.focus(); }
	$("sp-phases").addEventListener("change", function (e) {
		if (e.target.dataset.a !== "tick") return;
		var r = P.run(S), li = e.target.closest("[data-id]"); if (!r || !li) return;
		P.toggle(r, li.dataset.id, e.target.checked); save(); render();
		var c = $("sp-phases").querySelector('[data-id="' + cssq(li.dataset.id) + '"] input[data-a="tick"]'); if (c) c.focus();
	});
	$("sp-phases").addEventListener("submit", function (e) {
		var fm = e.target.closest(".sp-add"); if (!fm) return;
		e.preventDefault();
		var r = P.run(S), t = fm.t.value.trim(); if (!r || !t) return;
		var it = P.addItem(S, r, fm.dataset.ph, t, "", ""); save(); render();
		var nf = $("sp-phases").querySelector('.sp-add[data-ph="' + fm.dataset.ph + '"] input'); if (nf) nf.focus();
		if (it) toast("Added. Press ✎ on it to add a how note or a link.");
	});
	$("sp-phases").addEventListener("keydown", function (e) {
		if (e.key === "Escape" && UI.editing) { UI.editing = null; render(); }
		if (e.key === "Enter" && e.target.matches('.sp-ed input')) { e.preventDefault(); var b = e.target.closest(".sp-ed").querySelector('[data-a="esave"]'); b.click(); }
	});

	$("sp-hist").addEventListener("click", function (e) {
		var a = e.target.closest("[data-a]"), li = e.target.closest("[data-run]"); if (!a || !li) return;
		var id = li.dataset.run;
		if (a.dataset.a === "open") { P.open(S, id); UI.editing = null; save(); render(); window.scrollTo({ top: root.getBoundingClientRect().top + scrollY - 70, behavior: "smooth" }); }
		else if (a.dataset.a === "rdel") {
			var r2 = S.runs.find(function (x) { return x.id === id; });
			if (!confirm("Delete the list for \"" + (r2.name || "(no name)") + "\"?")) return;
			var snap = snapshot(); P.removeRun(S, id); save(); render();
			toast("Deleted.", function () { restoreSnap(snap); });
		}
	});

	$("sp-dl").addEventListener("click", function () {
		var blob = new Blob([P.backup(S)], { type: "application/json" });
		var a = document.createElement("a");
		a.href = URL.createObjectURL(blob); a.download = "mes-stream-prep-" + today() + ".json";
		document.body.appendChild(a); a.click(); a.remove();
		setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
	});
	$("sp-up").addEventListener("click", function () { $("sp-file").click(); });
	$("sp-file").addEventListener("change", function () {
		var f = this.files[0]; this.value = ""; if (!f) return;
		f.text().then(function (txt) {
			var snap = snapshot();
			try { var res = P.restore(S, txt); } catch (e) { toast("That file is not a Stream Prep backup."); return; }
			save(); render();
			toast("Restored: " + res.added + " new, " + res.updated + " updated.", function () { restoreSnap(snap); });
		});
	});

	window.addEventListener("storage", function (e) {
		if (e.key !== KEY) return;
		try { S = P.normalize(JSON.parse(e.newValue || "null")); render(); } catch (x) {}
	});
	var upc = [];
	fetch("/reminder/upcoming.json").then(function (x) { return x.json(); }).then(function (j) { upc = j.streams || []; }).catch(function () {});
	window.MESStreamPrepDebug = { state: function () { return S; }, render: render };
	render();
})();
