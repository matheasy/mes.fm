/* A bundle app inside desktop-shell (Mac, Windows): menu commands, light / dark from the computer, the burger menu. */
(function () {
	"use strict";
	var W = window.MESDeskBridge, B = window.MESBUNDLE, D = document, $ = function (i) { return D.getElementById(i); }, U = window.MESBundleUI, S = window.MESBundleStore;
	window.MESDesktop = window.MESDesktop || { bundle: true };
	var menu = $("menu"), scrim = $("menu-scrim"), btn = $("menu-btn"), look = $("app-look");
	function toggle(on) { menu.classList.toggle("open", on); scrim.classList.toggle("open", on); btn.setAttribute("aria-expanded", String(on)); }
	btn.addEventListener("click", function (e) { e.stopPropagation(); toggle(!menu.classList.contains("open")); }); scrim.addEventListener("click", function () { toggle(false); });
	menu.addEventListener("click", function (e) { if (e.target.closest("a,button.r")) toggle(false); });
	D.addEventListener("keydown", function (e) { if (e.key === "Escape") toggle(false); });
	if (!W) return;
	W.onLook(function (v) { look.value = v === "light" || v === "dark" ? v : "auto"; }); look.addEventListener("change", function () { W.look(look.value === "auto" ? "system" : look.value); });
	window.prompt = function (t, v) { return W.prompt(t == null ? "" : String(t), v == null ? "" : String(v)); };
	W.onCommand(function (c) {
		if (c === "home") S.home(); else if (c === "find") { if (B.kind === "home") { $("ba-q").focus(); $("ba-q").select(); } else location.href = "/index.html#find"; }
		else if (c === "fav") { var f = $("ba-fav"); if (f) f.click(); } else if (c === "web") window.open("https://mes.fm/" + (B.slug || B.web), "_blank"); else if (c === "bigger" || c === "smaller") { menu.querySelector('[data-ts="' + (c === "bigger" ? 1 : -1) + '"]').click(); }
		else if (c === "random") { S.open(B.tools[Math.floor(Math.random() * B.tools.length)]); }
	});
	W.onAsk(function (what, done) { done(what === "save-all" ? { ok: true } : { unsaved: [] }); }); W.onOpen(function () { });
	W.state({ name: B.kind === "tool" ? D.title : "", path: "", dirty: false, empty: true, unsaved: [], paths: [], can: {} }); W.ready();
})();
