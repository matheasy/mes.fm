/* MES Audiobook, pure helpers (window.MESBook, node: require). Tests: node tool_apps_src/audiobook-tests.js
 * A book = {id, title, author, kind: "text"|"audio", chapters: [{title, text}] | [{title, dur, src | file, from, to}], pos: {c, o}, marks: [...]}.
 * In a text book a place is {c: chapter, o: offset in that chapter's text}; paragraphs are separated by a blank line. In an audio book o = seconds. */
(function (root) {
	"use strict";
	var B = {};

	/* ---------- text -> chapters ---------- */
	B.clean = function (t) { return String(t || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n").replace(/[   ]/g, " ").replace(/[­​‌‍⁠]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(); };
	// books typed with a fixed line length: lines of one paragraph are joined again
	B.unwrap = function (t) {
		var ps = B.clean(t).split(/\n\s*\n/), long = 0, short = 0;
		ps.forEach(function (p) { var l = p.split("\n"); l.slice(0, -1).forEach(function (x) { if (x.length > 50 && x.length < 90) long++; else short++; }); });
		if (ps.length < 3 && long < 20) return B.clean(t);
		if (long <= short) return ps.join("\n\n");
		return ps.map(function (p) { var l = p.split("\n"); return l.length > 1 && l.slice(0, -1).filter(function (x) { return x.length < 45; }).length > l.length * 0.6 ? p : l.map(function (x) { return x.trim(); }).join(" ").replace(/(\w)- (?=[a-z])/g, "$1-"); }).join("\n\n");
	};
	// the notes of Project Gutenberg around a book are not read out
	B.stripGutenberg = function (t) { var a = /\*\*\* ?START OF TH[^\n]*\*\*\*/i.exec(t), b = /\*\*\* ?END OF TH/i.exec(t); return a ? t.slice(a.index + a[0].length, b && b.index > a.index ? b.index : t.length).trim() : t; };
	var NUM = "(?:\\d{1,3}|[IVXLC]{1,7}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)";
	var HEAD = new RegExp("^(?:(?:chapter|chapitre|cap[ií]tulo|kapitel|capitolo|book|part|stave|letter|act|section)\\s+" + NUM + "\\b.{0,80}|(?:prologue|epilogue|introduction|preface|foreword|afterword|conclusion|appendix)\\b.{0,40})$", "i");
	function isHead(l, prev, next) {
		l = l.trim(); if (!l || l.length > 100 || prev || (next && next.length > 100)) return false;
		return HEAD.test(l) && !/[,;]$/.test(l) && (l.length < 60 || !/[.!?]$/.test(l));
	}
	/* chapters: Markdown headings if there are at least two, else lines like "Chapter 4", else pieces of about 3,000 words */
	B.chapters = function (text) {
		var t = B.clean(text), L = t.split("\n"), out = [], cur = { title: "", l: [] }, i, m;
		var md = L.filter(function (l) { return /^#{1,3} +\S/.test(l); }).length, two = L.some(function (l) { return /^## /.test(l); }), title = "", author = "";
		if ((m = /^# +(.+)$/.exec(L[0])) && (two || md === 1)) { title = m[1].trim(); L.shift(); if ((m = /^by (.{2,60})$/i.exec(L[0] || ""))) { author = m[1].trim(); L.shift(); } }
		var mode = md >= 2 ? "md" : L.filter(function (l, k) { return isHead(l, (L[k - 1] || "").trim(), (L[k + 1] || "").trim()); }).length >= 2 ? "head" : "";
		for (i = 0; i < L.length; i++) {
			m = mode === "md" ? /^#{1,3} +(.+)$/.exec(L[i]) : mode === "head" && isHead(L[i], (L[i - 1] || "").trim(), (L[i + 1] || "").trim()) ? [0, L[i].trim()] : null;
			if (!m) { cur.l.push(L[i]); continue; }
			var tt = m[1].replace(/\s+#+$/, "").replace(/\s+/g, " ").trim();
			// "CHAPTER IV" + the name on the next line
			if (mode === "head" && tt.length < 20) { var n = i + 1; while (n < i + 3 && !(L[n] || "").trim()) n++; var nx = (L[n] || "").trim(); if (nx && nx.length < 70 && !/[.!?,;:"”]$/.test(nx) && !(L[n + 1] || "").trim() && !HEAD.test(nx)) { tt = tt.replace(/[.:]$/, "") + ": " + nx; i = n; } }
			out.push(cur); cur = { title: tt, l: [] };
		}
		out.push(cur);
		out = out.map(function (c) { return { title: c.title, text: B.clean(c.l.join("\n").replace(/\n +/g, "\n")) }; });
		out = out.filter(function (c, k) { return c.text.length > (k ? 0 : 400) || (!k && out.length < 2 && c.text); });   // a contents list has headings without text
		if (!out.length) return { title: title, author: author, chapters: [] };
		if (!out[0].title) out[0].title = out.length > 1 ? "Opening" : "";
		if (out.length === 1 && !md) out = B.portions(out[0].text, 18000).map(function (x, k, a) { return { title: a.length > 1 ? "Part " + (k + 1) : title || "Text", text: x }; });
		out.forEach(function (c, k) { c.title = B.nice(c.title || "Part " + (k + 1)); });
		return { title: title, author: author, chapters: out };
	};
	B.nice = function (s) { s = String(s).replace(/\s+/g, " ").trim().replace(/^(CHAPTER|BOOK|PART|SECTION|LETTER)\b/, function (x) { return x[0] + x.slice(1).toLowerCase(); }); if (s.length > 4 && s.slice(1).replace(/^[a-z]+/, "") === s.slice(1).replace(/^[a-z]+/, "").toUpperCase() && /[A-Z]{3}/.test(s)) s = s.toLowerCase().replace(/(^|[\s\-(“"])([a-zà-ÿ])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii|Xiii|Xiv|Xv|Xvi|Xvii|Xviii|Xix|Xx)\b/g, function (x) { return x.toUpperCase(); }); return s.slice(0, 120); };
	B.portions = function (t, n) { var out = [], cur = ""; t.split(/\n\s*\n/).forEach(function (p) { if (cur && cur.length + p.length > n) { out.push(cur); cur = p; } else cur = cur ? cur + "\n\n" + p : p; }); if (cur) out.push(cur); return out; };

	/* ---------- PDF: positioned lines of every page -> paragraphs ----------
	 * pages = [[{t, x, y, w, h}]] with y from the top. Page numbers and lines repeated on most pages (running heads) are dropped. */
	B.pdfText = function (pages) {
		var seen = {}, k = function (l) { return l.t.replace(/\d+/g, "#").trim().toLowerCase(); }, n = pages.length;
		pages.forEach(function (p) { var ls = p.filter(function (l) { return l.t.trim(); }), e = ls.slice(0, 2).concat(ls.slice(-2)), h = {}; e.forEach(function (l) { h[k(l)] = 1; }); Object.keys(h).forEach(function (x) { seen[x] = (seen[x] || 0) + 1; }); });
		var out = [], cur = "", prev = null;
		function flush() { if (cur.trim()) out.push(cur.trim()); cur = ""; }
		pages.forEach(function (p) {
			var ls = p.filter(function (l) { return l.t.trim(); }), hs = ls.map(function (l) { return l.h; }).sort(function (a, b) { return a - b; }), body = hs[hs.length >> 1] || 10, right = Math.max.apply(null, ls.map(function (l) { return l.x + l.w; }).concat([0])), left = Math.min.apply(null, ls.map(function (l) { return l.x; }).concat([1e9]));
			ls.forEach(function (l, i) {
				var edge = i < 2 || i >= ls.length - 2, t = l.t.replace(/\s+/g, " ").trim();
				if (edge && (/^[\divxlc]{1,5}$/i.test(t) || /^(page )?\d+( of \d+)?$/i.test(t) || (n > 3 && seen[k(l)] > n * 0.4))) return;
				var big = l.h > body * 1.18, gap = prev && prev.p === p ? l.y - prev.l.y : 0, brk = !prev || big !== prev.big || (gap > Math.max(prev.l.h, l.h) * 1.75) || (l.x > left + body * 0.9 && prev.l.x <= left + body * 0.5 && /[.!?:"”’)]$/.test(prev.t)) || (prev.l.x + prev.l.w < prev.right - (prev.right - prev.left) * 0.18 && /[.!?:"”’)]$/.test(prev.t));
				if (brk) flush();
				if (big && !cur && t.length < 90 && /^(chapter|part|book|prologue|epilogue|introduction)\b/i.test(t)) t = "## " + t;
				if (/[a-zà-ÿ]-$/i.test(cur) && /^[a-zà-ÿ]/.test(t)) cur = cur.slice(0, -1) + t; else cur = cur ? cur + " " + t : t;
				prev = { l: l, p: p, t: t, big: big, right: right, left: left };
			});
		});
		flush(); return out.join("\n\n");
	};

	/* ---------- sentences ---------- */
	var ABBR = /(?:^|[\s("“‘])(?:Mr|Mrs|Ms|Dr|St|Prof|Sr|Jr|Capt|Col|Gen|Lt|Rev|Hon|Mt|vs|etc|No|Vol|Fig|pp|[A-Z])\.$/;
	/* pieces of a chapter: [{a, b, p}] = one or more whole sentences up to max characters, never over a paragraph's end; p = the paragraph number */
	B.pieces = function (text, max) {
		max = max || 230; var out = [], re = /\n\s*\n/g, at = 0, m, pn = 0;
		function para(a, b) {
			var t = text.slice(a, b), s = [], r = /[.!?…]+["'”’)\]]*(?=\s|$)/g, x, from = 0;
			while ((x = r.exec(t))) { var e = x.index + x[0].length; if (x[0] === "." && ABBR.test(t.slice(Math.max(0, e - 8), e))) continue; var nx = t.slice(e).match(/^\s+["'“‘(]*(.)/); if (nx && /[a-zà-ÿ]/.test(nx[1])) continue; s.push([from, e]); while (/\s/.test(t[e] || "")) e++; from = e; }
			if (from < t.length) s.push([from, t.length]);
			var cur = null;
			s.forEach(function (q) {
				while (q[1] - q[0] > max) {   // a very long sentence: cut at a comma, else at a space
					var w = t.slice(q[0], q[0] + max), k = Math.max(w.lastIndexOf(", "), w.lastIndexOf("; "), w.lastIndexOf(": "), w.lastIndexOf("— ")); if (k < max * 0.4) k = w.lastIndexOf(" "); if (k < 20) k = max - 1;
					if (cur) { out.push({ a: a + cur[0], b: a + cur[1], p: pn }); cur = null; } out.push({ a: a + q[0], b: a + q[0] + k + 1, p: pn }); var f = q[0] + k + 1; while (/\s/.test(t[f] || "") && f < q[1]) f++; q = [f, q[1]];
				}
				if (q[1] <= q[0]) return;
				if (cur && q[1] - cur[0] <= max * 0.6) cur[1] = q[1]; else { if (cur) out.push({ a: a + cur[0], b: a + cur[1], p: pn }); cur = [q[0], q[1]]; }
			});
			if (cur) out.push({ a: a + cur[0], b: a + cur[1], p: pn }); pn++;
		}
		while ((m = re.exec(text))) { if (m.index > at) para(at, m.index); at = m.index + m[0].length; }
		if (at < text.length) para(at, text.length);
		return out.filter(function (q) { return /[\wÀ-￿]/.test(text.slice(q.a, q.b)); });
	};
	B.pieceAt = function (ps, o) { var lo = 0, hi = ps.length - 1; while (lo < hi) { var m = (lo + hi + 1) >> 1; if (ps[m].a <= o) lo = m; else hi = m - 1; } return ps.length && o >= ps[lo].b && lo < ps.length - 1 ? lo + 1 : lo; };
	// what the voice gets: signs that voices read badly are changed, the length of the pause after a piece comes from the text
	B.spoken = function (s) { return s.replace(/\s+/g, " ").replace(/--+|—/g, ", ").replace(/[*_#|~^]+/g, " ").replace(/\s+/g, " ").replace(/ ,/g, ",").replace(/\[(\d+)\]/g, "").replace(/https?:\/\/\S+/g, "link").replace(/,\s*([.!?])/g, "$1").trim(); };
	B.gap = function (ps, i) { return i + 1 >= ps.length ? 1.2 : ps[i + 1].p !== ps[i].p ? 0.55 : 0.22; };

	/* ---------- length and place ---------- */
	B.words = function (t) { return (String(t).match(/\S+/g) || []).length; };
	B.secs = function (chars) { return chars / 14.6; };   // about 155 words a minute
	B.len = function (book, c) { var x = book.chapters[c]; return book.kind === "audio" ? x.dur || 600 : B.secs(x.text.length); };
	B.total = function (book) { return book.chapters.reduce(function (n, x, i) { return n + B.len(book, i); }, 0); };
	B.done = function (book, pos) { pos = pos || book.pos; var n = 0; for (var i = 0; i < pos.c && i < book.chapters.length; i++) n += B.len(book, i); return n + (book.kind === "audio" ? pos.o : B.secs(pos.o)); };
	B.share = function (book, pos) { var t = B.total(book); return t ? Math.min(1, B.done(book, pos) / t) : 0; };
	B.placeAt = function (book, f) { var s = Math.max(0, Math.min(0.99999, f)) * B.total(book), i = 0; while (i < book.chapters.length - 1 && s >= B.len(book, i)) { s -= B.len(book, i); i++; } return { c: i, o: book.kind === "audio" ? s : Math.min(Math.round(s * 14.6), Math.max(0, book.chapters[i].text.length - 1)) }; };
	B.clock = function (s) { s = Math.max(0, Math.round(s)); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ":" + (m < 10 ? "0" : "") : "") + m + ":" + (x < 10 ? "0" : "") + x; };
	B.human = function (s) { var m = Math.round(s / 60); return m < 1 ? "under a minute" : m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : ""); };

	/* ---------- recordings: a track = {segs: [{dur, from, to, marks: [[seconds, offset], ...]}]} in reading order ---------- */
	B.markAt = function (seg, t) { var m = seg.marks || [], i = 0; if (!m.length) return seg.from + (seg.to - seg.from) * Math.min(1, t / (seg.dur || 1)); while (i < m.length - 1 && m[i + 1][0] <= t) i++; return m[i][1]; };
	B.timeAt = function (seg, o) { var m = seg.marks || [], t = 0; if (!m.length) return seg.to > seg.from ? (seg.dur || 0) * Math.max(0, Math.min(1, (o - seg.from) / (seg.to - seg.from))) : 0; for (var i = 0; i < m.length && m[i][1] <= o; i++) t = m[i][0]; return t; };
	B.segAt = function (track, o) { var s = (track && track.segs) || []; for (var i = 0; i < s.length; i++) if (o >= s[i].from && o < s[i].to) return i; return -1; };
	B.recorded = function (track, len) { return Math.min(1, ((track && track.segs) || []).reduce(function (n, s) { return n + Math.max(0, s.to - s.from); }, 0) / (len || 1)); };
	// a new take covers the older ones where they overlap: what an older take has before and after it stays (two parts of the same file)
	B.addSeg = function (track, seg) {
		var l = []; ((track && track.segs) || []).forEach(function (s) {
			if (s.to <= seg.from || s.from >= seg.to) return l.push(s);
			if (s.from < seg.from) l.push(Object.assign({}, s, { cut: B.timeAt(s, seg.from), to: seg.from }));
			var m = s.to > seg.to && (s.marks || []).filter(function (x) { return x[1] >= seg.to - 1 && x[1] > s.from && x[1] < s.to; })[0]; if (m) l.push(Object.assign({}, s, { from: m[1] }));
		});
		l.push(seg); l.sort(function (a, b) { return a.from - b.from; }); return { segs: l };
	};
	// takes = every recording as it was made; segs = what is heard, worked out from them. So deleting a take brings back what it covered
	B.takes = function (track) { return ((track && (track.takes || track.segs)) || []).slice().sort(function (a, b) { return (a.t || 0) - (b.t || 0); }); };
	B.build = function (takes) { return takes.length ? { segs: takes.reduce(function (x, s) { return B.addSeg(x, s); }, null).segs, takes: takes } : null; };
	B.addTake = function (track, seg) { return B.build(B.takes(track).concat([seg])); };
	B.dropTake = function (track, t) { return B.build(B.takes(track).filter(function (s) { return s.t !== t; })); };
	B.startOf = function (s) { var m = s.marks || []; return m.length && s.from > m[0][1] ? B.timeAt(s, s.from) : 0; };   // seconds into the file where this part begins
	// while recording: read the sentence once more (back = also the one before). marks = [[seconds, letter]], cut = what is left out later, t = now
	B.again = function (marks, cut, t, back) {
		marks = marks.map(function (m) { return m.slice(); }); if (back && marks.length > 1) marks.pop(); var m = marks[marks.length - 1], from = m[0]; m[0] = t;
		return { marks: marks, cut: (cut || []).filter(function (c) { return c[0] < from; }).concat(t > from ? [[from, t]] : []) };
	};

	/* ---------- bookmarks ---------- */
	B.mark = function (c, o, note, kind) { return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), c: c, o: Math.round(o), note: String(note || "").slice(0, 400), kind: kind || "me", t: Date.now() }; };
	B.sortMarks = function (l) { return l.slice().sort(function (a, b) { return a.c - b.c || a.o - b.o; }); };
	B.quote = function (book, m, n) { if (book.kind === "audio") return ""; var t = book.chapters[m.c] ? book.chapters[m.c].text.slice(m.o, m.o + 400).replace(/\s+/g, " ") : ""; n = n || 110; return t.length > n ? t.slice(0, n).replace(/\s\S*$/, "") + "…" : t; };
	// two copies of the same book (this device and the cloud): the newer place wins, bookmarks of both are kept, deleted ones stay deleted
	B.merge = function (a, b) {
		var gone = Object.assign({}, a.gone || {}, b.gone || {}), by = {}; (a.marks || []).concat(b.marks || []).forEach(function (m) { if (gone[m.id]) return; if (!by[m.id] || (m.e || m.t) > (by[m.id].e || by[m.id].t)) by[m.id] = m; });
		var n = (b.posT || 0) > (a.posT || 0) ? b : a; return Object.assign({}, a, { marks: B.sortMarks(Object.keys(by).map(function (k) { return by[k]; })), gone: gone, pos: n.pos, posT: n.posT });
	};
	/* free "key moments" without any AI: sentences with many of the chapter's own words, one from every part of the chapter */
	var STOP = {}; "the and that was with for his her had not but you she they were said have this from him all one there what when out would which who been could into then them some upon very will your are has over more than now only did about any our little like time know before well such other must himself herself where come down made two how here again shall after should good much see old man back never might went great still while through its my me we it is in of to a as at on he be by or an if so no up do us am".split(" ").forEach(function (w) { STOP[w] = 1; });
	B.moments = function (text, n) {
		var ps = B.pieces(text, 260), f = {}, i; n = Math.max(1, n || Math.min(6, Math.round(text.length / 6000) + 1));
		(text.toLowerCase().match(/[a-zà-ÿ]{3,}/g) || []).forEach(function (w) { if (!STOP[w]) f[w] = (f[w] || 0) + 1; });
		var sc = ps.map(function (p, k) { var s = text.slice(p.a, p.b), w = (s.toLowerCase().match(/[a-zà-ÿ]{3,}/g) || []).filter(function (x) { return !STOP[x]; }), v = 0, u = {}; w.forEach(function (x) { if (!u[x]) { u[x] = 1; v += Math.log(1 + (f[x] || 0)); } }); v /= Math.sqrt(4 + w.length); if (/suddenly|at last|at once|discover|secret|murder|dead|death|love|never before|finally|realis|realiz|screamed|cried|shouted/i.test(s)) v *= 1.35; if (/!/.test(s)) v *= 1.1; if (s.length < 60) v *= 0.6; if (k && ps[k - 1].p === p.p) v *= 0.93; return v; });
		var out = [], k; for (k = 0; k < n; k++) { var a = Math.floor(ps.length * k / n), b = Math.floor(ps.length * (k + 1) / n), best = -1; for (i = a; i < b; i++) if (best < 0 || sc[i] > sc[best]) best = i; if (best >= 0) out.push({ o: ps[best].a, note: "" }); }
		return out;
	};
	B.AI_MAX = 9000;
	B.aiAsk = function (book, c, what) {
		var ch = book.chapters[c], t = ch.text, cut = t.length > B.AI_MAX; if (what === "recap") { t = t.slice(0, Math.max(300, book.pos.c === c ? book.pos.o : t.length)); t = t.slice(-B.AI_MAX); return "I am listening to \"" + book.title + "\"" + (book.author ? " by " + book.author : "") + ", " + ch.title + ". In 3 to 5 short plain sentences, tell me what has happened in the text below. Do not tell me anything that comes later in the book.\n\n<text>\n" + t + "\n</text>"; }
		if (cut) { var n = 6, s = Math.floor(B.AI_MAX / n), o = []; for (var i = 0; i < n; i++) o.push(t.slice(Math.floor((t.length - s) * i / (n - 1)), Math.floor((t.length - s) * i / (n - 1)) + s)); t = o.join("\n[...]\n"); }
		return "Pick the 3 to 7 most important moments of this chapter (" + ch.title + " of \"" + book.title + "\") for bookmarks. For each one write one line, nothing else, exactly like this:\n\"the first 6 to 10 words of the sentence, copied exactly\" = what happens there, in at most 10 plain words\n\n<text>\n" + t + "\n</text>";
	};
	B.find = function (text, q) {   // the place of a quotation, forgiving about spaces, quotes and case
		var norm = function (s) { var out = "", map = []; for (var i = 0; i < s.length; i++) { var c = s[i].toLowerCase(); if (/[a-z0-9à-ÿ]/.test(c)) { out += c; map.push(i); } } return [out, map]; }, a = norm(text), b = norm(q)[0]; if (b.length < 8) return -1;
		var k = a[0].indexOf(b); if (k < 0) k = a[0].indexOf(b.slice(0, Math.max(12, Math.round(b.length * 0.6)))); return k < 0 ? -1 : a[1][k];
	};
	B.aiMarks = function (reply, text) { var out = []; String(reply || "").split("\n").forEach(function (l) { var m = /["“](.+?)["”]\s*(?:=|—|–|-|:)+\s*(.+)$/.exec(l.trim()); if (!m) return; var o = B.find(text, m[1]); if (o < 0) return; var ps = B.pieces(text), i = B.pieceAt(ps, o); out.push({ o: ps[i] ? ps[i].a : o, note: m[2].replace(/\*+/g, "").trim().slice(0, 140) }); }); return out.slice(0, 8); };

	/* ---------- audio files ---------- */
	B.natural = function (a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }); };
	function u32(d, o) { return ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0; }
	function syn(d, o) { return (d[o] << 21) | (d[o + 1] << 14) | (d[o + 2] << 7) | d[o + 3]; }
	function asc(d, o, n) { var s = ""; for (var i = 0; i < n; i++) s += String.fromCharCode(d[o + i]); return s; }
	function txt(d) { if (!d.length) return ""; var e = d[0], b = d.subarray(1), s = ""; try { s = new TextDecoder(e === 1 ? (b[0] === 0xfe ? "utf-16be" : "utf-16le") : e === 2 ? "utf-16be" : e === 3 ? "utf-8" : "windows-1252").decode(b); } catch (x) { s = asc(b, 0, b.length); } return s.replace(/^﻿/, "").replace(/\u0000[\s\S]*$/, "").trim(); }
	/* ID3v2 of an MP3: title, album, artist, track and chapters (CHAP) */
	B.id3 = function (d) {
		var r = { chapters: [] }; if (asc(d, 0, 3) !== "ID3") return r; var v = d[3], end = Math.min(d.length, 10 + syn(d, 6)), o = 10; if (d[5] & 0x40) o += v === 4 ? syn(d, 10) : 4 + u32(d, 10);
		function walk(o, end, f) { while (o + 10 <= end && /^[A-Z0-9]{4}$/.test(asc(d, o, 4))) { var n = v === 4 ? syn(d, o + 4) : u32(d, o + 4); if (n <= 0 || o + 10 + n > end) break; f(asc(d, o, 4), o + 10, n); o += 10 + n; } }
		if (v < 3) return r;
		walk(o, end, function (id, p, n) {
			var k = { TIT2: "title", TALB: "album", TPE1: "artist", TRCK: "track" }[id]; if (k) r[k] = txt(d.subarray(p, p + n));
			if (id === "CHAP") { var q = p; while (q < p + n && d[q]) q++; q++; var c = { from: u32(d, q) / 1000, to: u32(d, q + 4) / 1000, title: "" }; walk(q + 16, p + n, function (i2, p2, n2) { if (i2 === "TIT2") c.title = txt(d.subarray(p2, p2 + n2)); }); r.chapters.push(c); }
		});
		r.chapters.sort(function (a, b) { return a.from - b.from; }); return r;
	};
	/* MP4 / M4B: find the moov box in the bytes read; names, "chpl" chapters, and whether the sound is copy-protected ("drms" / "aavd") */
	B.mp4 = function (d) {
		var r = { chapters: [], locked: false }, s = "";
		function box(o, end, path) {
			while (o + 8 <= end) {
				var n = u32(d, o), t = asc(d, o + 4, 4), h = 8; if (n === 1) { n = u32(d, o + 8) * 4294967296 + u32(d, o + 12); h = 16; } if (n < h) break; var e = Math.min(end, o + n), p = path + "/" + t;
				if (/^(moov|udta|trak|mdia|minf|stbl|ilst)$/.test(t)) box(o + h, e, p); else if (t === "meta") box(o + h + 4, e, p);
				else if (t === "stsd") { s = asc(d, o + h + 12, 4); if (s === "drms" || s === "aavd" || s === "enca") r.locked = true; }
				else if (/\/ilst\/(.nam|.alb|.ART)$/.test(p)) { var dl = u32(d, o + h), v = new TextDecoder().decode(d.subarray(o + h + 16, Math.min(e, o + h + dl))); r[t.slice(1) === "nam" ? "title" : t.slice(1) === "alb" ? "album" : "artist"] = v; }
				else if (t === "chpl") { var q = o + h + 4 + (d[o + h] === 1 ? 4 : 0), c = d[q++], k; for (k = 0; k < c && q + 9 <= e; k++) { var tm = (u32(d, q) * 4294967296 + u32(d, q + 4)) / 1e7, l = d[q + 8]; r.chapters.push({ from: tm, title: new TextDecoder().decode(d.subarray(q + 9, q + 9 + l)) }); q += 9 + l; } }
				else if (t === "mvhd") { var x = o + h; r.dur = d[x] === 1 ? (u32(d, x + 24) * 4294967296 + u32(d, x + 28)) / u32(d, x + 20) : u32(d, x + 16) / u32(d, x + 12); }
				o += n;
			}
		}
		box(0, d.length, ""); return r;
	};
	B.LOCKED = "This file is copy-protected (bought from Audible, Apple or a similar shop), so only that shop's own app can play it. Files without protection work here: MP3, M4A, M4B, OGG, WAV and FLAC.";
	B.lockedName = function (n) { return /\.(aax|aaxc|aa|adh|acsm|azw3?|kfx|odm)$/i.test(n); };

	/* ---------- export: ID3 tag for an MP3 ---------- */
	function u8(s) { return Array.prototype.slice.call(new TextEncoder().encode(s)); }
	function frame(id, body) { var n = body.length; return u8(id).concat([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255, 0, 0], body); }
	function utf16(s) { var o = [1, 0xff, 0xfe]; for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); o.push(c & 255, c >> 8); } return o; }
	function be(n) { n = Math.max(0, Math.round(n)); return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
	B.tag = function (o) {   // {title, album, artist, track, chapters: [{title, from, to}]} -> Uint8Array (ID3v2.3)
		var b = []; if (o.title) b = b.concat(frame("TIT2", utf16(o.title))); if (o.album) b = b.concat(frame("TALB", utf16(o.album))); if (o.artist) b = b.concat(frame("TPE1", utf16(o.artist))); if (o.track) b = b.concat(frame("TRCK", utf16(o.track))); b = b.concat(frame("TCON", utf16("Audiobook")));
		var ch = o.chapters || []; if (ch.length && ch.length < 256) { b = b.concat(frame("CTOC", u8("toc").concat([0, 3, ch.length], ch.reduce(function (l, c, i) { return l.concat(u8("ch" + i), [0]); }, [])))); ch.forEach(function (c, i) { b = b.concat(frame("CHAP", u8("ch" + i).concat([0], be(c.from * 1000), be(c.to * 1000), [255, 255, 255, 255, 255, 255, 255, 255], frame("TIT2", utf16(c.title))))); }); }
		var n = b.length; return new Uint8Array(u8("ID3").concat([3, 0, 0, (n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127], b));
	};
	B.fileName = function (s) { return String(s || "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90) || "book"; };

	/* ---------- the .mesbook file: "MESBOOK1", length of the JSON, JSON, then the recordings ---------- */
	B.pack = function (head, blobs) { var j = new TextEncoder().encode(JSON.stringify(Object.assign({}, head, { files: blobs.map(function (b) { return b.length; }) }))), n = 12 + j.length, o; blobs.forEach(function (b) { n += b.length; }); o = new Uint8Array(n); o.set(new TextEncoder().encode("MESBOOK1")); new DataView(o.buffer).setUint32(8, j.length, true); o.set(j, 12); n = 12 + j.length; blobs.forEach(function (b) { o.set(b, n); n += b.length; }); return o; };
	B.unpack = function (d) {
		if (d.length < 14 || asc(d, 0, 8) !== "MESBOOK1") throw new Error("This is not a MES Audiobook file."); var n = new DataView(d.buffer, d.byteOffset).getUint32(8, true), h, o = 12 + n, l = []; if (o > d.length) throw new Error("This file is not complete.");
		h = JSON.parse(new TextDecoder().decode(d.subarray(12, o))); (h.files || []).forEach(function (k) { if (o + k > d.length) throw new Error("This file is not complete."); l.push(d.slice(o, o + k)); o += k; }); if (!h.book || !Array.isArray(h.book.chapters) || !h.book.chapters.every(function (c) { return c && typeof c.title === "string" && (h.book.kind === "audio" || typeof c.text === "string"); })) throw new Error("This file has no book in it."); return { head: h, blobs: l };
	};
	/* language of a text by its small words / letters: "en", "es" ... ("" = not sure) */
	var LW = { en: "the and of to that was his with", es: "el que los las una por con del", fr: "le les des est une dans que pas", de: "der die und das nicht ist ein ich", it: "che il di per non una sono della", pt: "que não os uma com para dos ele", nl: "het een van niet dat zijn en ik", pl: "nie się na że do jest jak to", tr: "bir ve bu için ile çok ben ne", vi: "của và là không có một người được", id: "yang dan di itu dengan tidak dia untuk", sv: "och att det som en inte jag på" };
	B.lang = function (t) {
		t = String(t).slice(0, 20000).toLowerCase(); var n = function (re) { return (t.match(re) || []).length; }, L = t.length || 1; if (n(/[぀-ヿ]/g) > L * 0.05) return "ja"; if (n(/[가-힯]/g) > L * 0.1) return "ko"; if (n(/[一-鿿]/g) > L * 0.1) return "zh"; if (n(/[؀-ۿ]/g) > L * 0.2) return "ar"; if (n(/[ऀ-ॿ]/g) > L * 0.2) return "hi"; if (n(/[Ͱ-Ͽ]/g) > L * 0.2) return "el"; if (n(/[֐-׿]/g) > L * 0.2) return "he"; if (n(/[Ѐ-ӿ]/g) > L * 0.2) return /[іїєґ]/.test(t) ? "uk" : "ru";
		var w = {}, best = "", v = 0; (t.match(/[a-zà-ỹ]+/g) || []).forEach(function (x) { w[x] = (w[x] || 0) + 1; }); Object.keys(LW).forEach(function (k) { var c = LW[k].split(" ").reduce(function (a, x) { return a + (w[x] || 0); }, 0); if (c > v) { v = c; best = k; } }); return v >= 2 ? best : "";
	};
	B.KBPS = 64; B.FRAME = 192;   // our MP3s: 24 kHz mono, 64 kbit/s = 192 bytes a frame of 24 ms, so length = bytes / 8000
	B.mp3Secs = function (bytes) { return bytes / 8000; };
	B.mp3Cut = function (sec) { return Math.max(0, Math.round(sec * 8000 / B.FRAME) * B.FRAME); };
	B.hue = function (s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
	if (typeof module === "object" && module.exports) module.exports = B; else root.MESBook = B;
})(typeof window !== "undefined" ? window : this);

/* Recording in sections (window.MESSections): pause, "New section", record one section again, delete one, undo. Sound only.
 * A js_parts file of audio, narration, audiobook and video (the picture recorders /notes and /record have their own: notes/recs.js).
 * Tests: node tool_apps_src/rec-sections-tests.js. Notes: claude-notes/rec-sections.md.
 *  - take(rate)        the pure part: every section keeps its own pieces of sound, so changing one can never touch another
 *  - mic(source, o)    records from a MediaStream or an AudioNode (AudioWorklet, else ScriptProcessor) -> Promise of a controller
 *  - pieces(NR, o)     the same controller for a recorder that can only start and stop (the phone app): one file per stretch
 *  - bar(el, C, o)     the buttons and the list of sections for a controller
 * Controller: pause() resume() toggle() next() redo(i) drop(i) clear() undo() stop() -> Promise of take.result(); paused, secs(), level(), on(fn) */
(function (root) {
	"use strict";
	var TAIL = 200;   // ms: sound reaches the page 0.1 to 0.2 s late, so a press acts a moment later and the last word stays whole

	/* ---------- the pure part ---------- */
	function take(rate) {
		var T = { rate: rate, secs: [fresh()], at: 0, gone: null };
		function fresh() { return { ch: [], n: 0, pz: [] }; }
		function last() { return T.secs.length - 1; }
		function toEnd() { if (T.secs[last()].n) T.secs.push(fresh()); T.at = last(); }
		// x = a Float32Array, or {n, ...} for a stretch that is still in a file (see pieces)
		T.push = function (x) { var s = T.secs[T.at], n = x.n || x.length || 0; if (!n) return; s.ch.push(x); s.n += n; };
		T.len = function () { return T.secs.reduce(function (n, s) { return n + s.n; }, 0); };
		T.before = function (i) { return T.secs.slice(0, i).reduce(function (n, s) { return n + s.n; }, 0); };
		T.pause = function () { var s = T.secs[T.at]; if (s.n && s.pz[s.pz.length - 1] !== s.n) s.pz.push(s.n); };
		T.next = function () { if (!T.secs[T.at].n && T.at === last()) return false; toEnd(); return true; };
		// record section i again: it is emptied and the sound goes there until the next "New section"
		T.redo = function (i) { if (i == null) i = T.at; var s = T.secs[i]; if (!s || !s.n) return false; T.gone = { k: "redo", s: s }; T.secs[i] = fresh(); T.gone.now = T.secs[i]; T.at = i; return true; };
		T.drop = function (i) {
			var s = T.secs[i]; if (!s || !s.n) return false; var here = i === T.at; T.gone = { k: "drop", s: s, i: i }; T.secs.splice(i, 1);
			if (here || !T.secs.length) { if (!T.secs.length) T.secs.push(fresh()); toEnd(); } else if (i < T.at) T.at--;
			return true;
		};
		// everything away, back to an empty first section (undo works here too)
		T.clear = function () { if (!T.len()) return false; T.gone = { k: "all", secs: T.secs }; T.secs = [fresh()]; T.at = 0; return true; };
		// brings back what the last redo / delete took away; after a redo the two versions change places
		T.undo = function () {
			var g = T.gone, i; if (!g) return false; T.gone = null;
			if (g.k === "all") { var nw = T.secs; T.secs = g.secs; if (nw.some(function (x) { return x.n; })) T.gone = { k: "all", secs: nw }; toEnd(); return true; }
			if (g.k === "drop") { i = Math.min(g.i, T.secs.length); T.secs.splice(i, 0, g.s); if (i <= T.at) T.at++; return true; }
			i = T.secs.indexOf(g.now); if (i < 0) { T.secs.splice(T.at, 0, g.s); T.at++; return true; }
			T.secs[i] = g.s; if (g.now.n) T.gone = { k: "redo", s: g.now, now: g.s }; if (T.at === i) toEnd(); return true;
		};
		// the last n samples up to where it records now, as the pieces they are in: [{x, from, n}] (for "Listen")
		T.tail = function (n) { var out = [], i, k, c, m; for (i = T.at; i >= 0 && n > 0; i--) for (k = T.secs[i].ch.length - 1; k >= 0 && n > 0; k--) { c = T.secs[i].ch[k]; m = c.n || c.length; out.unshift({ x: c, from: Math.max(0, m - n), n: Math.min(m, n) }); n -= m; } return out; };
		// -> {pcm, rate, secs: [{from, to}], pz: [..]} in samples; empty sections are left out
		T.result = function () {
			var pcm = new Float32Array(T.len()), at = 0, secs = [], pz = [];
			T.secs.forEach(function (s) { if (!s.n) return; var a = at; s.ch.forEach(function (c) { pcm.set(c, at); at += c.length; }); s.pz.forEach(function (p) { if (p < s.n) pz.push(a + p); }); secs.push({ from: a, to: at }); });
			return { pcm: pcm, rate: T.rate, secs: secs, pz: pz };
		};
		return T;
	}

	/* ---------- the controllers ---------- */
	function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
	function control(T, o) {
		var C = { take: T, paused: false, over: false }, fns = [], chain = Promise.resolve();
		C.on = function (f) { fns.push(f); return C; };
		C.emit = function (what) { fns.forEach(function (f) { try { f(what); } catch (e) { setTimeout(function () { throw e; }, 0); } }); };
		// one thing at a time, in the order of the presses
		C.go = function (fn, what) { chain = chain.then(function () { if (!C.over) return fn(); }).then(function (r) { C.emit(what); return r; }); var p = chain; chain = chain.catch(function () { /* told to the caller */ }); return p; };
		C.toggle = function () { return C.paused ? C.resume() : C.pause(); };
		C.secs = function () { return T.len() / T.rate; };
		C.level = function () { return 0; };
		// what is recorded so far (the last `secs` seconds of it), paused -> Promise of a Float32Array
		C.peek = function (secs) {
			return C.pause().then(function () { return Promise.all(T.tail(Math.round(secs * T.rate)).map(function (p) { return p.x.buf === undefined || p.x.buffer ? p.x.subarray(p.from) : o.decode(p.x.buf.slice ? p.x.buf.slice(0) : p.x.buf); })); }).then(function (l) {
				var out = new Float32Array(l.reduce(function (n, x) { return n + x.length; }, 0)), at = 0; l.forEach(function (x) { out.set(x, at); at += x.length; }); return out;
			});
		};
		if (o && o.on) C.on(o.on);
		return C;
	}
	var WORK = "class R extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(2048);this.n=0}process(i){const c=i[0];if(c&&c.length){const l=c[0].length;for(let k=0;k<l;k++){let v=0;for(let j=0;j<c.length;j++)v+=c[j][k];this.b[this.n++]=v/c.length;if(this.n===2048){this.port.postMessage(this.b,[this.b.buffer]);this.b=new Float32Array(2048);this.n=0}}}return true}}registerProcessor('mes-sections',R)";
	function tap(ctx, got) {   // -> Promise of {node, end}
		var zero = ctx.createGain(); zero.gain.value = 0; zero.connect(ctx.destination);
		function old() { var sp = ctx.createScriptProcessor(4096, 1, 1); sp.onaudioprocess = function (e) { got(new Float32Array(e.inputBuffer.getChannelData(0))); }; sp.connect(zero); return { node: sp, end: function () { sp.onaudioprocess = null; sp.disconnect(); zero.disconnect(); } }; }
		if (!ctx.audioWorklet || !root.AudioWorkletNode) return Promise.resolve(old());
		var u = URL.createObjectURL(new Blob([WORK], { type: "text/javascript" }));
		return (ctx.__mesSec ? Promise.resolve() : ctx.audioWorklet.addModule(u).then(function () { ctx.__mesSec = true; })).then(function () {
			var w = new root.AudioWorkletNode(ctx, "mes-sections", { numberOfInputs: 1, numberOfOutputs: 1 }); w.port.onmessage = function (e) { got(e.data); }; w.connect(zero);
			return { node: w, end: function () { w.port.onmessage = null; w.disconnect(); zero.disconnect(); } };
		}).catch(old).then(function (r) { URL.revokeObjectURL(u); return r; });
	}
	/* source = MediaStream (its tracks are stopped at the end unless o.keep) or AudioNode. o = {ctx, max (seconds), onMax, on, keep} */
	function mic(source, o) {
		o = o || {}; var stream = source.getTracks ? source : null, AC = root.AudioContext || root.webkitAudioContext, ctx = o.ctx || (stream ? new AC() : source.context), mine = !o.ctx && !!stream;
		if (ctx.state === "suspended") ctx.resume().catch(function () { /* the next press */ });
		var T = take(ctx.sampleRate), C = control(T, o), pk = 0, full = false, src = stream ? ctx.createMediaStreamSource(stream) : source;
		function got(d) { var m = 0, i; for (i = 0; i < d.length; i++) { var v = d[i] < 0 ? -d[i] : d[i]; if (v > m) m = v; } pk = m; if (C.paused || C.over) return; T.push(d); if (o.max && !full && C.secs() >= o.max) { full = true; if (o.onMax) o.onMax(); } }
		function tail() { return C.paused ? null : wait(TAIL); }
		return tap(ctx, got).then(function (t) {
			src.connect(t.node);
			C.level = function () { return pk; };
			C.pause = function () { return C.go(function () { if (C.paused) return; return wait(TAIL).then(function () { C.paused = true; T.pause(); }); }, "pause"); };
			C.resume = function () { return C.go(function () { C.paused = false; if (ctx.state === "suspended") return ctx.resume(); }, "resume"); };
			C.next = function () { return C.go(function () { return Promise.resolve(tail()).then(T.next); }, "next"); };
			C.redo = function (i) { return C.go(function () { return Promise.resolve(tail()).then(function () { full = false; return T.redo(i); }); }, "redo"); };
			C.drop = function (i) { return C.go(function () { return Promise.resolve(i === T.at ? tail() : null).then(function () { full = false; return T.drop(i); }); }, "drop"); };
			C.undo = function () { return C.go(T.undo, "undo"); };
			C.clear = function () { return C.go(function () { full = false; return T.clear(); }, "clear"); };
			C.swap = function (s) { try { src.disconnect(t.node); } catch (e) { /* gone */ } if (stream) stream.getTracks().forEach(function (x) { x.stop(); }); stream = s; src = ctx.createMediaStreamSource(s); src.connect(t.node); };
			function end() { C.over = true; try { src.disconnect(t.node); } catch (e) { /* gone */ } t.end(); if (stream && !o.keep) stream.getTracks().forEach(function (x) { x.stop(); }); if (mine) ctx.close(); }
			C.stop = function () { return C.go(function () { return Promise.resolve(tail()).then(function () { end(); return T.result(); }); }, "stop"); };
			C.cancel = function () { if (!C.over) { end(); C.emit("cancel"); } };
			return C;
		});
	}
	/* NR = {start() -> Promise, stop() -> Promise of {buf, discard()}, level()}: every stretch is one file, joined at the end.
	   o.decode(buf) -> Promise of Float32Array at o.rate. The files are only removed when all of them could be read */
	function pieces(NR, o) {
		var T = take(o.rate), C = control(T, o), t0 = 0, on = false, files = [];
		function begin() { return NR.start().then(function () { on = true; t0 = Date.now(); }); }
		function cut() { if (!on) return Promise.resolve(); on = false; var n = Math.max(1, Math.round((Date.now() - t0) / 1000 * o.rate)); return NR.stop().then(function (r) { if (r && r.buf) { files.push(r); T.push({ n: n, buf: r.buf }); } }, function (e) { if (n > o.rate) throw e; }); }   // a stretch under a second may be empty: that is no error
		function around(fn) { return cut().then(function () { var r = fn(); return C.paused ? r : begin().then(function () { return r; }); }); }
		C.secs = function () { return T.len() / T.rate + (on ? (Date.now() - t0) / 1000 : 0); };
		C.running = function () { return on ? (Date.now() - t0) / 1000 : 0; };
		C.pause = function () { return C.go(function () { if (C.paused) return; return cut().then(function () { C.paused = true; T.pause(); }); }, "pause"); };
		C.resume = function () { return C.go(function () { if (!C.paused) return; return begin().then(function () { C.paused = false; }); }, "resume"); };
		C.next = function () { return C.go(function () { return around(T.next); }, "next"); };
		C.redo = function (i) { return C.go(function () { return around(function () { return T.redo(i); }); }, "redo"); };
		C.drop = function (i) { return C.go(function () { return i === T.at ? around(function () { return T.drop(i); }) : T.drop(i); }, "drop"); };
		C.undo = function () { return C.go(function () { return around(T.undo); }, "undo"); };
		C.clear = function () { return C.go(function () { return around(T.clear); }, "clear"); };
		C.stop = function () {
			return C.go(function () {
				return cut().then(function () {
					C.over = true; var p = Promise.resolve();
					T.secs.forEach(function (s) { s.ch.forEach(function (x, i) { p = p.then(function () { return o.decode(x.buf); }).then(function (f) { s.ch[i] = f; }); }); });
					return p;
				}).then(function () { T.secs.forEach(function (s) { var was = s.n; s.n = s.ch.reduce(function (n, f) { return n + f.length; }, 0); s.pz = s.pz.map(function (x) { return Math.round(x / (was || 1) * s.n); }); }); files.forEach(function (r) { if (r.discard) r.discard(); }); return T.result(); });
			}, "stop");
		};
		return begin().then(function () { return C; });
	}

	/* ---------- the buttons ---------- */
	var EN = { pause: "❚❚ Pause", resume: "● Go on", next: "⚑ New section", listen: "▶ Listen", listenTip: "Plays what is recorded so far. The recording pauses meanwhile.", redo: "↺ Section again", undo: "Undo", again: "Record section {n} again", del: "Delete section {n}", tip: "Made a mistake? Press ↺: only this section is recorded again.", keys: "F4 pauses, F3 starts a new section", list: "Sections" };
	var CSS = ".ms-sec.ms-sec.ms-sec{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:14px;line-height:1.25;color:inherit;margin:0}.ms-sec.ms-sec.ms-sec :is(div,span,b,button){color:inherit}" +
		".ms-sec.ms-sec.ms-sec button{font:inherit;font-weight:600;min-height:36px;padding:4px 11px;border-radius:9px;border:1px solid rgba(128,128,128,.55);background:rgba(128,128,128,.16);cursor:pointer;white-space:nowrap}.ms-sec.ms-sec.ms-sec button:hover{border-color:currentColor}.ms-sec.ms-sec.ms-sec button:disabled{opacity:.45;cursor:default}" +
		".ms-sec.ms-sec.ms-sec button.ms-go{background:#c62828;border-color:#c62828;color:#fff}.ms-sec .ms-a{width:min(420px,100%);height:40px}.ms-sec .ms-a[hidden]{display:none}.ms-sec .ms-l{display:flex;flex-wrap:wrap;gap:5px;max-width:100%;max-height:132px;overflow:auto}" +
		".ms-sec .ms-c{display:inline-flex;align-items:center;gap:1px;border:1px solid rgba(128,128,128,.55);border-radius:9px;padding:0 2px 0 9px;font-variant-numeric:tabular-nums;min-height:34px}.ms-sec .ms-c.is-on{border-color:#e5484d;box-shadow:inset 0 0 0 1px #e5484d}.ms-sec .ms-c b{margin-right:6px}" +
		".ms-sec.ms-sec.ms-sec .ms-c button{border:0;background:none;min-width:32px;min-height:32px;padding:2px}.ms-sec.ms-sec.ms-sec .ms-c button:hover{background:rgba(128,128,128,.25)}";
	function wav(f, rate) {
		var n = f.length, v = new DataView(new ArrayBuffer(44 + n * 2)), w = function (at, t) { for (var i = 0; i < t.length; i++) v.setUint8(at + i, t.charCodeAt(i)); }, i, x;
		w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
		for (i = 0; i < n; i++) { x = Math.max(-1, Math.min(1, f[i])); v.setInt16(44 + i * 2, x * 32767, true); }
		return v.buffer;
	}
	function clock(s) { s = Math.max(0, Math.floor(s)); return Math.floor(s / 60) + ":" + ("0" + s % 60).slice(-2); }
	/* o = {text: words, keys: false = no F3 / F4} -> {end()} */
	function bar(el, C, o) {
		o = o || {}; var doc = root.document, W = {}, k, sig = ""; for (k in EN) W[k] = (o.text && o.text[k]) || EN[k];
		if (!doc.getElementById("ms-css")) { var st = doc.createElement("style"); st.id = "ms-css"; st.textContent = CSS; doc.head.appendChild(st); }
		function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }
		var box = doc.createElement("div"); box.className = "ms-sec"; box.setAttribute("role", "group"); box.setAttribute("aria-label", W.list);
		box.innerHTML = '<button type="button" data-m="toggle"></button><button type="button" data-m="next" title="' + esc(W.keys) + '">' + esc(W.next) + '</button><button type="button" data-m="listen" title="' + esc(W.listenTip) + '">' + esc(W.listen) + '</button><button type="button" data-m="redo" title="' + esc(W.tip) + '">' + esc(W.redo) + '</button><button type="button" data-m="undo" hidden>' + esc(W.undo) + '</button><span class="ms-l"></span><audio class="ms-a" controls hidden></audio>';
		el.textContent = ""; el.appendChild(box); el.hidden = false;
		var B = function (m) { return box.querySelector('[data-m="' + m + '"]'); }, L = box.querySelector(".ms-l"), A = box.querySelector(".ms-a"), au = "", busy = false;
		function paint() {
			var T = C.take, run = C.running ? C.running() : 0, n = 0, s2 = [C.paused, !!T.gone, T.at].join() + T.secs.map(function (s) { return s.n ? 1 : 0; }).join("");
			if (s2 !== sig) {
				sig = s2; var t = B("toggle"); t.textContent = C.paused ? W.resume : W.pause; t.classList.toggle("ms-go", C.paused); t.title = W.keys; B("undo").hidden = !T.gone;
				L.innerHTML = T.secs.map(function (s, i) { var a = function (w) { return esc(w.replace("{n}", i + 1)); }; return '<span class="ms-c' + (i === T.at ? " is-on" : "") + '"><b>' + (i + 1) + '</b><span data-t="' + i + '"></span>' + (s.n ? '<button type="button" data-m="redo" data-i="' + i + '" title="' + a(W.again) + '" aria-label="' + a(W.again) + '">↺</button><button type="button" data-m="drop" data-i="' + i + '" title="' + a(W.del) + '" aria-label="' + a(W.del) + '">✕</button>' : '<span style="width:7px"></span>') + "</span>"; }).join("");
				var on = L.querySelector(".is-on"); if (on) L.scrollTop = on.offsetTop;
			}
			T.secs.forEach(function (s, i) { var e = L.querySelector('[data-t="' + i + '"]'), v = clock(s.n / T.rate + (i === T.at ? run : 0)); if (e && e.textContent !== v) e.textContent = v; n += s.n; });
			var none = !T.secs[T.at].n && !run; box.querySelector('[data-m="next"]').disabled = box.querySelector('[data-m="redo"]').disabled = busy || none; B("listen").disabled = busy || !(n + run * T.rate);
		}
		function quiet() { if (!au) return; A.pause(); A.removeAttribute("src"); A.load(); A.hidden = true; URL.revokeObjectURL(au); au = ""; }
		function listen() { return C.peek(120).then(function (f) { if (C.over) return; au = URL.createObjectURL(new Blob([wav(f, C.take.rate)], { type: "audio/wav" })); A.src = au; A.hidden = false; A.currentTime = 0; return A.play().catch(function () { /* its play button is there */ }); }); }
		function act(m, i) { if (busy || C.over) return; quiet(); busy = true; var p = m === "listen" ? listen() : m === "redo" || m === "drop" ? C[m](i) : C[m](); paint(); return p.then(null, function (e) { if (o.fail) o.fail(e); }).then(function () { busy = false; if (!C.over) paint(); }); }
		box.addEventListener("click", function (e) { var b = e.target.closest("[data-m]"); if (!b) return; e.stopPropagation(); b.blur(); act(b.dataset.m, b.dataset.i == null ? undefined : +b.dataset.i); });
		function key(e) { if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || (e.key !== "F4" && e.key !== "F3")) return; e.preventDefault(); e.stopPropagation(); act(e.key === "F4" ? "toggle" : "next"); }
		if (o.keys !== false) doc.addEventListener("keydown", key, true);
		var iv = setInterval(paint, 200); paint();
		function end() { clearInterval(iv); doc.removeEventListener("keydown", key, true); quiet(); box.remove(); el.hidden = true; }
		C.on(function (w) { if (w === "stop" || w === "cancel") end(); else paint(); });
		return { end: end, paint: paint, act: act };
	}
	var api = { wav: wav, take: take, mic: mic, pieces: pieces, bar: bar, TAIL: TAIL, EN: EN };
	if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MESSections = api;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Audiobook: what is kept in this browser (IndexedDB "mes-audiobook": books, tracks, blobs) and opening of files. window.ABStore / window.ABImport */
(function () {
	"use strict";
	var B = window.MESBook, dbp = null;
	function db() { return dbp = dbp || new Promise(function (res, rej) { var r = indexedDB.open("mes-audiobook", 1); r.onupgradeneeded = function () { ["books", "tracks", "blobs"].forEach(function (n) { r.result.createObjectStore(n); }); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { dbp = null; rej(r.error); }; }); }
	function tx(st, mode, fn) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction(st, mode), q = fn(t.objectStore(st)); t.oncomplete = function () { res(q && q.result); }; t.onerror = t.onabort = function () { var e = t.error; rej(e && /quota/i.test(e.name) ? new Error("This browser has no room left for more audio. Delete a book or some recordings first.") : e); }; }); }); }
	var S = {
		put: function (st, k, v) { return tx(st, "readwrite", function (s) { return s.put(v, k); }); }, get: function (st, k) { return tx(st, "readonly", function (s) { return s.get(k); }); }, del: function (st, k) { return tx(st, "readwrite", function (s) { return s.delete(k); }); },
		all: function (st) { return tx(st, "readonly", function (s) { return s.getAll(); }); },
		keys: function (st, pre) { return tx(st, "readonly", function (s) { return s.getAllKeys(IDBKeyRange.bound(pre, pre + "￿")); }); },
		wipe: function (id) { return Promise.all(["tracks", "blobs"].map(function (st) { return tx(st, "readwrite", function (s) { return s.delete(IDBKeyRange.bound(id + "|", id + "|￿")); }); })).then(function () { return S.del("books", id); }); },
		tkey: function (id, c, v) { return id + "|" + c + "|" + v; }
	};
	window.ABStore = S;

	/* ---------- opening files ---------- */
	var JSZIP = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js", MAMMOTH = "https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.13.0/mammoth.browser.min.js", PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", PDFW = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js", libs = {};
	function lib(u) { return libs[u] = libs[u] || new Promise(function (res, rej) { var s = document.createElement("script"); s.src = u; s.onload = res; s.onerror = function () { delete libs[u]; rej(new Error("A part needed to open this file could not be loaded. Is there a connection?")); }; document.head.appendChild(s); }); }
	function htmlText(doc) {   // the blocks of a page, headings as "## "
		var out = [], BL = /^(P|DIV|LI|BLOCKQUOTE|PRE|TD|TH|DT|DD|FIGCAPTION|SECTION|ARTICLE|HEADER|FOOTER|ASIDE|UL|OL|TABLE|TR|TBODY|MAIN|BODY|H[1-6]|HR|FIGURE|DL)$/, cur = "", pre = "";
		function flush() { var t = cur.replace(/[ \t\n]+/g, " ").replace(/ ?\u0001 ?/g, "\n").trim(); if (t) out.push(pre + (pre ? t.replace(/\n/g, " ") : t)); cur = ""; }
		(function walk(n) { for (var c = n.firstChild; c; c = c.nextSibling) { if (c.nodeType === 3) { cur += c.nodeValue; continue; } if (c.nodeType !== 1) continue; var t = c.tagName.toUpperCase(); if (/^(SCRIPT|STYLE|NAV|SVG|NOSCRIPT|TEMPLATE|HEAD|SUP|RT|RP)$/.test(t)) { if (t === "SUP" && !/^[\s\d*\[\]†]+$/.test(c.textContent)) walk(c); continue; } if (t === "BR") { cur += "\u0001"; continue; } if (BL.test(t)) { flush(); var o = pre; if (/^H[1-3]$/.test(t)) pre = "## "; walk(c); flush(); pre = o; } else walk(c); } })(doc.body || doc.documentElement);
		flush(); return out.join("\n\n");
	}
	function html(s, type) { return new DOMParser().parseFromString(s, type || "text/html"); }
	function decode(u8) { var e = u8[0] === 0xff && u8[1] === 0xfe ? "utf-16le" : u8[0] === 0xfe && u8[1] === 0xff ? "utf-16be" : "utf-8"; try { return new TextDecoder(e, { fatal: true }).decode(u8); } catch (x) { return new TextDecoder("windows-1252").decode(u8); } }
	function dirOf(p) { return p.replace(/[^/]*$/, ""); }
	function rel(base, h) { var a = (base + decodeURIComponent(h.split("#")[0])).split("/"), o = []; a.forEach(function (x) { if (x === "..") o.pop(); else if (x && x !== ".") o.push(x); }); return o.join("/"); }
	function tags(d, n) { return Array.prototype.slice.call(d.getElementsByTagNameNS("*", n)); }
	function epub(buf, say) {
		var z, opf, base, items = {}, names = {};
		return lib(JSZIP).then(function () { return window.JSZip.loadAsync(buf); }).then(function (x) {
			z = x; if (z.file("META-INF/rights.xml") || z.file("META-INF/sinf.xml") || z.file("META-INF/license.lcpl")) throw new Error(B.LOCKED); return z.file("META-INF/container.xml").async("string");
		}).then(function (s) { var p = tags(html(s, "text/xml"), "rootfile")[0].getAttribute("full-path"); base = dirOf(p); return z.file(p).async("string"); }).then(function (s) {
			opf = html(s, "text/xml"); tags(opf, "item").forEach(function (i) { items[i.getAttribute("id")] = { href: rel(base, i.getAttribute("href")), type: i.getAttribute("media-type"), prop: i.getAttribute("properties") || "" }; });
			var nav = Object.keys(items).map(function (k) { return items[k]; }).filter(function (i) { return /\bnav\b/.test(i.prop) || i.type === "application/x-dtbncx+xml"; }).sort(function (a) { return /nav/.test(a.prop) ? -1 : 1; })[0];
			return nav && z.file(nav.href) ? z.file(nav.href).async("string").then(function (t) { var d = html(t, nav.type === "application/x-dtbncx+xml" ? "text/xml" : "text/html"), b = dirOf(nav.href); if (/ncx/.test(nav.type)) tags(d, "navPoint").forEach(function (n) { var c = tags(n, "content")[0], l = tags(n, "text")[0]; if (c && l) { var h = rel(b, c.getAttribute("src")); names[h] = names[h] || l.textContent.trim(); } }); else Array.prototype.forEach.call(d.querySelectorAll("nav a[href]"), function (a) { var h = rel(b, a.getAttribute("href")); names[h] = names[h] || a.textContent.trim(); }); }) : null;
		}).then(function () {
			var sp = tags(opf, "itemref").map(function (r) { return items[r.getAttribute("idref")]; }).filter(function (i) { return i && z.file(i.href) && !/\bnav\b/.test(i.prop); }), out = [], p = Promise.resolve();
			sp.forEach(function (i, k) { p = p.then(function () { return z.file(i.href).async("string"); }).then(function (s) { say("Reading the book… " + Math.round((k + 1) / sp.length * 100) + "%"); var t = htmlText(html(s, /xhtml/.test(i.type) && !/<!doctype html>/i.test(s) ? "application/xhtml+xml" : "text/html")); if (/parsererror/.test(t.slice(0, 200)) || !t) t = htmlText(html(s)); t = t.trim(); if (t) out.push({ name: names[i.href] || "", t: t }); }); });
			return p.then(function () { return out; });
		}).then(function (parts) {
			var ch = [], meta = function (n) { var x = tags(opf, n)[0]; return x ? x.textContent.trim() : ""; };
			parts.forEach(function (q) {
				var heads = (q.t.match(/^## .+/gm) || []).length;
				if (heads > 1 && (!q.name || q.t.length > 60000)) { var r = B.chapters(q.t); if (r.chapters.length > 1) { ch = ch.concat(r.chapters); return; } }
				var m = /^## (.+)/.exec(q.t), tt = q.name || (m && m[1]) || "", b = B.clean(q.t.replace(/^## (.+)\n*/, function (a, h) { return tt && B.nice(h).toLowerCase() === B.nice(tt).toLowerCase() || !q.name ? "" : h + "\n\n"; }).replace(/^## /gm, ""));
				if (!tt && ch.length && b.length < 600) { ch[ch.length - 1].text += "\n\n" + b; return; } if (/^(table of )?contents$/i.test(tt) || (/gutenberg/i.test(b.slice(0, 300)) && b.length < 25000 && /license|ebook/i.test(b.slice(0, 600)))) return; if (b) ch.push({ title: B.nice(tt || "Part " + (ch.length + 1)), text: b });
			});
			var cov = Object.keys(items).map(function (k) { return [k, items[k]]; }).filter(function (i) { return /^image\//.test(i[1].type) && (/cover-image/.test(i[1].prop) || /cover/i.test(i[0]) || /cover/i.test(i[1].href)); })[0], bk = { title: meta("title"), author: meta("creator"), chapters: ch, lang: meta("language").slice(0, 2).toLowerCase() };
			return cov && z.file(cov[1].href) ? z.file(cov[1].href).async("blob").then(function (b) { return small(b).then(function (c) { bk.cover = c; return bk; }, function () { return bk; }); }) : bk;
		});
	}
	function small(blob) { return createImageBitmap(blob).then(function (i) { var k = Math.min(1, 320 / i.width), c = document.createElement("canvas"); c.width = i.width * k; c.height = i.height * k; c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.8); }); }
	function pdf(buf, say) {
		return lib(PDFJS).then(function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFW; return window.pdfjsLib.getDocument({ data: buf }).promise; }).then(function (d) {
			var pages = [], p = Promise.resolve(), i;
			function one(n) { return d.getPage(n).then(function (pg) { var H = pg.view[3]; return pg.getTextContent().then(function (tc) { var L = [], cur = null; tc.items.forEach(function (it) { if (!it.str) return; var x = it.transform[4], y = H - it.transform[5], h = Math.abs(it.transform[3]) || it.height || 10; if (cur && Math.abs(cur.y - y) < h * 0.5 && x >= cur.x - 2) { cur.t += (x - (cur.x + cur.w) > h * 0.18 && !/\s$/.test(cur.t) ? " " : "") + it.str; cur.w = x + it.width - cur.x; cur.h = Math.max(cur.h, h); } else { cur = { t: it.str, x: x, y: y, w: it.width, h: h }; L.push(cur); } }); pages.push(L); say("Reading page " + n + " of " + d.numPages + "…"); }); }); }
			for (i = 1; i <= d.numPages; i++) p = p.then(one.bind(null, i));
			return Promise.all([p, d.getMetadata().catch(function () { return {}; })]).then(function (r) { var t = B.pdfText(pages), inf = (r[1] && r[1].info) || {}; if (t.replace(/\s/g, "").length < d.numPages * 8) throw new Error("This PDF holds only pictures of pages, no text. Turn the pages into text first with mes.fm/image-to-text."); var b = B.chapters(t); if (inf.Title && !/untitled|microsoft word|\.(docx?|indd|pdf)$/i.test(inf.Title)) b.title = b.title || inf.Title; b.author = b.author || inf.Author || ""; return b; });
		}, function (e) { throw new Error(/password/i.test((e && e.name) || "") ? "This PDF has a password. Unlock it first with mes.fm/pdf." : (e && e.message) || "This PDF could not be opened."); });
	}
	var AUD = /\.(mp3|m4a|m4b|mp4|aac|ogg|oga|opus|wav|flac|webm)$/i;
	function base(n) { return String(n || "").replace(/\.[a-z0-9]{1,5}$/i, "").replace(/_+/g, " ").trim(); }
	function text(file, say) {
		var n = file.name || "text.txt";
		if (B.lockedName(n)) return Promise.reject(new Error(B.LOCKED));
		if (/\.(doc|mobi|pages|lit)$/i.test(n)) return Promise.reject(new Error("This kind of file can't be opened here. Save it as EPUB, PDF, DOCX or plain text first."));
		return file.arrayBuffer().then(function (buf) {
			var u = new Uint8Array(buf), kind = /\.epub$/i.test(n) ? "epub" : u[0] === 0x25 && u[1] === 0x50 ? "pdf" : u[0] === 0x50 && u[1] === 0x4b ? (/\.docx$/i.test(n) ? "docx" : "epub") : "text";
			if (kind === "epub") return epub(buf, say); if (kind === "pdf") return pdf(buf, say);
			if (kind === "docx") return lib(MAMMOTH).then(function () { return window.mammoth.convertToHtml({ arrayBuffer: buf }, { convertImage: window.mammoth.images.imgElement(function () { return Promise.resolve({ src: "" }); }) }); }).then(function (r) { return B.chapters(htmlText(html(r.value))); });
			var t = decode(u); if ((t.slice(0, 5000).match(/[\u0000-\u0008]/g) || []).length > 5) throw new Error("This file has no text that can be read."); if (/\.x?html?$/i.test(n) || /^\s*<(!doctype html|html)/i.test(t)) { var d = html(t), b = B.chapters(htmlText(d)); b.title = b.title || d.title; return b; }
			if (/\.rtf$/i.test(n) || /^\{\\rtf/.test(t)) throw new Error("Open this RTF file in mes.fm/text first, then use its Audiobook button.");
			return B.chapters(/^#{1,3} /m.test(t) ? t : B.unwrap(B.stripGutenberg(t)));
		}).then(function (b) { if (!b.chapters.length) throw new Error("There is no text in this file."); b.kind = "text"; b.title = b.title || base(n); b.lang = b.lang || B.lang(b.chapters[Math.min(1, b.chapters.length - 1)].text); return b; });
	}
	function dur(blob) { return new Promise(function (res) { var a = new Audio(), u = URL.createObjectURL(blob); function end(v) { URL.revokeObjectURL(u); a.removeAttribute("src"); res(v); } a.preload = "metadata"; a.onloadedmetadata = function () { end(isFinite(a.duration) ? a.duration : 0); }; a.onerror = function () { end(-1); }; setTimeout(function () { end(0); }, 15000); a.src = u; }); }
	/* own audio files -> one audio book; every file is a chapter, or the chapters written inside one long file are used */
	function audio(files, say) {
		files = files.slice().sort(function (a, b) { return B.natural(a.name, b.name); }); var bad = files.filter(function (f) { return B.lockedName(f.name); }); if (bad.length) return Promise.reject(new Error(B.LOCKED));
		var bk = { kind: "audio", title: "", author: "", chapters: [], blobs: [] }, p = Promise.resolve();
		files.forEach(function (f, i) {
			p = p.then(function () { say("Reading " + f.name + "…"); return moov(f); }).then(function (m) {
				if (m.locked) throw new Error(B.LOCKED);
				return dur(f).then(function (d) {
					if (d < 0) throw new Error("“" + f.name + "” can't be played by this browser. MP3 and M4A always work: change it with mes.fm/convert-audio.");
					d = d || m.dur || 0; bk.title = bk.title || m.album || (files.length === 1 && m.title) || ""; bk.author = bk.author || m.artist || ""; bk.blobs.push(f);
					var ch = (m.chapters || []).filter(function (c) { return !d || c.from < d - 0.5; });
					if (ch.length > 1) ch.forEach(function (c, k) { var to = ch[k + 1] ? ch[k + 1].from : d; bk.chapters.push({ title: B.nice(c.title || "Chapter " + (k + 1)), dur: to - c.from, file: i, from: c.from, to: to }); });
					else bk.chapters.push({ title: (files.length > 1 && m.title) || base(f.name), dur: d, file: i, from: 0, to: d });
				});
			});
		});
		return p.then(function () { bk.title = bk.title || base(files[0].name).replace(/[\s\-_]*(ch(apter)?|part|track)?[\s\-_]*\d+$/i, "") || "Audiobook"; return bk; });
	}
	function moov(f) {   // the part of the file with names and chapters: ID3 at the start of an MP3, "moov" anywhere in an MP4
		return f.slice(0, 16).arrayBuffer().then(function (a) {
			var h = new Uint8Array(a), dv = new DataView(a); if (h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33) { var n = 10 + ((h[6] << 21) | (h[7] << 14) | (h[8] << 7) | h[9]); return f.slice(0, Math.min(n, 20e6)).arrayBuffer().then(function (x) { return B.id3(new Uint8Array(x)); }); }
			if (a.byteLength < 16 || String.fromCharCode(h[4], h[5], h[6], h[7]) !== "ftyp") return {};
			return (function next(o, k) { if (o + 16 > f.size || k > 60) return {}; return f.slice(o, o + 16).arrayBuffer().then(function (x) { var d = new DataView(x), s = d.getUint32(0), t = String.fromCharCode(d.getUint8(4), d.getUint8(5), d.getUint8(6), d.getUint8(7)); if (s === 1) s = d.getUint32(8) * 4294967296 + d.getUint32(12); if (s < 8) return {}; if (t === "moov") return f.slice(o, o + Math.min(s, 60e6)).arrayBuffer().then(function (y) { return B.mp4(new Uint8Array(y)); }); return next(o + s, k + 1); }); })(dv.getUint32(0), 0);
		});
	}
	/* free audiobooks read by volunteers (LibriVox), kept at the Internet Archive */
	var IA = "https://archive.org/";
	function search(q) {
		q = q.replace(/[^\wÀ-ỹ' -]/g, " ").trim(); var u = IA + "advancedsearch.php?q=" + encodeURIComponent("collection:librivoxaudio" + (q ? " AND (title:(" + q + ") OR creator:(" + q + "))" : "")) + ["identifier", "title", "creator", "runtime"].map(function (f) { return "&fl%5B%5D=" + f; }).join("") + "&sort%5B%5D=downloads+desc&rows=24&output=json";
		return fetch(u, { credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) { if (!r.ok) throw new Error("The Internet Archive did not answer (" + r.status + ")."); return r.json(); }).then(function (j) { return j.response.docs; });
	}
	function librivox(d) {
		return fetch(IA + "metadata/" + encodeURIComponent(d.identifier), { credentials: "omit", referrerPolicy: "no-referrer" }).then(function (r) { return r.json(); }).then(function (j) {
			var secs = function (x) { x = String(x || ""); return /:/.test(x) ? x.split(":").reduce(function (a, b) { return a * 60 + +b; }, 0) : +x || 0; }, m = (j.files || []).filter(function (f) { return /\.mp3$/i.test(f.name); }), q = m.filter(function (f) { return /64kb/i.test(f.name) || /64kbps/i.test(f.format); }); if (!q.length) q = m.filter(function (f) { return /128/.test(f.format); }); if (!q.length) q = m;
			q.sort(function (a, b) { return B.natural(a.name, b.name); }); if (!q.length) throw new Error("No sound files were found for this book.");
			return { kind: "audio", id: "lv-" + d.identifier, title: String(d.title).replace(/ \(version \d+.*\)$/i, ""), author: [].concat(d.creator || "").join(", "), from: "LibriVox", page: IA + "details/" + d.identifier, cover: IA + "services/img/" + d.identifier, chapters: q.map(function (f, i) { return { title: String(f.title || "Part " + (i + 1)).replace(/^\d+ - /, ""), dur: secs(f.length), src: IA + "download/" + d.identifier + "/" + encodeURIComponent(f.name), from: 0, to: 0 }; }) };
		});
	}
	window.ABImport = { lib: lib, JSZIP: JSZIP, text: text, audio: audio, isAudio: function (f) { return AUD.test(f.name || "") || /^audio\//.test(f.type || "") || /\.(aax|aaxc|aa)$/i.test(f.name || ""); }, search: search, librivox: librivox, htmlText: htmlText };
})();

/* MES Audiobook: the player. window.ABPlay = create({audio, on(place), state(name), note(text), end()})
 * One place {c, o} in the book, four ways to say it: an audio file, a kept recording / made chapter, a voice made here piece by piece
 * (Kokoro or the reader's own voice through /main_js/narrate.js), or the voice of the device (speechSynthesis).
 * run = a number that changes with every start / stop / jump: an answer that comes back for an older run is thrown away. */
(function () {
	"use strict";
	var B = window.MESBook, S = window.ABStore, syn = window.speechSynthesis;
	function create(cb) {
		var a = cb.audio, bk = null, pos = { c: 0, o: 0 }, V = "", back = "", rate = 1, run = 0, on = false, ps = [], psc = -1, url = "", keep = [], P = {}, queue = {}, cur = null, tr = null, vol = 1, made = { n: 0, w: 0, s: 0, at: 0 };
		function pieces() { if (psc !== pos.c) { ps = bk.kind === "audio" ? [] : B.pieces(bk.chapters[pos.c].text); psc = pos.c; } return ps; }
		function say(s, x) { cb.state(s, x); }
		function place(o, len) { pos.o = o; cb.on({ c: pos.c, o: o, n: len || 0 }); }
		function setSrc(blobOrUrl) { if (url) { URL.revokeObjectURL(url); url = ""; } if (typeof blobOrUrl === "string") a.src = blobOrUrl; else { url = URL.createObjectURL(blobOrUrl); a.src = url; } a.playbackRate = a.defaultPlaybackRate = rate; a.preservesPitch = true; a.volume = vol; }
		function quiet() { run++; queue = {}; cur = null; try { a.pause(); } catch (e) { /* nothing */ } if (syn) syn.cancel(); a.onended = a.ontimeupdate = a.onerror = a.onplaying = a.onwaiting = null; }
		function fail(e) { on = false; quiet(); say("stop"); cb.note((e && e.message) || "That did not work.", true); }
		function go(r) { return r === run && on; }
		function start() { var p = a.play(); if (p && p.catch) p.catch(function (e) { if (e && e.name === "AbortError") return; if (e && e.name === "NotAllowedError") { on = false; say("stop"); cb.note("Press play once more to start the sound."); } }); }
		function nextChapter(r) { if (!go(r)) return; if (cb.chapterEnd && cb.chapterEnd(pos.c)) { on = false; quiet(); say("stop"); return; } if (pos.c >= bk.chapters.length - 1) { on = false; quiet(); say("stop"); cb.end(); return; } pos = { c: pos.c + 1, o: 0 }; place(0); step(run); }

		/* what can say this place? */
		function step(r) {
			if (!go(r)) return;
			if (bk.kind === "audio") return file(r);
			var l = pieces(); if (!l.length || pos.o >= l[l.length - 1].b) return nextChapter(r);
			var v = V; return S.get("tracks", S.tkey(bk.id, pos.c, v)).then(function (t) {
				if (!go(r)) return; tr = t || null; var i = B.segAt(tr, Math.max(pos.o, l[B.pieceAt(l, pos.o)].a)); if (i >= 0) return seg(r, tr.segs[i], v);
				if (v === "rec") { v = back; if (!v || v === "rec") return fail(new Error("Nothing is recorded here yet. Open Record to read this part, or choose another voice.")); cb.note("Not recorded from here on: the other voice reads on."); }
				return /^(ai|own):/.test(v) ? live(r, v) : device(r, v);
			}).catch(function (e) { if (go(r)) fail(e); });
		}
		/* an audio book's own file */
		function file(r) {
			var ch = bk.chapters[pos.c], from = ch.from || 0; say("load");
			(ch.src ? Promise.resolve(ch.src) : S.get("blobs", bk.id + "|file|" + ch.file)).then(function (b) {
				if (!go(r)) return; if (!b) throw new Error("The sound of this book is not in this browser. Open its files again: the place and the bookmarks are kept.");
				var want = pos.o, there = false, last = cur && cur.src === (ch.src || ch.file) ? cur : null; if (!last) setSrc(b); cur = { src: ch.src || ch.file };
				var seek = function () { try { a.currentTime = from + want; there = true; } catch (e) { /* later */ } }; if (a.readyState > 0) seek(); else a.onloadedmetadata = function () { a.onloadedmetadata = null; if (!ch.dur && isFinite(a.duration)) { ch.dur = a.duration; ch.to = a.duration; } seek(); };
				a.ontimeupdate = function () { if (!go(r) || !there || a.seeking) return; var t = a.currentTime - from; if (ch.to && ch.to - from > 1 && a.currentTime >= ch.to - 0.05 && !(bk.chapters[pos.c + 1] === undefined)) { pos.o = ch.dur; return nextChapter(r); } place(Math.max(0, t)); };
				a.onended = function () { nextChapter(r); }; a.onplaying = function () { if (go(r)) say("play"); }; a.onwaiting = function () { if (go(r)) say("load"); }; a.onerror = function () { if (go(r)) fail(new Error("This sound file could not be played. Is there a connection?")); }; start();
			}).catch(fail);
		}
		/* a recording, or a chapter that was made before */
		function seg(r, s, v) {
			say("load"); return S.get("blobs", s.blob).then(function (b) {
				if (!go(r)) return; if (!b) throw new Error("This recording is missing."); setSrc(b); var end = s.cut || s.dur, want = pos.o, there = false; // want: the time of the old place may still be reported before the jump is done
				a.onloadedmetadata = function () { a.onloadedmetadata = null; var t = B.timeAt(s, want); if (t > 0.05) a.currentTime = t; there = true; };
				var last = -1; function tick() { if (!go(r) || !there || a.seeking) return; if (s.cut && a.currentTime >= end - 0.03) return done(); var o = B.markAt(s, a.currentTime); if (o !== last) { last = o; var l = pieces(), i = B.pieceAt(l, o); place(Math.max(o, s.from), l[i] ? l[i].b - o : 0); } }
				function done() { if (!go(r)) return; a.pause(); a.ontimeupdate = a.onended = null; pos.o = s.to; step(r); }
				a.ontimeupdate = tick; a.onended = done; a.onplaying = function () { if (go(r)) say("play"); }; a.onerror = function () { fail(new Error("This recording could not be played.")); }; start();
			});
		}
		/* piece by piece with a voice made in this browser; the next pieces are made while one plays */
		function make(c, i, v, l) {
			var k = c + "|" + i + "|" + v; if (queue[k]) return queue[k]; var asked = Date.now(), N = window.MESNarrate, t = B.spoken(bk.chapters[c].text.slice(l[i].a, l[i].b)); if (!t) t = "…";
			var t0 = 0; return queue[k] = N.speakOne(t, opts(v)).then(function (f) { var now = Date.now(); t0 = Math.max(made.at, asked); made.at = now; made.w += now - t0; made.s += f.length / N.SR * 1000 / rate; if (++made.n === 5 && made.w > made.s * 0.95 && cb.slow) cb.slow(v); return new Blob([N.wav(N.join([{ audio: f, gap: B.gap(l, i) }], N.SR), N.SR)], { type: "audio/wav" }); });
		}
		function opts(v) { return { engine: v.slice(0, 4) === "own:" ? "clone" : "kokoro", voice: v.replace(/^\w+:/, ""), speed: 1 }; }
		function ready(v) { var N = window.MESNarrate, e = opts(v).engine; if (!N) return Promise.reject(new Error("The natural voices could not be loaded.")); return N.isLoaded(e) ? Promise.resolve() : N.loadWithBar(e, { gpu: e === "kokoro" && !!(cb.gpu && cb.gpu()), label: e === "clone" ? "Getting your own voice ready" : "Getting the natural voice ready", onText: function (t) { say("load", t); } }); }
		function live(r, v) {
			say("load"); return ready(v).then(function () {
				var c = pos.c, l = pieces();
				(function one(i) {
					if (!go(r)) return; if (i >= l.length) { pos.o = bk.chapters[c].text.length; return nextChapter(r); }
					var w = setTimeout(function () { if (go(r)) say("load", "Making the voice…"); }, 350);
					make(c, i, v, l).then(function (b) {
						clearTimeout(w); if (!go(r)) return; delete queue[c + "|" + (i - 1) + "|" + v]; setSrc(b); place(l[i].a, l[i].b - l[i].a); for (var k = 1; k <= 3 && i + k < l.length; k++) make(c, i + k, v, l).catch(function () { /* asked again later */ });
						a.onplaying = function () { if (go(r)) say("play"); }; a.onended = function () { one(i + 1); }; a.onerror = function () { fail(new Error("The voice could not be played.")); }; start();
					}).catch(function (e) { clearTimeout(w); if (go(r)) fail(e); });
				})(B.pieceAt(l, pos.o));
			});
		}
		/* the voice of the device */
		function device(r, v) {
			if (!syn || !window.SpeechSynthesisUtterance) throw new Error("This browser has no voice of its own. Choose one of the natural voices.");
			var c = pos.c, l = pieces(), name = v.replace(/^dev:/, ""), vo = syn.getVoices().filter(function (x) { return x.voiceURI === name; })[0] || null; if (syn.speaking) syn.cancel();
			(function one(i, from) {
				if (!go(r)) return; if (i >= l.length) { pos.o = bk.chapters[c].text.length; return nextChapter(r); }
				var p = l[i], st = Math.max(p.a, from || 0), raw = bk.chapters[c].text.slice(st, p.b), u = new window.SpeechSynthesisUtterance(raw.replace(/[*_#|]/g, " ").replace(/--/g, "—")), begun = false, over = false;
				if (vo) { u.voice = vo; u.lang = vo.lang; } else if (bk.lang) u.lang = bk.lang; u.rate = Math.max(0.5, Math.min(4, rate)); u.volume = vol;
				place(st, p.b - st); keep = keep.slice(-3).concat(u);
				u.onstart = function () { begun = true; if (go(r)) say("play"); }; u.onboundary = function (e) { if (go(r) && e.name !== "sentence" && e.charIndex >= 0) { var m = /^\S+/.exec(raw.slice(e.charIndex)); place(st + e.charIndex, m ? m[0].length : 0); } };
				u.onend = function () { if (over) return; over = true; if (go(r)) setTimeout(function () { one(i + 1); }, l[i + 1] && l[i + 1].p !== p.p ? 260 / rate : 0); }; u.onerror = function (e) { if (over || !go(r) || /interrupted|canceled/.test(e.error)) return; over = true; fail(new Error("This device's voice stopped (" + e.error + "). Choose another voice.")); };
				syn.speak(u); setTimeout(function () { if (!begun && !over && go(r)) { over = true; syn.cancel(); if (vo && !vo.localService) return fail(new Error("This voice needs a connection. Choose another one.")); over = false; syn.speak(u); setTimeout(function () { if (!begun && go(r)) fail(new Error("This device's voice does not start. Choose another voice.")); }, 5000); } }, 6000);
			})(B.pieceAt(l, pos.o), pos.o);
		}
		P.open = function (b, p) { on = false; quiet(); bk = b; psc = -1; pos = { c: Math.min(p.c || 0, b.chapters.length - 1), o: p.o || 0 }; say("stop"); };
		P.close = function () { on = false; quiet(); if (url) { URL.revokeObjectURL(url); url = ""; } a.removeAttribute("src"); bk = null; };
		P.play = function () { if (!bk || on) return; if (bk.kind === "audio" && cur && a.src) { on = true; run++; var r = run; return file(r); } on = true; quiet(); step(run); };
		P.pause = function () { if (!on) return; on = false; var c = bk.kind === "audio" ? cur : null; quiet(); cur = c; say("stop"); };
		P.go = function (p) { var was = on; on = false; var c = bk.kind === "audio" && bk.chapters[p.c].file === bk.chapters[pos.c].file && bk.chapters[p.c].src === bk.chapters[pos.c].src ? cur : null; quiet(); cur = c; pos = { c: p.c, o: Math.max(0, p.o) }; place(pos.o); if (was) { on = true; if (bk.kind === "audio") file(run); else step(run); } else say("stop"); };
		P.voice = function (v, b) { var was = on; if (was) P.pause(); V = v; back = b; if (was) P.play(); };
		P.rate = function (x) { rate = x; a.playbackRate = a.defaultPlaybackRate = x; if (on && syn && syn.speaking && bk.kind !== "audio") P.go({ c: pos.c, o: pos.o }); };
		P.volume = function (x) { vol = x; a.volume = x; };
		P.pos = function () { return { c: pos.c, o: pos.o }; }; P.playing = function () { return on; }; P.pieces = pieces;
		P.skip = function (n) { if (bk.kind === "audio") { var t = pos.o + n * 15, c = pos.c; if (t < 0 && c > 0) return P.go({ c: c - 1, o: Math.max(0, (bk.chapters[c - 1].dur || 0) + t) }); if (bk.chapters[c].dur && t > bk.chapters[c].dur && bk.chapters[c + 1]) return P.go({ c: c + 1, o: 0 }); return P.go({ c: c, o: Math.max(0, t) }); } var l = pieces(), i = B.pieceAt(l, pos.o); if (n < 0 && pos.o > l[i].a + 25) n++; i += n; if (i < 0) { if (!pos.c) return P.go({ c: 0, o: 0 }); var k = B.pieces(bk.chapters[pos.c - 1].text); return P.go({ c: pos.c - 1, o: k[k.length - 1].a }); } if (i >= l.length) return pos.c < bk.chapters.length - 1 ? P.go({ c: pos.c + 1, o: 0 }) : null; P.go({ c: pos.c, o: l[i].a }); };
		P.ready = ready; P.opts = opts; return P;
	}

	/* a whole chapter as one MP3 (64 kbit/s): said in pieces, encoded in groups; the marks come from the real length of every group */
	function chapter(book, c, v, o) {
		var N = window.MESNarrate, l = B.pieces(book.chapters[c].text), parts = [], marks = [], bytes = 0, grp = [], gm = [], gl = 0, i = 0;
		function flush() { if (!grp.length) return Promise.resolve(); var f = N.join(grp, N.SR), t0 = B.mp3Secs(bytes), m = gm; grp = []; gm = []; gl = 0; return N.encode(f, N.SR, "mp3", B.KBPS).then(function (b) { parts.push(b); bytes += b.size; m.forEach(function (x) { marks.push([t0 + x[0] + 0.03, x[1]]); }); }); }
		return (function one() {
			if (o.stop && o.stop()) return Promise.reject(new Error("Stopped")); if (i >= l.length) return flush().then(function () { return { blob: new Blob(parts, { type: "audio/mpeg" }), dur: B.mp3Secs(bytes), from: 0, to: book.chapters[c].text.length, marks: marks }; });
			return N.speakOne(B.spoken(book.chapters[c].text.slice(l[i].a, l[i].b)) || "…", o.voice).then(function (f) { var g = B.gap(l, i); gm.push([gl, l[i].a]); grp.push({ audio: f, gap: g }); gl += f.length / N.SR + g; i++; o.on(i / l.length); return gl > 25 ? flush() : null; }).then(one);
		})();
	}
	// what was read twice is cut out: cut = [[from, to]] seconds; the marks after it move forward
	function without(m, marks, cut) { var N = window.MESNarrate, p = [], at = 0, gone = 0; if (!cut || !cut.length) return m; cut.forEach(function (q) { p.push({ audio: m.subarray(Math.round(at * N.SR), Math.round(q[0] * N.SR)) }); at = q[1]; }); p.push({ audio: m.subarray(Math.round(at * N.SR)) }); marks.forEach(function (x) { gone = 0; cut.forEach(function (q) { if (q[1] <= x[0] + 0.001) gone += q[1] - q[0]; }); x[0] -= gone; }); return N.join(p, N.SR); }
	/* a recording (any format the browser records) -> the same kind of MP3, cut in groups at the marks */
	function recording(blob, marks, on, cut) {
		var N = window.MESNarrate, AC = window.AudioContext || window.webkitAudioContext, ac = new AC();
		return blob.arrayBuffer().then(function (b) { return ac.decodeAudioData(b); }).then(function (b) {
			ac.close(); var n = b.length, m = new Float32Array(n), k, i; for (k = 0; k < b.numberOfChannels; k++) { var d = b.getChannelData(k); for (i = 0; i < n; i++) m[i] += d[i] / b.numberOfChannels; }
			m = N.peakNormalize(N.resample(m, b.sampleRate, N.SR), 0.89); m = without(m, marks, cut); var cuts = [0]; marks.forEach(function (x) { if (x[0] - cuts[cuts.length - 1] > 25) cuts.push(x[0]); }); cuts.push(m.length / N.SR + 1);
			var parts = [], bytes = 0, out = [], q = 0;
			return (function one() { if (q >= cuts.length - 1) return { blob: new Blob(parts, { type: "audio/mpeg" }), dur: B.mp3Secs(bytes), marks: out }; var f = m.subarray(Math.round(cuts[q] * N.SR), Math.round(cuts[q + 1] * N.SR)), t0 = B.mp3Secs(bytes), c0 = cuts[q], c1 = cuts[q + 1]; q++; if (!f.length) return one(); return N.encode(f, N.SR, "mp3", B.KBPS).then(function (b) { parts.push(b); bytes += b.size; marks.forEach(function (x) { if (x[0] >= c0 && x[0] < c1) out.push([t0 + x[0] - c0, x[1]]); }); on(q / (cuts.length - 1)); return new Promise(function (r) { setTimeout(r, 0); }).then(one); }); })();
		}, function () { ac.close(); throw new Error("The recording could not be read."); });
	}
	window.ABPlay = { create: create, chapter: chapter, recording: recording };
})();

/* MES Audiobook: the page. lib.js = MESBook (pure), store.js = ABStore + ABImport, voice.js = ABPlay. Debug: window.MESAudiobookDebug */
(function () {
	"use strict";
	var B = window.MESBook, S = window.ABStore, I = window.ABImport, KEY = "mes-audiobook:v1", $ = function (id) { return document.getElementById("ab-" + id); }, root = document.getElementById("ab"); if (!root) return;
	var st = { voice: "", back: "", rate: 1, fs: 1, tw: "full", tab: "ch", mic: "" }, N = window.MESNarrate, mock = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /[?&]mock=1/.test(location.search);
	try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) { /* first visit */ }
	function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* full */ } }
	function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
	function on(id, ev, fn) { $(id).addEventListener(ev, fn); }
	var tt = 0; function toast(t, bad, ms) { if ($("view").hidden) return status(t, bad); var e = $("toast"); e.textContent = t; e.className = "ab-toast is-on" + (bad ? " is-bad" : ""); clearTimeout(tt); tt = setTimeout(function () { e.className = "ab-toast"; }, ms || (bad ? 7000 : 3200)); }
	function status(t, bad) { $("status").textContent = t || ""; $("status").classList.toggle("is-bad", !!bad); }
	var SAMPLES = [["alice", "Alice's Adventures in Wonderland", "Lewis Carroll", 142914], ["sherlock", "Sherlock Holmes: Four Adventures", "Arthur Conan Doyle", 190693], ["time-machine", "The Time Machine", "H. G. Wells", 179306], ["aesop", "Aesop's Fables", "Aesop", 30314], ["peter-rabbit", "The Tale of Peter Rabbit", "Beatrix Potter", 5228]];
	var bk = null, P = null, wrapEls = {}, dirtyT = 0, voices = [], own = [], busy = null, sleep = null, rec = null;

	/* ---------- covers and the shelf ---------- */
	function cover(b, badge) { var h = B.hue(b.title), a = h % 360, c = (a + 40 + (h >> 9) % 80) % 360; return '<span class="ab-cov" style="background:linear-gradient(' + (120 + (h >> 5) % 90) + "deg,hsl(" + a + ",52%,34%),hsl(" + c + ',58%,22%))"><b>' + esc(b.title) + "</b><i>" + esc(b.author || "") + "</i>" + (b.cover ? '<img alt="" loading="lazy" src="' + esc(b.cover) + '" onerror="this.remove()">' : "") + (badge ? '<span class="ab-badge">' + badge + "</span>" : "") + "</span>"; }
	function shelf() {
		return S.all("books").catch(function () { return []; }).then(function (l) {
			l.sort(function (a, b) { return (b.seen || 0) - (a.seen || 0); }); $("myh").hidden = !l.length;
			$("shelf").innerHTML = l.map(function (b) { var f = B.share(b, b.pos), left = B.total(b) - B.done(b, b.pos); return '<div class="ab-bk"><button type="button" class="ab-open" data-id="' + esc(b.id) + '">' + cover(b, b.kind === "audio" ? "🎧" : "") + '<span class="ab-meta"><span>' + esc(b.title) + "</span><small>" + (f > 0.995 ? "finished" : f > 0.001 ? Math.max(1, Math.round(f * 100)) + "% · " + B.human(left) + " left" : B.human(B.total(b))) + '</small></span><span class="ab-pr" style="display:block"><i style="width:' + f * 100 + '%"></i></span></button><button type="button" class="ab-del" data-del="' + esc(b.id) + '" aria-label="Delete ' + esc(b.title) + '">✕</button></div>'; }).join("");
			$("samples").innerHTML = SAMPLES.filter(function (x) { return !l.some(function (b) { return b.id === "s-" + x[0]; }); }).map(function (x) { return '<div class="ab-bk"><button type="button" class="ab-open" data-sample="' + x[0] + '">' + cover({ title: x[1], author: x[2] }) + '<span class="ab-meta"><span>' + esc(x[1]) + "</span><small>" + B.human(B.secs(x[3])) + "</small></span></button></div>"; }).join("");
		});
	}
	on("lib", "click", function (e) {
		var b = e.target.closest("[data-id],[data-del],[data-sample],[data-lv]"); if (!b) return; var d = b.dataset;
		if (d.id) S.get("books", d.id).then(openBook);
		if (d.del) S.get("books", d.del).then(function (x) { if (window.confirm("Delete “" + x.title + "” with its bookmarks and recordings from this browser?")) S.wipe(x.id).then(shelf); });
		if (d.sample) sample(d.sample);
		if (d.lv) { var q = found[+d.lv]; status("Opening " + q.title + "…"); S.get("books", "lv-" + q.identifier).then(function (x) { return x || I.librivox(q).then(add); }).then(function (x) { status(""); openBook(x); }).catch(err); }
	});
	function sample(n) { status("Opening the book…"); return S.get("books", "s-" + n).then(function (x) { return x || fetch("/audiobook/books/" + n + ".txt").then(function (r) { if (!r.ok) throw new Error("The book could not be loaded. Is there a connection?"); return r.text(); }).then(function (t) { var b = B.chapters(t); b.id = "s-" + n; b.kind = "text"; b.lang = "en"; return add(b); }); }).then(function (b) { status(""); openBook(b); }).catch(err); }
	function err(e) { status((e && e.message) || "That did not work.", true); }
	function add(b, orig) {
		b.id = b.id || "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); b.pos = b.pos || { c: 0, o: 0 }; b.marks = b.marks || []; b.gone = b.gone || {}; b.made = Date.now(); b.seen = Date.now(); var bl = b.blobs || []; delete b.blobs;
		var p = Promise.resolve(); bl.forEach(function (f, i) { p = p.then(function () { return S.put("blobs", b.id + "|file|" + i, f); }); }); if (orig && orig.size < 60e6) { b.orig = orig.name; p = p.then(function () { return S.put("blobs", b.id + "|orig", orig); }); }
		if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* fine */ }); return p.then(function () { return S.put("books", b.id, b); }).then(function () { return b; });
	}
	function openFiles(files) {
		files = Array.prototype.slice.call(files || []); if (!files.length) return Promise.resolve(); status("Opening " + files[0].name + "…");
		var au = files.filter(I.isAudio), p;
		if (/\.mesbook$/i.test(files[0].name)) p = files[0].arrayBuffer().then(function (b) { return fromFile(new Uint8Array(b)); });
		else if (au.length === files.length) p = I.audio(files, status).then(function (b) { return S.all("books").then(function (l) { var same = l.filter(function (x) { return x.kind === "audio" && x.title === b.title && x.chapters.length === b.chapters.length && !x.chapters[0].src; })[0]; if (same) { b.id = same.id; b.pos = same.pos; b.marks = same.marks; b.gone = same.gone; } return add(b); }); });
		else { var f = files.filter(function (x) { return !I.isAudio(x); })[0]; p = I.text(f, status).then(function (b) { return add(b, f); }); }
		return p.then(function (b) { status(""); openBook(b); if (files.length > 1 && !au.length) toast("Only the first file was opened. One book at a time, please."); return b; }).catch(err);
	}
	on("file", "change", function () { openFiles(this.files); this.value = ""; });
	["dragover", "dragenter"].forEach(function (n) { root.addEventListener(n, function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0) { e.preventDefault(); $("drop").classList.add("is-over"); } }); });
	["dragleave", "drop"].forEach(function (n) { root.addEventListener(n, function (e) { $("drop").classList.remove("is-over"); if (n === "drop" && e.dataTransfer.files.length) { e.preventDefault(); closeBook(); openFiles(e.dataTransfer.files); } }); });
	on("paste", "click", function () { $("pastebox").hidden = !$("pastebox").hidden; $("freebox").hidden = true; if (!$("pastebox").hidden) $("ptext").focus(); }); on("pno", "click", function () { $("pastebox").hidden = true; });
	on("pgo", "click", function () {
		var t = $("ptext").value.trim(), n = $("ptitle").value.trim(), LO = window.MESLinkOpen; if (!t) return status("Paste some text first.", true);
		if (LO && LO.looksLikeLink(t)) { status("Opening the link…"); return LO.get(t, { kind: "text", onStatus: status }).then(function (f) { if (n) { return I.text(f, status).then(function (b) { b.title = n; return add(b, f); }).then(openBook); } return openFiles([f]); }).then(function () { $("ptext").value = ""; $("pastebox").hidden = true; }).catch(err); }
		var b = B.chapters(/^#{1,3} /m.test(t) ? t : B.unwrap(t)); b.kind = "text"; b.title = n || b.title || t.split("\n")[0].slice(0, 60); b.lang = B.lang(t); if (!b.chapters.length) return status("There is no text in that.", true); add(b).then(function (x) { $("ptext").value = $("ptitle").value = ""; $("pastebox").hidden = true; status(""); openBook(x); }).catch(err);
	});
	var found = []; function look(q) { $("found").innerHTML = '<p class="ab-note">Searching…</p>'; I.search(q).then(function (l) { found = l; $("found").innerHTML = l.length ? '<div class="ab-shelf">' + l.map(function (d, i) { return '<div class="ab-bk"><button type="button" class="ab-open" data-lv="' + i + '">' + cover({ title: d.title, author: [].concat(d.creator || "").join(", "), cover: "https://archive.org/services/img/" + encodeURIComponent(d.identifier) }) + '<span class="ab-meta"><span>' + esc(d.title) + "</span><small>" + esc([].concat(d.creator || "").join(", ")) + (d.runtime ? " · " + esc(d.runtime) : "") + "</small></span></button></div>"; }).join("") + "</div>" : '<p class="ab-note">Nothing found. Try fewer words.</p>'; }).catch(function (e) { $("found").innerHTML = '<p class="ab-note">' + esc(e.message || "The Internet Archive can't be reached.") + "</p>"; }); }
	on("free", "click", function () { $("freebox").hidden = !$("freebox").hidden; $("pastebox").hidden = true; if (!$("freebox").hidden && !found.length) look(""); }); on("fno", "click", function () { $("freebox").hidden = true; }); on("fform", "submit", function (e) { e.preventDefault(); look($("fq").value); });

	/* ---------- the open book ---------- */
	function openBook(b) {
		if (!b) return; bk = b; b.seen = Date.now(); if (!b.chapters[b.pos.c]) b.pos = { c: 0, o: 0 }; $("lib").hidden = true; $("view").hidden = false; document.querySelector("#ab .tu-seo").hidden = true;
		$("title").textContent = b.title; $("sub").textContent = [b.author, b.from].filter(Boolean).join(" · "); P.open(b, b.pos); wrapEls = {}; var au = b.kind === "audio"; root.classList.toggle("is-audio", au);
		$("tabs").querySelectorAll("[data-t=vo],[data-t=re]").forEach(function (x) { x.hidden = au; }); $("vchip").hidden = au; $("twl").hidden = au; $("smart").hidden = au; $("recapt").hidden = true; $("ailog").innerHTML = ""; if (au && (st.tab === "vo" || st.tab === "re")) st.tab = "ch"; pickDefault(); tab(st.tab, true);
		text(); chapters(); marks(); spine(); showPlace({ c: b.pos.c, o: b.pos.o, n: 0 }); store(); if (location.search) history.replaceState(null, "", location.pathname); $("view").scrollIntoView({ block: "start" }); window.scrollBy(0, -60);
		media();
	}
	function closeBook() { if (!bk) return; if (rec) stopRec(true); if (vc && !vc.over) vc.cancel(); if (busy) busy.stop = true; P.pause(); keep(true); P.close(); bk = null; $("view").hidden = true; $("lib").hidden = false; document.querySelector("#ab .tu-seo").hidden = false; setSleep(""); shelf(); }
	on("back", "click", function () { if (document.fullscreenElement) document.exitFullscreen(); var c = root.querySelector(".mes-pbtn[aria-pressed=true]"); if (c) c.click(); closeBook(); $("lib").scrollIntoView({ block: "start" }); window.scrollBy(0, -80); });
	function store() { if (bk) return S.put("books", bk.id, bk).catch(function (e) { toast(e.message, true); }); }
	function keep(now) { if (!bk) return; bk.posT = Date.now(); bk.seen = bk.posT; clearTimeout(dirtyT); if (now) store(); else dirtyT = setTimeout(store, 1500); }
	function changed() { keep(true); if (cloud) { bk.dirty = true; cloud.changed(bk); } }

	/* ---------- text with the words that are being read ---------- */
	var shown = -1, els = [], lastQ = null, userScroll = 0;
	function text() {
		var c = bk.pos.c, ch = bk.chapters[c], T = $("text"); shown = c; lastQ = null; T.style.setProperty("--fs", st.fs); els = [];
		if (bk.kind === "audio") { T.innerHTML = '<div class="ab-acov">' + cover(bk) + "<h2>" + esc(ch.title) + '</h2><canvas id="ab-wave" width="840" height="140"></canvas>' + (bk.page ? '<p style="white-space:normal"><a href="' + esc(bk.page) + '" target="_blank" rel="noopener">About this recording</a></p>' : "") + "</div>"; return; }
		var ps = B.pieces(ch.text), h = "<h2>" + esc(ch.title) + "</h2>", p = -1; ps.forEach(function (q, i) { if (q.p !== p) { h += (p < 0 ? "" : "</p>") + "<p>"; p = q.p; } h += '<q data-i="' + i + '">' + esc(ch.text.slice(q.a, q.b)) + "</q> "; }); T.innerHTML = h + "</p>"; els = T.querySelectorAll("q"); T.scrollTop = T.scrollLeft = 0; bmText(); lay();
	}
	/* how wide the lines are: "full" (to the edges), "comfy" (a middle column) or "two" (two pages side by side that turn; the letters run
	   on in columns to the right, one screen = two of them). Too narrow for two pages: full */
	var two = false, pages = 0;
	function lay() {
		var T = $("text"); if (!bk || !T.clientWidth) return; var book = bk.kind !== "audio"; two = st.tw === "two" && book && T.offsetWidth >= 40 * 19 * Math.min(1.5, Math.max(0.9, st.fs));
		T.classList.toggle("is-two", two); T.classList.toggle("is-comfy", st.tw === "comfy" && book); T.classList.remove("is-odd"); $("pg").hidden = !two; $("tw").value = st.tw;
		if (!two) return; T.scrollTop = 0; var half = T.getBoundingClientRect().width / 2; pages = Math.max(1, Math.round(T.scrollWidth / half)); T.classList.toggle("is-odd", pages % 2 === 1); pageText();
	}
	function sheet() { return $("text").getBoundingClientRect().width || 1; }
	function pageText() { var n = Math.round($("text").scrollLeft / sheet()) * 2 + 1; $("pgt").textContent = (n < pages ? n + "–" + (n + 1) : n) + " of " + pages; $("pgp").disabled = n <= 1; $("pgn").disabled = n + 1 >= pages; }
	function turnTo(n) { var T = $("text"), max = Math.ceil(pages / 2) - 1; T.scrollLeft = Math.max(0, Math.min(max, n)) * sheet(); pageText(); }
	function turn(d) { userScroll = Date.now(); turnTo(Math.round($("text").scrollLeft / sheet()) + d); }
	function follow(el) {   // the page with the words that are being read
		var r = el.getClientRects()[0]; if (r) turnTo(Math.floor((r.left + 2 - $("text").getBoundingClientRect().left + $("text").scrollLeft) / sheet()));
	}
	on("tw", "change", function () { st.tw = this.value; save(); again(); if (st.tw === "two" && !two) toast("There is not enough room for two pages here. Make the window wider or the letters smaller."); });
	function again() { if (!bk) return; lay(); userScroll = 0; lastQ = null; showPlace({ c: bk.pos.c, o: bk.pos.o, n: 0 }); }
	on("pgp", "click", function () { turn(-1); }); on("pgn", "click", function () { turn(1); });
	(function () {
		var T = $("text"), at = 0, x0 = null, y0 = 0, w = 0, tm = 0;
		T.addEventListener("wheel", function (e) { if (!two || e.ctrlKey) return; e.preventDefault(); var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; if (Math.abs(d) < 6 || Date.now() - at < 260) return; at = Date.now(); turn(d > 0 ? 1 : -1); }, { passive: false });
		T.addEventListener("touchstart", function (e) { x0 = two && e.touches.length === 1 ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
		T.addEventListener("touchend", function (e) { if (x0 == null) return; var t = e.changedTouches[0], d = t.clientX - x0; x0 = null; if (Math.abs(d) > 50 && Math.abs(d) > Math.abs(t.clientY - y0) * 1.5) turn(d < 0 ? 1 : -1); });
		T.addEventListener("scroll", function () { if (!two) return; clearTimeout(tm); tm = setTimeout(function () { if (two && Math.abs(T.scrollLeft / sheet() - Math.round(T.scrollLeft / sheet())) > 0.003) turnTo(Math.round(T.scrollLeft / sheet())); }, 160); });   // marking text to the edge moves it: back to a whole page
		if (window.ResizeObserver) new ResizeObserver(function () { var n = T.offsetWidth + "x" + T.offsetHeight; if (n === w) return; w = n; if (bk && T.offsetWidth) again(); }).observe(T);
	})();
	function bmText() { if (!bk || bk.kind === "audio" || shown < 0) return; var ps = B.pieces(bk.chapters[shown].text); els.forEach(function (e) { e.classList.remove("is-bm"); }); bk.marks.forEach(function (m) { if (m.c === shown) { var e = els[B.pieceAt(ps, m.o)]; if (e) e.classList.add("is-bm"); } }); }
	function showPlace(pl) {
		if (!bk) return; var nc = pl.c !== shown; bk.pos = { c: pl.c, o: pl.o }; if (nc) { text(); chapters(); spine(); media(); }
		var ch = bk.chapters[pl.c], len = B.len(bk, pl.c), at = bk.kind === "audio" ? pl.o : B.secs(pl.o); if (!seeking) $("seek").value = len ? Math.round(at / len * 1000) : 0; $("now").textContent = B.clock(at / st.rate); $("left").textContent = "−" + B.clock((len - at) / st.rate); spineNow();
		if (bk.kind === "audio") return; var ps = P.pieces(), i = B.pieceAt(ps, pl.o), q = els[i]; if (!q) return;
		if (q !== lastQ) { if (lastQ) { lastQ.classList.remove("is-on"); if (lastQ.querySelector("mark")) lastQ.textContent = lastQ.textContent; } lastQ = q; q.classList.add("is-on"); if (!two && (Date.now() - userScroll > 6000 || !P.playing())) { var T = $("text"), y = q.offsetTop - T.offsetTop - T.clientHeight * 0.32; if (q.offsetParent !== T) y = q.getBoundingClientRect().top - T.getBoundingClientRect().top + T.scrollTop - T.clientHeight * 0.32; T.scrollTo({ top: Math.max(0, y), behavior: P.playing() ? "smooth" : "auto" }); } }
		if (pl.n && pl.n < ps[i].b - ps[i].a) { var a = Math.max(0, pl.o - ps[i].a), t = ch.text.slice(ps[i].a, ps[i].b); q.innerHTML = esc(t.slice(0, a)) + "<mark>" + esc(t.slice(a, a + pl.n)) + "</mark>" + esc(t.slice(a + pl.n)); }
		if (two && (Date.now() - userScroll > 6000 || !P.playing())) follow(q.querySelector("mark") || q);
	}
	["wheel", "touchmove"].forEach(function (n) { $("text").addEventListener(n, function () { userScroll = Date.now(); }, { passive: true }); });
	on("text", "click", function (e) { var q = e.target.closest("q"); if (!q || (window.getSelection && !window.getSelection().isCollapsed)) return; userScroll = 0; P.go({ c: shown, o: P.pieces()[+q.dataset.i].a }); keep(); });

	/* the whole book as one strip: a segment for every chapter, flags for the bookmarks */
	function spine() { var t = B.total(bk) || 1, many = bk.chapters.length > 60, h = bk.chapters.map(function (c, i) { return '<u style="flex:' + Math.max(0.2, B.len(bk, i) / t * 100) + ' 1 0" title="' + esc(c.title) + '" class="' + (recs[i] ? "is-rec" : "") + '"><i></i></u>'; }).join(""); $("spine").style.gap = many ? "1px" : ""; $("spine").innerHTML = h + bk.marks.map(function (m) { return '<s class="' + (m.kind === "me" ? "" : "is-smart") + '" style="left:' + B.share(bk, m) * 100 + '%"></s>'; }).join(""); spineNow(); }
	function spineNow() { var u = $("spine").getElementsByTagName("u"); for (var i = 0; i < u.length; i++) { var f = i < bk.pos.c ? 1 : i > bk.pos.c ? 0 : (bk.kind === "audio" ? bk.pos.o : B.secs(bk.pos.o)) / (B.len(bk, i) || 1); u[i].firstChild.style.width = Math.min(1, f) * 100 + "%"; } $("spine").setAttribute("aria-valuenow", Math.round(B.share(bk, bk.pos) * 100)); }
	function spineGo(e) { var r = $("spine").getBoundingClientRect(); return B.placeAt(bk, (e.clientX - r.left) / r.width); }
	on("spine", "click", function (e) { var p = spineGo(e); if (bk.kind !== "audio") { var ps = B.pieces(bk.chapters[p.c].text); p.o = ps.length ? ps[B.pieceAt(ps, p.o)].a : 0; } userScroll = 0; P.go(p); keep(); }); on("spine", "pointermove", function (e) { var p = spineGo(e); $("spine").title = bk.chapters[p.c].title; }); on("spine", "keydown", function (e) { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); P.go(B.placeAt(bk, B.share(bk, bk.pos) + (e.key === "ArrowLeft" ? -0.02 : 0.02))); } });
	var seeking = false; on("seek", "input", function () { seeking = true; }); on("seek", "change", function () { seeking = false; var f = this.value / 1000, c = bk.pos.c, o = bk.kind === "audio" ? f * B.len(bk, c) : Math.round(f * bk.chapters[c].text.length); if (bk.kind !== "audio") { var ps = P.pieces(); o = ps[B.pieceAt(ps, o)].a; } userScroll = 0; P.go({ c: c, o: o }); keep(); });
	function chapters() { $("p-ch").innerHTML = (bk.chapters.length > 9 ? '<input type="search" class="ab-in" id="ab-cq" placeholder="Search chapters" aria-label="Search chapters">' : "") + bk.chapters.map(function (c, i) { return '<button type="button" class="ab-c' + (i === bk.pos.c ? " is-on" : i < bk.pos.c ? " is-done" : "") + '" data-c="' + i + '"><span>' + (recs[i] ? "🎙 " : "") + esc(c.title) + "</span><small>" + (B.len(bk, i) ? B.clock(B.len(bk, i) / st.rate) : "") + "</small></button>"; }).join(""); var n = $("p-ch").querySelector(".is-on"), p = $("p-ch"); if (n && p.offsetParent) p.scrollTop = n.offsetTop - p.offsetTop - p.clientHeight / 3; }
	on("p-ch", "click", function (e) { var b = e.target.closest("[data-c]"); if (b) { userScroll = 0; P.go({ c: +b.dataset.c, o: 0 }); keep(); side(false); } }); on("p-ch", "input", function (e) { var q = e.target.value.toLowerCase(); $("p-ch").querySelectorAll(".ab-c").forEach(function (b) { b.hidden = q && b.textContent.toLowerCase().indexOf(q) < 0; }); });

	/* ---------- panel ---------- */
	function side(o) { $("side").classList.toggle("is-open", o); }
	function tab(t, quiet) { st.tab = t; save(); $("tabs").querySelectorAll("[data-t]").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.t === t)); }); ["ch", "vo", "bm", "re", "sa"].forEach(function (x) { $("p-" + x).hidden = x !== t; }); if (!quiet) { if (t === "ch") chapters(); if (t === "vo") voiceList(); if (t === "re") recPane(); if (t === "sa") savePane(); } else if (bk) { if (t === "vo") voiceList(); if (t === "re") recPane(); if (t === "sa") savePane(); } }
	on("tabs", "click", function (e) { var b = e.target.closest("[data-t]"); if (!b) return; var same = b.dataset.t === st.tab && $("side").classList.contains("is-open"); tab(b.dataset.t); side(!same); });

	/* ---------- voices ---------- */
	function dot(name) { return '<span class="ab-dot" style="background:hsl(' + B.hue(name) % 360 + ',48%,38%)">' + esc(name.slice(0, 1).toUpperCase()) + "</span>"; }
	function devs() { try { return (window.speechSynthesis ? window.speechSynthesis.getVoices() : []).slice(); } catch (e) { return []; } }
	function vname(v) { if (v === "rec") return "My recording"; var k = v.replace(/^\w+:/, ""); if (/^ai:/.test(v)) { var x = N && N.VOICES.filter(function (q) { return q[0] === k; })[0]; return x ? x[1] : k; } if (/^own:/.test(v)) { var o = own.filter(function (q) { return q.id === k; })[0]; return o ? o.name : "My voice"; } var d = voices.filter(function (q) { return q.voiceURI === k; })[0]; return d ? d.name.replace(/\s*\(.*\)$/, "") : "This device"; }
	function best() { var l = bk.lang || (navigator.language || "en").slice(0, 2), m = voices.filter(function (v) { return v.lang.slice(0, 2).toLowerCase() === l && !/eloquence|novelty|albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|ralph|kathy|grandma|grandpa|rocko|shelley|sandy|flo|eddy|reed/i.test(v.name + v.voiceURI); }); m.sort(function (a, b) { var s = function (v) { return (/premium|enhanced|natural|neural/i.test(v.name) ? 4 : 0) + (/google|samantha|daniel|karen/i.test(v.name) ? 2 : 0) + (v.default ? 1 : 0) + (v.localService ? 0.5 : 0); }; return s(b) - s(a); }); return m[0] ? "dev:" + m[0].voiceURI : ""; }
	function fits(v) { var d = /^dev:/.test(v) && voices.filter(function (q) { return "dev:" + q.voiceURI === v; })[0]; return /^dev:/.test(v) ? !!d && (!bk.lang || d.lang.slice(0, 2).toLowerCase() === bk.lang) : (!bk.lang || bk.lang === "en") && (!/^own:/.test(v) || own === null || !ownRead || own.some(function (o) { return "own:" + o.id === v; })); }
	function pickDefault() { var v = bk.voice || st.voice; if (v !== "rec" && (!v || !fits(v))) v = best() || (bk.lang && bk.lang !== "en" ? "" : "ai:af_heart"); setVoice(v, true); }
	function setVoice(v, quiet) { if (!v && !quiet) return; bk.voice = v; if (v && v !== "rec") { st.voice = v; st.back = v; } save(); P.voice(v, v === "rec" ? (fits(st.back) && st.back) || best() || "ai:af_heart" : ""); $("vchip").innerHTML = v ? dot(vname(v)) + " <span>" + esc(vname(v)) + "</span>" : "🗣 Choose a voice"; if (!quiet) { voiceList(); keep(); } }
	function row(v, name, sub, extra) { return '<div class="ab-v' + (bk.voice === v ? " is-on" : "") + '"><button type="button" class="ab-vb" data-v="' + esc(v) + '" aria-pressed="' + (bk.voice === v) + '">' + dot(name) + '<span class="ab-vt">' + esc(name) + "<small>" + esc(sub) + "</small></span></button>" + (extra || "") + '<button type="button" class="ab-b ab-b--sm" data-hear="' + esc(v) + '" aria-label="Hear ' + esc(name) + '">▶</button></div>'; }
	function voiceList() {
		if (!bk || bk.kind === "audio") return; var q = $("vq").value.trim().toLowerCase(), hit = function (s) { return !q || s.toLowerCase().indexOf(q) >= 0; }, h = "", lang = bk.lang || "en", en = lang === "en", names = null; try { names = new Intl.DisplayNames(["en"], { type: "language" }); } catch (e) { /* old */ }
		if (hit("my recording") && Object.keys(recs).length) h += "<h3>You</h3>" + row("rec", "My recording", Object.keys(recs).length + " of " + bk.chapters.length + " chapters started");
		var ow = own.filter(function (o) { return hit(o.name + " my own voice"); }); h += "<h3>My own voice, copied</h3>" + ow.map(function (o) { return row("own:" + o.id, o.name, "made from your sample" + (en ? "" : " · English only"), '<button type="button" class="ab-b ab-b--sm" data-odel="' + esc(o.id) + '" aria-label="Delete ' + esc(o.name) + '">✕</button>'); }).join("") + (q ? "" : '<button type="button" class="ab-b" id="ab-vnew">＋ Add my voice</button><div id="ab-vbox"></div>');
		var nat = (N ? N.VOICES : []).filter(function (v) { return hit(v[1] + " " + v[2] + " natural"); }); if (nat.length) h += "<h3>Natural voices <small>(English" + (N.isLoaded("kokoro") ? "" : ", first time " + (useGpu() ? "330" : "92") + " MB") + ")</small></h3>" + (gpuOk && !q ? '<label class="ab-tick"><input type="checkbox" id="ab-gpu"' + (useGpu() ? " checked" : "") + "><span>Use the graphics chip: much faster, bigger download</span></label>" : "") + nat.map(function (v) { return row("ai:" + v[0], v[1], v[2]); }).join("");
		var dv = voices.filter(function (v) { return hit(v.name + " " + v.lang + " " + (names ? names.of(v.lang.slice(0, 2)) : "")); }).sort(function (a, b) { var x = a.lang.slice(0, 2) === lang ? 0 : 1, y = b.lang.slice(0, 2) === lang ? 0 : 1; return x - y || a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name); }), all = dv.length; if (!q && !allV) dv = dv.filter(function (v) { return v.lang.slice(0, 2).toLowerCase() === lang; }).slice(0, 30);
		if (all) h += "<h3>This device's voices</h3>" + dv.map(function (v) { var nm = ""; try { nm = names.of(v.lang.replace("_", "-")); } catch (e) { nm = v.lang; } return row("dev:" + v.voiceURI, v.name, nm + (v.localService ? "" : " · needs a connection")); }).join("") + (dv.length < all ? '<button type="button" class="ab-b" id="ab-vall">Show all ' + all + "</button>" : "");
		$("vlist").innerHTML = h || '<p class="ab-note">No voice with that name.</p>';
	}
	/* the natural voices run about 9 times faster on a graphics chip, but that model is bigger: on for computers that have one, off for phones */
	var gpuOk = false; if (navigator.gpu) navigator.gpu.requestAdapter().then(function (g) { gpuOk = !!g; if (bk && st.tab === "vo") voiceList(); }, function () { /* none */ });
	function useGpu() { return gpuOk && (st.gpu == null ? !/Android|iPhone|iPad|Mobile/.test(navigator.userAgent) : st.gpu); }
	on("vlist", "change", function (e) { if (e.target.id === "ab-gpu") { st.gpu = e.target.checked; save(); if (N.isLoaded("kokoro")) toast("Reload the page to switch."); else voiceList(); } });
	var ownRead = false, allV = false, hear = null;
	on("vq", "input", voiceList); on("vchip", "click", function () { bare(false); tab("vo"); side(true); var n = $("vlist").querySelector(".is-on"); if (n) n.scrollIntoView({ block: "center" }); });
	on("vlist", "click", function (e) {
		var b = e.target.closest("button"); if (!b) return; if (b.id === "ab-vall") { allV = true; return voiceList(); } if (b.id === "ab-vnew") return ownBox();
		if (b.dataset.v) { if (/^own:/.test(b.dataset.v) && !isOwn(b.dataset.v.slice(4))) return ownAsk(b.dataset.v.slice(4)); setVoice(b.dataset.v); if (!fits(b.dataset.v) && b.dataset.v !== "rec") toast("This voice speaks another language than the book."); }
		if (b.dataset.odel && window.confirm("Delete this voice from this browser? It also goes from the Narration page.")) { var od = b.dataset.odel; N.deleteVoice(od).then(function () { return N.listVoices(); }).then(function (l) { own = l; if (st.voice === "own:" + od) st.voice = st.back = ""; if (bk.voice === "own:" + od) { bk.voice = ""; pickDefault(); } voiceList(); }); }
		if (b.dataset.hear) listen(b.dataset.hear, b);
	});
	function listen(v, b) {
		P.pause(); if (hear) { hear(); hear = null; } if (/^own:/.test(v) && !isOwn(v.slice(4))) return ownAsk(v.slice(4)); if (v === "rec") return setVoice("rec");
		var c = bk.chapters[bk.pos.c].text, ps = P.pieces(), t = ps.length ? c.slice(ps[B.pieceAt(ps, bk.pos.o)].a, ps[B.pieceAt(ps, bk.pos.o)].b).slice(0, 160) : "Hello.";
		if (/^dev:/.test(v)) { var u = new window.SpeechSynthesisUtterance(t), d = voices.filter(function (x) { return "dev:" + x.voiceURI === v; })[0]; if (d) { u.voice = d; u.lang = d.lang; } window.speechSynthesis.cancel(); window.speechSynthesis.speak(u); hear = function () { window.speechSynthesis.cancel(); }; return; }
		b.disabled = true; b.textContent = "…"; P.ready(v).then(function () { return N.speakOne(B.spoken(t), P.opts(v)); }).then(function (f) { var a = new Audio(URL.createObjectURL(new Blob([N.wav(f, N.SR)], { type: "audio/wav" }))); a.play(); hear = function () { a.pause(); }; }).catch(function (e) { toast(e.message, true); }).then(function () { b.disabled = false; b.textContent = "▶"; });
	}
	/* copying a voice: only the reader's own, said yes to for every sample */
	function isOwn(id) { return (st.own || []).indexOf(id) >= 0; }
	function ownAsk(id) { $("vbox").innerHTML = '<div class="ab-box"><b>Is this your own voice?</b><label class="ab-tick"><input type="checkbox" id="ab-ock"><span>Yes, “' + esc(vname("own:" + id)) + '” is my own voice, and I want this page to read in a copy of it.</span></label><div class="ab-row"><button type="button" class="ab-b ab-b--go" id="ab-ook">Use it</button></div></div>'; $("vbox").scrollIntoView({ block: "nearest" }); $("ook").onclick = function () { if (!$("ock").checked) return toast("Tick the box first."); st.own = (st.own || []).concat(id); save(); setVoice("own:" + id); }; }
	var vc = null;
	function ownBox() {
		var smp = null, mr = null, tm = 0; if (vc && !vc.over) vc.cancel();
		$("vbox").innerHTML = '<div class="ab-box"><b>Copy my voice</b> Read this aloud for 10 to 20 seconds, in the way you want the book to sound:<blockquote>“It was a quiet evening, and the rain had just stopped. I put the kettle on, sat down by the window and opened the old book. Somewhere in the house a clock was ticking. So, where were we?”</blockquote><select class="ab-in" id="ab-vmic" aria-label="Microphone"></select><div class="ab-row" style="margin-top:8px"><button type="button" class="ab-b ab-b--go" id="ab-vrec">● Record</button><label class="ab-b">Choose a file<input type="file" accept="audio/*" hidden id="ab-vfile"></label></div><div id="ab-vsec" style="margin-top:8px" hidden></div><div id="ab-vst" class="ab-note" role="status"></div><div id="ab-vok" hidden><audio controls id="ab-vau" style="width:100%"></audio><label class="ab-l">Name <input class="ab-in" id="ab-vn" maxlength="40" value="My voice"></label><label class="ab-tick"><input type="checkbox" id="ab-vck"><span><b>This is my own voice</b>, and I want this page to read in a copy of it. I will not use somebody else\'s voice.</span></label><button type="button" class="ab-b ab-b--go" id="ab-vsv">Save my voice</button></div><p class="ab-note">The recording stays in this browser. Reading in your voice needs a one-time download of about 1.5 GB and a computer with a good graphics chip (Chrome, Edge or Brave). English only.</p></div>';
		var mic = micPick($("vmic"));
		function got(blob) { smp = null; $("vok").hidden = true; $("vst").textContent = "Checking…"; N.decodeSample(blob).then(function (s) { var sec = s.length / N.SR; if (sec < 5) throw new Error("That was only " + sec.toFixed(1) + " seconds of speech. Please record 10 to 20."); smp = s; $("vst").textContent = sec.toFixed(1) + " seconds. Listen: is it clear, without noise?"; $("vau").src = URL.createObjectURL(new Blob([N.wav(s, N.SR)], { type: "audio/wav" })); $("vok").hidden = false; }).catch(function (e) { $("vst").textContent = e.message; }); }
		$("vrec").onclick = function () {
			if (mr) { mr.stop().then(function (r) { mr = null; clearInterval(tm); $("vrec").textContent = "● Record again"; if (r && r.pcm.length) got(new Blob([N.wav(r.pcm, r.rate)], { type: "audio/wav" })); }); return; }
			P.pause(); navigator.mediaDevices.getUserMedia({ audio: mic.audio({}) }).then(function (s) { return window.MESSections.mic(s, { max: 25, onMax: function () { if (mr) $("vrec").click(); } }); }).then(function (c) {
				mr = vc = c; window.MESSections.bar($("vsec"), c); $("vrec").textContent = "■ Stop"; $("vok").hidden = true; mic.refresh();
				tm = setInterval(function () { if (!$("vst") || vc !== c || c.over) { clearInterval(tm); if (!c.over) c.cancel(); return; } $("vst").textContent = (c.paused ? "Paused at " : "Recording… ") + c.secs().toFixed(0) + " s"; }, 250);
			}).catch(function () { $("vst").textContent = "The microphone is not allowed or not there."; });
		};
		$("vfile").onchange = function () { if (this.files[0]) got(this.files[0]); };
		$("vsv").onclick = function () { if (!smp) return toast("Record or choose a sample first."); if (!$("vck").checked) return toast("Please confirm that it is your own voice."); N.saveVoice({ name: $("vn").value.trim() || "My voice", samples: smp, sr: N.SR }).then(function (v) { st.own = (st.own || []).concat(v.id); save(); return N.listVoices().then(function (l) { own = l; setVoice("own:" + v.id); toast("Saved. Press play to hear the book in your voice."); }); }).catch(function (e) { toast(e.message, true); }); };
	}
	function micPick(sel) { return window.MESMicPick ? window.MESMicPick.attach(sel, { value: st.mic, onChange: function (id) { st.mic = id; save(); } }) : { audio: function (x) { return Object.keys(x).length ? x : true; }, refresh: function () { /* no picker */ } }; }

	/* ---------- bookmarks ---------- */
	function addMark(note, kind, o) { var m = B.mark(bk.pos.c, o == null ? bk.pos.o : o, note, kind); if (bk.kind !== "audio") { var ps = P.pieces(); if (o == null) m.o = ps[B.pieceAt(ps, m.o)].a; if (bk.marks.some(function (x) { return x.c === m.c && x.o === m.o && x.kind === m.kind; })) return null; } bk.marks = B.sortMarks(bk.marks.concat(m)); return m; }
	function marks() {
		$("bml").innerHTML = bk.marks.length ? bk.marks.map(function (m) { var c = bk.chapters[m.c]; return '<div class="ab-m' + (m.kind === "me" ? "" : " is-smart") + '"><button type="button" class="ab-mg" data-m="' + m.id + '"><small>' + (m.kind === "ai" ? "🤖 " : m.kind === "key" ? "✨ " : "") + esc(c.title) + " · " + B.clock(bk.kind === "audio" ? m.o : B.secs(m.o)) + "</small>" + (m.note ? "<b>" + esc(m.note) + "</b>" : "") + (bk.kind === "audio" ? "" : "<em>" + esc(B.quote(bk, m)) + "</em>") + '</button><div class="ab-row" style="margin-top:5px"><button type="button" class="ab-b ab-b--sm" data-note="' + m.id + '">✎ Note</button><button type="button" class="ab-b ab-b--sm" data-x="' + m.id + '">Delete</button></div></div>'; }).join("") + (bk.marks.some(function (m) { return m.kind !== "me"; }) ? '<div class="ab-row" style="margin-top:10px"><button type="button" class="ab-b ab-b--sm" data-clear="1">Delete all smart bookmarks</button></div>' : "") : '<p class="ab-note">No bookmarks yet. Press 🔖 or the B key while you listen.</p>'; bmText();
	}
	function bmDone(t) { marks(); spine(); changed(); if (t) toast(t); }
	function bookmark() { if (!bk) return; bmDone(addMark("", "me") ? "Bookmark set" : "There is a bookmark here already"); } on("bm", "click", bookmark); on("bmadd", "click", bookmark);
	on("bml", "click", function (e) {
		var b = e.target.closest("button"); if (!b) return; var id = b.dataset.m || b.dataset.note || b.dataset.x, m = bk.marks.filter(function (x) { return x.id === id; })[0];
		if (b.dataset.m) { userScroll = 0; P.go({ c: m.c, o: m.o }); keep(); side(false); }
		if (b.dataset.note) { var t = window.prompt("Note for this bookmark", m.note || ""); if (t == null) return; m.note = t.slice(0, 400); m.e = Date.now(); bmDone(); }
		if (b.dataset.x) { bk.gone[m.id] = 1; bk.marks = bk.marks.filter(function (x) { return x !== m; }); bmDone(); }
		if (b.dataset.clear && window.confirm("Delete all smart bookmarks of this book? Your own ones stay.")) { bk.marks.forEach(function (x) { if (x.kind !== "me") bk.gone[x.id] = 1; }); bk.marks = bk.marks.filter(function (x) { return x.kind === "me"; }); bmDone(); }
	});
	on("key", "click", function () { var n = 0; B.moments(bk.chapters[bk.pos.c].text).forEach(function (m) { if (addMark("", "key", m.o)) n++; }); bmDone(n ? n + " key moments marked" : "This chapter's key moments are marked already"); });
	/* the free daily messages of /ai: one signature a day with the Hive login, limits are kept by the server */
	function ask(q) {
		if (mock) return new Promise(function (r) { setTimeout(function () { var t = bk.chapters[bk.pos.c].text; r(/bookmarks/.test(q) ? B.moments(t, 4).map(function (m, i) { return '"' + t.slice(m.o, m.o + 60).replace(/\s+/g, " ").replace(/"/g, "") + '" = Test moment ' + (i + 1); }).join("\n") : "This is a test answer: a rabbit runs past and somebody follows it."); }, 500); });
		var H = window.MESHive, u = H && H.user(); if (!u) return Promise.reject(new Error("login"));
		var day = new Date().toISOString().slice(0, 10), k = "mes-ai:free:" + u.name + ":sig", c = null; try { c = JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { /* none */ }
		function sig(fresh) { if (!fresh && c && c.day === day && c.sig) return Promise.resolve(c.sig); return H.keychain(1500).then(function (kc) { if (!kc) throw new Error("Hive Keychain is needed for the free AI messages."); return new Promise(function (res, rej) { kc.requestSignBuffer(u.name, "mes.fm/ai free messages for @" + u.name + " on " + day, "Posting", function (r) { if (!r || !r.success || !r.result) return rej(new Error((r && r.message) || "Cancelled")); try { localStorage.setItem(k, JSON.stringify({ day: day, sig: String(r.result) })); } catch (e) { /* full */ } res(String(r.result)); }, null, "MES AI free messages"); }); }); }
		function go(fresh) { return sig(fresh).then(function (s) { return fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "omit", body: JSON.stringify({ op: "free", acct: u.name, day: day, sig: s, model: "qwen", lang: "en", messages: [{ role: "user", content: q }] }) }); }).then(function (r) { if (/ndjson/.test(r.headers.get("content-type") || "")) return r.text().then(function (t) { var o = "", bad = ""; t.split("\n").forEach(function (l) { try { var j = JSON.parse(l); if (j.t === "text") o += j.v; if (j.t === "error") bad = j.msg; } catch (e) { /* a cut line */ } }); if (!o) throw new Error(bad || "The AI gave no answer. Try again later."); return o.replace(/<think>[\s\S]*?<\/think>/g, "").trim(); }); return r.json().then(function (j) { if (j.resign && !fresh) return go(true); throw new Error(j.error || j.msg || "The AI is not available right now."); }, function () { throw new Error("The AI is not available right now."); }); }); }
		return go(false);
	}
	function aiFail(e) { if (e.message !== "login") { $("ailog").innerHTML = '<p class="ab-note">' + esc(e.message) + "</p>"; return; } $("ailog").innerHTML = '<div class="ab-box">Log in with Hive to use your free AI messages. No password is asked here: Hive Keychain confirms it.<div class="ab-row" style="margin-top:8px"><input class="ab-in" id="ab-hu" placeholder="Hive username" aria-label="Hive username" autocapitalize="none" autocomplete="username"><button type="button" class="ab-b ab-b--go" id="ab-hl">Log in</button></div></div>'; $("hl").onclick = function () { window.MESHive.login($("hu").value.trim().toLowerCase().replace(/^@/, "")).then(function () { $("ailog").innerHTML = '<p class="ab-note">Logged in. Press the button once more.</p>'; }).catch(function (x) { toast(x.message || "Login did not work.", true); }); }; }
	function aiRun(b, what, fn) { var c = bk.pos.c, me = bk; b.disabled = true; $("ailog").innerHTML = '<p class="ab-note">Asking the AI…</p>'; ask(B.aiAsk(bk, c, what)).then(function (t) { if (bk !== me) return; $("ailog").innerHTML = ""; fn(t, c); }).catch(aiFail).then(function () { b.disabled = false; }); }
	on("ai", "click", function () { aiRun(this, "marks", function (t, c) { var n = 0, l = B.aiMarks(t, bk.chapters[c].text); l.forEach(function (m) { var k = B.mark(c, m.o, m.note, "ai"); if (!bk.marks.some(function (x) { return x.c === c && x.o === m.o && x.kind === "ai"; })) { bk.marks.push(k); n++; } }); bk.marks = B.sortMarks(bk.marks); bmDone(n ? n + " smart bookmarks set" : ""); if (!l.length) $("ailog").innerHTML = '<p class="ab-note">The AI gave no usable places this time. Try again, or use Key moments.</p>'; }); });
	on("recap", "click", function () { aiRun(this, "recap", function (t) { $("recapt").textContent = t; $("recapt").hidden = false; }); });

	/* ---------- recording yourself ---------- */
	var recs = {};
	function loadRecs() { recs = {}; if (!bk || bk.kind === "audio") return Promise.resolve(); var id = bk.id; return S.keys("tracks", id + "|").then(function (k) { if (!bk || bk.id !== id) return; k.forEach(function (x) { var p = x.slice(id.length + 1).split("|"); if (p[1] === "rec") recs[p[0]] = 1; }); }); }
	function recPane() {
		if (!bk || bk.kind === "audio") return; var c = bk.pos.c, ch = bk.chapters[c];
		S.get("tracks", S.tkey(bk.id, c, "rec")).then(function (t) {
			if (!bk) return; var f = B.recorded(t, ch.text.length), s = (t && t.segs) || [], end = 0; s.forEach(function (x) { if (x.from <= end + 2) end = Math.max(end, x.to); });
			$("p-re").innerHTML = "<b>Read “" + esc(ch.title) + "” yourself</b>" + (rec && rec.saving ? '<p class="ab-note">Saving your recording…</p>' : "") + '<div class="ab-mk"><i style="width:' + f * 100 + '%"></i></div><p class="ab-note">' + (f > 0.99 ? "This chapter is complete." : f ? Math.round(f * 100) + "% recorded." : "Not started yet. About " + B.human(B.secs(ch.text.length)) + ".") + '</p><label class="ab-l">Microphone<select class="ab-in" id="ab-rmic"></select></label><div class="ab-row" style="margin:10px 0"><button type="button" class="ab-b ab-b--go" data-r="go">● ' + (f > 0 && f < 0.99 ? "Go on recording" : "Start recording") + '</button><button type="button" class="ab-b" data-r="here">● From the marked sentence</button></div>' + (s.length ? '<div class="ab-row"><button type="button" class="ab-b ab-b--sm" data-r="play">▶ Listen</button><button type="button" class="ab-b ab-b--sm" data-r="del">Delete all of this chapter</button></div>' + takeList(t, ch) : "") + '<p class="ab-note">The sentence to read is lit up. Press <b>Next</b> (or Space) after each one: that is how the words can light up later when you listen. <b>Pause</b> (P) stops the clock while you cough, drink or answer the door: the pause is not in the recording. Made a mistake? <b>Again</b> (A) reads the sentence once more, <b>Back</b> (←) also the one before. Every stop makes a part of its own that you can hear, read again or delete, and the others stay as they are. Recordings stay in this browser; Save puts them in your book file or MP3.</p>'; $("p-re")._end = end; $("p-re")._mic = micPick($("rmic"));
		});
	}
	// the parts of this chapter in the order of the text. A newer part covers an older one; deleting it brings the older one back
	function takeList(t, ch) {
		var l = B.takes(t).sort(function (a, b) { return a.from - b.from || a.t - b.t; }), heard = {}; t.segs.forEach(function (s) { heard[s.t] = 1; });
		return "<h3>Parts</h3>" + l.map(function (s, i) { var q = ch.text.slice(s.from, s.from + 60).replace(/\s+/g, " ").trim().replace(/^[“”"‘’']+\s*/, ""), n = i + 1; return '<div class="ab-tk"><b>' + n + '</b><button type="button" class="ab-mg" data-r="tplay" data-o="' + s.from + '" title="Listen from here"><span>“' + esc(q) + '…”</span><small>' + B.clock(s.dur) + (heard[s.t] ? "" : " · covered by a newer part") + '</small></button><button type="button" class="ab-b ab-b--sm" data-r="tagain" data-o="' + s.from + '" title="Read this part again" aria-label="Read part ' + n + ' again">↺</button><button type="button" class="ab-b ab-b--sm" data-r="tdel" data-t="' + s.t + '" title="Delete this part" aria-label="Delete part ' + n + '">✕</button></div>'; }).join("");
	}
	on("p-re", "click", function (e) {
		var b = e.target.closest("[data-r]"); if (!b) return; var r = b.dataset.r, c = bk.pos.c, k = S.tkey(bk.id, c, "rec"), end = $("p-re")._end;
		if (r === "go") startRec(end >= bk.chapters[c].text.length - 3 ? 0 : end); if (r === "here") startRec(bk.pos.o); if (r === "play") { setVoice("rec"); P.go({ c: c, o: 0 }); P.play(); }
		if (r === "tplay") { setVoice("rec"); P.go({ c: c, o: +b.dataset.o }); P.play(); } if (r === "tagain") startRec(+b.dataset.o);
		if ((r === "tdel" && window.confirm("Delete this part? The other parts stay.")) || (r === "del" && window.confirm("Delete your recording of this chapter?"))) { P.pause(); S.get("tracks", k).then(function (t) { var left = r === "del" ? null : B.dropTake(t, +b.dataset.t), keepB = {}; B.takes(left).forEach(function (s) { keepB[s.blob] = 1; }); return (left ? S.put("tracks", k, left) : S.del("tracks", k)).then(function () { return Promise.all(B.takes(t).filter(function (s) { return !keepB[s.blob]; }).map(function (s) { return S.del("blobs", s.blob); })); }); }).then(afterRec); }
	});
	function afterRec() { return loadRecs().then(function () { if (!bk) return; recPane(); spine(); if (!Object.keys(recs).length && bk.voice === "rec") pickDefault(); changed(); }); }
	function startRec(from) {
		if (rec) return; if (!navigator.mediaDevices || !window.MediaRecorder) return toast("This browser can't record.", true); P.pause(); var ps = P.pieces(), i = B.pieceAt(ps, from), mic = $("p-re")._mic;
		navigator.mediaDevices.getUserMedia({ audio: mic ? mic.audio({ echoCancellation: false, noiseSuppression: true, autoGainControl: true }) : true }).then(function (s) {
			var AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), an = ac.createAnalyser(); ac.createMediaStreamSource(s).connect(an); an.fftSize = 512;
			rec = { s: s, ac: ac, an: an, ps: ps, i: i, first: i, c: bk.pos.c, l: [], marks: [[0, ps[i].a]], t0: 0, id: bk.id }; rec.m = new MediaRecorder(s, { audioBitsPerSecond: 96000 }); rec.m.ondataavailable = function (e) { rec.l.push(e.data); }; rec.m.start(1000); rec.t0 = performance.now(); rec.iv = setInterval(level, 100); tele();
		}).catch(function (e) { rec = null; toast(/NotAllowed/.test(e.name) ? "The microphone is not allowed for this page. Allow it in the address bar and try again." : "No microphone was found.", true); });
	}
	function now() { return ((rec.pz || performance.now()) - rec.t0) / 1000; }   // seconds in the recording: stands still in a pause
	function tele() {
		var t = bk.chapters[rec.c].text, q = rec.ps, a = q[rec.i], pz = !!rec.pz; $("tele").hidden = false; $("view").classList.add("is-taking"); $("tele").classList.toggle("is-pz", pz);
		$("tele").innerHTML = '<div class="ab-row"><span class="ab-rec">' + (pz ? "❚❚ Paused" : "● Recording") + ' <span id="ab-rt">' + B.clock(now()) + '</span></span><span class="ab-lvl"><i id="ab-rl"></i></span><small>' + (rec.i + 1) + " / " + q.length + '</small></div><div class="ab-now">' + (rec.i ? "<span>" + esc(t.slice(q[rec.i - 1].a, a.a)) + "</span><br>" : "") + "<b>" + esc(t.slice(a.a, a.b)) + "</b> <br><span>" + esc(t.slice(a.b, (q[rec.i + 2] || a).b)) + '</span></div><div class="ab-row">' +
			(pz ? '<button type="button" class="ab-b ab-b--go" data-n="pause">● Go on</button>' : '<button type="button" class="ab-b ab-b--go" data-n="next">' + (rec.i < q.length - 1 ? "Next ▸" : "✓ Finished") + '</button><button type="button" class="ab-b" data-n="pause" title="P">❚❚ Pause</button>') +
			'<button type="button" class="ab-b" data-n="again" title="This sentence once more (A)">↺ Again</button><button type="button" class="ab-b" data-n="back" title="The sentence before, once more (←)"' + (rec.marks.length > 1 ? "" : " disabled") + '>‹ Back</button><button type="button" class="ab-b" data-n="stop">■ Stop and keep</button><button type="button" class="ab-b" data-n="drop">Throw away</button></div>';
	}
	// the last word reaches the recorder 0.1 to 0.2 s late, so the pause begins a moment after the press
	function recPause() {
		var r = rec; if (!r || r.saving || r.wait) return; if (r.pz) { r.m.resume(); r.t0 += performance.now() - r.pz; r.pz = 0; return tele(); }
		r.wait = true; setTimeout(function () { r.wait = false; if (rec !== r || r.saving || r.m.state !== "recording") return; r.m.pause(); r.pz = performance.now(); tele(); }, 220);
	}
	function level() { if (!rec || !rec.an) return; var d = new Uint8Array(rec.an.fftSize), m = 0; rec.an.getByteTimeDomainData(d); d.forEach(function (x) { m = Math.max(m, Math.abs(x - 128)); }); if ($("rl")) { $("rl").style.width = Math.min(100, m / 1.1) + "%"; $("rt").textContent = B.clock(now()); } }
	function recNext() { if (rec.pz) return recPause(); var t = now(); if (rec.i >= rec.ps.length - 1) return stopRec(false, true); if (t - rec.marks[0][0] > 600) { var c = rec.i + 1; stopRec(false, true); setTimeout(function again() { if (rec) return setTimeout(again, 200); startRec(B.pieces(bk.chapters[bk.pos.c].text)[c].a); }, 200); return toast("Saved the first 10 minutes. Going on in a moment…"); } rec.i++; rec.marks.push([t, rec.ps[rec.i].a]); tele(); }
	on("tele", "click", function (e) { var b = e.target.closest("[data-n]"); if (!b || !rec) return; b.blur(); var n = b.dataset.n; if (n === "next") recNext(); if (n === "again") recAgain(); if (n === "back") recAgain(true); if (n === "pause") recPause(); if (n === "stop") stopRec(false, true); if (n === "drop" && window.confirm("Throw this take away?")) stopRec(true); });
	// "Again" / "Back": what was said since that sentence began is cut out later
	function recAgain(back) { back = back && rec.marks.length > 1; var x = B.again(rec.marks, rec.cut, now(), back); rec.marks = x.marks; rec.cut = x.cut; if (back) rec.i--; tele(); toast(rec.pz ? "Press Go on and read it again." : "Read the sentence again."); }
	function stopRec(drop, whole) {
		if (!rec || rec.saving) return Promise.resolve(); var r = rec; clearInterval(r.iv); $("tele").hidden = true; $("view").classList.remove("is-taking"); r.saving = true;
		return new Promise(function (res) { r.m.onstop = res; setTimeout(function () { r.m.stop(); }, drop || r.pz ? 0 : 220); }).then(function () {
			r.s.getTracks().forEach(function (t) { t.stop(); }); r.ac.close(); if (drop) return null; toast("Saving your recording…", false, 60000); recPane();
			return window.ABPlay.recording(new Blob(r.l, { type: r.m.mimeType }), r.marks, function () { /* short */ }, r.cut).then(function (o) { if (o.dur < 0.5) throw new Error("Nothing was recorded."); var key = r.id + "|" + r.c + "|rec|" + Date.now().toString(36), sg = { blob: key, dur: o.dur, from: r.marks[0][1], to: whole ? r.ps[r.i].b + (r.i >= r.ps.length - 1 ? 9 : 1) : r.ps[r.i].a, marks: o.marks, t: Date.now() }; return S.put("blobs", key, o.blob).then(function () { return S.get("tracks", S.tkey(r.id, r.c, "rec")); }).then(function (t) { return S.put("tracks", S.tkey(r.id, r.c, "rec"), B.addTake(t, sg)); }).then(function () { if (!bk || bk.id !== r.id) return; if (bk.voice !== "rec") setVoice("rec", true); P.go({ c: r.c, o: Math.min(sg.to, bk.chapters[r.c].text.length - 1) }); toast("Saved. Press ▶ Listen to hear yourself."); return afterRec(); }); });
		}).catch(function (e) { toast(e.message, true); }).then(function () { rec = null; if (bk && st.tab === "re") recPane(); });
	}

	/* ---------- save, export ---------- */
	function savePane() {
		if (!bk) return; var au = bk.kind === "audio", v = bk.voice || "", can = /^(ai|own):/.test(v); if (busy) return busyShow();
		(au ? Promise.resolve([]) : S.keys("tracks", bk.id + "|")).then(function (k) {
			if (!bk || busy) return; var have = k.map(function (x) { return x.slice(bk.id.length + 1).split("|"); }).filter(function (x) { return x[1] === v; }), n = have.length, here = have.some(function (x) { return +x[0] === bk.pos.c; });
			var h = "<b>Keep it safe and on every device</b><p class=\"ab-note\">Use the ☁ Cloud button above: Dropbox, OneDrive, Google Drive or a file on this computer. Your place, bookmarks" + (au ? "" : " and recordings") + " are in it" + (au && !bk.chapters[0].src ? ", the sound files are not" : "") + '.</p><div class="ab-row"><button type="button" class="ab-b" data-s="file">⬇ Book file (.mesbook)</button></div>';
			if (!au) {
				h += "<h3>As sound (MP3)</h3><p class=\"ab-note\">Voice: <b>" + esc(vname(v)) + "</b>. " + (v === "rec" ? n + " of " + bk.chapters.length + " chapters recorded." : can ? n + " of " + bk.chapters.length + " chapters are made and ready." : "The voices of this device can't be saved as a file. Choose a natural voice, your own voice or your recording under Voice.") + "</p>";
				if (can) h += '<div class="ab-row"><button type="button" class="ab-b" data-s="one"' + (here ? " disabled" : "") + ">" + (here ? "✓ This chapter is made" : "Make this chapter") + '</button><button type="button" class="ab-b" data-s="all"' + (n >= bk.chapters.length ? " disabled" : "") + ">" + (n >= bk.chapters.length ? "✓ The whole book is made" : n ? "Make the rest of the book" : "Make the whole book") + '</button></div><p class="ab-note">Made chapters also play without waiting and without a connection. A chapter takes some minutes: leave this page open.</p>';
				if (n) h += '<div class="ab-row"><button type="button" class="ab-b ab-b--go" data-s="mp3">⬇ One MP3 with chapters</button><button type="button" class="ab-b" data-s="zip">⬇ One MP3 for every chapter</button></div>' + (can ? '<div class="ab-row" style="margin-top:8px"><button type="button" class="ab-b ab-b--sm" data-s="rm">Delete the made chapters</button></div>' : "");
			}
			if (!au) h += '<h3>Open the text in</h3><div class="ab-row">' + (/\.pdf$/i.test(bk.orig || "") ? '<button type="button" class="ab-b" data-s="pdf">PDF Editor</button>' : "") + (/\.docx$/i.test(bk.orig || "") ? '<button type="button" class="ab-b" data-s="docx">Word Viewer</button>' : "") + '<button type="button" class="ab-b" data-s="text">Text Viewer</button><button type="button" class="ab-b" data-s="speed">Copy for the Speed Reader</button></div>';
			h += '<h3>Bookmarks</h3><div class="ab-row"><button type="button" class="ab-b" data-s="bm">⬇ Bookmarks as text</button></div><h3>Title</h3><div class="ab-row"><button type="button" class="ab-b ab-b--sm" data-s="name">✎ Change title and writer</button></div>'; $("p-sa").innerHTML = h;
		});
	}
	function busyShow() { $("p-sa").innerHTML = "<b>" + esc(busy.t) + '</b><div class="ab-mk"><i style="width:' + busy.f * 100 + '%"></i></div><p class="ab-note" role="status">' + esc(busy.s || "") + '</p><button type="button" class="ab-b" data-s="stop">Stop</button><p class="ab-note">You can go on listening. Chapters that are finished are kept.</p>'; }
	function makeAll(list) {
		var v = bk.voice, me = bk, t0 = 0, dn = 0, tot = 0; list.forEach(function (c) { tot += me.chapters[c].text.length; }); busy = { t: "Making " + (list.length > 1 ? list.length + " chapters" : "“" + me.chapters[list[0]].title + "”"), f: 0, s: "Getting the voice ready…" }; var job = busy; if (st.tab === "sa") busyShow();
		P.ready(v).then(function () { t0 = Date.now(); return list.reduce(function (p, c) { return p.then(function () { if (job.stop) throw new Error("Stopped"); return S.get("tracks", S.tkey(me.id, c, v)); }).then(function (x) { if (x) return; var L = me.chapters[c].text.length; return window.ABPlay.chapter(me, c, v, { voice: P.opts(v), stop: function () { return job.stop; }, on: function (f) { job.f = (dn + f * L) / tot; var s = (Date.now() - t0) / 1000, left = s / job.f - s; job.s = me.chapters[c].title + " · " + Math.round(job.f * 100) + "%" + (s > 15 ? " · about " + B.human(left) + " left" : ""); if (st.tab === "sa" && bk === me) busyShow(); } }).then(function (o) { dn += L; var k = me.id + "|" + c + "|" + v + "|" + Date.now().toString(36); return S.put("blobs", k, o.blob).then(function () { return S.put("tracks", S.tkey(me.id, c, v), { segs: [{ blob: k, dur: o.dur, from: 0, to: o.to + 9, marks: o.marks, t: Date.now() }] }); }); }); }); }, Promise.resolve()); }).then(function () { toast("Finished. Your chapters are ready to download."); }).catch(function (e) { if (e.message !== "Stopped") toast(e.message, true); }).then(function () { busy = null; if (bk && st.tab === "sa") savePane(); });
	}
	function down(blob, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000); }
	function sound(v) { // [{c, title, parts: [Blob], dur}] of the chapters that exist with this voice
		var out = []; return bk.chapters.reduce(function (p, ch, c) { return p.then(function () { return S.get("tracks", S.tkey(bk.id, c, v)); }).then(function (t) { if (!t) return; var q = { c: c, title: ch.title, parts: [], dur: 0 }; return t.segs.reduce(function (p2, s) { return p2.then(function () { return S.get("blobs", s.blob); }).then(function (b) { if (!b) return; var n = s.cut ? Math.min(b.size, B.mp3Cut(s.cut)) : b.size, n0 = Math.min(n, B.startOf(s) ? B.mp3Cut(B.startOf(s)) : 0); q.parts.push(b.slice(n0, n)); q.dur += B.mp3Secs(n - n0); }); }, Promise.resolve()).then(function () { if (q.parts.length) out.push(q); }); }); }, Promise.resolve()).then(function () { return out; });
	}
	function pack(b) { var bl = [], tr = {}, o = Object.assign({}, b); ["dirty", "orig", "__mcl", "posT"].forEach(function (k) { delete o[k]; }); o.posT = b.posT; return S.keys("tracks", b.id + "|").then(function (k) { return k.filter(function (x) { return /\|rec$/.test(x); }).reduce(function (p, x) { return p.then(function () { return S.get("tracks", x); }).then(function (t) { var segs = []; return B.takes(t).reduce(function (p2, s) { return p2.then(function () { return S.get("blobs", s.blob); }).then(function (f) { return f && f.arrayBuffer(); }).then(function (a) { if (a) { segs.push(Object.assign({}, s, { blob: bl.length })); bl.push(new Uint8Array(a)); } }); }, Promise.resolve()).then(function () { tr[x.slice(b.id.length + 1).split("|")[0]] = segs; }); }); }, Promise.resolve()); }).then(function () { return B.pack({ v: 1, book: o, recs: tr }, bl); }); }
	function fromFile(u8) {
		var f = B.unpack(u8), b = f.head.book; b.marks = b.marks || []; b.gone = b.gone || {}; b.pos = b.pos || { c: 0, o: 0 }; b.id = String(b.id || "").replace(/[^\w-]/g, "") || "b" + Date.now().toString(36);
		return S.get("books", b.id).then(function (old) { var m = old ? Object.assign(B.merge(old, b), { title: b.title, author: b.author }) : b, p = S.put("books", m.id, m); Object.keys(f.head.recs || {}).forEach(function (c) { p = p.then(function () { return S.get("tracks", S.tkey(m.id, c, "rec")); }).then(function (t) { var have = {}; B.takes(t).forEach(function (s) { have[s.t] = 1; }); return f.head.recs[c].filter(function (s) { return !have[s.t] && f.blobs[s.blob]; }).reduce(function (q, s) { return q.then(function (tr) { var k = m.id + "|" + c + "|rec|" + (s.t || 0).toString(36) + s.from, sg = Object.assign({}, s, { blob: k }); return S.put("blobs", k, new Blob([f.blobs[s.blob]], { type: "audio/mpeg" })).then(function () { return B.addTake(tr, sg); }); }); }, Promise.resolve(t)).then(function (tr) { return tr && S.put("tracks", S.tkey(m.id, c, "rec"), tr); }); }); }); return p.then(function () { return m; }); });
	}
	on("p-sa", "click", function (e) {
		var b = e.target.closest("[data-s]"); if (!b) return; var s = b.dataset.s, v = bk.voice, nm = B.fileName(bk.title), all = function () { return bk.chapters.map(function (c, i) { return "## " + c.title + "\n\n" + c.text; }).join("\n\n"); };
		if (s === "stop" && busy) { busy.stop = true; b.disabled = true; } if (s === "one") makeAll([bk.pos.c]); if (s === "all") makeAll(bk.chapters.map(function (c, i) { return i; }));
		if (s === "file") { b.disabled = true; pack(bk).then(function (u) { down(new Blob([u]), nm + ".mesbook"); b.disabled = false; }).catch(function (x) { toast(x.message, true); }); }
		if (s === "mp3") { b.disabled = true; sound(v).then(function (l) { var t = 0, ch = l.map(function (x) { var o = { title: x.title, from: t, to: t + x.dur }; t += x.dur; return o; }), p = [B.tag({ title: bk.title, album: bk.title, artist: bk.author, chapters: ch })]; l.forEach(function (x) { p = p.concat(x.parts); }); down(new Blob(p, { type: "audio/mpeg" }), nm + ".mp3"); }).catch(function (x) { toast(x.message, true); }).then(function () { b.disabled = false; }); }
		if (s === "zip") { b.disabled = true; Promise.all([sound(v), I.lib(I.JSZIP)]).then(function (r) { var z = new window.JSZip(), l = r[0]; l.forEach(function (x) { z.file(("00" + (x.c + 1)).slice(-3) + " " + B.fileName(x.title) + ".mp3", new Blob([B.tag({ title: x.title, album: bk.title, artist: bk.author, track: x.c + 1 + "/" + bk.chapters.length })].concat(x.parts))); }); return z.generateAsync({ type: "blob", compression: "STORE" }); }).then(function (f) { down(f, nm + " (MP3).zip"); }).catch(function (x) { toast(x.message, true); }).then(function () { b.disabled = false; }); }
		if (s === "rm" && window.confirm("Delete the made chapters with this voice? You can make them again.")) { P.pause(); S.keys("tracks", bk.id + "|").then(function (k) { return Promise.all(k.filter(function (x) { return x.split("|").slice(2).join("|") === v; }).map(function (x) { return S.get("tracks", x).then(function (t) { return Promise.all(t.segs.map(function (q) { return S.del("blobs", q.blob); })); }).then(function () { return S.del("tracks", x); }); })); }).then(savePane); }
		if (s === "text") { var f = new File(["# " + bk.title + "\n\n" + all()], nm + ".md", { type: "text/markdown" }); P.pause(); window.MESLinkOpen.sendTo("text", f); } if (s === "pdf" || s === "docx") { P.pause(); S.get("blobs", bk.id + "|orig").then(function (x) { if (!x) return toast("The first file is not kept any more.", true); window.MESLinkOpen.sendTo(s, new File([x], bk.orig, { type: x.type })); }); }
		if (s === "speed") navigator.clipboard.writeText(bk.chapters[bk.pos.c].text).then(function () { toast("This chapter is copied. Paste it into the Speed Reader."); window.open("/speedreader", "_blank", "noopener"); }, function () { toast("Copying is not allowed here.", true); });
		if (s === "bm") down(new Blob([bk.title + "\n\n" + bk.marks.map(function (m) { return bk.chapters[m.c].title + " · " + B.clock(bk.kind === "audio" ? m.o : B.secs(m.o)) + (m.note ? "\n" + m.note : "") + (bk.kind === "audio" ? "" : "\n“" + B.quote(bk, m, 200) + "”"); }).join("\n\n") + "\n"], { type: "text/plain" }), nm + " bookmarks.txt");
		if (s === "name") { var t = window.prompt("Title", bk.title); if (t == null) return; var a = window.prompt("Writer", bk.author || ""); bk.title = t.trim().slice(0, 160) || bk.title; if (a != null) bk.author = a.trim().slice(0, 120); $("title").textContent = bk.title; $("sub").textContent = bk.author || ""; changed(); media(); }
	});
	var cloud = null; if (window.MESCloud) cloud = window.MESCloud.attach({
		app: "audiobook", folder: "MES Apps/Audiobook", what: "book", title: "Audiobook", defExt: "mesbook", btnClass: "ab-b", mount: $("cloud"), toast: function (t) { toast(t); }, exts: [".mesbook"], accept: [{ description: "MES Audiobook", accept: { "application/octet-stream": [".mesbook"] } }],
		doc: function () { return bk; }, name: function (d) { return B.fileName(d.title) + ".mesbook"; }, bytes: function (d) { return pack(d); }, dirty: function (d) { return !!d.dirty; }, markDirty: function (d) { d.dirty = true; }, saved: function (d) { d.dirty = false; if (d === bk) store(); }, busy: function () { return !!rec; },
		open: function (u8) { if (bk) { P.pause(); keep(true); } return fromFile(u8).then(function (b) { var l = bk && bk.id === b.id ? bk.__mcl : null; if (l) b.__mcl = l; openBook(b); return bk; }); }, replaces: true
	});

	/* ---------- the bar ---------- */
	P = window.ABPlay.create({
		audio: $("audio"), on: function (p) { showPlace(p); keep(); }, note: function (t, bad) { toast(t, bad); }, gpu: function () { return useGpu(); },
		slow: function (v) { toast(/^own:/.test(v) || useGpu() || !gpuOk ? "This device makes the voice slower than it reads. Tip: Save › Make this chapter, then it plays without waiting." : "This voice is slow on the processor. Tip: under Voice, tick “Use the graphics chip”.", false, 9000); }, end: function () { toast("The end."); changed(); },
		state: function (s, x) { var b = $("play"), w = $("show"), c = s === "stop" ? "▶" : "⏸"; b.textContent = c; w.textContent = c; b.classList.toggle("is-load", s === "load"); b.setAttribute("aria-label", s === "stop" ? "Play" : "Pause"); if (x) toast(x, false, 4000); if ("mediaSession" in navigator) navigator.mediaSession.playbackState = s === "stop" ? "paused" : "playing"; if (s === "stop" && bk) { keep(true); if (cloud && bk.dirty !== undefined && cloud.linked && cloud.linked(bk)) { bk.dirty = true; cloud.changed(bk); } } if (s === "play") wave(); },
		chapterEnd: function () { if (!sleep || sleep.ch !== true) return false; setSleep(""); toast("Good night. Stopped at the end of the chapter.", false, 6000); return true; }
	});
	function toggle() { if (!bk || rec) return; if (P.playing()) P.pause(); else { if (hear) { hear(); hear = null; } if (!bk.voice && bk.kind !== "audio") { tab("vo"); side(true); return toast("Choose a voice first."); } userScroll = 0; P.play(); } }
	on("play", "click", toggle); on("show", "click", toggle); on("ps", "click", function () { userScroll = 0; P.skip(-1); }); on("ns", "click", function () { userScroll = 0; P.skip(1); });
	function chap(d) { var c = bk.pos.c + d; userScroll = 0; if (d < 0 && (bk.kind === "audio" ? bk.pos.o > 4 : bk.pos.o > 60)) c = bk.pos.c; if (c >= 0 && c < bk.chapters.length) { P.go({ c: c, o: 0 }); keep(); } } on("pc", "click", function () { chap(-1); }); on("nc", "click", function () { chap(1); });
	$("rate").innerHTML = [0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.5, 1.75, 2, 2.5, 3].map(function (x) { return '<option value="' + x + '">' + x + "×</option>"; }).join(""); $("rate").value = st.rate; if (!$("rate").value) { st.rate = 1; $("rate").value = 1; } P.rate(st.rate);
	function setRate(x) { st.rate = x; $("rate").value = x; save(); P.rate(x); if (bk) { showPlace({ c: bk.pos.c, o: bk.pos.o, n: 0 }); chapters(); } } on("rate", "change", function () { setRate(+this.value); });
	function setSleep(v) { if (sleep) clearInterval(sleep.iv); sleep = null; P.volume(1); $("sleep").value = v; $("sleep").options[0].textContent = "off"; if (!v) return; if (v === "ch") { sleep = { ch: true }; return; } sleep = { end: Date.now() + v * 60000 }; sleep.iv = setInterval(function () { var l = (sleep.end - Date.now()) / 1000; if (l <= 0) { P.pause(); setSleep(""); toast("Good night. Your place is kept.", false, 6000); return; } if (l < 20) P.volume(Math.max(0.05, l / 20)); $("sleep").selectedOptions[0].textContent = l > 90 ? Math.ceil(l / 60) + " min left" : Math.ceil(l) + " s left"; }, 1000); }
	on("sleep", "change", function () { var v = this.value; Array.prototype.forEach.call(this.options, function (o) { if (+o.value) o.textContent = +o.value === 60 ? "1 hour" : o.value + " min"; }); setSleep(v); if (v) toast(v === "ch" ? "Stops at the end of this chapter." : "Stops in " + v + " minutes and gets quieter at the end."); });
	function size(d) { st.fs = Math.max(0.7, Math.min(2.4, Math.round((st.fs + d) * 10) / 10)); save(); $("text").style.setProperty("--fs", st.fs); $("tele").style.setProperty("--fs", st.fs); again(); } on("sm", "click", function () { size(-0.1); }); on("bg", "click", function () { size(0.1); }); $("tele").style.setProperty("--fs", st.fs);
	function bare(x) { $("view").classList.toggle("is-bare", x); $("show").hidden = !x; var b = $("showb"); if (!b) { b = document.createElement("button"); b.type = "button"; b.id = "ab-showb"; b.className = "ab-b ab-showb"; b.textContent = "Show controls"; b.addEventListener("click", function () { bare(false); }); $("show").after(b); } b.hidden = !x; } on("hide", "click", function () { bare(true); });
	document.addEventListener("keydown", function (e) {
		if (!bk || $("view").hidden || e.ctrlKey || e.metaKey || e.altKey || (e.target.closest && e.target.closest("input:not([type=range]), textarea, select, [contenteditable], dialog, [aria-modal=true]"))) return; var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
		if (rec && !rec.saving) { if (k === " " || k === "ArrowRight") { e.preventDefault(); recNext(); } else if (k === "p" || k === "F4") { e.preventDefault(); recPause(); } else if (k === "a") recAgain(); else if (k === "ArrowLeft") { e.preventDefault(); recAgain(true); } return; }
		if (k === " ") { if (e.target.closest && e.target.closest("button")) e.target.blur(); e.preventDefault(); toggle(); } else if (k === "ArrowLeft" || k === "ArrowRight") { if (e.target.id === "ab-seek") return; e.preventDefault(); var d = k === "ArrowLeft" ? -1 : 1; if (e.shiftKey) chap(d); else { userScroll = 0; P.skip(d); } } else if (two && (k === "PageDown" || k === "PageUp")) { e.preventDefault(); turn(k === "PageDown" ? 1 : -1); } else if (k === "b") bookmark(); else if (k === "h") bare(!$("view").classList.contains("is-bare")); else if (k === "+" || k === "=" || k === "-") { var o = Array.prototype.map.call($("rate").options, function (x) { return +x.value; }), i = o.indexOf(st.rate) + (k === "-" ? -1 : 1); if (o[i]) setRate(o[i]); }
	});
	document.addEventListener("keyup", function (e) { if (e.key === " " && bk && e.target.closest && e.target.closest("#ab-view button")) e.preventDefault(); });
	function media() { if (!("mediaSession" in navigator) || !bk || !window.MediaMetadata) return; var M = navigator.mediaSession; M.metadata = new window.MediaMetadata({ title: bk.chapters[bk.pos.c].title, artist: bk.author || "", album: bk.title, artwork: [{ src: bk.cover || "/audiobook/img/logo.png" }] }); [["play", function () { P.play(); }], ["pause", function () { P.pause(); }], ["previoustrack", function () { chap(-1); }], ["nexttrack", function () { chap(1); }], ["seekbackward", function () { P.skip(-1); }], ["seekforward", function () { P.skip(1); }]].forEach(function (h) { try { M.setActionHandler(h[0], h[1]); } catch (e) { /* not known here */ } }); }
	/* a calm moving line while an audio book plays (drawn, not measured: the sound comes from another site) */
	function wave() { var c = $("wave"); if (!c) return; var g = c.getContext("2d"), col = getComputedStyle(root).getPropertyValue("--acct"); (function f(t) { if (!P.playing() || !c.isConnected) return; g.clearRect(0, 0, 840, 140); g.fillStyle = col; for (var i = 0; i < 70; i++) { var h = 8 + 52 * Math.abs(Math.sin(i * 0.5 + t / 420) * Math.sin(i * 0.17 - t / 900)) * Math.sin(Math.PI * (i + 0.5) / 70); g.fillRect(i * 12 + 2, 70 - h, 7, h * 2); } requestAnimationFrame(f); })(0); }
	(function panel() { function go() { window.MESPanel.add($("view"), { bar: $("pbar"), step: false, onChange: function () { if (bk) { spine(); userScroll = 0; lastQ = null; showPlace({ c: bk.pos.c, o: bk.pos.o, n: 0 }); } } }); } if (window.MESPanel) go(); else window.addEventListener("load", function () { if (window.MESPanel) go(); }); })();
	window.addEventListener("pagehide", function () { if (bk) keep(true); }); window.addEventListener("beforeunload", function (e) { if (rec || busy) { e.preventDefault(); e.returnValue = ""; } });
	function vload() { voices = devs(); if (bk) { if (!bk.voice || (/^dev:/.test(bk.voice) && !fits(bk.voice))) pickDefault(); if (st.tab === "vo") voiceList(); } } if (window.speechSynthesis) { vload(); window.speechSynthesis.addEventListener && window.speechSynthesis.addEventListener("voiceschanged", vload); }
	if (N) N.listVoices().then(function (l) { own = l; ownRead = true; if (bk && /^own:/.test(bk.voice) && !fits(bk.voice)) pickDefault(); if (bk && st.tab === "vo") voiceList(); }).catch(function () { /* none */ });
	var ob = openBook; openBook = function (b) { ob(b); loadRecs().then(function () { if (bk === b) { chapters(); spine(); if (st.tab === "vo") voiceList(); } }); };
	/* a file from /pdf, /docx, /text ..., ?book=alice, ?free=1, ?url= */
	var qs = new URLSearchParams(location.search), LO = window.MESLinkOpen;
	shelf().then(function () { if (qs.get("book") && SAMPLES.some(function (x) { return x[0] === qs.get("book"); })) return sample(qs.get("book")); if (qs.has("free")) $("free").click(); if (LO) return LO.receive().then(function (f) { if (f) return openFiles([f]); if (LO.fromQuery()) { $("ptext").value = LO.fromQuery(); $("pastebox").hidden = false; $("pgo").click(); } }); }).catch(err);
	window.MESAudiobookDebug = { B: B, S: S, st: st, book: function () { return bk; }, play: function () { return P; }, open: openFiles, sample: sample, pack: pack, fromFile: fromFile, voices: function () { return voices; }, rec: function () { return rec; }, two: function () { return { on: two, pages: pages }; }, sound: sound, voice: setVoice };
})();
