/* MES Notes recordings page (mes.fm/notes-record): every recording made in /notes, from the same IndexedDB store (recs.js, nothing is copied).
 * Search / filter / sort / group, own order (drag), multi-select, player with section jumps, open several in /video in order, download, delete
 * (kept a day), room left. Only the recording that plays (or whose picture is being made) is ever opened; the list holds names and numbers only. */
(function () {
	"use strict";
	var A = window.MESNotesRecs, P = A.pure, R = window.MESRec, root = document.getElementById("nr"); if (!root) return;
	function $(id) { return document.getElementById(id); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	if (!A.list) { $("nr-list").innerHTML = '<p class="nr-empty">This browser can\'t keep recordings (no IndexedDB).</p>'; return; }
	var KEY = "mes-notes-record:v1", S = { dash: true, look: "list", hf: false, hp: false, sort: "mine", group: "none", auto: false, sw: 0, pw: 0 };
	try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* ignore */ }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
	var all = [], L = {}, F = { q: "", book: "", sec: "", page: "" }, sel = {}, cur = null, url = "", last = "", view = { items: [], groups: [] }, est = null, prot = null;
	var fmt = R.fmtTime, v = $("nr-v");
	function byId(id) { return all.filter(function (r) { return r.id === id; })[0]; }
	function when(ms) { return new Date(ms).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }); }

	var tT = 0;
	function toast(msg, undo, ms) {
		var t = $("nr-toast"); t.innerHTML = esc(msg) + (undo ? ' <button type="button">Undo</button>' : ""); t.hidden = false;
		if (undo) t.querySelector("button").onclick = function () { t.hidden = true; undo(); };
		clearTimeout(tT); tT = setTimeout(function () { t.hidden = true; }, ms || (undo ? 9000 : 4500));
	}
	function fail(what) { return function (e) { toast(what + ": " + (e && e.message || e), null, 9000); load(); }; }

	/* ---------- data ---------- */
	function load() {
		return Promise.all([A.all(), A.get("lib")]).then(function (x) { all = x[0]; L = x[1] || {}; paint(); return room(); }).catch(function (e) { toast("Could not read the recordings: " + (e.message || e), null, 9000); });
	}
	var lt = 0; A.onChange(function () { clearTimeout(lt); lt = setTimeout(load, 60); });
	/* change a recording here at once, then in the store */
	function patch(id, set) { all = P.apply(all, { k: "patch", id: id, set: set }); return A.apply({ k: "patch", id: id, set: set }).catch(fail("Not saved")); }
	function room() {
		return Promise.all([A.estimate(), navigator.storage && navigator.storage.persisted ? navigator.storage.persisted().catch(function () { return null; }) : null]).then(function (x) { est = x[0]; prot = x[1]; paintRoom(); });
	}

	/* ---------- painting ---------- */
	function opts(sl, list, none, val) {
		var html = '<option value="">' + none + "</option>" + list.map(function (x) { return '<option value="' + esc(x[0]) + '">' + esc(x[1]) + "</option>"; }).join("");
		if (sl.__h !== html) { sl.__h = html; sl.innerHTML = html; } sl.value = val; if (sl.value !== val) sl.value = "";
		if (list.length >= 9 && window.MESSelect && !sl.__ss) window.MESSelect.enhance(sl);
	}
	function filters() {
		/* only notebooks, sections and pages that have recordings, with how many */
		var live = P.alive(all), B = {}, C = {}, G = {};
		live.forEach(function (r) {
			var p = P.place(r, L); function add(o, id, n) { id = id || "-"; (o[id] = o[id] || [id, n, 0])[2]++; }
			add(B, p.bookId, p.book); if (!F.book || p.bookId === F.book) { add(C, p.secId, p.sec); if (!F.sec || p.secId === F.sec) add(G, p.pageId, p.page); }
		});
		function l(o) { return Object.keys(o).filter(function (k) { return k !== "-"; }).map(function (k) { return [k, o[k][1] + " (" + o[k][2] + ")"]; }); }
		opts($("nr-book"), l(B), "All notebooks", F.book); opts($("nr-sec"), l(C), "All sections", F.sec); opts($("nr-page"), l(G), "All pages", F.page);
	}
	function strip(r) {
		var sp = P.spans(r); if (sp.length < 2 || !r.ms) return "";
		return '<div class="nr-strip" title="Sections: click one to play from there">' + sp.map(function (s) { return '<button type="button" data-a="sec" data-t="' + s.t + '" style="flex-grow:' + Math.max(1, Math.round(s.ms / r.ms * 1000)) + '" title="' + esc(s.i + 1 + " · " + s.n + " · " + fmt(s.ms)) + '"><span>' + (s.i + 1) + "</span></button>"; }).join("") + "</div>";
	}
	function row(r, i) {
		var p = P.place(r, L), n = P.spans(r).length, mine = S.sort === "mine";
		return '<div class="nr-it' + (cur && cur.id === r.id ? " is-on" : "") + (sel[r.id] ? " is-sel" : "") + '" role="listitem" data-id="' + esc(r.id) + '">' +
			'<span class="nr-l">' + (mine ? '<button type="button" class="nr-hand" data-a="grip" title="Drag to change the order (or Alt+↑ / Alt+↓)" aria-label="Move ' + esc(r.name) + '">⠿</button>' : "") + '<input type="checkbox" data-a="tick" aria-label="Select ' + esc(r.name) + '"' + (sel[r.id] ? " checked" : "") + '><b class="nr-no">' + (i + 1) + "</b></span>" +
			'<button type="button" class="nr-th" data-a="play" aria-label="Play ' + esc(r.name) + '"><img alt="" data-th="' + esc(r.id) + '"' + (thumbs[r.id] ? ' src="' + thumbs[r.id] + '"' : " hidden") + '><i>▶</i><span>' + fmt(r.ms || 0) + "</span></button>" +
			'<div class="nr-tx"><input class="nr-nm" value="' + esc(r.name) + '" aria-label="Name" spellcheck="false" maxlength="120"><div class="nr-mt"><span>' + esc(when(r.at)) + "</span><span>" + P.bytes(r.size || 0) + "</span><span>" + (n > 1 ? "⚑ " + n + " sections" : "no sections marked") + "</span>" + (p.live ? '<a href="/notes?page=' + encodeURIComponent(p.pageId) + '" title="Open this page in MES Notes">' + esc(p.sec + " › " + p.page) + "</a>" : "<span>" + esc(p.page) + "</span>") + (r.cut ? '<span class="nr-cut" title="The browser closed or reloaded while this was being recorded. What had been written was kept.">recovered</span>' : "") + "</div>" + strip(r) + "</div>" +
			'<span class="nr-ac"><button type="button" class="nr-b" data-a="play" title="Play">▶</button><button type="button" class="nr-b" data-a="ed" title="Open in the Video Editor">✂</button><button type="button" class="nr-b" data-a="dl" title="Download">⬇</button><button type="button" class="nr-b" data-a="del" title="Delete (can be put back for a day)">🗑</button></span></div>';
	}
	function paint() {
		var act = document.activeElement; if (act && act.classList && act.classList.contains("nr-nm") && root.contains(act)) { paint.wait = true; return; }   // don't pull a name being typed away
		view = P.view(all, L, Object.assign({ sort: S.sort, group: S.group }, F));
		var ids = view.items.map(function (r) { return r.id; }); Object.keys(sel).forEach(function (k) { if (ids.indexOf(k) < 0) delete sel[k]; });
		if (cur) { var c = byId(cur.id); if (c && !c.del) cur = c; else unload(); }
		filters();
		var i = 0, n = P.alive(all).length, box = $("nr-list"); box.className = "nr-list nr-list--" + S.look;
		box.innerHTML = view.items.length ? view.groups.map(function (g) {
			var t = P.total(g.items); return (g.name ? '<div class="nr-gh"><b>' + esc(g.name) + "</b><span>" + t.n + " · " + fmt(t.ms) + '</span><button type="button" class="nr-b" data-gsel="' + esc(g.items.map(function (r) { return r.id; }).join(",")) + '">Select</button></div>' : "") + g.items.map(function (r) { return row(r, i++); }).join("");
		}).join("") : n ? '<p class="nr-empty">No recording matches. <button type="button" class="nr-b" data-clear="1">Clear search and filters</button></p>'
			: '<div class="nr-empty"><p><b>No recordings yet.</b></p><p>Open <a href="/notes">MES Notes</a> and press <b>● Record</b>. Press <b>F3</b> while recording to start a new section. Every recording you make there shows up here.</p></div>';
		$("nr-sort").value = S.sort; $("nr-group").value = S.group; $("nr-clear").hidden = !(F.q || F.book || F.sec || F.page); $("nr-mine").hidden = (S.sort === "mine" && S.group === "none") || view.items.length < 2;
		root.classList.toggle("is-empty", !n);
		paintStats(); paintSel(); paintNow(); askThumbs();
	}
	function paintStats() {
		var a = P.alive(all), t = P.total(a), s = P.total(view.items), part = s.n !== t.n, secs = view.items.reduce(function (x, r) { return x + P.spans(r).length; }, 0);
		function tile(b, l) { return "<div><b>" + b + "</b><span>" + l + "</span></div>"; }
		$("nr-stats").hidden = !t.n;
		$("nr-stats").innerHTML = tile(s.n, part ? "of " + t.n + " recordings shown" : t.n === 1 ? "recording" : "recordings") + tile(fmt(s.ms), "total length") + tile(secs, "sections") + tile(P.bytes(s.size), "of video");
		var del = all.filter(function (r) { return r.del; }), d = P.total(del), box = $("nr-trash"); box.hidden = !d.n;
		if (d.n) box.innerHTML = "<span>🗑 " + d.n + " deleted, still using " + P.bytes(d.size) + ". Removed by itself after a day.</span>" + '<button type="button" class="nr-b" data-t="back">Put back</button><button type="button" class="nr-b" data-t="free">Free the space now</button>';
	}
	function paintRoom() {
		var m = P.room(est, P.rate(all)), used = P.alive(all).reduce(function (s, r) { return s + (r.size || 0); }, 0), el = $("nr-room"); if (!m) { el.className = "nr-room"; el.innerHTML = "<b>Storage</b><p>" + P.bytes(used) + " of recordings." + (navigator.brave ? " Brave doesn't tell websites how much room is left, so watch the free space on your disk." : "") + "</p>"; return; }
		var pc = Math.min(100, Math.max(1, (est.usage || 0) / est.quota * 100));
		el.className = "nr-room" + (m.level ? " is-" + m.level : "");
		el.innerHTML = "<b>Storage</b>" + '<div class="nr-meter" role="img" aria-label="' + Math.round(pc) + '% used"><i style="width:' + pc + '%"></i></div>' +
			"<p>" + P.bytes(used) + " of recordings. This browser gives mes.fm about " + P.bytes(m.left) + " more: room for about <b>" + P.mins(m.min) + "</b> of video.</p>" +
			(m.level ? "<p><b>" + (m.level === "bad" ? "Almost full." : "Getting full.") + "</b> Download recordings you are done with and delete them here before you record more.</p>" : "") +
			(prot === false ? '<button type="button" class="nr-b" id="nr-prot" title="Without this the browser may clear a site\'s data by itself when the disk is nearly full">Ask the browser never to clear them</button>' : prot ? '<p class="nr-ok">✓ The browser won\'t clear them by itself.</p>' : "");
	}
	function chosen() { return view.items.filter(function (r) { return sel[r.id]; }); }
	function paintSel() {
		var c = chosen(), t = P.total(c), n = view.items.length, a = $("nr-all");
		a.checked = !!n && c.length === n; a.indeterminate = c.length > 0 && c.length < n; a.disabled = !n;
		$("nr-selt").textContent = c.length ? c.length + " selected · " + fmt(t.ms) + " · " + P.bytes(t.size) : "Select all";
		$("nr-ed").disabled = $("nr-dl").disabled = $("nr-del").disabled = !c.length; $("nr-ed").textContent = c.length > 1 ? "✂ Open " + c.length + " in Video Editor" : "✂ Open in Video Editor";
		$("nr-list").querySelectorAll(".nr-it").forEach(function (el) { var on = !!sel[el.dataset.id]; el.classList.toggle("is-sel", on); el.querySelector('[data-a="tick"]').checked = on; });
	}

	/* ---------- small pictures: made once, one video at a time, only for rows on screen ---------- */
	var thumbs = {}, want = [], busy = false, noTh = {};
	function askThumbs() {
		if (S.look === "mini") return;
		$("nr-list").querySelectorAll("img[data-th]").forEach(function (im) { var id = im.dataset.th, b = im.parentNode.getBoundingClientRect(); if (thumbs[id] || noTh[id] || want.indexOf(id) >= 0 || b.bottom < -300 || b.top > innerHeight + 600) return; want.push(id); });
		nextThumb();
	}
	function setThumb(id, b) { thumbs[id] = URL.createObjectURL(b); $("nr-list").querySelectorAll('img[data-th="' + id + '"]').forEach(function (im) { im.src = thumbs[id]; im.hidden = false; }); }
	function nextThumb() {
		if (busy || !want.length) return; var id = want.shift(), r = byId(id); if (!r) return nextThumb(); busy = true;
		A.thumb(id).then(function (b) { return b || grab(r).then(function (n) { return A.setThumb(id, n).catch(function () { /* full: just this visit */ }).then(function () { return n; }); }); })
			.then(function (b) { setThumb(id, b); }, function () { noTh[id] = 1; }).then(function () { busy = false; nextThumb(); });
	}
	function grab(r) {
		return A.blob(r).then(function (b) {
			return new Promise(function (res, rej) {
				var x = document.createElement("video"), u = URL.createObjectURL(b), t = setTimeout(function () { end(new Error("slow")); }, 9000);
				function end(e, o) { clearTimeout(t); x.onloadeddata = x.onseeked = x.onerror = null; x.removeAttribute("src"); x.load(); URL.revokeObjectURL(u); if (e) rej(e); else res(o); }
				function draw() { var k = 320 / (x.videoWidth || 320), c = document.createElement("canvas"); c.width = 320; c.height = Math.max(1, Math.round((x.videoHeight || 180) * k)); c.getContext("2d").drawImage(x, 0, 0, c.width, c.height); c.toBlob(function (o) { if (o) end(null, o); else end(new Error("no picture")); }, "image/webp", 0.75); }
				x.muted = true; x.preload = "auto"; x.onerror = function () { end(new Error("can't play")); };
				x.onloadeddata = function () { var at = Math.min(8, (r.ms || 0) / 1000 * 0.3); if (at < 0.3) return draw(); x.onseeked = draw; x.currentTime = at; };
				x.src = u;
			});
		});
	}
	window.addEventListener("scroll", function () { clearTimeout(askThumbs.t); askThumbs.t = setTimeout(askThumbs, 150); }, { passive: true, capture: true });

	/* ---------- player ---------- */
	function unload() { cur = null; v.pause(); if (url) URL.revokeObjectURL(url); url = ""; v.removeAttribute("src"); v.load(); $("nr-pl").hidden = true; $("nr-none").hidden = false; }
	function play(id, t, go) {
		var r = byId(id); if (!r) return Promise.resolve();
		if (S.hp) { S.hp = false; save(); shape(); }
		if (cur && cur.id === id && url) { if (t != null) v.currentTime = t / 1000; if (go !== false) v.play().catch(function () { /* ignore */ }); return Promise.resolve(); }
		return A.blob(r).then(function (b) {
			unload(); cur = r; url = URL.createObjectURL(b); $("nr-pl").hidden = false; $("nr-none").hidden = true;
			v.onloadedmetadata = function () { if (t) v.currentTime = t / 1000; }; v.src = url;
			if (window.MESPlayer && !v.__mp) { v.__mp = 1; window.MESPlayer.add(v, { host: null }); }
			if (go !== false) v.play().catch(function () { /* the person presses play */ });
			$("nr-list").querySelectorAll(".nr-it").forEach(function (el) { el.classList.toggle("is-on", el.dataset.id === id); });
			secSig = ""; paintNow();
			if (!root.classList.contains("is-dash") && go !== false) $("nr-play").scrollIntoView({ block: "nearest", behavior: "smooth" });
			/* recordings made before sections existed: their pauses are kept by file size */
			if (!r.pz && !r.sc) A.readInfo(b.size).then(function (i) { if (i && ((i.pz || []).length || (i.sc || []).length)) patch(id, { pz: i.pz || [], sc: i.sc || [], s1: i.s1 || "" }); });
		}).catch(function (e) { toast(e.message || String(e), null, 8000); });
	}
	var secSig = "";
	function paintNow() {
		if (!cur) return; $("nr-now").textContent = cur.name;
		var sp = P.spans(cur), pz = cur.pz || [], sig = cur.id + JSON.stringify(sp) + pz.length; if (sig === secSig || $("nr-secs").contains(document.activeElement) && document.activeElement.tagName === "INPUT") { mark(); return; } secSig = sig;
		$("nr-secs").innerHTML = sp.map(function (s) {
			return '<li data-i="' + s.i + '"><button type="button" class="nr-b" data-s="go" title="Play from here"><b>' + (s.i + 1) + "</b> " + fmt(s.t) + '</button><input class="nr-in" value="' + esc(s.own ? s.n : "") + '" placeholder="Section ' + (s.i + 1) + '" aria-label="Name of section ' + (s.i + 1) + '" maxlength="80"><span>' + fmt(s.ms) + "</span>" + (s.i ? '<button type="button" class="nr-b" data-s="del" title="Remove this mark (the video stays)" aria-label="Remove the mark of section ' + (s.i + 1) + '">✕</button>' : "<i></i>") + "</li>";
		}).join("");
		$("nr-pz").hidden = !pz.length; $("nr-pzs").textContent = "❚❚ Pauses (" + pz.length + ")";
		$("nr-pzl").innerHTML = pz.map(function (t) { return '<span><button type="button" class="nr-b" data-pz="' + t + '">' + fmt(t) + '</button><button type="button" class="nr-b" data-pzs="' + t + '" title="Make this pause the start of a section" aria-label="Start a section at ' + fmt(t) + '">⚑</button></span>'; }).join("");
		mark();
	}
	function mark() { if (!cur) return; var k = P.spanAt(P.spans(cur), v.currentTime * 1000); $("nr-secs").querySelectorAll("li").forEach(function (li, i) { li.classList.toggle("is-on", i === k); }); }
	v.addEventListener("timeupdate", mark); v.addEventListener("seeked", mark);
	v.addEventListener("ended", function () { if (!S.auto || !cur) return; var i = view.items.map(function (r) { return r.id; }).indexOf(cur.id), n = view.items[i + 1]; if (i >= 0 && n) play(n.id, 0); });
	v.addEventListener("error", function () { if (url) toast("This browser can't play that recording. You can still download it or open it in the Video Editor.", null, 8000); });
	function step(d) {
		if (!cur) return; var sp = P.spans(cur), t = v.currentTime * 1000, k = P.spanAt(sp, t);
		if (d < 0) { if (t - sp[k].t < 2000 && k) k--; } else if (++k >= sp.length) { toast("This is the last section."); return; }
		v.currentTime = sp[k].t / 1000;
	}
	function addSec(t) { if (!cur) return; var a = P.secAdd(cur.sc || [], t, ""); if (!a) { toast("A section already starts there."); return; } setSecs(a.list, "Section " + (a.i + 2) + " starts at " + fmt(t) + "."); }
	function setSecs(sc, msg) { var id = cur.id, old = cur.sc || []; patch(id, { sc: sc }); paint(); toast(msg, function () { patch(id, { sc: old }); secSig = ""; paint(); }); }
	$("nr-prev").onclick = function () { step(-1); }; $("nr-next").onclick = function () { step(1); };
	$("nr-mark").onclick = function () { addSec(Math.round(v.currentTime * 1000)); };
	$("nr-auto").checked = S.auto; $("nr-auto").onchange = function () { S.auto = this.checked; save(); };
	$("nr-secs").addEventListener("click", function (e) {
		var b = e.target.closest("[data-s]"); if (!b || !cur) return; var i = +b.closest("li").dataset.i, sp = P.spans(cur);
		if (b.dataset.s === "go") { v.currentTime = sp[i].t / 1000; v.play().catch(function () { /* ignore */ }); }
		else setSecs(P.secClean(cur.sc, cur.ms).filter(function (x, k) { return k !== i - 1; }), "Mark removed: section " + i + " now goes on.");
	});
	$("nr-secs").addEventListener("change", function (e) {
		var i = +e.target.closest("li").dataset.i, n = e.target.value.trim().slice(0, 80); if (!cur) return;
		if (!i) patch(cur.id, { s1: n }); else patch(cur.id, { sc: P.secClean(cur.sc, cur.ms).map(function (x, k) { return k === i - 1 ? { t: x.t, n: n } : x; }) });
	});
	$("nr-secs").addEventListener("keydown", function (e) { if (e.target.tagName !== "INPUT") return; e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); var n = e.target.closest("li").nextElementSibling, q = n && n.querySelector("input"); e.target.blur(); if (q) q.focus(); } });
	$("nr-pzl").addEventListener("click", function (e) { var a = e.target.closest("[data-pz]"), b = e.target.closest("[data-pzs]"); if (a) v.currentTime = +a.dataset.pz / 1000; else if (b) addSec(+b.dataset.pzs); });

	/* ---------- what you can do with them ---------- */
	function inVideo(list) { if (list.length) A.openInVideo(list, function (u) { toast("Your browser blocked the new tab. Allow pop-ups for mes.fm, or open " + location.origin + u.slice(0, 60) + "…", null, 9000); }); }
	function saveAs(b, name) { var a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); }
	function download(list) {
		if (!list.length) return;
		if (list.length === 1) {
			var r = list[0], name = P.fileName(r);
			A.blob(r).then(function (b) {
				b = A.marked(b, r); A.saveInfo(b.size, r, "notes");
				if (!window.showSaveFilePicker || !window.MESCloud || !window.MESCloud.saveNewFile) return saveAs(b, name);
				/* the video is ready before the window opens (picking an existing file empties it at once), and the size on disk is checked after */
				return window.MESCloud.saveNewFile({ make: function () { return b; }, remake: function () { toast("Saving " + name + "…", null, 600000); return b; }, opts: { suggestedName: name, id: "mes-notes-rec", types: [{ description: "Video", accept: P.ext(r) === "mp4" ? { "video/mp4": [".mp4"] } : { "video/webm": [".webm"] } }] } })
					.then(function (x) { toast("Saved " + x.h.name + "."); }, function (e) { if (e && e.name === "AbortError") return; toast(e.message || String(e), null, 12000); });
			}).catch(function (e) { toast(e.message || String(e), null, 8000); });
			return;
		}
		if (window.showDirectoryPicker) window.showDirectoryPicker({ mode: "readwrite", id: "mes-notes-recs" }).then(function (dir) { return intoFolder(dir, list); }).catch(function (e) { if (e && e.name !== "AbortError") toast("Could not use that folder: " + (e.message || e), null, 9000); });
		else {
			var names = []; toast("Downloading " + list.length + " videos: allow several downloads if your browser asks.", null, 9000);
			list.reduce(function (p, r) { return p.then(function () { return A.blob(r); }).then(function (b) { var n = P.freeName(P.fileName(r), names); names.push(n); b = A.marked(b, r); A.saveInfo(b.size, r, "notes"); saveAs(b, n); return new Promise(function (ok) { setTimeout(ok, 1200); }); }); }, Promise.resolve()).catch(function (e) { toast(e.message || String(e), null, 9000); });
		}
	}
	/* into a folder, one after the other, never over a file that is already there */
	async function intoFolder(dir, list) {
		var names = [], ok = 0, bad = []; for await (var k of dir.keys()) names.push(k);
		for (var i = 0; i < list.length; i++) {
			var r = list[i], n = P.freeName(P.fileName(r), names); names.push(n); toast("Saving " + (i + 1) + " of " + list.length + ": " + n + "…", null, 3600000);
			try {
				var b = A.marked(await A.blob(r), r), h = await dir.getFileHandle(n, { create: true }), w = await h.createWritable();
				try { await w.write(b); await w.close(); } catch (e) { try { await w.abort(); } catch (x) { /* ignore */ } throw e; }
				if ((await h.getFile()).size !== b.size) throw new Error("not all of it was written"); await A.saveInfo(b.size, r, "notes"); ok++;
			} catch (e) { bad.push(n + " (" + (e.message || e) + ")"); }
		}
		toast("Saved " + ok + " of " + list.length + " in " + dir.name + "." + (bad.length ? " Not saved: " + bad.join(", ") : ""), null, bad.length ? 20000 : 6000);
	}
	function remove(list) {
		if (!list.length) return; var ids = list.map(function (r) { return r.id; }), at = Date.now(); all = P.apply(all, { k: "trash", ids: ids, at: at }); paint();
		A.trash(ids).then(function () { toast(list.length === 1 ? "Deleted “" + list[0].name + "”." : "Deleted " + list.length + " recordings.", function () { A.restore(ids).catch(fail("Could not put them back")); }); }).catch(fail("Could not delete"));
	}
	$("nr-trash").addEventListener("click", function (e) {
		var b = e.target.closest("[data-t]"); if (!b) return;
		if (b.dataset.t === "back") { A.restore(all.filter(function (r) { return r.del; }).map(function (r) { return r.id; })).then(function () { toast("Put back."); }).catch(fail("Could not put them back")); return; }
		if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Remove the videos for good?"; b.classList.add("is-danger"); setTimeout(function () { if (b.isConnected) paintStats(); }, 5000); return; }
		A.empty(true).then(function (n) { toast("Removed " + n + (n === 1 ? " video" : " videos") + " for good."); return room(); }).catch(fail("Could not remove them"));
	});
	function setOrder(ids) { all = P.apply(all, { k: "order", ids: ids }); paint(); return A.apply({ k: "order", ids: ids }).catch(fail("The order was not saved")); }
	function nudge(id, d) { var ids = view.items.map(function (r) { return r.id; }), i = ids.indexOf(id), to = ids[i + d]; if (S.sort !== "mine" || !to) return; setOrder(P.moveIds(ids, [id], to, d > 0)); var el = $("nr-list").querySelector('[data-id="' + id + '"] .nr-hand'); if (el) el.focus(); }

	var box = $("nr-list");
	box.addEventListener("click", function (e) {
		if (e.target.closest("[data-clear]")) { clear(); return; }
		var g = e.target.closest("[data-gsel]"); if (g) { g.dataset.gsel.split(",").forEach(function (id) { sel[id] = true; }); paintSel(); return; }
		var it = e.target.closest(".nr-it"); if (!it) return; var id = it.dataset.id, b = e.target.closest("[data-a]"), r = byId(id), a = b && b.dataset.a;
		if (a === "tick") {
			var ids = view.items.map(function (x) { return x.id; }), on = b.checked, i = ids.indexOf(id), j = ids.indexOf(last);
			if (e.shiftKey && j >= 0) ids.slice(Math.min(i, j), Math.max(i, j) + 1).forEach(function (x) { if (on) sel[x] = true; else delete sel[x]; }); else if (on) sel[id] = true; else delete sel[id];
			last = id; paintSel();
		} else if (a === "play") play(id, null); else if (a === "sec") play(id, +b.dataset.t); else if (a === "ed") inVideo([r]); else if (a === "dl") download([r]); else if (a === "del") remove([r]);
		else if (!e.target.closest("input,a,button")) play(id, null, false);
	});
	box.addEventListener("change", function (e) { if (!e.target.classList.contains("nr-nm")) return; var id = e.target.closest(".nr-it").dataset.id, n = e.target.value.trim().slice(0, 120), r = byId(id); if (!n) { e.target.value = r.name; return; } patch(id, { name: n }); if (cur && cur.id === id) { cur = byId(id); $("nr-now").textContent = n; } });
	box.addEventListener("focusout", function () { if (paint.wait) { paint.wait = false; setTimeout(paint, 0); } });
	box.addEventListener("keydown", function (e) {
		var it = e.target.closest(".nr-it"); if (!it) return;
		if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); if (e.target.classList.contains("nr-nm")) e.target.blur(); nudge(it.dataset.id, e.key === "ArrowUp" ? -1 : 1); }
		else if (e.target.classList.contains("nr-nm") && (e.key === "Enter" || e.key === "Escape")) { e.preventDefault(); e.stopPropagation(); if (e.key === "Escape") e.target.value = byId(it.dataset.id).name; e.target.blur(); }
	});
	/* drag the ⠿ handle: a line shows where it lands; selected ones move together */
	box.addEventListener("pointerdown", function (e) {
		var h = e.target.closest(".nr-hand"); if (!h) return; e.preventDefault(); h.focus({ preventScroll: true }); h.setPointerCapture(e.pointerId);
		var id = h.closest(".nr-it").dataset.id, mv = sel[id] ? chosen().map(function (r) { return r.id; }) : [id], to = "", after = false, y = e.clientY, raf = 0, sc = root.classList.contains("mes-pfill") && root.classList.contains("is-dash") ? $("nr-main") || box.parentNode : null;
		mv.forEach(function (x) { box.querySelector('[data-id="' + x + '"]').classList.add("is-drag"); });
		function clean() { box.querySelectorAll(".is-before,.is-after").forEach(function (x) { x.classList.remove("is-before", "is-after"); }); }
		function move(ev) {
			y = ev.clientY; var o = document.elementFromPoint(ev.clientX, ev.clientY), t = o && o.closest && o.closest(".nr-it"); if (!t || !box.contains(t)) return; clean(); if (mv.indexOf(t.dataset.id) >= 0) { to = ""; return; }
			var b = t.getBoundingClientRect(); to = t.dataset.id; after = S.look === "cards" ? ev.clientX > b.left + b.width / 2 : ev.clientY > b.top + b.height / 2; t.classList.add(after ? "is-after" : "is-before");
		}
		(function roll() { var d = y < 90 ? -10 : y > innerHeight - 70 ? 10 : 0; if (d) { if (sc) sc.scrollTop += d; else window.scrollBy(0, d); } raf = requestAnimationFrame(roll); })();
		function up(ev) {
			cancelAnimationFrame(raf); h.removeEventListener("pointermove", move); h.removeEventListener("pointerup", up); h.removeEventListener("pointercancel", up); clean(); box.querySelectorAll(".is-drag").forEach(function (x) { x.classList.remove("is-drag"); });
			if (ev.type === "pointerup" && to) setOrder(P.moveIds(view.items.map(function (r) { return r.id; }), mv, to, after));
		}
		h.addEventListener("pointermove", move); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
	});

	$("nr-all").onchange = function () { var on = this.checked; sel = {}; if (on) view.items.forEach(function (r) { sel[r.id] = true; }); paintSel(); };
	$("nr-ed").onclick = function () { inVideo(chosen()); }; $("nr-dl").onclick = function () { download(chosen()); }; $("nr-del").onclick = function () { remove(chosen()); };
	function clear() { F = { q: "", book: "", sec: "", page: "" }; $("nr-q").value = ""; paint(); }
	$("nr-clear").onclick = clear;
	$("nr-q").addEventListener("input", function () { F.q = this.value; paint(); });
	$("nr-book").onchange = function () { F.book = this.value; F.sec = F.page = ""; paint(); }; $("nr-sec").onchange = function () { F.sec = this.value; F.page = ""; paint(); }; $("nr-page").onchange = function () { F.page = this.value; paint(); };
	$("nr-sort").onchange = function () { S.sort = this.value; save(); paint(); }; $("nr-group").onchange = function () { S.group = this.value; save(); paint(); };
	$("nr-mine").onclick = function () {
		var old = P.alive(all).map(function (r) { return r.id; }), was = [S.sort, S.group], ids = view.items.map(function (r) { return r.id; }); S.sort = "mine"; S.group = "none"; save();
		setOrder(ids).then(function () { toast("This is now your order.", function () { S.sort = was[0]; S.group = was[1]; save(); setOrder(old); }); });
	};
	$("nr-room").addEventListener("click", function (e) { if (e.target.id === "nr-prot") A.persist().then(function (ok) { toast(ok ? "The browser will not clear them by itself." : "The browser said no for now. It usually says yes once you use the page often or bookmark it. Download the ones you must not lose.", null, 9000); room(); }); });

	/* ---------- layout ---------- */
	function shape() {
		var w = root.clientWidth, d = S.dash && w >= 760; root.classList.toggle("is-dash", d); root.classList.toggle("is-3", d && w >= 1080); root.classList.toggle("no-f", S.hf); root.classList.toggle("no-p", S.hp);
		root.style.setProperty("--nr-sw", S.sw ? S.sw + "px" : "15em"); root.style.setProperty("--nr-pw", S.pw ? S.pw + "px" : "min(40%, 36em)");
		$("nr-dash").setAttribute("aria-pressed", S.dash ? "true" : "false"); $("nr-dash").hidden = w < 760;
		$("nr-hf").textContent = S.hf ? "Show filters" : "Hide filters"; $("nr-hf").setAttribute("aria-pressed", S.hf); $("nr-hp").textContent = S.hp ? "Show player" : "Hide player"; $("nr-hp").setAttribute("aria-pressed", S.hp);
		$("nr-look").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.v === S.look ? "true" : "false"); });
	}
	$("nr-dash").onclick = function () { S.dash = !S.dash; save(); shape(); askThumbs(); };
	$("nr-hf").onclick = function () { S.hf = !S.hf; save(); shape(); }; $("nr-hp").onclick = function () { S.hp = !S.hp; if (S.hp) v.pause(); save(); shape(); };
	$("nr-look").onclick = function (e) { var b = e.target.closest("button"); if (b) { S.look = b.dataset.v; save(); shape(); paint(); } };
	[["nr-g1", "sw", 1, 170, 420, "nr-side"], ["nr-g2", "pw", -1, 280, 1200, "nr-play"]].forEach(function (x) {
		var g = $(x[0]); function set(w) { S[x[1]] = Math.round(Math.max(x[3], Math.min(x[4], root.clientWidth * 0.6, w))); shape(); }
		g.addEventListener("pointerdown", function (e) { e.preventDefault(); g.setPointerCapture(e.pointerId); var w0 = $(x[5]).offsetWidth, x0 = e.clientX; function mv(ev) { set(w0 + (ev.clientX - x0) * x[2]); } function up() { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); save(); } g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up); });
		g.addEventListener("dblclick", function () { S[x[1]] = 0; shape(); save(); });
		g.addEventListener("keydown", function (e) { var d = e.key === "ArrowLeft" ? -24 : e.key === "ArrowRight" ? 24 : 0; if (!d) return; e.preventDefault(); set($(x[5]).offsetWidth + d * x[2]); save(); });
	});
	if (window.ResizeObserver) new ResizeObserver(shape).observe(root); shape();
	if (window.MESPanel) window.MESPanel.add(root, { bar: $("nr-pbtns"), title: "Recordings", remember: "notes-record", onChange: function () { shape(); askThumbs(); } });

	/* videos cut short by a refresh or a crash first, then what was deleted more than a day ago */
	A.recover().then(function (rs) { if (rs.length) toast((rs.length === 1 ? "A recording was" : rs.length + " recordings were") + " cut short last time. What was filmed is in the list, marked “recovered”.", null, 9000); return A.empty(false); }).catch(function () { /* ignore */ }).then(load);
	window.MESNotesRecDebug = { load: load, play: play, S: S, view: function () { return view; }, cur: function () { return cur; } };
})();
