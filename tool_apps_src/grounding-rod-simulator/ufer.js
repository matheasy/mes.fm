/* MES Grounding Rod Simulator -- Ufer tab extras: rod vs Ufer comparison numbers, and Fill window / Full screen for any .gr-fullable card. */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	if (!$("gr")) return;
	function num(s) { var x = parseFloat(String(s).replace(/,/g, "")); return isFinite(x) ? x : NaN; }
	function upd() {
		if (!$("gr-ucsvg")) return;
		$("gr-uc-r1").textContent = $("gr-uR1") ? $("gr-uR1").textContent : "–";
		$("gr-uc-r2").textContent = $("gr-uR") ? $("gr-uR").textContent : "–";
		var L = num($("gr-ulen").value), lu = $("gr-ulu").value, w = num($("gr-uw").value) / 100, t = num($("gr-ut").value) / 100;
		if (lu === "ft") L *= 0.3048;
		var a2 = L * (w + 2 * t), a1 = Math.PI * 0.0159 * 2.44;
		if (isFinite(a2)) $("gr-uc-a2").textContent = "≈ " + (a2 >= 10 ? Math.round(a2) : a2.toFixed(1)) + " m² (" + Math.round(a2 / a1) + "× the rod)";
		$("gr-uc-a1").textContent = "≈ " + a1.toFixed(2) + " m² of soil";
	}
	["gr-usoil", "gr-urho", "gr-urc", "gr-ushape", "gr-ulen", "gr-ulu", "gr-usteel", "gr-ubars", "gr-uw", "gr-ut", "gr-ub", "gr-uvb"].forEach(function (id) { var el = $(id); if (el) { el.addEventListener("input", function () { setTimeout(upd, 0); }); el.addEventListener("change", function () { setTimeout(upd, 0); }); } });
	if ($("gr-uR")) new MutationObserver(upd).observe($("gr-uR"), { childList: true, characterData: true, subtree: true });
	setTimeout(upd, 60);
	/* Fill window / Full screen */
	var cur = null;
	function label(card) { var w = card.querySelector('[data-full="win"]'), f = card.querySelector('[data-full="fs"]'); if (w) w.textContent = card.classList.contains("gr-full") && !document.fullscreenElement ? "✕ Close" : "⤢ Fill window"; if (f) f.textContent = document.fullscreenElement === card ? "✕ Exit full screen" : "⛶ Full screen"; }
	function win(card, on) { card.classList.toggle("gr-full", on); document.documentElement.style.overflow = on ? "hidden" : ""; cur = on ? card : null; label(card); window.dispatchEvent(new Event("resize")); }
	document.addEventListener("click", function (e) {
		var b = e.target.closest("[data-full]"); if (!b) return; var card = b.closest(".gr-fullable"); if (!card) return;
		if (b.dataset.full === "win") { if (document.fullscreenElement) document.exitFullscreen(); win(card, !card.classList.contains("gr-full")); }
		else if (document.fullscreenElement === card) document.exitFullscreen();
		else if (card.requestFullscreen) { if (cur) win(cur, false); card.requestFullscreen().catch(function () { win(card, true); }); }
		else win(card, true);
	});
	document.addEventListener("fullscreenchange", function () { [].forEach.call(document.querySelectorAll(".gr-fullable"), label); window.dispatchEvent(new Event("resize")); });
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && cur && !document.querySelector(".gr-lb:not([hidden])")) win(cur, false); });
})();
