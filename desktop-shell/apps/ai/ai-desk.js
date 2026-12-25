/* MES AI for the desktop: joins the page's chat (window.MESAIApp) to the shell, shows the models, and answers questions about files. */
(function () {
	"use strict";
	var D = window.MESAIDocs, Mo = window.MESAIModels, X = null, stopped = false, $ = function (id) { return document.getElementById(id); }, root = $("ai"), pop = null, readyT = null;
	function esc(s) { return X ? X.esc(s) : String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
	function toast(t, bad) { if (X) X.msg(t, bad ? "err" : "ok"); }
	function plain(t) { var e = new Error(t); e.plain = true; return e; }

	/* ---------- models ---------- */
	function f32() { return !!(X && X.L.env && X.L.env.gpu && !X.L.env.f16); }
	function idOf(k) { return Mo.id(k, f32()); }
	function has(k) { return !!(X && (X.L.cached[idOf(k)] || X.L.loaded === idOf(k))); }
	function size(mb) { return mb >= 1000 ? (mb / 1000).toFixed(1) + " GB" : mb + " MB"; }
	function cards() {
		var sug = Mo.best(), L = X.L, noGpu = L.env && !X.A.localCheck("fast", L.env).ok;
		return (noGpu ? '<p class="ai-note ai-err">The graphics chip of this computer can\'t run these models.</p>' : "") + '<div class="ad-cards">' + ["fast", "good", "best", "code"].map(function (k) {
			var m = Mo.M[k], ok = Mo.fits(k) && !noGpu, here = has(k), load = L.loading === idOf(k), pr = load && L.prog && L.prog.progress || 0, on = X.S.model === k && here;
			return '<div class="ad-card' + (on ? " on" : "") + (ok ? "" : " no") + '" data-k="' + k + '"><div><b>' + m.name + "</b>" + (k === sug ? '<span class="ad-tag">Suggested</span>' : "") + "<br><small>" + m.tag + " · " + size(m.mb) + "</small></div><p>" + m.blurb + "</p>" +
				(load ? '<span class="ad-bar"><i style="width:' + Math.round(pr * 100) + '%"></i></span><small>' + (L.dlDone || L.cached[idOf(k)] ? "Starting…" : "Downloading " + Math.round(pr * 100) + "%") + "</small>" :
					!ok ? "<small>" + (noGpu ? "" : "Needs " + m.min + " GB of memory. This computer has " + Mo.mem + " GB.") + "</small>" :
						'<div class="ad-b">' + (here ? (on ? "<small>In use</small>" : '<button type="button" class="tu-btn tu-btn--primary" data-ad="use">Use this</button>') + '<button type="button" class="tu-btn tu-btn--ghost" data-ad="rm">Remove…</button>' :
							'<button type="button" class="tu-btn ' + (k === sug ? "tu-btn--primary" : "tu-btn--ghost") + '" data-ad="get"' + (L.loading ? " disabled" : "") + ">Download</button>") + "</div>") + "</div>";
		}).join("") + "</div>";
	}
	function any() { return Mo.keys.some(has); }
	function online() { return X && X.status().known && X.status().chat; }
	function hero() {
		return '<div class="ad-hero"><h2>Your own AI, on this computer</h2><p>Pick a model. It is downloaded once from Hugging Face, then it works without the internet. What you type and the files you add stay here.</p>' + cards() + (online() ? '<p style="margin-top:1em"><button type="button" class="ai-mini" data-ad="web">Or try a few messages online first</button></p>' : "") + "</div>";
	}
	var webOk = false, heroH = "";
	/* the empty chat: the models until there is one */
	function empty(log) {
		if (!X) return true; if (any() || (webOk && online())) { heroH = ""; return false; } if (!X.L.looked) { log.innerHTML = ""; return true; }
		var h = hero(); if (h !== heroH || !log.querySelector(".ad-hero")) { heroH = h; log.innerHTML = h; } return true;
	}
	function act(e) {
		var b = e.target.closest("[data-ad]"); if (!b || !X) return; var c = b.closest("[data-k]"), k = c && c.dataset.k, a = b.dataset.ad;
		if (a === "web") { webOk = true; X.use("qwen"); return; } if (a === "close") return closePop(); if (X.busy()) return toast("Wait until the answer is finished", true);
		if (a === "use") { X.use(k); closePop(); $("ai-in").focus(); }
		if (a === "get") { X.use(k); X.load(function () { X.log(); paint(); toast(Mo.M[k].name + " is ready"); $("ai-in").focus(); }); paint(); }
		if (a === "rm") MESDesk.call("ask", { type: "warning", message: "Remove " + Mo.M[k].name + " from this computer?", detail: "This frees " + size(Mo.M[k].mb) + ". Your chats stay. You can download it again later.", buttons: ["Remove", "Cancel"], def: 1, cancel: 1 }).then(function (n) {
			if (n !== 0) return; return X.remove(idOf(k)).then(function () { var o = Mo.keys.filter(has)[0]; if (X.S.model === k && o) X.use(o); X.log(); paint(); toast("Removed: " + size(Mo.M[k].mb) + " are free again"); });
		}).catch(function (er) { toast("Could not remove it: " + er.message, true); });
	}
	root.addEventListener("click", act);
	function models() { closePop(); pop = document.createElement("div"); pop.className = "ad-pop"; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Models"); pop.innerHTML = '<div class="ad-box"><h2>Models on this computer <button type="button" class="tu-btn tu-btn--ghost" data-ad="close">Close</button></h2><div class="ad-in"></div></div>'; pop.addEventListener("mousedown", function (e) { if (e.target === pop) closePop(); }); root.appendChild(pop); paint(); pop.querySelector("button").focus(); }
	function closePop() { if (pop) pop.remove(); pop = null; }
	document.addEventListener("keydown", function (e) { if (e.key === "Escape" && pop) { e.stopPropagation(); closePop(); } }, true);
	var last = 0; function paint() {
		if (!X) return; if (Date.now() - last < 120 && X.L.loading) return; last = Date.now();
		if (pop) { var i = pop.querySelector(".ad-in"), h = cards(); if (i.__h !== h) { i.innerHTML = h; i.__h = h; } } if (!X.cur().msgs.length && !any()) empty($("ai-log"));
	}

	/* ---------- files ---------- */
	var CODE = /\.(txt|md|markdown|csv|tsv|json|xml|html?|css|m?js|ts|py|java|c|cpp|h|cs|go|rs|rb|php|sh|sql|ya?ml|ini|log|srt|vtt|tex|swift|kt)$/i, texts = {}, reading = 0, later = null;
	var libs = {}; function lib(src) { return libs[src] || (libs[src] = new Promise(function (r, j) { var s = document.createElement("script"); s.src = src; s.onload = r; s.onerror = function () { delete libs[src]; j(new Error("a part of the program is missing")); }; document.head.appendChild(s); })); }
	function pdf(u) {
		pdfjsLib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.js";
		return pdfjsLib.getDocument({ data: u.slice(), isEvalSupported: false }).promise.then(function (doc) {
			var out = [], n = doc.numPages;
			return (function next(i) {
				if (i > n) { doc.destroy(); return out; }
				return doc.getPage(i).then(function (p) { return p.getTextContent(); }).then(function (c) {
					var t = "", y = null, h = 0; c.items.forEach(function (x) { if (!x.str && !x.hasEOL) return; var yy = x.transform[5]; if (y !== null && Math.abs(yy - y) > 2 && !/\n$/.test(t)) t += Math.abs(yy - y) > 1.7 * (h || 12) ? "\n\n" : "\n"; t += x.str; if (x.hasEOL) t += "\n"; if (x.str) { y = yy; h = x.height || h; } });
					out.push(t.replace(/\n{3,}/g, "\n\n")); if (n > 20 && i % 10 === 0) toast("Reading page " + i + " of " + n + "…"); return next(i + 1);
				});
			})(1);
		}, function (e) { throw new Error(e && e.name === "PasswordException" ? "it is locked with a password" : "it can't be read"); });
	}
	function read(u, name) {
		if (/\.pdf$/i.test(name)) return lib("/vendor/pdfjs/pdf.min.js").then(function () { return pdf(u); }).then(function (p) { if (p.join("").replace(/\s/g, "").length < 20) throw new Error("it holds only pictures of text. Make it readable first, for example with text recognition in MES PDF"); return p; });
		if (/\.docx$/i.test(name)) return lib("/vendor/mammoth.browser.min.js").then(function () { return mammoth.extractRawText({ arrayBuffer: u.slice().buffer }); }).then(function (r) { return [r.value]; }, function () { throw new Error("it can't be read"); });
		if (!CODE.test(name)) return Promise.reject(new Error("this kind of file can't be read. PDF, Word (.docx) and text files work"));
		var t = D.decode(u); if (/\.html?$/i.test(name)) { var d = new DOMParser().parseFromString(t, "text/html"); d.querySelectorAll("script,style,noscript").forEach(function (x) { x.remove(); }); d.querySelectorAll("p,div,li,h1,h2,h3,h4,tr,br").forEach(function (x) { x.append("\n"); }); t = d.body.textContent.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n"); }
		return Promise.resolve([t]);
	}
	function take(u, name) {
		if (u.length > 2e8) { toast(name + " is too big (200 MB at most)", true); return Promise.resolve(null); }
		toast("Reading " + name + "…");
		return read(u, name).then(function (pages) {
			if (!pages.join("").trim()) throw new Error("it is empty"); var c = X.cur(), l = c.docs || (c.docs = []), old = l.filter(function (d) { return d.name === name; })[0];
			var d = { id: X.A.newId(), name: name, pages: pages.length, tok: D.tok(pages.join("\n")), fresh: true }; texts[d.id] = pages; if (old) l[l.indexOf(old)] = d; else l.push(d);
			return X.put({ id: d.id, t: "doc", mt: "application/json", name: name, data: JSON.stringify(pages) }).then(function () { X.save(); X.files(); X.msg(""); $("ai-in").focus(); return d; });
		}).catch(function (e) { toast(name + ": " + (e.message || e), true); return null; });
	}
	/* a question sent while a file is still being read waits for it */
	function hold(p) { reading++; var end = function () { reading--; if (!reading && later) { var go = later; later = null; setTimeout(go, 0); } }; p.then(end, end); return p; }
	function wait(go) { if (!reading) return false; later = go; toast("The question is sent as soon as the file is read…"); return true; }
	function textOf(d) { return texts[d.id] ? Promise.resolve(texts[d.id]) : X.get(d.id).then(function (f) { if (!f) return null; return (texts[d.id] = JSON.parse(f.data)); }); }
	function files(box) {
		var l = X ? X.cur().docs || [] : []; box.hidden = !l.length;
		box.innerHTML = l.map(function (d, i) { return '<span class="ad-doc" title="' + esc(d.name) + '">📄 <span>' + esc(d.name) + "</span>" + (d.pages > 1 ? "<small>" + d.pages + " pages</small>" : "") + '<button type="button" data-doc="' + i + '" aria-label="Take ' + esc(d.name) + ' out of this chat" title="Take it out of this chat">✕</button></span>'; }).join("") + (l.length ? '<button type="button" class="ai-mini" data-sum>Summarize</button>' : "");
	}
	$("ai-files").addEventListener("click", function (e) { var b = e.target.closest("[data-doc]"); if (X.busy()) return; if (b) { X.cur().docs.splice(+b.dataset.doc, 1); X.save(); X.files(); } else if (e.target.closest("[data-sum]")) summarize(); });
	function ask(q) { $("ai-in").value = q; X.price(); X.send(true); }
	function summarize() { var l = X.cur().docs || []; if (!l.length) return toast("Add a file first", true); ask(l.length > 1 ? "Summarize these files: the main points of each." : "Summarize this file: the main points."); }
	/* online models get no files: they are private */
	function refuse() { if (!(X.cur().docs || []).length) return false; toast("Files are only read by the models on this computer. Pick one of those, or take the files out of this chat.", true); return true; }

	/* ---------- an answer: the question, what fits of the files and of the chat so far ---------- */
	function sent(c, um) { var l = (c.docs || []).filter(function (d) { return d.fresh; }); if (l.length) um.files = l.map(function (d) { delete d.fresh; return { id: d.id, t: "doc", name: d.name, pages: d.pages > 1 ? d.pages : 0 }; }); }
	function call(id, msgs, max, on) { return AILocal.chat(id, msgs, max, on); }
	function quiet(id, msgs, max) { var t = ""; return call(id, msgs, max, function (p) { if (p.t === "text") t += p.v; }).then(function () { return X.A.splitThink(t).text.trim(); }); }
	function stopAll() { stopped = true; AILocal.stop(); }
	function left2(ms) { var m = Math.round(ms / 60000); return m < 1 ? "less than a minute left" : "about " + m + (m === 1 ? " minute" : " minutes") + " left"; }
	function step(am, t) { am.step = t; X.log(); }
	function rule(docs) { return "\n\nThe person added files. Answer from the text of the files in the message and name the file" + (docs.some(function (d) { return d.pages > 1; }) ? " and the page" : "") + " you used. If the files do not hold the answer, say so in one short sentence and then answer from what you know."; }
	function run(o, on) {
		stopped = false; var docs = o.chat.docs || [], ctx = Mo.ctx, q = D.tok(o.q) * (docs.length ? 2 : 1), shrink = 1;
		if (q > ctx - o.max - 400) return Promise.reject(plain("This message is too long for the model's memory. Save the long text as a file and add it here: files may be long."));
		return Promise.all(docs.map(textOf)).then(function (t) {
			var list = docs.map(function (d, i) { return { name: d.name, pages: t[i] }; }).filter(function (d) { return d.pages; });
			function go() {
				var sys = o.sys + (list.length ? rule(docs) : ""), room = Math.floor((ctx - o.max - D.tok(sys) - q - 120) * shrink), hist = D.recent(o.hist, list.length ? Math.floor(room * .25) : room), left = room - hist.reduce(function (a, m) { return a + D.tok(m.content) + 6; }, 0);
				var end = function (text, was, notes, loose) { var m = [{ role: "system", content: list.length && !text ? o.sys : sys }].concat(hist.map(function (x) { return { role: x.role, content: x.content }; }), [{ role: "user", content: notes ? "These are notes of all parts of the files, in order:\n\n" + text + "\n\n---\nWith these notes, answer as someone who has read the files from beginning to end. Do not mention the notes.\n\n" + o.q : text ? "Question: " + o.q + "\n\nText from the files, each piece under its [file name, page]:\n\n" + text + "\n\n---\n" + (loose ? "This question may have nothing to do with these files. If so, do not mention the files at all and simply answer it from what you know: " : "Answer this from the text above: ") + o.q : o.q }]); o.am.step = was || ""; return call(o.id, m, o.max, on); };
				if (!list.length) return end("");
				var p = D.plan(o.q, list, left); if (p.mode === "none") return end(""); if (p.mode !== "parts") return end(p.text, p.mode === "some" ? "Reading the passages that fit your question…" : "Reading…", false, p.loose);
				return parts(p.parts, left).then(function (notes) { if (stopped) return on({ t: "done", stop: "stopped" }); return end(notes, "Writing…", true); });
			}
			/* a long file: notes about each part, then notes about the notes until they fit */
			function parts(l, left) {
				var out = [], n = l.length, t0 = Date.now(), per = Math.max(120, Math.min(260, Math.floor(left / n) - 20)); hint(n);
				return l.reduce(function (pr, x, i) { return pr.then(function () {
					if (stopped) return; step(o.am, n > 1 ? "Reading part " + (i + 1) + " of " + n + (i ? ", " + left2((Date.now() - t0) / i * (n - i)) : "") + "…" : "Reading…");
					return quiet(o.id, [{ role: "system", content: "You note the main points of one part of a longer text: at most 6 short points. Keep the names, numbers and dates that matter. Write only the points." }, { role: "user", content: x + "\n\n---\nThe question the notes are for: " + o.q.slice(0, 600) + "\nNotes of this part, as short points:" }], per).then(function (t) { out.push(t); });
				}); }, Promise.resolve()).then(function () { var all = out.join("\n\n"); if (stopped || D.tok(all) <= left || out.length < 2) return all; var g = [], c = ""; out.forEach(function (t) { if (c && D.tok(c + t) > left - 200) { g.push(c); c = ""; } c += (c ? "\n\n" : "") + t; }); g.push(c); return parts(g, left); });
			}
			function hint(n) { if (n > 8) toast("A long text: it is read in " + n + " parts. You can stop at any time."); }
			function again(e) { if (/Exceed|context window/i.test(String(e && (e.name + e.message))) && shrink > .3) { shrink *= .65; return go().catch(again); } throw e; }   /* some languages need more tokens than counted */
			return go().catch(again);
		}).then(function () { delete o.am.step; }, function (e) { delete o.am.step; throw e; });
	}

	/* ---------- saving ---------- */
	function save(blob, name) { return MESDesk.saveFile(blob, name).then(function (n) { if (n) toast("Saved " + n); return !!n; }).catch(function (e) { toast("Could not save: " + (e.message || e), true); return false; }); }
	function nice() { return (X.cur().title || "Chat").replace(/[\\/:*?"<>|\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Chat"; }
	function saveAs(kind, md, el) {
		var R = window.MESAIRich, name = nice(); if (kind === "text") return save(new Blob([md], { type: "text/markdown" }), name + ".md").then(function () { return "all"; }); toast("Making the file…");
		return Promise.resolve(kind === "docx" ? R.docx(el, name) : R.typeset(el).then(function () { return R.pdfVec(el, name).catch(function () { return R.pdf(el, name); }); })).then(function (f) { X.msg(""); return save(f, name + "." + kind); }).then(function () { return "all"; });
	}
	function saveChat() { var c = X.A.cleanChat(X.cur()); if (!c || !c.msgs.length) { toast("This chat is empty", true); return Promise.resolve(false); } return save(new Blob([X.A.chatMarkdown(c)], { type: "text/markdown" }), nice() + ".md"); }
	function click(id) { $(id).click(); }
	function lastAnswer() { var l = X.cur().msgs.filter(function (m) { return m.role === "assistant" && m.content; }); return l.length ? l[l.length - 1].content : ""; }

	window.MESAIDesk = {
		wait: wait, add: function (list) { var d = MESDesk.drop(list); if (d) return d.then ? hold(d) : d; return hold([].slice.call(list).reduce(function (p, f) { return p.then(function () { return f.arrayBuffer().then(function (b) { return take(new Uint8Array(b), f.name); }); }); }, Promise.resolve())); },
		files: files, empty: empty, hello: function () { var l = X.cur().docs || []; return l.length ? "<b>Ask about " + (l.length > 1 ? "your files" : esc(l[0].name)) + ".</b>" : "<b>Ask anything.</b> Or drop PDF, Word and text files here and ask about them."; }, paint: paint, models: models, sent: sent, run: run, stop: stopAll, refuse: refuse, save: save, saveAs: saveAs, read: read, any: any,
		ready: function () {
			X = window.MESAIApp; var foot = document.createElement("div"); foot.className = "ad-foot"; foot.innerHTML = '<a href="https://mes.fm/desktop-apps#ai" target="_blank" rel="noopener">Open on mes.fm</a><a href="https://mes.fm/all" target="_blank" rel="noopener">More MES apps</a><a href="#" data-models>Models…</a><span>AI can be wrong. Check what matters.</span>'; root.appendChild(foot);
			foot.querySelector("[data-models]").onclick = function (e) { e.preventDefault(); models(); }; X.files(); X.log(); clearTimeout(readyT);
		}
	};
	window.addEventListener("DOMContentLoaded", function () {
		MESDesk.app({
			menuKeys: "ownsf", toast: toast, doc: function () { return X && X.cur(); }, nameOf: function () { return ""; }, dirty: function () { return false; }, empty: function () { return !X || !X.cur().msgs.length; },
			open: function (bytes, name) { X.tab("chat"); return hold(take(new Uint8Array(bytes), name).then(function () { X.log(); })); },
			save: saveChat, saveAll: function () { return Promise.resolve(true); }, beforeClose: function () { return !X || !X.busy(); },
			cmd: {
				"new": function () { X.tab("chat"); X.newChat(); X.files(); $("ai-in").focus(); }, "save-as": function () { click("ai-dl-all"); }, restore: function () { return showOpenFilePicker().then(function (l) { return l[0].getFile(); }).then(function (f) { return f.text(); }).then(function (t) { toast(X.restore(t)); }, function (e) { if (e.name !== "AbortError") throw e; }); },
				"copy-answer": function () { var t = lastAnswer(); if (!t) return toast("No answer yet", true); window.focus(); return navigator.clipboard.writeText(t).then(function () { toast("Copied"); }); },
				find: function () { if ($("ai-side").offsetWidth < 5) click("ai-sidebtn"); $("ai-csearch").focus(); }, models: models, summarize: summarize, stop: stopAll
			}
		});
		var drag = 0; ["dragenter", "dragover", "dragleave", "drop"].forEach(function (t) { window.addEventListener(t, function (e) {
			if (!e.dataTransfer || [].indexOf.call(e.dataTransfer.types, "Files") < 0) return; e.preventDefault(); e.stopPropagation();
			clearTimeout(drag); document.body.classList.toggle("is-drag", t !== "drop"); drag = setTimeout(function () { document.body.classList.remove("is-drag"); }, 300); if (t === "drop") MESAIDesk.add(e.dataTransfer.files);
		}, true); });
	});
})();
