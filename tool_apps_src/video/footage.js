/* MES Video Editor: "Old footage" next to the free music, sounds and pictures: search the public film collections of the Internet Archive, look at
 * a film in place, choose a part, bring only that part in. The parts without a page are in footage-lib.js (MESFoot). app.js calls VE.initFootage(). */
(function () {
	"use strict";
	var VE = window.VE, F = window.MESFoot; if (!VE || !F) return;
	VE.initFootage = function (H) {
		var $ = function (id) { return document.getElementById(id); }, esc = VE.esc, V = VE.V, box = $("vd-ft"), list = $("vd-ft-list"), stat = $("vd-ft-stat"), KEY = "mes-video-editor:footage";
		var S = { q: "", years: "", len: "", color: "", coll: "", all: false }, page = 0, tok = 0, items = {}, recs = {}, D = null, started = false, busy = null;
		var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname), mock = /[?&]mock=1\b/.test(location.search);
		try { var sv = JSON.parse(localStorage.getItem(KEY) || "{}"); Object.keys(S).forEach(function (k) { if (typeof sv[k] === typeof S[k]) S[k] = sv[k]; }); } catch (e) { /* ignore */ }
		function keep() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
		[["years", F.YEARS], ["len", F.LENS], ["color", F.COLORS], ["coll", F.COLLS]].forEach(function (q) {
			var s = $("vd-ft-" + q[0]); s.innerHTML = q[1].map(function (x) { return '<option value="' + esc(x[0]) + '">' + esc(x[1]) + "</option>"; }).join("");
			s.value = S[q[0]]; if (s.selectedIndex < 0) { S[q[0]] = ""; s.value = ""; }
			s.onchange = function () { S[q[0]] = s.value; keep(); search(); };
		});
		$("vd-ft-sug").innerHTML = F.SUGGEST.map(function (x) { return '<option value="' + esc(x) + '">'; }).join("");
		$("vd-ft-all").checked = S.all; $("vd-ft-all").onchange = function () { S.all = this.checked; keep(); search(); };
		function chips() {
			$("vd-ft-chips").innerHTML = F.TOPICS.map(function (t) { return '<button type="button" data-q="' + esc(t[0]) + '" aria-pressed="' + (t[0] === S.q) + '">' + esc(t[1]) + "</button>"; }).join("");
			$("vd-ft-nara").href = "https://catalog.archives.gov/search?q=" + encodeURIComponent(S.q || "film") + "&typeOfMaterials=Moving%20Images";
		}
		$("vd-ft-chips").addEventListener("click", function (e) { var b = e.target.closest("[data-q]"); if (!b) return; S.q = b.getAttribute("data-q"); $("vd-ft-q").value = S.q; keep(); search(); });
		$("vd-ft-form").addEventListener("submit", function (e) { e.preventDefault(); S.q = $("vd-ft-q").value.trim(); keep(); search(); });
		$("vd-ft-more").onclick = function () { search(true); };

		/* ---------- the archive ---------- */
		async function getJson(url, ms) {
			var ac = new AbortController(), t = setTimeout(function () { ac.abort(); }, ms || 30000), r;
			try { r = await fetch(url, { signal: ac.signal, credentials: "omit" }); if (!r.ok) throw F.err("busy", "The archive did not answer (" + r.status + "). Try again in a minute."); return await r.json(); }
			catch (e) { if (e.code === "busy") throw e; throw F.err("net", navigator.onLine === false ? "No internet connection. The old films come from the Internet Archive; everything else in the editor works without it." : ac.signal.aborted ? "The archive is very slow right now. Try again in a few minutes." : "The archive could not be reached. Check the connection and try again."); }
			finally { clearTimeout(t); }
		}
		async function find(o) {
			if (mock) return F.mockSearch(o);
			try {   // now and then the archive's search answers "OK" with only an error in it: ask once more
				var j = await getJson(F.searchUrl(o)); if (j && j.response) return j;
				await new Promise(function (r) { setTimeout(r, 1200); }); j = await getJson(F.searchUrl(o)); if (j && j.response) return j;
				throw F.err("busy", "The archive's search has a hiccup right now. Try again in a minute, or use other words.");
			}
			catch (e) { if (!local || e.code !== "net") throw e; mock = true; return F.mockSearch(o); }   // a local preview without internet
		}
		// the full record (files, lengths), kept for the session
		function record(id) {
			if (!recs[id]) { recs[id] = mock ? Promise.resolve(F.mockRecord(id)) : getJson(F.HOST + "/metadata/" + encodeURIComponent(id)); recs[id].catch(function () { delete recs[id]; }); }
			return recs[id];
		}
		function longest(rec) { return F.films(rec.files).reduce(function (a, f) { return Math.max(a, f.dur); }, 0); }
		// some work on every item, a few at a time
		async function pool(arr, n, fn) { var i = 0; await Promise.all(Array.from({ length: n }, async function () { while (i < arr.length) { var x = arr[i++]; try { await fn(x); } catch (e) { /* that one stays without a length */ } } })); }

		/* ---------- results ---------- */
		function lic(r) { return '<span class="vd-mulic' + (r.ok ? r.credit ? " is-by" : "" : " is-no") + '" title="' + esc(F.rightsText(r)) + '">' + esc(r.name) + "</span>"; }
		function facts(it) { return [it.year || "no year", it.color].filter(Boolean).join(" · "); }
		function card(it) {
			return '<div class="vd-mupic vd-ftc" data-ft="' + esc(it.id) + '"><button type="button" class="vd-ftth" aria-label="Preview ' + esc(it.title) + '"><img loading="lazy" alt="" src="' + esc(mock ? "/video/img/logo.png" : it.thumb) + '"><i aria-hidden="true">&#9654;</i><span class="vd-ftlen"' + (it.dur ? "" : " hidden") + ">" + F.clock(it.dur) + "</span></button>" +
				'<b title="' + esc(it.title) + '">' + esc(it.title) + "</b><small>" + esc(facts(it)) + '</small><small title="' + esc(it.by) + '">' + esc(it.coll) + '</small><span class="vd-murow">' + lic(it.rights) + '<button type="button" class="vd-btn vd-sm vd-ftopen">Preview</button></span></div>';
		}
		async function search(more) {
			var my = ++tok; if (!more) { page = 0; items = {}; closeDetail(); list.innerHTML = ""; }
			started = true; chips(); $("vd-ft-more").hidden = true; stat.textContent = "Searching the archive…";
			var shown = 0, total = 0, pages = 1, looked = 0;
			try {
				do {
					page++; looked++;
					var j = await find(Object.assign({ page: page }, S)); if (my !== tok) return;
					total = j.response.numFound; pages = Math.ceil(total / F.PER);
					var its = (j.response.docs || []).map(F.item).filter(function (it) { return it && !items[it.id] && (S.all || it.rights.ok); });
					if (S.len) {   // the archive cannot filter by length, and many records do not state one: look it up in their file lists
						await pool(its.filter(function (it) { return !it.dur; }), 6, async function (it) { it.dur = longest(await record(it.id)); }); if (my !== tok) return;
						its = its.filter(function (it) { return F.lenOk(it.dur, S.len); });
					}
					its = F.rank(its, S.q);
					its.forEach(function (it) { items[it.id] = it; }); shown += its.length;
					list.insertAdjacentHTML("beforeend", its.map(card).join("")); lengths(its);
				} while (shown < 8 && page < pages && looked < 5);
				var n = Object.keys(items).length;
				stat.textContent = (mock ? "Sample results (no internet search here). " : "") + (n ? S.len ? n + " shown from the first " + Math.min(total, page * F.PER) + " of " + total.toLocaleString() + " films" : n + " of " + total.toLocaleString() + (total === 1 ? " film" : " films") : "Nothing found" + (S.years && S.years !== "any" ? ". Many films have no year in their record: try “Old” or “Any time”." : S.all ? ". Try fewer or other words." : ". Try fewer or other words, or tick the box to see films without a clear licence too."));
				$("vd-ft-more").hidden = page >= pages;
			} catch (e) { if (my !== tok) return; page = Math.max(0, page - 1); stat.textContent = e.message || String(e); $("vd-ft-more").hidden = !Object.keys(items).length; }
		}
		// lengths missing in the search result are looked up only for the cards that come into view
		var io = window.IntersectionObserver ? new IntersectionObserver(function (es) {
			es.forEach(function (e) {
				if (!e.isIntersecting) return; io.unobserve(e.target); var it = items[e.target.getAttribute("data-ft")]; if (!it || it.dur) return;
				record(it.id).then(function (r) { setLen(it, longest(r)); }, function () { /* no length then */ });
			});
		}) : null;
		function cardOf(id) { return list.querySelector('.vd-ftc[data-ft="' + id + '"]'); }
		function lengths(its) { if (io && !mock) its.forEach(function (it) { if (!it.dur) { var c = cardOf(it.id); if (c) io.observe(c); } }); }
		function setLen(it, s) { if (!s) return; it.dur = s; var c = cardOf(it.id), l = c && c.querySelector(".vd-ftlen"); if (l) { l.textContent = F.clock(s); l.hidden = false; } }
		list.addEventListener("click", function (e) { var c = e.target.closest(".vd-ftc"); if (!c || !e.target.closest("button")) return; var id = c.getAttribute("data-ft"); if (D && D.it.id === id) closeDetail(); else open(items[id], c); });

		/* ---------- one film: look, choose the part, add ---------- */
		function closeDetail() { if (!D) return; if (busy) busy.abort(); var d = D; D = null; d.vid.pause(); d.vid.removeAttribute("src"); d.vid.load(); d.el.remove(); var c = cardOf(d.it.id); if (c) c.classList.remove("is-open"); }
		async function open(it, c) {
			closeDetail(); c.classList.add("is-open");
			var el = document.createElement("div"); el.className = "vd-ftd"; el.setAttribute("role", "group"); el.setAttribute("aria-label", it.title);
			el.innerHTML = '<div class="vd-ftdh"><b>' + esc(it.title) + '</b><button type="button" class="vd-btn vd-ico vd-sm" data-x aria-label="Close this film">&#10005;</button></div>' +
				'<video controls playsinline preload="metadata" class="vd-ftv"' + (mock ? "" : ' poster="' + esc(it.thumb) + '"') + "></video>" +
				'<label class="vd-f" data-filmf hidden><span>Film</span><select data-film></select></label>' +
				'<div class="vd-ftbar" data-bar><i class="vd-ftsel" data-sel></i><i class="vd-ftnow" data-now></i><button type="button" role="slider" class="vd-fth" data-h="a" aria-label="Start of the part" aria-valuemin="0"></button><button type="button" role="slider" class="vd-fth is-b" data-h="b" aria-label="End of the part" aria-valuemin="0"></button></div>' +
				'<div class="vd-ftio"><button type="button" class="vd-btn vd-sm" data-seta title="The part starts at the picture you see">Start here</button><input data-ta aria-label="Start time" inputmode="decimal" autocomplete="off"><span>to</span><input data-tb aria-label="End time" inputmode="decimal" autocomplete="off"><button type="button" class="vd-btn vd-sm" data-setb title="The part ends at the picture you see">End here</button></div>' +
				'<div class="vd-ftio"><button type="button" class="vd-btn vd-sm" data-play>&#9654; Play the part</button><span data-len></span></div>' +
				'<label class="vd-f" data-copyf><span>Copy</span><select data-copy></select></label><p class="vd-sub" data-cost>Reading the record…</p>' +
				'<div class="vd-ftio"><button type="button" class="vd-btn vd-primary" data-add disabled title="Put this part on the timeline at the playhead">+ Add this part</button><button type="button" class="vd-btn" data-bin disabled title="Add this part to your media only">Bin only</button></div>' +
				'<div class="vd-ftprog" data-prog hidden><progress max="1" aria-label="Reading the film"></progress><span data-ptext aria-live="polite"></span><button type="button" class="vd-btn vd-sm" data-stop>Cancel</button></div><p class="vd-ftbad" data-err role="alert" hidden></p>' +
				'<div class="vd-ftr" data-rights></div>';
			// under the row its card is in
			var after = c, top = c.offsetTop, n = c.nextElementSibling; while (n && n.classList.contains("vd-ftc") && Math.abs(n.offsetTop - top) < 8) { after = n; n = n.nextElementSibling; }
			after.after(el);
			var q = function (s) { return el.querySelector(s); }, d = D = { it: it, el: el, q: q, vid: q("video"), a: 0, b: 0, dur: 0, film: null, file: null, played: false, tried: {} };
			q("[data-x]").onclick = function () { closeDetail(); var b = c.querySelector("button"); if (b) b.focus(); };
			rights(d, it, ""); wire(d); el.scrollIntoView({ block: "nearest" });
			try {
				var rec = await record(it.id); if (D !== d) return;
				var full = F.item(Object.assign({ identifier: it.id }, rec.metadata)) || it; if (full.title === it.id) full.title = it.title; full.credit = F.credit(full); full.dur = it.dur; d.it = full;
				rights(d, full, F.plain([].concat((rec.metadata || {}).description || "").join(" ")));
				d.films = F.films(rec.files); if (!d.films.length) throw F.err("codec", "The archive has no copy of this film that a browser can play. Its source page may offer other formats.");
				if (d.films.length > 1) {
					var fs = q("[data-film]"); q("[data-filmf]").hidden = false;
					fs.innerHTML = d.films.map(function (f, i) { return '<option value="' + i + '">' + esc(f.name) + (f.dur ? " (" + F.clock(f.dur) + ")" : "") + "</option>"; }).join("");
					fs.onchange = function () { useFilm(d, d.films[+fs.value]); }; if (d.films.length >= 10 && window.MESSelect) window.MESSelect.enhance(fs, { placeholder: "Search films…", noun: "films" });
				}
				useFilm(d, d.films[0]);
			} catch (e) { if (D === d) { q("[data-cost]").textContent = ""; fail(d, e.message || String(e)); } }
		}
		function rights(d, it, about) {
			var r = it.rights, bx = d.q("[data-rights]");
			bx.innerHTML = '<p>' + lic(r) + " " + esc(F.rightsText(r)) + "</p>" + (r.says ? '<p>The record says: “' + esc(r.says.slice(0, 400)) + "”</p>" : "") + (r.url ? '<p><a href="' + esc(r.url) + '" target="_blank" rel="noopener">The licence</a></p>' : "") +
				'<p><a href="' + esc(it.page) + '" target="_blank" rel="noopener">Source page at the archive</a>' + (it.by ? " · " + esc(it.by) : "") + (it.year ? " · " + it.year : "") + "</p>" +
				"<p>What the record says comes from whoever put the film there; nobody guarantees it. Even a government film can contain music, scenes, logos or people that belong to someone else, so take care with those, above all with the sound.</p>" +
				(about ? "<details><summary>About this film</summary><p>" + esc(about.slice(0, 1200)) + (about.length > 1200 ? "…" : "") + "</p></details>" : "") +
				'<label class="vd-ftcr"><span>Credit line</span><textarea rows="3" readonly>' + esc(it.credit) + '</textarea></label><button type="button" class="vd-btn vd-sm" data-ccopy>Copy the credit</button>';
			bx.querySelector("[data-ccopy]").onclick = function () { var ta = bx.querySelector("textarea"); navigator.clipboard.writeText(it.credit).then(function () { H.toast("Credit copied."); }, function () { ta.select(); H.toast("Press Ctrl+C (Cmd+C on a Mac) to copy it."); }); };
		}
		function useFilm(d, film) {
			d.film = film; d.tried = {}; d.dur = film.dur; if (film.dur) setLen(items[d.it.id] || d.it, film.dur);
			var a = Math.min(5, film.dur * 0.1); d.a = Math.round(a * 10) / 10; d.b = Math.min(film.dur || 15, d.a + 10); if (d.b - d.a < 1) { d.a = 0; d.b = film.dur || 10; }
			var cs = d.q("[data-copy]"); cs.innerHTML = film.files.map(function (f, i) { return '<option value="' + i + '">' + (f.w ? f.w + "×" + f.h : "copy " + (i + 1)) + ", whole film " + F.mb(f.size) + "</option>"; }).join("");
			cs.onchange = function () { useFile(d, film.files[+cs.value], true); }; d.q("[data-copyf]").hidden = film.files.length < 2;
			useFile(d, F.pick(film));
		}
		function useFile(d, f, keepTime) {
			var t = keepTime ? d.vid.currentTime : 0; d.file = f; d.q("[data-copy]").value = String(d.film.files.indexOf(f)); fail(d, "");
			var sh = F.shape(f.w, f.h), sq = sh[0] !== f.w; d.vid.style.aspectRatio = f.w ? sh[0] + " / " + sh[1] : ""; d.vid.style.objectFit = sq ? "fill" : "";
			d.vid.src = mock ? F.MOCK_FILE : F.playUrl(d.it.id, f.name); if (t) d.vid.currentTime = t;
			paint(d);
		}
		function fail(d, msg) { var p = d.q("[data-err]"); p.textContent = msg; p.hidden = !msg; }
		function paint(d) {
			var D0 = d.dur || 1, q = d.q, c = F.cost(d.file, d.dur, d.a, d.b), why = F.checkCost(c), len = d.b - d.a, smaller = d.film.files.filter(function (f) { return f.size < d.file.size * 0.75; }).length;
			q("[data-sel]").style.left = d.a / D0 * 100 + "%"; q("[data-sel]").style.right = 100 - d.b / D0 * 100 + "%";
			["a", "b"].forEach(function (k) { var h = q('[data-h="' + k + '"]'), i = q("[data-t" + k + "]"); h.style.left = d[k] / D0 * 100 + "%"; h.setAttribute("aria-valuemax", Math.round(D0)); h.setAttribute("aria-valuenow", d[k].toFixed(1)); h.setAttribute("aria-valuetext", F.clock(d[k], true)); if (document.activeElement !== i) i.value = F.clock(d[k], true); });
			q("[data-len]").textContent = F.clock(len, true) + " long, film " + F.clock(d.dur);
			var cp = q("[data-cost]"); cp.innerHTML = why ? "" : esc("Reads about " + F.mb(c.read) + ", keeps about " + F.mb(c.keep) + (c.read > F.WARN_READ ? ". The archive sends a film from its beginning, so a late part takes longer" + (smaller ? "; the smaller copy is quicker" : "") : "") + ".") + (mock ? "" : ' <a href="' + esc(F.partUrl(d.it.id, d.file.name, d.a, d.b)) + '" target="_blank" rel="noopener" title="Opens the cut film in a new tab: save it there and drop it into the editor">Open just this part at the archive</a>');
			if (why) { cp.textContent = why; } cp.classList.toggle("is-bad", !!why);
			q("[data-add]").disabled = q("[data-bin]").disabled = !!why || !!busy || !(len >= 0.1);
		}
		function setAB(d, k, t) {
			var max = d.dur || Infinity; t = Math.round(t * 10) / 10;
			if (k === "a") { d.a = V.clamp(t, 0, Math.max(0, max - 0.2)); if (d.b < d.a + 0.2) d.b = Math.min(max, d.a + 10); } else { d.b = V.clamp(t, 0.2, max); if (d.a > d.b - 0.2) d.a = Math.max(0, d.b - 10); }
			d.played = false; paint(d);
		}
		function wire(d) {
			var q = d.q, vid = d.vid, bar = q("[data-bar]"), drag = null;
			vid.addEventListener("loadedmetadata", function () { if (!d.dur && isFinite(vid.duration)) { d.dur = vid.duration; d.b = Math.min(d.dur, d.a + 10); } if (d.film) paint(d); });
			vid.addEventListener("timeupdate", function () { if (!d.dur) return; q("[data-now]").style.left = Math.min(100, vid.currentTime / d.dur * 100) + "%"; if (d.played && vid.currentTime >= d.b) { vid.pause(); d.played = false; } });
			vid.addEventListener("pause", function () { q("[data-play]").innerHTML = "&#9654; Play the part"; }); vid.addEventListener("seeking", function () { if (d.played && (vid.currentTime < d.a - 0.5 || vid.currentTime > d.b + 0.5)) d.played = false; });
			vid.addEventListener("error", function () {   // a copy this browser cannot play: try the next one by itself
				if (D !== d || !d.film || !vid.getAttribute("src")) return; d.tried[d.file.name] = 1; var nx = d.film.files.filter(function (f) { return !d.tried[f.name]; })[0];
				if (nx) useFile(d, nx); else fail(d, "This film does not play here right now. The archive may be busy: try again in a minute, or open its source page.");
			});
			vid.addEventListener("play", function () { if (VE.preview && VE.preview.playing) VE.preview.pause(); });
			function play() { if (!vid.paused && d.played) { vid.pause(); return; } vid.currentTime = d.a; d.played = true; q("[data-play]").innerHTML = "&#10074;&#10074; Stop"; var p = vid.play(); if (p) p.catch(function () { d.played = false; q("[data-play]").innerHTML = "&#9654; Play the part"; }); }
			q("[data-play]").onclick = play;
			q("[data-seta]").onclick = function () { setAB(d, "a", vid.currentTime); }; q("[data-setb]").onclick = function () { setAB(d, "b", vid.currentTime); };
			["a", "b"].forEach(function (k) {
				var i = q("[data-t" + k + "]"); i.onchange = function () { var t = F.parseClock(i.value); if (t == null) { H.toast("Type a time like 1:25 or 85.5."); i.value = F.clock(d[k], true); return; } setAB(d, k, t); i.value = F.clock(d[k], true); vid.currentTime = d[k]; };
				var h = q('[data-h="' + k + '"]');
				h.addEventListener("keydown", function (e) { var s = e.shiftKey ? 10 : 1, x = { ArrowLeft: -s, ArrowDown: -s, ArrowRight: s, ArrowUp: s, PageDown: -30, PageUp: 30 }[e.key]; if (x == null) return; e.preventDefault(); e.stopPropagation(); setAB(d, k, d[k] + x); vid.currentTime = d[k]; });
			});
			function at(e) { var r = bar.getBoundingClientRect(); return V.clamp((e.clientX - r.left) / r.width, 0, 1) * d.dur; }
			bar.addEventListener("pointerdown", function (e) {
				if (e.button > 0 || !d.dur) return; var h = e.target.closest("[data-h]"); drag = h ? h.getAttribute("data-h") : "now"; bar.setPointerCapture(e.pointerId); if (h) h.focus(); if (drag === "now") vid.currentTime = at(e); e.preventDefault();
			});
			bar.addEventListener("pointermove", function (e) { if (!drag) return; var t = at(e); if (drag === "now") { vid.currentTime = t; return; } if (drag === "a") t = Math.min(t, d.b - 0.5); else t = Math.max(t, d.a + 0.5); setAB(d, drag, t); vid.currentTime = d[drag]; });
			["pointerup", "pointercancel"].forEach(function (n) { bar.addEventListener(n, function () { drag = null; }); });
			d.el.addEventListener("keydown", function (e) { if (e.key === "Escape") return; e.stopPropagation(); });   // the editor's own keys (space, I, O, arrows) stay out of the film's controls
			q("[data-add]").onclick = function () { add(d, false); }; q("[data-bin]").onclick = function () { add(d, true); }; q("[data-stop]").onclick = function () { if (busy) busy.abort(); };
		}
		async function add(d, binOnly) {
			if (busy) return; var it = d.it, a = d.a, b = d.b, ac = busy = new AbortController(), q = d.q, pr = q("[data-prog]"), bar = pr.querySelector("progress"), tx = q("[data-ptext]"), slow = false, est = F.cost(d.file, d.dur, a, b).read;
			var tl = VE.t; fail(d, ""); pr.hidden = false; bar.removeAttribute("value"); tx.textContent = "Asking the archive…"; paint(d); d.vid.pause();
			try {
				var r = await F.cutPart({ url: mock ? F.MOCK_FILE : F.readUrl(it.id, d.file.name), a: a, b: b, signal: ac.signal, onSlow: function (x) { slow = x; if (x) tx.textContent = "The archive is slow right now, still waiting…"; },
					onProgress: function (p) { var need = p.need || est, left = (need - p.read) / Math.max(1, p.bps); bar.value = Math.min(1, p.read / need); if (!slow) tx.textContent = F.mb(p.read) + " of " + F.mb(need) + (left > 3 && p.read > 2e6 ? ", about " + (left > 90 ? Math.round(left / 60) + " min" : Math.round(left) + " s") + " left" : ""); } });
				bar.removeAttribute("value"); tx.textContent = "Opening it…"; q("[data-stop]").disabled = true;
				var m = (await VE.addFiles([new File([r.blob], F.fileName(it, a, b), { type: "video/mp4" })]))[0];
				if (!m || m.state !== "ready") throw new Error((m && m.status) || "That part could not be opened.");
				m.use = [r.lead, Math.min(m.dur, r.lead + r.len)]; m.attribution = it.credit;   // the file begins at a key frame a little earlier: the clip shows only the chosen part
				var cr = VE.P.credits = VE.P.credits || []; if (!cr.some(function (c) { return c.id === "ia:" + it.id; })) cr.push({ id: "ia:" + it.id, text: it.credit, lic: it.rights.id, k: "film" });
				if (binOnly) VE.commit("Add old footage"); else VE.tl.placeMedia(m, null, null, tl);
				H.credits();
				H.toast("“" + it.title + "” " + (binOnly ? "added to your media" : "added to the timeline") + ". " + (it.rights.ok ? it.rights.credit ? "Its credit is in “Credits for your video description”." : "Its source is in “Credits for your video description”." : "Its record gives no clear licence: check the rights before you publish."), 6000);
			} catch (e) { if (e.code !== "cancel") fail(d, e.message || String(e)); else H.toast("Stopped."); }
			finally { busy = null; pr.hidden = true; q("[data-stop]").disabled = false; if (D === d) paint(d); }
		}

		$("vd-ft-q").value = S.q; chips();
		VE.footage = { search: function (o) { Object.assign(S, o || {}); return search(); }, state: function () { return { S: S, items: items, D: D, mock: mock }; } };   // for testing
		return { show: function (on) { box.hidden = !on; if (on && !started) search(); if (!on && D) D.vid.pause(); } };
	};
})();
