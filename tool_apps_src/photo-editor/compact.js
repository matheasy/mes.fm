/* Compact header (2026-12-01): the header took four rows (menus + search, a row of buttons, the tab strip, the tool options). Compact (the default)
   puts the tab strip up in the menu row, makes the search box small until it is clicked, and moves the buttons people rarely press (Link,
   Cloud, Full screen, Simple, the file name already shown on the tab) into a ⋯ More menu. "Show all buttons" in that menu brings the old header back. */
(function () {
	"use strict";
	var PE = window.PE; if (!PE) return;
	var KEY = "mes-photo-editor:compact";
	function $(id) { return document.getElementById(id); }
	function on() { try { return localStorage.getItem(KEY) !== "0"; } catch (e) { return true; } }
	function apply(c) {
		var root = $("pe"), top = root && root.querySelector(".pe-top"), tabs = $("pe-tabs"), opts = $("pe-opts"), search = $("pe-searchw"); if (!top || !tabs) return;
		root.classList.toggle("pe-compact", c);
		if (tabs.parentNode === top) root.insertBefore(tabs, opts);   // 2026-12-05: the tabs always have their own row (hideable), the top row stays one line
		var b = $("pe-compactbtn"); if (b) { b.hidden = c; }
		if (PE.fitTop) setTimeout(PE.fitTop, 0);
		window.dispatchEvent(new Event("resize"));
	}
	function set(c) { try { if (c) localStorage.removeItem(KEY); else localStorage.setItem(KEY, "0"); } catch (e) {} apply(c); }
	PE.setCompactHeader = set; PE.isCompactHeader = on;
	/* tab row: shown / hidden (localStorage "0" = hidden); while hidden a "▾ <tab name>" button in the top row brings it back */
	var TKEY = "mes-photo-editor:tabsrow";
	function tabsOn() { try { return localStorage.getItem(TKEY) !== "0"; } catch (e) { return true; } }
	function applyTabs(v) { var root = $("pe"); if (root) root.classList.toggle("pe-notabs", !v); label(); if (PE.fitTop) PE.fitTop(); window.dispatchEvent(new Event("resize")); }
	PE.setTabsRow = function (v) { try { if (v) localStorage.removeItem(TKEY); else localStorage.setItem(TKEY, "0"); } catch (e) {} applyTabs(v); };
	function label() {
		var b = $("pe-tabsshow"), strip = $("pe-tabs"); if (!b || !strip) return;
		var n = strip.querySelectorAll(".pe-tab").length, cur = strip.querySelector(".pe-tab.is-on .pe-tab-n");
		b.hidden = strip.hidden || !n;
		b.textContent = "▾ " + (cur ? cur.textContent : "Tabs") + (n > 1 ? " (+" + (n - 1) + ")" : "");
		b.title = "Switch tab, open a new one, or show the row of tabs" + (n > 1 ? " (" + n + " open)" : "");
	}
	PE.onTabsDrawn = function () { label(); fitTop(); };
	/* keep the top row on ONE line when it can: if it wraps, try icons-only for Blur / hide, Adjust and Copy; if it still wraps, give the labels back
	   (a second row is better than squeezed buttons). Never sideways scrolling. */
	var fitting = false;
	function oneRow() { var mb = $("pe-menubar"), ex = $("pe-export"); return !mb || !ex || !ex.offsetWidth || Math.abs(ex.getBoundingClientRect().top - mb.getBoundingClientRect().top) < 12; }
	function fitTop() {
		var root = $("pe"); if (!root || fitting) return; fitting = true;
		root.classList.remove("pe-tight");
		if (root.classList.contains("pe-compact") && !oneRow()) { root.classList.add("pe-tight"); if (!oneRow()) root.classList.remove("pe-tight"); }
		fitting = false;
	}
	PE.fitTop = fitTop;
	var lastW = 0, fitT = 0;
	function watch() { var root = $("pe"); if (!root || !window.ResizeObserver) return; new ResizeObserver(function () { var w = root.clientWidth; if (w === lastW) return; lastW = w; later(); }).observe(root);
		var tr = root.querySelector(".pe-top-r"); if (tr && window.MutationObserver) new MutationObserver(function () { if (!fitting) later(); }).observe(tr, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden"] }); }   // button labels change (Full window -> Exit full window, saved ...)
	function later() { clearTimeout(fitT); fitT = setTimeout(fitTop, 60); }
	function click(id) { var e = $(id); if (e) e.click(); }
	function menu(btn) {
		var r = btn.getBoundingClientRect(), simple = PE.isSimple && PE.isSimple(), cloud = $("mcl-btn-photo");
		var items = [
			{ label: "🔗 Get a link to this picture", act: function () { click("pe-share"); } }
		];
		if (cloud) items.push({ label: "☁ Cloud: save / open a project", act: function () { cloud.click(); } });
		items.push("-", { label: "⛶ Full screen", key: "Shift+F", act: function () { click("pe-fsbtn"); } });
		if ($("pe-simplebtn")) items.push({ label: simple ? "✨ Leave Simple mode" : "✨ Simple mode", act: function () { click("pe-simplebtn"); } });
		items.push("-", { label: "▾ Show all buttons (taller header)", act: function () { set(false); PE.toast("All buttons shown. The ▴ button at the right makes the header compact again"); } });
		PE.popMenu(items, Math.max(8, r.right - 260), r.bottom + 2);
	}
	function init() {
		var tr = document.querySelector("#pe .pe-top-r"), exp = $("pe-export"); if (!tr || $("pe-more")) return;
		var m = document.createElement("button"); m.type = "button"; m.className = "pe-ib pe-ib--txt"; m.id = "pe-more"; m.textContent = "⋯"; m.title = "More: Link, Cloud, Full screen, Simple mode"; m.setAttribute("aria-label", "More buttons"); m.setAttribute("data-noico", "");
		m.addEventListener("click", function () { menu(m); });
		var c = document.createElement("button"); c.type = "button"; c.className = "pe-ib"; c.id = "pe-compactbtn"; c.textContent = "▴"; c.title = "Compact header: tabs in the menu row, rarely used buttons in a ⋯ menu"; c.setAttribute("aria-label", "Compact header"); c.setAttribute("data-noico", "");
		c.addEventListener("click", function () { set(true); });
		tr.insertBefore(m, exp || null); tr.appendChild(c);
		var ts = document.createElement("button"); ts.type = "button"; ts.className = "pe-ib pe-ib--txt"; ts.id = "pe-tabsshow"; ts.hidden = true; ts.setAttribute("data-noico", "");
		ts.addEventListener("click", function () {   // a menu of the open tabs: pick one straight away, or bring the row back
			var r = ts.getBoundingClientRect(), list = PE.tabs ? PE.tabs() : [], cur = PE.tabCurrent ? PE.tabCurrent() : null;
			var items = list.map(function (t) { return { label: (t === cur ? "✓ " : "\u2003 ") + PE.tabName(t), act: function () { if (t !== cur) PE.switchTab(t); } }; });
			items.push("-", { label: "＋ New image…", act: function () { PE.dlgNew(); } }, { label: "Open picture / PSD / project…", act: function () { PE.pickOpen(); } }, "-", { label: "▾ Show the row of tabs", act: function () { PE.setTabsRow(true); } });
			PE.popMenu(items, r.left, r.bottom + 2);
		});
		var top = document.querySelector("#pe .pe-top"); if (top) top.insertBefore(ts, $("pe-searchw"));
		applyTabs(tabsOn()); watch(); setTimeout(fitTop, 300);
		var cp = $("pe-copy"); if (cp && exp) tr.insertBefore(cp, exp);   // Copy always sits right before Export (shown in both header styles)
		apply(on());
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(init, 0); }); else setTimeout(init, 0);
})();
