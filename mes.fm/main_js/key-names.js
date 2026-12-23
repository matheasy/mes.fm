/* MES key names on a Mac (window.MESKeys; node: require it, tests tool_apps_src/key-names-tests.js). The tools' texts are written with "Ctrl" /
   "Alt" (some menus with ⌘). On a Mac this names the keys that really work: Cmd / Option, or, when "I use a PC keyboard on this Mac" is
   ticked, the names printed on that keyboard: Windows (= Cmd) / Alt. It watches the page, so menus, tips, messages and dialogs made later
   are covered too. One choice for every page that loads it (localStorage mes-pckeys). Nothing happens on Windows / Linux.
     MESKeys.tick()  -> the HTML of the tick box ("" when not on a Mac): put it in the page's shortcuts window; or write <span data-mes-kntick></span>.
   html.mes-pckeys is set while PC names show ("Windows" is a long word: pages hide small hints with it).
   Never touched: text boxes, editable text and anything inside [data-nokeys]. */
(function (G) {
	"use strict";
	var K = {}, HAS = /Ctrl|Cmd|\bAlt\b|[⌘⌥⌃⇧]/;
	var SYM = [["⌘", "Windows"], ["⌃", "Ctrl"], ["⌥", "Alt"], ["⇧", "Shift"]];
	K.text = function (s, pc) {
		s = String(s); if (!HAS.test(s)) return s;
		if (/\bCtrl\b/.test(s)) s = s.replace(/ \((?:Cmd|⌘)[^()]*\)/g, "");   // "Ctrl+V (Cmd+V on a Mac)"
		s = s.replace(/\bCtrl ?(?:\/|,|or) ?Cmd\b/g, "Ctrl").replace(/\b(Ctrl|Cmd)\b/g, pc ? "Windows" : "Cmd");
		if (!pc) return s === "Alt" ? "Option" : s.replace(/\bAlt(?= ?[+\/]|-[a-z]| (?:keys|while|resizes|subtracts|un))/g, "Option");
		return s.replace(/[⌘⌥⌃⇧]+(?=[^\s⌘⌥⌃⇧])/g, function (m) { return SYM.filter(function (x) { return m.indexOf(x[0]) >= 0; }).map(function (x) { return x[1]; }).join("+") + "+"; });
	};
	if (typeof module === "object" && module.exports) { module.exports = K; return; }
	if (G.MESKeys) return; G.MESKeys = K;
	K.mac = /Mac|iPhone|iPad/.test(navigator.platform || "");
	K.tick = function () { return !K.mac ? "" : '<label class="mes-kntick"><input type="checkbox" data-mes-pckeys' + (K.pc ? " checked" : "") + "> I use a PC keyboard on this Mac (show its key names)</label>"; };
	if (!K.mac) return;
	function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
	var saved = get("mes-pckeys");
	K.pc = saved === "1";
	/* never chosen here: follow the same tick in Notes, the Screen Recorder or the spreadsheet editor */
	if (saved == null) K.pc = ["mes-notes:ui", "mes-excel:v1", "mes-screen-recorder:v1"].some(function (k) { try { return !!(JSON.parse(get(k) || "{}") || {}).pckb; } catch (e) { return false; } });
	var ATT = ["title", "placeholder"], SKIP = "script,style,textarea,input,[contenteditable='true'],[data-nokeys]";
	var texts = new WeakMap(), atts = new WeakMap();   // node -> {o: as written, t: as shown}
	function doText(n) {
		var v = n.nodeValue, r = texts.get(n); if (r && r.t === v) v = r.o; else if (!HAS.test(v)) return;
		if (!n.parentElement || n.parentElement.closest(SKIP)) return;
		var t = K.text(v, K.pc); texts.set(n, { o: v, t: t }); if (t !== n.nodeValue) n.nodeValue = t;
	}
	function doAtt(el, a) {
		var v = el.getAttribute(a); if (v == null) return; var m = atts.get(el), r = m && m[a];
		if (r && r.t === v) v = r.o; else if (!HAS.test(v)) return;
		if (el.closest("[data-nokeys]")) return;
		var t = K.text(v, K.pc); if (!m) atts.set(el, m = {}); m[a] = { o: v, t: t }; if (t !== el.getAttribute(a)) el.setAttribute(a, t);
	}
	function walk(n) {
		if (n.nodeType === 3) { doText(n); return; } if (n.nodeType !== 1) return;
		ATT.forEach(function (a) { if (n.hasAttribute(a)) doAtt(n, a); });
		n.querySelectorAll("[title],[placeholder]").forEach(function (el) { ATT.forEach(function (a) { doAtt(el, a); }); });
		var w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), x, list = []; while ((x = w.nextNode())) if (texts.has(x) || HAS.test(x.nodeValue)) list.push(x); list.forEach(doText);
	}
	function start() {
		var st = document.createElement("style"); st.textContent = ".mes-kntick{display:flex;align-items:center;gap:.5em;margin:.6em 0;cursor:pointer;color:inherit}.mes-kntick input{flex:none}"; document.head.appendChild(st);
		document.querySelectorAll("[data-mes-kntick]").forEach(function (el) { el.innerHTML = K.tick(); });
		function cls() { document.documentElement.classList.toggle("mes-pckeys", K.pc); }
		cls(); walk(document.body);
		new MutationObserver(function (l) { l.forEach(function (m) { if (m.type === "childList") m.addedNodes.forEach(walk); else if (m.type === "characterData") doText(m.target); else doAtt(m.target, m.attributeName); }); })
			.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATT });
		document.addEventListener("change", function (e) {
			if (!e.target.matches || !e.target.matches("[data-mes-pckeys]")) return; K.pc = e.target.checked; try { localStorage.setItem("mes-pckeys", K.pc ? "1" : "0"); } catch (x) { /* this visit only */ }
			document.querySelectorAll("[data-mes-pckeys]").forEach(function (el) { el.checked = K.pc; }); cls(); walk(document.body);
		});
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})(typeof window !== "undefined" ? window : globalThis);
