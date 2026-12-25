/* MES AI for the computer: reading files into text, and fitting them into a model's short memory. Pure functions (tested in test.js without the program).
   A model holds only LOCAL.ctx tokens (4,000 to 16,000), a book has 200,000: short files go in whole, long ones as the passages that fit the question,
   and "summarize" reads a long file part by part, notes each part, and answers from the notes. */
(function (root) {
	"use strict";
	/* rough token count, on the safe side: 3.2 signs a token for Latin text, more than one token a sign for Chinese, Japanese ... */
	function tok(s) { s = String(s || ""); var w = (s.match(/[\u0590-\u1fff\u2e80-\uffff]/g) || []).length; return Math.ceil((s.length - w) / 3.2 + w * 1.15); }
	function decode(u) {
		if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder("utf-16le").decode(u); if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder("utf-16be").decode(u);
		try { return new TextDecoder("utf-8", { fatal: true }).decode(u); } catch (e) { return new TextDecoder("windows-1252").decode(u); }
	}
	/* text -> pieces of about `size` signs, cut at paragraphs, then sentences; p = page number (0 = no pages). pages = [text of page 1, ...] */
	function pieces(pages, size) {
		var out = []; size = size || 900;
		pages.forEach(function (t, i) {
			var cur = "", push = function () { if (cur.trim()) out.push({ p: pages.length > 1 ? i + 1 : 0, t: cur.trim() }); cur = ""; };
			String(t).replace(/\r\n?/g, "\n").split(/\n{2,}/).forEach(function (para) {
				if (cur.length + para.length > size) push();
				if (para.length <= size) { cur += (cur ? "\n\n" : "") + para; return; }
				(para.match(/[^\n.!?。！？]+[\n.!?。！？]*\s*/g) || [para]).forEach(function (s) { while (s.length > size) { push(); out.push({ p: pages.length > 1 ? i + 1 : 0, t: s.slice(0, size) }); s = s.slice(size); } if (cur.length + s.length > size) push(); cur += s; });
			}); push();
		}); return out;
	}
	var STOP = {}; "the a an of to in is are was were be and or for on at by it its this that with as from what which who how why when where do does did can could i you he she we they my your our me about tell say says file document text page pdf der die das und ist was wie von zu ein eine le la les de du des et est que qui un une el los las es en".split(" ").forEach(function (w) { STOP[w] = 1; });
	function words(s) {
		var out = []; (String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").match(/[\p{L}\p{N}]+/gu) || []).forEach(function (w) {
			if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(w)) { for (var i = 0; i < Math.max(1, w.length - 1); i++) out.push(w.slice(i, i + 2)); return; }
			if (!STOP[w]) out.push(w.length > 4 ? w.replace(/(ings?|edly|ed|ies|es|s)$/, "") : w);
		}); return out;
	}
	/* how well each piece fits the question (BM25) */
	function score(q, list) {
		var qs = words(q).filter(function (w, i, a) { return a.indexOf(w) === i; }), df = {}, bags = list.map(function (x) { var b = {}, l = words(x.t); l.forEach(function (w) { b[w] = (b[w] || 0) + 1; }); b.__n = l.length; qs.forEach(function (w) { if (b[w]) df[w] = (df[w] || 0) + 1; }); return b; });
		var avg = bags.reduce(function (a, b) { return a + b.__n; }, 0) / (bags.length || 1) || 1;
		return bags.map(function (b) { return qs.reduce(function (s, w) { if (!b[w]) return s; var idf = Math.log(1 + (list.length - df[w] + .5) / (df[w] + .5)); return s + idf * b[w] * 2.2 / (b[w] + 1.2 * (.25 + .75 * b.__n / avg)); }, 0); });
	}
	/* does the question need the whole file, not some places in it? */
	function whole(q) { return /summar|overview|main (?:points?|ideas?)|key (?:points?|ideas?|facts?)|tl;?dr|outline|takeaways|what (?:is|are) (?:this|these|it)\b.{0,30}(?:about)?|\ball (?:the|of)\b|\bevery\b|list (?:all|the)|zusammenfass|überblick|résum|resum|riassu|samenvat|özet|кратк|суммир|итог|ringkas|tóm tắt|概括|总结|摘要|要約|요약|सारांश|لخص|ملخص|خلاصه/i.test(String(q || "")); }
	function label(d, p) { return "[" + d.name + (p ? ", page " + p : "") + "]"; }
	function join(d, l) { var last = -1, out = ""; l.forEach(function (x) { if (x.p !== last || !out) { out += (out ? "\n\n" : "") + label(d, x.p) + "\n"; last = x.p; } else out += "\n\n"; out += x.t; }); return out; }
	/* docs = [{name, pages: [text]}], budget in tokens -> {mode: "all"|"some"|"parts", text, parts, used, of} */
	function plan(q, docs, budget) {
		var ps = docs.map(function (d) { return pieces(d.pages); }), all = docs.map(function (d, i) { return join(d, ps[i]); }).join("\n\n"), of = ps.reduce(function (a, l) { return a + l.length; }, 0);
		if (tok(all) <= (whole(q) ? budget : Math.min(budget, 6000))) return { mode: "all", text: all, used: of, of: of };
		if (whole(q)) {   /* parts of at most 5,000: a computer reads some hundred tokens a second, so there is progress to see */
			budget = Math.min(budget, 5000);
			var parts = [], cur = []; ps.forEach(function (l, i) { l.forEach(function (x) { cur.push([i, x]); if (tok(cur.map(function (c) { return c[1].t + "      "; }).join("")) + 30 * docs.length > budget - 260) { parts.push(cur); cur = []; } }); }); if (cur.length) parts.push(cur);
			return { mode: "parts", parts: parts.map(function (c) { return docs.map(function (d, i) { return join(d, c.filter(function (x) { return x[0] === i; }).map(function (x) { return x[1]; })); }).filter(Boolean).join("\n\n"); }), used: of, of: of };
		}
		var flat = [], pick = {}, left = Math.min(budget, 4200);   /* more text around the right passage makes small models miss it (seen with 2B) */
		 ps.forEach(function (l, i) { l.forEach(function (x, k) { flat.push({ i: i, k: k, x: x }); }); });
		var sc = score(q, flat.map(function (f) { return f.x; })), take = function (n) { var f = flat[n]; if (!f || pick[n]) return; var c = tok(f.x.t) + 14; if (c > left) return; left -= c; pick[n] = 1; };
		docs.forEach(function (d, i) { take(flat.findIndex(function (f) { return f.i === i; })); });   /* its beginning says what a file is */
		var top = Math.max.apply(null, sc.concat(0)); flat.map(function (f, n) { return n; }).filter(function (n) { return sc[n] > 0 && sc[n] >= top * .3; }).sort(function (a, b) { return sc[b] - sc[a]; }).forEach(function (n) { take(n); if (sc[n] > 0 && pick[n]) { if (flat[n + 1] && flat[n + 1].i === flat[n].i) take(n + 1); } });
		var got = flat.filter(function (f, n) { return pick[n]; });
		/* most words of the question are nowhere in the files: perhaps it is not about them at all */
		var qs = words(q).filter(function (w, i, a) { return a.indexOf(w) === i; }), bag = {}; flat.forEach(function (f) { words(f.x.t).forEach(function (w) { bag[w] = 1; }); });
		var loose = qs.length > 1 && qs.filter(function (w) { return bag[w]; }).length * 3 < qs.length;
		/* and in the same language (so not a question about a foreign text), and not "explain this": small models cling to any text they see, so they get none */
		if (loose && !/\b(this|that|these|those|it|its|files?|documents?|texts?|pages?|author|writer|here|above)\b/i.test(q)) {
			var some = {}; flat.slice(0, 40).forEach(function (f) { (f.x.t.toLowerCase().match(/[a-z]+/g) || []).forEach(function (w) { some[w] = 1; }); });
			var small = (String(q).toLowerCase().match(/[a-z]+/g) || []).filter(function (w) { return STOP[w]; }); if (small.some(function (w) { return some[w]; }) || (/\b(the|is|are|what|why|how|who|when|where)\b/i.test(q) && (some.the || some.and || some.of || some.about))) return { mode: "none", text: "", used: 0, of: of };
		}
		return { mode: "some", loose: loose, text: docs.map(function (d, i) { return join(d, got.filter(function (f) { return f.i === i; }).map(function (f) { return f.x; })); }).filter(Boolean).join("\n\n[…]\n\n"), used: got.length, of: of };
	}
	/* the newest turns that fit into `room` tokens; always starts with a question */
	function recent(msgs, room) { var out = [], n = 0; for (var i = msgs.length - 1; i > 0; i -= 2) { var c = tok(msgs[i].content) + tok(msgs[i - 1].content) + 12; if (n + c > room) break; n += c; out.unshift(msgs[i - 1], msgs[i]); } return out; }
	root.MESAIDocs = { tok: tok, decode: decode, pieces: pieces, words: words, score: score, whole: whole, plan: plan, recent: recent };
	if (typeof module !== "undefined" && module.exports) module.exports = root.MESAIDocs;
})(typeof window !== "undefined" ? window : globalThis);
