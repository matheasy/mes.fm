/* MES AI: "📄 Science paper" (2026-12-26). A paper from its arXiv link or a PDF on the device, read here with PDF.js; nothing is uploaded until the
   person presses Send. Two ways: "free" = the abstract, the conclusion and the passages that fit the question, short enough for a free daily message;
   "whole" = the PDF itself is attached for Claude / ChatGPT (they see its figures and equations too, price first).
   Pure part: MESPaper.arxiv / clean / pick / prompt (tool_apps_src/ai-tests.js). */
(function (root) {
	"use strict";
	var ASK = [
		{ id: "main", n: "Main findings", w: "results show find found conclude conclusion demonstrate evidence significant", q: "Give a quick overview: what question does the paper ask, what did the authors do, and what are the main findings (with the key numbers)?" },
		{ id: "simple", n: "Explain it simply", w: "results conclusion introduction problem idea important", q: "Explain this paper to a curious person without a science degree. Use everyday words and one comparison, then say why it matters." },
		{ id: "method", n: "How they did it", w: "method experiment setup measured data sample apparatus procedure participants model procedure analysis", q: "Explain step by step how the authors did it: the setup, the data or sample, the measurements and the analysis. Point out anything unusual." },
		{ id: "math", n: "The key equations", w: "equation derive derivation where defined theorem formula expression let solution", q: "List the most important equations, write each one in LaTeX, say what every symbol means, and explain how they lead to the result." },
		{ id: "weak", n: "Weak points", w: "limitations assume assumption uncertainty error bias however future sample caveat approximation", q: "Read it critically: which assumptions does it make, what are its limits, what do the data really support, and what would a sceptical reader ask the authors?" },
		{ id: "own", n: "My own question", w: "", q: "" }
	];
	var PER = 9000;
	/* "arxiv.org/abs/1706.03762v2", "arXiv:hep-th/9901001", "10.48550/arXiv.1706.03762" -> the id, else "" */
	function arxiv(s) { var m = String(s || "").match(/(?:^|arxiv[.:/]|\/(?:abs|pdf|html)\/|\s)(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?)(?:\.pdf)?(?:$|[\s?#/])/i); return m ? m[1] : ""; }
	/* text of the pages without hyphens at line ends, page numbers and the list of references */
	function clean(pages) {
		var out = pages.map(function (t) { return String(t || "").replace(/(\p{Ll})-\n(\p{Ll})/gu, "$1$2").replace(/^\s*\d{1,4}\s*$/gm, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim(); }), n = out.length;
		for (var i = Math.floor(n * 0.4); i < n; i++) { var m = out[i].match(/(?:^|\n)\s*(?:\d+\.?\s*)?(References|REFERENCES|Bibliography|BIBLIOGRAPHY|Works Cited)\s*\n/); if (m && (i > n * 0.5 || n < 3)) { var app = out.slice(i + 1); out[i] = out[i].slice(0, m.index).trim(); for (var k = 0; k < app.length; k++) out[i + 1 + k] = ""; break; } }
		return out;
	}
	function words(s) { return (String(s).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).map(function (w) { return w.length > 5 ? w.replace(/(ings?|edly|ed|ies|es|s)$/, "") : w; }); }
	function cut(t, size) { var out = [], cur = ""; t.split(/(?<=[.!?])\s+|\n{2,}/).forEach(function (s) { while (s.length > size) { if (cur) out.push(cur); cur = ""; out.push(s.slice(0, size)); s = s.slice(size); } if (cur.length + s.length > size) { out.push(cur); cur = ""; } cur += (cur ? " " : "") + s.replace(/\s+/g, " "); }); if (cur.trim()) out.push(cur); return out; }
	/* what of the paper goes into a free message: its beginning, its conclusion, then the best passages, in reading order with page numbers */
	function pick(pages, ask, room) {
		room = room || PER; var P = []; pages.forEach(function (t, i) { if (t) cut(t, 700).forEach(function (x) { P.push({ p: i + 1, t: x }); }); });
		var all = P.reduce(function (n, x) { return n + x.t.length + 12; }, 0); if (all <= room) return { text: join(P), all: true, part: 1 };
		var left = room, got = {}, take = function (i) { if (got[i] || !P[i] || P[i].t.length + 12 > left) return false; got[i] = 1; left -= P[i].t.length + 12; return true; };
		for (var i = 0; i < 3; i++) take(i);
		var c = -1; for (i = P.length - 1; i > P.length * 0.5; i--) if (/\b(conclusions?|concluding remarks|summary|discussion)\b/i.test(P[i].t.slice(0, 400))) { c = i; break; } if (c < 0) c = P.length - 2; take(c); take(c + 1); take(c + 2);
		var qs = words(ask).filter(function (w, k, a) { return a.indexOf(w) === k; }), df = {}, B = P.map(function (x) { var b = {}; words(x.t).forEach(function (w) { b[w] = (b[w] || 0) + 1; }); qs.forEach(function (w) { if (b[w]) df[w] = (df[w] || 0) + 1; }); return b; });
		var sc = B.map(function (b) { return qs.reduce(function (s, w) { return b[w] ? s + Math.log(1 + P.length / df[w]) * b[w] * 2.2 / (b[w] + 1.2) : s; }, 0); });
		P.map(function (x, k) { return k; }).sort(function (a, b) { return sc[b] - sc[a]; }).forEach(function (k) { if (sc[k] > 0) take(k); });
		var L = P.filter(function (x, k) { return got[k]; }); return { text: join(L), all: false, part: L.reduce(function (n, x) { return n + x.t.length; }, 0) / P.reduce(function (n, x) { return n + x.t.length; }, 0) };
	}
	function join(L) { var last = 0, o = ""; L.forEach(function (x) { o += x.p !== last ? (o ? "\n\n" : "") + "[page " + x.p + "] " : " "; last = x.p; o += x.t; }); return o; }
	function prompt(name, q, r) { return q + "\n\nThis is about the scientific paper \"" + name + "\". " + (r ? (r.all ? "Its text is below." : "Below are the parts of it that fit the question (not the whole paper).") + " Answer only from this text, name the page for each important point like (p. 3), and say so when the text does not answer it.\n\n" + r.text : "It is attached. Name the page for each important point like (p. 3), and say so when the paper does not answer it."); }
	root.MESPaper = { ASK: ASK, PER: PER, arxiv: arxiv, clean: clean, pick: pick, prompt: prompt };
	if (typeof module !== "undefined" && module.exports) { module.exports = root.MESPaper; return; }

	/* ---------- the form (in the recipes row; api from app.js) ---------- */
	var JS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", WK = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js", lib = null;
	function load() { if (!lib) lib = new Promise(function (ok, no) { if (root.pdfjsLib) return ok(); var s = document.createElement("script"); s.src = JS; s.onload = ok; s.onerror = function () { lib = null; no(new Error("load")); }; document.head.appendChild(s); }).then(function () { root.pdfjsLib.GlobalWorkerOptions.workerSrc = WK; }); return lib; }
	function read(buf, step) {
		return load().then(function () { return root.pdfjsLib.getDocument({ data: buf.slice(0), isEvalSupported: false }).promise; }).then(function (doc) {
			var out = [], n = Math.min(doc.numPages, 120), title = ""; function page(i) {
				if (i > n) return { pages: out, total: doc.numPages, title: title };
				step(i, n); return doc.getPage(i).then(function (p) { return p.getTextContent(); }).then(function (c) {
					var t = "", y = null, big = 0; c.items.forEach(function (x) { var h = Math.abs(x.transform[3]); if (y != null && Math.abs(x.transform[5] - y) > h * 0.4 && !/\n$/.test(t)) t += Math.abs(x.transform[5] - y) > h * 1.9 ? "\n\n" : "\n"; else if (t && !/\s$/.test(t) && x.hasEOL === false && /^\S/.test(x.str) && x.width > 0 && x.str.length > 1 && t.slice(-1) !== "-") t += " "; t += x.str; if (x.hasEOL) t += "\n"; y = x.transform[5]; if (i === 1 && h > big && x.str.trim().length > 3) big = h; });
					if (i === 1) title = c.items.filter(function (x) { return big && Math.abs(Math.abs(x.transform[3]) - big) < 0.6; }).map(function (x) { return x.str; }).join(" ").replace(/\s+/g, " ").trim().slice(0, 160);
					out.push(t); return page(i + 1); });
			} return page(1);
		});
	}
	root.AIPaper = function (api) {
		var st = { ask: "main", way: "free", file: null, busy: false }, box = null;
		function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
		function say(t, bad) { var e = box && box.querySelector(".ai-ppmsg"); if (e) { e.textContent = t; e.classList.toggle("is-err", !!bad); } }
		function form() {
			return '<form class="ai-rform ai-pform" data-pform autocomplete="off"><p class="ai-sub">Reads the paper on your device. Nothing is sent until you press Send.</p><div class="ai-prow"><input class="tu-input" type="text" name="url" placeholder="arXiv link or number, like 1706.03762" aria-label="arXiv link or number"><span class="ai-sub">or</span><button type="button" class="tu-btn tu-btn--ghost" data-ppick>' + (st.file ? "📄 " + esc(st.file.name.slice(0, 40)) : "📄 Choose a PDF") + '</button><input type="file" accept="application/pdf,.pdf" hidden></div>' +
				'<div class="ai-rseg" role="group" aria-label="What do you want to know?">' + ASK.map(function (a) { return '<label><input type="radio" name="pp-ask" value="' + a.id + '"' + (a.id === st.ask ? " checked" : "") + "> <span>" + a.n + "</span></label>"; }).join("") + '</div><textarea class="tu-input" name="own" rows="2" placeholder="Your question about the paper" aria-label="Your question about the paper"' + (st.ask === "own" ? "" : " hidden") + "></textarea>" +
				'<div class="ai-rseg" role="group" aria-label="How much of it"><label><input type="radio" name="pp-way" value="free"' + (st.way === "free" ? " checked" : "") + '> <span>Free: the parts that matter</span></label><label><input type="radio" name="pp-way" value="whole"' + (st.way === "whole" ? " checked" : "") + '> <span>Whole paper with figures (paid, price first)</span></label></div>' +
				'<div class="ai-ract"><button type="submit" class="tu-btn tu-btn--primary">Read the paper</button> <button type="button" class="tu-btn tu-btn--ghost" data-rclose>✕ Close</button> <span class="ai-sub ai-ppmsg" role="status" aria-live="polite"></span></div></form>';
		}
		function bind(b) {
			box = b; var f = b.querySelector("[data-pform]"), file = f.querySelector("input[type=file]"), btn = f.querySelector("[data-ppick]");
			function chose(x) { st.file = x; btn.textContent = "📄 " + x.name.slice(0, 40); f.url.value = ""; say(""); }
			btn.onclick = function () { file.click(); }; file.onchange = function () { if (file.files[0]) chose(file.files[0]); };
			f.ondragover = function (e) { e.preventDefault(); e.stopPropagation(); }; f.ondrop = function (e) { var x = [].filter.call(e.dataTransfer.files, function (y) { return /\.pdf$/i.test(y.name); })[0]; e.preventDefault(); e.stopPropagation(); if (x) chose(x); };
			f.onchange = function (e) { if (e.target.name === "pp-ask") { st.ask = e.target.value; f.own.hidden = st.ask !== "own"; if (st.ask === "own") f.own.focus(); } if (e.target.name === "pp-way") st.way = e.target.value; };
			f.onsubmit = function (e) { e.preventDefault(); e.stopPropagation(); if (!st.busy) go(f); };
		}
		function go(f) {
			var a = ASK.filter(function (x) { return x.id === st.ask; })[0], q = st.ask === "own" ? f.own.value.trim() : a.q, link = f.url.value.trim(), id = arxiv(link), src;
			if (!q) { say("Type your question first.", 1); f.own.focus(); return; }
			if (link && !id) { say(/doi\.org|^10\.\d/.test(link) ? "Only arXiv papers can be opened by link. Download this one as a PDF, then choose the file." : "That is not an arXiv link. For any other paper, download the PDF and choose the file.", 1); return; }
			if (!link && !st.file) { say("Paste an arXiv link or choose a PDF first.", 1); return; }
			st.busy = true; say("Opening the paper…");
			src = id ? fetch("https://arxiv.org/pdf/" + id, { credentials: "omit" }).then(function (r) { if (!r.ok) throw new Error(r.status === 404 ? "nopaper" : "net"); return r.arrayBuffer(); }) : st.file.arrayBuffer();
			src.then(function (buf) {
				var name = id ? "arXiv " + id : st.file.name.replace(/\.pdf$/i, "");
				if (st.way === "whole") return api.attach(new File([buf], (id ? "arXiv-" + id.replace(/\//g, "-") : name) + ".pdf", { type: "application/pdf" })).then(function (ok) { if (ok) api.fill(prompt(name, q), "whole"); else say("This PDF is too big to attach. Choose \"Free: the parts that matter\" instead.", 1); });
				return read(buf, function (i, n) { say("Reading page " + i + " of " + n + "…"); }).then(function (d) {
					var P = clean(d.pages), len = P.join("").length; if (len < 400) { say("There is no text in this PDF: it is probably a scan. Choose \"Whole paper\", or make its text readable first with mes.fm/image-to-text.", 1); return; }
					var r = pick(P, q + " " + a.w), t = d.title && /\s/.test(d.title) ? d.title : name; api.fill(prompt(t, q, r), "free", r.all ? "The whole text is in the message. Press Send." : "Put the start, the conclusion and the best matching parts in the message (" + Math.max(1, Math.round(r.part * 100)) + "% of the paper). Press Send.");
				});
			}).catch(function (e) { say(e.message === "nopaper" ? "arXiv has no paper with that number." : /password/i.test(e.name + e.message) ? "This PDF needs a password." : e.message === "Failed to fetch" || e.message === "net" ? "Could not get the paper from arXiv. Download the PDF and choose the file." : "This PDF could not be read.", 1); }).then(function () { st.busy = false; });
		}
		return { form: form, bind: bind };
	};
})(typeof window !== "undefined" ? window : globalThis);
