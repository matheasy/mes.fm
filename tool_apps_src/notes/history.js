/* MES Notes: page versions and the trash (window.NTHistory(api)).
 *  - Versions live in their own IndexedDB "mes-notes-ver" ("mes-notes" stays at version 1: other pages open it too): store meta (k -> {k, id,
 *    t (the page's own time), title, sec, sn, ink, text, star, name, bytes}) and data (k -> the page as deflated JSON). app.js calls
 *    before(old, new) at every save: the copy from before the change is kept at the first change after opening a page, then every 10 minutes
 *    of work, and at once when a lot was removed (MESNotes.bigLoss). MESNotes.thinVersions decides how long they stay.
 *  - They travel in the .mesnotes file too (forFile / addFile), newest first up to 20 MB, so they are on every computer the file is on.
 *  - The trash is part of the library (L.trash, see lib.js); the pages' content stays in "pages" until they are purged after 30 days. */
(function () {
	"use strict";
	window.NTHistory = function (api) {
		var $ = api.$, N = api.N, esc = api.esc, root = api.root, L = api.lib, metas = [], loaded = null, FILE_MAX = 20 * 1048576, ALL_MAX = 250 * 1048576;
		var dbp = null;
		function db() {
			if (!dbp) dbp = new Promise(function (res, rej) {
				var r = indexedDB.open("mes-notes-ver", 1);
				r.onupgradeneeded = function () { r.result.createObjectStore("meta"); r.result.createObjectStore("data"); };
				r.onsuccess = function () { res(r.result); }; r.onerror = function () { dbp = null; rej(r.error); };
			});
			return dbp;
		}
		function tx(mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction(["meta", "data"], mode), out = fn(t.objectStore("meta"), t.objectStore("data")); t.oncomplete = function () { res(out && "result" in out ? out.result : out); }; t.onerror = t.onabort = function () { rej(t.error); }; }); }); }
		function load() { return tx("readonly", function (m) { return m.getAll(); }).then(function (a) { metas = a.sort(function (x, y) { return y.t - x.t; }); return metas; }); }
		function ready() { return loaded || (loaded = load().catch(function () { loaded = null; return []; })); }
		function pump(u8, S) { return new Response(new Blob([u8]).stream().pipeThrough(new S("deflate-raw"))).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
		function pack(p) { var j = JSON.stringify(p, function (k, v) { return k === "_b" ? undefined : v; }); if (!window.CompressionStream) return Promise.resolve(new TextEncoder().encode(j)); return pump(new TextEncoder().encode(j), CompressionStream); }
		function unpack(u8) { return (u8[0] === 123 ? Promise.resolve(u8) : pump(u8, DecompressionStream)).then(function (b) { return JSON.parse(new TextDecoder().decode(b)); }); }
		function of(id) { return metas.filter(function (m) { return m.id === id; }); }
		function drop(keys) { if (!keys.length) return Promise.resolve(); metas = metas.filter(function (m) { return keys.indexOf(m.k) < 0; }); return tx("readwrite", function (m, d) { keys.forEach(function (k) { m.delete(k); d.delete(k); }); return null; }); }
		function put(m, data) { metas = metas.filter(function (x) { return x.k !== m.k; }).concat(m).sort(function (x, y) { return y.t - x.t; }); return tx("readwrite", function (a, b) { a.put(m, m.k); if (data) b.put(data, m.k); return null; }); }

		/* ---------- keeping them ---------- */
		var first = {}, chain = Promise.resolve();
		function empty(p) { return !p.ink.length && !p.blocks.some(function (b) { return b.t !== "text" || N.htmlText(b.html); }); }
		function take(p, o) {
			o = o || {}; p = N.normPage(p, p.id); if (empty(p)) return Promise.resolve(null);
			var pm = N.find(L().pages, p.id) || N.find(L().trash, p.id) || {}, s = N.find(L().secs, pm.sec) || {}, z = N.pageSize(p), k = p.id + "-" + Math.round(p.u);
			chain = chain.then(ready).then(function () {
				var had = N.find(metas.map(function (m) { return { id: m.k, m: m }; }), k);
				if (had) { if (!o.star) return null; had.m.star = 1; if (o.name) had.m.name = o.name; return put(had.m).then(done); }
				return pack(p).then(function (u8) { return put({ k: k, id: p.id, t: Math.round(p.u), title: pm.title || "", sec: pm.sec || "", sn: s.name || pm.sn || "", ink: z.ink, text: z.text, star: o.star ? 1 : 0, name: o.name || "", bytes: u8.length }, u8); }).then(function () {
					var dead = N.thinVersions(of(p.id), Date.now()).filter(function (x) { return x !== k; }), sum = 0;
					metas.forEach(function (m) { sum += m.bytes || 0; if (sum > ALL_MAX && !m.star && dead.indexOf(m.k) < 0) dead.push(m.k); });
					return drop(dead);
				}).then(done);
				function done() { api.tell({ t: "ver" }); paint(); return k; }
			}).catch(function (e) { if (o.star) api.toast("Could not keep this version: " + (e.message || e)); return null; });
			return chain;
		}
		api.history = {
			opened: function (p) { first[p.id] = 1; },
			before: function (old, p) {
				ready().then(function () {
					var last = of(p.id)[0], big = N.bigLoss(N.normPage(old, p.id), p);
					if (last && last.t >= old.u) return; var gap = old.u - (last ? last.t : 0);
					if (big || (first[p.id] && gap > 2 * 6e4) || gap >= N.VER_EVERY) { first[p.id] = 0; take(Object.assign({}, old, { id: p.id })); }
				});
			},
			take: take,
			changed: function () { loaded = null; ready().then(paint); },
			open: open,
			forFile: function () {
				return chain.then(ready).then(function () {
					var want = N.wanted(L()), sum = 0, list = metas.filter(function (m) { return want[m.id]; }).sort(function (a, b) { return b.star - a.star || b.t - a.t; }).filter(function (m) { sum += m.bytes || 0; return sum <= FILE_MAX; });
					if (!list.length) return [];
					return tx("readonly", function (m, d) { var o = []; list.forEach(function (x, i) { d.get(x.k).onsuccess = function (e) { o[i] = e.target.result; }; }); return { result: o }; }).then(function (datas) {
						var out = []; list = list.filter(function (m, i) { if (!datas[i]) return false; out.push({ name: "ver/" + m.k, data: datas[i] }); return true; });
						return [{ name: "versions.json", data: new TextEncoder().encode(JSON.stringify(list)) }].concat(out);
					});
				}).catch(function () { return []; });
			},
			addFile: function (index, get) {
				return ready().then(function () {
					var have = {}, want = N.wanted(L()), ids = {}; metas.forEach(function (m) { have[m.k] = m; });
					var add = (Array.isArray(index) ? index : []).filter(function (m) { return m && /^[\w-]{3,80}$/.test(m.k) && want[m.id] && m.k === m.id + "-" + m.t && (!have[m.k] || (m.star && !have[m.k].star)) && get(m.k); });
					if (!add.length) return;
					add = add.map(function (m) { ids[m.id] = 1; return { k: m.k, id: m.id, t: +m.t, title: String(m.title || "").slice(0, 300), sec: String(m.sec || ""), sn: String(m.sn || "").slice(0, 120), ink: +m.ink || 0, text: +m.text || 0, star: m.star ? 1 : 0, name: String(m.name || "").slice(0, 120), bytes: get(m.k).length }; });
					return tx("readwrite", function (a, b) { add.forEach(function (m) { a.put(m, m.k); b.put(new Uint8Array(get(m.k)), m.k); }); return null; }).then(load).then(function () {
						var dead = []; Object.keys(ids).forEach(function (id) { dead = dead.concat(N.thinVersions(of(id), Date.now())); }); return drop(dead);
					}).then(paint);
				}).catch(function () { /* the notes themselves are in */ });
			}
		};
		function read(k) { return tx("readonly", function (m, d) { return d.get(k); }).then(function (u8) { if (!u8) throw new Error("That version is no longer here."); return unpack(u8); }).then(function (o) { return N.normPage(o, o.id); }); }

		/* ---------- the trash: old pages go after 30 days ---------- */
		function forget(ids) { return Promise.all(ids.map(function (id) { return api.pageDel(id); })).then(ready).then(function () { return drop(metas.filter(function (m) { return ids.indexOf(m.id) >= 0; }).map(function (m) { return m.k; })); }).catch(function () { /* tried again next time */ }); }
		function purge(ids) { var g = N.trashPurge(L(), ids, Date.now()); if (g.length) { api.touchLib(); forget(g); } paint(); return g.length; }
		function sweep() {
			purge(null);
			return Promise.all([api.pagesAll(), api.kvGet("trashfix")]).then(function (r) {
				var all = r[0], lib = L(), want = N.wanted(lib), known = {}, stub = [], add = 0, cut = Date.now() - N.TRASH_DAYS * 864e5;
				lib.trash.forEach(function (t) { known[t.id] = 1; if (t.x && all[t.id]) stub.push(t.id); }); if (stub.length) forget(stub);
				if (r[1]) return;
				/* pages deleted before there was a trash: their content is still here, so they can come back too */
				Object.keys(all).forEach(function (id) {
					var d = lib.tomb[id], p = N.normPage(all[id], id); if (want[id] || known[id] || !(d > cut) || empty(p)) return;
					lib.trash.push(N.trashEntry(lib, { id: id, sec: "", title: (N.pageText(p).split("\n")[0] || "Deleted page").slice(0, 80), lv: 0, o: 1, c: p.u || d, u: p.u || d }, d, "old" + id, "")); add++;
				});
				api.kvPut("trashfix", 1); if (add) { api.touchLib(); paint(); }
			}).catch(function () { /* next time */ });
		}
		setTimeout(sweep, 4000); setInterval(function () { purge(null); }, 6 * 36e5);

		/* ---------- the window ---------- */
		var pop = document.createElement("div"); pop.className = "nt-pop nt-histp"; pop.id = "nt-histp"; pop.hidden = true; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-labelledby", "nt-hh");
		pop.innerHTML = '<div class="nt-pophead"><h2 id="nt-hh">Versions and trash</h2><span><button type="button" class="nt-b" data-max aria-pressed="false">⤢ Fill window</button><button type="button" class="nt-b" data-close aria-label="Close">✕</button></span></div>' +
			'<div class="nt-htabs"><div class="nt-seg" role="tablist"><button type="button" role="tab" data-tab="ver">🕘 Versions</button><button type="button" role="tab" data-tab="trash">🗑 Trash</button></div><div class="nt-seg" id="nt-hscope"><button type="button" data-scope="page">This page</button><button type="button" data-scope="sec">This section</button></div><button type="button" class="nt-b nt-hkeep" id="nt-hkeep">★ Keep a version now</button></div>' +
			'<p class="tu-note" id="nt-hnote"></p><div class="nt-hbody"><div class="nt-hlist" id="nt-hlist"></div><div class="nt-hview"><div class="nt-hacts" id="nt-hacts"></div><div class="nt-hprev" id="nt-hprev"></div></div></div>';
		root.appendChild(pop);
		var st = { tab: "ver", scope: "page", page: "", sec: "", pick: "" }, shown = null;
		pop.querySelector("[data-close]").onclick = close;
		var maxB = pop.querySelector("[data-max]"); maxB.onclick = function () { var on = pop.classList.toggle("nt-pop--max"); maxB.setAttribute("aria-pressed", String(on)); maxB.textContent = on ? "⤡ Smaller" : "⤢ Fill window"; if (shown) preview(shown); };
		pop.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (pop.classList.contains("nt-pop--max")) maxB.click(); else close(); } });
		function close() { pop.hidden = true; shown = null; $("nt-hprev").innerHTML = ""; }
		function open(tab, at) {
			st.tab = tab; st.pick = ""; at = at || {};
			if (at.page) { st.scope = "page"; st.page = at.page; st.sec = (N.find(L().pages, at.page) || {}).sec || api.cur.sec; } else if (at.sec) { st.scope = "sec"; st.sec = at.sec; st.page = api.cur.page; }
			api.openPop("nt-histp"); pop.querySelector("[data-tab=" + tab + "]").focus(); api.flushAll().then(ready).then(paint);
		}
		pop.querySelector(".nt-htabs").addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.dataset.tab) { st.tab = b.dataset.tab; st.pick = ""; if (!st.sec) { st.sec = api.cur.sec; st.page = api.cur.page; } }
			else if (b.dataset.scope) { st.scope = b.dataset.scope; st.pick = ""; }
			else if (b.id === "nt-hkeep") {
				var pg = api.page(); if (!pg) return;
				api.ask({ title: "Keep this version", text: "A name for it (you can leave it empty). Kept versions stay until you delete them.", value: "", ok: "Keep" }).then(function (n) { if (n == null) return; api.flushAll().then(function () { return take(api.page(), { star: 1, name: n.trim().slice(0, 120) }); }).then(function (k) { if (k) api.toast("Version kept."); }); });
				return;
			}
			paint();
		});
		function when(t) { var d = N.dateText(t), a = new Date(t), b = new Date(), same = a.toDateString() === b.toDateString(), y = new Date(b - 864e5).toDateString() === a.toDateString(); return (same ? "Today" : y ? "Yesterday" : d.date) + ", " + d.time; }
		function amount(m) { var a = []; if (m.text) a.push(m.text + " characters"); if (m.ink) a.push(m.ink + (m.ink === 1 ? " pen stroke" : " pen strokes")); return a.join(" · ") || "Pictures only"; }
		function rows() {
			if (st.tab === "trash") return N.trashList(L()).map(function (t) { return { k: "t" + t.id, t: t }; });
			var inSec = {}; L().pages.forEach(function (p) { if (p.sec === st.sec) inSec[p.id] = 1; });
			return metas.filter(function (m) { return st.scope === "page" ? m.id === st.page : inSec[m.id]; }).map(function (m) { return { k: m.k, m: m }; });
		}
		function count() { var n = N.trashList(L()).length, b = $("nt-trashbtn"); if (b) b.innerHTML = "🗑 Trash" + (n ? " (" + n + ")" : ""); return n; }
		function paint() {
			count(); if (pop.hidden) return;
			pop.querySelectorAll("[data-tab]").forEach(function (b) { var on = b.dataset.tab === st.tab; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", String(on)); });
			pop.querySelectorAll("[data-scope]").forEach(function (b) { b.classList.toggle("is-on", b.dataset.scope === st.scope); });
			$("nt-hscope").hidden = $("nt-hkeep").hidden = st.tab !== "ver"; if (st.scope !== "page" || st.page !== api.cur.page) $("nt-hkeep").hidden = true;
			var list = rows(), box = $("nt-hlist"), h = "", pm = N.find(L().pages, st.page), sm = N.find(L().secs, st.sec);
			$("nt-hnote").textContent = st.tab === "trash" ? "Deleted pages stay here for 30 days, then they are removed for good." :
				(st.scope === "page" ? "“" + N.untitled(pm) + "”" : "Section “" + (sm ? sm.name : "") + "”") + ": a version is kept every 10 minutes of work, and when a lot is removed at once.";
			if (!list.length) h = '<p class="tu-note">' + (st.tab === "trash" ? "The trash is empty." : "No earlier versions yet. The first one is kept when you change " + (st.scope === "page" ? "this page." : "a page in this section.")) + "</p>";
			else if (st.tab === "trash") {
				var g = null; h = '<button type="button" class="nt-b nt-hempty" data-empty>🗑 Empty the trash</button>';
				list.forEach(function (r) {
					var t = r.t, nx = t.g || t.id;
					if (nx !== g) { g = nx; var all = list.filter(function (x) { return (x.t.g || x.t.id) === nx; }); if (t.gl) h += '<div class="nt-hgrp"><b>' + esc(t.gl) + "</b> <small>" + all.length + (all.length > 1 ? " pages" : " page") + '</small><button type="button" class="nt-b" data-backg="' + esc(nx) + '">↩ Put all back</button></div>'; }
					h += row(r.k, N.untitled(t), "Deleted " + when(t.del) + " · " + N.daysLeft(t.del, Date.now()) + " days left" + (t.sn ? " · " + t.sn : ""), "");
				});
			} else {
				var day = "";
				list.forEach(function (r) { var m = r.m, d = when(m.t).replace(/, [^,]*$/, ""); if (d !== day) { day = d; h += '<div class="nt-hday">' + esc(d) + "</div>"; }
					h += row(r.k, (m.star ? "★ " : "") + N.dateText(m.t).time + (m.name ? " · " + m.name : ""), (st.scope === "sec" ? N.untitled(N.find(L().pages, m.id) || m) + " · " : "") + amount(m), ""); });
			}
			box.innerHTML = h;
			var cur = list.filter(function (r) { return r.k === st.pick; })[0]; if (!cur && list.length) { cur = list[0]; st.pick = cur.k; var b0 = box.querySelector('[data-k="' + cur.k + '"]'); if (b0) b0.classList.add("is-on"); }
			show(cur);
		}
		function row(k, a, b) { return '<button type="button" class="nt-hrow' + (k === st.pick ? " is-on" : "") + '" data-k="' + esc(k) + '"><b>' + esc(a) + "</b><small>" + esc(b) + "</small></button>"; }
		$("nt-hlist").addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.dataset.k) { st.pick = b.dataset.k; $("nt-hlist").querySelectorAll(".nt-hrow").forEach(function (x) { x.classList.toggle("is-on", x === b); }); show(rows().filter(function (r) { return r.k === st.pick; })[0]); }
			else if (b.dataset.backg) back(N.trashList(L()).filter(function (t) { return (t.g || t.id) === b.dataset.backg; }).map(function (t) { return t.id; }));
			else if (b.hasAttribute("data-empty")) { var n = N.trashList(L()).length; api.ask({ confirm: true, danger: true, title: "Empty the trash?", text: n + (n > 1 ? " pages" : " page") + " and their versions are removed for good, on every computer these notes are on. This can't be undone.", ok: "Remove for good" }).then(function (y) { if (y) purge(N.trashList(L()).map(function (t) { return t.id; })); }); }
		});
		function back(ids) {
			var ps = N.trashRestore(L(), ids, Date.now()); if (!ps.length) return;
			api.touchLib(); st.pick = ""; paint(); api.repaintLib();
			api.toast(ps.length > 1 ? ps.length + " pages put back." : "“" + N.untitled(ps[0]) + "” put back.");
			goTo(ps[0]);
		}
		function goTo(m) { var s = N.find(L().secs, m.sec); if (!s) return; api.cur.book = s.book; api.cur.page = m.id; api.repaintLib(); api.openSec(m.sec).then(function () { if (api.cur.page !== m.id) api.openPage(m.id); }); }
		function show(r) {
			var acts = $("nt-hacts"), prev = $("nt-hprev"); shown = null; if (!r) { acts.innerHTML = ""; prev.innerHTML = ""; return; }
			acts.innerHTML = r.t ? '<button type="button" class="tu-btn tu-btn--primary" data-a="back">↩ Put this page back</button><button type="button" class="tu-btn tu-btn--ghost" data-a="gone">Remove for good</button>' :
				'<button type="button" class="tu-btn tu-btn--primary" data-a="use">↩ Go back to this version</button><button type="button" class="tu-btn tu-btn--ghost" data-a="copy">Open as a new page</button>' + (st.scope === "sec" ? '<button type="button" class="tu-btn tu-btn--ghost" data-a="sec">↩ Whole section as it was then</button>' : "") + '<button type="button" class="tu-btn tu-btn--ghost" data-a="star">' + (r.m.star ? "★ Kept: let it go" : "☆ Keep") + "</button>";
			(r.t ? api.pageGet(r.t.id).then(function (p) { return N.normPage(p || N.emptyPage(r.t.id), r.t.id); }) : read(r.k)).then(function (p) { if (st.pick !== r.k) return; shown = { r: r, p: p }; preview(shown); }).catch(function (e) { prev.innerHTML = '<p class="tu-note">' + esc(e.message || e) + "</p>"; });
		}
		$("nt-hacts").addEventListener("click", function (e) {
			var b = e.target.closest("[data-a]"), a = b && b.dataset.a, r = rows().filter(function (x) { return x.k === st.pick; })[0]; if (!b || !r) return;
			if (a === "back") back([r.t.id]);
			else if (a === "gone") api.ask({ confirm: true, danger: true, title: "Remove this page for good?", text: "“" + N.untitled(r.t) + "” and its versions. This can't be undone.", ok: "Remove for good" }).then(function (y) { if (y) { st.pick = ""; purge([r.t.id]); } });
			else if (a === "star") { r.m.star = r.m.star ? 0 : 1; put(r.m).then(function () { api.tell({ t: "ver" }); api.changed(); paint(); }); }
			else if (a === "use") read(r.k).then(function (p) { return setPage(r.m.id, p); }).then(function () { goTo(N.find(L().pages, r.m.id)); close(); api.toast("This is the version from " + when(r.m.t) + ". What was there before is kept as a version too."); }).catch(function (x) { api.toast(x.message || x); });
			else if (a === "copy") read(r.k).then(function (p) {
				var m = N.find(L().pages, r.m.id), t = Date.now(), n = Object.assign({}, m, { id: N.uid(), title: N.untitled(m) + " (" + when(r.m.t) + ")", o: m.o + 0.5, c: t, u: t }); delete n.ext;
				p.id = n.id; p.u = t; L().pages.push(n); N.reorder(N.pagesOf(L(), n.sec), n.id, N.pagesOf(L(), n.sec).indexOf(n), t); return api.pagePut(p).then(function () { api.touchLib(); goTo(n); close(); });
			}).catch(function (x) { api.toast(x.message || x); });
			else if (a === "sec") wholeSec(r.m.t);
		});
		/* the page's content becomes p; what was there is kept as a version first */
		function setPage(id, p) {
			return api.flushAll().then(function () { return api.pageGet(id); }).then(function (now) {
				return (now ? take(now) : Promise.resolve()).then(function () {
					var t = Date.now(), m = N.find(L().pages, id); p = JSON.parse(JSON.stringify(p)); p.id = id; p.u = Math.max(t, now ? now.u + 1 : 0); if (m) m.u = p.u;
					if (api.page() && api.page().id === id) api.snap();
					return api.pagePut(p).then(function () { api.touchLib(); api.tell({ t: "page", id: id }); return api.pullPage(); });
				});
			});
		}
		/* every page of the section as it was at time t: pages changed since go back to their newest version from before, pages deleted since
		   come back; pages made since stay */
		function wholeSec(t) {
			var sec = st.sec, ps = N.pagesOf(L(), sec), todo = ps.map(function (p) { return { p: p, v: of(p.id).filter(function (m) { return m.t <= t; })[0] }; }).filter(function (x) { return x.v && x.p.u > x.v.t; });
			var gone = L().trash.filter(function (e) { return !e.x && e.sec === sec && e.del > t && e.c <= t; }).map(function (e) { return e.id; });
			api.ask({ confirm: true, title: "Put the section back?", text: todo.length + (todo.length === 1 ? " page goes" : " pages go") + " back to how they were " + when(t) + (gone.length ? ", and " + gone.length + " deleted since " + (gone.length > 1 ? "come" : "comes") + " back" : "") + ". What is there now is kept as versions.", ok: "Put it back" }).then(function (y) {
				if (!y) return;
				todo.reduce(function (pr, x) { return pr.then(function () { return read(x.v.k).then(function (p) { return setPage(x.p.id, p); }); }); }, Promise.resolve()).then(function () {
					if (gone.length) N.trashRestore(L(), gone, Date.now()); api.touchLib(); api.repaintLib(); close(); api.toast("The section is as it was " + when(t) + ".");
				}).catch(function (x) { api.toast(x.message || x); });
			});
		}

		/* ---------- a page drawn to look at ---------- */
		function preview(s) {
			var box = $("nt-hprev"), p = s.p, w = Math.max(200, box.clientWidth - 4); box.innerHTML = ""; box.scrollTop = 0;
			var sh = document.createElement("div"); sh.className = "nt-hsheet"; var pg = document.createElement("div"); pg.className = "nt-hpage"; sh.appendChild(pg); box.appendChild(sh);
			var top = document.createElement("div"); top.className = "nt-htitle"; var mt = s.r.t || N.find(L().pages, s.r.m.id) || s.r.m; top.textContent = N.untitled(s.r.m && s.r.m.title ? s.r.m : mt); pg.appendChild(top);
			var hs = {};
			p.blocks.forEach(function (b) {
				var el = document.createElement("div"); el.className = "nt-blk nt-t-" + b.t; el.innerHTML = api.blockHtml(b); api.placeBlock(el, b); el.querySelectorAll(".nt-bh,.nt-bw,.nt-bc").forEach(function (x) { x.remove(); });
				el.querySelectorAll("[contenteditable]").forEach(function (x) { x.setAttribute("contenteditable", "false"); }); el.querySelectorAll("iframe").forEach(function (x) { var d = document.createElement("div"); d.className = "nt-card"; d.textContent = "▶ " + (b.url || "Video"); x.replaceWith(d); });
				pg.appendChild(el); hs[b.id] = el.offsetHeight;
				if (b.t === "img" || b.t === "video") { var im = el.querySelector("img,video"); if (b.key) api.blobUrl(b.key).then(function (u) { if (u) im.src = u; }); else if (b.src) im.src = b.src; }
				if (b.t === "text") el.querySelectorAll("img[data-key]").forEach(function (im2) { api.blobUrl(im2.getAttribute("data-key")).then(function (u) { if (u) im2.src = u; }); });
				if (b.t === "math") api.typeset(el.querySelector(".nt-math"), b.tex);
			});
			var z = N.bounds(p, hs), W = Math.max(900, z.w + 30), H = Math.max(300, z.h + 40), k = Math.min(1, w / W), q = Math.min(k * Math.min(2, window.devicePixelRatio || 1), Math.sqrt(16e6 / (W * H)), 16000 / H);
			pg.style.width = W + "px"; pg.style.height = H + "px"; pg.style.transform = "scale(" + k + ")"; sh.style.width = W * k + "px"; sh.style.height = H * k + "px";
			var c = document.createElement("canvas"); c.width = Math.round(W * q); c.height = Math.round(H * q); c.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;width:" + W + "px;height:" + H + "px"; pg.appendChild(c);
			var x = c.getContext("2d"); x.setTransform(q, 0, 0, q, 0, 0); var ink = function () { var on = api.picsUnder(pg); x.clearRect(0, 0, W, H); p.ink.forEach(function (i) { if (i.k === "hl") api.strokeOn(x, i, null, null, on); }); p.ink.forEach(function (i) { if (i.k !== "hl") api.strokeOn(x, i, null, null, on); }); };
			ink(); pg.addEventListener("load", ink, true);
		}

		var tb = $("nt-trashbtn"); if (tb) tb.onclick = function () { open("trash"); };
		api.onChange(count); ready().then(count);
	};
})();
