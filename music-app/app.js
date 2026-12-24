/* MES Music, phone and desktop: the three tabs. Each tool keeps running (or keeps its state) while another tab is open; its own sheet for
   options and one for help. window.MESTabs = {show(id), cur(), back(), closeAll(), options()}. Runs before the three tools. */
(function () {
	"use strict";
	var K = window.MESKitM, IDS = ["ch", "mm", "tn"], KEY = "mes-music-app:tab", cur = "mm", wideMq = matchMedia("(min-width:900px) and (min-height:521px)"), $ = function (id) { return document.getElementById(id); };
	function app(id) { return $((id || cur) + "-app"); } function get(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } } function put(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* no storage */ } }
	function redraw() { setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 30); }
	function show(id, quiet) {
		if (IDS.indexOf(id) < 0) return; cur = id; IDS.forEach(function (x) { $(x).hidden = x !== id; var t = $("tab-" + x); t.setAttribute("aria-selected", x === id ? "true" : "false"); t.tabIndex = x === id ? 0 : -1; });
		[].forEach.call(document.querySelectorAll("[data-web]"), function (a) { a.style.order = a.dataset.web === id ? -1 : ""; }); put(KEY, id); if (!quiet) window.dispatchEvent(new Event("mes-tab")); redraw();
	}
	/* options: beside the picture in a wide window (remembered per tool), else a sheet */
	function paintOpt(id) { var a = app(id), on = wideMq.matches ? a.classList.contains("optw") : a.classList.contains("opt"); $(id + "-optb").setAttribute("aria-pressed", on ? "true" : "false"); $(id + "-optb").setAttribute("aria-expanded", on ? "true" : "false"); }
	function options(id, on) { id = id || cur; var a = app(id), c = wideMq.matches ? "optw" : "opt"; if (on == null) on = !a.classList.contains(c); a.classList.toggle(c, on); if (c === "optw") put("mes-music-app:opt-" + id, on ? "1" : "0"); paintOpt(id); redraw(); }
	function help(id, on) { var s = $(id + "-hsheet"); s.classList.toggle("open", on); if (on) { s.querySelector(".mu-sh-in").scrollTop = 0; s.querySelector("[data-close]").focus({ preventScroll: true }); } else $(id + "-helpb").focus({ preventScroll: true }); }
	function back() { var s = document.querySelector(".mu-sheet.open"); if (s) { help(s.id.slice(0, 2), false); return true; } if (!wideMq.matches && app().classList.contains("opt")) { options(cur, false); return true; } return false; }
	/* the tools call these two when they start */
	K.help = function (btn) { var id = btn.id.slice(0, 2); btn.textContent = "?"; btn.title = "Help"; btn.setAttribute("aria-label", "Help"); btn.addEventListener("click", function () { help(id, true); }); };
	K.panel = function (a, bar, stage, onChange) {
		var id = a.id.slice(0, 2), b = document.createElement("button"), h = document.createElement("div"); b.type = "button"; b.className = "mu-b"; b.id = id + "-optb"; b.textContent = "⚙ Options"; bar.insertBefore(b, $(id + "-helpb")); b.addEventListener("click", function () { options(id); });
		h.className = "mu-oh"; h.innerHTML = '<b>Options</b><button type="button" class="mu-b">Done</button>'; var ctl = a.querySelector(".mu-ctl"); ctl.insertBefore(h, ctl.firstChild); h.lastChild.addEventListener("click", function () { options(id, false); });
		stage.addEventListener("pointerdown", function () { if (!wideMq.matches && a.classList.contains("opt") && id === "ch") options(id, false); });
		if (get("mes-music-app:opt-" + id, "1") === "1") a.classList.add("optw"); paintOpt(id); window.addEventListener("resize", onChange); wideMq.addEventListener("change", function () { paintOpt(id); });
	};
	document.addEventListener("click", function (e) {
		var t = e.target.closest && e.target.closest("[data-tab]"); if (t) { closeSheets(); show(t.dataset.tab); return; }
		if (e.target.closest && e.target.closest("[data-close]") || e.target.classList && e.target.classList.contains("mu-sheet")) back();
	});
	/* a view picked in the row at the top is scrolled fully into sight */
	document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest(".mu-bar .mu-chips button"); if (b) setTimeout(function () { var n = document.getElementById(b.id) || b, c = n.parentNode; c.scrollTo({ left: n.offsetLeft - c.offsetLeft - (c.clientWidth - n.offsetWidth) / 2, behavior: "smooth" }); }, 60); });
	function closeSheets() { [].forEach.call(document.querySelectorAll(".mu-sheet.open"), function (s) { s.classList.remove("open"); }); if (!wideMq.matches) { app().classList.remove("opt"); paintOpt(cur); } }
	$("mu-tabs").addEventListener("keydown", function (e) { var d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!d || !e.target.dataset.tab) return; e.preventDefault(); e.stopPropagation(); show(IDS[(IDS.indexOf(cur) + d + 3) % 3]); $("tab-" + cur).focus(); });
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && back()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
	window.MESTabs = { show: show, cur: function () { return cur; }, back: back, closeAll: closeSheets, options: options, help: help, next: function (d) { show(IDS[(IDS.indexOf(cur) + d + 3) % 3]); } };
	show(get(KEY, "mm"), true);
})();
