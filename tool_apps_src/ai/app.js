/* MES AI -- mes.fm/ai: AI chat (Claude) and pictures (GPT Image), paid per message in HBD.
 * Send: POST /api/ai {op:"quote"} -> exact price + memo "mesai:<id>" -> Keychain / HiveAuth transfer of that HBD to @mes
 * (MESHive.transfer) -> POST /api/ai {op:"run"} (402 while the transfer is not in a block yet: retried every 3 s) ->
 * NDJSON stream of the answer (pictures: JSON with base64 webp). A failed answer after payment offers one free Try again.
 * History only in this browser: localStorage "mes-ai:v1" (chats), IndexedDB "mes-ai" / "img" (pictures; list in "mes-ai:imgs").
 * Local preview (127.0.0.1 / localhost) or ?mock=1: an in-browser stand-in (fake account, fake payment, fake streamed answer
 * priced with the same rules), so the whole flow can be tried without keys or HBD. Rules + prices: lib.js (MESAI). */
(function () {
	"use strict";
	var $ = function (id) { return document.getElementById(id); };
	var root = $("ai");
	if (!root || !window.MESAI) return;
	var A = window.MESAI, H = window.MESHive;
	// translations: language pages set window.AI_I18N = {code, name, locale, dir, s: {"English": "translation"}} before this script
	var L = window.AI_I18N || null, LANG = (L && L.code) || "en", LOC = (L && L.locale) || "en-US";
	function T(s, v) { var t = L && L.s && L.s[s]; if (typeof t !== "string" || !t) t = s; return v ? t.replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }) : t; }
	var LS = "mes-ai:v1", LS_IMG = "mes-ai:imgs";
	var mock = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]mock=1\b/.test(location.search);
	var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
	var status = { chat: mock, image: mock, video: mock, known: mock, prov: { anthropic: true, openai: true, xai: true, openrouter: true } };
	if (mock && /[?&]soon=1\b/.test(location.search)) { status.image = false; status.video = false; status.prov = { anthropic: true, openai: false, xai: false }; }
	// is this company's key set? (unknown until the status call answers: then everything shows as on)
	function provOn(p) { if (p === "local") return true; return !status.known || !status.prov || !!status.prov[p]; }
	var busy = false;
	// free daily messages (A.FREE): on / left come from /api/ai?op=free&acct=; in the local preview a counter in localStorage
	var FREEST = { on: mock, perDay: A.FREE.perDay, left: null };
	// free daily pictures (A.FREE.pics, Recraft's free copy on OpenRouter): same op=free answer (j.pics), same daily signature
	var PICST = { on: mock, perDay: A.FREE.pics, left: null };
	// the free model on this device (local.js = window.AILocal): device check, files already in this browser, loading progress
	var LOCST = { env: null, cached: {}, loaded: null, loading: null, prog: null, gen: false, err: "", want: false };
	var ATTACH_T = null;
	var AUTOP = { model: "qwen", step: "free", why: "free" };   // what Auto chose for the next message (A.autoPick)

	/* ---------- saved state ---------- */
	function load() { try { return JSON.parse(localStorage.getItem(LS) || "null"); } catch (e) { return null; } }
	var S = load() || {};
	if (!Array.isArray(S.chats)) S.chats = [];
	var FIRST = !A.MODELS[S.model];   // first visit (or an old model gone): start on a free model, chosen once the account is known (below)
	if (FIRST) S.model = "qwen";
	/* Auto, free first (S.auto; rules: A.autoPick): the default for people who never picked a model. S.model then holds the model Auto chose for
	   the next message (autoResolve). Earlier visits saved the old default without a pick: with no message ever sent that counts as never
	   picked too. Not in the phone app (its own free-only model list). */
	if (S.auto == null) S.auto = !window.MES_AI_APP && (FIRST || ((S.model === "qwen" || S.model === "local1b") && !S.chats.some(function (c) { return c.msgs && c.msgs.length; })));
	if (window.MES_AI_APP) S.auto = false;
	if (!A.LENGTHS[S.len]) S.len = "medium";
	if (!A.IMAGES[S.imod]) S.imod = "gpt";
	if (!S.iq || typeof S.iq !== "object") S.iq = {};
	var qTab = /[?&]tab=(img|chat|vid|agent)\b/.exec(location.search) || (/^#browser\b/.test(location.hash) ? [0, "agent"] : null);
	if (qTab) S.tab = qTab[1];
	if (S.tab !== "img" && S.tab !== "vid" && S.tab !== "agent") S.tab = "chat";
	function save() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { msg(T("This browser's storage is full: old chats could not be saved. Delete some."), "err"); } }
	function newChat() { var c = { id: A.newId(), title: T("New chat"), at: Date.now(), msgs: [] }; S.chats.unshift(c); S.cur = c.id; save(); return c; }
	function cur() { var c = S.chats.filter(function (x) { return x.id === S.cur; })[0]; return c || (S.chats[0] ? (S.cur = S.chats[0].id, S.chats[0]) : newChat()); }

	var msgT = 0;
	function msg(t, kind) { var m = $("ai-msg"); clearTimeout(msgT); m.hidden = !t; m.textContent = t || ""; m.className = "tu-card ai-msg" + (kind ? " " + kind : ""); if (t && kind === "ok") msgT = setTimeout(function () { if (m.textContent === t) m.hidden = true; }, 5000); }   // "done" notes go away by themselves

	/* ---------- the explainer box ("Three ways" + how paying works) is closed by default (2026-11-30: simpler first screen);
	   the one-line strip #ai-brief offers the three ways and "How it works" opens / closes the box ---------- */
	(function () {
		function paint(open) { $("ai-pay").hidden = !open; $("ai-howbtn").setAttribute("aria-expanded", open ? "true" : "false"); }
		paint(false);
		$("ai-howbtn").addEventListener("click", function () { var o = $("ai-pay").hidden; paint(o); if (o) $("ai-pay").scrollIntoView({ block: "nearest", behavior: "smooth" }); });
		$("ai-payhide").addEventListener("click", function () { paint(false); $("ai-howbtn").focus(); });
		$("ai-payshow").hidden = true;
	})();

	/* ---------- account ---------- */
	var MOCK_USER = { name: "demo" };
	// (when Auto is off) first visit with no Hive account: the free model on this device (no account, nothing sent); with an account: the free daily messages
	if (FIRST && !S.auto && !who()) S.model = "local1b";
	function who() { return mock ? MOCK_USER : (H && H.user()); }
	function paintAcct() {
		var u = who(), a = $("ai-acct");
		// in Fill window the account card is hidden once logged in; a small "@name" in the tab bar says who pays
		root.classList.toggle("ai-loggedin", !!u);
		$("ai-whochip").hidden = !u; $("ai-whochip").textContent = u ? "@" + u.name : "";
		if (mock) { a.innerHTML = '<p class="ai-demo">' + T("<b>Local preview:</b> payments and answers are simulated (account @demo, no HBD moves).") + '</p>'; $("ai-help").innerHTML = ""; return; }
		if (!H) { a.innerHTML = "<p>" + T("The Hive login could not load. Reload the page.") + "</p>"; return; }
		if (u) {
			a.innerHTML = '<div class="ai-user"><img src="' + esc(H.avatar(u.name)) + '" alt="" width="32" height="32"><span>' + T("Paying as {who}", { who: '<a href="' + esc(H.peakd(u.name) + "/wallet") + '" target="_blank" rel="noopener">@' + esc(u.name) + '</a>' }) + '</span><span class="ai-sw"></span><button type="button" class="tu-btn tu-btn--ghost" data-a="logout">' + T("Log out") + '</button></div>';
			$("ai-help").innerHTML = "";
			addSwitcher();
		} else {
			a.innerHTML = '<div class="ai-loginrow"><label class="tu-label" for="ai-user">' + T("Your Hive username") + '</label><input id="ai-user" class="tu-input" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="' + esc(T("e.g. mes")) + '">' +
				'<button type="button" class="tu-btn tu-btn--primary" data-a="login">' + T("Log in with Keychain") + '</button></div>';
			if (H.accounts && H.accounts().length) { a.querySelector(".ai-loginrow").insertAdjacentHTML("beforeend", '<span class="ai-sw"></span>'); addSwitcher(); }
			$("ai-user").addEventListener("keydown", function (e) { if (e.key === "Enter") doLogin(); });
			H.keychain(1500).then(function (k) { if (!k && !H.user()) $("ai-help").innerHTML = H.helpHtml(); });
		}
	}
	// "Switch account": the Hive accounts logged in on this browser (MESHive.switcher, shared by every Hive page)
	function addSwitcher() {
		var el = document.querySelector("#ai-acct .ai-sw");
		if (!el || !H.switcher) return;
		H.switcher(el, { onSwitch: function (u) { msg(u ? T("Now paying as @{name}.", { name: u.name }) : T("Logged out."), "ok"); paintAcct(); paintPrice(); }, onError: function (e) { msg(e.message, "err"); } });
	}
	if (H && H.onChange && !mock) H.onChange(function () { paintAcct(); if (FREEST.on) loadFree(); paintPrice(); });
	function doLogin() {
		var inp = $("ai-user");
		msg(T("Confirm the login in Hive Keychain…"));
		H.login(inp ? inp.value : "").then(function (u) { msg(T("Logged in as @{name}.", { name: u.name }), "ok"); paintAcct(); paintPrice(); })
			.catch(function (e) { msg(T(e.message), "err"); if (e.code === "nokeychain") $("ai-help").innerHTML = H.helpHtml(); });
	}
	$("ai-acct").addEventListener("click", function (e) {
		var b = e.target.closest("[data-a]"); if (!b) return;
		if (b.dataset.a === "login") doLogin();
		if (b.dataset.a === "logout") { H.logout(); paintAcct(); }
	});

	/* ---------- Markdown ---------- */
	var mdLib = null;
	function loadMd() {
		if (mdLib) return mdLib;
		function js(src) { return new Promise(function (res, rej) { var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s); }); }
		mdLib = Promise.all([js("https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js"), js("https://cdn.jsdelivr.net/npm/dompurify@3.1.6/dist/purify.min.js")])
			.then(function () { return !!(window.marked && window.DOMPurify); }, function () { return false; });
		return mdLib;
	}
	var mdReady = false;
	loadMd().then(function (ok) { mdReady = ok; if (ok) renderLog(); });
	function plainMd(t) { // fallback when the CDN is blocked: code blocks + paragraphs, everything escaped
		return String(t).split(/```/).map(function (part, i) {
			if (i % 2) { var nl = part.indexOf("\n"); var lang = nl > 0 ? part.slice(0, nl).trim() : ""; return "<pre><code" + (lang ? ' class="language-' + esc(lang) + '"' : "") + ">" + esc(nl > 0 ? part.slice(nl + 1) : part) + "</code></pre>"; }
			return part.split(/\n{2,}/).map(function (p) { return p.trim() ? "<p>" + esc(p).replace(/\n/g, "<br>").replace(/`([^`]+)`/g, "<code>$1</code>") + "</p>" : ""; }).join("");
		}).join("");
	}
	// rich answers (rich.js): Markdown + LaTeX ($...$, $$...$$), tables you can filter / sort / resize, ```chart blocks, code Copy
	var R = window.MESAIRich;
	if (R) R.setT(T);
	function md(t) { return R ? R.render(String(t), mdReady, plainMd) : mdReady ? window.DOMPurify.sanitize(window.marked.parse(String(t), { gfm: true, breaks: false }), { ADD_ATTR: ["target"] }) : plainMd(t); }
	function addCopyButtons(el, m) {
		if (R) R.enhance(el, { pending: !!(m && m.pending) }, copy);
		linkify(el);
		el.querySelectorAll("a[href^='http']").forEach(function (a) { a.target = "_blank"; a.rel = "noopener nofollow"; });
	}
	// any web address left as plain text (in answers and in your own messages) becomes a link: https://..., www.x.com, mes.fm/page
	var LINK_RE = /(\bhttps?:\/\/[^\s<>"'`]+|\bwww\.[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s<>"'`]*|\b(?:[a-z0-9-]+\.)*(?:mes\.fm|peakd\.com|hive\.blog|ecency\.com|inleo\.io|3speak\.tv|youtube\.com|youtu\.be|github\.com|wikipedia\.org)(?:\/[^\s<>"'`]*)?)/gi;
	function linkify(root) {
		var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: function (n) {
			for (var p = n.parentNode; p && p !== root; p = p.parentNode) if (/^(A|CODE|PRE|BUTTON|SCRIPT|STYLE)$/.test(p.nodeName)) return NodeFilter.FILTER_REJECT;
			LINK_RE.lastIndex = 0; return LINK_RE.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
		} }), list = [], n;
		while ((n = w.nextNode())) list.push(n);
		list.forEach(function (node) {
			var t = node.nodeValue, frag = document.createDocumentFragment(), last = 0, m;
			LINK_RE.lastIndex = 0;
			while ((m = LINK_RE.exec(t))) {
				var url = m[0], tail = "";
				while (/[.,;:!?)\]]$/.test(url) && !(url.slice(-1) === ")" && url.split("(").length >= url.split(")").length)) { tail = url.slice(-1) + tail; url = url.slice(0, -1); }
				if (!url) continue;
				frag.appendChild(document.createTextNode(t.slice(last, m.index)));
				var a = document.createElement("a");
				a.href = /^https?:/i.test(url) ? url : "https://" + url;
				a.textContent = url;
				frag.appendChild(a);
				if (tail) frag.appendChild(document.createTextNode(tail));
				last = m.index + m[0].length;
			}
			frag.appendChild(document.createTextNode(t.slice(last)));
			node.parentNode.replaceChild(frag, node);
		});
	}
	function copy(text, btn) {
		var done = function () { var o = btn.textContent; btn.textContent = T("Copied"); setTimeout(function () { btn.textContent = o; }, 1200); };
		if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
		else { var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); done(); } catch (e) {} ta.remove(); }
	}

	/* ---------- files with a message (pictures, PDFs, text files) ---------- */
	// Pictures are shrunk here to at most 1568 px (what the models look at anyway), PDFs go as they are, text / code files are
	// added to the message as a code block. The files stay in this browser (IndexedDB 'f:<id>'); messages keep only their names.
	var PEND = [], TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|xml|html?|css|m?js|ts|py|java|c|cpp|h|cs|go|rs|rb|php|sh|sql|ya?ml|ini|log|srt|vtt|tex)$/i;
	var fileUrls = {};
	function b64(buf) { var b = new Uint8Array(buf), s = "", step = 0x8000; for (var i = 0; i < b.length; i += step) s += String.fromCharCode.apply(null, b.subarray(i, i + step)); return btoa(s); }
	function pdfPages(buf) { var t = new TextDecoder("latin1").decode(new Uint8Array(buf)), m = t.match(/\/Type\s*\/Page(?![s\w])/g); return m ? m.length : 1; }
	function pendChars() { return PEND.reduce(function (n, f) { return n + f.data.length; }, 0); }
	function shrinkImage(file, max) {
		var MAX = max || 1568;
		return createImageBitmap(file).then(function (bm) {
			var k = Math.min(1, MAX / Math.max(bm.width, bm.height)), w = Math.round(bm.width * k), h = Math.round(bm.height * k);
			// small JPEG / PNG / WebP / GIF that need no shrinking go as they are (keeps transparency and GIF animation)
			if (k === 1 && file.size < 900000 && A.FILES.img.indexOf(file.type) >= 0) return file.arrayBuffer().then(function (buf) { return { mt: file.type, data: b64(buf), w: w, h: h }; });
			var cv = document.createElement("canvas"); cv.width = w; cv.height = h;
			var cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h); cx.drawImage(bm, 0, 0, w, h);
			return new Promise(function (res) { cv.toBlob(res, "image/jpeg", 0.86); }).then(function (bl) { return bl.arrayBuffer(); }).then(function (buf) { return { mt: "image/jpeg", data: b64(buf), w: w, h: h }; });
		});
	}
	function addFiles(list) {
		var files = [].slice.call(list || []);
		if (!files.length) return;
		var chain = Promise.resolve(), notes = [];
		files.forEach(function (f) {
			chain = chain.then(function () {
				var name = f.name || "picture", type = f.type || "";
				if (PEND.length >= A.FILES.perMsg) { notes.push(T("At most {n} files in one message.", { n: A.FILES.perMsg })); return; }
				if (/^image\//.test(type)) {
					return shrinkImage(f).then(function (r) {
						if (pendChars() + r.data.length > A.FILES.total) { notes.push(T("{name}: too big together with the other files.", { name: name })); return; }
						PEND.push({ id: A.newId(), t: "img", mt: r.mt, name: name, data: r.data });
					}, function () { notes.push(T("{name}: this picture type can't be read here. Use JPEG or PNG.", { name: name })); });
				}
				if (type === "application/pdf" || /\.pdf$/i.test(name)) {
					return f.arrayBuffer().then(function (buf) {
						var d = b64(buf);
						if (pendChars() + d.length > A.FILES.total) { notes.push(T("{name}: too big (PDFs up to about {mb} MB together).", { name: name, mb: (Math.round(A.FILES.total * 0.75 / 1e6 * 10) / 10).toLocaleString(LOC) })); return; }
						PEND.push({ id: A.newId(), t: "pdf", mt: "application/pdf", name: name, data: d, pages: pdfPages(buf) });
					});
				}
				if (/^text\//.test(type) || TEXT_EXT.test(name) || /json|xml|javascript/.test(type)) {
					if (f.size > 200000) { notes.push(T("{name}: text files up to 200 KB.", { name: name })); return; }
					return f.text().then(function (t) {
						var inp = $("ai-in"), ext = (name.match(/\.(\w+)$/) || [, ""])[1].toLowerCase();
						inp.value = (inp.value.trim() ? inp.value.replace(/\s+$/, "") + "\n\n" : "") + name + ":\n```" + ext + "\n" + t.replace(/\s+$/, "") + "\n```\n";
					});
				}
				notes.push(T("{name}: only pictures, PDFs and text files can be added (save Word files as PDF).", { name: name }));
			});
		});
		return chain.then(function () { paintFiles(); paintPrice(); if (notes.length) msg(notes.join(" "), "err"); else msg(""); });
	}
	function fileIcon(f) { return f.t === "pdf" ? "📄" : "🖼"; }
	function paintFiles() {
		var box = $("ai-files");
		box.hidden = !PEND.length;
		box.innerHTML = PEND.map(function (f, i) {
			var pic = f.t === "img" ? '<img alt="" src="data:' + f.mt + ";base64," + f.data + '">' : '<span class="ai-fic" aria-hidden="true">' + fileIcon(f) + "</span>";
			return '<span class="ai-file">' + pic + '<span class="ai-fname" title="' + esc(f.name) + '">' + esc(f.name) + (f.pages ? " · " + (f.pages === 1 ? T("{n} page", { n: 1 }) : T("{n} pages", { n: f.pages })) : "") + '</span><button type="button" data-unfile="' + i + '" aria-label="' + T("Remove {name}", { name: esc(f.name) }) + '" title="' + esc(T("Remove")) + '">×</button></span>';
		}).join("");
	}
	$("ai-files").addEventListener("click", function (e) { var b = e.target.closest("[data-unfile]"); if (!b || busy) return; PEND.splice(+b.dataset.unfile, 1); paintFiles(); paintPrice(); });
	$("ai-attach").addEventListener("click", function () { $("ai-file").click(); });
	$("ai-file").addEventListener("change", function () { addFiles(this.files); this.value = ""; });
	$("ai-in").addEventListener("paste", function (e) {
		var fs = [].slice.call((e.clipboardData && e.clipboardData.files) || []);
		if (fs.length && !e.clipboardData.getData("text/plain")) { e.preventDefault(); addFiles(fs); }
	});
	(function () {
		var zone = document.querySelector("#ai .ai-compose"), n = 0;
		if (!zone) return;
		zone.addEventListener("dragenter", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) { n++; zone.classList.add("ai-drop"); } });
		zone.addEventListener("dragleave", function () { if (--n <= 0) { n = 0; zone.classList.remove("ai-drop"); } });
		zone.addEventListener("dragover", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
		zone.addEventListener("drop", function (e) { n = 0; zone.classList.remove("ai-drop"); if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } });
	})();
	function fileGet(id) { return idbDo("readonly", function (s) { return s.get("f:" + id); }).catch(function () { return null; }); }
	function filePut(f) { return idbDo("readwrite", function (s) { return s.put({ t: f.t, mt: f.mt, name: f.name, data: f.data, pages: f.pages || 0 }, "f:" + f.id); }); }
	// fills in the pictures of the shown messages from IndexedDB
	function paintMsgFiles(log) {
		log.querySelectorAll("img[data-fk]").forEach(function (im) {
			var k = im.dataset.fk;
			im.onclick = function () { if (fileUrls[k]) window.open(fileUrls[k], "_blank", "noopener"); };
			if (fileUrls[k]) { im.src = fileUrls[k]; return; }
			fileGet(k).then(function (f) {
				if (!f) { im.replaceWith(Object.assign(document.createElement("span"), { className: "ai-sub", textContent: T("(picture not in this browser)") })); return; }
				var bin = atob(f.data), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
				fileUrls[k] = URL.createObjectURL(new Blob([u], { type: f.mt })); im.src = fileUrls[k];
			});
		});
	}
	// the messages to send, with the files' data: the newest files first until the size cap, older ones are noted instead
	function withFileData(msgs) {
		var need = [];
		msgs.forEach(function (m) { (m.fmeta || []).forEach(function (f) { need.push(f.id); }); });
		return Promise.all(need.map(function (id) { var p = PEND.filter(function (x) { return x.id === id; })[0]; return p ? Promise.resolve(p) : fileGet(id); })).then(function (got) {
			var by = {}; need.forEach(function (id, i) { by[id] = got[i]; });
			var room = A.FILES.total, out = msgs.map(function (m) { return { role: m.role, content: m.content }; });
			for (var i = msgs.length - 1; i >= 0; i--) {
				var fm = msgs[i].fmeta; if (!fm || !fm.length) continue;
				var files = [], left = 0;
				fm.forEach(function (f) {
					var d = by[f.id];
					if (d && d.data.length <= room) { room -= d.data.length; files.push({ t: d.t, mt: d.mt, name: d.name, data: d.data, pages: d.pages || undefined }); }
					else left++;
				});
				if (files.length) out[i].files = files;
				if (left) out[i].content = (out[i].content ? out[i].content + "\n\n" : "") + "[" + left + " file" + (left > 1 ? "s" : "") + " sent with this message earlier " + (left > 1 ? "are" : "is") + " not included again.]";
			}
			return out;
		});
	}

	/* ---------- chat log ---------- */
	function modelName(k) { return (A.MODELS[k] && A.MODELS[k].name) || k; }
	function costText(c) { return c === "local" ? T("🖥️ free, on this device") : c === "free" ? T("🎁 free") : esc(c) + " HBD"; }
	function renderMsg(m, i) {
		var mine = m.role === "user";
		var meta = "", reply = mine ? cur().msgs[i + 1] : null;
		// which model answered and what it cost, on the answer itself (older chats: on the question, below)
		if (!mine && m.cost) meta = '<span class="ai-meta">' + esc(modelName(m.model)) + (window.MES_AI_APP ? "" : " · " + costText(m.cost)) + "</span>";   // the phone app has no prices to talk about
		if (mine && (m.local || m.free) && reply && reply.cost) meta = "";
		else if (mine && m.local) meta = '<span class="ai-meta">' + T("🖥️ free, on this device") + " · " + esc(modelName(m.model)) + "</span>";
		else if (mine && m.free) meta = '<span class="ai-meta">' + T("🎁 free") + " · " + esc(modelName(m.model)) + "</span>";
		else if (mine && m.price) meta = '<span class="ai-meta">' + esc(m.price) + " HBD · " + esc(modelName(m.model)) + " · " + esc(T(A.LENGTHS[m.len] || "")) + (m.memo ? ' · <a href="' + (mock ? "#" : "https://hivehub.dev/@" + esc(m.acct || "") + "/wallet") + '" target="_blank" rel="noopener" title="' + esc(T("Payment memo")) + '">' + esc(m.memo) + "</a>" : "") + "</span>";
		var mf = mine && m.files && m.files.length ? '<div class="ai-mfiles">' + m.files.map(function (f) {
			return f.t === "img" ? '<img data-fk="' + esc(f.id) + '" alt="' + esc(f.name || T("picture")) + '" title="' + esc(f.name || "") + '">' :
				'<span class="ai-file"><span class="ai-fic" aria-hidden="true">📄</span><span class="ai-fname">' + esc(f.name || "file.pdf") + (f.pages ? " · " + (f.pages === 1 ? T("{n} page", { n: 1 }) : T("{n} pages", { n: f.pages })) : "") + "</span></span>";
		}).join("") + "</div>" : "";
		var body = mine ? mf + (m.content ? '<div class="ai-text ai-plain">' + esc(m.content) + "</div>" : "") : '<div class="ai-text ai-md">' + (m.content ? md(m.content) : m.error ? "" : m.thinking ? '<p class="ai-thinking">' + T("Thinking…") + '</p>' : '<p class="ai-thinking">' + T("Waiting for the answer…") + '</p>') + "</div>";
		var foot = "";
		if (!mine) {
			if (m.stop === "max_tokens" && A.isLocal(m.model)) foot += '<p class="ai-note">' + T('The answer reached its length. Send "continue" for more, or pick a longer answer.') + '</p>';
			else if (m.stop === "max_tokens") foot += '<p class="ai-note">' + T('The answer reached the length you paid for. Send "continue" for more, or pick a longer answer.') + '</p>';
			if (m.stop === "stopped") foot += '<p class="ai-note">' + T("Stopped.") + '</p>';
			if (m.stop === "refusal") foot += '<p class="ai-note">' + T("The AI declined to answer this.") + '</p>';
			if (m.error) foot += '<p class="ai-note ai-err">' + esc(T(m.error)) + "</p>" + (m.retryId ? '<button type="button" class="tu-btn tu-btn--primary" data-retry="' + i + '">' + T("Try again (free)") + '</button>' : "");
			if (m.content && !m.pending) foot += '<div class="ai-macts"><button type="button" class="ai-mini" data-copy="' + i + '">' + T("Copy answer") + '</button><span class="ai-openin">' + T("Open in:") +
				' <button type="button" class="ai-mini" data-open="text" data-oi="' + i + '" title="' + esc(T("Formatted, with Read aloud and Print to PDF")) + '">' + T("Text Viewer") + '</button>' +
				'<button type="button" class="ai-mini" data-open="docx" data-oi="' + i + '" title="' + esc(T("A Word document of this answer")) + '">' + T("Word") + '</button>' +
				'<button type="button" class="ai-mini" data-open="pdf" data-oi="' + i + '" title="' + esc(T("A PDF of this answer, with its equations and charts")) + '">PDF</button>' +
				(R && R.texList(m.content).length ? '<button type="button" class="ai-mini" data-open="latex" data-oi="' + i + '" title="' + esc(T("Open the equations in MES LaTeX Render")) + '">LaTeX</button>' : "") + "</span></div>";
		}
		if (!mine && m.old && m.old.length) foot += m.old.slice().reverse().map(function (o) {
			return '<details class="ai-old"><summary>' + T("Earlier answer: {name}", { name: esc(modelName(o.model)) }) + (o.cost ? " · " + costText(o.cost) : "") + '</summary><div class="ai-text ai-md">' + md(o.content) + "</div></details>";
		}).join("");
		return '<div class="ai-m ' + (mine ? "ai-m--me" : "ai-m--ai") + '" data-i="' + i + '"><div class="ai-who">' + (mine ? T("You") : "MES AI") + meta + "</div>" + body + foot + "</div>";
	}
	var elCache = new WeakMap();
	function msgKey(m, i) { return [i, m.role, (m.content || "").length, (m.content || "").slice(-24), m.pending ? 1 : 0, m.thinking ? 1 : 0, m.error || "", m.retryId || "", m.stop || "", m.price || "", (m.files || []).length, m.model || "", m.cost || "", (m.old || []).length, mdReady ? 1 : 0].join("\u0001"); }
	function msgEl(m, i) {
		var k = msgKey(m, i), c = elCache.get(m);
		if (c && c.k === k) return c.el;
		var d = document.createElement("div"); d.innerHTML = renderMsg(m, i);
		var el = d.firstChild; if (m.pending) el.setAttribute("data-pending", "1"); addCopyButtons(el, m); paintMsgFiles(el);
		elCache.set(m, { k: k, el: el });
		return el;
	}
	function renderLog() {
		var c = cur(), log = $("ai-log");
		var nearEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
		if (!c.msgs.length) {
			var freeM = A.isLocal(S.model) || A.MODELS[S.model].free;
			log.innerHTML = '<div class="ai-empty"><p>' + (S.auto ? T("<b>Ask anything.</b> Auto tries the free models first. A paid model is only used when you approve its price.") : freeM ? T("<b>Ask anything.</b> This model is free. Bigger models are in the Model list under the box, each with its price shown before you send.") : T("<b>Ask anything.</b> Each message is paid on its own; the price is next to the Send button.")) + '</p><p class="ai-try">' + T("Try:") +
				' <button type="button" class="ai-mini" data-ex="' + esc(T("Explain recursion with a short JavaScript example.")) + '">' + T("Explain recursion") + '</button>' +
				' <button type="button" class="ai-mini" data-ex="' + esc(T("Write a polite email asking my landlord to fix the heating.")) + '">' + T("Write an email") + '</button>' +
				' <button type="button" class="ai-mini" data-ex="' + esc(T("What is the derivative of x^2 sin x? Show the steps.")) + '">' + T("Derivative steps") + '</button>' +
				' <button type="button" class="ai-mini" data-ex="' + esc(T("Fix the spelling and grammar of this text and make it clearer:")) + ' " data-exend="1">' + T("Fix my writing") + '</button>' +
				' <button type="button" class="ai-mini" data-ex="' + esc(T("Make a picture of a cozy cabin in the snow at night.")) + '">' + T("Make a picture") + '</button></p></div>';
		} else {
			// each message is built once and kept (typeset math, sorted tables and charts survive the next repaint); only a changed one is rebuilt
			var els = c.msgs.map(msgEl), be = betterEl();
			if (be) els.push(be);
			if (log.querySelector(".ai-empty")) log.innerHTML = "";
			var kids = [].slice.call(log.children);
			if (kids.length !== els.length || kids.some(function (k, j) { return k !== els[j]; })) { els.forEach(function (e, j) { if (log.children[j] !== e) log.insertBefore(e, log.children[j] || null); }); while (log.children.length > els.length) log.lastChild.remove(); }
		}
		if (nearEnd || busy) log.scrollTop = log.scrollHeight;
		if (R) R.typeset(log);
		paintChats();
	}
	/* ---------- the chat list (2026-11-20): search, pinned on top, folders, rename / move / delete with Undo, sort, left or right ---------- */
	// S.folders = [{n: name, c: collapsed}], S.csort = "recent" | "old" | "name", S.side = "l" | "r", S.sideOff = list hidden (wide view)
	if (!Array.isArray(S.folders)) S.folders = [];
	if (["recent", "old", "name"].indexOf(S.csort) < 0) S.csort = "recent";
	if (S.side !== "r") S.side = "l";
	var cq = "", menuFor = null, renaming = null, narrowOpen = {}, dragId = null;
	function folderNames() { return S.folders.map(function (f) { return f.n; }); }
	function ensureFolder(n) { n = A.cleanFolder(n); if (n && folderNames().indexOf(n) < 0) S.folders.push({ n: n, c: false }); return n; }
	S.chats.forEach(function (c) { if (c.folder) ensureFolder(c.folder); });
	function touch(c) { c.mt = Date.now(); }
	function when(t) {
		if (!t) return "";
		var d = new Date(t), now = new Date(), day = 864e5;
		if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(LOC, { hour: "numeric", minute: "2-digit" });
		if (now - d < 6 * day) return d.toLocaleDateString(LOC, { weekday: "short" });
		return d.toLocaleDateString(LOC, d.getFullYear() === now.getFullYear() ? { month: "short", day: "numeric" } : { year: "numeric", month: "short", day: "numeric" });
	}
	function sorted(list) {
		var by = S.csort === "name" ? function (a, b) { return a.title.localeCompare(b.title, LOC, { numeric: true, sensitivity: "base" }); } : S.csort === "old" ? function (a, b) { return a.at - b.at; } : function (a, b) { return b.at - a.at; };
		return list.slice().sort(by);
	}
	function norm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
	// a search hit: every word must be in the title or the messages; returns a short snippet around the first word found in the text
	function hit(c, words) {
		var title = norm(c.title), text = c.msgs.map(function (m) { return m.content || ""; }).join("\n"), nt = norm(text);
		if (!words.every(function (w) { return title.indexOf(w) >= 0 || nt.indexOf(w) >= 0; })) return null;
		var w0 = words.filter(function (w) { return title.indexOf(w) < 0 && nt.indexOf(w) >= 0; })[0] || words.filter(function (w) { return nt.indexOf(w) >= 0; })[0];
		if (!w0) return { snip: "" };
		var at = nt.indexOf(w0), a = Math.max(0, at - 40), b = Math.min(text.length, at + w0.length + 60);
		return { snip: (a ? "…" : "") + text.slice(a, b).replace(/\s+/g, " ") + (b < text.length ? "…" : ""), w: words };
	}
	function mark(s, words) { // escaped text with the searched words marked
		var e = esc(s); if (!words || !words.length) return e;
		words.forEach(function (w) { if (w.length < 2) return; e = e.replace(new RegExp("(" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/&/g, "&amp;").replace(/</g, "&lt;") + ")", "gi"), "<mark>$1</mark>"); });
		return e;
	}
	function rowHtml(c, h, words) {
		var n = Math.ceil(c.msgs.length / 2), isCur = c.id === S.cur;
		var title = renaming === c.id ? '<input class="ai-crename" type="text" maxlength="120" value="' + esc(c.title) + '" aria-label="' + esc(T("Chat name")) + '">' : '<span class="ai-ctitle">' + mark(c.title, words) + "</span>";
		var sub = (n ? (n === 1 ? T("{n} message", { n: 1 }) : T("{n} messages", { n: n })) + " · " : "") + esc(when(c.at)) + (words && c.folder ? " · 📁 " + esc(c.folder) : "");
		var row = '<div class="ai-crow' + (isCur ? " is-cur" : "") + '" role="listitem" data-cid="' + esc(c.id) + '" draggable="' + (renaming === c.id ? "false" : "true") + '">' +
			(renaming === c.id ? '<div class="ai-copen">' + title + '</div>' : '<button type="button" class="ai-copen" data-copen="' + esc(c.id) + '"' + (isCur ? ' aria-current="true"' : "") + ">" + title + '<span class="ai-csub">' + sub + "</span>" + (h && h.snip ? '<span class="ai-csnip">' + mark(h.snip, words) + "</span>" : "") + "</button>") +
			'<button type="button" class="ai-cic ai-cpin" data-cpin="' + esc(c.id) + '" aria-pressed="' + !!c.pin + '" title="' + esc(c.pin ? T("Unpin") : T("Pin to the top")) + '" aria-label="' + esc(c.pin ? T("Unpin") : T("Pin to the top")) + '">📌</button>' +
			'<button type="button" class="ai-cic" data-cmore="' + esc(c.id) + '" aria-haspopup="true" aria-expanded="' + (menuFor === c.id) + '" title="' + esc(T("More")) + '" aria-label="' + esc(T("More for {title}", { title: c.title })) + '">⋯</button></div>';
		if (menuFor === c.id) {
			row += '<div class="ai-cmenu" role="menu">' +
				'<button type="button" role="menuitem" data-cact="rename">✎ ' + T("Rename") + "</button>" +
				'<button type="button" role="menuitem" data-cact="pin">📌 ' + (c.pin ? T("Unpin") : T("Pin to the top")) + "</button>" +
				'<label class="ai-cmove"><span>📁 ' + T("Move to") + '</span><select data-cmove data-native><option value="">' + esc(T("No folder")) + "</option>" + folderNames().map(function (f) { return '<option value="' + esc(f) + '"' + (c.folder === f ? " selected" : "") + ">" + esc(f) + "</option>"; }).join("") + '<option value="\u0001new">' + esc(T("New folder…")) + "</option></select></label>" +
				'<button type="button" role="menuitem" data-cact="del" class="ai-cdel">🗑 ' + T("Delete") + "</button></div>";
		}
		return row;
	}
	function paintChats() {
		var box = $("ai-clist"); if (!box) return;
		var words = norm(cq).split(/\s+/).filter(Boolean), html = [];
		if (words.length) {
			var hits = sorted(S.chats).map(function (c) { return { c: c, h: hit(c, words) }; }).filter(function (x) { return x.h; });
			html.push('<p class="ai-cnote">' + (hits.length ? (hits.length === 1 ? T("{n} chat found", { n: 1 }) : T("{n} chats found", { n: hits.length })) : T("No chat has that.")) + "</p>");
			hits.forEach(function (x) { html.push(rowHtml(x.c, x.h, words)); });
		} else {
			var pins = sorted(S.chats.filter(function (c) { return c.pin; }));
			if (pins.length) { html.push('<div class="ai-chead">📌 ' + T("Pinned") + "</div>"); pins.forEach(function (c) { html.push(rowHtml(c)); }); }
			var fnames = S.folders.slice().sort(function (a, b) { return a.n.localeCompare(b.n, LOC, { numeric: true, sensitivity: "base" }); });
			fnames.forEach(function (f) {
				var inF = sorted(S.chats.filter(function (c) { return c.folder === f.n && !c.pin; })), all = S.chats.filter(function (c) { return c.folder === f.n; }).length;
				html.push('<div class="ai-fhead" data-fold="' + esc(f.n) + '"><button type="button" class="ai-ftog" data-ftog="' + esc(f.n) + '" aria-expanded="' + !f.c + '"><span class="ai-fcar" aria-hidden="true">' + (f.c ? "▸" : "▾") + "</span> 📁 " + esc(f.n) + ' <span class="ai-fn">' + all + "</span></button>" +
					'<button type="button" class="ai-cic" data-fren="' + esc(f.n) + '" title="' + esc(T("Rename folder")) + '" aria-label="' + esc(T("Rename folder")) + '">✎</button>' +
					'<button type="button" class="ai-cic" data-fdel="' + esc(f.n) + '" title="' + esc(T("Delete folder (its chats stay)")) + '" aria-label="' + esc(T("Delete folder (its chats stay)")) + '">✕</button></div>');
				if (!f.c) { html.push('<div class="ai-fbody" data-fold="' + esc(f.n) + '">'); inF.forEach(function (c) { html.push(rowHtml(c)); }); if (!inF.length) html.push('<p class="ai-cnote">' + T("Empty: drag chats here, or use ⋯ › Move to.") + "</p>"); html.push("</div>"); }
			});
			var rest = sorted(S.chats.filter(function (c) { return !c.pin && !(c.folder && folderNames().indexOf(c.folder) >= 0); }));
			if ((pins.length || fnames.length) && (rest.length || dragId !== null)) html.push('<div class="ai-chead" data-fold="">💬 ' + T("Chats") + "</div>");
			else if (pins.length || fnames.length) html.push('<div class="ai-chead ai-chead--drop" data-fold="">💬 ' + T("Chats") + "</div>");
			html.push('<div class="ai-fbody" data-fold="">'); rest.forEach(function (c) { html.push(rowHtml(c)); }); html.push("</div>");
		}
		box.innerHTML = html.join("");
		var ct = cur(); $("ai-curtitle").textContent = ct.msgs.length ? ct.title : "";
		$("ai-sidebtn").querySelector(".ai-cn").textContent = S.chats.filter(function (c) { return c.msgs.length; }).length || "";
		var ri = box.querySelector(".ai-crename"); if (ri) { ri.focus(); ri.select(); }
		if (menuFor) { var mm = box.querySelector(".ai-cmenu button"); if (mm && document.activeElement && document.activeElement.closest && !document.activeElement.closest(".ai-cmenu")) mm.focus(); }
	}
	function openChat(id) { if (busy) return; S.cur = id; menuFor = null; save(); if (narrowOpen["ai-chat"]) { narrowOpen["ai-chat"] = false; paintSide(); } renderLog(); paintPrice(); }
	function byId(id) { return S.chats.filter(function (c) { return c.id === id; })[0]; }

	// Undo for deletes: the removed chat (or folder) is put back exactly where it was
	var undoT = null;
	function undoBar(text, undo) {
		var u = $("ai-undo"); clearTimeout(undoT);
		u.innerHTML = '<span></span><button type="button" class="tu-btn tu-btn--ghost">' + T("Undo") + '</button><button type="button" class="ai-cic" aria-label="' + esc(T("Close")) + '">✕</button>';
		u.firstChild.textContent = text; u.hidden = false;
		u.children[1].onclick = function () { u.hidden = true; undo(); };
		u.children[2].onclick = function () { u.hidden = true; };
		undoT = setTimeout(function () { u.hidden = true; }, 8000);
	}
	function delChat(id) {
		var i = -1; S.chats.forEach(function (c, j) { if (c.id === id) i = j; });
		if (i < 0 || busy) return;
		var c = S.chats[i], wasCur = S.cur === id;
		S.chats.splice(i, 1); if (wasCur) S.cur = null; menuFor = null; save(); renderLog(); paintPrice();
		if (!c.msgs.length) return;
		undoBar(T('Deleted "{title}".', { title: c.title.slice(0, 40) }), function () { S.chats.splice(Math.min(i, S.chats.length), 0, c); if (wasCur) S.cur = c.id; save(); renderLog(); paintPrice(); });
	}
	function askFolder(def) { var n = prompt(T("Folder name"), def || ""); return n == null ? null : A.cleanFolder(n); }
	function moveTo(c, f) { c.folder = f || undefined; if (!f) delete c.folder; touch(c); save(); paintChats(); }

	$("ai-csearch").addEventListener("input", function () { cq = this.value; menuFor = null; paintChats(); });
	$("ai-csearch").addEventListener("keydown", function (e) { if (e.key === "Escape" && this.value) { e.preventDefault(); this.value = cq = ""; paintChats(); } if (e.key === "Enter") { var f = $("ai-clist").querySelector("[data-copen]"); if (f) openChat(f.dataset.copen); } });
	$("ai-csort").value = S.csort;
	$("ai-csort").addEventListener("change", function () { S.csort = this.value; save(); paintChats(); });
	$("ai-addfolder").addEventListener("click", function () { var n = askFolder(); if (!n) return; ensureFolder(n); save(); paintChats(); });
	$("ai-clist").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		var d = b.dataset;
		if (d.copen) openChat(d.copen);
		else if (d.cpin) { var c = byId(d.cpin); if (c) { c.pin = !c.pin; if (!c.pin) delete c.pin; touch(c); save(); paintChats(); } }
		else if (d.cmore) { menuFor = menuFor === d.cmore ? null : d.cmore; paintChats(); }
		else if (d.cact) {
			var c2 = byId(menuFor); if (!c2) return;
			if (d.cact === "rename") { renaming = c2.id; menuFor = null; paintChats(); }
			if (d.cact === "pin") { c2.pin = !c2.pin; if (!c2.pin) delete c2.pin; touch(c2); menuFor = null; save(); paintChats(); }
			if (d.cact === "del") delChat(c2.id);
		}
		else if (d.ftog) { S.folders.forEach(function (f) { if (f.n === d.ftog) f.c = !f.c; }); save(); paintChats(); }
		else if (d.fren) {
			var n = askFolder(d.fren); if (!n || n === d.fren) return;
			var other = folderNames().indexOf(n) >= 0;
			S.folders = S.folders.filter(function (f) { return !(other && f.n === d.fren); }); S.folders.forEach(function (f) { if (f.n === d.fren) f.n = n; });
			S.chats.forEach(function (c) { if (c.folder === d.fren) { c.folder = n; touch(c); } }); save(); paintChats();
		}
		else if (d.fdel) {
			var fi = -1; S.folders.forEach(function (f, j) { if (f.n === d.fdel) fi = j; });
			if (fi < 0) return;
			var fo = S.folders[fi], members = S.chats.filter(function (c) { return c.folder === fo.n; });
			S.folders.splice(fi, 1); members.forEach(function (c) { delete c.folder; touch(c); }); save(); paintChats();
			undoBar(T('Deleted the folder "{name}" (its chats are under Chats).', { name: fo.n }), function () { S.folders.splice(fi, 0, fo); members.forEach(function (c) { c.folder = fo.n; touch(c); }); save(); paintChats(); });
		}
	});
	$("ai-clist").addEventListener("change", function (e) {
		if (!e.target.matches("[data-cmove]")) return;
		var c = byId(menuFor), v = e.target.value; if (!c) return;
		if (v === "\u0001new") { v = askFolder(); if (!v) { paintChats(); return; } ensureFolder(v); }
		menuFor = null; moveTo(c, v);
	});
	$("ai-clist").addEventListener("dblclick", function (e) { var r = e.target.closest("[data-copen]"); if (r && !busy) { renaming = r.dataset.copen; paintChats(); } });
	$("ai-clist").addEventListener("keydown", function (e) {
		if (e.target.matches(".ai-crename")) {
			if (e.key === "Enter") { e.preventDefault(); commitRename(e.target); }
			if (e.key === "Escape") { e.preventDefault(); renaming = null; paintChats(); }
			return;
		}
		if (e.key === "F2") { var r = e.target.closest("[data-cid]"); if (r) { renaming = r.dataset.cid; paintChats(); } }
		if (e.key === "Delete" && e.target.matches("[data-copen]")) delChat(e.target.dataset.copen);
		if (e.key === "Escape" && menuFor) { var id = menuFor; menuFor = null; paintChats(); var mb = $("ai-clist").querySelector('[data-cmore="' + id + '"]'); if (mb) mb.focus(); }
		if ((e.key === "ArrowDown" || e.key === "ArrowUp") && e.target.matches("[data-copen]")) {
			var all = [].slice.call($("ai-clist").querySelectorAll("[data-copen]")), k = all.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
			if (all[k]) { e.preventDefault(); all[k].focus(); }
		}
	});
	function commitRename(inp) {
		if (!renaming) return;
		var c = byId(renaming), v = inp.value.replace(/\s+/g, " ").trim().slice(0, 120);
		renaming = null;
		if (c && v && v !== c.title) { c.title = v; touch(c); save(); }
		setTimeout(paintChats, 0);
	}
	$("ai-clist").addEventListener("focusout", function (e) { if (e.target.matches(".ai-crename")) commitRename(e.target); });
	// drag a chat onto a folder (or onto "Chats" to take it out)
	$("ai-clist").addEventListener("dragstart", function (e) { var r = e.target.closest("[data-cid]"); if (!r) return; dragId = r.dataset.cid; e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", byId(dragId).title); } catch (x) {} r.classList.add("is-drag"); });
	$("ai-clist").addEventListener("dragend", function () { dragId = null; [].forEach.call($("ai-clist").querySelectorAll(".is-drag, .is-over"), function (x) { x.classList.remove("is-drag", "is-over"); }); });
	$("ai-clist").addEventListener("dragover", function (e) { var t = dragId && e.target.closest("[data-fold]"); if (!t) return; e.preventDefault(); [].forEach.call($("ai-clist").querySelectorAll(".is-over"), function (x) { if (x !== t) x.classList.remove("is-over"); }); t.classList.add("is-over"); });
	$("ai-clist").addEventListener("drop", function (e) { var t = dragId && e.target.closest("[data-fold]"); if (!t) return; e.preventDefault(); var c = byId(dragId); if (c) moveTo(c, t.dataset.fold); });
	document.addEventListener("click", function (e) { if (menuFor && !e.target.closest(".ai-cmenu, [data-cmore]")) { menuFor = null; paintChats(); } });

	// the list on the left or the right, shown or hidden; under ~720 px wide it folds above the chat (☰ opens it).
	// The Pictures and Videos tabs have the same side list (2026-11-21): one shared choice (S.side, S.sideOff) for all three tabs.
	var PANELS = ["ai-chat", "ai-img", "ai-vid"];
	function narrowOf(id) { return $(id).classList.contains("ai-narrow"); }
	function paintSide() {
		PANELS.forEach(function (id) {
			var ch = $(id), n = narrowOf(id), open = n ? !!narrowOpen[id] : !S.sideOff, fl = ch.querySelector("[data-flip]");
			ch.classList.toggle("ai-side-r", S.side === "r"); ch.classList.toggle("ai-side-off", !open);
			ch.querySelector("[data-side]").setAttribute("aria-expanded", open);
			fl.hidden = n;
			fl.title = S.side === "r" ? T("Put the list on the left") : T("Put the list on the right");
			fl.setAttribute("aria-label", fl.title);
		});
	}
	/* list width (2026-12-01): a grip on the list's inner edge; drag (mouse / touch / pen), arrow keys (Shift = bigger steps),
	   double-click or Enter = back to the normal width. One width for all three tabs, kept in localStorage. */
	var LS_SW = "mes-ai:sw", sideW = 0; try { sideW = +localStorage.getItem(LS_SW) || 0; } catch (e) {}
	function swMax(ch) { var w = ch.querySelector(".ai-wrap").clientWidth || 1200; return Math.max(200, Math.min(700, w - 340)); }
	function setSideW(px, ch, keep) {
		var root = $("ai") || document.getElementById("ai");
		if (!px) { sideW = 0; root.style.removeProperty("--ai-sw"); }
		else { sideW = Math.round(Math.max(180, Math.min(swMax(ch), px))); root.style.setProperty("--ai-sw", sideW + "px"); }
		document.querySelectorAll("#ai .ai-sgrip").forEach(function (g) { g.setAttribute("aria-valuenow", sideW || Math.round(g.parentNode.getBoundingClientRect().width)); });
		if (keep) try { if (sideW) localStorage.setItem(LS_SW, sideW); else localStorage.removeItem(LS_SW); } catch (e) {}
	}
	if (sideW) setSideW(sideW, $("ai-chat"));
	PANELS.forEach(function (id) {
		var ch = $(id), side = ch.querySelector(".ai-side"); if (!side) return;
		var g = document.createElement("div"); g.className = "ai-sgrip"; g.tabIndex = 0;
		g.setAttribute("role", "separator"); g.setAttribute("aria-orientation", "vertical"); g.setAttribute("aria-valuemin", "180");
		g.title = T("Drag to make the list wider or narrower"); g.setAttribute("aria-label", g.title);
		side.appendChild(g);
		var cur = function () { return side.getBoundingClientRect().width; };
		g.addEventListener("pointerdown", function (e) {
			if (e.button) return; e.preventDefault(); g.setPointerCapture(e.pointerId);
			var x0 = e.clientX, w0 = cur(), dir = S.side === "r" ? -1 : 1, root = document.getElementById("ai");
			g.classList.add("is-drag"); root.classList.add("ai-sdrag");
			var mv = function (ev) { setSideW(w0 + dir * (ev.clientX - x0), ch); };
			var up = function () { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); g.classList.remove("is-drag"); root.classList.remove("ai-sdrag"); setSideW(sideW, ch, true); };
			g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
		});
		g.addEventListener("dblclick", function () { setSideW(0, ch, true); });
		g.addEventListener("keydown", function (e) {
			var st = e.shiftKey ? 64 : 16, dir = S.side === "r" ? -1 : 1;
			if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setSideW(cur() + (e.key === "ArrowRight" ? st : -st) * dir, ch, true); }
			else if (e.key === "Enter" || e.key === "Home") { e.preventDefault(); setSideW(0, ch, true); }
		});
	});
	PANELS.forEach(function (id) {
		var ch = $(id), last = null;
		ch.querySelector("[data-side]").addEventListener("click", function () {
			if (narrowOf(id)) narrowOpen[id] = !narrowOpen[id]; else { S.sideOff = !S.sideOff; save(); }
			paintSide();
			if (!ch.classList.contains("ai-side-off")) { var se = ch.querySelector(".ai-csearch"); if (se) se.focus(); }
		});
		ch.querySelector("[data-flip]").addEventListener("click", function () { S.side = S.side === "r" ? "l" : "r"; save(); paintSide(); });
		function fit() { var w = ch.clientWidth; if (!w) return; var n = w < 720; if (n !== last) { last = n; ch.classList.toggle("ai-narrow", n); paintSide(); } }
		if (window.ResizeObserver) new ResizeObserver(fit).observe(ch); else window.addEventListener("resize", fit);
		fit();
	});
	paintSide();
	$("ai-snew").addEventListener("click", function () { $("ai-new").click(); });
	$("ai-new").addEventListener("click", function () { if (busy) return; var c = cur(); if (c.msgs.length) newChat(); if (cq) { cq = $("ai-csearch").value = ""; } renderLog(); paintPrice(); $("ai-in").focus(); });
	/* ---------- recipes (2026-11-30): pick a ready-made job, fill in a few boxes, and the page writes the message (or the picture prompt).
	   The prompt text stays English on purpose: systemFor() already tells the model to answer in the page's language, and what the
	   person types goes in as they wrote it. Option values are English too (they go into the prompt); only their labels are translated. ---------- */
	var RECIPES = [
		{ id: "email", ic: "✉️", name: T("Email"), f: [["to", T("To whom? (e.g. my landlord, a teacher)")], ["about", T("What is it about?"), "area"], ["tone", "", [["friendly", T("friendly")], ["formal", T("formal")], ["firm", T("firm")]]]],
			p: "Write a {tone} email to {to} about the following. Give it a subject line, keep it clear and short.\n\n{about}" },
		{ id: "reply", ic: "↩️", name: T("Reply to a message"), f: [["msg", T("Paste the message you got"), "area"], ["want", T("What do you want to say back?"), "area"]],
			p: "Write a reply to the message below. What I want to say: {want}\nKeep it natural and polite, in the same tone as the message.\n\nThe message:\n{msg}" },
		{ id: "cover", ic: "💼", name: T("Cover letter"), f: [["job", T("Job title")], ["company", T("Company")], ["me", T("Your experience and skills"), "area"]],
			p: "Write a one-page cover letter for the job \"{job}\" at {company}. Use only what is true from my background below, sound confident but not boastful, and end with a short call to action.\n\nMy background:\n{me}" },
		{ id: "summary", ic: "📝", name: T("Summarize"), f: [["text", T("Paste the text"), "area"], ["len", "", [["3 bullet points", T("3 bullet points")], ["one short paragraph", T("one short paragraph")], ["a detailed summary with headings", T("a detailed summary")]]]],
			p: "Summarize the text below as {len}. Keep the key facts and numbers.\n\n{text}" },
		{ id: "explain", ic: "💡", name: T("Explain simply"), f: [["topic", T("What should be explained?")], ["level", "", [["a 10-year-old", T("a 10-year-old")], ["a teenager", T("a teenager")], ["an adult beginner", T("an adult beginner")], ["an expert", T("an expert")]]]],
			p: "Explain {topic} to {level}. Use a short everyday example, then sum it up in one sentence." },
		{ id: "social", ic: "📣", name: T("Social media post"), f: [["topic", T("What is the post about?"), "area"], ["plat", "", [["X", "X"], ["Hive", "Hive"], ["Instagram", "Instagram"], ["LinkedIn", "LinkedIn"], ["Facebook", "Facebook"]]]],
			p: "Write a {plat} post about the following, in the style that works on {plat}, with a few fitting hashtags. Give 3 versions.\n\n{topic}" },
		{ id: "quiz", ic: "🎓", name: T("Quiz me"), f: [["topic", T("Topic to study")]],
			p: "Make 5 multiple-choice quiz questions about {topic}, from easy to hard. List the answers with a one-line explanation at the end, under a heading \"Answers\"." },
		{ id: "color", ic: "🖍️", name: T("Coloring page"), pic: true, f: [["subject", T("What should be on the page?")]],
			p: "A black and white coloring book page of {subject}, thick clean outlines, no shading, no grey, plain white background, simple shapes that are easy to color" },
		{ id: "thumb", ic: "🖼️", name: T("Video thumbnail"), pic: true, f: [["title", T("Video title")], ["subject", T("What should the picture show?")]],
			p: "A bold, eye-catching YouTube video thumbnail, 16:9: {subject}. Big readable title text: \"{title}\". High contrast, bright colors, clean background" }
	];
	// "📄 Science paper" (2026-12-26, paper.js): English page only, and only where the script is loaded (the apps have their own file reading)
	var PAPER = LANG === "en" && window.AIPaper ? window.AIPaper({
		attach: function (file) { var n = PEND.length; return Promise.resolve(addFiles([file])).then(function () { return PEND.length > n; }); },
		fill: function (text, way, note) {
			recOpen = null; paintRecipes();
			// the free way goes out as plain text, which every model reads; the whole PDF needs a model that sees files (Auto asks one, price first)
			if (way === "whole" && !S.auto && A.MODELS[S.model].text) { S.auto = true; try { autoResolve(); } catch (e) {} }
			var ta = $("ai-in"); ta.value = text; ta.dispatchEvent(new Event("input")); paintPrice(); ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0; ta.scrollIntoView({ block: "center", behavior: "smooth" });
			msg(note || "The paper is attached. The price is next to the Send button.");
		}
	}) : null;
	var recOpen = null, LS_RHIDE = "mes-ai:rechide";
	var recHide = false; try { recHide = localStorage.getItem(LS_RHIDE) === "1"; } catch (e) {}
	function paintRecipes() {
		var box = $("ai-recipes"); if (!box) return;
		var r = RECIPES.filter(function (x) { return x.id === recOpen; })[0];
		var tip = esc(T("Pick a recipe: fill in a few boxes and MES AI writes the message for you."));
		// hide / show (2026-12-01): folded = just the "📋 Recipes ▸" button, so the row takes one short line; choice in localStorage
		if (recHide) { box.innerHTML = '<div class="ai-rrow"><button type="button" class="ai-mini ai-rtog" data-rshow aria-expanded="false" title="' + tip + '">' + T("📋 Recipes") + ' <span aria-hidden="true">▸</span></button></div>'; return; }
		var h = '<div class="ai-rrow"><span class="ai-rlbl" title="' + tip + '">' + T("📋 Recipes") + "</span>" +
			RECIPES.map(function (x) { return '<button type="button" class="ai-mini ai-rchip" data-rec="' + x.id + '" aria-pressed="' + (x.id === recOpen) + '"><span aria-hidden="true">' + x.ic + "</span> " + esc(x.name) + "</button>"; }).join("") +
			(PAPER ? '<button type="button" class="ai-mini ai-rchip" data-rec="paper" aria-pressed="' + (recOpen === "paper") + '"><span aria-hidden="true">📄</span> Science paper</button>' : "") +
			'<button type="button" class="ai-mini ai-rtog" data-rhide aria-expanded="true"><span aria-hidden="true">◂</span> ' + T("Hide") + "</button></div>";
		if (recOpen === "paper" && PAPER) { box.innerHTML = h + PAPER.form(); PAPER.bind(box); return; }
		if (r) {
			h += '<form class="ai-rform" data-rform="' + r.id + '">' + r.f.map(function (f) {
				if (Array.isArray(f[2])) return '<div class="ai-rseg" role="group">' + f[2].map(function (o, i) { return '<label><input type="radio" name="rec-' + f[0] + '" value="' + esc(o[0]) + '"' + (i ? "" : " checked") + "> <span>" + esc(o[1]) + "</span></label>"; }).join("") + "</div>";
				return f[2] === "area" ? '<textarea class="tu-input" name="' + f[0] + '" rows="3" placeholder="' + esc(f[1]) + '" aria-label="' + esc(f[1]) + '"></textarea>'
					: '<input class="tu-input" type="text" name="' + f[0] + '" placeholder="' + esc(f[1]) + '" aria-label="' + esc(f[1]) + '">';
			}).join("") + '<div class="ai-ract"><button type="submit" class="tu-btn tu-btn--primary">' + (r.pic ? T("Use it in Picture") : T("Fill in the message")) + '</button> <button type="button" class="tu-btn tu-btn--ghost" data-rclose>' + T("✕ Close") + "</button>" +
				'<span class="ai-sub">' + (r.pic ? T("You can change the picture description before you make it.") : T("You can change the message before you send it.")) + "</span></div></form>";
		}
		box.innerHTML = h;
		var first = box.querySelector(".ai-rform input[type=text], .ai-rform textarea"); if (first && r) first.focus();
	}
	$("ai-recipes").addEventListener("click", function (e) {
		if (e.target.closest("[data-rhide], [data-rshow]")) {
			recHide = !!e.target.closest("[data-rhide]"); recOpen = null;
			try { if (recHide) localStorage.setItem(LS_RHIDE, "1"); else localStorage.removeItem(LS_RHIDE); } catch (x) {}
			paintRecipes(); var t = $("ai-recipes").querySelector(".ai-rtog"); if (t) t.focus(); return;
		}
		var b = e.target.closest("[data-rec]");
		if (b) { recOpen = recOpen === b.dataset.rec ? null : b.dataset.rec; paintRecipes(); return; }
		if (e.target.closest("[data-rclose]")) { recOpen = null; paintRecipes(); }
	});
	// /ai?paper=1706.03762 (or ?paper=1) opens the science paper form
	(function () { var q = new URLSearchParams(location.search).get("paper"); if (q == null || !PAPER) return; recHide = false; recOpen = "paper"; setTimeout(function () { paintRecipes(); var i = $("ai-recipes").querySelector("[name=url]"); if (i && window.MESPaper.arxiv(q)) i.value = q; $("ai-recipes").scrollIntoView({ block: "center" }); }, 0); })();
	$("ai-recipes").addEventListener("submit", function (e) {
		e.preventDefault();
		if (e.target.hasAttribute("data-pform")) return;
		var form = e.target, r = RECIPES.filter(function (x) { return x.id === form.dataset.rform; })[0]; if (!r) return;
		var v = {}, empty = null;
		r.f.forEach(function (f) {
			if (Array.isArray(f[2])) { var c = form.querySelector('input[name="rec-' + f[0] + '"]:checked'); v[f[0]] = c ? c.value : f[2][0][0]; }
			else { var el = form.querySelector('[name="' + f[0] + '"]'); v[f[0]] = el.value.trim(); if (!v[f[0]] && !empty) empty = el; }
		});
		if (empty) { empty.focus(); msg(T("Fill in every box first."), "err"); return; }
		var text = r.p.replace(/\{(\w+)\}/g, function (x, k) { return v[k] != null ? v[k] : x; });
		recOpen = null; paintRecipes();
		if (r.pic) {
			if ($("ai-tab-img")) $("ai-tab-img").click();
			var pr = $("ai-prompt"); pr.value = text; paintPrice(); pr.focus(); pr.scrollIntoView({ block: "center", behavior: "smooth" });
		} else {
			var ta = $("ai-in"); ta.value = text; ta.dispatchEvent(new Event("input")); paintPrice(); ta.focus(); ta.setSelectionRange(0, 0); ta.scrollIntoView({ block: "center", behavior: "smooth" });
		}
	});
	paintRecipes();
	$("ai-log").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		if (b.dataset.ex) { var ta = $("ai-in"); ta.value = b.dataset.exend ? b.dataset.ex.trim() + "\n\n" : b.dataset.ex; paintPrice(); ta.focus(); if (b.dataset.exend) ta.setSelectionRange(ta.value.length, ta.value.length); }
		if (b.dataset.copy) copy(cur().msgs[+b.dataset.copy].content, b);
		if (b.dataset.open && R) {
			var mm = cur().msgs[+b.dataset.oi], box = b.closest(".ai-m"), md0 = box && box.querySelector(".ai-md");
			if (!mm || !md0) return;
			if (b.dataset.open !== "latex" && !window.indexedDB) { msg(T("This browser can't hand files to another page."), "err"); return; }
			R.openIn(b.dataset.open, mm.content, md0).then(function (r) { if (r === "some") msg(T("Only the first equations fit in one link."), "ok"); }, function (e) { msg(T(e.message), "err"); });
		}
		if (b.dataset.retry) retry(+b.dataset.retry);
		if (b.dataset.bet) betterAct(b.dataset.bet);
	});

	/* ---------- options + live price ---------- */
	// model lists grouped by company; a company whose key is not set yet shows its models greyed out with "(soon)"
	function fillModels() {
		var groups = { anthropic: "Claude (Anthropic)", openai: "ChatGPT (OpenAI)", openrouter: T("Cheap (DeepSeek, Qwen, Llama)"), local: T("🎁 Free, on this device") };
		$("ai-model").innerHTML = '<option value="auto">' + esc(T("✨ Auto (free first)")) + "</option>" + Object.keys(groups).map(function (p) {
			return '<optgroup label="' + groups[p] + '">' + Object.keys(A.MODELS).filter(function (k) { return A.MODELS[k].prov === p; }).map(function (k) {
				if (p === "local") { var lk = LOCST.env ? A.localCheck(k, LOCST.env) : null; return '<option value="' + k + '">' + esc(A.MODELS[k].name) + " · " + esc(gb(A.MODELS[k].mb)) + (lk && !lk.ok ? " · " + T("not on this device") : "") + "</option>"; }
				return '<option value="' + k + '"' + (provOn(p) ? "" : " disabled") + ">" + esc(A.MODELS[k].name.replace(/^ChatGPT: /, "")) + (provOn(p) ? "" : " (" + T("soon") + ")") + "</option>";
			}).join("") + "</optgroup>";
		}).join("");
		if (!provOn(A.MODELS[S.model].prov)) { var alt = Object.keys(A.MODELS).filter(function (k) { return provOn(A.MODELS[k].prov); })[0]; if (alt) S.model = alt; }
		$("ai-model").value = S.auto ? "auto" : S.model;
		var igroups = { openrouter: T("Cheap (FLUX, Recraft, Seedream)"), openai: "ChatGPT (OpenAI)", xai: "Grok (xAI)" };
		$("ai-imod").innerHTML = Object.keys(igroups).map(function (p) {
			return '<optgroup label="' + esc(igroups[p]) + '">' + Object.keys(A.IMAGES).filter(function (k) { return A.IMAGES[k].prov === p; }).map(function (k) { var im = A.IMAGES[k], on = provOn(im.prov); return '<option value="' + k + '"' + (on ? "" : " disabled") + ">" + esc(T(im.name)) + (on ? "" : " (" + T("soon") + ")") + "</option>"; }).join("") + "</optgroup>";
		}).join("");
		if (!provOn(A.IMAGES[S.imod].prov)) { var ia = Object.keys(A.IMAGES).filter(function (k) { return provOn(A.IMAGES[k].prov); })[0]; if (ia) S.imod = ia; }
		$("ai-imod").value = S.imod;
		fillQuality();
		if (V) fillVmodels();
	}
	// picture quality: GPT Image = Draft / Good / Best, Grok Imagine = 1k / 2k; each company's last choice is remembered
	function fillQuality() {
		var im = A.IMAGES[S.imod], x = im.prov === "xai" || !!im.res;
		var opts = im.res ? Object.keys(im.res).reduce(function (o, k) { o[k] = A.XIMAGE.res[k]; return o; }, {}) : x ? A.XIMAGE.res : { low: T("Draft (fast, cheap)"), medium: T("Good"), high: T("Best") };
		var want = S.iq[im.prov] && opts[S.iq[im.prov]] ? S.iq[im.prov] : (x ? "1k" : "medium");
		$("ai-q").innerHTML = Object.keys(opts).map(function (k) { return '<option value="' + k + '"' + (k === want ? " selected" : "") + ">" + esc(x ? T(opts[k]) : opts[k]) + "</option>"; }).join("");
		$("ai-imodel").textContent = T("{company}'s {model}", { company: A.PROVIDERS[im.prov], model: im.name.replace(/ \(.*\)$/, "") });
	}
	fillModels();
	$("ai-imod").addEventListener("change", function () { S.imod = this.value; save(); fillQuality(); paintRefs("img"); paintPrice(); });
	$("ai-q").addEventListener("change", function () { S.iq[A.IMAGES[S.imod].prov] = this.value; save(); paintPrice(); });
	$("ai-len").innerHTML = Object.keys(A.LENGTHS).map(function (k) { return '<button type="button" data-len="' + k + '" aria-pressed="' + (k === S.len) + '">' + esc(T(A.LENGTHS[k])) + "</button>"; }).join("");
	$("ai-model").addEventListener("change", function () { S.auto = this.value === "auto"; if (S.auto) autoStart(); else S.model = this.value; save(); paintPrice(); if (A.isLocal(S.model)) localPick(); if (!cur().msgs.length) renderLog(); });
	$("ai-len").addEventListener("click", function (e) { var b = e.target.closest("[data-len]"); if (!b) return; S.len = b.dataset.len; save(); [].forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", x === b); }); paintPrice(); });
	function draftMessages() {
		var text = $("ai-in").value.trim();
		var clean = validTurns(cur().msgs);
		if (text || PEND.length) clean.push({ role: "user", content: text, fmeta: PEND.slice(), files: PEND.slice() });
		return clean;
	}
	function validTurns(list) {
		var hist = list.filter(function (m) { return (m.content || (m.files && m.files.length)) && !m.error; }).map(function (m) { var o = { role: m.role, content: m.content || "" }; if (m.files && m.files.length) { o.fmeta = m.files; o.files = m.files; } return o; });
		// a failed / unanswered exchange is not sent again: keep turns valid
		var clean = [];
		hist.forEach(function (m) { if (clean.length % 2 === 0 ? m.role === "user" : m.role === "assistant") clean.push(m); });
		if (clean.length % 2) clean.pop();
		return clean;
	}
	function usdOf(q) { return A.fmtUsd(q.hbd * A.HBD_USD); }
	// what this chat has cost so far + a rough price for the next message (history ~ characters / 4); only a hint, the quote is the price
	function paintCost() {
		var c = cur(), el = $("ai-cost"), k = A.chatCostSoFar(c, S.model, freeApplies() ? "short" : S.len);
		el.hidden = !c.msgs.length;
		if (!c.msgs.length) return;
		el.innerHTML = T("This chat so far: <b>{p} HBD</b>", { p: k.price }) + ' <span class="ai-sub">(' + (k.paid === 1 ? T("{n} paid message", { n: 1 }) : T("{n} paid messages", { n: k.paid })) + ")</span> · " +
			T("history about {t} tokens", { t: k.tokens.toLocaleString(LOC) }) + " · " + (freeApplies() ? T("next message <b>free</b>") : T("next message about <b>{p} HBD</b>", { p: k.next.price })) +
			'<br><span class="ai-sub">' + T("The whole history is sent again with every message, so long chats cost more. A new chat is cheaper.") + "</span>";
	}
	(function () { // "Typical costs" table, worked out from MESAI's prices so it follows them
		var sizes = [5000, 25000, 50000], rows = A.typicalCosts(["sonnet", "opus"], sizes, "medium");
		$("ai-ttable").innerHTML = "<tr><th>" + T("Model (Medium answer)") + "</th>" + sizes.map(function (t) { return "<th>" + T("{k}k tokens of history", { k: t / 1000 }) + "</th>"; }).join("") + "</tr>" +
			rows.map(function (r) { return "<tr><td>" + esc(r.name) + "</td>" + r.cells.map(function (c) { return "<td>" + T("about {p} HBD", { p: c.price }) + "</td>"; }).join("") + "</tr>"; }).join("");
		var ss = A.sessionCost("sonnet", "medium", 30, 50000);
		$("ai-tsession").textContent = T("A 30-message coding chat that grows to 50k tokens costs about {p} HBD in all on Sonnet. Starting a new chat when the topic changes keeps it cheap.", { p: (Math.round(ss.hbd * 10) / 10).toLocaleString(LOC) });
	})();
	function paintPrice() {
		autoResolve(); paintAuto();
		var m = A.MODELS[S.model], fr = freeApplies();
		if (m.prov === "local") return paintLocalPrice();
		$("ai-local").hidden = true; $("ai-stop").hidden = true;
		$("ai-attach").disabled = false; if (ATTACH_T != null) $("ai-attach").title = ATTACH_T;
		var words = Math.round((fr ? A.FREE.maxOut : m.caps[S.len]) * 0.75).toLocaleString(LOC);
		// a free message always gets a Short answer: the length buttons show that while free messages are on
		$("ai-len").classList.toggle("is-free", fr);
		[].forEach.call($("ai-len").children, function (x) { x.setAttribute("aria-pressed", fr ? x.dataset.len === "short" : x.dataset.len === S.len); });
		$("ai-modelnote").textContent = T(m.blurb) + " " + (m.thinks ? T("Answer up to about {n} words (its thinking counts too).", { n: words }) : T("Answer up to about {n} words.", { n: words })) + autoNote();
		paintFree();
		var msgs = draftMessages(), q = A.chatQuote(S.model, A.estimateChatTokens(msgs.length ? msgs : [{ role: "user", content: "" }]), S.len);
		var nEx = Math.floor(msgs.length / 2);
		var hist = msgs.length > 1 ? ' <span class="ai-sub">' + (nEx === 1 ? T("incl. {n} earlier exchange", { n: nEx }) : T("incl. {n} earlier exchanges", { n: nEx })) + "</span>" : "";
		$("ai-price").innerHTML = T("about <b>{p} HBD</b>", { p: q.price }) + " <span class=\"ai-sub\">(" + usdOf(q) + ")</span>" + hist;
		paintCost();
		var wait = S.auto && autoChecking(), on = status.chat && provOn(m.prov) && !busy && !wait;
		$("ai-send").disabled = !on;
		$("ai-send").textContent = busy ? T("Working…") : freeApplies() ? T("Send free") : T("Pay & send");
		if (freeApplies()) $("ai-price").innerHTML = "<b>" + T("🎁 Free") + '</b> <span class="ai-sub">' + T("Short answer") + "</span>";
		else if (S.auto && AUTOP.step === "free") { $("ai-price").innerHTML = "<b>" + T("🎁 Free") + "</b>"; $("ai-cost").hidden = true; if (!busy) $("ai-send").textContent = T("Send free"); }
		if (wait) { $("ai-price").textContent = T("Checking your free messages…"); if (!busy) $("ai-send").textContent = T("Loading…"); }
		var nr = M ? M.img.pend.length : 0, iq = A.imageQuote($("ai-q").value, $("ai-size").value, Math.ceil($("ai-prompt").value.length / 2) + 8, S.imod, nr);
		$("ai-iprice").innerHTML = "<b>" + iq.price + " HBD</b> <span class=\"ai-sub\">(" + usdOf(iq) + ")</span>" + (nr ? ' <span class="ai-sub">' + (nr === 1 ? T("incl. {n} picture", { n: 1 }) : T("incl. {n} pictures", { n: nr })) + "</span>" : "");
		var ion = status.image && provOn(A.IMAGES[S.imod].prov);
		$("ai-make").disabled = !(ion && !busy);
		$("ai-make").textContent = ion ? (nr ? T("Pay & change") : T("Pay & create")) : T("Coming soon");
		paintPicFree();
		if (picsApplies()) { $("ai-iprice").innerHTML = "<b>" + T("🎁 Free") + "</b>"; if (ion) $("ai-make").textContent = T("Create free"); }
		$("ai-iattach").hidden = !A.maxRefs("image", S.imod) && !nr;
		if (typeof paintVprice === "function") paintVprice();
	}
	["ai-in", "ai-prompt"].forEach(function (id) { $(id).addEventListener("input", paintPrice); });
	$("ai-vprompt").addEventListener("input", paintVprice);
	["ai-q", "ai-size"].forEach(function (id) { $(id).addEventListener("change", paintPrice); });
	/* "Enter sends" tick under each message box (one choice for all of them, localStorage "mes-ai:enter"): on = Enter sends,
	   Shift+Enter makes a new line; off = Enter makes a new line. Ctrl / Cmd+Enter always sends. Not while an IME is composing. */
	var ENTER_KEY = "mes-ai:enter";
	function enterOn() { try { return localStorage.getItem(ENTER_KEY) === "1"; } catch (e) { return false; } }
	function isSendKey(e) {
		if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return false;
		if (e.ctrlKey || e.metaKey) return true;
		return enterOn() && !e.shiftKey && !e.altKey;
	}
	function paintEnter() { document.querySelectorAll("#ai .ai-entck").forEach(function (c) { c.checked = enterOn(); }); }
	document.querySelectorAll("#ai .ai-inrow").forEach(function (row) {
		var lab = document.createElement("label"); lab.className = "ai-ent";
		lab.title = T("On: Enter sends and Shift+Enter starts a new line. Off: Enter starts a new line. Ctrl+Enter always sends.");
		lab.innerHTML = '<input type="checkbox" class="ai-entck"> ' + esc(T("Enter sends"));
		row.parentNode.insertBefore(lab, row.nextSibling);
	});
	document.addEventListener("change", function (e) {
		if (!e.target.classList || !e.target.classList.contains("ai-entck")) return;
		try { if (e.target.checked) localStorage.setItem(ENTER_KEY, "1"); else localStorage.removeItem(ENTER_KEY); } catch (x) {}
		paintEnter();
	});
	paintEnter();
	$("ai-in").addEventListener("keydown", function (e) { if (isSendKey(e)) { e.preventDefault(); send(); } });
	$("ai-send").addEventListener("click", function () { send(); });

	/* ---------- price table in the "how" box ---------- */
	(function () {
		document.querySelectorAll("[data-margin]").forEach(function (x) { x.textContent = A.MARGIN; }); document.querySelectorAll("[data-freeday]").forEach(function (x) { x.textContent = A.FREE.perDay; });
		$("ai-checked").textContent = A.PRICES_CHECKED;
		var rows = ["<tr><th>" + T("Model") + "</th><th>" + T("Short") + "</th><th>" + T("Medium") + "</th><th>" + T("Long") + "</th></tr>"];
		Object.keys(A.MODELS).filter(function (k) { return !A.isLocal(k); }).forEach(function (k) {
			rows.push("<tr><td>" + esc(A.MODELS[k].name) + "</td>" + Object.keys(A.LENGTHS).map(function (l) { return "<td>" + A.chatQuote(k, 500, l).price + " HBD</td>"; }).join("") + "</tr>");
		});
		rows.push('<tr><td colspan="4" class="ai-sub">' + T("A new chat with a short question (about 500 tokens sent). Longer chats cost more.") + '</td></tr>');
		rows.push("<tr><th>" + T("Picture (square)") + "</th><th>" + T("Draft") + "</th><th>" + T("Good") + "</th><th>" + T("Best") + "</th></tr><tr><td>" + esc(T(A.IMAGES.gpt.name)) + "</td>" + ["low", "medium", "high"].map(function (ql) { return "<td>" + A.imageQuote(ql, "1024x1024", 40).price + " HBD</td>"; }).join("") + "</tr>");
		rows.push("<tr><th>" + T("Picture (any shape)") + "</th><th>1k</th><th>2k</th><th></th></tr>");
		Object.keys(A.IMAGES).filter(function (k) { return A.IMAGES[k].prov !== "openai"; }).forEach(function (k) { var im = A.IMAGES[k]; rows.push("<tr><td>" + esc(T(im.name)) + "</td>" + ["1k", "2k"].map(function (rq) { return "<td>" + (!im.res || im.res[rq] != null ? A.imageQuote(rq, "1024x1024", 0, k).price + " HBD" : "–") + "</td>"; }).join("") + "<td></td></tr>"); });
		rows.push("<tr><th>" + T("Video (lowest quality)") + "</th><th>" + T("Short") + "</th><th>" + T("Medium") + "</th><th>" + T("Long") + "</th></tr>");
		Object.keys(A.VIDEO.models).forEach(function (k) {
			var ds = A.videoDurations(k), r0 = A.videoRes(k)[0], pick = [ds[0], ds[Math.floor((ds.length - 1) / 2)], ds[ds.length - 1]];
			rows.push("<tr><td>" + esc(T(A.VIDEO.models[k].name)) + ' <span class="ai-sub">' + r0 + "</span></td>" + pick.map(function (d) { return "<td>" + A.videoQuote(k, d, r0).price + " HBD <span class=\"ai-sub\">" + T("{n} s", { n: d }) + "</span></td>"; }).join("") + "</tr>");
		});
		rows.push('<tr><td colspan="4" class="ai-sub">' + T("Higher quality costs more per second; the exact price is shown before you pay.") + '</td></tr>');
		$("ai-ptable").innerHTML = rows.join("");
	})();

	/* ---------- talking to the server (or the local stand-in) ---------- */
	function post(body) {
		return fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "omit" });
	}
	function jsonOf(r) { return r.json().catch(function () { return {}; }).then(function (j) { j.status = r.status; return j; }); }
	var MOCK_Q = {};
	function quote(body) {
		if (mock) {
			return new Promise(function (res) {
				setTimeout(function () {
					var q = body.kind === "image" ? A.imageQuote(body.quality, body.size, Math.ceil(body.prompt.length / 2) + 8, body.model, (body.refs || []).length) : A.chatQuote(body.model, A.estimateChatTokens(body.messages), body.len);
					var id = A.newId(); MOCK_Q[id] = { body: body, q: q, tries: 0 };
					res({ status: 200, id: id, memo: A.memoFor(id), to: A.PAY_TO, price: q.price, usd: q.hbd, inTokens: q.inTokens, maxOut: q.maxOut || 0 });
				}, 250);
			});
		}
		return post(Object.assign({ op: "quote", lang: LANG }, body)).then(jsonOf);
	}
	function pay(q) {
		if (mock) return new Promise(function (res) { setTimeout(res, 500); });
		return H.transfer(A.PAY_TO, q.price, "HBD", q.memo);
	}
	function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
	// returns the fetch Response once the server found the payment (or a final error object)
	function runReq(id, acct, onWait) {
		if (mock) return Promise.resolve({ mock: id });
		var tries = 0;
		function go() {
			return post({ op: "run", id: id, acct: acct }).then(function (r) {
				if ((r.status === 402 || (r.status === 502 && !/ndjson/.test(r.headers.get("content-type") || ""))) && tries < 12) {
					return jsonOf(r).then(function (j) {
						if (!j.pending) return { error: j };
						tries++; onWait && onWait(tries);
						return sleep(3000).then(go);
					});
				}
				return r;
			});
		}
		return go();
	}
	var MOCK_ANSWER = "Here is a **simulated** answer (local preview: no AI was called and no HBD moved).\n\nRecursion is when a function calls itself on a smaller piece of the problem until it reaches a case it can answer directly:\n\n```js\nfunction factorial(n) {\n  if (n <= 1) return 1;      // the base case\n  return n * factorial(n - 1);\n}\nconsole.log(factorial(5)); // 120\n```\n\n- Every call waits for the smaller one to finish.\n- Without a base case it would never stop.\n\nOn mes.fm this answer would come from the model you picked.";
	function mockStream(id, onPiece) {
		var info = MOCK_Q[id]; info.tries++;
		if (/fail/i.test(JSON.stringify(info.body.messages || "")) && info.tries === 1) return sleep(600).then(function () { onPiece({ t: "error", msg: T("Simulated failure after payment."), retry: true }); });
		if (/unsure/i.test(JSON.stringify(info.body.messages || "")) && A.MODELS[info.body.model].free) return sleep(300).then(function () { onPiece({ t: "text", v: "I'm not sure about this one. (Simulated weak answer.)" }); onPiece({ t: "done", stop: "end_turn" }); });
		var words = MOCK_ANSWER.split(/(?=\s)/), i = 0;
		if (info.body.model === "opus") onPiece({ t: "think" });
		return new Promise(function (res) {
			(function tick() {
				if (i >= words.length) { onPiece({ t: "done", stop: "end_turn" }); return res(); }
				onPiece({ t: "text", v: words.slice(i, i + 3).join("") }); i += 3;
				setTimeout(tick, 35);
			})();
		});
	}
	function readStream(r, onPiece) {
		if (r.mock) return mockStream(r.mock, onPiece);
		if (r.error) { onPiece({ t: "error", msg: T(r.error.error) || T("Could not get the answer."), retry: !!r.error.retry }); return Promise.resolve(); }
		var ct = r.headers.get("content-type") || "";
		if (!/ndjson/.test(ct)) return jsonOf(r).then(function (j) { onPiece({ t: "error", msg: T(j.msg || j.error) || T("Could not get the answer (HTTP {s}).", { s: j.status }), retry: !!j.retry }); });
		var rd = r.body.getReader(), dec = new TextDecoder(), buf = "";
		return (function pump() {
			return rd.read().then(function (x) {
				if (x.done) { if (buf.trim()) try { onPiece(JSON.parse(buf)); } catch (e) {} return; }
				buf += dec.decode(x.value, { stream: true });
				var lines = buf.split("\n"); buf = lines.pop();
				lines.forEach(function (l) { if (l.trim()) try { onPiece(JSON.parse(l)); } catch (e) {} });
				return pump();
			});
		})();
	}

	/* ---------- free daily messages ---------- */
	function freeKey(a) { return "mes-ai:free:" + a; }
	function freeApplies() {
		var m = A.MODELS[S.model], u = who();
		if (S.auto && AUTOP.step !== "free") return false;
		return !!(FREEST.on && m && m.free && u && FREEST.left > 0 && (S.auto || S.free !== false) && provOn(m.prov));
	}
	function paintFree() {
		var m = A.MODELS[S.model], box = $("ai-free"), u = who();
		var show = FREEST.on && m && m.free && u && FREEST.left != null && !S.auto;   // Auto shows the count in its own line
		box.hidden = !show;
		if (!show) return;
		$("ai-freeuse").checked = S.free !== false;
		$("ai-freeuse").disabled = FREEST.left <= 0;
		$("ai-freetx").textContent = FREEST.left > 0 ? T("🎁 Free: {n}/{m} left today", { n: FREEST.left, m: FREEST.perDay }) : T("🎁 No free messages left today");
		box.title = FREEST.left > 0 ? T("Use my free messages: {n} of {m} left today (Short answers, cheap models)", { n: FREEST.left, m: FREEST.perDay })
			: T("No free messages left today: they come back at 00:00 UTC. Paid messages on this model cost about 0.004 HBD.");
	}
	function loadFree() {
		var u = who(); if (!u) { FREEST.left = null; paintPrice(); return; }
		if (mock) {
			var d = null; try { d = JSON.parse(localStorage.getItem(freeKey(u.name) + ":mock") || "null"); } catch (e) {}
			FREEST.left = d && d.day === A.utcDay() ? d.left : A.FREE.perDay;
			var dp = null; try { dp = JSON.parse(localStorage.getItem(freeKey(u.name) + ":pmock") || "null"); } catch (e) {}
			PICST.left = dp && dp.day === A.utcDay() ? dp.left : A.FREE.pics; paintPrice(); return;
		}
		fetch("/api/ai?op=free&acct=" + encodeURIComponent(u.name), { credentials: "omit" }).then(function (r) { return r.json(); }).then(function (j) {
			FREEST.on = !!j.on; FREEST.perDay = j.perDay || A.FREE.perDay; FREEST.left = j.on ? j.left : null;
			var p = j.pics || {}; PICST.on = !!p.on; PICST.perDay = p.perDay || A.FREE.pics; PICST.left = p.on ? p.left : null; FREEST.fail = false; paintPrice();
		}).catch(function () { FREEST.fail = true; paintPrice(); });
	}
	$("ai-freeuse").addEventListener("change", function () { S.free = this.checked; save(); paintPrice(); });
	/* free daily pictures: the free model (A.FREE.picModel) at 1k, no pictures added, ticked, some left today */
	function picsApplies() {
		var nr = M ? M.img.pend.length : 0;
		return !!(PICST.on && who() && PICST.left > 0 && S.ifree !== false && A.freePicOk(S.imod, $("ai-q").value, nr) && provOn("openrouter"));
	}
	function paintPicFree() {
		var box = $("ai-ifree"), u = who(), fm = A.FREE.picModel, nr = M ? M.img.pend.length : 0;
		var show = !!(PICST.on && u && PICST.left != null && S.imod === fm);
		box.hidden = !show;
		if (!show) return;
		var fits = A.freePicOk(S.imod, $("ai-q").value, nr);
		$("ai-ifreeuse").checked = S.ifree !== false;
		$("ai-ifreeuse").disabled = PICST.left <= 0 || !fits;
		$("ai-ifreetx").textContent = PICST.left > 0 ? T("🎁 Free: {n}/{m} pictures left today", { n: PICST.left, m: PICST.perDay }) : T("🎁 No free pictures left today");
		box.title = !fits ? T("Free pictures are 1k, without pictures added.") : PICST.left > 0 ? T("Use my free pictures: {n} of {m} left today", { n: PICST.left, m: PICST.perDay }) : T("No free pictures left today: they come back at 00:00 UTC.");
	}
	$("ai-ifreeuse").addEventListener("change", function () { S.ifree = this.checked; save(); paintPrice(); });
	// one free picture: the daily signature, then op "freepic" -> JSON {t:"image", b64, mime} like a paid picture
	function freePic(u, prompt, quality, size) {
		var tries = 0;
		function go(fresh) {
			return daySig(u.name, fresh).then(function (ds) {
				msg(T("Making your free picture (this takes up to a minute)…"));
				if (mock) {
					PICST.left = Math.max(0, PICST.left - 1);
					try { localStorage.setItem(freeKey(u.name) + ":pmock", JSON.stringify({ day: A.utcDay(), left: PICST.left })); } catch (e) {}
					if (/fail/i.test(prompt)) { PICST.left++; return sleep(800).then(function () { throw new Error(T("Simulated failure: your free picture was not used.")); }); }
					return sleep(1000).then(function () { return mockImage(prompt, size, []); });
				}
				return post({ op: "freepic", acct: u.name, day: ds.day, sig: ds.sig, model: A.FREE.picModel, prompt: prompt, quality: quality, size: size }).then(function (r) {
					var l = r.headers.get("X-Free-Left");
					return jsonOf(r).then(function (j) {
						if (j.t === "image") { if (l != null) PICST.left = +l; return b64Blob(j.b64, j.mime); }
						if (j.resign && tries++ < 1) { try { localStorage.removeItem(freeKey(u.name) + ":sig"); } catch (e) {} return go(true); }
						if (j.left === 0) PICST.left = 0;
						throw new Error(j.resign ? T("Hive could not confirm the signature. Log in again with Keychain and retry.") : T(j.msg || j.error) || T("Could not make it (HTTP {s}).", { s: j.status }));
					});
				});
			});
		}
		return go(false);
	}
	// the once-a-day proof of the account: a Keychain signature of A.freeMessage (no payment, no fee); kept for the day
	function daySig(acct, fresh) {
		var day = A.utcDay(), k = freeKey(acct) + ":sig", c = null;
		try { c = JSON.parse(localStorage.getItem(k) || "null"); } catch (e) {}
		if (!fresh && c && c.day === day && c.sig) return Promise.resolve({ day: day, sig: c.sig });
		if (mock) return Promise.resolve({ day: day, sig: new Array(131).join("0") });
		msg(T("Confirm in Hive Keychain once today to use your free messages (a signature, no payment)…"));
		return H.keychain(1500).then(function (kc) {
			if (!kc) throw new Error(T("Hive Keychain is needed for free messages."));
			return new Promise(function (res, rej) {
				kc.requestSignBuffer(acct, A.freeMessage(acct, day), "Posting", function (r) {
					if (!r || !r.success || !r.result) return rej(H.kcError ? H.kcError(r || {}) : new Error((r && r.message) || "Cancelled"));
					try { localStorage.setItem(k, JSON.stringify({ day: day, sig: String(r.result) })); } catch (e) {}
					res({ day: day, sig: String(r.result) });
				}, null, "MES AI free messages");
			});
		});
	}
	function freeReq(body) {
		if (mock) {
			var u = who(), id = A.newId(); MOCK_Q[id] = { body: body, tries: 0 };
			FREEST.left = Math.max(0, FREEST.left - 1);
			try { localStorage.setItem(freeKey(u.name) + ":mock", JSON.stringify({ day: A.utcDay(), left: FREEST.left })); } catch (e) {}
			return Promise.resolve({ mock: id });
		}
		return post(body);
	}
	// again = {um, am}: the same question asked again with a better (free) model, instead of a new message
	function sendFree(c, draft, text, u, mk, again) {
		mk = mk || S.model;
		setBusy(true);
		var tries = 0;
		function go(fresh) {
			return daySig(u.name, fresh).then(function (ds) {
				msg(T("Sending your free message…"));
				return freeReq({ op: "free", acct: u.name, day: ds.day, sig: ds.sig, model: mk, lang: LANG, messages: draft.map(function (m) { return { role: m.role, content: m.content }; }) });
			}).then(function (r) {
				if (r.mock) return r;
				if (/ndjson/.test(r.headers.get("content-type") || "")) { var l = r.headers.get("X-Free-Left"); if (l != null) FREEST.left = +l; return r; }
				return jsonOf(r).then(function (j) {
					if (j.resign && tries++ < 1) { try { localStorage.removeItem(freeKey(u.name) + ":sig"); } catch (e) {} return go(true); }
					if (j.left === 0) FREEST.left = 0;
					if (j.budget || j.status === 429) FREEST.left = 0;   // used up for everyone / this network: Auto moves to its next step
					throw new Error(j.resign ? T("Hive could not confirm the signature. Log in again with Keychain and retry.") : T(j.error || j.msg) || T("Could not send it (HTTP {s}).", { s: j.status }));
				});
			});
		}
		var err = A.checkMessages(draft) || A.checkTextOnly(mk, draft);
		if (err) { msg(T(err), "err"); setBusy(false); return; }
		return go(false).then(function (r) {
			msg("");
			var um = { role: "user", content: text, at: Date.now(), free: true, model: mk, len: "short", acct: u.name };
			var am = { role: "assistant", content: "", at: Date.now(), pending: true, model: mk, cost: "free" };
			if (again) { am = again.am; askAgain(again.um, am, mk, "free"); again.um.free = true; again.um.len = "short"; again.um.acct = u.name; }
			else {
				if (!c.msgs.length) c.title = text.replace(/\s+/g, " ").slice(0, 60);
				c.msgs.push(um, am); $("ai-in").value = "";
			}
			c.at = Date.now();
			S.chats.sort(function (a, b) { return b.at - a.at; });
			save(); renderLog();
			var last = 0;
			return readStream(r, function (p) {
				if (p.t === "text") { am.content += p.v; if (Date.now() - last > 90) { last = Date.now(); renderLog(); } }
				else if (p.t === "done") { am.stop = p.stop; am.pending = false; }
				else if (p.t === "error") { am.error = p.msg; am.pending = false; if (p.free) FREEST.left++; }
			}).catch(function () { am.error = T("The connection broke before the answer finished."); }).then(function () {
				am.pending = false;
				if (!am.error && !am.content) am.error = T("No answer came back.");
				if (again && am.error) { msg(T(am.error), "err"); putBack(am); }
				save(); renderLog();
			});
		}).catch(function (e) {
			var m = e && e.message || String(e);
			msg(/cancel|declin|denied/i.test(m) ? T("Cancelled: nothing was sent.") : T(m), "err");
		}).then(function () { setBusy(false); });
	}

	/* ---------- send a chat message ---------- */
	function setBusy(b) { busy = b; root.classList.toggle("ai-busy", b); paintPrice(); if (!b) renderLog(); }

	/* ---------- free model on this device (local.js = window.AILocal, WebLLM) ---------- */
	function gb(mb) { return mb >= 1000 ? T("{n} GB", { n: (Math.round(mb / 100) / 10).toLocaleString(LOC) }) : T("{n} MB", { n: mb }); }
	function localNow() { var ck = A.localCheck(S.model, LOCST.env || {}); return { m: A.MODELS[S.model], ck: ck }; }
	// picked (or saved) a local model: look at the device, then whether its files are already in this browser
	function localPick() {
		if (!window.AILocal) return;
		window.AILocal.detect().then(function (env) {
			var first = !LOCST.env; LOCST.env = env;
			if (first) fillModels();
			var x = localNow();
			paintPrice();
			if (x.ck.ok && LOCST.cached[x.ck.id] == null) window.AILocal.has(x.ck.id).then(function (h) { LOCST.cached[x.ck.id] = !!h; paintPrice(); });
		});
	}
	function paintLocalPrice() {
		if (ATTACH_T == null) ATTACH_T = $("ai-attach").title;
		var x = localNow(), m = x.m, ck = x.ck, box = $("ai-local");
		$("ai-free").hidden = true;
		$("ai-len").classList.remove("is-free");
		[].forEach.call($("ai-len").children, function (b) { b.setAttribute("aria-pressed", b.dataset.len === S.len); });
		$("ai-modelnote").textContent = T(m.blurb) + " " + T("Answer up to about {n} words.", { n: Math.round(m.caps[S.len] * 0.75).toLocaleString(LOC) });
		$("ai-price").innerHTML = "<b>" + T("🎁 Free") + '</b> <span class="ai-sub">' + T("runs on your computer") + "</span>";
		$("ai-cost").hidden = true;
		var ready = LOCST.loaded === ck.id, cached = LOCST.cached[ck.id];
		$("ai-send").disabled = busy || !!LOCST.loading || (LOCST.env && !ck.ok);
		$("ai-send").textContent = busy ? T("Working…") : LOCST.loading ? T("Loading…") : T("Send free");
		$("ai-stop").hidden = !LOCST.gen;
		$("ai-attach").disabled = true; $("ai-attach").title = T("This model reads text only.");
		box.hidden = false;
		var h = "";
		if (!LOCST.env) h = '<p class="ai-lmain">' + T("Checking what your device can do…") + "</p>";
		else if (!ck.ok) {
			h = '<p class="ai-lmain ai-lbad">⚠️ <b>' + T("Not available on this device.") + "</b> " + esc(T(A.LOCAL_WHY[ck.why] || "")) + "</p>" +
				'<p class="ai-sub">' + T("You can still chat for free: log in with Hive and use the free daily messages on the cheap models (DeepSeek, Qwen, Llama).") +
				' <button type="button" class="ai-mini" data-lact="usefree">' + T("Use free messages") + "</button></p>";
		} else if (LOCST.loading) {
			var pr = LOCST.prog || {}, pc = Math.max(0, Math.min(100, Math.round((pr.progress || 0) * 100))), secs = Math.round((Date.now() - LOCST.t0) / 1000);
			var starting = cached || (LOCST.dlDone && !pr.dl) || /^Loading/.test(pr.text || "");
			h = '<p class="ai-lmain">' + (starting ? T("Starting {name} from this browser…", { name: esc(m.name) }) : T("Downloading {name} ({size})…", { name: esc(m.name), size: gb(m.mb) })) + " <b>" + pc + "%</b></p>" +
				'<div class="ai-lbar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pc + '"><i style="width:' + pc + '%"></i></div>' +
				'<p class="ai-sub ai-ltx">' + T("{s} s so far.", { s: secs }) + " " + (LOCST.retry ? T("The connection dropped: carrying on where it stopped (try {n}).", { n: LOCST.retry + 1 }) : starting ? "" : T("The first numbers can take a minute on a slow connection.")) + "</p>";
		} else if (ready) {
			h = '<p class="ai-lmain">✓ ' + T("{name} is running on your computer. Nothing you type leaves this device.", { name: esc(m.name) }) + "</p>";
		} else if (cached) {
			h = '<p class="ai-lmain">✓ ' + T("{name} is already downloaded ({size}, kept in this browser). It starts when you send a message.", { name: esc(m.name), size: gb(m.mb) }) + "</p>";
		} else {
			h = '<p class="ai-lmain' + (LOCST.want ? " ai-lask" : "") + '">' + T("{name} needs a one-time download of about <b>{size}</b>. Your browser keeps it, so next time it starts without downloading. It runs on your graphics chip: nothing you type is sent anywhere.", { name: esc(m.name), size: gb(m.mb) }) + "</p>" +
				'<p class="ai-lbtns"><button type="button" class="tu-btn tu-btn--primary" data-lact="dl">' + T("Download {size} and start", { size: gb(m.mb) }) + "</button>" + (LOCST.want ? ' <button type="button" class="tu-btn tu-btn--ghost" data-lact="cancel">' + T("Cancel") + "</button>" : "") + "</p>";
		}
		if (LOCST.env && ck.ok && ck.f32) h += '<p class="ai-sub">' + T("Your graphics chip has no 16-bit support, so a slower version is used.") + "</p>";
		if (LOCST.err) h += '<p class="ai-note ai-err">' + esc(LOCST.err) + "</p>";
		if (LOCST.env && ck.ok && (cached || ready) && !LOCST.loading) h += '<p class="ai-sub"><button type="button" class="ai-mini" data-lact="rm"' + (busy ? " disabled" : "") + ">" + T("Remove downloaded model") + "</button> " + T("(frees {size})", { size: gb(m.mb) }) + "</p>";
		if (!(ready || cached)) h += '<p class="ai-sub ai-lfine">' + T("Free and private, but much weaker than the paid models: good for quick questions, drafts and simple code. Made possible by WebLLM.") + "</p>";   // once it is there, the fine print only takes room
		if (box.innerHTML !== h) box.innerHTML = h;
		if (S.auto && !LOCST.loading) box.hidden = true;   // Auto's own line says it already
		if (S.auto) $("ai-modelnote").textContent += autoNote();
	}
	function localErr(e) {
		var t = String((e && e.message) || e || "");
		if (/shader-f16/i.test(t)) return T("Your graphics chip can't run this version of the model.");
		if (/device was lost|out of memory|OOM/i.test(t)) return T("The graphics chip ran out of memory. Close other tabs or pick a smaller model.");
		if (/quota|storage|QuotaExceeded/i.test(t)) return T("Not enough free disk space for the browser to keep the model.");
		if (/fetch|network|Failed to load|import|Request failed|Cache/i.test(t)) return T("The download failed. Check your connection and try again.");
		return T("The model could not start: {e}", { e: t.slice(0, 200) });
	}
	function localLoad(then) {
		var x = localNow(); if (!x.ck.ok || LOCST.loading) return;
		LOCST.loading = x.ck.id; LOCST.prog = null; LOCST.err = ""; LOCST.want = false; LOCST.retry = 0; LOCST.dlDone = false; LOCST.t0 = Date.now(); paintPrice();
		var last = 0, tick = setInterval(function () { if (LOCST.loading) paintPrice(); else clearInterval(tick); }, 1000);
		window.AILocal.load(x.ck.id, function (p) { if (p.retry) LOCST.retry = p.retry; else LOCST.prog = p; if (p.dl && p.progress >= 1) LOCST.dlDone = true; if (Date.now() - last > 150) { last = Date.now(); paintPrice(); } }).then(function () {
			LOCST.loaded = x.ck.id; LOCST.cached[x.ck.id] = true; LOCST.loading = null; paintPrice();
			if (then) then();
		}, function (e) { LOCST.loading = null; LOCST.err = localErr(e); if (S.auto) msg(LOCST.err, "err"); paintPrice(); });
	}
	$("ai-local").addEventListener("click", function (e) {
		var b = e.target.closest("[data-lact]"); if (!b) return;
		var a = b.dataset.lact, x = localNow();
		if (a === "dl") localLoad(function () { if ($("ai-in").value.trim()) (S.auto ? send(true) : sendLocal()); });
		else if (a === "cancel") { LOCST.want = false; paintPrice(); }
		else if (a === "usefree") { S.auto = false; S.model = "qwen"; save(); $("ai-model").value = S.model; paintPrice(); $("ai-acct-card").scrollIntoView({ block: "center" }); }
		else if (a === "rm") {
			if (!confirm(T("Remove {name} from this browser? It will need to download again ({size}) next time.", { name: x.m.name, size: gb(x.m.mb) }))) return;
			window.AILocal.remove(x.ck.id).then(function () { LOCST.cached[x.ck.id] = false; if (LOCST.loaded === x.ck.id) LOCST.loaded = null; msg(T("Removed: the space is free again."), "ok"); paintPrice(); }, function (er) { msg(localErr(er), "err"); });
		}
	});
	$("ai-stop").addEventListener("click", function () { if (window.AILocal) window.AILocal.stop(); });
	// the three ways at the top: pick that kind of model and go to the chat box
	function onWay(e) {
		var b = e.target.closest("[data-way]"); if (!b) return;
		var w = b.dataset.way, want = w === "local" ? "local1b" : w === "free" ? "qwen" : (A.isLocal(S.model) || A.MODELS[S.model].free ? A.DEFAULT_MODEL : S.model);
		if (w === "local" && A.isLocal(S.model)) want = S.model;
		if (S.tab !== "chat" && $("ai-tab-chat")) $("ai-tab-chat").click();
		var sel = $("ai-model"); sel.value = want; sel.dispatchEvent(new Event("change"));
		if (w === "free" && !who()) { $("ai-acct-card").scrollIntoView({ block: "center", behavior: "smooth" }); return; }
		$("ai-in").scrollIntoView({ block: "center", behavior: "smooth" }); $("ai-in").focus({ preventScroll: true });
	}
	$("ai-pay").addEventListener("click", onWay);
	$("ai-brief").addEventListener("click", onWay);
	function sendLocal() {
		if (busy) return;
		if (!window.AILocal) { msg(T("Not available on this device."), "err"); return; }
		if (!LOCST.env) { window.AILocal.detect().then(function (env) { LOCST.env = env; fillModels(); sendLocal(); }); return; }
		var x = localNow(), m = x.m, ck = x.ck;
		if (!ck.ok) { msg(T(A.LOCAL_WHY[ck.why] || ""), "err"); paintPrice(); return; }
		if (PEND.length) { msg(T("This model reads text only. Pick Claude or ChatGPT for pictures and PDFs, or remove the files."), "err"); return; }
		var text = $("ai-in").value.trim(); if (!text) { $("ai-in").focus(); return; }
		if (LOCST.loaded !== ck.id) {
			if (LOCST.loading) return;
			// the first time: the panel asks before downloading; already in this browser: just start it
			var go = function (c) { if (c) localLoad(S.auto ? function () { send(true); } : sendLocal); else { LOCST.want = true; paintPrice(); msg(T("Download the model first: it is free, but about {size}.", { size: gb(m.mb) })); $("ai-local").scrollIntoView({ block: "nearest", behavior: "smooth" }); } };
			if (LOCST.cached[ck.id] != null) go(LOCST.cached[ck.id]); else window.AILocal.has(ck.id).then(function (h) { LOCST.cached[ck.id] = !!h; go(h); });
			return;
		}
		var c = cur();
		while (c.msgs.length && (c.msgs[c.msgs.length - 1].error || c.msgs[c.msgs.length - 1].role === "user") && !c.msgs[c.msgs.length - 1].retryId) c.msgs.pop();
		var sys = A.systemFor(S.model, LANG), maxOut = m.caps[S.len];
		var tr = A.localTrim(sys, draftMessages().map(function (q) { return { role: q.role, content: q.content || "" }; }), maxOut);
		if (!tr) { msg(T("This message is too long for the small model on this device. Shorten it, or pick a paid model."), "err"); return; }
		msg(tr.dropped ? T("The oldest {n} messages were left out: the model on this device remembers only a short chat.", { n: tr.dropped }) : "");
		var um = { role: "user", content: text, at: Date.now(), model: S.model, len: S.len, local: true };
		var am = { role: "assistant", content: "", at: Date.now(), pending: true, model: S.model, cost: "local" };
		if (!c.msgs.length) c.title = text.replace(/\s+/g, " ").slice(0, 60);
		c.msgs.push(um, am); c.at = Date.now();
		S.chats.sort(function (a, b) { return b.at - a.at; });
		$("ai-in").value = ""; save(); renderLog();
		LOCST.gen = true; setBusy(true);
		var raw = "", last = 0;
		window.AILocal.chat(ck.id, [{ role: "system", content: sys }].concat(tr.messages), maxOut, function (p) {
			if (p.t === "text") { raw += p.v; var st = A.splitThink(raw); am.content = st.text; am.thinking = st.think; if (Date.now() - last > 90) { last = Date.now(); renderLog(); } }
			else if (p.t === "done") am.stop = p.stop;
		}).catch(function (e) { am.error = localErr(e); }).then(function () {
			am.pending = false; am.thinking = false;
			if (!am.error && !am.content) am.error = am.stop === "stopped" ? T("Stopped before it wrote anything.") : T("No answer came back.");
			LOCST.gen = false; save(); renderLog(); setBusy(false);
		});
	}
	if (A.isLocal(S.model)) localPick();
	if (S.auto) autoStart();

	/* ---------- Auto: free first (2026-12-21) ---------- */
	// looks (once) whether a model is already in this browser; never starts a download, and loads WebLLM only for people who have its files
	function autoStart() {
		if (!window.AILocal || LOCST.auto) return;
		LOCST.auto = true;
		window.AILocal.detect().then(function (env) {
			LOCST.env = env; fillModels(); paintPrice();
			var by = {};
			A.AUTO.locals.forEach(function (k) { var ck = A.localCheck(k, env); if (ck.ok) by[ck.id] = k; });
			return window.AILocal.traces(Object.keys(by)).then(function (ids) {
				return Promise.all(ids.map(function (id) { return window.AILocal.has(id).then(function (h) { LOCST.cached[id] = !!h; }); }));
			});
		}).then(function () { paintPrice(); }, function () {});
	}
	// the strongest model that is downloaded and runs here (null after one failed to start)
	function autoLocal() {
		if (!window.AILocal || !LOCST.env || LOCST.err) return null;
		return A.AUTO.locals.filter(function (k) { var ck = A.localCheck(k, LOCST.env); return ck.ok && LOCST.cached[ck.id]; })[0] || null;
	}
	// still waiting for the server to say whether free messages are left: don't offer a paid step yet
	function autoChecking() { return !mock && !A.isLocal(S.model) && (!status.known || !!(FREEST.on && who() && FREEST.left == null && !FREEST.fail)); }
	function hasFiles(msgs) { return msgs.some(function (m) { return m.files && m.files.length; }); }
	function autoResolve() {
		if (!S.auto || busy || LOCST.loading) return;
		var msgs = draftMessages(), local = autoLocal(), text = $("ai-in").value.trim();
		if (!msgs.length) msgs = [{ role: "user", content: "" }];
		var x = { text: text, files: hasFiles(msgs), local: local, freeOn: FREEST.on, logged: !!who(), freeLeft: FREEST.left, on: provOn };
		x.freeFits = A.safeTokens(A.systemFor(A.AUTO.text, LANG), msgs) <= A.FREE.maxIn;
		if (local) {
			var tr = A.localTrim(A.systemFor(local, LANG), msgs.map(function (m) { return { role: m.role, content: m.content || "" }; }), A.MODELS[local].caps[S.len]);
			x.localFits = !!tr && (!tr.dropped || !(x.freeOn && x.logged && x.freeLeft > 0 && x.freeFits));
		}
		AUTOP = A.autoPick(x);
		S.model = AUTOP.model;
	}
	function autoNote() { return S.auto ? " " + T("Auto never pays by itself. A model that is not on this device gets your message through mes.fm; to keep everything here, pick a model under “Free, on this device”.") : ""; }
	function autoWhy() {
		switch (AUTOP.why) {
			case "easy": return T("A quick question: the model on this device answers it, and nothing leaves your device.");
			case "localonly": return T("The model on this device tries first. If the answer is not good enough, ask a better model.");
			case "hard": return T("A harder question: a free daily model is stronger than the one on this device.");
			case "login": return T("Log in with Hive (above) for {n} free messages a day, or download a small free model: no account needed.", { n: FREEST.perDay });
			case "files": return T("Pictures and PDFs need a top model. You see the price before you pay.");
			case "long": return T("This chat is too long for a free message, so a paid model is next. You see the price before you pay.");
			case "nofree": return T("No free messages left today, so a cheap paid model is next. You see the price before you pay.");
			case "off": return T("Free messages are not available right now, so a paid model is next. You see the price before you pay.");
			default: return T("A free daily model answers first.");
		}
	}
	function paintAuto() {
		var box = $("ai-auto");
		box.hidden = !S.auto;
		if (!S.auto) return;
		var wait = autoChecking(), local = autoLocal(), dl = LANG === "en" ? "local1b" : "localqwen", ck = A.localCheck(dl, LOCST.env || {}), out = FREEST.on && who() && FREEST.left != null;
		var from = function (k) { return T("from {p} HBD", { p: A.chatQuote(k, 500, "short").price }); };
		var st = [
			["local", "🖥️", T("On this device"), local ? T("ready") : !LOCST.env ? "…" : ck.ok ? T("not downloaded") : T("not available"), !local],
			["free", "🎁", T("Free daily"), wait ? "…" : !FREEST.on ? T("not available") : out ? T("{n}/{m} left", { n: FREEST.left, m: FREEST.perDay }) : T("log in"), !wait && (!FREEST.on || (out && !FREEST.left))],
			["cheap", "🪙", T("Cheap"), from(A.AUTO.text), !provOn("openrouter")],
			["top", "💎", T("Top models"), from(provOn("anthropic") ? "sonnet" : "gpt"), !(provOn("anthropic") || provOn("openai"))]
		];
		var h = '<ol class="ai-steps">' + st.map(function (x) {
			var on = !wait && x[0] === (LOCST.loading ? "local" : AUTOP.step);
			return '<li class="' + (on ? "is-on" : x[4] ? "is-out" : "") + '"' + (on ? ' aria-current="step"' : "") + '><span aria-hidden="true">' + x[1] + "</span> <b>" + x[2] + "</b> <small>" + x[3] + "</small></li>";
		}).join("") + "</ol>";
		if (LOCST.loading) h += "";   // the panel below shows the download / start
		else if (wait) h += "<p>" + T("Checking your free messages…") + "</p>";
		else {
			h += "<p>" + (AUTOP.why === "login" ? "" : "<b>" + esc(modelName(S.model)) + ".</b> ") + autoWhy();
			if (AUTOP.why === "login" && LOCST.env && ck.ok) h += ' <button type="button" class="ai-mini" data-aact="dl">' + T("Download a free model ({size})", { size: gb(A.MODELS[dl].mb) }) + "</button>";
			h += "</p>";
		}
		var sv = A.savedSoFar(S.chats);
		if (sv.n) h += '<p class="ai-sub ai-saved">' + (sv.n === 1 ? T("{n} free answer so far: about {p} HBD saved compared with Claude.", { n: 1, p: sv.price }) : T("{n} free answers so far: about {p} HBD saved compared with Claude.", { n: sv.n, p: sv.price })) + "</p>";
		if (box._h !== h) { box._h = h; box.innerHTML = h; }
	}
	$("ai-auto").addEventListener("click", function (e) {
		if (!e.target.closest('[data-aact="dl"]') || busy || LOCST.loading) return;
		S.model = LANG === "en" ? "local1b" : "localqwen";   // localLoad starts at once, and Auto keeps this model while it loads
		localLoad(function () { if ($("ai-in").value.trim()) send(true); });
	});

	/* ---------- "Not good enough? Ask a better model": the last question again, one step up ----------
	   Free step = a free daily message; paid step = the server's exact quote for that model is shown first and only the person's own click
	   on "Pay … and ask" opens Keychain. The new answer takes the place of the old one, which stays folded under it (am.old). */
	var BET = null, BETEL = null, betN = 0;
	function betterInfo() {
		var c = cur(), n = c.msgs.length, um = c.msgs[n - 2], am = c.msgs[n - 1];
		if (window.MES_AI_APP || !status.chat || n < 2 || am.role !== "assistant" || um.role !== "user" || am.pending || am.error || !am.content || !am.model) return null;
		var list = A.betterThan(am.model, { text: um.content, files: hasFiles(c.msgs), on: provOn });
		return list.length ? { c: c, n: n, um: um, am: am, list: list } : null;
	}
	// the chat up to the question (without the answer that was not good enough)
	function betterDraft(i) { return validTurns(i.c.msgs.slice(0, i.n - 2)).concat([{ role: "user", content: i.um.content || "", fmeta: i.um.files, files: i.um.files }]); }
	function betterIsFree(i, k) { return !!(A.isLocal(i.am.model) && A.MODELS[k].free && FREEST.on && who() && FREEST.left > 0 && A.safeTokens(A.systemFor(k, LANG), betterDraft(i)) <= A.FREE.maxIn); }
	function betterEl() {
		var i = busy ? null : betterInfo();
		if (!i) return null;
		if (BET && (BET.c !== i.c.id || BET.n !== i.n || BET.am !== i.am)) BET = null;
		var h, weak = A.judgeAnswer(i.um.content, i.am.content, i.am.stop, i.am.model);
		if (!BET) {
			var why = { cut: T("The answer was cut off at its length."), cant: T("It says it can't answer, or is not sure."), loop: T("It repeats itself."), thin: T("It is very short for this question."), hard: T("A small model on a hard question: check the answer.") }[weak];
			h = (why ? "<span>💡 " + why + "</span> " : "") + '<button type="button" class="ai-mini" data-bet="open">⬆ ' + T("Not good enough? Ask a better model") + "</button>";
			if (simmerOk(i)) h += ' <button type="button" class="ai-mini" data-bet="simmer" title="' + esc(T("The same free model checks and rewrites its own answer. Uses 1 free message.")) + '">♨ ' + T("Improve this answer (free)") + ' <span class="ai-sub">' + T("{n}/{m} left", { n: FREEST.left, m: FREEST.perDay }) + "</span></button>";
		} else {
			var free = betterIsFree(i, BET.k), q = BET.q;
			h = '<div class="ai-betrow"><label class="ai-opt"><span>' + T("Ask this question again with") + '</span><select class="tu-input" data-native id="ai-betsel">' + i.list.map(function (k) { return '<option value="' + k + '"' + (k === BET.k ? " selected" : "") + ">" + esc(modelName(k)) + "</option>"; }).join("") + "</select></label>" +
				'<span class="ai-price" aria-live="polite">' + (!who() ? T("Log in with your Hive account first (above).") : free ? "<b>" + T("🎁 Free") + '</b> <span class="ai-sub">' + T("{n}/{m} left", { n: FREEST.left, m: FREEST.perDay }) + "</span>" :
					BET.err ? '<span class="ai-err">' + esc(BET.err) + "</span>" : q ? T("Exact price: <b>{p} HBD</b>", { p: q.price }) + ' <span class="ai-sub">(' + A.fmtUsd(q.usd) + ") · " + esc(T(A.LENGTHS[BET.len])) + "</span>" : T("Getting the exact price…")) + "</span>" +
				(who() ? '<button type="button" class="tu-btn tu-btn--primary" data-bet="go"' + (free || q ? "" : " disabled") + ">" + (free ? T("Ask free") : q ? T("Pay {p} HBD and ask", { p: q.price }) : T("Pay")) + "</button>" : "") +
				' <button type="button" class="tu-btn tu-btn--ghost" data-bet="close">' + T("Cancel") + '</button></div><p class="ai-sub">' + T("The question is sent again with the chat before it. This answer stays, folded under the new one.") + "</p>";
		}
		if (!BETEL) {
			BETEL = document.createElement("div");
			BETEL.addEventListener("change", function (e) { if (e.target.id === "ai-betsel" && BET) { BET.k = e.target.value; betterQuote(); } });
		}
		BETEL.className = "ai-better" + (weak && !BET ? " is-weak" : "") + (BET ? " is-open" : "");
		if (BETEL._h !== h) { BETEL._h = h; BETEL.innerHTML = h; }
		return BETEL;
	}
	/* "Simmer" (2026-12-22): a free online model improves its own answer, one free message per click, at most SIMMER_MAX times per question.
	   The first answer stays folded under the new one, like after a better model. */
	function simmerDraft(i) { return betterDraft(i).concat([{ role: "assistant", content: i.am.content }, { role: "user", content: A.SIMMER }]); }
	function simmerOk(i) {
		return !!(A.MODELS[i.am.model] && A.MODELS[i.am.model].free && !A.isLocal(i.am.model) && FREEST.on && who() && FREEST.left > 0 && A.simmerLeft(i.am) > 0 && !hasFiles(i.c.msgs)
			&& A.safeTokens(A.systemFor(i.am.model, LANG), simmerDraft(i)) <= A.FREE.maxIn);
	}
	function betterQuote() {
		var i = betterInfo(), u = who(), me = ++betN; if (!i || !BET) return;
		BET.q = null; BET.err = ""; BET.len = S.len; renderLog();
		if (!u || betterIsFree(i, BET.k)) return;
		var k = BET.k, len = BET.len;
		withFileData(betterDraft(i)).then(function (msgs) {
			var err = A.checkMessages(msgs) || A.checkTextOnly(k, msgs); if (err) throw new Error(T(err));
			return quote({ acct: u.name, kind: "chat", model: k, len: len, messages: msgs });
		}).then(function (q) {
			if (me !== betN || !BET) return;
			if (q.status !== 200) throw new Error(T(q.error) || T("Could not get a price (HTTP {s}).", { s: q.status }));
			BET.q = q; BET.acct = u.name; BET.at = Date.now(); renderLog();
		}).catch(function (e) { if (me === betN && BET) { BET.err = (e && e.message) || String(e); renderLog(); } });
	}
	// the question and its answer are asked again: the old answer goes under the new one, what was paid before is kept for the totals
	function askAgain(um, am, k, cost) {
		(am.old = am.old || []).push({ content: am.content, model: am.model, cost: am.cost || (um.local ? "local" : um.free ? "free" : um.price || "") });
		if (um.price) (um.more = um.more || []).push(um.price);
		["price", "memo", "free", "local"].forEach(function (x) { delete um[x]; });
		um.model = am.model = k; am.cost = cost; am.content = ""; am.stop = null; am.error = null; am.retryId = null; am.pending = true; am.at = Date.now();
	}
	function putBack(am) { var o = am.old && am.old.pop(); if (!o) return; am.content = o.content; am.model = o.model; am.cost = o.cost; am.error = null; am.stop = null; am.pending = false; }
	function betterAct(a) {
		if (busy) return;
		var i = betterInfo(), u = who(); if (!i) return;
		if (a === "close") { BET = null; betN++; renderLog(); return; }
		if (a === "open") { BET = { c: i.c.id, n: i.n, am: i.am, k: i.list[0] }; betterQuote(); var s = $("ai-betsel"); if (s) s.focus({ preventScroll: true }); $("ai-log").scrollTop = $("ai-log").scrollHeight; return; }
		if (a === "simmer") { if (u && simmerOk(i)) { var sd = simmerDraft(i), sk = i.am.model; BET = null; i.am.simmer = (i.am.simmer || 0) + 1; sendFree(i.c, sd, i.um.content, u, sk, { um: i.um, am: i.am }); } return; }
		if (a !== "go" || !BET || !u) return;
		if (betterIsFree(i, BET.k)) { var fk = BET.k; BET = null; sendFree(i.c, betterDraft(i), i.um.content, u, fk, { um: i.um, am: i.am }); return; }
		var q = BET.q, k = BET.k, len = BET.len;
		if (!q) return;
		if (BET.acct !== u.name || Date.now() - BET.at > 45 * 60000) { msg(T("The price was too old, so here is a new one.")); betterQuote(); return; }   // a quote lives for an hour on the server
		setBusy(true);
		msg(T("Price: {p} HBD ({usd}). Confirm the payment in Hive Keychain…", { p: q.price, usd: A.fmtUsd(q.usd) }));
		pay(q).then(function () {
			askAgain(i.um, i.am, k, q.price);
			i.um.price = q.price; i.um.memo = q.memo; i.um.len = len; i.um.acct = u.name;
			BET = null; i.c.at = Date.now(); S.chats.sort(function (x, y) { return y.at - x.at; });
			save(); renderLog();
			msg(T("Paid. Waiting for the blockchain (a few seconds)…"));
			return answer(i.c, i.am, q.id, u.name);
		}).catch(function (e) {
			var m = e && e.message || String(e);
			msg(/cancel|declin|denied/i.test(m) ? T("Payment cancelled: nothing was sent.") : T(m), "err");
		}).then(function () { setBusy(false); renderLog(); });
	}
	function send(force) {
		if (busy) return;
		var u = who();
		var text = $("ai-in").value.trim();
		if (!text && !PEND.length) { $("ai-in").focus(); return; }
		// "make a picture of ..." in the chat: offer the Picture / Video tab instead (the chat models only write text)
		var wm = force === true ? null : A.wantsMedia(text);
		if (wm && (wm.kind === "image" ? status.image : status.video)) { offerMedia(wm, text); return; }
		autoResolve();
		if (S.auto && autoChecking()) return;
		if (A.isLocal(S.model)) return sendLocal();
		if (!status.chat) { msg(T("MES AI chat is coming soon."), "err"); return; }
		if (!u) { msg(A.MODELS[S.model].free ? T("Log in with your Hive account (above) for your free messages, or pick 🖥️ Free on this device: no account needed.") : T("Log in with your Hive account first (above)."), "err"); $("ai-acct-card").scrollIntoView({ block: "center" }); return; }
		if (A.MODELS[S.model].text && PEND.length) { msg(T("This model reads text only. Pick Claude or ChatGPT for pictures and PDFs, or remove the files."), "err"); return; }
		var draft = draftMessages(), sentFiles = PEND.slice();
		var c = cur();
		// a failed exchange at the end is dropped before the new message
		while (c.msgs.length && (c.msgs[c.msgs.length - 1].error || c.msgs[c.msgs.length - 1].role === "user") && !c.msgs[c.msgs.length - 1].retryId) c.msgs.pop();
		if (freeApplies()) {
			draft = draftMessages();   // after dropping the failed exchange
			if (A.safeTokens(A.systemFor(S.model, LANG), draft) > A.FREE.maxIn) { msg(T("This chat is too long for a free message. Start a new chat, or untick free messages to pay for this one."), "err"); return; }
			return sendFree(c, draft, text, u);
		}
		var mk = S.model, len = S.len;   // what is quoted is what is paid for and shown, whatever is clicked meanwhile
		setBusy(true);
		msg(T("Getting the exact price…"));
		withFileData(draft).then(function (msgs) {
			var err = A.checkMessages(msgs);
			if (err) throw new Error(T(err));
			return quote({ acct: u.name, kind: "chat", model: mk, len: len, messages: msgs });
		}).then(function (q) {
			if (q.status !== 200) throw new Error(T(q.error) || T("Could not get a price (HTTP {s}).", { s: q.status }));
			msg(T("Price: {p} HBD ({usd}). Confirm the payment in Hive Keychain…", { p: q.price, usd: A.fmtUsd(q.usd) }));
			return pay(q).then(function () { return q; });
		}).then(function (q) {
			var um = { role: "user", content: text, at: Date.now(), price: q.price, memo: q.memo, model: mk, len: len, acct: u.name };
			if (sentFiles.length) {
				um.files = sentFiles.map(function (f) { var o = { id: f.id, t: f.t, name: f.name }; if (f.pages) o.pages = f.pages; return o; });
				sentFiles.forEach(function (f) { filePut(f).catch(function () {}); });
				PEND = PEND.filter(function (f) { return sentFiles.indexOf(f) < 0; }); paintFiles();
			}
			var am = { role: "assistant", content: "", at: Date.now(), pending: true, model: mk, cost: q.price };
			if (!c.msgs.length) c.title = (text || sentFiles.map(function (f) { return f.name; }).join(", ")).replace(/\s+/g, " ").slice(0, 60);
			c.msgs.push(um, am); c.at = Date.now();
			S.chats.sort(function (a, b) { return b.at - a.at; });
			$("ai-in").value = "";
			save(); renderLog();
			msg(T("Paid. Waiting for the blockchain (a few seconds)…"));
			return answer(c, am, q.id, u.name);
		}).catch(function (e) {
			var m = e && e.message || String(e);
			msg(/cancel|declin|denied/i.test(m) ? T("Payment cancelled: nothing was sent.") : T(m), "err");
		}).then(function () { setBusy(false); });
	}
	function answer(c, am, id, acct) {
		var last = 0;
		return runReq(id, acct, function (n) { msg(T("Waiting for the blockchain… ({s} s)", { s: n * 3 })); }).then(function (r) {
			msg("");
			return readStream(r, function (p) {
				if (p.t === "text") { am.content += p.v; am.thinking = false; if (Date.now() - last > 90) { last = Date.now(); renderLog(); } }
				else if (p.t === "think") { am.thinking = true; renderLog(); }
				else if (p.t === "done") { am.stop = p.stop; am.pending = false; }
				else if (p.t === "error") { am.error = p.msg; am.pending = false; am.retryId = p.retry ? id : null; }
			});
		}).catch(function () { am.error = T("The connection broke before the answer finished."); am.retryId = id; }).then(function () {
			am.pending = false;
			if (!am.error && !am.content) { am.error = T("No answer came back."); am.retryId = id; }
			if (am.error && am.content) am.content += "\n\n" + T("*(cut off)*");
			am.acct = acct;
			save(); renderLog();
		});
	}
	function retry(i) {
		if (busy) return;
		var c = cur(), am = c.msgs[i]; if (!am || !am.retryId) return;
		var id = am.retryId, acct = (c.msgs[i - 1] && c.msgs[i - 1].acct) || (who() || {}).name;
		am.error = null; am.retryId = null; am.content = ""; am.pending = true; am.stop = null;
		setBusy(true); renderLog();
		answer(c, am, id, acct).then(function () { setBusy(false); });
	}

	/* ---------- pictures and videos (2026-11-21: side list + search like the chats, reference pictures, edits) ---------- */
	var db = null;
	function idb() {
		if (db) return db;
		db = new Promise(function (res, rej) {
			var o = indexedDB.open("mes-ai", 1);
			o.onupgradeneeded = function () { o.result.createObjectStore("img"); };
			o.onsuccess = function () { res(o.result); }; o.onerror = function () { rej(o.error); };
		});
		return db;
	}
	function idbDo(mode, fn) { return idb().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("img", mode), s = t.objectStore("img"), r = fn(s); t.oncomplete = function () { res(r && r.result); }; t.onerror = function () { rej(t.error); }; }); }); }
	function imgList() { try { return JSON.parse(localStorage.getItem(LS_IMG) || "[]"); } catch (e) { return []; } }
	function imgSave(l) { try { localStorage.setItem(LS_IMG, JSON.stringify(l)); } catch (e) {} }
	function b64Blob(b64, mime) { var bin = atob(b64), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: mime }); }
	var urls = {};
	// an object URL for a stored blob (pictures: key = id, videos: "v:" + id, reference pictures: "f:" + id as base64)
	function blobUrl(key) {
		if (urls[key]) return Promise.resolve(urls[key]);
		return idbDo("readonly", function (s) { return s.get(key); }).then(function (v) {
			if (!v) return null;
			var blob = v instanceof Blob ? v : (v && v.data ? b64Blob(v.data, v.mt) : null);
			if (!blob) return null;
			return (urls[key] = URL.createObjectURL(blob));
		}).catch(function () { return null; });
	}
	function fillSrc(scope) {
		scope.querySelectorAll("[data-src]").forEach(function (el) {
			var k = el.getAttribute("data-src"); el.removeAttribute("data-src");
			blobUrl(k).then(function (u) { if (u) el.src = u; else if (el.tagName === "IMG") el.classList.add("ai-gone"); });
		});
	}

	/* reference pictures waiting to be sent: M.img.pend / M.vid.pend = [{id, mt, data, name}] */
	var M = {
		img: { pend: [], tab: "img", list: imgList, saveList: imgSave, sel: "isel", q: "", el: { refs: "ai-irefs", side: "ai-ilist", stage: "ai-istage", search: "ai-isearch", prompt: "ai-prompt", cur: "ai-icur", comp: "ai-icomp", label: "ai-plabel", file: "ai-ifile" } },
		vid: { pend: [], tab: "vid", list: function () { return vids(); }, saveList: function (l) { vidsSave(l); }, sel: "vsel", q: "", el: { refs: "ai-vrefs", side: "ai-vlist", stage: "ai-vstage", search: "ai-vsearch", prompt: "ai-vprompt", cur: "ai-vcur", comp: "ai-vcomp", label: "ai-vlabel", file: "ai-vfile" } }
	};
	function maxRefs(kind) { return kind === "img" ? A.maxRefs("image", S.imod) : A.maxRefs("video", $("ai-vmodel").value); }
	function refChars(kind) { return M[kind].pend.reduce(function (n, f) { return n + f.data.length; }, 0); }
	// adds pictures (Files or Blobs) as reference pictures 1, 2, ...; shrunk to at most REFS.side px
	function addRefs(kind, files, front) {
		files = [].slice.call(files || []).filter(function (f) { return /^image\//.test(f.type || "") || f instanceof Blob; });
		if (!files.length) return Promise.resolve();
		var notes = [], chain = Promise.resolve(), P = M[kind];
		files.forEach(function (f) {
			chain = chain.then(function () {
				var max = maxRefs(kind), name = f.name || T("picture");
				if (!max) { notes.push(T("This model can't take pictures. Pick another model.")); return; }
				if (P.pend.length >= max) {
					if (max === 1) P.pend = []; // a video starts from one picture: the new one replaces it
					else { notes.push(max === 1 ? T("One picture at most with this model.") : T("{n} pictures at most with this model.", { n: max })); return; }
				}
				return shrinkImage(f, A.REFS.side).then(function (r) {
					if (refChars(kind) + r.data.length > A.REFS.total) { notes.push(T("{name}: too big together with the other pictures.", { name: name })); return; }
					var o = { id: A.newId(), mt: r.mt, data: r.data, name: name };
					if (front) P.pend.unshift(o); else P.pend.push(o);
				}, function () { notes.push(T("{name}: this picture type can't be read here. Use JPEG or PNG.", { name: name })); });
			});
		});
		return chain.then(function () { paintRefs(kind); paintPrice(); if (notes.length) msg(notes.join(" "), "err"); });
	}
	function paintRefs(kind) {
		var P = M[kind], box = $(P.el.refs), max = maxRefs(kind);
		box.hidden = !P.pend.length;
		box.innerHTML = P.pend.map(function (f, i) {
			return '<span class="ai-ref"><img alt="" src="data:' + f.mt + ";base64," + f.data + '"><b class="ai-refn">' + (kind === "vid" ? "▶" : i + 1) + "</b>" +
				'<button type="button" data-unref="' + i + '" aria-label="' + esc(T("Remove picture {n}", { n: i + 1 })) + '" title="' + esc(T("Remove")) + '">×</button></span>';
		}).join("") + (P.pend.length ? '<span class="ai-refhint">' + (kind === "vid" ? T("The video starts from this picture. Say how it should move.") :
			P.pend.length === 1 ? T("Say what to change, or how to use it (picture 1).") : T("Refer to them as picture 1, picture 2… e.g. “put the person from picture 1 in front of picture 2”.")) + "</span>" : "") +
			(P.pend.length > max ? '<span class="ai-refhint ai-err">' + (max ? T("This model takes {n} at most: remove some, or pick another model.", { n: max }) : T("This model can't take pictures: pick another model.")) + "</span>" : "");
		var lab = $(P.el.label), pr = $(P.el.prompt);
		if (!P.ph0) P.ph0 = pr.placeholder;
		if (kind === "img") { lab.textContent = P.pend.length ? T("What should the new picture be?") : T("Describe the picture"); }
		else lab.textContent = P.pend.length ? T("How should the picture move?") : T("Describe the video");
		pr.placeholder = P.pend.length ? lab.textContent + "  (Ctrl+Enter)" : P.ph0;
	}
	["img", "vid"].forEach(function (kind) {
		var P = M[kind];
		$(P.el.refs).addEventListener("click", function (e) { var b = e.target.closest("[data-unref]"); if (!b || busy) return; P.pend.splice(+b.dataset.unref, 1); paintRefs(kind); paintPrice(); });
		$(P.el.file).addEventListener("change", function () { addRefs(kind, this.files); this.value = ""; });
		$(P.el.prompt).addEventListener("paste", function (e) {
			var fs = [].slice.call((e.clipboardData && e.clipboardData.files) || []).filter(function (f) { return /^image\//.test(f.type); });
			if (fs.length && !e.clipboardData.getData("text/plain")) { e.preventDefault(); addRefs(kind, fs); }
		});
		var zone = $(P.el.comp), n = 0;
		zone.addEventListener("dragenter", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) { n++; zone.classList.add("ai-drop"); } });
		zone.addEventListener("dragleave", function () { if (--n <= 0) { n = 0; zone.classList.remove("ai-drop"); } });
		zone.addEventListener("dragover", function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, "Files") >= 0) e.preventDefault(); });
		zone.addEventListener("drop", function (e) { n = 0; zone.classList.remove("ai-drop"); if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); addRefs(kind, e.dataTransfer.files); } });
		$(P.el.search).addEventListener("input", function () { P.q = this.value; paintMedia(kind); });
		$(P.el.search).addEventListener("keydown", function (e) { if (e.key === "Escape" && this.value) { e.preventDefault(); this.value = P.q = ""; paintMedia(kind); } });
	});
	$("ai-iattach").addEventListener("click", function () { $("ai-ifile").click(); });
	$("ai-vattach").addEventListener("click", function () { $("ai-vfile").click(); });
	// saves the pictures sent with a creation (so "Again with these pictures" can bring them back) -> their ids
	function keepRefs(pend) { pend.forEach(function (f) { filePut({ id: f.id, t: "img", mt: f.mt, name: f.name, data: f.data }).catch(function () {}); }); return pend.map(function (f) { return f.id; }); }
	function refsBack(kind, ids) {
		return Promise.all((ids || []).map(fileGet)).then(function (got) {
			M[kind].pend = got.filter(Boolean).map(function (f, i) { return { id: A.newId(), mt: f.mt, data: f.data, name: f.name || T("picture") + " " + (i + 1) }; });
			paintRefs(kind); paintPrice();
		});
	}

	/* the side list and the big view */
	function mediaWords(kind) { return norm(M[kind].q).split(/\s+/).filter(Boolean); }
	function mediaShown(kind) {
		var w = mediaWords(kind);
		return M[kind].list().filter(function (it) { var t = norm(it.prompt); return w.every(function (x) { return t.indexOf(x) >= 0; }); });
	}
	function itemSub(kind, it) {
		var bits = [when(it.at), it.free ? T("🎁 free") : it.price + " HBD"];
		if (kind === "vid") bits.unshift(it.seconds + " s");
		if (it.refs && it.refs.length) bits.push(kind === "vid" ? "🖼️" : "✏️ " + it.refs.length);
		return bits.join(" · ");
	}
	function paintMedia(kind) {
		var P = M[kind], all = P.list(), shown = mediaShown(kind), words = mediaWords(kind), sel = S[P.sel], vid = kind === "vid";
		if (sel && !all.some(function (x) { return x.id === sel; })) sel = S[P.sel] = null;
		var side = $(P.el.side);
		side.innerHTML = (words.length ? '<p class="ai-cnote">' + (shown.length ? (shown.length === 1 ? T("{n} found", { n: 1 }) : T("{n} found", { n: shown.length })) : T("Nothing has that.")) + "</p>" : "") +
			(!all.length ? '<p class="ai-cnote">' + (vid ? T("Your videos will be listed here.") : T("Your pictures will be listed here.")) + "</p>" : "") +
			shown.map(function (it) {
				return '<div class="ai-crow ai-mrow' + (it.id === sel ? " is-cur" : "") + '" role="listitem"><button type="button" class="ai-copen" data-msel="' + esc(it.id) + '"' + (it.id === sel ? ' aria-current="true"' : "") + ">" +
					(vid ? '<span class="ai-mthumb ai-mthumb--v" aria-hidden="true">🎬</span>' : '<img class="ai-mthumb" alt="" data-src="' + esc(it.id) + '">') +
					'<span class="ai-mtx"><span class="ai-ctitle">' + mark(it.prompt.slice(0, 80), words) + '</span><span class="ai-csub">' + esc(itemSub(kind, it)) + "</span></span></button></div>";
			}).join("");
		$(kind === "img" ? "ai-img" : "ai-vid").querySelector(".ai-cn").textContent = all.length || "";
		var stage = $(P.el.stage), it = sel && all.filter(function (x) { return x.id === sel; })[0];
		$(P.el.cur).textContent = it ? it.prompt.slice(0, 80) : "";
		if (it) {
			var i = shown.indexOf(it);
			stage.innerHTML = '<figure class="ai-big">' +
				'<div class="ai-bigpic">' + (vid ? '<video controls playsinline preload="metadata" data-src="v:' + esc(it.id) + '"></video>' : '<img alt="' + esc(it.prompt) + '" data-src="' + esc(it.id) + '">') +
				(i > 0 ? '<button type="button" class="ai-nav ai-nav--l" data-mstep="-1" aria-label="' + esc(T("Previous")) + '">‹</button>' : "") +
				(i >= 0 && i < shown.length - 1 ? '<button type="button" class="ai-nav ai-nav--r" data-mstep="1" aria-label="' + esc(T("Next")) + '">›</button>' : "") + "</div>" +
				"<figcaption>" + (it.refs && it.refs.length ? '<span class="ai-usedrefs">' + it.refs.map(function (r, j) { return '<span class="ai-ref ai-ref--s"><img alt="" data-src="f:' + esc(r) + '"><b class="ai-refn">' + (vid ? "▶" : j + 1) + "</b></span>"; }).join("") + "</span>" : "") +
				'<span class="ai-bigtx">' + esc(it.prompt) + '</span><span class="ai-sub">' + esc(itemSub(kind, it)) + (it.model && !vid && A.IMAGES[it.model] ? " · " + esc(T(A.IMAGES[it.model].name)) : "") + (vid && it.res ? " · " + esc(it.res) : "") + "</span></figcaption>" +
				'<div class="ai-macts">' +
				(vid ? "" : '<button type="button" class="ai-mini ai-mini--hi" data-mact="edit">' + T("✏️ Change this picture") + "</button>" +
					'<button type="button" class="ai-mini" data-mact="addref">' + T("＋ Use with other pictures") + "</button>" +
					'<button type="button" class="ai-mini" data-mact="tovid">' + T("🎬 Make a video from it") + "</button>") +
				'<button type="button" class="ai-mini" data-mact="again">' + (it.refs && it.refs.length ? (vid ? T("↺ Again from this picture") : T("↺ Again with these pictures")) : T("↺ Use this description")) + "</button>" +
				'<button type="button" class="ai-mini" data-mact="dl">' + T("Download") + "</button>" +
				'<button type="button" class="ai-mini ai-cdel" data-mact="rm">' + T("Delete") + "</button></div></figure>";
		} else if (shown.length) {
			stage.innerHTML = '<div class="ai-gal">' + shown.map(function (x) {
				return '<button type="button" class="ai-tile" data-msel="' + esc(x.id) + '" title="' + esc(x.prompt.slice(0, 200)) + '">' +
					(vid ? '<video muted playsinline preload="metadata" data-src="v:' + esc(x.id) + '"></video>' : '<img alt="' + esc(x.prompt.slice(0, 120)) + '" data-src="' + esc(x.id) + '">') +
					'<span class="ai-tilecap">' + esc(x.prompt.slice(0, 70)) + "</span></button>";
			}).join("") + "</div>";
		} else if (words.length) {
			stage.innerHTML = '<div class="ai-empty"><p>' + T("Nothing has that.") + "</p></div>";
		} else {
			stage.innerHTML = vid ? '<div class="ai-empty"><p>' + T("<b>Describe a video</b>, or start it from a picture (🖼️ Start from a picture, or 🎬 on any of your pictures). Each video is paid on its own.") + "</p></div>"
				: '<div class="ai-empty"><p>' + T("<b>Describe a picture</b>, or add pictures to change or combine them. Each picture is paid on its own.") + '</p><p class="ai-try">' + T("Try:") +
				' <button type="button" class="ai-mini" data-iex="' + esc(T("A watercolour fox sitting in fresh snow at sunrise, soft light")) + '">' + T("Watercolour fox") + "</button>" +
				' <button type="button" class="ai-mini" data-iex="' + esc(T("A clean flat logo of a square-root sign inside a circle, blue and white")) + '">' + T("A logo") + "</button>" +
				' <button type="button" class="ai-mini" data-iex="' + esc(T("Put the person from picture 1 in front of the place in picture 2, matching the light")) + '">' + T("Combine two pictures") + "</button></p></div>";
		}
		fillSrc(side); fillSrc(stage);
		if (it && narrowOf(kind === "img" ? "ai-img" : "ai-vid") && narrowOpen[kind === "img" ? "ai-img" : "ai-vid"]) { narrowOpen[kind === "img" ? "ai-img" : "ai-vid"] = false; paintSide(); }
	}
	function selectMedia(kind, id) { S[M[kind].sel] = id || null; save(); paintMedia(kind); }
	function mediaItem(kind, id) { return M[kind].list().filter(function (x) { return x.id === id; })[0]; }
	function delMedia(kind, id) {
		var P = M[kind], l = P.list(), i = -1; l.forEach(function (x, j) { if (x.id === id) i = j; });
		if (i < 0) return;
		var it = l[i], key = kind === "vid" ? "v:" + id : id, blob = null;
		idbDo("readonly", function (s) { return s.get(key); }).then(function (b) {
			blob = b;
			return idbDo("readwrite", function (s) { return s.delete(key); });
		}).then(function () {
			P.saveList(P.list().filter(function (x) { return x.id !== id; }));
			if (S[P.sel] === id) S[P.sel] = null; save(); paintMedia(kind);
			undoBar(T('Deleted "{title}".', { title: it.prompt.slice(0, 40) }), function () {
				if (!blob) return;
				idbDo("readwrite", function (s) { return s.put(blob, key); }).then(function () { var l2 = P.list(); l2.splice(Math.min(i, l2.length), 0, it); P.saveList(l2); S[P.sel] = id; save(); paintMedia(kind); });
			});
		});
	}
	function mediaBlob(kind, id) { return idbDo("readonly", function (s) { return s.get(kind === "vid" ? "v:" + id : id); }); }
	function onMediaClick(kind, e) {
		var b = e.target.closest("button"); if (!b) return;
		var P = M[kind], d = b.dataset;
		if (d.msel) { selectMedia(kind, d.msel); return; }
		if (d.iex) { $("ai-prompt").value = d.iex; paintPrice(); $("ai-prompt").focus(); return; }
		if (d.mstep) { var sh = mediaShown(kind), i = sh.map(function (x) { return x.id; }).indexOf(S[P.sel]) + (+d.mstep); if (sh[i]) selectMedia(kind, sh[i].id); return; }
		var it = mediaItem(kind, S[P.sel]); if (!it || !d.mact) return;
		if (d.mact === "dl") mediaBlob(kind, it.id).then(function (blob) {
			if (!blob) return; var a = document.createElement("a"); a.href = URL.createObjectURL(blob);
			a.download = "mes-ai-" + it.id + "." + ((blob.type.split("/")[1] || (kind === "vid" ? "mp4" : "webp")).replace("jpeg", "jpg"));
			a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
		});
		if (d.mact === "rm") delMedia(kind, it.id);
		if (d.mact === "again") { $(P.el.prompt).value = it.prompt; refsBack(kind, it.refs).then(function () { $(P.el.prompt).focus(); }); }
		if (d.mact === "edit" || d.mact === "addref" || d.mact === "tovid") {
			var to = d.mact === "tovid" ? "vid" : "img";
			mediaBlob("img", it.id).then(function (blob) {
				if (!blob) return;
				if (d.mact === "edit") { M.img.pend = []; $("ai-prompt").value = ""; }
				if (to === "vid") { M.vid.pend = []; showTab("vid"); }
				return addRefs(to, [new File([blob], "picture.webp", { type: blob.type || "image/webp" })]).then(function () {
					var pr = $(M[to].el.prompt);
					if (d.mact === "edit") pr.placeholder = T("What should change? e.g. make the sky stormy  (Ctrl+Enter)");
					pr.focus(); $(M[to].el.comp).scrollIntoView({ block: "nearest", behavior: "smooth" });
				});
			});
		}
	}
	$("ai-img").addEventListener("click", function (e) { if (e.target.closest("#ai-istage, #ai-ilist")) onMediaClick("img", e); });
	$("ai-vid").addEventListener("click", function (e) { if (e.target.closest("#ai-vstage, #ai-vlist")) onMediaClick("vid", e); });
	$("ai-iall").addEventListener("click", function () { selectMedia("img", null); });
	$("ai-vall").addEventListener("click", function () { selectMedia("vid", null); });
	$("ai-inew").addEventListener("click", function () { if (busy) return; M.img.pend = []; paintRefs("img"); $("ai-prompt").value = ""; selectMedia("img", null); paintPrice(); $("ai-prompt").focus(); });
	$("ai-vnew").addEventListener("click", function () { if (busy) return; M.vid.pend = []; paintRefs("vid"); $("ai-vprompt").value = ""; selectMedia("vid", null); paintPrice(); $("ai-vprompt").focus(); });
	document.addEventListener("keydown", function (e) {
		if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey) return;
		var t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|VIDEO)$/.test(t.tagName))) return;
		var kind = S.tab === "img" ? "img" : S.tab === "vid" ? "vid" : null; if (!kind || !S[M[kind].sel]) return;
		var r = $(kind === "img" ? "ai-img" : "ai-vid").getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
		var sh = mediaShown(kind), i = sh.map(function (x) { return x.id; }).indexOf(S[M[kind].sel]) + (e.key === "ArrowRight" ? 1 : -1);
		if (sh[i]) { e.preventDefault(); selectMedia(kind, sh[i].id); }
	});

	function mockImage(prompt, size, refs) {
		var wh = size.split("x").map(Number), cv = document.createElement("canvas"); cv.width = wh[0] / 4; cv.height = wh[1] / 4;
		var x = cv.getContext("2d"), g = x.createLinearGradient(0, 0, cv.width, cv.height);
		g.addColorStop(0, "#5b3fd6"); g.addColorStop(1, "#0f766e"); x.fillStyle = g; x.fillRect(0, 0, cv.width, cv.height);
		x.fillStyle = "#fff"; x.font = "bold 14px sans-serif"; x.fillText(refs && refs.length ? "Simulated edit" : "Simulated picture", 12, 24); x.font = "12px sans-serif"; x.fillText(prompt.slice(0, 40), 12, 44);
		// the reference pictures drawn small along the bottom, so an edit visibly used them
		return Promise.all((refs || []).map(function (r) { return createImageBitmap(b64Blob(r.data, r.mt)).catch(function () { return null; }); })).then(function (bms) {
			var w = Math.min(70, (cv.width - 16) / Math.max(1, bms.length) - 6);
			bms.forEach(function (bm, i) { if (bm) x.drawImage(bm, 10 + i * (w + 6), cv.height - w - 10, w, w); });
			return new Promise(function (res) { cv.toBlob(res, "image/webp", 0.85); });
		});
	}
	var pendingImg = null; // {id, prompt, quality, size, price, acct, refs} when a picture failed after payment
	$("ai-make").addEventListener("click", function () { makeImage(false); });
	$("ai-prompt").addEventListener("keydown", function (e) { if (isSendKey(e)) { e.preventDefault(); makeImage(false); } });
	function makeImage(isRetry) {
		if (busy) return;
		var u = who();
		var prompt = $("ai-prompt").value.trim(), quality = $("ai-q").value, size = $("ai-size").value, imod = S.imod, refs = M.img.pend.slice();
		if (!status.image || !provOn(A.IMAGES[imod].prov)) { msg(T("{name} pictures are coming soon.", { name: T(A.IMAGES[imod].name) }), "err"); return; }
		if (!u) { msg(T("Log in with your Hive account first (above)."), "err"); return; }
		var err = isRetry ? null : A.checkImage(prompt, quality, size, imod) || A.checkRefs(refs, A.maxRefs("image", imod));
		if (err) { msg(T(err), "err"); return; }
		setBusy(true);
		if (!isRetry && picsApplies()) {
			freePic(u, prompt, quality, size).then(function (blob) {
				var key = "f" + A.newId();
				return idbDo("readwrite", function (s) { return s.put(blob, key); }).then(function () {
					var l = imgList(); l.unshift({ id: key, model: imod, prompt: prompt, quality: quality, size: size, price: "0", free: true, at: Date.now() }); imgSave(l.slice(0, 300));
					$("ai-prompt").value = "";
					msg(T("Done. Your free picture is shown (kept in this browser)."), "ok");
					S.isel = key; save(); paintMedia("img");
				});
			}).catch(function (e) { msg(T(e && e.message || String(e)), "err"); }).then(function () { setBusy(false); paintPrice(); });
			return;
		}
		var sendRefs = refs.map(function (f) { return { mt: f.mt, data: f.data }; });
		var job = isRetry ? Promise.resolve(pendingImg) : quote({ acct: u.name, kind: "image", model: imod, prompt: prompt, quality: quality, size: size, refs: sendRefs }).then(function (q) {
			if (q.status !== 200) throw new Error(T(q.error) || T("Could not get a price (HTTP {s}).", { s: q.status }));
			msg(T("Price: {p} HBD ({usd}). Confirm the payment in Hive Keychain…", { p: q.price, usd: A.fmtUsd(q.usd) }));
			return pay(q).then(function () { return { id: q.id, model: imod, prompt: prompt, quality: quality, size: size, price: q.price, acct: u.name, refs: refs }; });
		});
		job.then(function (j) {
			pendingImg = null;
			msg(j.refs && j.refs.length ? T("Paid. Changing the picture (this takes up to a minute)…") : T("Paid. Making the picture (this takes up to a minute)…"));
			if (mock) {
				var info = MOCK_Q[j.id]; info.tries++;
				if (/fail/i.test(j.prompt) && info.tries === 1) return { j: j, err: { msg: T("Simulated failure after payment."), retry: true } };
				return sleep(1200).then(function () { return mockImage(j.prompt, j.size, j.refs); }).then(function (blob) { return { j: j, blob: blob }; });
			}
			return runReq(j.id, j.acct, function (n) { msg(T("Waiting for the blockchain… ({s} s)", { s: n * 3 })); }).then(function (r) {
				if (r.error) return { j: j, err: { msg: r.error.error, retry: r.error.retry } };
				return jsonOf(r).then(function (d) { return d.t === "image" ? { j: j, blob: b64Blob(d.b64, d.mime) } : { j: j, err: { msg: d.msg || d.error, retry: d.retry } }; });
			});
		}).then(function (out) {
			if (!out) return;
			if (out.err) {
				if (out.err.retry) { pendingImg = out.j; msg(T(out.err.msg) + " ", "err"); addRetryImg(); }
				else msg(T(out.err.msg) || T("The picture failed."), "err");
				return;
			}
			var key = out.j.id, refIds = keepRefs(out.j.refs || []);
			return idbDo("readwrite", function (s) { return s.put(out.blob, key); }).then(function () {
				var l = imgList(), rec = { id: key, model: out.j.model, prompt: out.j.prompt, quality: out.j.quality, size: out.j.size, price: out.j.price, at: Date.now() };
				if (refIds.length) rec.refs = refIds;
				l.unshift(rec); imgSave(l.slice(0, 300));
				M.img.pend = []; paintRefs("img"); $("ai-prompt").value = "";
				msg(T("Done. Your picture is shown (kept in this browser): change it again with ✏️, or make a video from it."), "ok");
				S.isel = key; save(); paintMedia("img"); paintPrice();
			});
		}).catch(function (e) {
			var m = e && e.message || String(e);
			msg(/cancel|declin|denied/i.test(m) ? T("Payment cancelled: nothing was sent.") : T(m), "err");
		}).then(function () { setBusy(false); });
	}
	function addRetryImg() {
		var b = document.createElement("button"); b.type = "button"; b.className = "tu-btn tu-btn--primary"; b.textContent = T("Try again (free)");
		b.addEventListener("click", function () { makeImage(true); });
		$("ai-msg").appendChild(b);
	}

	/* ---------- videos (Grok Imagine): pay, start a job, follow it every 5 s, fetch the file into IndexedDB ---------- */
	var V = A.VIDEO, LS_VJ = "mes-ai:vjobs", LS_VID = "mes-ai:vids";
	// video models grouped by company (2026-11-23: + OpenRouter's Seedance 2.0 Mini and Veo 3.1 Lite); each has its own lengths and qualities
	function fillVmodels() {
		var cur = $("ai-vmodel").value || "lite", vg = { xai: "Grok (xAI)", openrouter: T("More (Seedance, Veo)") };
		$("ai-vmodel").innerHTML = Object.keys(vg).map(function (p) {
			return '<optgroup label="' + esc(vg[p]) + '">' + Object.keys(V.models).filter(function (k) { return V.models[k].prov === p; }).map(function (k) { var on = provOn(p); return '<option value="' + k + '"' + (on ? "" : " disabled") + ">" + esc(T(V.models[k].name)) + (on ? "" : " (" + T("soon") + ")") + "</option>"; }).join("") + "</optgroup>";
		}).join("");
		if (!V.models[cur] || !provOn(V.models[cur].prov)) cur = Object.keys(V.models).filter(function (k) { return provOn(V.models[k].prov); })[0] || "lite";
		$("ai-vmodel").value = cur;
		paintVres();
	}
	function paintVres() {
		var k = $("ai-vmodel").value, rs = A.videoRes(k), cur = $("ai-vres").value, ds = A.videoDurations(k), cs = +$("ai-vsec").value || 5;
		$("ai-vres").innerHTML = rs.map(function (r) { return '<option value="' + r + '">' + r + "</option>"; }).join("");
		$("ai-vres").value = rs.indexOf(cur) >= 0 ? cur : rs[0];
		var near = ds.reduce(function (a, d) { return Math.abs(d - cs) < Math.abs(a - cs) ? d : a; }, ds[0]);
		$("ai-vsec").innerHTML = ds.map(function (d) { return '<option value="' + d + '"' + (d === near ? " selected" : "") + ">" + T("{n} seconds", { n: d }) + "</option>"; }).join("");
	}
	fillVmodels();
	function vq() { return A.videoQuote($("ai-vmodel").value, +$("ai-vsec").value, $("ai-vres").value, M ? M.vid.pend.length : 0); }
	function paintVprice() {
		var q = vq();
		$("ai-vprice").innerHTML = "<b>" + q.price + " HBD</b> <span class=\"ai-sub\">(" + usdOf(q) + ")</span>";
		var von = status.video && provOn(V.models[$("ai-vmodel").value].prov);
		$("ai-vmake").disabled = !(von && !busy);
		$("ai-vmake").textContent = von ? T("Pay & create") : T("Coming soon");
		$("ai-vattach").hidden = !A.maxRefs("video", $("ai-vmodel").value);
	}
	$("ai-vmodel").addEventListener("change", function () { paintVres(); paintRefs("vid"); paintVprice(); });
	["ai-vsec", "ai-vres"].forEach(function (id) { $(id).addEventListener("change", paintVprice); });
	function vjobs() { try { return JSON.parse(localStorage.getItem(LS_VJ) || "[]"); } catch (e) { return []; } }
	function vjobsSave(l) { try { localStorage.setItem(LS_VJ, JSON.stringify(l)); } catch (e) {} }
	function vids() { try { return JSON.parse(localStorage.getItem(LS_VID) || "[]"); } catch (e) { return []; } }
	function vidsSave(l) { try { localStorage.setItem(LS_VID, JSON.stringify(l)); } catch (e) {} }
	function paintVjobs() {
		var l = vjobs();
		$("ai-vjobs").innerHTML = l.map(function (j) {
			var mins = Math.max(0, Math.round((Date.now() - j.at) / 60000));
			return '<div class="ai-vjob' + (j.err ? " ai-vjob--err" : "") + '"><b>' + (j.err ? "⚠ " : "⏳ ") + esc(j.prompt.slice(0, 90)) + '</b><span class="ai-sub"> · ' + esc(j.price) + " HBD · " +
				(j.err ? esc(T(j.err)) : j.dl ? T("downloading…") : T("being made ({n} min so far)", { n: mins })) + "</span>" +
				(j.retry ? ' <button type="button" class="tu-btn tu-btn--primary" data-vretry="' + j.id + '">' + T("Try again (free)") + '</button>' : "") +
				(j.err ? ' <button type="button" class="ai-mini" data-vdrop="' + j.id + '">' + T("Remove") + '</button>' : "") + "</div>";
		}).join("");
	}
	function mockVideo(prompt) {
		var cv = document.createElement("canvas"); cv.width = 320; cv.height = 180;
		var x = cv.getContext("2d"), st = cv.captureStream ? cv.captureStream(24) : null;
		if (!st || !window.MediaRecorder) return Promise.resolve(new Blob(["fake"], { type: "video/webm" }));
		var rec = new MediaRecorder(st, { mimeType: "video/webm" }), parts = [], t0 = performance.now();
		rec.ondataavailable = function (e) { parts.push(e.data); };
		return new Promise(function (res) {
			rec.onstop = function () { res(new Blob(parts, { type: "video/webm" })); };
			rec.start();
			(function draw() {
				var t = (performance.now() - t0) / 1000;
				x.fillStyle = "#3730a3"; x.fillRect(0, 0, 320, 180); x.fillStyle = "#fbbf24"; x.beginPath(); x.arc(40 + t * 110, 90, 22, 0, 7); x.fill();
				x.fillStyle = "#fff"; x.font = "bold 14px sans-serif"; x.fillText("Simulated video", 10, 20); x.font = "12px sans-serif"; x.fillText(prompt.slice(0, 40), 10, 168);
				if (t < 2) requestAnimationFrame(draw); else rec.stop();
			})();
		});
	}
	var MOCK_V = {};
	function vstatusReq(j) {
		if (mock) {
			var m = MOCK_V[j.id] || (MOCK_V[j.id] = { polls: 0 }); m.polls++;
			if (/fail/i.test(j.prompt) && !j.retried && m.polls > 1) return Promise.resolve({ status: "failed", retry: true, msg: T("Simulated failure.") });
			return Promise.resolve(m.polls > 2 ? { status: "done" } : { status: "pending" });
		}
		return post({ op: "vstatus", id: j.id, acct: j.acct }).then(jsonOf);
	}
	function vfetch(j) {
		if (mock) return mockVideo(j.prompt);
		return fetch("/api/ai?op=vfile&id=" + encodeURIComponent(j.id) + "&acct=" + encodeURIComponent(j.acct), { credentials: "omit" }).then(function (r) {
			if (!r.ok) return jsonOf(r).then(function (e) { throw new Error(T(e.error) || T("Could not download the video.")); });
			return r.blob();
		});
	}
	var vtimer = null;
	function vpoll() {
		clearTimeout(vtimer);
		var l = vjobs().filter(function (j) { return !j.err && !j.dl; });
		paintVjobs();
		if (!l.length) return;
		Promise.all(l.map(function (j) {
			return vstatusReq(j).then(function (s) {
				var all = vjobs(), me = all.filter(function (x) { return x.id === j.id; })[0]; if (!me) return;
				if (s.status === "done") {
					me.dl = true; vjobsSave(all); paintVjobs();
					return vfetch(me).then(function (blob) {
						return idbDo("readwrite", function (st) { return st.put(blob, "v:" + me.id); }).then(function () {
							var v = vids(), rec = { id: me.id, prompt: me.prompt, seconds: me.seconds, res: me.res, price: me.price, at: Date.now() };
							if (me.refs && me.refs.length) rec.refs = me.refs;
							v.unshift(rec); vidsSave(v.slice(0, 100));
							vjobsSave(vjobs().filter(function (x) { return x.id !== me.id; })); S.vsel = me.id; save(); paintMedia("vid"); msg(T("Your video is ready (kept in this browser)."), "ok");
						});
					}).catch(function (e) { var a = vjobs(), m2 = a.filter(function (x) { return x.id === me.id; })[0]; if (m2) { m2.dl = false; m2.err = e.message; vjobsSave(a); } });
				}
				if (s.status === "failed") { me.err = s.msg || T("The video failed."); me.retry = !!s.retry; vjobsSave(all); }
				if (s.error) { me.err = s.error; vjobsSave(all); }
			}).catch(function () { /* network blip: next round */ });
		})).then(function () { paintVjobs(); if (vjobs().some(function (j) { return !j.err && !j.dl; })) vtimer = setTimeout(vpoll, mock ? 1500 : 5000); });
	}
	function startVideo(j, isRetry) {
		var go = mock ? Promise.resolve({ t: "video" }) : runReq(j.id, j.acct, function (n) { msg(T("Waiting for the blockchain… ({s} s)", { s: n * 3 })); }).then(function (r) { return r.error ? { err: r.error } : jsonOf(r); });
		return go.then(function (d) {
			if (d.err || d.t !== "video") { var e = d.err || d; j.err = e.error || e.msg || T("The video could not start."); j.retry = !!e.retry; }
			else { j.err = null; j.retry = false; j.at = Date.now(); if (isRetry) j.retried = true; msg(T("Paid. Your video is being made: it takes a few minutes."), "ok"); }
			var l = vjobs().filter(function (x) { return x.id !== j.id; }); l.unshift(j); vjobsSave(l); vpoll();
		});
	}
	$("ai-vmake").addEventListener("click", makeVideo);
	$("ai-vprompt").addEventListener("keydown", function (e) { if (isSendKey(e)) { e.preventDefault(); makeVideo(); } });
	function makeVideo() {
		if (busy) return;
		var u = who(), prompt = $("ai-vprompt").value.trim(), model = $("ai-vmodel").value, sec = +$("ai-vsec").value, res = $("ai-vres").value, audio = $("ai-vaudio").checked, refs = M.vid.pend.slice();
		if (!status.video) { msg(T("Videos are coming soon."), "err"); return; }
		if (!u) { msg(T("Log in with your Hive account first (above)."), "err"); return; }
		var err = A.checkVideo(prompt, model, sec, res, refs.length > 0) || A.checkRefs(refs, A.maxRefs("video", model)); if (err) { msg(T(err), "err"); return; }
		setBusy(true);
		var sendRefs = refs.map(function (f) { return { mt: f.mt, data: f.data }; });
		var qreq = mock ? Promise.resolve((function () { var q = A.videoQuote(model, sec, res, refs.length), id = A.newId(); return { status: 200, id: id, memo: A.memoFor(id), price: q.price, usd: q.hbd }; })())
			: quote({ acct: u.name, kind: "video", prompt: prompt, model: model, seconds: sec, res: res, audio: audio, refs: sendRefs });
		qreq.then(function (q) {
			if (q.status !== 200) throw new Error(T(q.error) || T("Could not get a price (HTTP {s}).", { s: q.status }));
			msg(T("Price: {p} HBD ({usd}). Confirm the payment in Hive Keychain…", { p: q.price, usd: A.fmtUsd(q.usd) }));
			return pay(q).then(function () {
				var refIds = keepRefs(refs); M.vid.pend = []; paintRefs("vid");
				var j = { id: q.id, acct: u.name, prompt: prompt, seconds: sec, res: res, price: q.price, at: Date.now() };
				if (refIds.length) j.refs = refIds;
				return startVideo(j, false);
			});
		}).catch(function (e) { var m = e && e.message || String(e); msg(/cancel|declin|denied/i.test(m) ? T("Payment cancelled: nothing was sent.") : T(m), "err"); })
			.then(function () { setBusy(false); });
	}
	$("ai-vjobs").addEventListener("click", function (e) {
		var b = e.target.closest("button"); if (!b) return;
		if (b.dataset.vretry) { var j = vjobs().filter(function (x) { return x.id === b.dataset.vretry; })[0]; if (j) { if (mock) MOCK_V[j.id] = { polls: 0 }; startVideo(j, true); } }
		if (b.dataset.vdrop) { vjobsSave(vjobs().filter(function (x) { return x.id !== b.dataset.vdrop; })); paintVjobs(); }
	});

	/* ---------- chat -> Pictures / Videos: a chat model writes text; "make a picture of ..." is offered to the right tab ---------- */
	function offerMedia(wm, text) {
		var isV = wm.kind === "video", m = $("ai-msg");
		msg(isV ? T("This sounds like a video. The chat models write text; videos are made in the 🎬 Video tab.") : T("This sounds like a picture. The chat models write text; pictures are made in the 🖼️ Picture tab."));
		var go = document.createElement("button"); go.type = "button"; go.className = "tu-btn tu-btn--primary";
		go.textContent = isV ? T("🎬 Make it in Video") : T("🖼️ Make it in Picture");
		go.addEventListener("click", function () {
			var kind = isV ? "vid" : "img", pics = PEND.filter(function (f) { return f.t === "img"; });
			showTab(kind);
			$(M[kind].el.prompt).value = wm.prompt;
			$("ai-in").value = "";
			var add = pics.length ? addRefs(kind, pics.map(function (f) { return new File([b64Blob(f.data, f.mt)], f.name || "picture", { type: f.mt }); })) : Promise.resolve();
			PEND = PEND.filter(function (f) { return f.t !== "img"; }); paintFiles();
			add.then(function () { msg(T("Check the description and the price, then press Pay & create."), "ok"); paintPrice(); $(M[kind].el.prompt).focus(); });
		});
		var anyway = document.createElement("button"); anyway.type = "button"; anyway.className = "tu-btn tu-btn--ghost";
		anyway.textContent = T("Send it to the chat anyway");
		anyway.addEventListener("click", function () { msg(""); send(true); });
		m.appendChild(go); m.appendChild(anyway);
		go.focus();
	}

	/* ---------- 💾 saving: cloud file (MESCloud), Hive backup (MESHiveStore), file backup ---------- */
	function sig() { return S.chats.map(function (c) { return c.id + ":" + c.msgs.filter(function (m) { return !m.pending; }).length + ":" + c.at + ":" + (c.mt || 0); }).join("|") + "|" + folderNames().join("/"); }
	function mergeIn(chats, how, folders) {
		var r = A.mergeChats(S.chats, chats);
		S.chats = r.chats; (folders || []).forEach(ensureFolder); S.chats.forEach(function (c) { if (c.folder) ensureFolder(c.folder); }); if (!S.chats.some(function (c) { return c.id === S.cur; })) S.cur = S.chats[0] ? S.chats[0].id : null;
		save(); renderLog(); paintPrice();
		var body = r.added || r.updated ? (r.added === 1 ? T("{n} new chat", { n: r.added }) : T("{n} new chats", { n: r.added })) + (r.updated ? ", " + T("{n} updated", { n: r.updated }) : "") + "." : T("you already had all of them.");
		return (how ? how + ": " : "") + body;
	}
	$("ai-export").addEventListener("click", function () { var d = $("ai-save"); d.open = true; d.scrollIntoView({ block: "nearest", behavior: "smooth" }); });
	function download(name, text, type) {
		var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; a.click();
		setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
	}
	$("ai-dl-md").addEventListener("click", function () {
		var c = A.cleanChat(cur()); if (!c || !c.msgs.length) { msg(T("This chat is empty."), "err"); return; }
		download((c.title.replace(/[^\w -]+/g, "").trim().slice(0, 50).replace(/ +/g, "-") || "chat") + ".md", A.chatMarkdown(c), "text/markdown");
	});
	$("ai-open-text").addEventListener("click", function () {
		var c = A.cleanChat(cur()); if (!c || !c.msgs.length) { msg(T("This chat is empty."), "err"); return; }
		var name = (c.title.replace(/[^\w -]+/g, "").trim().slice(0, 50).replace(/ +/g, "-") || "chat") + ".md";
		var f = new File([A.chatMarkdown(c)], name, { type: "text/markdown" });
		if (!window.MESLinkOpen) { download(name, A.chatMarkdown(c), "text/markdown"); return; }
		window.MESLinkOpen.sendTo("text", f, { busy: true }).catch(function (e) { msg(T("Could not open it: {m}", { m: T(e.message) }), "err"); });
	});
	$("ai-dl-all").addEventListener("click", function () {
		var b = A.backup(S.chats, 0, folderNames()); if (!b.chats.length) { msg(T("No chats to back up yet."), "err"); return; }
		download("MES AI chats " + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(b, null, 1), "application/json");
	});
	$("ai-restore").addEventListener("change", function () {
		var f = this.files && this.files[0]; this.value = ""; if (!f) return;
		f.text().then(function (t) { msg(mergeIn(A.readBackup(t), T("Restored"), A.readFolders(t)), "ok"); }).catch(function (e) { msg(T(e.message), "err"); });
	});

	// cloud: one file with every chat; auto-saved a few seconds after each change (MESCloud.changed)
	var cdoc = { name: "MES AI chats.json" }, cloudSig = null, CKEY = "mes-ai:cloud";
	function cloudKeep() {
		var l = cloud && cloud.link(cdoc);
		try { if (!l) localStorage.removeItem(CKEY); else localStorage.setItem(CKEY, JSON.stringify({ p: l.p, ref: l.p === "file" ? null : l.ref, hid: l.hid || null, name: l.name, ver: l.ver, dir: l.dir })); } catch (e) { /* ignore */ }
	}
	var cloud = window.MESCloud ? window.MESCloud.attach({
		app: "ai", folder: "MES Apps/AI", what: "chats file", title: "MES AI", defExt: "json", btnClass: "tu-btn tu-btn--ghost", mount: $("ai-cloudrow"), replaces: true,
		toast: function (t) { msg(t, "ok"); },
		exts: [".json"], accept: [{ description: "MES AI chats", accept: { "application/json": [".json"] } }],
		doc: function () { return cdoc; },
		name: function (d) { return d.name || "MES AI chats.json"; },
		bytes: function () { return Promise.resolve(new TextEncoder().encode(JSON.stringify(A.backup(S.chats, 0, folderNames())))); },
		open: function (u8, name) {
			var txt = new TextDecoder().decode(u8), chats = A.readBackup(txt);
			var note = mergeIn(chats, T("From {name}", { name: name }), A.readFolders(txt));
			cdoc = { name: name }; cloudSig = null;      // our merged copy differs from the file: the next save writes it back
			setTimeout(function () { cloudKeep(); paintSaveState(); msg(note, "ok"); if (cloud) cloud.changed(cdoc); }, 0);
			return cdoc;
		},
		dirty: function () { return cloudSig !== sig(); },
		markDirty: function () { cloudSig = null; },
		saved: function (d, name) { d.name = name; cloudSig = sig(); cloudKeep(); paintSaveState(); }
	}) : null;
	(function () { // a cloud link survives a reload
		var k = null; try { k = JSON.parse(localStorage.getItem(CKEY) || "null"); } catch (e) { /* ignore */ }
		if (!k || !cloud) return;
		function put(ref) { cdoc = { name: k.name, __mcl: { p: k.p, ref: ref, name: k.name, ver: k.ver, at: Date.now(), hid: k.hid || undefined, dir: k.dir } }; cloudSig = sig(); cloud.refresh(); paintSaveState(); }
		if (k.p !== "file") return put(k.ref);
		if (!k.hid || !window.indexedDB) return;
		var q = indexedDB.open("mes-cloud", 1);
		q.onupgradeneeded = function () { q.result.createObjectStore("h"); };
		q.onsuccess = function () { try { var r = q.result.transaction("h").objectStore("h").get(k.hid); r.onsuccess = function () { if (r.result) { r.result.__mclId = k.hid; put(r.result); } }; } catch (e) { /* ignore */ } };
	})();
	if (!cloud) $("ai-cloudrow").innerHTML = '<p class="tu-note">' + T("The cloud script did not load. Reload the page to try again.") + '</p>';
	var saveRaw = save;
	save = function () { saveRaw(); if (cloud && cloud.linked(cdoc)) { cloud.changed(cdoc); paintSaveState(); } };
	function paintSaveState() {
		var l = cloud && cloud.link(cdoc);
		var where = l ? (l.p === "file" ? l.name : (cloud.providers[l.p] ? cloud.providers[l.p].name : l.p)) : "";
		$("ai-savestate").textContent = l ? "· ☁ " + (cloudSig === sig() ? T("saved to {where}", { where: where }) : T("saving to {where}", { where: where })) : "";
	}

	// Hive: custom_json "mes_store", app "mes-ai", name "chat" (one chat) or "all"; encrypted by default ("mes-ai:hiveenc" "0" = off)
	var HAPP = "mes-ai", ENC = "mes-ai:hiveenc", hvList = null, hvBusy = false;
	function HS() { return window.MESHiveStore; }
	function hmsg(t, cls) { var m = $("ai-hv-msg"); m.textContent = t || ""; m.className = "tu-note ai-hvmsg" + (cls ? " is-" + cls : ""); }
	function hvErr(e) { return e && e.code === "cancel" ? T("Cancelled.") : e && e.code === "toobig" ? T("Too big for one Hive save (about 150 KB packed). Save one chat at a time, or use the cloud.") : (e && e.message && T(e.message)) || T("Something went wrong."); }
	function hvKb(n) { return n < 1024 ? T("{n} bytes", { n: n }) : (n / 1024).toLocaleString(LOC, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " KB"; }
	function hvWhen(t) { var d = new Date(/Z$/.test(t) ? t : t + "Z"); return isNaN(d) ? t : d.toLocaleString(L ? LOC : undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
	function paintHvWarn() {
		var w = $("ai-hv-warn"), enc = $("ai-hv-enc").checked;
		if (HS() && HS().canEncrypt && !HS().canEncrypt() && !(HS().lockMode && HS().lockMode() === "pass")) w.innerHTML = "⚠ " + T("<b>Logged in with the Keychain phone app:</b> it can't use your memo key, so pick <b>🛡 Passphrase</b> under the Encrypt tick, or the save would be public.");
		else w.innerHTML = enc ? (HS() && HS().lockMode && HS().lockMode() === "pass" ? "🛡 " + T("Locked with your passphrase (quantum-safe): only the passphrase opens it.") : "🔒 " + T("Encrypted with your memo key: only you can open it.")) + " " + T("Others can see that a backup exists, when, and its size.")
			: "⚠ " + T("<b>Public:</b> the chat text will be readable by anyone on the Hive blockchain, forever.");
		w.className = "ai-hvwarn" + (enc ? "" : " is-open");
	}
	function hvReady() {
		if (mock) { hmsg(T("Local preview: Hive saving is switched off here (no real Keychain)."), "err"); return null; }
		if (!HS() || !H) { hmsg(T("The Hive scripts did not load. Reload the page."), "err"); return null; }
		var u = H.user(); if (!u) { hmsg(T("Log in with Hive Keychain first (at the top of the page)."), "err"); $("ai-acct-card").scrollIntoView({ block: "center" }); return null; }
		return u;
	}
	function hvBusySet(b) { hvBusy = b; $("ai-hv-save").disabled = b; $("ai-hv-load").disabled = b; }
	$("ai-hv-enc").checked = (function () { try { return localStorage.getItem(ENC) !== "0"; } catch (e) { return true; } })();
	$("ai-hv-enc").addEventListener("change", function () { try { localStorage.setItem(ENC, this.checked ? "1" : "0"); } catch (e) {} paintHvWarn(); });
	if (HS() && HS().encModeUI) HS().encModeUI($("ai-hv-enc"), paintHvWarn);
	paintHvWarn();
	$("ai-hv-save").addEventListener("click", function () {
		if (hvBusy) return;
		var u = hvReady(); if (!u) return;
		var one = $("ai-hv-what").value === "chat", b = A.backup(one ? [cur()] : S.chats, 0, one ? [] : folderNames());
		if (!b.chats.length) { hmsg(one ? T("This chat is empty.") : T("No chats to save yet."), "err"); return; }
		var enc = $("ai-hv-enc").checked;
		if (!enc && !confirm(T("Save WITHOUT encryption?\n\nThe chat text will be public on the Hive blockchain, readable by anyone, and can never be deleted."))) return;
		hvBusySet(true);
		HS().save(HAPP, one ? "chat" : "all", b, { encrypt: enc, onProgress: function (m) { hmsg(T(m)); } }).then(function (r) {
			var what = one ? T("this chat") : (b.chats.length === 1 ? T("{n} chat", { n: 1 }) : T("{n} chats", { n: b.chats.length }));
			hmsg(T("Saved {what} to @{name} on Hive ({size}).", { what: what, name: u.name, size: hvKb(r.bytes) + ", " + (enc ? T("encrypted") : T("public")) }), "ok");
			hvList = null; setTimeout(function () { hvLoad(true); }, 4000);
		}).catch(function (e) { hmsg(hvErr(e), "err"); }).then(function () { hvBusySet(false); });
	});
	function hvLoad(quiet) {
		var u = hvReady(); if (!u || (hvBusy && !quiet)) return;
		hvBusySet(true); if (!quiet) hmsg(T("Looking for your saves on Hive…"));
		HS().list(u.name, { app: HAPP, pages: 30 }).then(function (saves) {
			hvList = saves.filter(function (e) { return e.name === "chat" || e.name === "all"; }).slice(0, 15);
			$("ai-hv-list").innerHTML = hvList.length ? '<ul class="ai-hvl">' + hvList.map(function (e, i) {
				return "<li><span><b>" + esc(hvWhen(e.time)) + "</b> <span class=\"ai-sub\">" + (e.name === "chat" ? T("One chat") : T("All chats")) + " · " + esc(HS().lockLabel ? T(HS().lockLabel(e)) : (e.encrypted ? T("encrypted") : T("public"))) + " · " + hvKb(e.bytes) + (e.complete ? "" : " · " + T("incomplete")) + "</span></span>" +
					(e.complete ? '<button type="button" class="tu-btn tu-btn--ghost" data-hv="' + i + '">' + T("Add to my chats") + '</button>' : "") + "</li>";
			}).join("") + "</ul>" : "";
			if (!quiet) hmsg(hvList.length ? T("Pick a save to add its chats to yours.") : T("No MES AI saves found on @{name} yet.", { name: u.name }), hvList.length ? "" : "err");
		}).catch(function (e) { hmsg(T("Could not read from Hive: {m}", { m: hvErr(e) }), "err"); }).then(function () { hvBusySet(false); });
	}
	$("ai-hv-load").addEventListener("click", function () { hvLoad(false); });
	$("ai-hv-list").addEventListener("click", function (e) {
		var b = e.target.closest("[data-hv]"); if (!b || hvBusy) return;
		var it = hvList[+b.dataset.hv]; hvBusySet(true);
		hmsg(it.lock === "pass" ? T("Unlocking with your passphrase…") : it.encrypted ? T("Confirm in Keychain: decrypt with your memo key…") : T("Opening the save…"));
		HS().load(it).then(function (d) { hmsg(mergeIn(A.readBackup(d), T("Loaded from Hive"), A.readFolders(d)), "ok"); }).catch(function (x) { hmsg(hvErr(x), "err"); }).then(function () { hvBusySet(false); });
	});

	/* ---------- tabs ---------- */
	function showTab(t) {
		S.tab = t; save();
		$("ai-tab-chat").setAttribute("aria-selected", t === "chat"); $("ai-tab-img").setAttribute("aria-selected", t === "img"); $("ai-tab-vid").setAttribute("aria-selected", t === "vid"); $("ai-tab-agent").setAttribute("aria-selected", t === "agent");
		$("ai-chat").hidden = t !== "chat"; $("ai-img").hidden = t !== "img"; $("ai-vid").hidden = t !== "vid"; $("ai-agt").hidden = t !== "agent";
		if (t === "chat" && R) R.typeset($("ai-log"));
		if (t === "img") paintMedia("img");
		if (t === "vid") { paintMedia("vid"); paintVjobs(); }
	}
	$("ai-tab-chat").addEventListener("click", function () { showTab("chat"); });
	$("ai-tab-img").addEventListener("click", function () { showTab("img"); });
	$("ai-tab-vid").addEventListener("click", function () { showTab("vid"); });
	$("ai-tab-agent").addEventListener("click", function () { showTab("agent"); });
	// 🧭 Browser tasks (agent.js = window.AIAgent): the AI works in the person's browser through the MES AI Helper extension
	if (window.AIAgent) window.AIAgent({ $: $, T: T, isSendKey: isSendKey, A: A, esc: esc, mock: mock, LANG: LANG, LOC: LOC, md: md, who: who, msg: msg, quote: quote, pay: pay, runReq: runReq, post: post, jsonOf: jsonOf, status: function () { return status; } });

	/* ---------- switched on? ---------- */
	function paintOff() {
		var o = $("ai-off");
		// a service whose key is not set yet: "Coming soon" on its tab, a note in its panel, and its button off
		[["ai-tab-img", "ai-img", status.image, "🖼️ " + T("Picture"), T("Pictures are coming soon.")], ["ai-tab-vid", "ai-vid", status.video, "🎬 " + T("Video"), T("Videos are coming soon.")]].forEach(function (x) {
			var soon = status.known && !x[2];
			$(x[0]).innerHTML = x[3] + (soon ? ' <span class="ai-soon-tag">' + T("soon") + '</span>' : "");
			var n = $(x[1]).querySelector(".ai-soon");
			if (soon && !n) { n = document.createElement("p"); n.className = "ai-soon"; n.innerHTML = "<b>" + x[4] + "</b> " + T("The page is ready; this AI service is being connected. Chat works now."); $(x[1]).insertBefore(n, $(x[1]).firstChild); }
			if (!soon && n) n.remove();
		});
		var off = status.known && !status.chat;
		o.hidden = !off;
		if (!off) return;
		o.innerHTML = T('<b>MES AI is coming soon.</b> The page is ready; the AI services are being connected. <a href="?mock=1">Try the demo</a> (simulated payment and answer).');
	}
	if (!mock) {
		fetch("/api/ai?op=status", { credentials: "omit" }).then(function (r) { return r.json(); }).then(function (j) {
			status = { chat: !!j.chat, image: !!j.image, video: !!j.video, known: true, prov: j.prov || { anthropic: !!j.chat, openai: !!j.image, xai: !!j.video } };
			FREEST.on = !!(j.free && j.free.on); FREEST.perDay = (j.free && j.free.perDay) || A.FREE.perDay; if (FREEST.on) loadFree();
			fillModels(); paintOff(); paintPrice();
		}).catch(function () { status = { chat: false, image: false, video: false, known: true, prov: {} }; fillModels(); paintOff(); paintPrice(); });
	}

	/* ---------- ⓘ: the notes / costs under each box are folded away (S.det = shown), one choice for all three tabs ---------- */
	function paintDet() {
		[].forEach.call(root.querySelectorAll("[data-det]"), function (b) {
			b.setAttribute("aria-expanded", !!S.det);
			var box = b.closest(".ai-compose"); [].forEach.call(box.querySelectorAll(".ai-det"), function (d) { d.hidden = !S.det; });
		});
	}
	root.addEventListener("click", function (e) { if (e.target.closest("[data-det]")) { S.det = !S.det; save(); paintDet(); } });
	paintDet();
	// the text-size pill of the answers goes into the chat's top bar (it had a row of its own above the answers)
	(function movePill(n) {
		var row = $("ai-chat").querySelector(".mes-ts-row--solo"), pill = row && row.querySelector(".mes-ts");
		if (pill) { pill.classList.add("ai-pill"); $("ai-chatbar").insertBefore(pill, $("ai-new")); if (!row.children.length) row.remove(); return; }
		if (n < 40) setTimeout(function () { movePill(n + 1); }, 250);
	})(0);

	/* ---------- Fill window: the whole app (account, the Chat / Picture / Video tabs and their panels), so the tabs work inside it ---------- */
	function addPanel() { if (window.MESPanel) window.MESPanel.add($("ai-app"), { bar: $("ai-modes"), t: T }); }
	if (window.MESPanel) addPanel(); else window.addEventListener("load", addPanel);

	if (H && H.onChange) H.onChange(function () { paintAcct(); });
	paintAcct(); renderLog(); showTab(S.tab); paintOff(); if (mock) loadFree(); paintPrice(); vjobsSave(vjobs().map(function (j) { j.dl = false; return j; })); vpoll();
	/* Microphone in every message box (main_js/voice-input.js): what you say goes in at the cursor, never sent by itself. Where the
	   browser has no speech service (Brave, Firefox) the button is grey and says what to do instead. */
	(function () {
		if (window.Capacitor) return;
		function go() {
			["ai-in", "ai-prompt", "ai-vprompt", "ag-in"].forEach(function (id) {
				var ta = document.getElementById(id); if (!ta || !window.MESVoiceIn) return;
				MESVoiceIn.add(ta, { mode: "text", className: "ai-mic", clean: LANG === "en" ? A.cleanSpeech : null });   // "um" is a word in German / Portuguese, so English pages only
			});
		}
		if (window.MESVoiceIn) return go();
		var sc = document.createElement("script"); sc.src = "/main_js/voice-input.js?v=2"; sc.defer = true; sc.onload = go; document.head.appendChild(sc);
	})();
	// ?q= from another MES page (e.g. MES Bible's "Ask MES AI"): a fresh chat with the question typed in, ready to send (2026-12-15)
	(function () {
		var m = /[?&]q=([^&#]*)/.exec(location.search), ho = /[?&]handoff=([\w-]+)/.exec(location.search); if (!m && !ho) return;
		if (ho) takeHandoff(ho[1]);
		var q = ""; m = m || ["", ""]; try { q = decodeURIComponent(m[1].replace(/\+/g, " ")).slice(0, 8000).trim(); } catch (e) {}
		try { history.replaceState(null, "", location.pathname + location.search.replace(/([?&])q=[^&#]*&?/, "$1").replace(/([?&])handoff=[\w-]*&?/, "$1").replace(/[?&]$/, "") + location.hash); } catch (e) {}
		if (!q) return;
		showTab("chat");
		if (cur().msgs.length) { newChat(); renderLog(); }
		var ta = $("ai-in"); ta.value = q; ta.dispatchEvent(new Event("input", { bubbles: true }));
		try { ta.focus({ preventScroll: true }); ta.scrollIntoView({ block: "center" }); } catch (e) {}
		msg(T("Your question is in the box below: pick a model and press Send."), "ok");
	})();
	// ?handoff=<id>: pictures another MES page (Plant Care's "Ask with a photo") left in IndexedDB "mes-handoff", same format as image-converter/lib.js; read once, then deleted
	function takeHandoff(id) {
		try {
			var r = indexedDB.open("mes-handoff", 1); r.onupgradeneeded = function () { r.result.createObjectStore("h"); };
			r.onsuccess = function () {
				var d = r.result, t = d.transaction("h", "readwrite"), st = t.objectStore("h"), g = st.get(id), got = null; g.onsuccess = function () { got = g.result; if (got) st.delete(id); };
				t.oncomplete = function () { d.close(); if (got && got.files) addFiles(got.files.map(function (f) { return new File([f.blob], f.name || "picture.jpg", { type: f.type || "image/jpeg" }); })); };
			};
		} catch (e) {}
	}
	window.MESAIDebug = { isSendKey: isSendKey, S: S, status: status, send: send, mock: mock };
})();
