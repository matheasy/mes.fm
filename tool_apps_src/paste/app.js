/* mes.fm/paste (data-mode "edit") and the shared-paste page mes.fm/pb/<id> (data-mode "view"). Rules, encryption and Hive operations: lib.js
   (MESPaste). Server: mes.fm/api/paste.js. Text of a shared paste is only ever shown escaped (highlight.js escapes too), never as HTML or links.
   This browser: localStorage mes-paste:v1 = {o: options, mine: [a record: see "my pastes" below, vid}, mes-paste:draft,
   mes-paste:fz; sessionStorage mes-paste:go hands a text or a paste to edit from the shared page to the editor (never through the address).
   127.0.0.1 / ?mock=1: an in-browser stand-in for the server. ?mock=1 also has a stand-in for Hive and Keychain (nothing is sent).
   Permanent links: the text is on Hive, mes.fm/paste/<number> or /paste/<transaction> shows it (P.parseHive, readHive below). */
(function () {
	"use strict";
	var P = window.MESPaste, T = window.MESText, root = document.getElementById("pb");
	if (!root || !P) return;
	var EDIT = root.dataset.mode === "edit", KEY = "mes-paste:v1", DRAFT = "mes-paste:draft", GO = "mes-paste:go";
	var LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])$/.test(location.hostname), MOCK = LOCAL || /[?&]mock=1\b/.test(location.search), t0 = Date.now();
	function $(id) { return document.getElementById("pb-" + id); }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
	function load(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
	function store(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
	var S = load(KEY) || {}; S.o = S.o || {}; S.mine = Array.isArray(S.mine) ? S.mine : [];
	if (!P.HEX_RE.test(S.vid || "")) S.vid = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join("");
	function save() { store(KEY, S); }
	function fresh() { var o = load(KEY); if (o && Array.isArray(o.mine)) S.mine = o.mine; }        // another tab may have added one
	function own(id) { return S.mine.filter(function (m) { return m.id === id; })[0]; }
	var toastT; function toast(m) { var t = document.querySelector(".pb-toast"); if (!t) { t = document.createElement("div"); t.className = "tu-toast pb-toast"; t.setAttribute("role", "status"); document.body.appendChild(t); } (document.fullscreenElement || document.body).appendChild(t); t.style.zIndex = 2147483600; t.textContent = m; t.classList.add("tu-toast--show"); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove("tu-toast--show"); }, 2600); }
	function say(m, cls, where) { var e = where || $("msg"); e.className = "pb-msg" + (cls ? " is-" + cls : ""); e.textContent = m || ""; e.hidden = !m; return e; }
	function copy(s, done) {
		function old() { var a = document.createElement("textarea"); a.value = s; a.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(a); a.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (e) {} a.remove(); return ok; }
		(navigator.clipboard ? navigator.clipboard.writeText(s).then(function () { return true; }, old) : Promise.resolve(old())).then(function (ok) { toast(ok ? done || "Copied" : "Your browser didn't allow copying: select the text and copy it."); });
	}
	function script(src) { script.c = script.c || {}; return script.c[src] || (script.c[src] = new Promise(function (ok, no) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = function () { delete script.c[src]; no(new Error("A part of the page did not load. Check your connection.")); }; document.head.appendChild(s); })); }
	function download(blob, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000); }
	function shareLink(id, lk) { return MOCK && LOCAL ? location.origin + "/paste-view/?p=" + id + (lk ? "#" + lk : "") : P.link(id, lk); }
	function hiveLink(ref, lk) { return MOCK ? location.origin + "/paste-view" + (LOCAL ? "/" : "") + "?mock=1&h=" + ref + (lk ? "#" + lk : "") : P.hiveLink(ref, lk); }
	/** the address of a record of My pastes */
	function mlink(m) { return m.h ? "https://peakd.com/@" + m.h : m.tx ? hiveLink(m.fv || m.tx, m.lk) : shareLink(m.id, m.lk); }
	function sites(at) { return P.hiveSites(at).map(function (s) { return '<a href="' + esc(s[1]) + '" target="_blank" rel="noopener">' + s[0] + "</a>"; }).join(" · "); }
	function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
	function day(ms) { return new Date(ms).toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }

	/* ---------- the server ---------- */
	function api(body) {
		if (MOCK) return mock(body);
		return fetch("/api/paste", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(function (r) {
			return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error ? j.error.charAt(0).toUpperCase() + j.error.slice(1) + "." : "mes.fm did not answer (" + r.status + "). Try again."); e.status = r.status; e.j = j; throw e; } return j; });
		}, function () { throw new Error("No connection to mes.fm. Your text is still here: try again."); });
	}
	function mock(b) {
		var K = "mes-paste:mock", all = load(K) || {}, now = Date.now(), r = all[b.id];
		function no(st, m, j) { var e = new Error(m); e.status = st; e.j = j || {}; return Promise.reject(e); }
		function put() { return store(K, all); }
		if (/^h(new|get|gone)$/.test(b.act)) return mockForever(b, no);
		if (b.act === "report" && /^h:/.test(b.id)) return Promise.resolve({ ok: true });
		if (r && r.e <= now) { delete all[b.id]; r = null; put(); }
		if (b.act === "new" || b.act === "save") {
			var c = P.clean(b, now); if (c.error) return no(400, c.error.charAt(0).toUpperCase() + c.error.slice(1) + ".");
			if (b.act === "save") { if (!r || r.k !== b.key) return no(404, "This paste does not exist or has ended."); c.rec.c = r.c; c.rec.u = now; c.rec.k = r.k; all[b.id] = c.rec; put(); return Promise.resolve({ ok: true, id: b.id, e: b.e }); }
			var id = "", A = "abcdefghjkmnpqrstuvwxyz23456789"; while (id.length < 8) id += A[Math.floor(Math.random() * 31)];
			c.rec.c = now; c.rec.k = Array.from({ length: 32 }, function () { return "0123456789abcdef"[Math.floor(Math.random() * 16)]; }).join(""); all[id] = c.rec; put();
			return Promise.resolve({ id: id, key: c.rec.k, e: b.e });
		}
		if (b.act === "reported") return Promise.resolve({ pastes: Object.keys(all).filter(function (i) { return all[i].rep; }).map(function (i) { return { id: i, reports: all[i].rep, why: {}, t: all[i].t || "", x: all[i].x || "", private: !!all[i].d, c: all[i].c, e: all[i].e, n: 0, hidden: !!all[i].hid }; }) });
		if (!r) return no(404, "This paste does not exist or has ended.");
		if (b.act === "mod") { if (b.do === "del") delete all[b.id]; else if (b.do === "ok") { r.rep = 0; r.hid = 0; } else r.hid = 1; put(); return Promise.resolve({ ok: true }); }
		if (b.act === "del") { delete all[b.id]; put(); return Promise.resolve({ ok: true }); }
		if (b.act === "report") { r.rep = (r.rep || 0) + 1; put(); return Promise.resolve({ ok: true }); }
		var mine = b.key === r.k; if (r.d && !mine && r.kc !== b.kc) return no(403, "This is a private paste.", { needKey: true });
		var p = Object.assign({ id: b.id }, r); delete p.k;
		if (r.b && !mine) { if (!b.open) return Promise.resolve({ burn: true, private: !!r.d, pass: !!r.s, e: r.e }); delete all[b.id]; put(); return Promise.resolve({ p: p, burnt: true }); }
		return Promise.resolve({ p: Object.assign(p, { mine: mine, views: 0 }) });
	}

	/* ---------- permanent links on Hive ---------- */
	/** asks again while Hive or the numbering is not ready (425) */
	function patient(body, tries) { return api(body).catch(function (e) { if (e.status !== 425 || tries <= 1) throw e; return wait(2000).then(function () { return patient(body, tries - 1); }); }); }
	function getTx(id) { return window.MESHive.call("condenser_api.get_transaction", [id]); }
	/** a transaction -> {head, entry}; the text still has to be unpacked */
	function readHive(trx) {
		return getTx(trx).then(function (tx) {
			var head = P.hiveHead(tx); if (!head) throw new Error("There is no permanent paste in that Hive transaction.");
			return Promise.all(head.p.map(getTx)).then(function (more) { return { head: head, entry: P.hiveEntry(head, more.concat(tx)) }; });
		});
	}
	/* ?mock=1: a pretend account, wallet and chain in localStorage */
	function mockHive() {
		var H = window.MESHive, K = "mes-paste:mockchain"; if (!/[?&]mock=1\b/.test(location.search) || !H || H.__mock) return; H.__mock = 1;
		var chain = function () { return load(K) || []; };
		H.user = function () { return { name: "test-account" }; }; H.logout = function () {}; H.memoOk = function () { return true; };
		H.call = function (m, p) {
			var c = chain();
			if (/get_transaction$/.test(m)) { var t = c.filter(function (x) { return x.transaction_id === p[0]; })[0]; return t ? Promise.resolve(t) : Promise.reject(new Error("Unknown Transaction")); }
			if (/get_account_history$/.test(m)) { var i = 0, out = []; c.forEach(function (t) { t.operations.forEach(function (o) { out.push([i++, { op: o, trx_id: t.transaction_id, block: t.block_num, timestamp: new Date(t.at).toISOString().slice(0, 19) }]); }); }); return Promise.resolve(out); }
			return Promise.reject(new Error("Not in the stand-in: " + m));
		};
		H.keychain = function () { return Promise.resolve({
			requestBroadcast: function (u, ops, k, cb) { var c = chain(), id = Array.from(crypto.getRandomValues(new Uint8Array(20)), function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join(""); c.push({ transaction_id: id, block_num: c.length + 1, at: Date.now(), operations: ops }); store(K, c); setTimeout(function () { cb({ success: true, result: { id: id } }); }, 50); },
			requestEncodeMessage: function (a, b, m, k, cb) { cb({ success: true, result: "#mock" + m.slice(1) }); }, requestVerifyKey: function (a, m, k, cb) { cb({ success: true, result: "#" + m.slice(5) }); }
		}); };
	}
	function mockForever(b, no) {
		var K = "mes-paste:mockforever", all = load(K) || [], n = P.NUM_RE.test(b.id) ? +b.id : all.map(function (r) { return r.trx; }).indexOf(b.id || b.trx) + 1, r = all[n - 1], tx = b.trx && (load("mes-paste:mockchain") || []).filter(function (t) { return t.transaction_id === b.trx; })[0];
		if (b.act === "hnew" && !r) { var h = P.hiveHead(tx); if (!h) return no(400, "That Hive transaction holds no permanent paste."); r = { trx: b.trx, a: h.a, s: h.s, k: h.h.e === 3 ? 1 : 0, c: Date.now() }; n = all.push(r); store(K, all); }
		if (!r) return no(404, "There is no permanent paste with this address.");
		if (b.act === "hgone") { if (!P.hiveGone(tx, r.a, r.s)) return no(403, "Only the Hive account that saved it can take it down."); r.hid = 1; store(K, all); return Promise.resolve({ ok: true }); }
		return r.hid ? no(410, "The person who saved this paste took it down.") : Promise.resolve({ n: n, trx: r.trx, a: r.a, k: r.k, c: r.c });
	}

	/* ---------- lines with numbers and colours ---------- */
	var box = $("lines"), inner = box.parentNode, raw = [], shown = [], COLOUR_MAX = 300000;
	function lineEl(h) { var d = document.createElement("div"); d.className = "pb-l"; d.innerHTML = h || "<br>"; return d; }
	function draw(html) {
		var d = P.lineDiff(shown, html);
		if (d.newTo - d.from > 2500 || !shown.length) box.innerHTML = html.map(function (h) { return '<div class="pb-l">' + (h || "<br>") + "</div>"; }).join("");
		else {
			for (var i = d.oldTo - 1; i >= d.from; i--) box.removeChild(box.children[i]);
			var f = document.createDocumentFragment(); for (i = d.from; i < d.newTo; i++) f.appendChild(lineEl(html[i]));
			box.insertBefore(f, box.children[d.from] || null);
		}
		shown = html; inner.style.setProperty("--pb-d", String(Math.max(2, String(html.length).length)));
	}
	function plain(text) { var n = text.split("\n"), d = P.lineDiff(raw, n); draw(shown.slice(0, d.from).concat(n.slice(d.from, d.newTo).map(T.escapeHtml), shown.slice(d.oldTo))); raw = n; }
	function hl() { return script("/paste/js/hljs.js?v=1").then(function () { return window.hljs; }); }
	var gen = 0;
	/** colours the text; with lang "auto" also works out the language and reports it */
	function colour(text, lang, found) {
		var my = ++gen;
		if (!text.trim() || text.length > COLOUR_MAX || lang === "text") { if (raw.length) draw(raw.map(T.escapeHtml)); if (found) found(lang === "auto" ? "text" : lang); return Promise.resolve(); }
		return hl().then(function (H) {
			if (my !== gen) return;
			if (lang === "auto") { lang = guess(H, text); if (found) found(lang); }
			var html = lang === "text" ? T.escapeHtml(text) : H.highlight(text, { language: lang, ignoreIllegals: true }).value;
			if (my === gen) draw(T.splitHtmlLines(html));
		}, function () { if (found) found(lang === "auto" ? "text" : lang); });
	}
	function guess(H, text) {
		var head = text.slice(0, 6000), k = T.info("", text);
		if (k.lang && P.okLang(k.lang)) return k.lang;
		if (P.isProse(head)) return "text";
		var r = H.highlightAuto(head, ["bash", "c", "cpp", "csharp", "css", "diff", "go", "ini", "java", "javascript", "json", "kotlin", "lua", "php", "python", "ruby", "rust", "sql", "swift", "typescript", "xml", "yaml", "powershell", "dockerfile"]);
		return r.language && r.relevance >= 7 ? r.language : "text";
	}
	function wrap(on) { inner.classList.toggle("is-nowrap", !on); $("wrap").setAttribute("aria-pressed", String(on)); }
	wrap(S.o.wrap !== 0); $("wrap").onclick = function () { S.o.wrap = this.getAttribute("aria-pressed") === "true" ? 0 : 1; save(); wrap(!!S.o.wrap); };
	if (window.MESTextSize) MESTextSize.add({ key: "mes-paste:fz", into: $("tsz"), label: "Size of the paste text", apply: function (z) { inner.style.setProperty("--pb-z", z); } });
	if (window.MESPanel) MESPanel.add($("work"), { bar: $("fillbar"), title: "Paste", remember: EDIT ? "paste" : "paste-view" });

	/* ---------- files: text, PDF, Word ---------- */
	function rendered(doc) {
		var el = document.createElement("div"), h = doc.t ? "<h1>" + esc(doc.t) + "</h1>" : "";
		if (doc.l === "markdown") return Promise.all([script("https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js"), script("https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.1.6/purify.min.js")]).then(function () { el.innerHTML = h + window.MESAIRich.render(doc.x, true, esc); return el; });
		el.innerHTML = h + (doc.l === "text" && P.isProse(doc.x) ? doc.x.split(/\n{2,}/).map(function (p) { return "<p>" + p.split("\n").map(esc).join("<br>") + "</p>"; }).join("") : "<pre><code>" + esc(doc.x) + "</code></pre>");
		return Promise.resolve(el);
	}
	function made(f, kind) {   // the exporter is shared with MES AI and signs its files so: put this page's name in
		return f.arrayBuffer().then(function (a) {
			var u = new Uint8Array(a);
			if (kind === "pdf") return window.PDFLib.PDFDocument.load(u).then(function (d) { d.setCreator("MES Paste, mes.fm/paste"); d.setProducer("MES Paste (pdf-lib)"); return d.save(); });
			var fs = window.MESImg.zipRead(u); fs = Array.isArray(fs) ? fs : Object.keys(fs).map(function (n) { return { name: n, data: fs[n] }; });
			return window.MESImg.zipStore(fs.map(function (e) { return e.name !== "docProps/core.xml" ? e : { name: e.name, data: new TextEncoder().encode(new TextDecoder().decode(e.data).replace("<dc:creator>MES AI<", "<dc:creator>MES Paste<")) }; }));
		}).then(function (u) { return new Blob([u], { type: f.type }); }).catch(function () { return f; });
	}
	function exportAs(kind, doc) {
		if (!doc.x.trim()) { toast("There is no text yet."); return Promise.resolve(); }
		if (kind === "txt" || kind === "src") { download(new Blob([doc.x], { type: "text/plain;charset=utf-8" }), P.fileName(doc.t, doc.l, kind === "txt" ? "txt" : "")); return Promise.resolve(); }
		toast(kind === "pdf" ? "Making the PDF…" : "Making the Word file…");
		var R = window.MESAIRich, name = P.title(doc.t) || "Paste", off;
		return rendered(doc).then(function (el) {
			off = document.createElement("div"); off.style.cssText = "position:absolute;left:-9999px;top:0;width:700px"; off.appendChild(el); document.body.appendChild(off);
			return R.typeset(el).then(function () { return kind === "docx" ? R.docx(el, name) : R.pdfVec(el, name).catch(function () { return R.pdf(el, name); }); });
		}).then(function (f) { return made(f, kind); }).then(function (b) { download(b, P.fileName(doc.t, doc.l, kind)); toast("Saved"); })
			.catch(function (e) { say("The file could not be made: " + e.message, "err"); }).then(function () { if (off) off.remove(); });
	}
	function wireDownloads(get) { root.addEventListener("click", function (e) { var b = e.target.closest("[data-dl]"); if (!b || b.disabled) return; b.disabled = true; exportAs(b.dataset.dl, get()).then(function () { b.disabled = false; }); }); }
	function srcButton(l) { var b = $("dlsrc"); b.hidden = l === "text"; b.textContent = "." + P.langExt(l) + " file"; }

	if (EDIT) editor(); else viewer();

	/* ================================================================== the editor */
	function editor() {
		var ta = $("text"), D = { t: "", x: "", l: "auto", real: "text", dirty: false, name: "" }, E = null, cloud = null, timer = 0, dt = 0, prev = false;
		var sel = $("lang"); sel.innerHTML = '<option value="auto">Find the language</option>' + P.LANGS.map(function (l) { return '<option value="' + l[0] + '" data-search="' + esc(l[3] + " " + l[2]) + '">' + esc(l[1]) + "</option>"; }).join("");
		if (window.MESSelect) MESSelect.enhance(sel, { placeholder: "Search languages…", noun: "languages" });
		function doc() { return { t: P.title($("title").value), x: P.text(ta.value), l: D.l === "auto" ? D.real : D.l }; }
		function stat() { var s = P.stats(ta.value); $("pastebtn").hidden = !!s.chars || !(navigator.clipboard && navigator.clipboard.readText); $("start").hidden = !!s.chars || !!S.mine.length; $("stat").textContent = s.chars ? s.lines.toLocaleString() + (s.lines === 1 ? " line · " : " lines · ") + s.words.toLocaleString() + " words · " + P.kb(s.bytes) + (s.bytes > P.MAX_TEXT ? " (" + P.kb(P.MAX_TEXT) + " at most for a link)" : "") + (D.l === "auto" && D.real !== "text" ? " · " + P.langName(D.real) : "") + (s.chars > COLOUR_MAX && (D.l === "auto" ? D.real : D.l) !== "text" ? " · too long for colours" : "") : "Empty"; }
		function found(l) { D.real = l; var r = D.l === "auto" ? l : D.l; srcButton(r); $("prev").hidden = r !== "markdown"; if (r !== "markdown" && prev) preview(false); stat(); }
		function recolour(wait) { clearTimeout(timer); timer = setTimeout(function () { colour(ta.value, D.l, found); }, wait); }
		function changed() {
			if (/\r/.test(ta.value)) ta.value = ta.value.replace(/\r\n?/g, "\n");
			plain(ta.value); recolour(ta.value.length > 60000 ? 700 : 160); touched();
		}
		function touched() {
			D.dirty = true; if (cloud) cloud.changed(D);
			clearTimeout(dt); $("draft").textContent = ""; dt = setTimeout(function () { stat(); var ok = ta.value ? store(DRAFT, { t: $("title").value, x: ta.value, l: D.l, e: E ? E.id : "" }) : store(DRAFT, null); $("draft").textContent = ta.value ? (ok ? "Draft kept in this browser" : "Too big to keep as a draft") : ""; }, 500);
		}
		function setDoc(t, x, l) {
			D = { t: t, x: x, l: l || "auto", real: l && l !== "auto" ? l : "text", dirty: !!x, name: "" };
			$("title").value = t; ta.value = x; sel.value = D.l; if (prev) preview(false);
			raw = []; shown = []; plain(x); colour(x, D.l, found); if (D.l !== "auto") found(D.l); stat(); $("code").scrollTop = 0; $("done").hidden = true; say("");
			return D;
		}
		ta.addEventListener("input", changed); $("title").addEventListener("input", touched);
		sel.addEventListener("change", function () { D.l = sel.value; found(D.l === "auto" ? D.real : D.l); colour(ta.value, D.l, found); touched(); });
		// Tab indents; Escape then Tab leaves the box (keyboard users are not trapped)
		var leave = false;
		ta.addEventListener("keydown", function (e) {
			if (e.key === "Escape") { leave = true; return; }
			if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) { if (e.key !== "Shift") leave = false; return; }
			if (leave) { leave = false; return; }
			e.preventDefault();
			var a = ta.selectionStart, b = ta.selectionEnd, v = ta.value, unit = /^\t/m.test(v) ? "\t" : "  ";
			if (a === b && !e.shiftKey) { document.execCommand("insertText", false, unit); return; }
			var from = v.lastIndexOf("\n", a - 1) + 1, to = v.indexOf("\n", b > a && v[b - 1] === "\n" ? b - 1 : b); if (to < 0) to = v.length;
			var out = v.slice(from, to).split("\n").map(function (l) { return e.shiftKey ? l.replace(/^(\t| {1,2})/, "") : l ? unit + l : l; }).join("\n");
			ta.setSelectionRange(from, to); document.execCommand("insertText", false, out); ta.setSelectionRange(a === b ? Math.max(from, a - (v.slice(from, to).length - out.length)) : from, a === b ? Math.max(from, a - (v.slice(from, to).length - out.length)) : from + out.length);
		});
		document.addEventListener("keydown", function (e) {
			if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
			if (e.key === "Enter" && $("work").contains(e.target)) { e.preventDefault(); make(); }
			else if (e.key.toLowerCase() === "s" && !e.shiftKey) { e.preventDefault(); if (!(cloud && cloud.save(D))) exportAs("txt", doc()); }
		});

		/* ----- open, drop, new ----- */
		function openBytes(u8, name) { var r = T.decode(u8), l = P.langOf(name); setE(null); setDoc(l === "text" || !l || /\.(txt|log)$/i.test(name) ? name.replace(/\.(txt|log)$/i, "") : name, P.text(r.text), l || "auto"); D.name = name; return D; }
		function openFile(f) {
			if (!f) return; if (f.size > 5e6) { say("That file is over 5 MB. A paste can be " + P.kb(P.MAX_TEXT) + ".", "err"); return; }
			f.arrayBuffer().then(function (a) { var u = new Uint8Array(a); if (Array.prototype.some.call(u.subarray(0, 4000), function (x, i) { return x === 0 && u[i ^ 1] === 0; })) { say("That is not a text file.", "err"); return; } if (sure()) { openBytes(u, f.name); touched(); } });
		}
		function sure() { return !ta.value.trim() || !D.dirty || D.kept || confirm("Replace the text that is here now?"); }
		$("open").onclick = function () { $("file").value = ""; $("file").click(); }; $("file").onchange = function () { openFile(this.files[0]); };
		$("pastebtn").onclick = function () { navigator.clipboard.readText().then(function (t) { if (!t) { toast("The clipboard is empty."); return; } setE(null); setDoc($("title").value, P.text(t), "auto"); touched(); paintMine(); }, function () { ta.focus(); toast("Your browser didn’t allow it: press and hold in the box, then Paste."); }); };
		/* Ctrl+V anywhere on the page lands in the box */
		document.addEventListener("paste", function (e) { var a = e.target; if (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable || !e.clipboardData) return; var t = e.clipboardData.getData("text/plain"), f = e.clipboardData.files[0]; if (!t && f) { e.preventDefault(); openFile(f); return; } if (!t) return; e.preventDefault(); ta.focus(); document.execCommand("insertText", false, t); $("work").scrollIntoView({ block: "nearest" }); });
		$("clear").onclick = function () { if (!sure()) return; setE(null); setDoc("", "", "auto"); D.dirty = false; store(DRAFT, null); $("draft").textContent = ""; ta.focus(); };
		var depth = 0;
		root.addEventListener("dragenter", function (e) { if (Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) { depth++; root.classList.add("is-drag"); } });
		root.addEventListener("dragleave", function () { depth = Math.max(0, depth - 1); if (!depth) root.classList.remove("is-drag"); });
		root.addEventListener("dragover", function (e) { if (root.classList.contains("is-drag")) e.preventDefault(); });
		root.addEventListener("drop", function (e) { depth = 0; root.classList.remove("is-drag"); if (e.dataTransfer.files.length) { e.preventDefault(); openFile(e.dataTransfer.files[0]); } });

		/* ----- Markdown preview: your own text, cleaned ----- */
		function preview(on) {
			prev = on; $("prev").setAttribute("aria-pressed", String(on)); $("prevbox").hidden = !on; $("code").hidden = on;
			if (on) rendered({ t: "", x: ta.value, l: "markdown" }).then(function (el) { var b = $("prevbox"); b.innerHTML = ""; b.appendChild(el); window.MESAIRich.typeset(el); }, function (e) { $("prevbox").textContent = e.message; });
		}
		$("prev").onclick = function () { preview(!prev); };

		/* ----- share options ----- */
		var priv = S.o.priv === 1;
		function setPriv(on) {
			priv = on; $("vopen").setAttribute("aria-pressed", String(!on)); $("vpriv").setAttribute("aria-pressed", String(on)); $("passw").hidden = !on;
			$("visnote").textContent = on ? "Encrypted in your browser. Only people with the whole link can read it, and mes.fm can't." : "Not listed anywhere, but anyone who has the link can read it.";
		}
		$("vopen").onclick = function () { setPriv(false); S.o.priv = 0; save(); }; $("vpriv").onclick = function () { setPriv(true); S.o.priv = 1; save(); }; setPriv(priv);
		function expiries() { var keep = E ? '<option value="keep">as now (' + esc(P.left(E.e - Date.now())) + ")</option>" : "", cur = E ? "keep" : (P.EXPIRY.some(function (x) { return x[0] === S.o.exp; }) ? S.o.exp : "1mo"); $("exp").innerHTML = keep + P.EXPIRY.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + "</option>"; }).join("") + (E ? "" : '<option value="hive">Never (kept on Hive)…</option>'); $("exp").value = cur; }
		$("exp").onchange = function () { if (this.value === "hive") { expiries(); if ($("hive").hidden) $("hivebtn").click(); else $("hive").scrollIntoView({ block: "nearest", behavior: "smooth" }); return; } if (this.value !== "keep") { S.o.exp = this.value; save(); } };
		function setE(e) {
			E = e; expiries(); $("go").textContent = e ? "Save the changes" : "Make the link"; $("editing").hidden = !e; $("burn").checked = !!(e && e.b);
			if (e) { setPriv(!!e.lk); $("editing").innerHTML = "<span>You are editing <b>" + esc(e.t || "Untitled") + '</b>. Its link stays the same.</span> <button type="button" class="pb-lk">Make a new paste instead</button>'; $("editing").querySelector("button").onclick = function () { setE(null); touched(); }; }
		}
		setE(null);
		var busy = false;
		function make(sureOpen) {
			if (busy) return; var d = doc();
			if (!d.x.trim()) { say("Type or paste some text first.", "err"); ta.focus(); return; }
			if (P.bytes(d.x) > P.MAX_TEXT) { say("That is " + P.kb(P.bytes(d.x)) + ". A paste can be " + P.kb(P.MAX_TEXT) + " at most: save it to your cloud instead.", "err"); return; }
			if (!priv && !sureOpen) {
				var sec = P.secrets(d.x);
				if (sec.length) {
					var m = say("This looks like it holds " + sec.join(" and ") + ". Anyone who gets the link could read it. ", "err"), a = document.createElement("div");
					a.innerHTML = '<button type="button" class="tu-btn tu-btn--primary">Make it private</button><button type="button" class="tu-btn">Share it anyway</button>'; m.appendChild(a);
					a.children[0].onclick = function () { setPriv(true); make(); }; a.children[1].onclick = function () { make(true); }; a.children[0].focus(); return;
				}
			}
			var now = Date.now(), ex = $("exp").value, e = ex === "keep" ? E.e : now + P.EXPIRY.filter(function (x) { return x[0] === ex; })[0][2] * 1000, burn = $("burn").checked, lk = priv ? (E && E.lk) || P.newLinkKey() : "", pass = priv ? $("pass").value : "", was = E;
			busy = true; $("go").disabled = true; $("done").hidden = true; say(priv ? "Encrypting…" : "Saving…");
			(priv ? P.encrypt(d, { lk: lk, pass: pass }) : Promise.resolve({ x: d.x, t: d.t, l: d.l })).then(function (b) {
				b.e = e; b.b = burn; if (was) { b.act = "save"; b.id = was.id; b.key = was.key; } else { b.act = "new"; b.tm = Date.now() - t0; b.hp = $("hp").value; }
				return api(b);
			}).then(function (r) {
				if (!r.id) throw new Error("It was not saved. Try again.");
				fresh(); var rec = { id: r.id, key: was ? was.key : r.key, lk: lk, t: d.t, l: d.l, c: was ? was.c : now, e: e, b: burn ? 1 : 0, p: pass ? 1 : 0, s: pass || burn ? "" : P.snip(d.x), n: P.bytes(d.x) }, o0 = was && own(was.id) || {}; if (o0.pin) rec.pin = 1; if (o0.g) rec.g = o0.g; else if (!was && folder && folder !== "*pin") rec.g = folder;
				S.mine = [rec].concat(S.mine.filter(function (m) { return m.id !== r.id; })); save(); paintMine();
				D.dirty = false; D.kept = true; if (was) setE(rec);
				say(""); $("done").hidden = false; $("donet").textContent = was ? "Changes saved. The link" + (was.lk === lk ? " is the same" : " is new, because you changed who can read it") : "Your link is ready"; $("link").value = shareLink(r.id, lk); $("openlink").href = burn ? "#" : $("link").value; $("openlink").hidden = burn; $("sharelink").hidden = !navigator.share;
				$("donenote").textContent = (burn ? "The first person to open it deletes it, so don't try it yourself. " : "") + (pass ? "Send the password separately. " : "") + "It ends " + day(e) + ". You can edit or delete it under My pastes.";
				$("pass").value = ""; $("link").focus(); $("link").select(); $("done").scrollIntoView({ block: "nearest" });
				if (navigator.clipboard && document.hasFocus()) navigator.clipboard.writeText($("link").value).then(function () { $("donet").textContent += " (copied)"; }, function () {});
			}).catch(function (er) { say(er.message, "err"); }).then(function () { busy = false; $("go").disabled = false; });
		}
		$("go").onclick = function () { make(); };
		$("copylink").onclick = function () { copy($("link").value, "Link copied"); };
		$("sharelink").onclick = function () { navigator.share({ url: $("link").value, title: "A paste on mes.fm" }).catch(function () {}); };
		$("link").onfocus = function () { this.select(); };
		wireDownloads(doc);

		/* ----- my pastes: tiles or a list, folders, pins (all of it only in this browser). A record of S.mine is
		   - a link of yours {id, key, lk, t, l, c, e, b, p}   - a Hive post {h, t, l, c}
		   - a permanent link on Hive {id: "hv-<transaction>", tx, fv: its number (0 = not yet), lk, a: account}, no key, f: 1 = someone else's
		   - a text kept here without a link {id: "keep-…", loc: 1}, its text in localStorage mes-paste:k:<id>
		   - someone else's paste you kept from its page {id, lk, f: 1}, no key
		   and any of them can have g = folder, pin = 1, s = first lines for the tile, n = bytes. ----- */
		var folder = "", picking = false, picked = {}, moreId = "", KEEP = "mes-paste:k:";
		function rid(m) { return m.h || m.id; }
		function rec(id) { return S.mine.filter(function (m) { return rid(m) === id; })[0]; }
		function folderOpts(cur) { return '<option value="">No folder</option>' + P.folders(S.mine).map(function (g) { return '<option' + (g[0] === cur ? " selected" : "") + ">" + esc(g[0]) + "</option>"; }).join("") + '<option value="+">New folder…</option>'; }
		function ask4(cur) { var n = prompt("Name of the folder:", cur || ""); return n == null ? null : P.folderName(n); }
		function act(m, a, label, main) { return '<button type="button" class="tu-chip' + (main ? " pb-chip--main" : "") + '" data-m="' + a + '">' + label + "</button>"; }
		function tile(m, now) {
			var id = rid(m), on = !!picked[id], left = m.e ? P.left(m.e - now) : "", kind = m.h ? "Hive post, on your blog" : m.tx ? "♾️ Permanent" + (m.fv ? " no. " + m.fv : "") + (m.lk ? " · 🔗 link only" : " · public") + (m.f ? " · someone else’s" : "") : m.loc ? "Kept here, no link" : m.f ? "Someone else’s" : m.lk ? "🔒 Private" + (m.p ? " + password" : "") : "Link";
			var first = m.h ? '<a class="tu-chip" href="https://peakd.com/@' + esc(m.h) + '" target="_blank" rel="noopener">Open</a>' : m.loc ? act(m, "load", "Open", 1) + act(m, "copyx", "Copy text") : act(m, "copy", "Copy link", 1) + (m.f || m.tx ? '<a class="tu-chip" href="' + esc(mlink(m)) + '" target="_blank" rel="noopener">Open</a>' : act(m, "edit", "Edit"));
			var more = moreId === id;
			return '<li class="pb-tile' + (m.pin ? " is-pin" : "") + (on ? " is-on" : "") + '" data-id="' + esc(id) + '" draggable="' + !picking + '" style="--th:' + P.hue(m.l || "text") + '">'
				+ (picking ? '<label class="pb-tick"><input type="checkbox" data-m="tick"' + (on ? " checked" : "") + ' aria-label="Choose ' + esc(m.t || "Untitled") + '"></label>' : '<button type="button" class="pb-pin" data-m="pin" aria-pressed="' + !!m.pin + '" title="' + (m.pin ? "Unpin" : "Keep at the front") + '" aria-label="' + (m.pin ? "Unpin " : "Keep at the front: ") + esc(m.t || "Untitled") + '">' + (m.pin ? "★" : "☆") + "</button>")
				+ '<div class="pb-snip" data-m="peek" data-l="' + esc(m.l || "text") + '">' + (m.s ? esc(m.s) : '<i>' + (m.p ? "Locked with a password" : m.b ? "Deleted after the first reader" : "No preview") + "</i>") + "</div>"
				+ '<div class="pb-n"><b>' + esc(m.t || "Untitled") + '</b><small><span class="pb-tag">' + esc(P.langName(m.l)) + "</span> " + kind + (m.b ? " · read once" : "") + (left ? " · ends in " + esc(left) : "") + (m.n ? " · " + P.kb(m.n) : "") + (m.g ? ' · <button type="button" class="pb-lk" data-m="folder">📁 ' + esc(m.g) + "</button>" : "") + "</small>"
				+ (m.e && m.c ? '<i class="pb-life" title="Time left"><i style="width:' + Math.max(2, Math.min(100, Math.round(100 * (m.e - now) / Math.max(1, m.e - m.c)))) + '%"></i></i>' : "") + "</div>"
				+ (picking ? "" : '<div class="pb-acts">' + first + '<button type="button" class="tu-chip pb-dots" data-m="more" aria-expanded="' + more + '" aria-label="More for ' + esc(m.t || "Untitled") + '">⋯</button></div>'
					+ (more ? '<div class="pb-acts pb-moreacts">' + (m.h ? '<span class="pb-sites">Read it on ' + sites(m.h) + "</span>" : "") + '<label>Folder <select class="tu-select" data-m="move">' + folderOpts(m.g) + "</select></label>" + (m.h || m.f || m.tx ? act(m, "forget", "Remove from list") : act(m, "del", "Delete")) + "</div>" : "")) + "</li>";
		}
		function paintMine() {
			var now = Date.now(), n = S.mine.length; S.mine = S.mine.filter(function (m) { return m.h || m.loc || m.tx || m.e > now; }); if (S.mine.length !== n) save();
			var all = S.mine, gs = P.folders(all), o = S.o; if (folder && folder !== "*pin" && !gs.some(function (g) { return g[0] === folder; })) folder = "";
			$("mine").hidden = !all.length; $("jump").hidden = !all.length; $("jump").textContent = "My pastes (" + all.length + ")"; $("start").hidden = !!all.length || !!ta.value;
			if (!all.length) picking = false;
			$("q").hidden = all.length < 4; $("sortw").hidden = all.length < 3; $("pick").hidden = all.length < 2; if (all.length < 4) $("q").value = "";
			var pins = all.filter(function (m) { return m.pin; }).length, chip = function (v, t, c) { return '<button type="button" class="tu-chip" data-g="' + esc(v) + '" aria-pressed="' + (folder === v) + '">' + t + " <b>" + c + "</b></button>"; };
			$("folders").hidden = !gs.length && !pins; $("folders").innerHTML = chip("", "All", all.length) + (pins ? chip("*pin", "★ Pinned", pins) : "") + gs.map(function (g) { return chip(g[0], "📁 " + esc(g[0]), g[1]); }).join("");
			var list = P.shelf(all, { q: $("q").value, g: folder, sort: o.sort });
			$("minelist").className = "pb-shelf" + (o.view === "list" ? " is-list" : ""); $("vtiles").setAttribute("aria-pressed", String(o.view !== "list")); $("vlist").setAttribute("aria-pressed", String(o.view === "list")); $("sort").value = o.sort || "new";
			$("minelist").innerHTML = list.map(function (m) { return tile(m, now); }).join("") || '<li class="pb-none">Nothing matches.</li>';
			var pn = Object.keys(picked).filter(rec); $("pick").setAttribute("aria-pressed", String(picking)); $("pick").textContent = picking ? "Stop choosing" : "Choose several";
			$("bulk").hidden = !picking; if (picking) { $("bulkn").textContent = pn.length ? pn.length + " chosen" : "Tick the ones you want"; $("bulkmove").innerHTML = '<option value="-" selected disabled>Move to folder…</option>' + folderOpts(null); root.querySelectorAll("#pb-bulk button[data-b]").forEach(function (b) { if (b.dataset.b !== "all") b.disabled = !pn.length; }); $("bulkmove").disabled = !pn.length; }
			tint();
		}
		/* colours in the tiles, once the highlighter is there; it is only fetched when a tile holds code */
		function tint() {
			var els = Array.prototype.filter.call($("minelist").querySelectorAll(".pb-snip[data-l]"), function (e) { return e.dataset.l !== "text" && !e.querySelector("i"); }); if (!els.length) return;
			hl().then(function (H) { els.forEach(function (e) { if (e.isConnected && !e.__c) { e.__c = 1; try { e.innerHTML = H.highlight(e.textContent, { language: e.dataset.l, ignoreIllegals: true }).value; } catch (x) {} } }); }, function () {});
		}
		/* links made before tiles existed have no first lines yet: read your own again, a few per visit */
		function fillSnips() {
			var todo = S.mine.filter(function (m) { return m.key && !m.p && !m.b && m.s === undefined; }).slice(0, 12);
			todo.reduce(function (pr, m) {
				return pr.then(function () { return api({ act: "get", id: m.id, key: m.key }); }).then(function (r) { return r.p.d ? P.decrypt(r.p, m.lk, "") : r.p; })
					.then(function (d) { fresh(); var x = own(m.id); if (x) { x.s = P.snip(d.x); x.n = P.bytes(d.x); save(); } }, function () { fresh(); var x = own(m.id); if (x) { x.s = ""; save(); } });
			}, Promise.resolve()).then(function () { if (todo.length) paintMine(); });
		}
		function put(ids, f) { fresh(); ids.forEach(function (id) { var m = rec(id); if (m) f(m); }); save(); paintMine(); }
		function moveTo(ids, v) { if (v === "+") { v = ask4(); if (v == null) { paintMine(); return; } } put(ids, function (m) { if (v) m.g = v; else delete m.g; }); toast(v ? "Moved to " + v : "Out of the folder"); }
		$("q").oninput = paintMine; window.addEventListener("storage", function (e) { if (e.key === KEY) { fresh(); paintMine(); } });
		$("vtiles").onclick = function () { S.o.view = "tiles"; save(); paintMine(); }; $("vlist").onclick = function () { S.o.view = "list"; save(); paintMine(); };
		$("sort").onchange = function () { S.o.sort = this.value; save(); paintMine(); };
		$("jump").onclick = function () { if (window.MESPanel && $("work").classList.contains("mes-pfill")) MESPanel.close(); $("mine").scrollIntoView({ block: "start", behavior: "smooth" }); };
		$("folders").onclick = function (e) { var b = e.target.closest("[data-g]"); if (b) { folder = b.dataset.g; paintMine(); } };
		$("pick").onclick = function () { picking = !picking; picked = {}; paintMine(); };
		$("bulkmove").onchange = function () { moveTo(Object.keys(picked), this.value); };
		$("bulk").onclick = function (e) {
			var b = e.target.closest("[data-b]"); if (!b) return; var a = b.dataset.b, ms = Object.keys(picked).map(rec).filter(Boolean);
			if (a === "all") { P.shelf(S.mine, { q: $("q").value, g: folder, sort: S.o.sort }).forEach(function (m) { picked[rid(m)] = 1; }); paintMine(); }
			else if (a === "links") { var L = ms.filter(function (m) { return !m.loc; }); if (!L.length) { toast("Texts kept here have no link."); return; } copy(L.map(function (m) { return (m.t || "Untitled") + "\n" + mlink(m); }).join("\n\n"), L.length + (L.length === 1 ? " link copied" : " links copied")); }
			else if (a === "del" && ms.length && confirm("Delete " + ms.length + (ms.length === 1 ? " paste" : " pastes") + "? Their links stop working. This can't be undone." + (ms.some(function (m) { return m.h || m.f || m.tx; }) ? "\n\nHive posts, permanent links and other people's pastes are only taken off this list." : ""))) {
				b.disabled = true; ms.reduce(function (pr, m) { return pr.then(function (bad) { return remove(m).then(function () { return bad; }, function () { return bad + 1; }); }); }, Promise.resolve(0)).then(function (bad) { picked = {}; b.disabled = false; paintMine(); toast(bad ? bad + " could not be deleted. Try again." : "Deleted"); });
			}
		};
		function off(m) { fresh(); S.mine = S.mine.filter(function (x) { return rid(x) !== rid(m); }); save(); if (m.loc) { store(KEEP + m.id, null); if (D.loc === m.id) D.loc = ""; } }
		function remove(m) {
			if (!m.key) { off(m); return Promise.resolve(); }
			return api({ act: "del", id: m.id, key: m.key }).catch(function (e) { if (e.status !== 404) throw e; }).then(function () { off(m); if (E && E.id === m.id) setE(null); if ($("link").value.indexOf(m.id) >= 0) $("done").hidden = true; });
		}
		function kept(m) { var d = load(KEEP + m.id); if (!d) toast("That text is no longer in this browser."); return d; }
		$("minelist").onclick = function (ev) {
			var b = ev.target.closest("[data-m]"), li = ev.target.closest("li[data-id]"); if (!li) return; var id = li.dataset.id, m = rec(id), a = b && b.dataset.m; if (!m) return;
			if (picking) { if (a !== "tick" && ev.target.closest(".pb-tick")) return; if (picked[id]) delete picked[id]; else picked[id] = 1; paintMine(); return; }
			if (!a || a === "move") return;
			if (a === "peek") a = m.loc ? "load" : m.key ? "edit" : "go";
			if (a === "go") window.open(mlink(m), "_blank", "noopener");
			else if (a === "pin") put([id], function (x) { if (x.pin) delete x.pin; else x.pin = 1; });
			else if (a === "more") { moreId = moreId === id ? "" : id; paintMine(); var d = $("minelist").querySelector('[data-m="more"][aria-expanded="true"]'); if (d) d.focus(); }
			else if (a === "folder") { folder = m.g; paintMine(); }
			else if (a === "forget") { if (m.tx && m.lk && !confirm("Take “" + (m.t || "Untitled") + "” off this list?\n\nIts link goes too, with the only key that opens it. Copy the link first if you still need it.")) return; off(m); paintMine(); }
			else if (a === "copy") copy(mlink(m), "Link copied");
			else if (a === "copyx") { var k = kept(m); if (k) copy(k.x, "Text copied"); }
			else if (a === "load") { var t = kept(m); if (t && sure()) { setE(null); setDoc(t.t, t.x, t.l); D.loc = m.id; D.dirty = false; $("work").scrollIntoView({ block: "start" }); ta.focus({ preventScroll: true }); } }
			else if (a === "edit") { if (sure()) edit(m); }
			else if (a === "del" && confirm("Delete “" + (m.t || "Untitled") + "”? " + (m.loc ? "" : "Its link stops working. ") + "This can't be undone.")) { b.disabled = true; remove(m).then(function () { paintMine(); toast("Deleted"); }, function (e) { b.disabled = false; say(e.message, "err"); }); }
		};
		$("minelist").addEventListener("change", function (e) { if (e.target.dataset.m === "move") moveTo([e.target.closest("li").dataset.id], e.target.value); });
		/* drag a tile onto a folder */
		$("minelist").addEventListener("dragstart", function (e) { var li = e.target.closest && e.target.closest("li[data-id]"); if (li) { e.dataTransfer.setData("text/x-mes-paste", li.dataset.id); e.dataTransfer.effectAllowed = "move"; } });
		$("folders").addEventListener("dragover", function (e) { var c = e.target.closest("[data-g]"); if (c && c.dataset.g !== "*pin" && Array.prototype.indexOf.call(e.dataTransfer.types, "text/x-mes-paste") >= 0) e.preventDefault(); });
		$("folders").addEventListener("drop", function (e) { var c = e.target.closest("[data-g]"), id = e.dataTransfer.getData("text/x-mes-paste"); if (c && id) { e.preventDefault(); moveTo([id], c.dataset.g); } });
		/* keep a text here without making a link */
		$("keep").onclick = function () {
			var d = doc(); if (!d.x.trim()) { say("Type or paste some text first.", "err"); ta.focus(); return; }
			fresh(); var old = D.loc && rec(D.loc), id = old ? old.id : "keep-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
			if (!store(KEEP + id, d)) { say("This browser has no room left for it. Save it as a file or to your cloud instead.", "err"); return; }
			var m = Object.assign({}, old || {}, { id: id, loc: 1, t: d.t || P.firstLine(d.x), l: d.l, c: old ? old.c : Date.now(), s: P.snip(d.x), n: P.bytes(d.x) }); if (!old && folder && folder !== "*pin") m.g = folder;
			S.mine = [m].concat(S.mine.filter(function (x) { return x.id !== id; })); save(); D.loc = id; D.dirty = false; D.kept = true; paintMine(); toast(old ? "Updated under My pastes" : "Kept under My pastes, in this browser");
		};
		/* an empty page: things to start with */
		$("start").onclick = function (e) { var b = e.target.closest("[data-st]"), s = b && P.STARTERS[+b.dataset.st]; if (!s || !sure()) return; setE(null); setDoc(s[1], s[3], s[2]); touched(); ta.focus({ preventScroll: true }); ta.setSelectionRange(s[3].length, s[3].length); paintMine(); };
		$("start").querySelector("div").innerHTML = P.STARTERS.map(function (s, i) { return '<button type="button" class="pb-tile" data-st="' + i + '" style="--th:' + P.hue(s[2]) + '"><span class="pb-snip">' + esc(P.snip(s[3])) + "</span><b>" + esc(s[0]) + "</b></button>"; }).join("");
		function edit(m) {
			say("Opening your paste…");
			return api({ act: "get", id: m.id, key: m.key }).then(function (r) {
				if (!r.p.d) return r.p;
				var pw = r.p.s ? prompt("Password of this paste:") : ""; if (pw === null) throw new Error("Not opened.");
				return P.decrypt(r.p, m.lk, pw).then(function (d) { if (pw) $("pass").value = pw; return d; });
			}).then(function (d) { var pw = $("pass").value; setDoc(d.t, d.x, d.l); setE(m); $("pass").value = pw; D.dirty = false; $("work").scrollIntoView({ block: "start" }); ta.focus({ preventScroll: true }); })
				.catch(function (e) {
					if (e.status === 404) { fresh(); S.mine = S.mine.filter(function (x) { return x.id !== m.id; }); save(); paintMine(); }
					say(e.status === 404 ? "That paste has ended" + (m.b ? " or was already opened by its reader" : "") + "." : e.message, "err");
				});
		}
		$("exportkeys").onclick = function () { download(new Blob([JSON.stringify({ app: "mes-paste", v: 1, mine: S.mine.map(function (m) { return m.loc ? Object.assign({ x: (load(KEEP + m.id) || {}).x || "" }, m) : m; }) }, null, 1)], { type: "application/json" }), "my-pastes-keys.json"); };
		$("importkeys").onclick = function () { $("keyfile").value = ""; $("keyfile").click(); };
		$("keyfile").onchange = function () {
			var f = this.files[0]; if (!f) return;
			f.text().then(function (s) {
				var j = JSON.parse(s); if (j.app !== "mes-paste" || !Array.isArray(j.mine)) throw 0;
				fresh(); var add = j.mine.filter(function (m) { return m && (typeof m.h === "string" ? /^[a-z0-9.-]+\/[a-z0-9-]+$/.test(m.h) && !S.mine.some(function (x) { return x.h === m.h; }) : m.loc ? /^keep-[a-z0-9]{6,20}$/.test(m.id) && typeof m.x === "string" && !rec(m.id) && store(KEEP + m.id, { t: P.title(m.t), x: P.text(m.x), l: P.okLang(m.l) ? m.l : "text" }) : m.tx ? P.TRX_RE.test(m.tx) && m.id === "hv-" + m.tx && (!m.lk || P.okLinkKey(m.lk)) && !own(m.id) : P.ID_RE.test(m.id) && (m.f ? !m.key : P.HEX_RE.test(m.key)) && (!m.lk || P.okLinkKey(m.lk)) && !own(m.id)); }).map(function (m) { return { id: m.id, h: m.h, key: m.key, lk: m.lk || "", t: P.title(m.t).slice(0, 255), l: P.okLang(m.l) ? m.l : "text", c: +m.c || 0, e: +m.e || 0, b: m.b ? 1 : 0, p: m.p ? 1 : 0, loc: m.loc ? 1 : undefined, f: m.f ? 1 : undefined, tx: m.tx, fv: m.tx && P.NUM_RE.test(m.fv) ? +m.fv : undefined, s: typeof m.s === "string" ? P.snip(m.s) : undefined, n: +m.n || undefined, g: m.g ? P.folderName(String(m.g)) : undefined, pin: m.pin ? 1 : undefined }; });
				S.mine = S.mine.concat(add).sort(function (a, b) { return b.c - a.c; }); save(); paintMine(); toast(add.length ? "Restored " + add.length : "Nothing new in that file");
			}).catch(function () { say("That is not a backup of My pastes.", "err"); });
		};

		/* ----- your own cloud ----- */
		if (window.MESCloud) {
			cloud = MESCloud.attach({
				app: "paste", folder: "MES Apps/Paste", what: "text file", title: "Paste", defExt: "txt", btnClass: "tu-chip", before: $("cloudend"), toast: toast, replaces: true,
				exts: [".txt", ".log", ".csv", ".htm", ".toml", ".yaml"].concat(P.LANGS.map(function (l) { return "." + l[2]; })), accept: [{ description: "Text file", accept: { "text/plain": [".txt", ".md", ".log", ".csv", ".json", ".js", ".py", ".css", ".html", ".sql", ".sh"] } }],
				doc: function () { return D; }, name: function () { return D.name || P.fileName($("title").value, D.l === "auto" ? D.real : D.l); },
				bytes: function (d) { return d === D ? Promise.resolve(new TextEncoder().encode(ta.value)) : Promise.reject(new Error("That text was closed.")); },
				open: function (u8, name) { openBytes(u8, name); D.dirty = false; return D; }, dirty: function (d) { return !!d.dirty; }, markDirty: function (d) { d.dirty = true; },
				saved: function (d, name) { if (name) d.name = name; d.dirty = false; d.kept = true; cloudRow(); }
			});
			var cb = document.getElementById("mcl-btn-paste"); if (cb && window.MutationObserver) new MutationObserver(cloudRow).observe(cb, { childList: true, subtree: true, characterData: true });
		}
		function cloudRow() {
			var r = $("cloudlink"), on = cloud && cloud.canShare && cloud.canShare(D); if (r.hidden === !on && r.__d === D) return; r.__d = D; r.hidden = !on; if (!on) return;
			r.innerHTML = '<button type="button" class="pb-lk">Make a public link to this file</button> <span>Anyone with the link can read the file in your cloud. Turn it off there whenever you like.</span>';
			r.firstChild.onclick = function () { var b = this; b.disabled = true; cloud.share(D).then(function (u) { if (!/^https:\/\//.test(u)) throw new Error("No link came back."); $("done").hidden = false; $("donet").textContent = "Public link to your file"; $("link").value = u; $("openlink").hidden = false; $("openlink").href = u; $("sharelink").hidden = !navigator.share; $("donenote").textContent = "The file stays in your own cloud account."; copy(u, "Link copied"); }).catch(function (e) { say(e.message, "err"); }).then(function () { b.disabled = false; }); };
		}

		/* ----- Hive ----- */
		mockHive(); var H = window.MESHive, HS = window.MESHiveStore, hb = false, saves = [];
		function hsay(m, c) { say(m, c, $("hive-msg")); }
		function paintHive() {
			var u = H && H.user(), el = $("hive-user");
			if (!H || !HS) { hsay("The Hive part did not load. Reload the page to try again.", "err"); return; }
			$("hive-main").hidden = !u;
			if (u) {
				el.innerHTML = "<span>Logged in as <b>@" + esc(u.name) + '</b></span> <span class="pb-hsw"></span><button type="button" class="tu-chip">Log out</button>'; el.querySelector("button").onclick = function () { H.logout(); };
				H.switcher(el.querySelector(".pb-hsw"), { onError: function (e) { hsay(e.message, "err"); } });
			} else {
				el.innerHTML = '<form class="pb-hrow"><input class="tu-input" id="pb-hname" placeholder="Hive username" aria-label="Hive username" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="17"><button type="submit" class="tu-btn tu-btn--primary">Log in with Keychain</button></form>';
				el.querySelector("form").onsubmit = function (e) { e.preventDefault(); hsay("Confirm in Hive Keychain…"); H.login($("hname").value).then(function () { hsay(""); }, function (x) { hsay(x.message, "err"); }); };
				H.keychain(1500).then(function (k) { if (!k && !H.user()) $("hive-help").innerHTML = H.helpHtml(); });
			}
		}
		$("hivebtn").onclick = function () { var o = $("hive").hidden; $("hive").hidden = !o; this.setAttribute("aria-expanded", String(o)); if (o) { if (window.MESPanel && $("work").classList.contains("mes-pfill")) MESPanel.close(); paintHive(); $("hive").scrollIntoView({ block: "nearest", behavior: "smooth" }); } };
		if (H) H.onChange(function () { if (!$("hive").hidden) { saves = []; $("hive-saves").innerHTML = ""; paintHive(); } });
		if (HS && HS.encModeUI) HS.encModeUI($("hive-enc"), function () {});
		$("hive-ok").onchange = function () { $("hive-post").disabled = !this.checked; };
		function run(p) { hb = true; return p.catch(function (e) { hsay(e.message || String(e), "err"); }).then(function () { hb = false; }); }
		$("hive-save").onclick = function () {
			if (hb) return; var d = doc(); if (!d.x.trim()) { hsay("Type or paste some text first.", "err"); return; }
			if (!HS.canEncrypt()) { hsay("The Keychain phone app can't use your memo key. Pick Passphrase above to lock the save with a passphrase instead.", "err"); return; }
			run(HS.save("paste", "paste", { v: 1, t: d.t, x: d.x, l: d.l }, { encrypt: true, onProgress: function (m) { hsay(m); } }).then(function (r) { D.kept = true; hsay("Saved to Hive, encrypted (" + P.kb(r.bytes) + "). Open it on any device with Open my Hive saves.", "ok"); }));
		};
		/* a permanent link: the text on Hive, read at mes.fm/paste/<number> */
		var hvLink = S.o.hv === "link";
		function setHv(on) {
			hvLink = on; $("hv-pub").setAttribute("aria-pressed", String(!on)); $("hv-link").setAttribute("aria-pressed", String(on));
			$("hv-who").innerHTML = on ? "Only people with the whole link. It is <b>encrypted</b>, and the key is only in the link: lose the link and nobody can open it." : "<b>Everyone.</b> The numbers count up, so people can look through them.";
			$("hv-ex").textContent = on ? "mes.fm/paste/123#key" : "mes.fm/paste/123";
		}
		$("hv-pub").onclick = function () { setHv(false); S.o.hv = "pub"; save(); }; $("hv-link").onclick = function () { setHv(true); S.o.hv = "link"; save(); }; setHv(hvLink);
		function forever(m) { return patient({ act: "hnew", trx: m.tx }, 15).then(function (r) { fresh(); var x = own(m.id); if (x) { x.fv = r.n; save(); paintMine(); } return r.n; }); }
		function ready(m, note) { $("done").hidden = false; $("donet").textContent = "Your permanent link"; $("link").value = mlink(m); $("openlink").href = mlink(m); $("openlink").hidden = false; $("sharelink").hidden = !navigator.share; $("donenote").textContent = note; $("done").scrollIntoView({ block: "nearest" }); }
		$("hv-save").onclick = function () {
			if (hb) return; var d = doc(), u = H.user(), only = hvLink, lk = only ? P.newLinkKey() : ""; if (!u) return;
			if (!d.x.trim()) { hsay("Type or paste some text first.", "err"); return; }
			if (P.bytes(d.x) > P.MAX_TEXT) { hsay("That is too big: " + P.kb(P.MAX_TEXT) + " of text at most.", "err"); return; }
			if (!only) { var why = P.hiveBad(d); if (why) { hsay("It can't get a public page: " + why + ".", "err"); return; } }
			var sec = P.secrets(d.x);
			if (!confirm((sec.length ? "Careful: this looks like it holds " + sec.join(" and ") + ".\n\n" : "") + "Save this text to Hive forever, as @" + u.name + "?\n\n" + (only ? "It is encrypted. Anyone who gets the whole link can read it, now and always." : "Everyone can read it. It is not a post, so your followers don't see it.") + "\n\nIt can never be deleted from the blockchain.")) return;
			var m = null;
			run((only ? P.linkCheck(lk).then(P.sha32) : Promise.resolve("")).then(function (kh) {
				return HS.save("paste", P.HV.name, { v: 1, t: d.t, x: d.x, l: d.l }, { encrypt: only, linkKey: lk || undefined, chain: true, head: kh ? { kh: kh } : {}, onProgress: function (t) { hsay(t); } });
			}).then(function (r) {
				fresh(); m = { id: "hv-" + r.trx, tx: r.trx, fv: 0, lk: lk, a: u.name, t: d.t || P.firstLine(d.x), l: d.l, c: Date.now(), s: P.snip(d.x), n: P.bytes(d.x) }; if (folder && folder !== "*pin") m.g = folder;
				S.mine.unshift(m); save(); paintMine(); D.kept = true; hsay("Saved on Hive. Getting its number…");
				return forever(m).then(function (n) {
					m.fv = n; hsay("Saved forever as number " + n + ".", "ok");
					ready(m, only ? "Keep the whole link: the key after the # is nowhere else, only in this browser under My pastes." : "Everyone can read it, for good. It is under My pastes too."); copy(mlink(m), "Link copied");
				}, function (e) { ready(m, "This is its backup address, which works without a number."); hsay("It is saved on Hive, but it got no short number: " + e.message + " The longer link below works too." , "err"); });
			}));
		};
		function mineTx(s) { return S.mine.filter(function (m) { return m.tx === s.trx; })[0]; }
		function listSaves() {
			var u = H.user(); if (!u) return Promise.resolve(); hsay("Looking through your Hive history…");
			return HS.list(u.name, { app: "paste" }).then(function (a) {
				saves = a; hsay(a.length ? "" : "No saves from MES Paste on this account yet.");
				$("hive-saves").innerHTML = a.map(function (s, i) { var t = Date.parse(/Z$/.test(s.time) ? s.time : s.time + "Z"); return '<li><span class="pb-n"><b>' + esc(day(t)) + "</b><small>" + (s.name === P.HV.name ? "♾️ permanent link, " : "") + esc(HS.lockLabel(s)) + " · " + esc(P.kb(s.bytes || 0)) + (s.complete ? "" : " · a part is missing") + '</small></span><span class="pb-acts">' + (s.complete ? '<button type="button" class="tu-chip" data-o="' + i + '">Open here</button>' + (s.name === P.HV.name ? '<button type="button" class="tu-chip" data-c="' + i + '">Copy link</button>' : "") : "") + '<button type="button" class="tu-chip" data-f="' + i + '" title="It leaves this list, but stays on the blockchain">' + (s.name === P.HV.name ? "Take down" : "Hide") + '</button></span></li>'; }).join("");
			});
		}
		$("hive-list").onclick = function () { if (!hb) run(listSaves()); };
		$("hive-saves").onclick = function (e) {
			var b = e.target.closest("button"); if (!b || hb) return; var s = saves[+(b.dataset.o || b.dataset.f || b.dataset.c)]; if (!s) return;
			var perm = s.name === P.HV.name, mt = perm && mineTx(s);
			if (perm && s.lock === "link" && !(mt && mt.lk) && !b.dataset.f) { hsay("The key of this one is only in its link, and that link is not in this browser. Open the link you kept.", "err"); return; }
			if (b.dataset.c) { if (mt && mt.fv) { copy(mlink(mt), "Link copied"); return; } hsay("Getting its number…"); run(patient({ act: "hnew", trx: s.trx }, 5).then(function (r) { hsay(""); copy(hiveLink(r.n, mt && mt.lk), "Link copied"); })); return; }
			if (perm && b.dataset.f) {
				if (!confirm("Take this permanent link down?\n\nYou sign it in Keychain. Its page on mes.fm stops working for everyone, for good. The record itself stays on the blockchain, where nobody can delete it.")) return;
				run(HS.forget("paste", s.name, s.s).then(function (r) { return HS.trxOf(r) || HS.findTrx(H.user().name, function (j) { return j.x === s.s; }, 8); }).then(function (t) {
					return patient({ act: "hgone", id: s.trx, trx: t }, 15).catch(function (e) { if (e.status !== 404 && e.status !== 410) throw new Error("It left your list, but its page could not be taken down: " + e.message); });
				}).then(function () { b.closest("li").remove(); if (mt) { off(mt); paintMine(); } hsay("Taken down.", "ok"); })); return;
			}
			if (b.dataset.f) { run(HS.forget("paste", s.name, s.s).then(function () { b.closest("li").remove(); hsay("Hidden from this list.", "ok"); })); return; }
			if (!sure()) return; if (s.encrypted && !perm) hsay("Confirm in Keychain, or type your passphrase, to unlock it…");
			run((perm ? HS.unpack(s, { linkKey: mt && mt.lk }) : HS.load(s)).then(function (d) { setE(null); setDoc(P.title(d.t), P.text(d.x), P.okLang(d.l) ? d.l : "auto"); touched(); D.kept = true; hsay("Opened.", "ok"); $("work").scrollIntoView({ block: "start" }); }));
		};
		$("hive-post").onclick = function () {
			if (hb) return; var d = doc(), u = H.user(); if (!u) return;
			if (!d.x.trim()) { hsay("Type or paste some text first.", "err"); return; }
			if (!d.t) { hsay("A Hive post needs a title: type one above the text.", "err"); $("title").focus(); return; }
			if (P.bytes(P.hiveBody(d)) > P.HIVE_MAX) { hsay("A Hive post can hold " + P.kb(P.HIVE_MAX) + "; this is " + P.kb(P.bytes(d.x)) + ". Save it encrypted, or share a link instead.", "err"); return; }
			if (P.hasSlur(d.t) || P.hasSlur(d.x)) { hsay("It contains a slur, so this page won't publish it.", "err"); return; }
			var sec = P.secrets(d.x);
			if (!confirm((sec.length ? "Careful: this looks like it holds " + sec.join(" and ") + ".\n\n" : "") + "Publish “" + d.t + "” as a public Hive post by @" + u.name + "?\n\nEveryone can read it and it can never be deleted from the blockchain. All rewards are burned.")) return;
			var perm = P.permlink(d.t, Date.now(), Math.random().toString(36).slice(2, 5)), ops = P.hiveOps(u.name, d, perm); hsay("Confirm the post in Hive Keychain…");
			run(H.keychain().then(function (k) {
				if (!k) throw new Error("Hive Keychain was not found.");
				return new Promise(function (ok, no) { k.requestBroadcast(u.name, ops, "Posting", function (r) { if (r && r.success) ok(r); else no(H.kcError(r)); }, null, "Publish a paste (rewards burned)"); });
			}).then(function () {
				fresh(); S.mine.unshift({ h: u.name + "/" + perm, t: d.t, l: d.l, c: Date.now() }); save(); paintMine(); D.kept = true; $("hive-ok").checked = false; $("hive-post").disabled = true;
				hsay("Published. Read it on ", "ok"); $("hive-msg").insertAdjacentHTML("beforeend", sites(u.name + "/" + perm) + " (it can take a few seconds).");
			}));
		};

		/* ----- review queue: /paste#review ----- */
		function review() {
			if (location.hash !== "#review") return; $("review").hidden = false; $("review").scrollIntoView();
			var k = ""; try { k = sessionStorage.getItem("mes-paste:rk") || ""; } catch (e) {} $("rkey").value = k; if (k) queue();
		}
		function queue() {
			var k = $("rkey").value.trim(); try { sessionStorage.setItem("mes-paste:rk", k); } catch (e) {}
			return api({ act: "reported", admin: k }).then(function (r) {
				$("rlist").innerHTML = r.pastes.map(function (p) { return '<li data-id="' + esc(p.id) + '"><span class="pb-n"><b>' + esc(p.t || (p.private ? "Private paste (can't be read here)" : "Untitled")) + "</b>" + (p.link === undefined ? "" : ' <a href="/paste/' + esc(p.id.slice(2)) + '" target="_blank" rel="noopener">' + (p.link ? "locked, needs its link" : "read it") + "</a>") + "<small>" + p.reports + " reports: " + esc(Object.keys(p.why).map(function (w) { return w + " " + p.why[w]; }).join(", ")) + " · " + (p.hidden ? "hidden" : "still showing") + " · " + esc(day(p.c)) + '</small></span><span class="pb-acts"><button type="button" class="tu-chip" data-r="ok">Keep</button><button type="button" class="tu-chip" data-r="hide">Hide</button><button type="button" class="tu-chip" data-r="del">Delete</button></span>' + (p.x ? "<pre>" + esc(p.x) + "</pre>" : "") + "</li>"; }).join("") || "<li>Nothing is reported.</li>";
			}, function (e) { $("rlist").innerHTML = "<li>" + esc(e.message) + "</li>"; });
		}
		$("rform").onsubmit = function (e) { e.preventDefault(); queue(); };
		$("rlist").onclick = function (e) { var b = e.target.closest("[data-r]"); if (!b || b.dataset.r === "del" && !confirm("Delete this paste for good?")) return; api({ act: "mod", admin: $("rkey").value.trim(), id: b.closest("li").dataset.id, do: b.dataset.r }).then(queue, function (x) { toast(x.message); }); };
		window.addEventListener("hashchange", review); review();

		/* ----- start: something handed over by a shared paste, else the draft ----- */
		paintMine();
		var go = null; try { go = JSON.parse(sessionStorage.getItem(GO) || "null"); sessionStorage.removeItem(GO); } catch (e) {}
		var dr = load(DRAFT);
		if (go && go.edit && own(go.edit) && own(go.edit).key) edit(own(go.edit));
		else if (go && typeof go.x === "string") { setDoc(P.title(go.t), go.x, P.okLang(go.l) ? go.l : "auto"); touched(); say("This is your own copy. The original stays as it is."); }
		else if (dr && dr.x) { setDoc(dr.t || "", dr.x, dr.l); if (dr.e && own(dr.e) && own(dr.e).key) setE(own(dr.e)); $("draft").textContent = "Your draft from last time"; }
		else { plain(""); stat(); if (matchMedia("(hover:hover) and (pointer:fine)").matches && !location.hash) ta.focus({ preventScroll: true }); }
		setTimeout(fillSnips, 1500);
		window.MESPasteDebug = { set: function (t, x, l) { setDoc(t, x, l); touched(); }, doc: doc, make: make, state: function () { return { D: D, E: E, S: S }; }, cloud: function () { return cloud; } };
	}

	/* ================================================================== a shared paste */
	function viewer() {
		document.body.setAttribute("data-no-rating", "");
		var at = P.parseLink(location.href), kc = "", cur = null, gone = false;
		if (!at) { var q = new URLSearchParams(location.search).get("p") || "", h = location.hash.slice(1); if (P.ID_RE.test(q)) at = { id: q, lk: P.okLinkKey(h) ? h : "" }; }
		var hv = null, hq = new URLSearchParams(location.search).get("h") || ""; if (MOCK && hq) hv = P.parseHive("/paste/" + hq + location.hash); else if (!at) hv = P.parseHive(location.pathname + location.hash);
		window.addEventListener("hashchange", function () { location.reload(); });
		function gate(m, html) { $("gate").hidden = false; $("work").hidden = true; $("gatemsg").textContent = m; var b = $("gatebox"); b.innerHTML = html || ""; return b; }
		function fail(e) {
			if (e.status === 403 && e.j && e.j.needKey) {
				var b = gate(at.lk ? "The key in this link is not the right one. Ask for the link again." : "This paste is private and the link is missing its key, the part after #. Paste the whole link here:", '<form><input class="tu-input" aria-label="Whole link" placeholder="https://mes.fm/pb/…#…" autocomplete="off"><button class="tu-btn tu-btn--primary">Open</button></form>');
				b.querySelector("form").onsubmit = function (ev) { ev.preventDefault(); var p = P.parseLink(b.querySelector("input").value.trim()); if (p && p.lk) { if (p.id === at.id) location.hash = p.lk; else location.href = shareLink(p.id, p.lk); } else toast("That is not a whole link."); };
				return;
			}
			gate(e.message, e.status && !hv ? '<p class="tu-note">Pastes are deleted when their time is up, when their maker deletes them, or after the first reader.</p>' : "");
		}
		if (hv) { at = { id: "", lk: hv.lk }; permanent(hv).catch(fail); }
		if (!at) { gate("This link is not complete.", '<p><a href="/paste">Make a paste</a></p>'); return; }
		/** a permanent paste: its number leads to a transaction, the text comes straight from Hive into this browser */
		function permanent(v) {
			var trx = P.TRX_RE.test(v.ref) ? v.ref : "", info = null;
			$("gatemsg").textContent = "Getting it from the Hive blockchain…";
			return Promise.all([script("/main_js/hive.js?v=2"), script("/main_js/hive-store.js?v=6")]).then(function () {
				mockHive();
				return api({ act: "hget", id: v.ref }).catch(function (e) {
					if (!trx || e.status === 410) throw e;                       // by its transaction it opens without mes.fm's list
					return e.status === 404 ? api({ act: "hnew", trx: trx }).catch(function (x) { if (x.status === 400 || x.status === 410) throw x; return null; }) : null;
				});
			}).then(function (r) { info = r; if (r) trx = r.trx; return readHive(trx).catch(function (e) { throw new Error(/no permanent paste/.test(e.message) ? e.message : "The Hive servers did not answer or don't have it yet. Try again in a minute."); }); }).then(function (o) {
				var only = o.head.h.e === 3; fresh(); at.id = "hv-" + trx; at.tx = trx; at.n = info ? info.n : 0; at.a = o.head.a;
				if (only && !at.lk) { var k = own(at.id); if (k && k.lk) at.lk = k.lk; }
				function open() {
					return window.MESHiveStore.unpack(o.entry, { linkKey: at.lk }).then(function (j) {
						var d = P.hiveDoc(j), why = only ? "" : P.hiveBad(d); if (why) throw new Error("This paste is not shown here: " + why + ".");
						return (only ? P.linkCheck(at.lk) : Promise.resolve("")).then(function (c) { kc = c; show(d, { c: info && info.c || Date.parse(o.head.h.t) || Date.now(), hive: 1, only: only }); });
					});
				}
				if (only && !at.lk) { needLink("This permanent paste is locked and the link is missing its key, the part after #. Paste the whole link here:"); return; }
				return open().catch(function (e) { if (e.code === "key") needLink("The key in this link is not the right one. Paste the whole link here:"); else throw e; });
			});
			function needLink(m) {
				var b = gate(m, '<form><input class="tu-input" aria-label="Whole link" placeholder="https://mes.fm/paste/123#…" autocomplete="off"><button class="tu-btn tu-btn--primary">Open</button></form>');
				b.querySelector("form").onsubmit = function (ev) { ev.preventDefault(); var m2 = /#([A-Za-z0-9_-]{43})$/.exec(b.querySelector("input").value.trim()); if (!m2) toast("That is not a whole link."); else if (location.hash === "#" + m2[1]) location.reload(); else location.hash = m2[1]; };
			}
		}
		if (hv) { view(); return; }
		fresh(); var me = own(at.id); if (me && !at.lk && me.lk) at.lk = me.lk;
		view();
		(at.lk ? P.linkCheck(at.lk) : Promise.resolve("")).then(function (k) { kc = k; return ask(false); }).catch(fail);
		function ask(open) {
			var b = { act: "get", id: at.id }; if (kc) b.kc = kc; if (me && me.key) b.key = me.key; if (open) b.open = true;
			return api(b).then(function (r) {
				if (r.burn) { var g = gate("This paste can be read once. Opening it deletes it from mes.fm.", '<button type="button" class="tu-btn tu-btn--primary">Open it now</button>'); g.querySelector("button").onclick = function () { this.disabled = true; ask(true).catch(fail); }; return; }
				gone = !!r.burnt;
				if (!r.p.d) return show(r.p, r.p);
				if (r.p.s) return password(r.p, "This paste is locked with a password.");
				return P.decrypt(r.p, at.lk, "").then(function (d) { show(d, r.p); });
			});
		}
		function password(p, m) {
			var g = gate(m, '<form><input type="password" class="tu-input" aria-label="Password" placeholder="Password" autocomplete="off"><button class="tu-btn tu-btn--primary">Unlock</button></form>' + (gone ? '<p class="tu-note">It is already deleted from mes.fm, so keep this page open.</p>' : "")), i = g.querySelector("input"); i.focus();
			g.querySelector("form").onsubmit = function (e) { e.preventDefault(); if (!i.value) return; var pw = i.value; g.querySelector("button").disabled = true; $("gatemsg").textContent = "Unlocking…"; P.decrypt(p, at.lk, pw).then(function (d) { show(d, p); }, function (x) { password(p, x.message); }); };
		}
		function show(d, p) {
			cur = { t: d.t, x: d.x, l: d.l }; $("gate").hidden = true; $("work").hidden = false;
			$("vtitle").textContent = d.t || "Untitled paste"; document.title = (d.t || "Untitled paste") + " | MES Paste";
			var s = P.stats(d.x);
			$("vmeta").textContent = P.langName(d.l) + " · " + s.lines.toLocaleString() + (s.lines === 1 ? " line · " : " lines · ") + P.kb(s.bytes) + " · made " + day(p.c) + (p.u ? ", changed " + day(p.u) : "") + (gone ? "" : p.hive ? " · ♾️ kept forever on Hive, saved by @" + at.a + (p.only ? " · 🔗 link only" : " · public") : " · ends in " + P.left(p.e - Date.now())) + (p.d ? " · private" : "") + (p.mine && !p.b ? " · opened " + p.views + (p.views === 1 ? " time" : " times") + " by others" : "");
			if (gone) say("This paste is now deleted from mes.fm and this link no longer works. Copy or download it if you need it.");
			else if (p.hidden) say("This paste was reported and is hidden. Only you can still see it.", "err");
			else if (p.mine && p.b) say("Only you see this without deleting it. The next person to open it will be the last.");
			raw = []; shown = []; plain(d.x); colour(d.x, d.l); srcButton(d.l); $("edit").hidden = !p.mine; at.e = p.e; at.s = p.s; $("keepv").hidden = gone || p.mine || !!p.b; $("permlink").hidden = !p.hive; if (own(at.id)) { $("keepv").setAttribute("aria-pressed", "true"); $("keepv").textContent = "★ In My pastes"; } $("copylink").hidden = $("report").hidden = gone; if (p.mine) $("report").hidden = true;
			$("raw").onclick = function () {
				if (!MOCK && !p.d && !p.b && !p.hive) { window.open("/pb/" + at.id + "/raw", "_blank", "noopener"); return; }
				var u = URL.createObjectURL(new Blob([cur.x], { type: "text/plain;charset=utf-8" })); window.open(u, "_blank"); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
			};
		}
		function hand(o) { try { sessionStorage.setItem(GO, JSON.stringify(o)); location.href = LOCAL ? "/paste/" : "/paste"; } catch (e) { copy(cur.x, "Too big to hand over: the text is copied, paste it in the editor."); } }
		function view() {
		$("copy").onclick = function () { copy(cur.x, "Text copied"); };
		$("copylink").onclick = function () { copy(at.tx ? hiveLink(at.n || at.tx, at.lk) : shareLink(at.id, at.lk), "Link copied"); };
		$("permlink").onclick = function () { copy(hiveLink(at.tx, at.lk), "Backup link copied"); };
		$("fork").onclick = function () { hand(cur); };
		$("keepv").onclick = function () {
			fresh(); if (own(at.id)) { toast("It is already under My pastes."); return; }
			S.mine.unshift({ id: at.id, tx: at.tx, fv: at.n, a: at.a, lk: at.lk, f: 1, t: cur.t || P.firstLine(cur.x), l: cur.l, c: Date.now(), e: at.e, s: at.s ? "" : P.snip(cur.x), n: P.bytes(cur.x) }); save(); this.setAttribute("aria-pressed", "true"); this.textContent = "★ In My pastes"; toast("Find it at mes.fm/paste under My pastes, in this browser");
		}; $("edit").onclick = function () { hand({ edit: at.id }); };
		wireDownloads(function () { return cur; });
		$("report").onclick = function () {
			var b = $("repbox"), o = b.hidden; b.hidden = !o; this.setAttribute("aria-expanded", String(o)); if (!o) return;
			b.innerHTML = "<form><b>What is wrong with this paste?</b>" + P.REASONS.map(function (r) { return '<label><input type="radio" name="pb-r" value="' + r[0] + '"> ' + esc(r[1]) + "</label>"; }).join("") + '<button type="submit" class="tu-btn tu-btn--primary">Send the report</button></form>';
			b.querySelector("form").onsubmit = function (e) {
				e.preventDefault(); var c = b.querySelector("input:checked"); if (!c) { toast("Pick a reason."); return; } save();
				if (at.tx && !at.n) { toast("It has no number yet, so it can't be reported. Reload the page in a minute."); return; } var q = { act: "report", id: at.tx ? "h:" + at.n : at.id, vid: S.vid, r: c.value }; if (kc) q.kc = kc;
				api(q).then(function (r) { b.innerHTML = "<p>" + (r.again ? "You already reported this paste." : "Thank you. " + (r.hidden ? "The paste is hidden now." : "Someone will look at it.")) + "</p>"; }, function (x) { toast(x.message); });
			};
		};
		}
		window.MESPasteDebug = { cur: function () { return cur; } };
	}
})();
