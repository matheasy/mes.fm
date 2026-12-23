/* MES Plant Care (/plants): the page. Logic in lib.js (MESPlants), facts in data.js (MESPlantData). List in localStorage mes-plants:v1, photos in IndexedDB mes-plants. */
(function () {
	"use strict";
	var L = window.MESPlants, D = window.MESPlantData, $ = function (id) { return document.getElementById(id); }, root = $("pl"); if (!root || !L || !D) return;
	var KEY = "mes-plants:v1", BY = {}; D.PLANTS.forEach(function (p, i) { p.i = i; BY[p.id] = p; });
	var LIGHTW = ["Too dark", "Low", "Medium", "Bright", "Direct sun"], POTW = { s: "Small", m: "Medium", l: "Large" };
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

	/* ---------- store ---------- */
	var S = { plants: [], unit: /^(en-US|en-LR|my)/i.test(navigator.language || "") || !navigator.language ? "f" : "c", south: guessSouth(), at: "09:00", bell: false, told: "", sort: "next", tab: "mine" };
	function guessSouth() { try { return /^(Australia|Antarctica)|Auckland|Sao_Paulo|Buenos_Aires|Argentina|Santiago|Montevideo|Asuncion|Johannesburg|Harare|Maputo|Lima|La_Paz/.test(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch (e) { return false; } }
	function load() {
		try {
			var o = JSON.parse(localStorage.getItem(KEY) || "null"); if (!o) return;
			["unit", "south", "at", "bell", "told", "sort", "tab"].forEach(function (k) { if (o[k] !== undefined) S[k] = o[k]; });
			S.plants = L.cleanBackup({ app: "mes-plants", plants: o.plants || [] }) || [];
		} catch (e) {}
	}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("This browser would not save the change (storage is full or blocked). Save a backup file."); } }
	function changed() { S.rev = (S.rev || 0) + 1; save(); drawMine(); if (cloud && cloud.linked(S)) cloud.changed(S); }
	window.addEventListener("storage", function (e) { if (e.key === KEY) { load(); drawMine(); } });
	function today() { return NOW || L.iso(new Date()); }
	var NOW = "";   // tests set a day through window.MESPlantsDebug

	/* ---------- photos ---------- */
	var URLS = {}, MEM = {};
	function db() { return new Promise(function (ok, no) { if (!window.indexedDB) return no(new Error("none")); var r = indexedDB.open("mes-plants", 1); r.onupgradeneeded = function () { r.result.createObjectStore("pic"); }; r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); }; }); }
	function tx(mode, fn) { return db().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction("pic", mode), q = fn(t.objectStore("pic")); t.oncomplete = function () { d.close(); ok(q && q.result); }; t.onerror = t.onabort = function () { d.close(); no(t.error); }; }); }); }
	function getPic(id) { return MEM[id] ? Promise.resolve(MEM[id]) : tx("readonly", function (s) { return s.get(id); }).catch(function () { return null; }); }
	function putPic(id, blob) { if (URLS[id]) { URL.revokeObjectURL(URLS[id]); delete URLS[id]; } return tx("readwrite", function (s) { return s.put(blob, id); }).catch(function () { MEM[id] = blob; toast("The photo could not be stored and is lost when you close the page."); }); }
	function dropPic(id) { if (URLS[id]) { URL.revokeObjectURL(URLS[id]); delete URLS[id]; } delete MEM[id]; return tx("readwrite", function (s) { return s.delete(id); }).catch(function () {}); }
	function shrink(file, max) {
		return new Promise(function (ok, no) {
			var im = new Image(), u = URL.createObjectURL(file);
			im.onload = function () { var k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob(function (b) { b ? ok(b) : no(new Error("empty")); }, "image/jpeg", 0.85); };
			im.onerror = function () { URL.revokeObjectURL(u); no(new Error("not a picture")); }; im.src = u;
		});
	}

	/* ---------- pictures ---------- */
	function sheet(name, cell) { return "background-image:url(/plants/img/" + name + ".webp);background-position:" + (cell % 4) * 33.3333 + "% " + Math.floor(cell / 4) * 33.3333 + "%"; }
	function pic(sp, cls) { return '<span class="pl-pic ' + (cls || "") + '"' + (sp ? ' style="' + sheet("s" + (Math.floor(sp.i / 16) + 1), sp.i % 16) + '"' : "") + ' aria-hidden="true">' + (sp ? "" : "&#x1FAB4;") + "</span>"; }
	function symPic(i, cls) { return '<span class="pl-pic ' + (cls || "") + '" style="' + sheet("sym", i) + '" aria-hidden="true"></span>'; }
	function myPic(my, cls) { return my.pic ? '<span class="pl-pic pl-photo ' + (cls || "") + '" data-photo="' + my.id + '" aria-hidden="true"></span>' : pic(BY[my.sp], cls); }
	function fillPhotos(el) { [].forEach.call(el.querySelectorAll("[data-photo]"), function (x) { var id = x.getAttribute("data-photo"); function set() { x.style.backgroundImage = "url(" + URLS[id] + ")"; } if (URLS[id]) return set(); getPic(id).then(function (b) { if (!b) return; if (!URLS[id]) URLS[id] = URL.createObjectURL(b); set(); }); }); }

	/* ---------- words ---------- */
	function days(n) { return n + (n === 1 ? " day" : " days"); }
	function whenW(left) { return left < -1 ? "Check the soil (" + days(-left) + " late)" : left <= 0 ? "Check the soil today" : left === 1 ? "Check tomorrow" : "Check in " + days(left); }
	function ago(n) { return n === null ? "never" : n <= 0 ? "today" : n === 1 ? "yesterday" : days(n) + " ago"; }
	function dayW(d) { return new Date(d + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }); }
	function deg(f) { return S.unit === "c" ? L.cf(f) + " °C" : f + " °F"; }
	function degs(t) { return S.unit === "c" ? L.cf(t[0]) + " to " + L.cf(t[1]) + " °C" : t[0] + " to " + t[1] + " °F"; }
	function temps(s) { return S.unit === "c" ? s.replace(/(\d+)(?: (to|and) (\d+))? °F/g, function (m, a, w, b) { return b ? L.cf(+a) + " " + w + " " + L.cf(+b) + " °C" : L.cf(+a) + " °C"; }) : s; }
	function size(i) { return S.unit === "c" ? Math.round(i * 2.54) + " cm" : i + " in"; }
	function dist(ft) { return S.unit === "c" ? (ft * 0.3048).toFixed(1) + " m" : ft + " ft"; }
	function vol(ml) { return S.unit === "c" ? (ml < 1000 ? ml + " ml" : (ml / 1000).toFixed(1) + " l") : ml < 950 ? (Math.round(ml / 236.6 * 4) / 4 || 0.25) + (ml / 236.6 > 1.1 ? " cups" : " cup") : (ml / 946).toFixed(1) + " quarts"; }
	function vars(a) { return a.map(function (s) { return '<a href="' + s[1] + '" target="_blank" rel="noopener">' + esc(s[0]) + "</a>"; }).join(" · "); }

	/* ---------- toast ---------- */
	var tT; function toast(msg, undo) { var t = $("pl-toast"); t.innerHTML = "<span>" + esc(msg) + "</span>" + (undo ? ' <button type="button">Undo</button>' : ""); t.hidden = false; if (undo) t.querySelector("button").onclick = function () { t.hidden = true; undo(); }; clearTimeout(tT); tT = setTimeout(function () { t.hidden = true; }, undo ? 9000 : 5000); }

	/* ---------- tabs ---------- */
	var TABS = ["mine", "guide", "sick", "light"];
	function tab(t, focus) {
		if (TABS.indexOf(t) < 0) t = "mine"; S.tab = t; save();
		TABS.forEach(function (x) { var on = x === t, b = $("pl-t-" + x); b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; $("pl-p-" + x).hidden = !on; if (on && focus) b.focus(); });
		if (t === "guide" && !$("pl-guide").firstChild) drawGuide(); if (t === "sick") { drawSelect(); drawSick(); } if (t === "light") { drawLight(); drawPot(); }
	}
	$("pl-tabs").addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (b) tab(b.getAttribute("data-t")); });
	$("pl-tabs").addEventListener("keydown", function (e) { var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (!d) return; e.preventDefault(); tab(TABS[(TABS.indexOf(S.tab) + d + 4) % 4], true); });
	function seg(id, get, set) { var el = $(id); function draw() { [].forEach.call(el.children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === get()); }); } el.addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) { set(b.getAttribute("data-v")); draw(); } }); draw(); return draw; }

	/* ---------- my plants ---------- */
	function st(my) { return L.status(BY[my.sp], my, today(), S.south); }
	function find(id) { return S.plants.find(function (p) { return p.id === id; }); }
	function put(p) { S.plants = S.plants.map(function (x) { return x.id === p.id ? p : x; }); }
	function look(my) { return L.CLASS[(BY[my.sp] || my).w || "top"].look; }
	function did(id, what) {
		var my = find(id); if (!my) return; var before = my, sp = BY[my.sp], n = L.record(sp, my, what, today(), S.south); put(n); changed();
		var s = st(n); toast((what === "wet" ? "Still wet, so wait. " : "Watered " + n.name + ". ") + "Next look: " + (s.left === 1 ? "tomorrow" : "in " + days(s.left)) + ".", function () { put(before); changed(); if (openId === id) openMine(id); });
		if (openId === id) openMine(id);
	}
	var ACT = '<div class="pl-acts" role="group" aria-label="How is the soil?"><button type="button" class="pl-a pl-a--wet" data-do="wet"><b>Still wet</b><small>wait</small></button><button type="button" class="pl-a pl-a--ok" data-do="ok"><b>Ready</b><small>watered</small></button><button type="button" class="pl-a pl-a--dry" data-do="dry"><b>Bone dry</b><small>watered</small></button></div>';
	function ring(s) { var c = 2 * Math.PI * 16, p = s.since === null ? 0 : 1 - s.part; return '<svg class="pl-ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" class="pl-r0"/><circle cx="20" cy="20" r="16" class="pl-r1" stroke-dasharray="' + (c * p).toFixed(1) + " " + c.toFixed(1) + '" transform="rotate(-90 20 20)"/><path d="M20 11c4 5.2 6 8 6 10.7a6 6 0 0 1-12 0C14 19 16 16.200 20 11z" class="pl-r2"/></svg>'; }
	function drawMine() {
		var all = S.plants.map(function (p) { return { p: p, s: st(p) }; }), due = all.filter(function (x) { return x.s.due; }).sort(function (a, b) { return a.s.left - b.s.left; }), T = $("pl-today");
		var bd = $("pl-badge"); bd.hidden = !due.length; bd.textContent = due.length; bd.setAttribute("aria-label", due.length + " to check today");
		if (!all.length) {
			T.innerHTML = '<div class="pl-hello"><h2>Which plant do you have?</h2><p>Tap one to add it. The page then tells you when to check its soil.</p><div class="pl-grid pl-grid--s">' + ["pothos", "monstera", "snake-plant", "peace-lily", "spider-plant", "moth-orchid", "aloe-vera", "boston-fern", "zz-plant", "jade-plant", "fiddle-leaf-fig"].map(function (id) { return tile(BY[id], "data-new"); }).join("") + '<button type="button" class="pl-tile pl-tile--more" data-new=""><span class="pl-pic" aria-hidden="true">+</span><b>Another plant</b></button></div></div>';
		} else {
			T.innerHTML = '<h2 class="pl-th">' + (due.length ? "Check the soil today: " + due.length : "Nothing to check today") + "</h2>" + (due.length
				? '<div class="pl-due">' + due.map(function (x) { return '<div class="pl-dc" data-id="' + x.p.id + '"><button type="button" class="pl-dp" data-open aria-label="Open ' + esc(x.p.name) + '">' + myPic(x.p) + '</button><div class="pl-dt"><b>' + esc(x.p.name) + "</b><small>" + (x.p.room ? esc(x.p.room) + " · " : "") + "last watered " + ago(x.s.since) + "</small><p>" + look(x.p) + "</p></div>" + ACT + "</div>"; }).join("") + "</div>"
				: '<p class="pl-ok">Next: ' + (function () { var n = all.slice().sort(function (a, b) { return a.s.left - b.s.left; })[0]; return "<b>" + esc(n.p.name) + "</b>, " + (n.s.left === 1 ? "tomorrow" : "in " + days(n.s.left)); })() + ".</p>");
		}
		$("pl-minebar").hidden = $("pl-tools").hidden = !all.length; $("pl-mq").hidden = all.length < 10; $("pl-sort").hidden = all.length < 2;
		var q = $("pl-mq").value.trim().toLowerCase(), list = all.filter(function (x) { return !q || (x.p.name + " " + x.p.room + " " + ((BY[x.p.sp] || {}).n || "")).toLowerCase().indexOf(q) >= 0; });
		var by = { next: function (a, b) { return a.s.left - b.s.left; }, name: function (a, b) { return a.p.name.localeCompare(b.p.name); }, room: function (a, b) { return (a.p.room || "~").localeCompare(b.p.room || "~") || a.s.left - b.s.left; } }[S.sort] || function () { return 0; };
		$("pl-mine").innerHTML = list.sort(by).map(function (x) { return '<button type="button" class="pl-tile pl-mt' + (x.s.due ? " is-due" : "") + '" data-id="' + x.p.id + '" data-open>' + myPic(x.p) + ring(x.s) + "<b>" + esc(x.p.name) + "</b><small>" + whenW(x.s.left) + (x.p.room ? "<br>" + esc(x.p.room) : "") + "</small></button>"; }).join("") || (q ? "<p>No plant found.</p>" : "");
		fillPhotos(T); fillPhotos($("pl-mine"));
	}
	$("pl-p-mine").addEventListener("click", function (e) {
		var n = e.target.closest("[data-new]"); if (n) { n.getAttribute("data-new") ? form(null, n.getAttribute("data-new")) : pick(); return; }
		var h = e.target.closest("[data-id]"); if (!h) return; var a = e.target.closest("[data-do]"); if (a) return did(h.getAttribute("data-id"), a.getAttribute("data-do")); if (e.target.closest("[data-open]")) openMine(h.getAttribute("data-id"));
	});
	$("pl-add").onclick = function () { pick(); }; $("pl-mq").addEventListener("input", drawMine);
	seg("pl-sort", function () { return S.sort; }, function (v) { S.sort = v; save(); drawMine(); });
	seg("pl-unit", function () { return S.unit; }, function (v) { S.unit = v; save(); });
	seg("pl-south", function () { return S.south ? "s" : "n"; }, function (v) { S.south = v === "s"; changed(); });

	/* ---------- dialog ---------- */
	var ov = $("pl-ov"), dlg = $("pl-dlg"), openId = "", back = null;
	function show(html, label) { if (ov.hidden) back = document.activeElement; dlg.innerHTML = '<button type="button" class="pl-x" aria-label="Close">&times;</button>' + html; dlg.setAttribute("aria-label", label); ov.hidden = false; dlg.scrollTop = 0; document.documentElement.classList.add("pl-lock"); fillPhotos(dlg); dlg.focus({ preventScroll: true }); }
	function hide() { if (ov.hidden) return; ov.hidden = true; dlg.innerHTML = ""; openId = ""; document.documentElement.classList.remove("pl-lock"); addr(""); if (back && back.isConnected) back.focus({ preventScroll: true }); }
	ov.addEventListener("pointerdown", function (e) { if (e.target === ov) hide(); });
	dlg.addEventListener("click", function (e) { if (e.target.closest(".pl-x")) hide(); });
	document.addEventListener("keydown", function (e) {
		if (ov.hidden) return; if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); hide(); return; }
		if (e.key === "Tab") { var f = [].filter.call(dlg.querySelectorAll("button,a[href],input,select,textarea,summary"), function (x) { return x.offsetParent && !x.disabled; }); if (!f.length) return; var a = document.activeElement; if (e.shiftKey && (a === f[0] || a === dlg)) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } }
	}, true);
	function addr(p) { try { history.replaceState(history.state, "", location.pathname + (p ? "?p=" + p : "") + location.hash); } catch (e) {} }

	/* ---------- add / edit ---------- */
	function tile(p, attr) { return '<button type="button" class="pl-tile" ' + attr + '="' + p.id + '">' + pic(p) + "<b>" + esc(p.n) + "</b></button>"; }
	function pick() {
		show('<h2>Add a plant</h2><input type="search" class="tu-input" id="pl-pq" placeholder="Search 64 plants, or type your own name" aria-label="Search plants"><button type="button" class="tu-btn pl-own" id="pl-own"></button><div class="pl-grid pl-grid--s" id="pl-pl"></div>', "Add a plant");
		var q = $("pl-pq"), own = $("pl-own");
		function draw() { var v = q.value.trim(); $("pl-pl").innerHTML = L.find(D.PLANTS, v).map(function (p) { return tile(p, "data-s"); }).join("") || '<p class="tu-note">Not in the guide. Add it under your own name.</p>'; own.textContent = v ? "Add “" + v + "” as my own plant" : "My plant is not in the list"; }
		q.oninput = draw; own.onclick = function () { form(null, "", q.value.trim()); }; $("pl-pl").onclick = function (e) { var b = e.target.closest("[data-s]"); if (b) form(null, b.getAttribute("data-s")); }; draw(); if (matchMedia("(pointer:fine)").matches) q.focus();
	}
	function segHtml(id, label, list, val) { return '<div class="tu-field"><span class="tu-label">' + label + '</span><span class="tu-seg pl-fseg" data-f="' + id + '" role="group" aria-label="' + label + '">' + list.map(function (o) { return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (String(val) === String(o[0])) + '">' + o[1] + "</button>"; }).join("") + "</span></div>"; }
	function form(my, spId, name) {
		var isNew = !my, sp = BY[isNew ? spId : my.sp], v = my || { id: uid(), sp: spId || "", name: name || (sp ? sp.n : ""), room: "", pot: "m", light: sp ? Math.min(3, sp.l[1]) : 3, w: "top", note: "", k: 1, log: [], pic: false }, f = { pot: v.pot, light: v.light, w: v.w }, photo = null, drop = false;
		var rooms = S.plants.map(function (p) { return p.room; }).filter(function (r, i, a) { return r && a.indexOf(r) === i; }).concat(["Living room", "Kitchen", "Bedroom", "Bathroom", "Office", "Hall"]).filter(function (r, i, a) { return a.indexOf(r) === i; });
		show("<h2>" + (isNew ? "Add " + (sp ? esc(sp.n) : "your plant") : "Change " + esc(my.name)) + '</h2><div class="pl-form"><button type="button" class="pl-fp" id="pl-fp">' + myPic(v, "pl-big") + "<span>&#x1F4F7; " + (v.pic ? "Change photo" : "Add a photo") + '</span></button><input type="file" id="pl-ff" accept="image/*" hidden><div class="pl-ffs">' +
			'<div class="tu-field"><label for="pl-fn">Name</label><input class="tu-input" id="pl-fn" maxlength="60" value="' + esc(v.name) + '" placeholder="For example: Fern by the door"></div>' +
			'<div class="tu-field"><label for="pl-fr">Room</label><input class="tu-input" id="pl-fr" maxlength="40" value="' + esc(v.room) + '" list="pl-rooms"><datalist id="pl-rooms">' + rooms.map(function (r) { return '<option value="' + esc(r) + '">'; }).join("") + "</datalist></div>" +
			(isNew ? '<div class="tu-field"><label for="pl-fd">Last watered</label><input type="date" class="tu-input" id="pl-fd" max="' + today() + '"><small class="tu-note">Leave it empty if you don’t know.</small></div>' : "") +
			segHtml("pot", "Pot size", [["s", "Small<small>under " + size(5) + "</small>"], ["m", "Medium<small>" + (S.unit === "c" ? "13 to 23 cm" : "5 to 9 in") + "</small>"], ["l", "Large<small>over " + size(9) + "</small>"]], f.pot) +
			segHtml("light", "Light in this spot", [[1, "Low"], [2, "Medium"], [3, "Bright"], [4, "Sun"]], f.light) +
			(sp ? "" : segHtml("w", "When does it want water?", [["moist", "Always moist"], ["top", "Top inch dry"], ["dry", "Mostly dry"], ["bone", "Fully dry"]], f.w)) + '<p class="tu-note" id="pl-ffit"></p>' +
			'<div class="tu-field"><label for="pl-ft2">Notes</label><textarea class="tu-input" id="pl-ft2" rows="2" maxlength="500">' + esc(v.note) + "</textarea></div>" +
			'</div></div><div class="pl-btns pl-end">' + (v.pic ? '<button type="button" class="tu-btn tu-btn--ghost" id="pl-fx">Remove photo</button>' : "") + '<button type="button" class="tu-btn tu-btn--primary" id="pl-fok">' + (isNew ? "Add this plant" : "Save") + "</button></div>", isNew ? "Add a plant" : "Change plant");
		openId = "";
		function fitW() { var t = ""; if (sp) { var x = L.fit(sp, +f.light); t = x === "dark" ? "That is darker than this plant can take for long." : x === "sun" ? "Direct sun can burn this plant." : ""; } $("pl-ffit").textContent = t; }
		dlg.querySelectorAll("[data-f]").forEach(function (g) { g.onclick = function (e) { var b = e.target.closest("[data-v]"); if (!b) return; f[g.getAttribute("data-f")] = b.getAttribute("data-v"); [].forEach.call(g.children, function (c) { c.setAttribute("aria-pressed", c === b); }); fitW(); }; }); fitW();
		$("pl-fp").onclick = function () { $("pl-ff").click(); };
		$("pl-ff").onchange = function () { var file = this.files[0]; if (!file) return; shrink(file, 900).then(function (b) { photo = b; drop = false; var x = dlg.querySelector(".pl-fp .pl-pic"); if (!x) return; x.className = "pl-pic pl-photo pl-big"; x.textContent = ""; x.removeAttribute("data-photo"); x.style.cssText = "background-image:url(" + URL.createObjectURL(b) + ")"; }, function () { toast("That picture could not be opened."); }); };
		if ($("pl-fx")) $("pl-fx").onclick = function () { drop = true; photo = null; this.hidden = true; dlg.querySelector(".pl-fp .pl-pic").outerHTML = pic(sp, "pl-big"); };
		$("pl-fok").onclick = function () {
			var o = {}; for (var k in v) o[k] = v[k]; o.name = $("pl-fn").value.trim() || (sp ? sp.n : "My plant"); o.room = $("pl-fr").value.trim(); o.note = $("pl-ft2").value.trim(); o.pot = f.pot; o.light = +f.light; o.w = f.w; if (photo) o.pic = true; else if (drop) o.pic = false;
			if (isNew) { var d = $("pl-fd").value; if (d && !isNaN(L.num(d)) && L.diff(d, today()) >= 0) o = L.record(sp, o, "", d, S.south); }
			(photo ? putPic(o.id, photo) : drop ? dropPic(o.id) : Promise.resolve()).then(function () { if (isNew) S.plants = S.plants.concat([o]); else put(o); hide(); tab("mine"); changed(); toast(isNew ? "Added " + o.name + ". " + whenW(st(o).left) + "." : "Saved."); });
		};
	}

	/* ---------- one of my plants ---------- */
	function openMine(id) {
		var my = find(id); if (!my) return; var sp = BY[my.sp], s = st(my), log = my.log.slice().reverse();
		show('<div class="pl-one"><div>' + myPic(my, "pl-big") + '</div><div><h2>' + esc(my.name) + '</h2><p class="pl-sub">' + [my.room && esc(my.room), sp && my.name !== sp.n && esc(sp.n), POTW[my.pot] + " pot", LIGHTW[my.light] + " light"].filter(Boolean).join(" · ") + '</p><p class="pl-next' + (s.due ? " is-due" : "") + '">' + ring(s) + "<span><b>" + whenW(s.left) + "</b><br>" + look(my) + "</span></p>" + ACT +
			'<p class="tu-note">Gap now: about ' + days(s.every) + (my.k && Math.abs(my.k - 1) > 0.02 ? ", learned from what you found" : ", our first guess") + ". Last watered " + ago(s.since) + ".</p>" + (my.note ? '<p class="pl-notes">' + esc(my.note) + "</p>" : "") + '<div class="pl-btns">' + (sp ? '<button type="button" class="tu-btn" id="pl-o-g">Care guide</button>' : "") + '<button type="button" class="tu-btn" id="pl-o-s">What’s wrong with it?</button><button type="button" class="tu-btn tu-btn--ghost" id="pl-o-e">Change</button><button type="button" class="tu-btn tu-btn--ghost" id="pl-o-d">Delete</button></div></div></div>' +
			"<h3>History" + (log.length ? ' <button type="button" class="pl-mini" id="pl-o-u">Undo last</button>' : "") + "</h3>" + (log.length ? '<ul class="pl-log">' + log.slice(0, 40).map(function (e) { return "<li><i class='pl-dot pl-dot--" + (e.a === "wet" ? "wet" : e.s || "ok") + "'></i><b>" + dayW(e.d) + "</b> " + (e.a === "wet" ? "Still wet, not watered" : "Watered" + (e.s === "dry" ? ", it was bone dry" : e.s === "ok" ? ", just right" : "")) + "</li>"; }).join("") + "</ul>" : '<p class="tu-note">Nothing yet. Check the soil and tap what you find.</p>'), my.name);
		openId = id;
		dlg.querySelector(".pl-acts").onclick = function (e) { var a = e.target.closest("[data-do]"); if (a) did(id, a.getAttribute("data-do")); };
		if (sp) $("pl-o-g").onclick = function () { openGuide(sp.id); }; $("pl-o-e").onclick = function () { form(find(id)); }; $("pl-o-s").onclick = function () { hide(); sick.sp = "my:" + id; tab("sick"); };
		if ($("pl-o-u")) $("pl-o-u").onclick = function () { put(L.undo(find(id))); changed(); openMine(id); };
		$("pl-o-d").onclick = function () { var old = S.plants, p = find(id); S.plants = old.filter(function (x) { return x.id !== id; }); hide(); changed(); toast("Deleted " + p.name + ".", function () { S.plants = old; changed(); }); };   // the photo stays until the next visit, so Undo brings it back too
	}
	function sweep() { tx("readonly", function (s) { return s.getAllKeys(); }).then(function (keys) { (keys || []).forEach(function (k) { if (!find(k)) dropPic(k); }); }).catch(function () {}); }

	/* ---------- guide ---------- */
	var F = {}, FILT = [["pet", "Safe for cats and dogs"], ["dark", "Lives in low light"], ["easy", "OK if I forget to water"], ["sun", "Loves sun"], ["dryair", "Fine in dry air"]];
	$("pl-filt").innerHTML = FILT.map(function (f) { return '<button type="button" class="tu-chip" data-f="' + f[0] + '" aria-pressed="false">' + f[1] + "</button>"; }).join("");
	$("pl-filt").onclick = function (e) { var b = e.target.closest("[data-f]"); if (!b) return; var k = b.getAttribute("data-f"); F[k] = !F[k]; b.setAttribute("aria-pressed", F[k]); drawGuide(); };
	$("pl-gq").oninput = drawGuide;
	function dots(n, of, cls) { var h = "<u>" + (cls === "pl-dots--sun" ? "&#x2600;&#xFE0F;" : "&#x1F4A7;") + "</u>"; for (var i = 1; i <= of; i++) h += "<i" + (i <= n ? ' class="on"' : "") + "></i>"; return '<span class="pl-dots ' + cls + '" aria-hidden="true">' + h + "</span>"; }
	var WETN = { bog: 5, moist: 4, top: 3, half: 3, dry: 2, bone: 1, air: 1 };
	function drawGuide() {
		var list = L.find(D.PLANTS, $("pl-gq").value, F); $("pl-gcount").textContent = list.length === 64 ? "" : list.length ? list.length + (list.length === 1 ? " plant" : " plants") : "No plant found. Try fewer buttons or another name.";
		$("pl-guide").innerHTML = list.map(function (p) { return '<button type="button" class="pl-tile" data-g="' + p.id + '">' + pic(p) + "<b>" + esc(p.n) + "</b><small>" + dots(p.l[1], 4, "pl-dots--sun") + dots(WETN[p.w], 5, "pl-dots--water") + (p.c === 1 || p.d === 1 ? '<em class="pl-bad">Toxic to pets</em>' : p.c === 0 && p.d === 0 ? '<em class="pl-good">Pet safe</em>' : "") + "</small></button>"; }).join("");
	}
	$("pl-guide").onclick = function (e) { var b = e.target.closest("[data-g]"); if (b) openGuide(b.getAttribute("data-g")); };
	function fact(ic, h, big, txt) { return big || txt ? '<div class="pl-f"><h3><span aria-hidden="true">' + ic + "</span> " + h + "</h3>" + (big ? '<p class="pl-fb">' + big + "</p>" : "") + (txt ? "<p>" + txt + "</p>" : "") + "</div>" : ""; }
	function lightBar(l) { return '<span class="pl-lb" role="img" aria-label="Lives in ' + LIGHTW[l[0]].toLowerCase() + ", best in " + LIGHTW[l[1]].toLowerCase() + '">' + [1, 2, 3, 4].map(function (i) { return '<i class="' + (i === l[1] ? "best" : i >= l[0] && i < l[1] ? "ok" : "") + '">' + LIGHTW[i].replace("Direct sun", "Sun") + "</i>"; }).join("") + "</span>"; }
	function openGuide(id) {
		var p = BY[id]; if (!p) return; openId = "";
		var tox = p.c === undefined && p.k === undefined ? '<p class="pl-tox">We found no source that says whether it is safe for pets or children.</p>' : '<div class="pl-tox">' + [["c", "Cats"], ["d", "Dogs"], ["k", "Children"]].map(function (x) { var v = p[x[0]]; return v === undefined ? "" : '<span class="' + (v ? "pl-bad" : "pl-good") + '">' + (v ? "&#x26A0;&#xFE0E; " : "&#x2713; ") + x[1] + ": " + (v ? "harmful" : "not toxic") + "</span>"; }).join("") + (p.kt ? "<p>" + esc(p.kt) + "</p>" : "") + (p.c || p.d || p.k ? "<p>Someone ate it? Call your vet, doctor or poison line.</p>" : "") + "</div>";
		var hum = ["", "Dry air is fine", "Average", "Likes it humid"][p.h || 0];
		show('<div class="pl-one"><div>' + pic(p, "pl-big") + '</div><div><h2>' + esc(p.n) + '</h2><p class="pl-sub"><i>' + esc(p.s) + "</i><br>Also called " + esc(p.a) + "</p>" + tox + '<div class="pl-btns"><button type="button" class="tu-btn tu-btn--primary" id="pl-g-a">+ Add to my plants</button><button type="button" class="tu-btn" id="pl-g-l">Copy link</button></div></div></div><div class="pl-facts">' +
			fact("&#x2600;&#xFE0F;", "Light", lightBar(p.l), esc(p.lt)) + fact("&#x1F4A7;", "Water", { bog: "Always wet", moist: "Always lightly moist", top: "When the top inch is dry", half: "When the top third is dry", dry: "When it is mostly dry", bone: "When it is fully dry", air: "Dunk it weekly" }[p.w], esc(p.wt) + (p.win ? "<br><b>Winter:</b> " + esc(p.win) : "")) +
			fact("&#x1F321;&#xFE0F;", "Warmth", [p.t && degs(p.t), p.min && "not below " + deg(p.min)].filter(Boolean).join(", "), p.tt && esc(temps(p.tt))) + fact("&#x1F4A6;", "Air", hum, p.ht && esc(p.ht)) + fact("&#x1FAB4;", "Pot and soil", "", p.p && esc(p.p)) + fact("&#x1F33F;", "Feeding", "", p.f && esc(p.f)) + fact("&#x1F50D;", "Watch for", "", p.x && esc(p.x)) + '</div><p class="tu-note">Sources: ' + vars(L.sources(p)) + ".</p>", p.n);
		addr(id); $("pl-g-a").onclick = function () { addr(""); form(null, id); };
		$("pl-g-l").onclick = function () { var u = "https://mes.fm/plants?p=" + id, b = this; (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { b.textContent = "Copied"; }, function () { toast(u); }); };
	}

	/* ---------- what is wrong ---------- */
	var sick = { s: [], a: {}, sp: "" };
	$("pl-sym").innerHTML = D.SYMPTOMS.map(function (s, i) { return '<button type="button" class="pl-tile" data-y="' + s.id + '" aria-pressed="false">' + symPic(i) + "<b>" + s.n + "</b></button>"; }).join("");
	$("pl-sym").onclick = function (e) { var b = e.target.closest("[data-y]"); if (!b) return; var id = b.getAttribute("data-y"), i = sick.s.indexOf(id); if (i < 0) sick.s.push(id); else sick.s.splice(i, 1); drawSick(); };
	$("pl-jump").onclick = function () { $("pl-resh").scrollIntoView({ behavior: "smooth", block: "start" }); };
	$("pl-qs").innerHTML = D.QUESTIONS.map(function (q, i) { return '<div class="pl-q1">' + (i === 0 ? symPic(13, "pl-q1p") : "") + "<div><b>" + q.q + '</b><div class="tu-chips" data-q="' + q.id + '" role="group" aria-label="' + q.q + '">' + q.o.map(function (o) { return '<button type="button" class="tu-chip" data-v="' + o[0] + '" aria-pressed="false">' + o[1] + "</button>"; }).join("") + "</div></div></div>"; }).join("");
	$("pl-qs").onclick = function (e) { var b = e.target.closest("[data-v]"); if (!b) return; var q = b.parentNode.getAttribute("data-q"), v = b.getAttribute("data-v"); if (sick.a[q] === v) delete sick.a[q]; else sick.a[q] = v; drawSick(); };
	var selBuilt = false;
	function drawSelect() {
		var s = $("pl-sp"), mine = S.plants.map(function (p) { return '<option value="my:' + p.id + '">' + esc(p.name) + "</option>"; }).join("");
		s.innerHTML = '<option value="">Any plant</option>' + (mine ? '<optgroup label="My plants">' + mine + "</optgroup>" : "") + '<optgroup label="Guide">' + D.PLANTS.map(function (p) { return '<option value="' + p.id + '">' + esc(p.n) + "</option>"; }).join("") + "</optgroup>"; s.value = sick.sp; if (s.selectedIndex < 0) { s.value = sick.sp = ""; }
		if (window.MESSelect && !selBuilt) { selBuilt = true; try { window.MESSelect.enhance(s, { placeholder: "Search plants", noun: "plants" }); } catch (e) {} } else s.dispatchEvent(new Event("mes-refresh"));
	}
	$("pl-sp").onchange = function () { sick.sp = this.value; drawSick(); };
	function sickPlant() { var v = sick.sp; if (v.indexOf("my:") === 0) { var m = find(v.slice(3)); return { my: m, sp: m && BY[m.sp] }; } return { sp: BY[v] }; }
	function drawSick() {
		[].forEach.call($("pl-sym").children, function (b) { b.setAttribute("aria-pressed", sick.s.indexOf(b.getAttribute("data-y")) >= 0); });
		[].forEach.call($("pl-qs").querySelectorAll("[data-v]"), function (b) { b.setAttribute("aria-pressed", sick.a[b.parentNode.getAttribute("data-q")] === b.getAttribute("data-v")); });
		var w = sickPlant(), r = L.rank(D, sick.s, sick.a, w.sp).slice(0, 6), max = r.length ? r[0].score : 1, R = $("pl-res"), open = {}; [].forEach.call(R.querySelectorAll("details[open]"), function (d) { open[d.getAttribute("data-c")] = 1; });
		R.innerHTML = r.length ? '<p class="tu-note">Most likely first. Check before you act.</p>' + r.map(function (x, i) { var c = D.CAUSES[x.id]; return '<details class="pl-c" data-c="' + x.id + '"' + (i === 0 || open[x.id] ? " open" : "") + '><summary><span class="pl-cn">' + (i + 1) + "</span><b>" + c.n + '</b><span class="pl-cb" aria-hidden="true"><i style="width:' + Math.max(8, Math.round(x.score / max * 100)) + '%"></i></span></summary><div>' + (x.id === "rot" || x.id === "wet" ? symPic(15, "pl-cp") : "") + "<p>" + c.why + "</p><p><b>Check:</b> " + c.chk + "</p><p><b>Do:</b></p><ul>" + c.fix.map(function (f) { return "<li>" + f + "</li>"; }).join("") + '</ul><p class="tu-note">Sources: ' + vars(c.src.map(function (k) { return D.SOURCES[k]; })) + "</p></div></details>"; }).join("") : '<div class="pl-empty">' + symPic(0, "pl-big") + "<p>Pick a picture. You can pick more than one.</p></div>";
		if (w.sp && r.length) R.insertAdjacentHTML("beforeend", '<p><button type="button" class="tu-btn" id="pl-sg">Care guide: ' + esc(w.sp.n) + "</button></p>"), $("pl-sg").onclick = function () { openGuide(w.sp.id); };
		$("pl-jump").hidden = !r.length; if (r.length) $("pl-jump").textContent = "Likely cause: " + D.CAUSES[r[0].id].n + " \u2193";
		if (!askDirty) $("pl-aq").value = question(w);
	}
	var askDirty = false, askPic = null, askWait = null; $("pl-aq").oninput = function () { askDirty = !!this.value.trim(); };
	function question(w) {
		var s = D.SYMPTOMS.filter(function (x) { return sick.s.indexOf(x.id) >= 0; }).map(function (x) { return x.n.toLowerCase(); }), a = D.QUESTIONS.filter(function (q) { return sick.a[q.id]; }).map(function (q) { return q.q + " " + q.o.find(function (o) { return o[0] === sick.a[q.id]; })[1] + "."; });
		var m = w.my, last = m && L.lastWater(m);
		return "What is wrong with my house plant" + (w.sp ? " (" + w.sp.n + ", " + w.sp.s + ")" : m ? " (" + m.name + ")" : "") + "? Please look at the photo.\n" + (s.length ? "I see: " + s.join(", ") + ".\n" : "") + (a.length ? a.join(" ") + "\n" : "") + (last ? "Last watered " + ago(L.diff(last, today())) + ".\n" : "") + "Give the likely causes in order, how I can check which one it is, and what to do. Use plain words and say how sure you are.";
	}
	$("pl-aphoto").onclick = function () { $("pl-afile").click(); };
	$("pl-afile").onchange = function () { var f = this.files[0]; if (f) askWait = shrink(f, 1400).then(function (b) { askPic = b; $("pl-aphoto").classList.add("has"); $("pl-aphoto").style.backgroundImage = "url(" + URL.createObjectURL(b) + ")"; $("pl-apic").textContent = "Change photo"; }, function () { toast("That picture could not be opened."); }); };
	/* the photo goes to /ai through IndexedDB "mes-handoff" (same browser, never uploaded here): the format of image-converter/lib.js */
	function handoff(blob) {
		return new Promise(function (ok, no) {
			var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10), r = indexedDB.open("mes-handoff", 1); r.onupgradeneeded = function () { r.result.createObjectStore("h"); }; r.onerror = function () { no(r.error); };
			r.onsuccess = function () { var t = r.result.transaction("h", "readwrite"); t.objectStore("h").put({ t: Date.now(), files: [{ name: "plant.jpg", type: "image/jpeg", blob: blob }] }, id); t.oncomplete = function () { r.result.close(); ok(id); }; t.onerror = function () { no(t.error); }; };
		});
	}
	$("pl-ago").onclick = function () {
		var url = "/ai?q=" + encodeURIComponent($("pl-aq").value.trim().slice(0, 4000)), w = null;
		if (!askPic && !askWait) { window.open(url, "_blank", "noopener"); return; }
		try { w = window.open("about:blank", "_blank"); } catch (e) {}
		function go(u) { if (w && !w.closed) { try { w.opener = null; } catch (e) {} w.location.href = u; } else location.href = u; }
		Promise.resolve(askWait).then(function () { return handoff(askPic); }).then(function (id) { go(url + "&handoff=" + id); }, function () { go(url); });
	};

	/* ---------- light ---------- */
	var lt = { d: "S", ft: 4 }, RW = 640, RH = 300, X0 = 70, X1 = 610, FMAX = 25;
	function xOf(ft) { return X0 + (X1 - X0) * Math.sqrt(ft / FMAX); }   // near the window gets more room: that is where the light changes
	function ftOf(x) { var v = Math.pow(Math.max(0, Math.min(1, (x - X0) / (X1 - X0))), 2) * FMAX; return Math.max(0.5, Math.min(FMAX, Math.round(v * 2) / 2)); }
	seg("pl-dir", function () { return lt.d; }, function (v) { lt.d = v; drawLight(); });
	$("pl-ft").oninput = function () { lt.ft = +this.value; drawLight(); }; $("pl-block").onchange = drawLight;
	function drawLight() {
		var bl = $("pl-block").checked, lv = L.lightAt(lt.d, lt.ft, S.south, bl), h = "", prev = null, x0 = X0;
		var cut = []; for (var f = 0.5; f <= FMAX; f += 0.5) { var v = L.lightAt(lt.d, f, S.south, bl); if (v !== prev) { cut.push([f === 0.5 ? 0 : f - 0.5, v]); prev = v; } }
		cut.forEach(function (c, i) { var a = xOf(c[0]), b = i + 1 < cut.length ? xOf(cut[i + 1][0]) : X1 + 30, m = (a + b) / 2; h += '<rect x="' + a + '" y="250" width="' + (b - a) + '" height="34" class="pl-z pl-z' + c[1] + (c[1] === lv ? " on" : "") + '"/>' + (b - a > 74 ? '<text x="' + m + '" y="272" text-anchor="middle" class="pl-zt pl-zt' + c[1] + '">' + ["Dark", "Low", "Medium", "Bright", "Sun"][c[1]] + "</text>" : ""); });
		var far = 0; cut.forEach(function (c, i) { if (c[1] > 0) far = i + 1 < cut.length ? cut[i + 1][0] : FMAX; }); var bx = xOf(Math.max(1, far)), x = xOf(lt.ft), sun = L.lightAt(lt.d, 0.5, S.south, false);
		$("pl-room").innerHTML = '<svg viewBox="0 0 ' + RW + " " + RH + '" role="img" aria-label="A room with a window on the left and a plant ' + dist(lt.ft) + ' away: ' + LIGHTW[lv] + ' light"><defs><linearGradient id="pl-beam" x1="0" x2="1"><stop offset="0" stop-color="#ffd54a" stop-opacity="' + (bl ? 0.35 : 0.3 + sun * 0.15) + '"/><stop offset="1" stop-color="#ffd54a" stop-opacity="0"/></linearGradient><clipPath id="pl-pc"><rect width="130" height="130"/></clipPath></defs>' +
			'<rect width="' + RW + '" height="' + RH + '" class="pl-wall"/><rect y="250" width="' + RW + '" height="50" class="pl-floor"/><rect width="58" height="250" class="pl-out"/><circle cx="28" cy="' + (sun === 4 ? 60 : sun === 3 ? 90 : 130) + '" r="' + (10 + sun * 2) + '" class="pl-sun"' + (sun < 3 ? ' opacity=".45"' : "") + "/>" + (bl ? '<path d="M4 250V150q10-40 26-40t24 40v100z" class="pl-tree"/>' : "") +
			'<rect x="52" width="14" height="250" class="pl-frame"/><rect x="54" y="42" width="10" height="160" class="pl-glass"/><path d="M66 42L' + bx + " 250H66z" + '" fill="url(#pl-beam)"/>' + h +
			'<g class="pl-drag" id="pl-drag" transform="translate(' + (x - 55) + ' 141)"><rect width="110" height="110" fill="transparent"/><g class="pl-pg"><path d="M55 74C50 40 30 34 22 40c2 18 16 26 33 30zM55 74C60 34 82 28 92 34c-2 22-20 30-37 34zM55 74C48 44 52 18 58 10c12 16 8 44-3 64z"/><path d="M35 74h40l-6 34H41z" class="pl-pot0"/><path d="M32 70h46v9H32z" class="pl-pot1"/></g></g></svg>';
		$("pl-ft").value = lt.ft; $("pl-ftv").textContent = dist(lt.ft);
		$("pl-lout").innerHTML = '<b class="pl-lv pl-lv' + lv + '">' + (lv ? LIGHTW[lv] + (lv < 4 ? " light" : "") : "Too dark") + "</b> " + ["No plant does well here without a grow lamp.", "Enough for shade plants. They grow slowly.", "Good for many leafy plants.", "The best place for most house plants. Little or no hard sun.", "Sun shines right on it: great for cacti and succulents, too strong for many leafy plants."][lv];
		var like = lv ? D.PLANTS.filter(function (p) { return L.fit(p, lv) === "good" && (p.l[1] === lv || lv === 1); }) : []; if (lv === 1) like = D.PLANTS.filter(function (p) { return p.l[0] === 1; });
		$("pl-likes").innerHTML = like.length ? like.map(function (p) { return tile(p, "data-g"); }).join("") : '<p class="tu-note">Move it closer to the window.</p>';
	}
	$("pl-likes").onclick = $("pl-guide").onclick;
	(function () { var on = false, el = $("pl-room"); function mv(e) { var r = el.firstChild.getBoundingClientRect(); lt.ft = ftOf((e.clientX - r.left) / r.width * RW); drawLight(); }
		el.addEventListener("pointerdown", function (e) { if (e.button) return; on = true; try { el.setPointerCapture(e.pointerId); } catch (x) {} mv(e); e.preventDefault(); }); el.addEventListener("pointermove", function (e) { if (on) mv(e); }); ["pointerup", "pointercancel"].forEach(function (t) { el.addEventListener(t, function () { on = false; }); }); })();

	/* ---------- pot ---------- */
	$("pl-pot").oninput = drawPot; $("pl-signs").onchange = drawPot;
	function potSvg(cx, d, k, cls, label) { var w = d * k, h = w * 0.86, y = 178 - h; return '<path d="M' + (cx - w / 2) + " " + (y + w * 0.1) + "h" + w + "l" + -w * 0.13 + " " + h * 0.88 + "h" + -w * 0.74 + 'z" class="pl-pot0 ' + cls + '"/><rect x="' + (cx - w / 2 - w * 0.03) + '" y="' + y + '" width="' + w * 1.06 + '" height="' + w * 0.18 + '" rx="2" class="pl-pot1 ' + cls + '"/><text x="' + cx + '" y="198" text-anchor="middle" class="pl-pt">' + label + "</text>"; }
	function drawPot() {
		var d = +$("pl-pot").value, up = L.potUp(d), k = 150 / Math.max(up[1], 8), n = 0; [].forEach.call($("pl-signs").querySelectorAll("input:checked"), function (x) { n += +x.getAttribute("data-s"); });
		$("pl-potv").textContent = size(d);
		$("pl-pots").innerHTML = '<svg viewBox="0 0 420 206" role="img" aria-label="Pot now ' + size(d) + ", next pot " + size(up[0]) + " to " + size(up[1]) + '">' + potSvg(110, d, k, "", "Now: " + size(d)) + '<path d="M196 110h26m-9-9l9 9-9 9" class="pl-arr"/>' + potSvg(318, up[1], k, "pl-ghost", "") + potSvg(318, up[0], k, "", "Next: " + size(up[0]) + " to " + size(up[1])) + "</svg>";
		$("pl-potout").innerHTML = "<b>" + (n >= 3 ? "Yes, repot it in spring" : n ? "Maybe: slide the plant out and look at the roots" : "No sign yet: leave it where it is") + "</b><br>A pot of " + size(d) + " needs roughly " + vol(L.waterMl(d)) + " of water at a time.";
	}

	/* ---------- reminders ---------- */
	function down(name, text, type) { var a = document.createElement("a"), u = URL.createObjectURL(new Blob([text], { type: type })); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 20000); }
	function events() { return S.plants.map(function (p) { var s = st(p); return { id: p.id, title: "Check the soil: " + p.name + (p.room ? " (" + p.room + ")" : ""), note: look(p) + "\nThen tell the page what you found: https://mes.fm/plants", day: s.due ? today() : s.next, every: s.every }; }); }
	$("pl-at").onchange = function () { if (/^\d\d:\d\d$/.test(this.value)) { S.at = this.value; S.told = ""; save(); } };
	$("pl-ics").onclick = function () { if (!S.plants.length) return toast("Add a plant first."); down("plants.ics", L.ics(events(), S.at, new Date().toISOString().replace(/[-:]|\.\d+/g, "")), "text/calendar;charset=utf-8"); };
	function bell() { var p = "Notification" in window ? Notification.permission : "none"; $("pl-bell").setAttribute("aria-pressed", !!S.bell); $("pl-bell").classList.toggle("tu-btn--primary", !!S.bell); if (S.bell) $("pl-bellmsg").textContent = p === "granted" ? "On. An alert shows at " + S.at + " while this page is open somewhere." : "On, but this browser doesn’t allow pop-up alerts for the page, so it shows inside the page only."; }
	$("pl-bell").onclick = function () { S.bell = !S.bell; S.told = ""; save(); if (S.bell && "Notification" in window && Notification.permission === "default") Notification.requestPermission().then(bell); bell(); if (!S.bell) $("pl-bellmsg").textContent = "Off. A calendar file works even when the browser is closed."; };
	function tick() {
		var d = new Date(), t = today(); if (tick.day && tick.day !== t) drawMine(); tick.day = t;
		if (!S.bell || S.told === t || ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) < S.at) return;
		var due = S.plants.filter(function (p) { return st(p).due; }); S.told = t; save(); if (!due.length) return;
		var txt = due.map(function (p) { return p.name; }).slice(0, 6).join(", ") + (due.length > 6 ? " and more" : ""); toast("Check the soil today: " + txt);
		if ("Notification" in window && Notification.permission === "granted") try { var n = new Notification("Check the soil today", { body: txt, icon: "/plants/img/logo.png", tag: "mes-plants" }); n.onclick = function () { window.focus(); tab("mine"); n.close(); }; } catch (e) {}
	}
	setInterval(tick, 30000); document.addEventListener("visibilitychange", function () { if (!document.hidden) tick(); });

	/* ---------- backup and cloud ---------- */
	function b64(blob) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = no; r.readAsDataURL(blob); }); }
	function pack() {
		var pics = {}; return Promise.all(S.plants.map(function (p) { return p.pic ? getPic(p.id).then(function (b) { return b && b64(b).then(function (s) { pics[p.id] = s; }); }) : null; })).then(function () { return JSON.stringify({ app: "mes-plants", v: 1, saved: today(), unit: S.unit, south: S.south, plants: S.plants, photos: pics }); });
	}
	function unpack(text, replace) {
		var o; try { o = JSON.parse(text); } catch (e) { return Promise.reject(new Error("This is not a MES Plant Care backup.")); }
		var list = L.cleanBackup(o); if (!list) return Promise.reject(new Error("This is not a MES Plant Care backup."));
		var ph = o.photos && typeof o.photos === "object" ? o.photos : {};
		return Promise.all(list.map(function (p) { var s = ph[p.id]; if (!p.pic || typeof s !== "string" || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) { if (!find(p.id) || !find(p.id).pic) p.pic = false; return; } var bin = atob(s.slice(s.indexOf(",") + 1)), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return putPic(p.id, new Blob([u], { type: s.slice(5, s.indexOf(";")) })); })).then(function () { S.plants = replace ? list : L.merge(S.plants, list); changed(); return list.length; });
	}
	$("pl-save").onclick = function () { pack().then(function (t) { down("mes-plants-" + today() + ".json", t, "application/json"); }); };
	$("pl-open").onclick = function () { $("pl-file").click(); };
	$("pl-file").onchange = function () { var f = this.files[0], me = this, old = S.plants; if (!f) return; f.text().then(function (t) { return unpack(t); }).then(function (n) { toast(n + (n === 1 ? " plant" : " plants") + " loaded.", function () { S.plants = old; changed(); }); }, function (e) { toast(e.message); }).then(function () { me.value = ""; }); };
	var cloud = null;
	function cloudInit() {
		if (cloud || !window.MESCloud) return;
		try {
			cloud = window.MESCloud.attach({ app: "plants", folder: "MES Apps/Plants", what: "plant list", title: "Plant Care", defExt: "json", btnClass: "tu-btn", mount: $("pl-files"), toast: function (m) { toast(m); }, exts: [".json"], accept: [{ description: "MES Plant Care list", accept: { "application/json": [".json"] } }],
				doc: function () { return S; }, name: function () { return "my-plants.json"; }, writeName: function (n) { return /\.json$/i.test(n || "") ? n : "my-plants.json"; },
				bytes: function () { var r = S.rev || 0; return pack().then(function (t) { S.tryRev = r; return new TextEncoder().encode(t); }); },
				open: function (u8) { return unpack(new TextDecoder().decode(u8), true).then(function () { S.okRev = S.rev; return S; }); },
				dirty: function () { return (S.rev || 0) !== (S.okRev || 0); }, markDirty: function () { S.rev = (S.rev || 0) + 1; }, saved: function () { S.okRev = S.tryRev; }, replaces: true });
		} catch (e) { cloud = null; }
	}

	/* ---------- start ---------- */
	load(); [["pl-unit", S.unit], ["pl-south", S.south ? "s" : "n"], ["pl-sort", S.sort]].forEach(function (x) { [].forEach.call($(x[0]).children, function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-v") === x[1]); }); });
	$("pl-at").value = S.at; bell(); drawMine(); sweep(); tick();
	var want = /[?&]p=([a-z0-9-]+)/.exec(location.search), wt = /[?&]tab=(\w+)/.exec(location.search); tab(want ? "guide" : wt ? { guide: "guide", wrong: "sick", light: "light" }[wt[1]] || "mine" : S.tab); if (want && BY[want[1]]) openGuide(want[1]);
	function late() { cloudInit(); if (window.MESPanel) window.MESPanel.add($("pl-app"), { bar: $("pl-vb"), title: "Plant care", step: false, remember: "plants" }); if (S.tab === "sick") drawSelect(); }
	if (document.readyState === "complete") late(); else window.addEventListener("load", late);
	window.MESPlantsDebug = { S: S, day: function (d) { NOW = d; drawMine(); }, pack: pack, unpack: unpack, tick: tick, events: events, sick: sick };
})();
