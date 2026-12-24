/* MES Photo Editor for phones and tablets: the bars and sheets around mes.fm/photo's own editor (window.PE), and what office-apps/native.js asks for. */
(function () {
	"use strict";
	var PE = window.PE, $ = function (id) { return document.getElementById(id); }, root = $("pe"), mk = function (t, c, h) { var e = document.createElement(t); if (t === "button") e.type = "button"; if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
	function ic(p) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>"; }
	function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	root.classList.remove("pe-simple"); if (PE.isCompactHeader && !PE.isCompactHeader()) PE.setCompactHeader(true); if (PE.setTabsRow) PE.setTabsRow(true);

	/* ---------- picking ---------- */
	function pick(o, cb) {
		var i = mk("input"); i.type = "file"; i.accept = o.accept; i.multiple = !!o.multiple; if (o.camera) i.setAttribute("capture", "environment"); i.style.display = "none"; document.body.appendChild(i);
		i.addEventListener("change", function () { var f = [].slice.call(i.files); i.remove(); if (f.length) cb(f); }); i.addEventListener("cancel", function () { i.remove(); }); i.click();
	}
	function openIn(f) { PE.openFiles(f); } function place(f) { PE.openFiles(f, { place: true }); }
	$("pa-photo").onclick = function () { pick({ accept: "image/*", multiple: true }, openIn); }; $("pa-cam").onclick = function () { pick({ accept: "image/*", camera: true }, openIn); };
	function addPicture() { sheet("Add to this picture", [["Photo as a new layer", function () { pick({ accept: "image/*", multiple: true }, place); }], ["Camera", function () { pick({ accept: "image/*", camera: true }, place); }], ["Paste", function () { PE.pasteInternal(); }], ["Open another picture", function () { pick({ accept: "image/*", multiple: true }, openIn); }], ["Open a file (PSD, GIMP, project)", function () { PE.pickOpen ? PE.pickOpen() : $("pe-e-open").click(); }]]); }
	function sheet(title, items) {
		var s = mk("div"), b = mk("div"); s.id = "as-scrim"; b.id = "as-box"; b.appendChild(mk("div", "t", esc(title))); s.appendChild(b);
		items.concat([["Cancel"]]).forEach(function (x) { var e = mk("button", "", esc(x[0])); e.onclick = function () { s.remove(); if (x[1]) x[1](); }; b.appendChild(e); });
		s.onclick = function (e) { if (e.target === s) s.remove(); }; document.body.appendChild(s);
	}

	/* ---------- the bar on top ---------- */
	var bar = mk("div"), I = {
		undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>', more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
		layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', add: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/>',
		adj: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', fil: '<circle cx="9" cy="9" r="6"/><circle cx="15" cy="15" r="6"/>', fx: '<path d="M13 2 5 14h6l-1 8 8-12h-6z"/>', cut: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7" stroke-dasharray="3 3"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>'
	};
	bar.id = "pa-bar"; root.insertBefore(bar, root.firstChild); bar.appendChild($("menu-btn"));
	function btn(id, html, name, act, cls) { var b = mk("button", "pa-b " + (cls || ""), html); b.id = id; b.title = name; b.setAttribute("aria-label", name); b.onclick = act; bar.appendChild(b); return b; }
	var bu = btn("pa-undo", ic(I.undo), "Undo", function () { PE.undo(); }, "need"), br = btn("pa-redo", ic(I.redo), "Redo", function () { PE.redo(); }, "need"), bz = btn("pa-zoom", "Fit", "Show the whole picture", function () { PE.fitScreen(); }, "z need");
	bar.appendChild(mk("span", "g"));
	btn("pa-full", ic(I.full), "Only the picture", function () { clean(true); }, "need"); btn("pa-more", ic(I.more), "All commands", function () { commands(); }); var bl = btn("pa-layers", ic(I.layers), "Layers, colours, history", function () { side(root.classList.contains("pa-side") ? "" : "layers"); }, "need"); btn("pa-save", "Save", "Save or share", function () { save(); }, "p need");
	var show = mk("button", "pa-b", ic(I.full)); show.id = "pa-show"; show.setAttribute("aria-label", "Show the tools"); show.onclick = function () { clean(false); }; root.appendChild(show);
	function clean(on) { root.classList.toggle("pa-clean", on); if (on) setTimeout(function () { PE.fitScreen(); }, 80); }
	function save() {
		sheet("Save “" + (PE.doc.name || "picture") + "”", [["Picture (PNG, JPEG, WebP…)", function () { PE.dlgExport(); }], ["Project: keeps every layer", function () { PE.saveProject(); }], ["Photoshop file (PSD)", function () { PE.psdBlob().then(function (r) { window.MESAppSave(r.blob, (PE.doc.name || "picture").replace(/\.[^.]+$/, "") + ".psd"); }).catch(function (e) { PE.toast("Could not save: " + (e && e.message || e)); }); }]]);
	}

	/* ---------- tools ---------- */
	var tools = mk("div"); tools.id = "pa-tools"; tools.setAttribute("role", "toolbar"); tools.setAttribute("aria-label", "Tools"); root.appendChild(tools);
	function menu(n) { return PE.menus.filter(function (m) { return m.label === n; })[0]; }
	[["+", "Add", I.add, addPicture], ["move", "Move"], ["crop", "Crop"], ["+", "Adjust", I.adj, function () { PE.showAdjust(true); }], ["+", "Filters", I.fil, function () { commands("Filter"); }], ["+", "Effects", I.fx, function () { commands("Effects"); }], ["text", "Text"], ["shape", "Shapes"], ["|"], ["c"], ["brush", "Brush"], ["eraser", "Eraser"], ["blur", "Hide"], ["objerase", "Remove"], ["+", "Cut out", I.cut, function () { PE.aiRemoveBackground(); }], ["|"], ["marquee", "Select"], ["lasso", "Lasso"], ["wand", "Wand"], ["|"], ["clone", "Clone"], ["retouch", "Retouch"], ["smudge", "Smudge"], ["bucket", "Fill"], ["gradient", "Gradient"], ["eyedropper", "Pick"], ["equation", "Equation"], ["layercrop", "Crop layer"], ["hand", "Hand"]].forEach(function (t) {
		if (t[0] === "|") { tools.appendChild(mk("span", "pa-sep")); return; }
		var b = mk("button", "pa-t"); tools.appendChild(b);
		if (t[0] === "c") { b.innerHTML = '<i id="pa-sw"></i>Colour'; b.setAttribute("aria-label", "Colour"); b.onclick = function () { side("colour"); }; return; }
		if (t[0] === "+") { b.innerHTML = ic(t[2]) + t[1]; b.onclick = t[3]; return; }
		var o = document.querySelector('#pe-tools .pe-tool[data-t="' + t[0] + '"] .pe-ticon'); b.dataset.t = t[0]; b.title = PE.tools[t[0]].name; b.innerHTML = (o ? o.innerHTML : "") + t[1];
		b.onclick = function () { side(""); if (PE.toolId === t[0]) root.classList.toggle("pa-noopt"); else { root.classList.remove("pa-noopt"); PE.setTool(t[0]); } };
	});
	function paint() {
		var d = PE.doc, H = PE.hist; root.classList.toggle("pa-empty", !d); root.classList.toggle("pa-one", PE.tabs().length < 2); if (!d) { root.classList.remove("pa-side", "pa-clean"); }
		bu.disabled = !d || !H || H.idx <= 0; br.disabled = !d || !H || H.idx >= H.stack.length - 1; bz.textContent = Math.round(PE.view.zoom * 100) + "%";
		[].forEach.call(tools.querySelectorAll("[data-t]"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.t === PE.toolId)); }); $("pa-sw").style.background = PE.fg;
	}
	var due = 0; function soon() { if (!due) due = setTimeout(function () { due = 0; paint(); }, 0); }
	["tool", "history", "view", "docsize", "layers", "color", "active"].forEach(function (e) { PE.on(e, soon); }); new MutationObserver(soon).observe($("pe-tabs"), { childList: true, attributes: true });
	PE.on("tool", function () { setTimeout(function () { $("pe-opts").scrollLeft = 0; }, 0); });

	/* ---------- layers, colours, history ---------- */
	var S = $("pe-side"), P = { colour: $("pe-colors").closest(".pe-panel"), layers: S.querySelector(".pe-panel--layers"), history: S.querySelector(".pe-panel--hist") }, head = mk("div"); head.id = "pa-sideh"; S.insertBefore(head, S.firstChild);
	Object.keys(P).forEach(function (k) { var b = mk("button", "pa-b", k[0].toUpperCase() + k.slice(1)); b.dataset.k = k; b.onclick = function () { side(k); }; head.appendChild(b); });
	var sx = mk("button", "pa-b x", ic(I.x)); sx.setAttribute("aria-label", "Close"); sx.onclick = function () { side(""); }; head.appendChild(sx);
	/* the sliders of "Quick adjust" are a fourth panel, only there while they are used */
	var adj0 = PE.showAdjust; PE.showAdjust = function (on) {
		if (on == null) on = !PE.quickAdjOpen; if (on && !PE.doc) return; adj0(on); var a = $("pe-adjp"); if (!on) { if (P.adjust && P.adjust.classList.contains("pa-cur")) side(""); return; }
		if (!P.adjust) { P.adjust = a; var m = mk("button", "pa-b", "Levels, curves and more"); m.id = "pa-moreadj"; m.onclick = function () { commands("Adjust"); }; a.appendChild(m); } S.appendChild(a); side("adjust");
	};
	function side(k) { if (k !== "adjust" && PE.quickAdjOpen) adj0(false); root.classList.toggle("pa-adj", k === "adjust"); root.classList.toggle("pa-side", !!k); bl.setAttribute("aria-pressed", String(!!k)); if (!k) return; Object.keys(P).forEach(function (x) { P[x].classList.toggle("pa-cur", x === k); }); [].forEach.call(head.querySelectorAll("[data-k]"), function (b) { b.setAttribute("aria-pressed", String(b.dataset.k === k)); }); S.scrollTop = 0; }

	/* ---------- every command, with a search box ---------- */
	var GONE = /^(Open project f|.*Auto-save to|Where are my|Keep working on|Connect a folder|Share as a link|Open in the Watermark|Compress this|Convert this|Bulk convert|Develop this|Organise and|Save to |Full window|Keyboard shortcuts)/;
	function lab(it) { return String(typeof it.label === "function" ? it.label() : it.label); }
	PE.menus.forEach(function (m) { m.items = m.items.filter(function (it) { return it === "-" || !GONE.test(lab(it).replace(/^✓ /, "")); }); m.items.forEach(function (it) { if (it !== "-") it.key = ""; }); }); PE.sendPicture = null; if (PE.rebuildMenus) PE.rebuildMenus();
	var cmd = mk("div", "", '<div class="b" role="dialog" aria-label="All commands"><div class="h"><input type="text" placeholder="Search: crop, blur, shadow…" aria-label="Search commands" autocomplete="off" autocapitalize="off"><button type="button" class="pa-b" aria-label="Close">' + ic(I.x) + '</button></div><div class="c"></div><div class="l"></div></div>'), cq = cmd.querySelector("input"), cc = cmd.querySelector(".c"), cl = cmd.querySelector(".l"), cur = "File"; cmd.id = "pa-cmd"; root.appendChild(cmd);
	function closeCmd() { cmd.classList.remove("open"); cq.blur(); }
	cmd.onclick = function (e) { if (e.target === cmd) closeCmd(); }; cmd.querySelector(".h button").onclick = closeCmd; cq.oninput = list;
	function list() {
		var q = cq.value.trim().toLowerCase().split(/\s+/).filter(Boolean); cl.innerHTML = ""; cc.innerHTML = "";
		PE.menus.forEach(function (m) { var b = mk("button", "", esc(m.label)); b.setAttribute("aria-pressed", String(!q.length && m.label === cur)); b.onclick = function () { cur = m.label; cq.value = ""; list(); cl.scrollTop = 0; }; cc.appendChild(b); });
		PE.menus.forEach(function (m) {
			if (!q.length && m.label !== cur) return;
			m.items.forEach(function (it) {
				if (it === "-") return; var l = lab(it); if (q.length) { var hay = (l + " " + (it.title || "") + " " + m.label).toLowerCase(); if (!q.every(function (w) { return hay.indexOf(w) >= 0; })) return; }
				var b = mk("button", "", "<span>" + esc(l) + "</span>" + (q.length ? "<small>" + esc(m.label) + "</small>" : "")); b.onclick = function () { closeCmd(); it.act(); }; cl.appendChild(b);
			});
		});
		if (!cl.children.length) cl.innerHTML = "<p>Nothing matches. Try “crop”, “blur”, “background” or “text”.</p>";
	}
	function commands(k) { side(""); if (k) cur = k; cq.value = ""; list(); cmd.classList.add("open"); cl.scrollTop = 0; var on = cc.querySelector('[aria-pressed="true"]'); if (on) cc.scrollLeft = on.offsetLeft - 60; }

	/* ---------- app menu ---------- */
	$("pa-m-home").onclick = function () { PE.dlgRecent(); }; $("pa-m-close").onclick = function () { if (PE.doc) PE.closeTab(); else PE.toast("No picture is open"); };
	$("pa-m-keys").onclick = function () { menu("Help").items.filter(function (i) { return /^Tips/.test(lab(i)); })[0].act(); };

	/* ---------- the phone ---------- */
	PE.download = function (blob, name) { window.MESAppSave(blob, name); };
	function esck() { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })); }
	var last = "brush";
	window.MESPhotoApp = {
		open: function (files) { if (!PE.doc) return openIn(files); var pic = files.every(function (f) { return /^image\//.test(f.type) && !/\.(psd|xcf)$/i.test(f.name); }); if (!pic) return openIn(files); sheet(files.length > 1 ? files.length + " pictures" : files[0].name, [["Open", function () { openIn(files); }], ["Add to the open picture as a layer", function () { place(files); }]]); },
		back: function () {
			if (cmd.classList.contains("open")) { closeCmd(); return true; } if (document.querySelector("#pe .pe-cpop")) { PE.colorPopClose(); return true; } var f = document.querySelector("#pe .pe-fp-x"); if (f && f.offsetParent) { f.click(); return true; }
			if (PE.modalOpen()) { esck(); return true; } if (root.classList.contains("pa-side")) { side(""); return true; } if (root.classList.contains("pa-clean")) { clean(false); return true; } if (PE.textEditing()) { esck(); return true; }
			return false;
		},
		/* Apple Pencil double tap: brush and eraser take turns */
		pencil: function () { if (!PE.doc) return; if (PE.toolId === "eraser") PE.setTool(last); else { last = /^(brush|clone|smudge|retouch)$/.test(PE.toolId) ? PE.toolId : "brush"; PE.setTool("eraser"); } }
	};
	/* pictures are kept by the app itself: write the last change when the app goes to the background */
	document.addEventListener("visibilitychange", function () { if (document.hidden && PE.doc) { PE.flushPending(); if (PE.flushAutosave) PE.flushAutosave(); } });
	/* a picture shown whole stays whole when the space changes (turning the phone, the keyboard, a panel) */
	var fit0 = PE.fitScreen, fitZ = 0; PE.fitScreen = function () { fit0.apply(PE, arguments); fitZ = PE.view.zoom; }; PE.on("view", function () { if (PE.view.zoom !== fitZ) fitZ = 0; });
	/* text and brushes start at a size that suits the picture: 24 px is a hair on a 16 MP photo */
	var sized = new WeakSet(); function suit() { var d = PE.doc; if (!d || sized.has(d)) return; sized.add(d); var m = Math.max(d.w, d.h), o = PE.opt; if (o.text) o.text.size = Math.max(24, Math.round(m / 16)); ["brush", "eraser", "clone", "retouch", "smudge", "objerase"].forEach(function (t) { if (o[t] && o[t].size) o[t].size = Math.min(1000, Math.max(12, Math.round(m / 45))); }); if (o.shape) { o.shape.width = Math.max(4, Math.round(m / 180)); o.shape.badge = Math.max(30, Math.round(m / 20)); } PE.emit("tool"); }
	PE.on("docsize", suit);
	PE.on("docsize", function () { setTimeout(function () { if (PE.doc) PE.fitScreen(); }, 60); });
	new ResizeObserver(function () { setTimeout(function () { if (PE.doc && fitZ && !PE.textEditing()) PE.fitScreen(); }, 30); }).observe($("pe-stage"));
	paint();
})();
