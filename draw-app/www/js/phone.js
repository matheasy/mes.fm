/* MES Draw for phones and tablets: the bars and sheets around mes.fm/draw's own page (window.MESDrawApp), and what office-apps/native.js asks for. */
(function () {
	"use strict";
	var A = window.MESDrawApp, $ = function (id) { return document.getElementById(id); }, root = $("dr"), S = A.S, B = window.MESBars, mk = B.mk, ic = B.ic, pick = B.pick, sheet = B.sheet, I = B.I;
	S.menuOff = S.toolsOff = S.side = false; if (window.innerWidth < 700) S.w = S.w === 6 ? 8 : S.w;

	/* ---------- the bar on top ---------- */
	var bar = mk("div"); bar.id = "pa-bar"; root.insertBefore(bar, root.firstChild); bar.appendChild($("menu-btn"));
	function btn(id, html, name, act, cls) { var b = mk("button", "pa-b " + (cls || ""), html); b.id = id; b.title = name; b.setAttribute("aria-label", name); b.onclick = act; bar.appendChild(b); return b; }
	var bu = btn("pa-undo", ic(I.undo), "Undo", function () { A.undo(); }), br = btn("pa-redo", ic(I.redo), "Redo", function () { A.redo(); }), bz = btn("pa-zoom", "Fit", "Show the whole page", function () { A.fit(); }, "z");
	bar.appendChild(mk("span", "g"));
	btn("pa-full", ic(I.full), "Only the drawing", function () { clean(true); }); btn("pa-more", ic(I.more), "More", more); btn("pa-save", "Save", "Save or share", save, "p");
	var show = mk("button", "pa-b", ic(I.full)); show.id = "pa-show"; show.setAttribute("aria-label", "Show the tools"); show.onclick = function () { clean(false); }; root.appendChild(show);
	function clean(on) { side(false); root.classList.toggle("pa-clean", on); if (on) setTimeout(A.fit, 80); }
	function side(on, t) { if (S.side !== !!on) { S.side = !!on; A.saveS(); } A.uiSide(); if (t) A.setTab(t); }
	function fromPhotos() { pick({ accept: "image/*", multiple: true }, place); } function camera() { pick({ accept: "image/*", camera: true }, place); }
	function place(files) { files.forEach(function (f) { A.addImage(f); }); }
	function addPicture() { sheet("Add to the drawing", [["Photo", fromPhotos], ["Camera", camera], ["Emoji", function () { side(true, "emoji"); }], ["Symbol", function () { side(true, "symbols"); }], ["Free pictures (internet)", function () { side(true, "pics"); }]]); }
	function more() {
		sheet(A.doc.name, [["New drawing", fresh], ["My drawings", function () { side(true, "mine"); }], ["Draw on a photo", function () { pick({ accept: "image/*" }, function (f) { onPhoto(f[0]); }); }], ["Open a drawing file", function () { pick({ accept: "*/*" }, open); }], ["Page size, paper and background", function () { A.pop("dr-pagepop", "dr-pagebtn", true); }], ["Select everything", A.all], ["Copy as a picture", A.copyImage]]);
	}
	function save() {
		A.finishText();
		sheet("Save “" + A.doc.name + "”", [["Picture (PNG, JPEG, SVG)", function () { A.pop("dr-exppop", "dr-expbtn", true); }], ["Drawing file: every part stays editable", function () { window.MESAppSave(new Blob([A.D.serialize(A.doc)], { type: "application/json" }), A.fileBase() + ".mesdraw"); }], ["Copy as a picture", A.copyImage]]);
	}
	A.saveFile = function (b, name) { A.pop("dr-exppop", "dr-expbtn", false); window.MESAppSave(b, name); };

	/* a new page has the shape of the screen, so that it fills it */
	function shaped() { var r = $("dr-stage").getBoundingClientRect(), w = 1400, h = 1400; if (r.width > 60 && r.height > 60) { if (r.width < r.height) w = Math.round(1400 * r.width / r.height); else h = Math.round(1400 * r.height / r.width); } return [Math.max(600, w), Math.max(600, h)]; }
	function fresh() { side(false); A.newDoc("blank"); shape(); A.setTool("brush"); }
	function shape() { var z = shaped(), d = A.doc; d.w = z[0]; d.h = z[1]; A.setDoc(d, true); }
	function onPhoto(f) { A.newDoc("blank", String(f.name || "Photo").replace(/\.[^.]+$/, "")); A.addImage(f, null, { page: true, max: 3072 }).then(function (r) { if (r && r.k < 1) A.toast("The photo was made smaller to fit this device: " + A.doc.w + " × " + A.doc.h + " instead of " + r.w + " × " + r.h); }); }
	A.newClick = function () { fresh(); return true; }; $("pa-m-new").onclick = fresh; $("pa-m-mine").onclick = function () { side(true, "mine"); }; $("pa-m-tpl").onclick = function () { side(true, "tpl"); };

	/* ---------- tools: the page's own row, in the order of a phone, with names ---------- */
	var NAMES = { select: "Select", hand: "Hand", brush: "Brush", eraser: "Eraser", shape: "Shapes", rect: "Box", ellipse: "Circle", line: "Line", arrow: "Arrow", text: "Text", fill: "Fill", picker: "Pick" }, tools = mk("div"), T = $("dr-tools");
	tools.id = "pa-tools"; tools.setAttribute("role", "toolbar"); tools.setAttribute("aria-label", "Tools"); root.appendChild(tools); tools.appendChild(T); T.removeAttribute("role");
	[].forEach.call(T.querySelectorAll("[data-tool]"), function (b) { b.appendChild(document.createTextNode(NAMES[b.getAttribute("data-tool")] || "")); b.title = NAMES[b.getAttribute("data-tool")]; });
	function toolB(t) { return T.querySelector('[data-tool="' + t + '"]'); }
	function own(name, icon, act) { var b = mk("button", "pa-t", ic(icon) + name); b.onclick = act; return b; }
	[].forEach.call(T.querySelectorAll(".dr-tsep"), function (x) { x.remove(); });
	["brush", "eraser", "fill", "|", "+add", "text", "shape", "line", "arrow", "rect", "ellipse", "|", "select", "hand", "picker", "|", "+tpl"].forEach(function (t) { T.appendChild(t === "|" ? mk("span", "dr-tsep") : t === "+add" ? own("Add", I.add, addPicture) : t === "+tpl" ? own("Templates", '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/>', function () { side(true, "tpl"); }) : toolB(t)); });
	/* a tap on the tool in use folds its options away; "Shapes" opens the list */
	T.addEventListener("click", function (e) { var b = e.target.closest("[data-tool]"); if (!b) return; var t = b.getAttribute("data-tool"); if (t === "shape") { root.classList.remove("pa-noopt"); side(true, "shapes"); return; } side(false); if (t === was) root.classList.toggle("pa-noopt"); else root.classList.remove("pa-noopt"); was = t; });
	var was = S.tool; T.addEventListener("pointerdown", function () { was = S.tool; }, true);
	/* a choice made in the panel closes it on a phone */
	function small() { return window.innerWidth < 700 || window.innerHeight <= 520; }
	$("dr-side").addEventListener("click", function (e) { if (small() && e.target.closest("[data-k],[data-ch],[data-tpl]") || (small() && e.target.closest("[data-id]") && !e.target.closest("[data-act]"))) setTimeout(function () { side(false); }, 0); });
	/* the windows for the page and the picture: a tap beside them closes them */
	var xn = mk("div"), nm = $("dr-name"), xp = $("dr-exppop"); xn.id = "pa-xn"; xn.appendChild(nm); xp.insertBefore(xn, xp.firstChild);
	["dr-exppop", "dr-pagepop"].forEach(function (id) { if (id === "dr-pagepop") return; var x = mk("button", "pa-b pa-x", ic(I.x)); x.setAttribute("aria-label", "Close"); x.onclick = closePop; xn.appendChild(x); });
	function popOpen() { return !$("dr-exppop").hidden || !$("dr-pagepop").hidden; } function closePop() { A.pop("dr-exppop", "dr-expbtn", false); }
	document.addEventListener("pointerdown", function (e) { if (popOpen() && !e.target.closest(".dr-pop,#as-scrim,#menu,#menu-scrim")) { e.preventDefault(); e.stopPropagation(); eat = true; setTimeout(function () { eat = false; }, 400); closePop(); } }, true);
	var eat = false; document.addEventListener("click", function (e) { if (eat) { eat = false; e.preventDefault(); e.stopPropagation(); } }, true);

	/* ---------- the phone ---------- */
	function paint() { var h = A.histAt; bu.disabled = h[0] <= 0; br.disabled = h[0] >= h[1] - 1; bz.textContent = $("dr-zfit").textContent; }
	new MutationObserver(paint).observe($("dr-bar"), { subtree: true, childList: true, characterData: true, attributes: true });
	function open(files) {
		var pics = files.filter(function (f) { return /^image\//.test(f.type); }), other = files.filter(function (f) { return pics.indexOf(f) < 0; }); if (other.length) A.openFiles(other); if (!pics.length) return;
		sheet(pics.length > 1 ? pics.length + " pictures" : pics[0].name, [["Draw on it", function () { onPhoto(pics[0]); }], ["Add to the open drawing", function () { place(pics); }]].slice(pics.length > 1 ? 1 : 0));
	}
	var last = "brush";
	window.MESDrawPhone = {
		open: function (files) { return A.ready.then(function () { open(files); }); },
		back: function () { if (popOpen()) { closePop(); return true; } if (A.editing()) { A.finishText(); return true; } if (S.side) { side(false); return true; } if (root.classList.contains("pa-clean")) { clean(false); return true; } return false; },
		/* Apple Pencil double tap: brush and eraser take turns */
		pencil: function () { if (S.tool === "eraser") A.setTool(last); else { last = S.tool; A.setTool("eraser"); } }
	};
	A.ready.then(function () { side(false); A.touch(); var d = A.doc; if (!d.objs.length && d.name === "Untitled drawing" && A.histAt[1] <= 1) setTimeout(shape, 60); paint(); });
})();
