/* MES searchable select: turns any long native <select> into a button + popover with a type-to-search box (accent-insensitive, matches the
   option text, its value and an optional data-search="aliases" attribute), optgroup headings, arrow keys / Enter / Esc, light + dark.
   The <select> stays the source of truth: the page keeps filling it, reading .value and listening for "change"; this only mirrors it
   (a MutationObserver rebuilds the list, a setter-free poll keeps the button label in step when a script sets .value).
   Site rule: any list with 10 or more choices gets a search box.
   The open list is laid over the page in the browser's top layer (popover), so nothing clips it and no fixed bar, Fill window or full
   screen covers it; place() keeps it inside the part of the window that can be seen (also above a phone's keyboard) and it follows its button.
     MESSelect.enhance(select, {placeholder: "Search countries…", noun: "countries"})
       recent: function () { return [values]; }   optional: quick buttons for these choices above the list (asked each time it opens)
     MESSelect.auto(root, min = 10)   enhances every select under root with >= min options (skip one with data-native) */
(function () {
	"use strict";
	/* Where the list goes. b = the button {left, top, right, bottom}, v = what can be seen {left, top, width, height}, w = the wanted width,
	   head = height of the search box and count, list = wanted height of the choices. Down where it fits, else the roomier side; when both
	   sides are too small (a phone held sideways with its keyboard open) it covers the button. -> {left, top, width, list, side} */
	function place(b, v, w, head, list) {
		var M = 6, G = 4, MIN = Math.min(list, 90), R = v.left + v.width, B = v.top + v.height;
		w = Math.min(w, v.width - 2 * M);
		var left = b.left + w <= R - M ? b.left : b.right - w;   // no room to the right: line up with the button's right edge
		left = Math.max(v.left + M, Math.min(R - M - w, left));
		b = { left: b.left, right: b.right, top: Math.min(b.top, B), bottom: Math.max(b.bottom, v.top) };   // a button partly out of sight
		var below = B - M - (b.bottom + G), above = b.top - G - (v.top + M), full = head + list, side, room;
		if (below >= full) side = "down"; else if (above >= full) side = "up"; else side = above > below ? "up" : "down";
		room = side === "up" ? above : below;
		if (room < head + MIN) { side = "over"; room = v.height - 2 * M; }
		var l = Math.max(40, Math.min(list, room - head)), h = head + l, top = side === "up" ? b.top - G - h : b.bottom + G;
		top = Math.max(v.top + M, Math.min(B - M - h, top));
		return { left: Math.round(left), top: Math.round(top), width: Math.floor(w), list: Math.floor(l), side: side };
	}
	if (typeof module !== "undefined" && module.exports) { module.exports = { place: place }; return; }
	/* every rule is scoped under .ss: the site search overlay (site-search.js) also uses .ss-panel, and an unscoped position:absolute moved it to the bottom left */
	if (window.MESSelect) return;
	var CSS = ".ss-native{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}" +
		".ss{position:relative;display:inline-block;max-width:100%;min-width:12em;vertical-align:middle}" +
		".ss .ss-btn{display:flex;align-items:center;justify-content:space-between;gap:.6em;width:100%;box-sizing:border-box;text-align:left;font:inherit;padding:.45em .7em;border:1px solid #b9c1cc;border-radius:.4em;background:#fff;color:#222;cursor:pointer}" +
		".ss .ss-btn:hover,.ss .ss-btn[aria-expanded=true]{border-color:var(--accent,#2563eb)}" +
		".ss .ss-btn span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ss .ss-btn i{font-style:normal;opacity:.6;flex:none}" +
		".ss .ss-panel{position:fixed;inset:auto;margin:0;height:auto;overflow:visible;z-index:2147483600;font-size:1em;background:#fff;color:#222;border:1px solid #b9c1cc;border-radius:.5em;box-shadow:0 10px 30px rgba(0,0,0,.25);padding:.5em;width:min(20em,92vw);box-sizing:border-box}" +
		".ss .ss-panel[hidden]{display:none}" +
		".ss .ss-search{display:block;width:100%;box-sizing:border-box;font:inherit;padding:.45em .7em;border:1px solid #b9c1cc;border-radius:.4em;background:#fff;color:#222}" +
		".ss .ss-rec{display:flex;flex-wrap:wrap;gap:.35em;margin:.5em 0 .1em}.ss .ss-rec[hidden]{display:none}" +
		".ss .ss-rec button{font:inherit;font-size:.9em;padding:.3em .75em;border:1px solid var(--accent,#2563eb);border-radius:2em;background:none;color:#222;cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
		".ss .ss-rec button:hover,.ss .ss-rec button:focus-visible{background:rgba(37,99,235,.12)}body.dark-mode .ss .ss-rec button{color:#eee;background:none;border-color:#8aa4c8}body.dark-mode .ss .ss-rec button:hover{background:rgba(108,182,245,.22)}" +
		".ss .ss-count{font-size:.8em;color:#5f6773;margin:.35em .2em}" +
		".ss .ss-list{max-height:16em;overflow:auto;overscroll-behavior:contain;position:relative;margin:0;padding:0;list-style:none}" +
		".ss .ss-group{font-size:.75em;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#5f6773;padding:.5em .4em .15em;position:sticky;top:0;background:#fff}" +
		".ss .ss-opt{padding:.35em .5em;border-radius:.3em;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
		".ss .ss-opt:hover,.ss .ss-opt.ss-act{background:rgba(37,99,235,.12)}.ss .ss-opt[aria-selected=true]{font-weight:700}" +
		".ss .ss-opt[aria-selected=true]::before{content:'\\2713  ';}" +
		".ss .ss-empty{padding:.6em .4em;color:#5f6773;font-style:italic}" +
		"body.dark-mode .ss .ss-btn,body.dark-mode .ss .ss-panel,body.dark-mode .ss .ss-search,body.dark-mode .ss .ss-group{background:#2a2a2a;color:#eee;border-color:#555}" +
		"body.dark-mode .ss .ss-count,body.dark-mode .ss .ss-group,body.dark-mode .ss .ss-empty{color:#b4b8c4}" +
		"body.dark-mode .ss .ss-opt{color:#eee}body.dark-mode .ss .ss-opt:hover,body.dark-mode .ss .ss-opt.ss-act{background:rgba(108,182,245,.22)}";
	var st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);

	function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
	function fold(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }

	function enhance(sel, opts) {
		if (!sel || sel.__ss) return; sel.__ss = true;
		opts = opts || {};
		var noun = opts.noun || "choices";
		var wrap = el("div", "ss"), btn = el("button", "ss-btn"), btnTxt = el("span"), caret = el("i", "", "▾");
		btn.type = "button"; btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false");
		btn.appendChild(btnTxt); btn.appendChild(caret);
		var panel = el("div", "ss-panel"); panel.hidden = true;
		var POP = typeof panel.showPopover === "function"; if (POP) panel.setAttribute("popover", "manual");   // manual: this script opens and closes it
		var search = el("input", "ss-search"); search.type = "search"; search.placeholder = opts.placeholder || "Type to search…";
		search.setAttribute("aria-label", opts.placeholder || "Search"); search.autocomplete = "off"; search.spellcheck = false;
		var count = el("div", "ss-count"), list = el("ul", "ss-list"); list.setAttribute("role", "listbox");
		var rec = el("div", "ss-rec"); rec.hidden = true; rec.setAttribute("role", "group"); rec.setAttribute("aria-label", "Used last");
		panel.appendChild(search); panel.appendChild(rec); panel.appendChild(count); panel.appendChild(list);
		wrap.appendChild(btn); wrap.appendChild(panel);
		sel.parentNode.insertBefore(wrap, sel.nextSibling);
		sel.classList.add("ss-native"); sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
		if (sel.id) { var lab = document.querySelector('label[for="' + sel.id + '"]'); if (lab) { if (!lab.id) lab.id = sel.id + "-lab"; btn.setAttribute("aria-labelledby", lab.id + " " + (btnTxt.id = sel.id + "-ssv")); lab.addEventListener("click", function (e) { e.preventDefault(); toggle(true); }); } }

		var rows = [], active = -1, lastLabel = null;
		function label() { var o = sel.options[sel.selectedIndex], t = o ? o.textContent : ""; if (t !== lastLabel) { btnTxt.textContent = t; lastLabel = t; } }
		function build() {
			rows = [];
			Array.prototype.forEach.call(sel.children, function (c) {
				var add = function (o, g) { rows.push({ value: o.value, text: o.textContent, group: g, disabled: o.disabled, hay: fold(o.textContent + " " + o.value + " " + (o.getAttribute("data-search") || "")) }); };
				if (c.tagName === "OPTGROUP") Array.prototype.forEach.call(c.children, function (o) { add(o, c.label); });
				else if (c.tagName === "OPTION") add(c, "");
			});
			label(); if (!panel.hidden) render();
		}
		function render() {
			list.innerHTML = ""; active = -1;
			var words = fold(search.value).split(/\s+/).filter(Boolean), shown = 0, lastG = null;
			rows.forEach(function (r, i) {
				if (r.disabled) return;
				if (words.length && !words.every(function (w) { return r.hay.indexOf(w) >= 0; })) return;
				if (r.group && r.group !== lastG) { list.appendChild(el("li", "ss-group", r.group)); }
				lastG = r.group;
				var li = el("li", "ss-opt", r.text); li.setAttribute("role", "option"); li.dataset.i = i;
				li.setAttribute("aria-selected", r.value === sel.value ? "true" : "false");
				list.appendChild(li); shown++;
			});
			var total = rows.filter(function (r) { return !r.disabled; }).length;
			count.textContent = words.length ? shown + " of " + total + " " + noun + " match" : total + " " + noun;
			if (!shown) list.appendChild(el("li", "ss-empty", "Nothing matches “" + search.value + "”."));
			var opts2 = list.querySelectorAll(".ss-opt");
			if (words.length && opts2.length) setActive(0);
			else for (var k = 0; k < opts2.length; k++) if (opts2[k].getAttribute("aria-selected") === "true") { setActive(k, true); break; }
		}
		function setActive(k, center) {
			var o = list.querySelectorAll(".ss-opt"); if (!o.length) return;
			k = Math.max(0, Math.min(o.length - 1, k));
			if (o[active]) o[active].classList.remove("ss-act");
			active = k; o[k].classList.add("ss-act");
			if (center) list.scrollTop = o[k].offsetTop - list.clientHeight / 2; else o[k].scrollIntoView({ block: "nearest" });
		}
		function toggle(open) {
			if (open === undefined) open = panel.hidden;
			if (open === !panel.hidden) return;
			panel.hidden = !open; btn.setAttribute("aria-expanded", open ? "true" : "false");
			if (POP) try { if (open) panel.showPopover(); else panel.hidePopover(); } catch (e) {}
			var on = open ? "addEventListener" : "removeEventListener", vv = window.visualViewport;
			window[on]("resize", settle); window[on]("scroll", onScroll, true); document[on]("pointerdown", outside, true);
			document[on]("fullscreenchange", shut);
			if (vv) { vv[on]("resize", settle); vv[on]("scroll", settle); }
			if (open) { opened = Date.now(); search.value = ""; recents(); render(); layout(); search.focus({ preventScroll: true }); }
		}
		function recents() {
			rec.innerHTML = "";
			(opts.recent ? opts.recent() : []).forEach(function (v) {
				for (var i = 0; i < rows.length; i++) if (rows[i].value === v && !rows[i].disabled) { var b = el("button", "", rows[i].text); b.type = "button"; b.dataset.i = i; rec.appendChild(b); return; }
			});
			rec.hidden = !rec.firstChild;
		}
		rec.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) choose(+b.dataset.i); });
		var opened = 0;
		function shut() { toggle(false); }
		function outside(e) { if (!wrap.contains(e.target)) toggle(false); }
		function settle() { opened = Date.now(); layout(); }   // the phone's keyboard opening or closing, or the window changing size
		function onScroll(e) {
			if (panel.contains(e.target)) return;
			if (Date.now() - opened > 700 && !inSight()) toggle(false); else layout();   // the button has scrolled away: the list goes too
		}
		function inSight() {
			var r = btn.getBoundingClientRect(), t = Math.max(0, r.top), b = Math.min(window.innerHeight, r.bottom);
			for (var e = wrap.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(e).overflowY)) { var c = e.getBoundingClientRect(); t = Math.max(t, c.top); b = Math.min(b, c.bottom); }
			return b > t;
		}
		function layout() {
			if (panel.hidden) return; if (!wrap.isConnected) return shut();
			var r = btn.getBoundingClientRect(), vv = window.visualViewport, st = panel.style, keep = list.scrollTop;
			var v = vv ? { left: vv.offsetLeft, top: vv.offsetTop, width: vv.width, height: vv.height } : { left: 0, top: 0, width: document.documentElement.clientWidth, height: window.innerHeight };
			v.width = Math.min(v.width, document.documentElement.clientWidth);   // not under a scroll bar
			st.width = list.style.maxHeight = ""; st.left = st.top = "0px"; st.maxWidth = v.width - 12 + "px"; st.minWidth = Math.min(r.width, v.width - 12) + "px";
			var z = panel.getBoundingClientRect();   // z.left / z.top: where 0,0 really is without the top layer (a transformed parent)
			var h0 = list.offsetHeight, p = place(r, v, z.width, z.height - h0, h0);
			list.style.maxHeight = p.list + "px"; st.width = p.width + "px"; st.left = p.left - z.left + "px"; st.top = p.top - z.top + "px"; list.scrollTop = keep;
		}
		function choose(i) {
			var r = rows[i]; if (!r) return;
			toggle(false); btn.focus();
			if (sel.value !== r.value) { sel.value = r.value; sel.dispatchEvent(new Event("input", { bubbles: true })); sel.dispatchEvent(new Event("change", { bubbles: true })); }
			label();
		}
		btn.addEventListener("click", function () { toggle(); });
		btn.addEventListener("keydown", function (e) {
			if (e.key === "ArrowDown" || e.key === "ArrowUp" || (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== " ")) {
				e.preventDefault(); toggle(true); if (e.key.length === 1) { search.value = e.key; render(); }
			}
		});
		search.addEventListener("input", function () { render(); layout(); });
		list.addEventListener("click", function (e) { var li = e.target.closest(".ss-opt"); if (li) choose(+li.dataset.i); });
		panel.addEventListener("keydown", function (e) {
			var o = list.querySelectorAll(".ss-opt");
			if (e.key === "ArrowDown") { e.preventDefault(); setActive(active + 1); }
			else if (e.key === "ArrowUp") { e.preventDefault(); setActive(active - 1); }
			else if (e.key === "PageDown") { e.preventDefault(); setActive(active + 8); }
			else if (e.key === "PageUp") { e.preventDefault(); setActive(active - 8); }
			else if (e.key === "Enter") { if (rec.contains(e.target)) return; e.preventDefault(); if (o[active]) choose(+o[active].dataset.i); }
			else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); toggle(false); btn.focus(); }
			else if (e.key === "Tab" && (rec.hidden || rec.contains(e.target) ? !(rec.contains(e.target) && e.target[e.shiftKey ? "previousSibling" : "nextSibling"]) : e.shiftKey)) toggle(false);
		});
		sel.addEventListener("change", label);
		var queued = false;
		new MutationObserver(function () { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; build(); }); }).observe(sel, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["selected", "disabled", "label"] });
		var tick = setInterval(function () { if (!wrap.isConnected && !sel.isConnected && ++gone > 90) return clearInterval(tick); if (!document.hidden) label(); }, 700), gone = 0;   // a script setting .value changes nothing in the DOM
		build();
	}
	function auto(root, min) {
		min = min || 10;
		Array.prototype.forEach.call((root || document).querySelectorAll("select:not([multiple]):not([data-native])"), function (s) { if (s.options.length >= min) enhance(s); });
	}
	window.MESSelect = { enhance: enhance, auto: auto, place: place };
})();
