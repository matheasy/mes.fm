/* mes.fm/paste (data-mode "edit") and the shared-paste page mes.fm/pb/<id> (data-mode "view"). Rules, encryption and Hive operations: lib.js
   (MESPaste). Server: mes.fm/api/paste.js. Text of a shared paste is only ever shown escaped (highlight.js escapes too), never as HTML or links.
   This browser: localStorage mes-paste:v1 = {o: options, mine: [{id, key, lk, t, l, c, e, b}] or [{h: "author/permlink"}], vid}, mes-paste:draft,
   mes-paste:fz; sessionStorage mes-paste:go hands a text or a paste to edit from the shared page to the editor (never through the address).
   127.0.0.1 / ?mock=1: an in-browser stand-in for the server. */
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
		function stat() { var s = P.stats(ta.value); $("stat").textContent = s.chars ? s.lines.toLocaleString() + (s.lines === 1 ? " line · " : " lines · ") + s.words.toLocaleString() + " words · " + P.kb(s.bytes) + (s.bytes > P.MAX_TEXT ? " (" + P.kb(P.MAX_TEXT) + " at most for a link)" : "") + (D.l === "auto" && D.real !== "text" ? " · " + P.langName(D.real) : "") + (s.chars > COLOUR_MAX && (D.l === "auto" ? D.real : D.l) !== "text" ? " · too long for colours" : "") : "Empty"; }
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
		function expiries() { var keep = E ? '<option value="keep">as now (' + esc(P.left(E.e - Date.now())) + ")</option>" : "", cur = E ? "keep" : (P.EXPIRY.some(function (x) { return x[0] === S.o.exp; }) ? S.o.exp : "1mo"); $("exp").innerHTML = keep + P.EXPIRY.map(function (x) { return '<option value="' + x[0] + '">' + x[1] + "</option>"; }).join(""); $("exp").value = cur; }
		$("exp").onchange = function () { if (this.value !== "keep") { S.o.exp = this.value; save(); } };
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
				fresh(); var rec = { id: r.id, key: was ? was.key : r.key, lk: lk, t: d.t, l: d.l, c: was ? was.c : now, e: e, b: burn ? 1 : 0, p: pass ? 1 : 0 };
				S.mine = [rec].concat(S.mine.filter(function (m) { return m.id !== r.id; })); save(); paintMine();
				D.dirty = false; D.kept = true; if (was) setE(rec);
				say(""); $("done").hidden = false; $("donet").textContent = was ? "Changes saved. The link" + (was.lk === lk ? " is the same" : " is new, because you changed who can read it") : "Your link is ready"; $("link").value = shareLink(r.id, lk); $("openlink").href = burn ? "#" : $("link").value; $("openlink").hidden = burn; $("sharelink").hidden = !navigator.share;
				$("donenote").textContent = (burn ? "The first person to open it deletes it, so don't try it yourself. " : "") + (pass ? "Send the password separately. " : "") + "It ends " + day(e) + ". You can edit or delete it under My pastes.";
				$("pass").value = ""; $("link").focus(); $("link").select(); $("done").scrollIntoView({ block: "nearest" });
			}).catch(function (er) { say(er.message, "err"); }).then(function () { busy = false; $("go").disabled = false; });
		}
		$("go").onclick = function () { make(); };
		$("copylink").onclick = function () { copy($("link").value, "Link copied"); };
		$("sharelink").onclick = function () { navigator.share({ url: $("link").value, title: "A paste on mes.fm" }).catch(function () {}); };
		$("link").onfocus = function () { this.select(); };
		wireDownloads(doc);

		/* ----- my pastes ----- */
		function paintMine() {
			var now = Date.now(), n = S.mine.length; S.mine = S.mine.filter(function (m) { return m.h || m.e > now; }); if (S.mine.length !== n) save();
			$("mine").hidden = !S.mine.length; $("q").hidden = S.mine.length < 6;
			var q = $("q").value.trim().toLowerCase(), list = S.mine.filter(function (m) { return !q || ((m.t || "untitled") + " " + P.langName(m.l)).toLowerCase().indexOf(q) >= 0; });
			$("minelist").innerHTML = list.map(function (m) {
				if (m.h) return '<li data-h="' + esc(m.h) + '"><span class="pb-n"><b>' + esc(m.t || "Untitled") + "</b><small>Public Hive post · " + esc(day(m.c)) + '</small></span><span class="pb-acts"><a class="tu-chip" href="https://peakd.com/@' + esc(m.h) + '" target="_blank" rel="noopener">Open</a><button type="button" class="tu-chip" data-m="forget">Remove from list</button></span></li>';
				return '<li data-id="' + m.id + '"><span class="pb-n"><b>' + esc(m.t || "Untitled") + "</b><small>" + (m.lk ? "Private" + (m.p ? " with password" : "") : "Anyone with the link") + " · " + esc(P.langName(m.l)) + (m.b ? " · deleted after the first reader" : "") + " · ends in " + esc(P.left(m.e - now)) + '</small></span><span class="pb-acts"><button type="button" class="tu-chip" data-m="copy">Copy link</button><button type="button" class="tu-chip" data-m="edit">Edit</button><button type="button" class="tu-chip" data-m="del">Delete</button></span></li>';
			}).join("") || "<li>Nothing matches.</li>";
		}
		$("q").oninput = paintMine; window.addEventListener("storage", function (e) { if (e.key === KEY) { fresh(); paintMine(); } });
		$("minelist").onclick = function (ev) {
			var b = ev.target.closest("[data-m]"); if (!b) return; var li = b.closest("li"), a = b.dataset.m;
			if (a === "forget") { S.mine = S.mine.filter(function (m) { return m.h !== li.dataset.h; }); save(); paintMine(); return; }
			var m = own(li.dataset.id); if (!m) return;
			if (a === "copy") copy(shareLink(m.id, m.lk), "Link copied");
			else if (a === "edit") { if (sure()) edit(m); }
			else if (confirm("Delete “" + (m.t || "Untitled") + "”? Its link stops working. This can't be undone.")) {
				b.disabled = true;
				api({ act: "del", id: m.id, key: m.key }).catch(function (e) { if (e.status !== 404) throw e; }).then(function () { fresh(); S.mine = S.mine.filter(function (x) { return x.id !== m.id; }); save(); paintMine(); if (E && E.id === m.id) setE(null); if ($("link").value.indexOf(m.id) >= 0) $("done").hidden = true; toast("Deleted"); }).catch(function (e) { b.disabled = false; say(e.message, "err"); });
			}
		};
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
		$("exportkeys").onclick = function () { download(new Blob([JSON.stringify({ app: "mes-paste", v: 1, mine: S.mine }, null, 1)], { type: "application/json" }), "my-pastes-keys.json"); };
		$("importkeys").onclick = function () { $("keyfile").value = ""; $("keyfile").click(); };
		$("keyfile").onchange = function () {
			var f = this.files[0]; if (!f) return;
			f.text().then(function (s) {
				var j = JSON.parse(s); if (j.app !== "mes-paste" || !Array.isArray(j.mine)) throw 0;
				fresh(); var add = j.mine.filter(function (m) { return m && (typeof m.h === "string" ? /^[a-z0-9.-]+\/[a-z0-9-]+$/.test(m.h) && !S.mine.some(function (x) { return x.h === m.h; }) : P.ID_RE.test(m.id) && P.HEX_RE.test(m.key) && (!m.lk || P.okLinkKey(m.lk)) && !own(m.id)); }).map(function (m) { return { id: m.id, h: m.h, key: m.key, lk: m.lk || "", t: P.title(m.t).slice(0, 255), l: P.okLang(m.l) ? m.l : "text", c: +m.c || 0, e: +m.e || 0, b: m.b ? 1 : 0, p: m.p ? 1 : 0 }; });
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
		var H = window.MESHive, HS = window.MESHiveStore, hb = false, saves = [];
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
		function listSaves() {
			var u = H.user(); if (!u) return Promise.resolve(); hsay("Looking through your Hive history…");
			return HS.list(u.name, { app: "paste" }).then(function (a) {
				saves = a; hsay(a.length ? "" : "No saves from MES Paste on this account yet.");
				$("hive-saves").innerHTML = a.map(function (s, i) { var t = Date.parse(/Z$/.test(s.time) ? s.time : s.time + "Z"); return '<li><span class="pb-n"><b>' + esc(day(t)) + "</b><small>" + esc(HS.lockLabel(s)) + " · " + esc(P.kb(s.bytes || 0)) + (s.complete ? "" : " · a part is missing") + '</small></span><span class="pb-acts">' + (s.complete ? '<button type="button" class="tu-chip" data-o="' + i + '">Open here</button>' : "") + '<button type="button" class="tu-chip" data-f="' + i + '" title="It leaves this list, but stays on the blockchain">Hide</button></span></li>'; }).join("");
			});
		}
		$("hive-list").onclick = function () { if (!hb) run(listSaves()); };
		$("hive-saves").onclick = function (e) {
			var b = e.target.closest("button"); if (!b || hb) return; var s = saves[+(b.dataset.o || b.dataset.f)]; if (!s) return;
			if (b.dataset.f) { run(HS.forget("paste", "paste", s.s).then(function () { b.closest("li").remove(); hsay("Hidden from this list.", "ok"); })); return; }
			if (!sure()) return; hsay("Confirm in Keychain, or type your passphrase, to unlock it…");
			run(HS.load(s).then(function (d) { setE(null); setDoc(P.title(d.t), P.text(d.x), P.okLang(d.l) ? d.l : "auto"); touched(); D.kept = true; hsay("Opened.", "ok"); $("work").scrollIntoView({ block: "start" }); }));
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
				var m = $("hive-msg"); hsay("Published. ", "ok"); var a = document.createElement("a"); a.href = "https://peakd.com/@" + u.name + "/" + perm; a.target = "_blank"; a.rel = "noopener"; a.textContent = "See it on PeakD"; m.appendChild(a); m.appendChild(document.createTextNode(" (it can take a few seconds)."));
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
				$("rlist").innerHTML = r.pastes.map(function (p) { return '<li data-id="' + esc(p.id) + '"><span class="pb-n"><b>' + esc(p.t || (p.private ? "Private paste (can't be read here)" : "Untitled")) + "</b><small>" + p.reports + " reports: " + esc(Object.keys(p.why).map(function (w) { return w + " " + p.why[w]; }).join(", ")) + " · " + (p.hidden ? "hidden" : "still showing") + " · " + esc(day(p.c)) + '</small></span><span class="pb-acts"><button type="button" class="tu-chip" data-r="ok">Keep</button><button type="button" class="tu-chip" data-r="hide">Hide</button><button type="button" class="tu-chip" data-r="del">Delete</button></span>' + (p.x ? "<pre>" + esc(p.x) + "</pre>" : "") + "</li>"; }).join("") || "<li>Nothing is reported.</li>";
			}, function (e) { $("rlist").innerHTML = "<li>" + esc(e.message) + "</li>"; });
		}
		$("rform").onsubmit = function (e) { e.preventDefault(); queue(); };
		$("rlist").onclick = function (e) { var b = e.target.closest("[data-r]"); if (!b || b.dataset.r === "del" && !confirm("Delete this paste for good?")) return; api({ act: "mod", admin: $("rkey").value.trim(), id: b.closest("li").dataset.id, do: b.dataset.r }).then(queue, function (x) { toast(x.message); }); };
		window.addEventListener("hashchange", review); review();

		/* ----- start: something handed over by a shared paste, else the draft ----- */
		paintMine();
		var go = null; try { go = JSON.parse(sessionStorage.getItem(GO) || "null"); sessionStorage.removeItem(GO); } catch (e) {}
		var dr = load(DRAFT);
		if (go && go.edit && own(go.edit)) edit(own(go.edit));
		else if (go && typeof go.x === "string") { setDoc(P.title(go.t), go.x, P.okLang(go.l) ? go.l : "auto"); touched(); say("This is your own copy. The original stays as it is."); }
		else if (dr && dr.x) { setDoc(dr.t || "", dr.x, dr.l); if (dr.e && own(dr.e)) setE(own(dr.e)); $("draft").textContent = "Your draft from last time"; }
		else plain("");
		window.MESPasteDebug = { set: function (t, x, l) { setDoc(t, x, l); touched(); }, doc: doc, make: make, state: function () { return { D: D, E: E, S: S }; }, cloud: function () { return cloud; } };
	}

	/* ================================================================== a shared paste */
	function viewer() {
		document.body.setAttribute("data-no-rating", "");
		var at = P.parseLink(location.href), kc = "", cur = null, gone = false;
		if (!at) { var q = new URLSearchParams(location.search).get("p") || "", h = location.hash.slice(1); if (P.ID_RE.test(q)) at = { id: q, lk: P.okLinkKey(h) ? h : "" }; }
		window.addEventListener("hashchange", function () { location.reload(); });
		function gate(m, html) { $("gate").hidden = false; $("work").hidden = true; $("gatemsg").textContent = m; var b = $("gatebox"); b.innerHTML = html || ""; return b; }
		function fail(e) {
			if (e.status === 403 && e.j && e.j.needKey) {
				var b = gate(at.lk ? "The key in this link is not the right one. Ask for the link again." : "This paste is private and the link is missing its key, the part after #. Paste the whole link here:", '<form><input class="tu-input" aria-label="Whole link" placeholder="https://mes.fm/pb/…#…" autocomplete="off"><button class="tu-btn tu-btn--primary">Open</button></form>');
				b.querySelector("form").onsubmit = function (ev) { ev.preventDefault(); var p = P.parseLink(b.querySelector("input").value.trim()); if (p && p.lk) { if (p.id === at.id) location.hash = p.lk; else location.href = shareLink(p.id, p.lk); } else toast("That is not a whole link."); };
				return;
			}
			gate(e.message, e.status ? '<p class="tu-note">Pastes are deleted when their time is up, when their maker deletes them, or after the first reader.</p>' : "");
		}
		if (!at) { gate("This link is not complete.", '<p><a href="/paste">Make a paste</a></p>'); return; }
		fresh(); var me = own(at.id); if (me && !at.lk && me.lk) at.lk = me.lk;
		(at.lk ? P.linkCheck(at.lk) : Promise.resolve("")).then(function (k) { kc = k; return ask(false); }).catch(fail);
		function ask(open) {
			var b = { act: "get", id: at.id }; if (kc) b.kc = kc; if (me) b.key = me.key; if (open) b.open = true;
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
			$("vmeta").textContent = P.langName(d.l) + " · " + s.lines.toLocaleString() + (s.lines === 1 ? " line · " : " lines · ") + P.kb(s.bytes) + " · made " + day(p.c) + (p.u ? ", changed " + day(p.u) : "") + (gone ? "" : " · ends in " + P.left(p.e - Date.now())) + (p.d ? " · private" : "") + (p.mine && !p.b ? " · opened " + p.views + (p.views === 1 ? " time" : " times") + " by others" : "");
			if (gone) say("This paste is now deleted from mes.fm and this link no longer works. Copy or download it if you need it.");
			else if (p.hidden) say("This paste was reported and is hidden. Only you can still see it.", "err");
			else if (p.mine && p.b) say("Only you see this without deleting it. The next person to open it will be the last.");
			raw = []; shown = []; plain(d.x); colour(d.x, d.l); srcButton(d.l); $("edit").hidden = !p.mine; $("copylink").hidden = $("report").hidden = gone; if (p.mine) $("report").hidden = true;
			$("raw").onclick = function () {
				if (!MOCK && !p.d && !p.b) { window.open("/pb/" + at.id + "/raw", "_blank", "noopener"); return; }
				var u = URL.createObjectURL(new Blob([cur.x], { type: "text/plain;charset=utf-8" })); window.open(u, "_blank"); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
			};
		}
		function hand(o) { try { sessionStorage.setItem(GO, JSON.stringify(o)); location.href = LOCAL ? "/paste/" : "/paste"; } catch (e) { copy(cur.x, "Too big to hand over: the text is copied, paste it in the editor."); } }
		$("copy").onclick = function () { copy(cur.x, "Text copied"); };
		$("copylink").onclick = function () { copy(shareLink(at.id, at.lk), "Link copied"); };
		$("fork").onclick = function () { hand(cur); }; $("edit").onclick = function () { hand({ edit: at.id }); };
		wireDownloads(function () { return cur; });
		$("report").onclick = function () {
			var b = $("repbox"), o = b.hidden; b.hidden = !o; this.setAttribute("aria-expanded", String(o)); if (!o) return;
			b.innerHTML = "<form><b>What is wrong with this paste?</b>" + P.REASONS.map(function (r) { return '<label><input type="radio" name="pb-r" value="' + r[0] + '"> ' + esc(r[1]) + "</label>"; }).join("") + '<button type="submit" class="tu-btn tu-btn--primary">Send the report</button></form>';
			b.querySelector("form").onsubmit = function (e) {
				e.preventDefault(); var c = b.querySelector("input:checked"); if (!c) { toast("Pick a reason."); return; } save();
				var q = { act: "report", id: at.id, vid: S.vid, r: c.value }; if (kc) q.kc = kc;
				api(q).then(function (r) { b.innerHTML = "<p>" + (r.again ? "You already reported this paste." : "Thank you. " + (r.hidden ? "The paste is hidden now." : "Someone will look at it.")) + "</p>"; }, function (x) { toast(x.message); });
			};
		};
		window.MESPasteDebug = { cur: function () { return cur; } };
	}
})();
