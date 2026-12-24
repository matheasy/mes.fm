/* The search box of MES Calculators also calculates: "15% of 80", "sqrt(2)*3", "12 ft to m", "increase 80 by 15%".
   MC = the maths of the Calculator page, MESAsk = its plain English, MESUnitsQuick = the search box of Unit Conversion (patches.py puts them in). */
(function () {
	"use strict";
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	window.MESBundleAnswer = function (t) {
		var text = String(t || "").trim(), sum = "", res = "", go = "calculator", name = "Calculator"; if (!/\d/.test(text)) return "";
		var u = null; try { u = window.MESUnitsQuick(text); } catch (e) { /* not a conversion */ }
		if (u) { sum = u.from; res = u.to; go = "unit-conversion"; name = "Unit Conversion"; }
		else {
			var x = text.replace(/=\s*$/, ""), v;
			if (/^[-+]?[\d.,\s]+$/.test(x)) return "";   /* only a number: nothing to work out yet */
			try { v = MC.evaluate(x, { deg: true }); sum = x; } catch (e) { var w = window.MESAsk && MESAsk.calc(x); if (!w) return ""; try { v = MC.evaluate(w.expr, { deg: true }); } catch (e2) { return ""; } sum = w.said; res = w.unit ? " " + w.unit : ""; }
			res = MC.gfmt(v) + res; if (res === "Error") return "";
		}
		return '<div class="cx-ans" role="status"><span>' + esc(sum) + " =</span><b>" + esc(res) + '</b><div><button type="button" data-cx="' + esc(res) + '">Copy</button><a href="/' + go + "?q=" + encodeURIComponent(text) + '">Open in ' + name + "</a></div></div>";
	};
	document.addEventListener("click", function (e) { var b = e.target.closest("[data-cx]"); if (b) navigator.clipboard.writeText(b.dataset.cx.replace(/(\d),(?=\d{3})/g, "$1")).then(function () { window.MESBundleToast("Copied"); }, function () { }); });
	var s = document.createElement("style"); s.textContent = ".cx-ans{margin:.4em 0 .2em;padding:.8em 1em;border-radius:14px;background:#e3f4f1;color:#0b3b37;border:1px solid #9fd3cb}.cx-ans>span{display:block;color:inherit;overflow-wrap:anywhere}.cx-ans b{display:block;font-size:1.7em;line-height:1.3;color:inherit;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text}.cx-ans div{display:flex;flex-wrap:wrap;gap:.6em;margin-top:.5em}.cx-ans :is(button,a){min-height:44px;display:inline-flex;align-items:center;padding:.3em 1.1em;border-radius:999px;border:1px solid #0f766e;background:#0f766e;color:#fff;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}.cx-ans button{background:none;color:inherit}.dark-mode .cx-ans{background:#12332f;color:#d7f3ee;border-color:#2c6a61}"; document.head.appendChild(s);
})();
