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
