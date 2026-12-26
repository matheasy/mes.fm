/* MES Command Search (2026-12-26): one box that finds any button, menu entry or setting of a tool, like the one in /photo and /video.
 *   MESCmd.add(root, { btn: button that opens it, scan: [[css selector, group name], ...], extra: function () { return [{ l, g, sub, hay, run }] }, key: "k", busy: fn })
 * The list is read from the page each time it opens (buttons, labels with a tick box), so nothing has to be kept in step by hand.
 * The panel sits inside root, so it also works while the tool fills the window or the screen. Ctrl / Cmd + K opens it (unless busy() is true). */
(function () {
	"use strict";
	if (window.MESCmd) return;
	var CSS = ".mcs{position:absolute;left:50%;top:3.2em;transform:translateX(-50%);z-index:2147483200;width:min(32em,calc(100% - 1em));box-sizing:border-box;padding:.6em;border-radius:.7em;background:#fff;color:#1c1f24;border:1px solid #c5cad3;box-shadow:0 1em 2.6em rgba(0,0,0,.35);font-size:16px;text-align:left}.mcs[hidden]{display:none!important}" +
		".mcs input{width:100%;box-sizing:border-box;font:inherit;padding:.55em .7em;border:1.5px solid #7a8290;border-radius:.5em;background:#fff;color:#1c1f24}.mcs input:focus{outline:2px solid #3b82f6;outline-offset:0}.mcs-l{max-height:min(22em,50vh);overflow:auto;margin-top:.4em}" +
		".mcs button{display:flex;align-items:center;gap:.6em;width:100%;text-align:left;font:inherit;font-size:.95em;padding:.5em .6em;border:0;border-radius:.4em;background:none;color:#1c1f24;cursor:pointer}.mcs button[aria-selected=true],.mcs button:hover{background:#e3ecfb}.mcs .mcs-t{flex:1;color:inherit}.mcs small{color:#596273;font-size:.8em;white-space:nowrap}.mcs .mcs-n{padding:.6em;color:#596273;margin:0}" +
		"html body.dark-mode .mcs{background:#23272e;color:#eef1f5;border-color:#4a515c}html body.dark-mode .mcs input{background:#15181c;color:#eef1f5;border-color:#7a8290}html body.dark-mode .mcs button{color:#eef1f5}html body.dark-mode .mcs button[aria-selected=true],html body.dark-mode .mcs button:hover{background:#38465c}html body.dark-mode .mcs small,html body.dark-mode .mcs .mcs-n{color:#b3bbc7}";
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function tidy(s) { return String(s || "").replace(/[\u25be\u25b8\u25bc\u2197]/g, "").replace(/\s+/g, " ").trim(); }
	/* is it switched off by the program itself (not just inside a closed menu)? */
	function off(b, stop) { if (b.disabled) return true; for (var n = b; n && n !== stop && n.nodeType === 1; n = n.parentNode) { if (n.hidden && n === b) return true; if (n.hasAttribute("data-nocmd")) return true; if (n === b && getComputedStyle(n).display === "none") return true; } return false; }
	function scan(root, groups) {
		var out = [], seen = {};
		groups.forEach(function (g) {
			root.querySelectorAll(g[0]).forEach(function (box) {
				(/^(BUTTON|LABEL)$/.test(box.tagName) ? [box] : Array.prototype.slice.call(box.querySelectorAll("button, label"))).forEach(function (b) {
					if (off(b, box)) return; var chk = b.tagName === "LABEL" ? b.querySelector("input[type=checkbox], input[type=radio]") : null; if (b.tagName === "LABEL" && !chk) return;
					var tip = tidy(b.getAttribute("title")), text = tidy(b.textContent), al = tidy(b.getAttribute("aria-label")), l = /[A-Za-z]{2}/.test(text) ? text : (al || tip || text); if (!/[A-Za-z]{2}/.test(l)) return;
					if (l.length > 90) l = l.slice(0, 88) + "\u2026"; var id = g[1] + "|" + l; if (seen[id]) return; seen[id] = 1;
					out.push({ l: l, g: g[1], el: b, chk: chk, on: chk ? chk.checked : null, hay: (l + " " + tip + " " + al + " " + g[1]).toLowerCase() });
				});
			});
		});
		return out;
	}
	function add(root, o) {
		if (!document.getElementById("mcs-css")) { var st = document.createElement("style"); st.id = "mcs-css"; st.textContent = CSS; document.head.appendChild(st); }
		var p = document.createElement("div"); p.className = "mcs"; p.hidden = true; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Search for a tool or setting");
		p.innerHTML = '<input type="search" placeholder="' + esc(o.placeholder || "Find a tool or setting…") + '" aria-label="Find a tool or setting" autocomplete="off" spellcheck="false"><div class="mcs-l" role="listbox"></div>'; root.appendChild(p);
		var inp = p.firstChild, list = p.lastChild, all = [], hits = [], sel = 0;
		function draw() {
			list.innerHTML = hits.length ? hits.map(function (x, i) { return '<button type="button" role="option" data-i="' + i + '" aria-selected="' + (i === sel) + '"><span class="mcs-t">' + esc(x.l) + "</span><small>" + esc(x.on == null ? x.sub || x.g : (x.on ? "on" : "off") + " · " + x.g) + "</small></button>"; }).join("") : '<p class="mcs-n">Nothing matches. Try another word' + (o.eg ? ", like " + esc(o.eg) : "") + ".</p>";
			var c = list.querySelector("[aria-selected=true]"); if (c && c.scrollIntoView) c.scrollIntoView({ block: "nearest" });
		}
		function run() {
			var q = inp.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
			hits = !q.length ? all.slice(0, 60) : all.map(function (x) { var l = x.l.toLowerCase(), t = q.every(function (w) { return l.indexOf(w) >= 0; }), h = q.every(function (w) { return x.hay.indexOf(w) >= 0; }); return { x: x, s: t ? (new RegExp("(^|\\W)" + q[0].replace(/[^\w]/g, "\\$&")).test(l) ? 3 : 2) : h ? 1 : 0 }; }).filter(function (r) { return r.s; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 30).map(function (r) { return r.x; });
			sel = 0; draw();
		}
		function open() { all = scan(root, o.scan || []).concat(o.extra ? o.extra() : []); all.forEach(function (x) { x.hay = x.hay || (x.l + " " + (x.g || "")).toLowerCase(); }); if (o.before) o.before(); p.hidden = false; inp.value = ""; run(); inp.focus(); }
		function shut() { p.hidden = true; }
		function go(i) {
			var x = hits[i]; if (!x) return; shut();
			/* after this click has gone by: a click outside a menu closes it */
			setTimeout(function () { if (x.run) x.run(); else { (x.chk || x.el).click(); if (x.chk && o.toast) o.toast(x.l + ": " + (x.chk.checked ? "on" : "off")); } }, 0);
		}
		inp.addEventListener("input", run);
		p.addEventListener("keydown", function (e) {
			e.stopPropagation();
			if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, Math.min(hits.length - 1, sel + (e.key === "ArrowDown" ? 1 : -1))); draw(); }
			else if (e.key === "Enter") { e.preventDefault(); go(sel); } else if (e.key === "Escape") { e.preventDefault(); shut(); if (o.btn) o.btn.focus(); }
		});
		list.addEventListener("click", function (e) { var b = e.target.closest("[data-i]"); if (b) go(+b.dataset.i); });
		document.addEventListener("pointerdown", function (e) { if (!p.hidden && !p.contains(e.target) && !(o.btn && o.btn.contains(e.target))) shut(); }, true);
		if (o.btn) o.btn.addEventListener("click", function () { if (p.hidden) open(); else shut(); });
		if (o.key !== false) document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === (o.key || "k") && (root.offsetParent !== null || getComputedStyle(root).position === "fixed") && !(o.busy && o.busy())) { e.preventDefault(); e.stopPropagation(); if (p.hidden) open(); else inp.focus(); } }, true);
		return { open: open, close: shut, scan: function () { return scan(root, o.scan || []); } };
	}
	window.MESCmd = { add: add };
})();
