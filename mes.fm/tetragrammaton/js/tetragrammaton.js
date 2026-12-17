/* MES Bible (mes.fm/bible) - pure logic, no DOM. Works in node for tests (node tool_apps_src/bible-tests.js).
 * MESBible.setIndex(index.json) first (books + versions, written by build_bible_data.py), then:
 *  parseRefs(text)            "John 3:16-18; Ps 23" -> [{b, c, v, c2, v2}] (b 0-based, c / v 1-based, v 0 = whole chapter)
 *  refText(ref, short)        -> "John 3:16-18"
 *  understand(query)          -> {kind: "ref"|"topic"|"words", refs, topic, words, phrase, not, scope}
 *  Searcher(bibleArray)       search(q) over one version: AND words, "exact phrase", -not, OT / NT / book scope, ranked
 *  xrefs(str)                 decode one verse's cross references ("42.3.16;44.5.8-10")
 *  aiRefs(text)               every Bible reference found in an AI answer (so it can be shown with the real text)
 * Topics (TOPICS) and the verse-of-the-day list are MES's own picks of references; the texts themselves come from the public-domain data. */
(function (root) {
  "use strict";
  var IDX = null, BOOKS = [], ALIAS = {};

  function norm(s) { return String(s || "").toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ").trim(); }

  function setIndex(index) {
    IDX = index; BOOKS = index.books; ALIAS = {};
    BOOKS.forEach(function (b, i) {
      var add = function (k) { k = norm(k).replace(/\./g, ""); if (k) { ALIAS[k] = i; ALIAS[k.replace(/ /g, "")] = i; } };
      add(b.n); add(b.s); add(b.id); (b.a || []).forEach(add);
      // "first john", "i john", "1st john"
      var m = /^([123]) (.+)$/.exec(norm(b.n));
      if (m) {
        var words = { 1: ["first", "i", "1st"], 2: ["second", "ii", "2nd"], 3: ["third", "iii", "3rd"] }[m[1]];
        words.forEach(function (w) { add(w + " " + m[2]); });
      }
    });
    ALIAS["psalm"] = ALIAS["psalms"];
    ALIAS["song of songs"] = ALIAS["song of solomon"];
    return api;
  }

  // ---------- references ----------
  // find the longest book name at the start of s -> {b, rest}
  function bookAt(s) {
    s = norm(s).replace(/\./g, "");
    var best = null;
    for (var k in ALIAS) {
      if (s.indexOf(k) === 0 && (!best || k.length > best.length)) {
        var after = s.charAt(k.length);
        if (after === "" || /[\s\d:]/.test(after)) best = k;
      }
    }
    if (!best) return null;
    return { b: ALIAS[best], rest: s.slice(best.length).trim() };
  }
  function chapters(b) { return BOOKS[b] ? BOOKS[b].v.length : 0; }
  function verses(b, c) { return BOOKS[b] && BOOKS[b].v[c - 1] || 0; }

  // one reference like "John 3:16-18", "Gen 1:1-2:3", "Ps 23", "Jude 5", "Rom 8:28,31" -> [refs] or null
  function parseOne(s, lastBook) {
    var bk = bookAt(s), b, rest;
    if (bk) { b = bk.b; rest = bk.rest; }
    else if (lastBook != null && /^\d/.test(norm(s))) { b = lastBook; rest = norm(s); }
    else return null;
    rest = rest.replace(/\s*(verses?|vv?|v)\s*/g, ":").replace(/\s*[:.]\s*/g, ":").replace(/\s*[–—-]\s*/g, "-").replace(/\s+/g, " ").trim();
    if (rest === "") return [{ b: b, c: 1, v: 0, whole: true }];
    var one = chapters(b) === 1;
    var m, out = [];
    // chapter:verse-chapter:verse
    if ((m = /^(\d+):(\d+)-(\d+):(\d+)$/.exec(rest))) {
      out.push({ b: b, c: +m[1], v: +m[2], c2: +m[3], v2: +m[4] });
    } else if ((m = /^(\d+):([\d,\s-]+)$/.exec(rest))) {
      var c = +m[1];
      m[2].split(/\s*,\s*/).forEach(function (part) {
        var r = /^(\d+)(?:-(\d+))?$/.exec(part.trim());
        if (r) out.push({ b: b, c: c, v: +r[1], v2: r[2] ? +r[2] : 0 });
      });
    } else if ((m = /^(\d+)-(\d+)$/.exec(rest))) {
      if (one) out.push({ b: b, c: 1, v: +m[1], v2: +m[2] });
      else out.push({ b: b, c: +m[1], v: 0, c2: +m[2] });
    } else if ((m = /^(\d+)$/.exec(rest))) {
      if (one) out.push({ b: b, c: 1, v: +m[1] });
      else out.push({ b: b, c: +m[1], v: 0 });
    } else if ((m = /^(\d+) (\d+)(?:-(\d+))?$/.exec(rest))) {  // "john 3 16" (spoken or typed without a colon)
      out.push({ b: b, c: +m[1], v: +m[2], v2: m[3] ? +m[3] : 0 });
    } else return null;
    // validate + tidy
    out = out.filter(function (r) {
      if (r.c < 1 || r.c > chapters(b)) return false;
      if (r.v && r.v > verses(b, r.c)) return false;
      if (r.c2 && (r.c2 < r.c || r.c2 > chapters(b))) return false;
      if (r.v2 && !r.c2 && r.v2 <= r.v) delete r.v2;
      if (r.v2 && !r.c2 && r.v2 > verses(b, r.c)) r.v2 = verses(b, r.c);
      if (r.c2 && r.v2 && r.v2 > verses(b, r.c2)) r.v2 = verses(b, r.c2);
      if (!r.v2) delete r.v2; if (!r.c2) delete r.c2;
      return true;
    });
    return out.length ? out : null;
  }
  // "John 3:16; 1 Cor 13:4-7, Ps 23" -> refs (null when the text is not only references)
  function parseRefs(text) {
    var t = String(text || "").replace(/\band\b/gi, ";").trim();
    if (!t) return null;
    var parts = t.split(/\s*;\s*|\s*,\s*(?=[1-3]?\s*[a-z])/i), out = [], last = null;
    for (var i = 0; i < parts.length; i++) {
      if (!parts[i]) continue;
      var r = parseOne(parts[i], last);
      if (!r) return null;
      last = r[0].b; out = out.concat(r);
    }
    return out.length ? out : null;
  }
  function refText(r, short) {
    var b = BOOKS[r.b], n = short ? b.s : b.n;
    if (r.b === 18 && !short && !r.c2) n = "Psalm";
    if (r.whole) return n;
    var single = chapters(r.b) === 1;
    if (r.c2) return n + " " + r.c + (r.v ? ":" + r.v : "") + "-" + r.c2 + (r.v2 ? ":" + r.v2 : "");
    if (!r.v) return n + " " + r.c;
    var s = single ? n + " " + r.v : n + " " + r.c + ":" + r.v;
    return s + (r.v2 ? "-" + r.v2 : "");
  }
  // all [b, c, v] a reference covers (v 0 = whole chapter is expanded)
  function expand(r, max) {
    max = max || 2000;
    var out = [], c = r.c, v = r.v || 1;
    var endC = r.c2 || r.c, endV = r.c2 ? (r.v2 || verses(r.b, endC)) : (r.v2 || (r.v ? r.v : verses(r.b, r.c)));
    if (r.whole) { endC = chapters(r.b); endV = verses(r.b, endC); }
    while (out.length < max) {
      if (c > endC || (c === endC && v > endV)) break;
      if (v > verses(r.b, c)) { c++; v = 1; continue; }
      out.push([r.b, c, v]); v++;
    }
    return out;
  }
  function refKey(b, c, v) { return b + "." + c + "." + (v || 0); }
  function keyRef(k) { var p = String(k).split(".").map(Number); return { b: p[0], c: p[1], v: p[2] || 0 }; }

  // ---------- cross references ----------
  function xrefs(str) {
    if (!str) return [];
    return str.split(";").map(function (s) {
      var m = /^(\d+)\.(\d+)\.(\d+)(?:-(\d+)(?:\.(\d+))?)?$/.exec(s);
      if (!m) return null;
      var r = { b: +m[1], c: +m[2], v: +m[3] };
      if (m[5]) { r.c2 = +m[4]; r.v2 = +m[5]; } else if (m[4]) r.v2 = +m[4];
      return r;
    }).filter(Boolean);
  }

  // ---------- words ----------
  var STOP = {};
  ("a an the and or of to in on at for with by from as is are was were be been it its this that these those i me my we us our you your he him his she her " +
   "they them their what which who whom how why when where do does did not no so if but about into than then there here all any some can could " +
   "would should will shall may might must have has had unto thee thou thy thine ye hath doth also upon").split(" ").forEach(function (w) { STOP[w] = 1; });
  function stem(w) {
    w = w.toLowerCase().replace(/[’']s$/, "").replace(/[’']/g, "");
    if (w.length > 4) {
      var m = /^(.{3,}?)(eth|edst|est|ings|ing|ed|es|s)$/.exec(w);
      if (m && !/ss$/.test(w)) w = m[1];
    } else if (w.length > 3 && /[^s]s$/.test(w)) w = w.slice(0, -1);
    if (w.length > 3 && /e$/.test(w)) w = w.slice(0, -1);
    // doubled last letter after "ed" / "ing" (sinned -> sinn -> sin)
    if (w.length > 3 && /([bdgmnprt])\1$/.test(w)) w = w.slice(0, -1);
    // y -> i (glorified / glorify)
    w = w.replace(/ie$/, "y").replace(/i$/, "y");
    return w;
  }
  function words(text) {
    return String(text || "").toLowerCase().replace(/<[^>]+>/g, " ").match(/[a-zÀ-ɏ’']+/g) || [];
  }
  function plain(text) { return String(text || "").replace(/[\[\]]/g, ""); }

  // ---------- understanding a query ----------
  var LEAD = [
    /^(please\s+)?(show|give|find|list|get)\s+(me\s+)?(some\s+)?/i,
    /^(what|where)\s+(does|do|did)\s+(the\s+)?(bible|scripture|god|jesus|it)\s+(say|says|teach|teaches|tell us)\s+(about|on|regarding|concerning|for)\s+/i,
    /^(what\s+is|what\s+are)\s+/i,
    /^(bible\s+|scripture\s+|holy\s+)?(verses?|scriptures?|passages?|quotes?)\s+(that\s+(have\s+to\s+do|deal|talk|speak)\s+with\s+|that\s+(talk|speak|are)\s+about\s+|having\s+to\s+do\s+with\s+|to\s+do\s+with\s+|about|on|for|regarding|concerning|when|with|of|to)\s+/i,
    /^(bible|scripture)\s+(on|about|for)\s+/i,
    /^(verses?|scriptures?)\s+/i,
    /\s+(verses?|scriptures?|in the bible|bible verses?)\s*\??$/i
  ];
  function topicText(q) {
    var t = String(q || "").trim(), before;
    do {
      before = t;
      for (var i = 0; i < LEAD.length; i++) t = t.replace(LEAD[i], "").trim();
      t = t.replace(/^(i am|i'm|im|feeling|when i feel|when i am|when you are|when you feel|for when)\s+/i, "").replace(/[?.!]+$/, "").trim();
    } while (t !== before);
    return t;
  }
  function findTopic(t, min) {
    var n = norm(t).replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
    if (!n) return null;
    var best = null, bestScore = 0;
    TOPICS.forEach(function (tp) {
      var keys = [tp.id.replace(/-/g, " "), norm(tp.n)].concat(tp.k);
      keys.forEach(function (k) {
        k = norm(k);
        var sc = 0;
        if (n === k) sc = 100;
        else if (stem(n) === stem(k)) sc = 90;
        else if ((" " + n + " ").indexOf(" " + k + " ") >= 0) sc = 40 + k.length;
        else if (n.split(" ").length <= 3 && n.split(" ").some(function (w) { return w.length > 3 && stem(w) === stem(k); })) sc = 30 + k.length;
        if (sc > bestScore) { bestScore = sc; best = tp; }
      });
    });
    return bestScore >= (min || 30) ? best : null;
  }
  var SCOPES = { ot: "Old Testament", nt: "New Testament", gospels: "Gospels", psalms: "Psalms", proverbs: "Proverbs", paul: "Paul's letters" };
  function scopeBooks(scope) {
    if (!scope) return null;
    if (scope === "ot") return range(0, 38);
    if (scope === "nt") return range(39, 65);
    if (scope === "gospels") return range(39, 42);
    if (scope === "paul") return range(44, 56);
    if (scope === "law") return range(0, 4);
    if (scope === "prophets") return range(22, 38);
    if (/^b\d+$/.test(scope)) return [+scope.slice(1)];
    return null;
  }
  function range(a, b) { var r = []; for (var i = a; i <= b; i++) r.push(i); return r; }
  // the query -> what to do
  function understand(q) {
    q = String(q || "").trim();
    var out = { q: q, kind: "words", words: [], phrases: [], not: [], scope: null, topic: null, refs: null };
    if (!q) { out.kind = "empty"; return out; }
    var refs = parseRefs(q);
    if (refs) { out.kind = "ref"; out.refs = refs; return out; }
    var rest = q;
    // "in the new testament", "in psalms"
    rest = rest.replace(/\s+in\s+(the\s+)?(old|new)\s+testament\b/i, function (_, a, w) { out.scope = w.toLowerCase() === "old" ? "ot" : "nt"; return ""; });
    rest = rest.replace(/\s+in\s+(the\s+)?gospels?\b/i, function () { out.scope = "gospels"; return ""; });
    rest = rest.replace(/\s+in\s+(the\s+)?(book\s+of\s+)?([1-3]?\s?[a-z]+(\s+of\s+[a-z]+)?)\s*$/i, function (all, a, bb, name) {
      var bk = bookAt(name); if (bk && !bk.rest) { out.scope = "b" + bk.b; return ""; } return all;
    });
    rest = rest.replace(/"([^"]+)"|“([^”]+)”/g, function (_, a, b) { out.phrases.push(norm(a || b)); return " "; });
    rest = rest.replace(/(^|\s)-([a-z’']+)/gi, function (_, s, w) { out.not.push(stem(w)); return " "; });
    var t = topicText(rest);
    // a lead like "verses about" makes it a topic question; a bare word or two counts only when it is the topic's own name / word
    var tp = t !== rest.trim() ? findTopic(t) : (t.split(/\s+/).length <= 2 ? findTopic(t, 90) : null);
    if (tp && !out.phrases.length) { out.kind = "topic"; out.topic = tp; }
    words(t).forEach(function (w) { if (!STOP[w] && w.length > 1) out.words.push(w); });
    if (!out.words.length && !out.phrases.length && !out.topic) {
      words(rest).forEach(function (w) { if (w.length > 1) out.words.push(w); });
    }
    return out;
  }

  // ---------- searching one version ----------
  function Searcher(bible) {
    this.bible = bible; this.ids = []; this.inv = null;
  }
  Searcher.prototype.build = function () {
    if (this.inv) return this;
    var inv = Object.create(null), ids = this.ids, bible = this.bible, n = 0;
    for (var b = 0; b < bible.length; b++) for (var c = 0; c < bible[b].length; c++) for (var v = 0; v < bible[b][c].length; v++) {
      var t = bible[b][c][v];
      if (!t) continue;
      ids.push((b << 16) | (c << 8) | v);  // chapter <= 150 fits in 8 bits, verse <= 176 needs 8 bits: ok
      var seen = {}, ws = words(t);
      for (var i = 0; i < ws.length; i++) {
        var s = stem(ws[i]);
        if (seen[s]) continue; seen[s] = 1;
        (inv[s] || (inv[s] = [])).push(n);
      }
      n++;
    }
    this.inv = inv;
    return this;
  };
  Searcher.prototype.at = function (id) {
    var x = this.ids[id];
    return { b: x >> 16, c: ((x >> 8) & 255) + 1, v: (x & 255) + 1 };
  };
  Searcher.prototype.text = function (id) { var r = this.at(id); return this.bible[r.b][r.c - 1][r.v - 1]; };
  // how many verses contain each word (for ranking rare words higher)
  Searcher.prototype.df = function (s) { var l = this.inv[s]; return l ? l.length : 0; };
  // u = understand(q). opts {any: words joined by OR, limit, extra: [more words for a topic]} -> {total, hits: [{b,c,v,t,score,m: [matched stems]}], byBook}
  Searcher.prototype.search = function (u, opts) {
    this.build(); opts = opts || {};
    var self = this, stems = [], phr = u.phrases || [], books = scopeBooks(u.scope), bset = null;
    if (books) { bset = {}; books.forEach(function (b) { bset[b] = 1; }); }
    (u.words || []).forEach(function (w) { var s = stem(w); if (stems.indexOf(s) < 0) stems.push(s); });
    (opts.extra || []).forEach(function (w) { var s = stem(w); if (stems.indexOf(s) < 0) stems.push(s); });
    phr.forEach(function (p) { words(p).forEach(function (w) { var s = stem(w); if (!STOP[w] && stems.indexOf(s) < 0 && !opts.any) stems.push(s); }); });
    var cand;
    if (!stems.length) {
      if (!phr.length) return { total: 0, hits: [], byBook: {}, stems: [] };
      cand = []; for (var i = 0; i < this.ids.length; i++) cand.push(i);
    } else if (opts.any) {
      var seen = {}; cand = [];
      stems.forEach(function (s) { (self.inv[s] || []).forEach(function (id) { if (!seen[id]) { seen[id] = 1; cand.push(id); } }); });
    } else {
      var lists = stems.map(function (s) { return self.inv[s] || []; }).sort(function (a, b) { return a.length - b.length; });
      cand = lists[0].slice();
      for (var k = 1; k < lists.length && cand.length; k++) {
        var set = {}; lists[k].forEach(function (id) { set[id] = 1; });
        cand = cand.filter(function (id) { return set[id]; });
      }
    }
    var nots = u.not || [], total = this.ids.length, hits = [], byBook = {};
    var idf = {}; stems.forEach(function (s) { idf[s] = Math.log(1 + total / (1 + self.df(s))); });
    cand.forEach(function (id) {
      var r = self.at(id);
      if (bset && !bset[r.b]) return;
      var t = self.bible[r.b][r.c - 1][r.v - 1], low = norm(plain(t)).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ");
      for (var p = 0; p < phr.length; p++) if (low.indexOf(phr[p].replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ")) < 0) return;
      var ws = words(t).map(stem), has = {};
      ws.forEach(function (s) { has[s] = (has[s] || 0) + 1; });
      for (var q = 0; q < nots.length; q++) if (has[nots[q]]) return;
      var score = 0, m = [];
      stems.forEach(function (s) { if (has[s]) { score += idf[s] * (1 + 0.15 * Math.min(2, has[s] - 1)); m.push(s); } });
      if (phr.length) score += 5;
      score = score / (1 + ws.length / 60);  // short verses that say it are better than long lists
      // words close together
      if (m.length > 1) {
        var pos = [];
        ws.forEach(function (s, i) { if (m.indexOf(s) >= 0) pos.push(i); });
        var span = pos[pos.length - 1] - pos[0];
        if (span < 12) score += 1;
      }
      hits.push({ id: id, b: r.b, c: r.c, v: r.v, score: score, m: m });
      byBook[r.b] = (byBook[r.b] || 0) + 1;
    });
    if (opts.order === "bible") hits.sort(function (a, b) { return a.id - b.id; });
    else hits.sort(function (a, b) { return b.m.length - a.m.length || b.score - a.score || a.id - b.id; });
    return { total: hits.length, hits: hits, byBook: byBook, stems: stems };
  };

  // split text into [{t, hit}] for highlighting the matched words (stems) and phrases; KJV [italics] -> {i: true}
  function marks(text, stems, phrases) {
    var out = [], re = /([A-Za-zÀ-ɏ’']+)|([^A-Za-zÀ-ɏ’']+)/g, m, ital = false;
    stems = stems || [];
    while ((m = re.exec(text))) {
      if (m[1]) out.push({ t: m[1], hit: stems.indexOf(stem(m[1])) >= 0, i: ital });
      else {
        var s = m[2], buf = "";
        for (var i = 0; i < s.length; i++) {
          var ch = s.charAt(i);
          if (ch === "[" || ch === "]") { if (buf) out.push({ t: buf, i: ital }); buf = ""; ital = ch === "["; continue; }
          buf += ch;
        }
        if (buf) out.push({ t: buf, i: ital });
      }
    }
    // phrases: mark the words inside each phrase match
    (phrases || []).forEach(function (p) {
      var pw = words(p); if (!pw.length) return;
      for (var i = 0; i < out.length; i++) {
        var j = i, k = 0, idx = [];
        while (j < out.length && k < pw.length) {
          if (/^[A-Za-zÀ-ɏ’']+$/.test(out[j].t)) { if (norm(out[j].t).replace(/[^a-z]/g, "") !== pw[k].replace(/[^a-z]/g, "")) break; idx.push(j); k++; }
          j++;
        }
        if (k === pw.length) idx.forEach(function (x) { out[x].hit = true; });
      }
    });
    return out;
  }

  // ---------- AI helpers ----------
  // every reference in a free text (an AI answer): "John 3:16", "(Rom. 8:28)", "1 Corinthians 13:4-7" -> unique refs in order
  function aiRefs(text) {
    var out = [], seen = {}, t = String(text || "");
    var re = /(\d{1,3})(?::(\d{1,3})(?:\s?[-–]\s?(\d{1,3})(?::(\d{1,3}))?)?)?/g, m;
    while ((m = re.exec(t))) {
      if (/[\d:]/.test(t.charAt(m.index - 1)) || /^\d/.test(t.slice(re.lastIndex))) continue;
      var before = t.slice(Math.max(0, m.index - 40), m.index);
      if (!/\s$/.test(before)) continue;
      var ws = before.trim().replace(/[()\[\],;]/g, " ").split(/\s+/).filter(Boolean), bk = null;
      for (var k = Math.min(4, ws.length); k >= 1 && !bk; k--) {
        var cand = ws.slice(ws.length - k).join(" "), hit = bookAt(cand);
        if (hit && !hit.rest && /^[1-3IV]*\s?[A-Z]/.test(cand.replace(/^(first|second|third)\s/i, "1 "))) bk = hit;
      }
      if (!bk) continue;
      var r = parseOne(BOOKS[bk.b].n + " " + m[0].replace(/\s/g, ""), null);
      if (!r) continue;
      r.forEach(function (x) { var k2 = refText(x); if (!seen[k2]) { seen[k2] = 1; out.push(x); } });
    }
    return out;
  }
  var AI_SYS = "You are a careful Bible study helper on mes.fm. Quote and cite Bible references exactly (Book chapter:verse). Be brief, clear, kind and fair to different Christian traditions. Do not invent verses.";
  function promptExplain(ref, text, version, context) {
    return "Explain " + ref + " (" + version + ") in plain, simple modern English for an everyday reader.\n\n\"" + plain(text) + "\"\n\n" +
      (context ? "Surrounding verses for context:\n" + plain(context) + "\n\n" : "") +
      "Give: 1) a plain-English rewording, 2) what it means in its context (who is speaking, to whom, why), 3) one or two related verses with references. Keep it under 200 words.";
  }
  function promptFind(q) {
    return "List the 10 best Bible verses for: \"" + q + "\". One per line, in the form \"Book chapter:verse - why it fits (a few words)\". Only real, exact references.";
  }

  // ---------- verse of the day + topics ----------
  var VOTD = ["John 3:16", "Philippians 4:13", "Jeremiah 29:11", "Romans 8:28", "Proverbs 3:5-6", "Isaiah 41:10", "Psalm 23:1", "Matthew 11:28",
    "Joshua 1:9", "2 Timothy 1:7", "Psalm 46:1", "Romans 12:2", "Philippians 4:6-7", "Galatians 5:22-23", "Hebrews 11:1", "1 Corinthians 13:4-7",
    "Psalm 119:105", "Matthew 6:33", "Isaiah 40:31", "Lamentations 3:22-23", "Romans 5:8", "Ephesians 2:8-9", "1 Peter 5:7", "Psalm 34:18",
    "James 1:5", "Micah 6:8", "Psalm 37:4", "John 14:6", "Romans 15:13", "Colossians 3:23", "Hebrews 13:5", "Psalm 121:1-2", "Matthew 5:16",
    "John 16:33", "2 Corinthians 5:17", "Psalm 27:1", "Deuteronomy 31:6", "Proverbs 16:3", "1 John 4:19", "Romans 10:9", "Psalm 139:14",
    "Isaiah 26:3", "Zephaniah 3:17", "Psalm 91:1-2", "John 15:5", "Matthew 22:37-39", "Psalm 51:10", "1 John 1:9", "Romans 6:23", "John 1:1",
    "Psalm 100:4-5", "Nahum 1:7", "Proverbs 18:10", "2 Corinthians 12:9", "Hebrews 4:16", "Psalm 16:11", "John 10:10", "Ephesians 3:20",
    "Psalm 55:22", "Isaiah 43:2", "Romans 8:38-39", "1 Thessalonians 5:16-18", "James 1:2-3", "Psalm 103:2-4", "Matthew 28:19-20", "Psalm 1:1-2"];
  function votd(date) {
    var d = date || new Date();
    var day = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
    return VOTD[((day * 7) % VOTD.length + VOTD.length) % VOTD.length];
  }

  // n = name, k = other words people use, w = words to search the text for, r = MES's picks of key passages
  var TOPICS = [
    { id: "anxiety", n: "Anxiety and worry", k: ["anxious", "worry", "worried", "worrying", "stress", "stressed", "nervous", "overwhelmed", "panic"], w: ["anxious", "worry", "care", "troubled", "afraid"],
      r: "Philippians 4:6-7; 1 Peter 5:7; Matthew 6:25-34; Psalm 94:19; Isaiah 41:10; John 14:27; Psalm 55:22; Proverbs 12:25; Psalm 23:4; Isaiah 26:3" },
    { id: "fear", n: "Fear", k: ["afraid", "scared", "frightened", "terror", "courage", "brave"], w: ["fear", "afraid", "courage", "dismayed"],
      r: "Isaiah 41:10; 2 Timothy 1:7; Joshua 1:9; Psalm 27:1; Psalm 56:3-4; Deuteronomy 31:6; Psalm 34:4; 1 John 4:18; Psalm 23:4; Isaiah 43:1-2" },
    { id: "depression", n: "Depression and sadness", k: ["depressed", "sad", "sadness", "hopeless", "despair", "down", "discouraged"], w: ["broken", "brokenhearted", "despair", "downcast", "sorrow", "tears"],
      r: "Psalm 34:17-18; Psalm 42:11; Isaiah 41:10; Matthew 11:28-30; Psalm 147:3; Deuteronomy 31:8; Psalm 40:1-3; 2 Corinthians 4:8-9; Psalm 30:5; Romans 15:13" },
    { id: "grief", n: "Grief and loss", k: ["death of a loved one", "mourning", "loss", "bereavement", "funeral", "losing someone", "comfort"], w: ["mourn", "weep", "comfort", "grief", "sorrow"],
      r: "Matthew 5:4; Psalm 34:18; Revelation 21:4; John 11:25-26; 1 Thessalonians 4:13-14; 2 Corinthians 1:3-4; Psalm 23:4; Ecclesiastes 3:1-4; John 14:1-3; Isaiah 25:8" },
    { id: "love", n: "Love", k: ["loving", "god's love", "love one another", "charity"], w: ["love", "loved", "charity"],
      r: "1 Corinthians 13:4-7; John 3:16; 1 John 4:7-8; Romans 8:38-39; John 15:12-13; 1 John 4:19; Romans 5:8; Colossians 3:14; 1 Peter 4:8; Matthew 22:37-39" },
    { id: "marriage", n: "Marriage", k: ["husband", "wife", "wedding", "married", "spouse", "husbands and wives"], w: ["wife", "husband", "marry", "married"],
      r: "Genesis 2:24; Ephesians 5:22-33; Mark 10:6-9; 1 Corinthians 13:4-7; Proverbs 18:22; Hebrews 13:4; Colossians 3:18-19; Ecclesiastes 4:9-12; 1 Peter 3:7; Proverbs 31:10-12" },
    { id: "forgiveness", n: "Forgiveness", k: ["forgive", "forgiving", "forgiven", "mercy", "pardon"], w: ["forgive", "forgiven", "forgiveness", "pardon"],
      r: "1 John 1:9; Ephesians 4:32; Colossians 3:13; Matthew 6:14-15; Psalm 103:12; Matthew 18:21-22; Isaiah 1:18; Acts 3:19; Micah 7:18-19; Luke 6:37" },
    { id: "faith", n: "Faith", k: ["believe", "belief", "trust in god", "doubt", "doubting"], w: ["faith", "believe", "trust"],
      r: "Hebrews 11:1; Hebrews 11:6; Romans 10:17; Ephesians 2:8-9; Mark 11:22-24; James 2:17; 2 Corinthians 5:7; Matthew 17:20; Romans 5:1; Proverbs 3:5-6" },
    { id: "hope", n: "Hope", k: ["hopeful", "future", "hoping"], w: ["hope"],
      r: "Jeremiah 29:11; Romans 15:13; Romans 5:3-5; Hebrews 6:19; Isaiah 40:31; Psalm 42:11; Lamentations 3:21-23; Romans 8:24-25; 1 Peter 1:3; Psalm 39:7" },
    { id: "strength", n: "Strength", k: ["strong", "weak", "weakness", "tired", "weary", "exhausted", "endurance", "keep going"], w: ["strength", "strong", "weary", "faint"],
      r: "Philippians 4:13; Isaiah 40:29-31; 2 Corinthians 12:9-10; Psalm 46:1; Nehemiah 8:10; Psalm 73:26; Isaiah 41:10; Ephesians 6:10; Psalm 28:7; Exodus 15:2" },
    { id: "peace", n: "Peace", k: ["calm", "rest", "peaceful", "quiet", "inner peace"], w: ["peace", "rest", "still"],
      r: "John 14:27; Philippians 4:6-7; Isaiah 26:3; Matthew 11:28-30; Romans 5:1; Colossians 3:15; Psalm 4:8; John 16:33; Numbers 6:24-26; Psalm 29:11" },
    { id: "healing", n: "Healing and sickness", k: ["heal", "sick", "illness", "disease", "health", "cancer", "pain", "surgery"], w: ["heal", "healed", "sick", "health", "sickness"],
      r: "Jeremiah 17:14; James 5:14-16; Isaiah 53:5; Psalm 103:2-3; Psalm 147:3; Exodus 15:26; 3 John 2; Matthew 4:23; Proverbs 17:22; Jeremiah 30:17" },
    { id: "money", n: "Money and wealth", k: ["wealth", "rich", "riches", "finances", "debt", "greed", "poor", "poverty", "giving", "tithe", "tithing"], w: ["money", "riches", "rich", "silver", "gold", "poor", "tithe"],
      r: "1 Timothy 6:10; Hebrews 13:5; Matthew 6:19-21; Matthew 6:24; Proverbs 22:7; Malachi 3:10; Luke 12:15; Proverbs 3:9-10; 2 Corinthians 9:6-7; Philippians 4:19" },
    { id: "work", n: "Work and jobs", k: ["job", "career", "working", "labor", "employment", "business", "lazy", "laziness", "diligence"], w: ["work", "labour", "labor", "diligent", "sluggard"],
      r: "Colossians 3:23-24; Proverbs 16:3; Proverbs 14:23; 2 Thessalonians 3:10; Ecclesiastes 9:10; Proverbs 6:6-11; Genesis 2:15; 1 Corinthians 15:58; Proverbs 12:24; Psalm 90:17" },
    { id: "wisdom", n: "Wisdom and decisions", k: ["wise", "decision", "decisions", "guidance", "direction", "choices", "knowledge", "understanding"], w: ["wisdom", "wise", "understanding", "knowledge"],
      r: "James 1:5; Proverbs 3:5-6; Proverbs 9:10; Psalm 32:8; Proverbs 2:6; Colossians 3:16; Proverbs 16:9; Isaiah 30:21; Psalm 119:105; Proverbs 19:20" },
    { id: "salvation", n: "Salvation", k: ["saved", "being saved", "eternal life", "born again", "gospel", "how to be saved", "heaven"], w: ["save", "saved", "salvation", "eternal"],
      r: "John 3:16; Romans 10:9-10; Ephesians 2:8-9; Acts 4:12; Romans 6:23; John 14:6; Titus 3:5; Acts 16:31; John 3:3; 2 Corinthians 5:17" },
    { id: "prayer", n: "Prayer", k: ["pray", "praying", "prayers", "how to pray", "ask god"], w: ["pray", "prayer", "ask", "supplication"],
      r: "Matthew 6:9-13; Philippians 4:6; 1 Thessalonians 5:16-18; Jeremiah 33:3; Matthew 7:7-8; James 5:16; Mark 11:24; 1 John 5:14-15; Romans 8:26; Matthew 21:22" },
    { id: "anger", n: "Anger", k: ["angry", "mad", "rage", "temper", "wrath", "frustrated"], w: ["anger", "angry", "wrath", "rage"],
      r: "Ephesians 4:26-27; James 1:19-20; Proverbs 15:1; Proverbs 29:11; Ephesians 4:31-32; Proverbs 14:29; Colossians 3:8; Psalm 37:8; Ecclesiastes 7:9; Proverbs 16:32" },
    { id: "patience", n: "Patience", k: ["patient", "waiting", "wait", "waiting on god", "perseverance"], w: ["patience", "patient", "wait", "longsuffering"],
      r: "Isaiah 40:31; Psalm 27:14; Romans 12:12; James 1:2-4; Galatians 6:9; Psalm 37:7; Ecclesiastes 7:8; Romans 8:25; Lamentations 3:25-26; Colossians 3:12" },
    { id: "pride", n: "Pride and humility", k: ["proud", "humble", "humility", "arrogance", "ego"], w: ["pride", "proud", "humble", "lowly"],
      r: "Proverbs 16:18; James 4:6; Philippians 2:3-4; Micah 6:8; 1 Peter 5:5-6; Proverbs 11:2; Matthew 23:12; Romans 12:3; Proverbs 22:4; Luke 14:11" },
    { id: "children", n: "Children and parenting", k: ["kids", "parents", "parenting", "raising children", "son", "daughter", "family", "mother", "father"], w: ["children", "child", "son", "daughter", "father", "mother"],
      r: "Proverbs 22:6; Ephesians 6:1-4; Psalm 127:3-5; Deuteronomy 6:6-7; Colossians 3:20-21; Proverbs 29:17; Matthew 19:14; Exodus 20:12; 3 John 4; Isaiah 54:13" },
    { id: "friendship", n: "Friendship", k: ["friend", "friends", "loyalty", "companions"], w: ["friend", "friends", "companion"],
      r: "Proverbs 17:17; Proverbs 18:24; John 15:13; Ecclesiastes 4:9-10; Proverbs 27:17; Proverbs 13:20; 1 Corinthians 15:33; Proverbs 27:6; Job 16:20-21; Proverbs 27:9" },
    { id: "temptation", n: "Temptation and sin", k: ["tempted", "sin", "sins", "addiction", "lust", "struggle with sin"], w: ["tempt", "temptation", "sin", "flesh"],
      r: "1 Corinthians 10:13; James 1:12-15; Matthew 26:41; Hebrews 4:15-16; Romans 6:12-14; Galatians 5:16; 1 John 1:9; James 4:7; Psalm 119:11; Romans 3:23" },
    { id: "gratitude", n: "Thankfulness", k: ["thanks", "thankful", "grateful", "gratitude", "thanksgiving", "praise"], w: ["thank", "thanks", "thanksgiving", "praise"],
      r: "1 Thessalonians 5:18; Psalm 100:4-5; Colossians 3:17; Psalm 107:1; Philippians 4:6; Psalm 136:1; James 1:17; Ephesians 5:20; Psalm 9:1; Colossians 2:6-7" },
    { id: "joy", n: "Joy and happiness", k: ["happy", "happiness", "rejoice", "joyful", "glad"], w: ["joy", "rejoice", "glad", "happy"],
      r: "Nehemiah 8:10; Psalm 16:11; Romans 15:13; Philippians 4:4; John 15:11; James 1:2-3; Psalm 118:24; Galatians 5:22-23; Psalm 30:5; 1 Thessalonians 5:16" },
    { id: "trust", n: "Trusting God", k: ["trust", "trusting god", "control", "uncertainty", "plans"], w: ["trust", "rely", "confidence"],
      r: "Proverbs 3:5-6; Psalm 56:3; Isaiah 26:3-4; Jeremiah 17:7-8; Psalm 37:5; Psalm 9:10; Nahum 1:7; Psalm 20:7; Romans 8:28; Psalm 62:8" },
    { id: "gods-promises", n: "God's promises", k: ["promise", "promises", "god is faithful", "faithfulness"], w: ["promise", "faithful"],
      r: "Jeremiah 29:11; Isaiah 41:10; Romans 8:28; Hebrews 13:5; Joshua 1:9; Philippians 4:19; 2 Corinthians 1:20; Numbers 23:19; Deuteronomy 31:6; Lamentations 3:22-23" },
    { id: "protection", n: "Protection and safety", k: ["protect", "safe", "danger", "enemies", "refuge", "shelter"], w: ["refuge", "shield", "fortress", "deliver", "protect"],
      r: "Psalm 91:1-16; Psalm 121:7-8; 2 Thessalonians 3:3; Proverbs 18:10; Psalm 46:1; Isaiah 54:17; Psalm 18:2; Deuteronomy 31:6; Psalm 32:7; Psalm 4:8" },
    { id: "purpose", n: "Purpose and calling", k: ["meaning", "meaning of life", "calling", "god's plan", "why am i here", "destiny"], w: ["purpose", "calling", "called", "plans"],
      r: "Jeremiah 29:11; Ephesians 2:10; Romans 8:28; Proverbs 19:21; Psalm 138:8; Colossians 1:16; Micah 6:8; Ecclesiastes 12:13; 1 Peter 2:9; Matthew 5:14-16" },
    { id: "kindness", n: "Kindness", k: ["kind", "compassion", "generous", "generosity", "helping others", "serve", "service"], w: ["kind", "kindness", "compassion", "generous"],
      r: "Ephesians 4:32; Galatians 6:9-10; Colossians 3:12; Proverbs 11:17; Luke 6:31; Micah 6:8; Proverbs 19:17; Hebrews 13:16; 1 Peter 3:8; Matthew 25:35-40" },
    { id: "justice", n: "Justice", k: ["unfair", "injustice", "oppression", "oppressed", "the poor", "fairness"], w: ["justice", "just", "judgment", "oppress", "righteousness"],
      r: "Micah 6:8; Isaiah 1:17; Amos 5:24; Proverbs 31:8-9; Psalm 82:3; Deuteronomy 16:20; Zechariah 7:9-10; Psalm 37:28; Romans 12:19; Proverbs 21:15" },
    { id: "jesus", n: "Who Jesus is", k: ["christ", "son of god", "messiah", "lord", "jesus christ"], w: ["jesus", "christ", "son"],
      r: "John 1:1-14; John 14:6; Colossians 1:15-20; Philippians 2:5-11; Isaiah 9:6; John 11:25; Hebrews 1:3; John 8:58; Matthew 16:15-17; Revelation 1:8" },
    { id: "holy-spirit", n: "The Holy Spirit", k: ["spirit", "holy ghost", "comforter", "gifts of the spirit"], w: ["spirit", "ghost"],
      r: "John 14:26; Acts 1:8; Galatians 5:22-23; Romans 8:26; 1 Corinthians 12:4-11; Acts 2:38; John 16:13; 1 Corinthians 6:19; Ephesians 1:13-14; Romans 8:11" },
    { id: "creation", n: "Creation", k: ["creation", "creator", "made the world", "beginning", "nature"], w: ["create", "created", "made", "heaven", "earth"],
      r: "Genesis 1:1; Genesis 1:26-27; Psalm 19:1; John 1:3; Colossians 1:16; Psalm 139:13-14; Romans 1:20; Hebrews 11:3; Isaiah 40:26; Nehemiah 9:6" },
    { id: "end-times", n: "End times and the return of Jesus", k: ["second coming", "rapture", "last days", "end of the world", "apocalypse", "revelation"], w: ["coming", "last days", "end"],
      r: "Matthew 24:36; 1 Thessalonians 4:16-17; Revelation 21:1-4; Acts 1:11; 2 Peter 3:10; Matthew 24:6-14; John 14:3; 2 Timothy 3:1-5; Revelation 22:12; Daniel 12:2" },
    { id: "heaven", n: "Heaven", k: ["afterlife", "paradise", "eternity", "life after death"], w: ["heaven", "paradise", "eternal"],
      r: "John 14:2-3; Revelation 21:4; Philippians 3:20-21; 2 Corinthians 5:1; 1 Corinthians 2:9; Luke 23:43; Revelation 22:1-5; Colossians 3:1-2; Matthew 6:20; John 3:16" },
    { id: "hell", n: "Hell and judgment", k: ["judgment", "judgement", "damnation", "punishment"], w: ["hell", "judgment", "fire", "punishment"],
      r: "Matthew 25:46; Revelation 20:11-15; 2 Thessalonians 1:8-9; Matthew 10:28; Hebrews 9:27; Romans 2:5-8; Luke 16:19-31; John 5:28-29; Mark 9:43; John 3:36" },
    { id: "grace", n: "Grace and mercy", k: ["mercy", "undeserved", "unmerited favor"], w: ["grace", "mercy", "merciful"],
      r: "Ephesians 2:8-9; 2 Corinthians 12:9; Titus 2:11; Romans 3:23-24; Hebrews 4:16; Lamentations 3:22-23; Romans 5:20; James 4:6; Psalm 103:8; 1 Peter 5:10" },
    { id: "obedience", n: "Obedience", k: ["obey", "commandments", "doing god's will"], w: ["obey", "commandments", "keep"],
      r: "John 14:15; Deuteronomy 28:1-2; James 1:22; 1 Samuel 15:22; Luke 11:28; 1 John 5:3; Romans 6:16; Acts 5:29; Joshua 1:8; Ecclesiastes 12:13" },
    { id: "lying", n: "Honesty and lying", k: ["honest", "truth", "lie", "lies", "deception", "integrity"], w: ["lie", "lying", "truth", "honest", "deceit"],
      r: "Proverbs 12:22; Ephesians 4:25; Colossians 3:9-10; Exodus 20:16; Proverbs 10:9; John 8:32; Proverbs 19:9; Psalm 15:1-2; Zechariah 8:16; Proverbs 11:3" },
    { id: "words", n: "Words and speech", k: ["tongue", "speech", "gossip", "talking", "what we say"], w: ["tongue", "words", "mouth", "speak"],
      r: "Proverbs 18:21; Ephesians 4:29; James 3:5-10; Proverbs 15:1; Colossians 4:6; Matthew 12:36-37; Proverbs 16:24; Psalm 19:14; Proverbs 21:23; James 1:26" },
    { id: "loneliness", n: "Loneliness", k: ["alone", "lonely", "isolated", "abandoned", "rejected"], w: ["alone", "forsake", "forsaken", "leave"],
      r: "Deuteronomy 31:6; Psalm 68:6; Hebrews 13:5; Matthew 28:20; Psalm 25:16; Isaiah 41:10; Psalm 27:10; John 14:18; Psalm 147:3; Joshua 1:9" },
    { id: "rest", n: "Rest and the Sabbath", k: ["sabbath", "sleep", "rest", "burnout", "tired"], w: ["rest", "sabbath", "sleep"],
      r: "Matthew 11:28-30; Exodus 20:8-11; Psalm 4:8; Psalm 127:2; Hebrews 4:9-11; Mark 6:31; Psalm 23:1-3; Isaiah 40:29-31; Genesis 2:2-3; Psalm 62:1-2" },
    { id: "suffering", n: "Suffering and hard times", k: ["trials", "trouble", "hard times", "hardship", "persecution", "why does god allow"], w: ["suffer", "suffering", "affliction", "tribulation", "trial"],
      r: "Romans 8:18; James 1:2-4; Romans 5:3-5; 2 Corinthians 4:16-18; 1 Peter 4:12-13; John 16:33; Psalm 34:19; Romans 8:28; 2 Corinthians 1:3-4; 1 Peter 5:10" },
    { id: "enemies", n: "Enemies and revenge", k: ["revenge", "persecution", "those who hate you", "bullying"], w: ["enemy", "enemies", "vengeance", "persecute"],
      r: "Matthew 5:43-45; Romans 12:17-21; Luke 6:27-28; Proverbs 25:21-22; Proverbs 24:17; 1 Peter 3:9; Exodus 14:14; Psalm 23:5; Deuteronomy 32:35; Isaiah 54:17" },
    { id: "leadership", n: "Leadership", k: ["leader", "leaders", "authority", "government", "boss"], w: ["lead", "rule", "authority", "shepherd"],
      r: "Mark 10:42-45; Proverbs 11:14; 1 Timothy 3:1-7; Romans 13:1-2; Philippians 2:3-4; Proverbs 29:2; Titus 1:7-9; 1 Peter 5:2-3; Joshua 1:9; Exodus 18:21" },
    { id: "the-poor", n: "Helping the poor", k: ["poor", "poverty", "charity", "needy", "widows", "orphans", "homeless"], w: ["poor", "needy", "widow", "fatherless"],
      r: "Proverbs 19:17; James 1:27; Matthew 25:35-40; Proverbs 31:8-9; Deuteronomy 15:11; 1 John 3:17-18; Isaiah 58:10; Luke 3:11; Proverbs 22:9; Galatians 2:10" },
    { id: "repentance", n: "Repentance", k: ["repent", "turning back", "sorry", "confession", "confess"], w: ["repent", "repentance", "turn", "confess"],
      r: "Acts 3:19; 1 John 1:9; 2 Chronicles 7:14; Luke 15:7; 2 Corinthians 7:10; Joel 2:12-13; Psalm 51:1-12; Acts 2:38; Ezekiel 18:30-32; James 4:8-10" },
    { id: "baptism", n: "Baptism", k: ["baptize", "baptized", "baptised"], w: ["baptize", "baptized", "baptism"],
      r: "Matthew 28:19; Acts 2:38; Romans 6:3-4; Galatians 3:27; Mark 16:16; Colossians 2:12; Acts 22:16; 1 Peter 3:21; Matthew 3:13-17; Acts 8:36-38" },
    { id: "communion", n: "The Lord's Supper", k: ["communion", "lord's supper", "eucharist", "bread and wine"], w: ["bread", "cup", "supper"],
      r: "Luke 22:19-20; 1 Corinthians 11:23-26; Matthew 26:26-28; John 6:53-58; 1 Corinthians 10:16-17; Mark 14:22-24; Acts 2:42" },
    { id: "church", n: "The church and fellowship", k: ["church", "fellowship", "community", "gathering", "body of christ"], w: ["church", "fellowship", "assemble", "together"],
      r: "Hebrews 10:24-25; Acts 2:42-47; Matthew 18:20; 1 Corinthians 12:12-27; Romans 12:4-5; Ephesians 4:11-16; Colossians 1:18; Matthew 16:18; 1 Peter 2:9; Ephesians 2:19-22" },
    { id: "worship", n: "Worship and praise", k: ["praise", "singing", "music", "worship god"], w: ["worship", "praise", "sing", "song"],
      r: "Psalm 95:1-7; John 4:23-24; Romans 12:1; Psalm 150:1-6; Colossians 3:16; Psalm 100:1-5; Hebrews 13:15; Psalm 34:1-3; Revelation 4:11; Psalm 96:1-9" },
    { id: "bible", n: "God's word", k: ["scripture", "the bible", "word of god", "reading the bible"], w: ["word", "scripture", "law", "statutes"],
      r: "2 Timothy 3:16-17; Hebrews 4:12; Psalm 119:105; Isaiah 40:8; Joshua 1:8; Matthew 4:4; Romans 15:4; Psalm 119:11; John 17:17; James 1:22" },
    { id: "evangelism", n: "Sharing the gospel", k: ["evangelism", "witness", "great commission", "missions", "spreading the gospel"], w: ["preach", "gospel", "witness", "nations"],
      r: "Matthew 28:19-20; Mark 16:15; Acts 1:8; Romans 10:14-15; 1 Peter 3:15; Romans 1:16; 2 Timothy 4:2; Matthew 5:14-16; Colossians 4:5-6; Isaiah 52:7" },
    { id: "contentment", n: "Contentment", k: ["content", "jealousy", "envy", "comparison", "satisfied"], w: ["content", "envy", "covet", "jealous"],
      r: "Philippians 4:11-13; Hebrews 13:5; 1 Timothy 6:6-8; Exodus 20:17; Proverbs 14:30; Psalm 37:4; Ecclesiastes 5:10; James 3:16; Matthew 6:33; Psalm 23:1" },
    { id: "self-worth", n: "Self-worth and identity", k: ["identity", "self worth", "self-esteem", "insecurity", "worth", "who i am", "beauty", "body image"], w: ["made", "chosen", "fearfully", "precious"],
      r: "Psalm 139:13-14; Genesis 1:27; Ephesians 2:10; 1 Peter 2:9; 2 Corinthians 5:17; Isaiah 43:1-4; 1 Samuel 16:7; Jeremiah 1:5; Romans 8:1; Galatians 2:20" },
    { id: "addiction", n: "Addiction and freedom", k: ["drinking", "alcohol", "drugs", "porn", "habits", "freedom", "bondage"], w: ["free", "freedom", "drunk", "wine", "bondage"],
      r: "1 Corinthians 10:13; Galatians 5:1; John 8:36; 1 Corinthians 6:12; Romans 6:14; Ephesians 5:18; 2 Corinthians 5:17; Proverbs 20:1; Titus 2:11-12; James 4:7" },
    { id: "guidance", n: "God's guidance", k: ["direction", "path", "what should i do", "lost", "confused"], w: ["guide", "lead", "path", "way"],
      r: "Proverbs 3:5-6; Psalm 32:8; Isaiah 30:21; Psalm 119:105; Proverbs 16:9; John 16:13; Psalm 25:4-5; Psalm 37:23; James 1:5; Isaiah 58:11" },
    { id: "courage", n: "Courage", k: ["courageous", "bold", "boldness", "be brave"], w: ["courage", "bold", "strong"],
      r: "Joshua 1:9; Deuteronomy 31:6; 1 Corinthians 16:13; Psalm 31:24; Isaiah 41:10; 2 Timothy 1:7; Psalm 27:14; Acts 4:29-31; Proverbs 28:1; Ephesians 6:10" },
    { id: "gods-love", n: "God's love for us", k: ["does god love me", "god loves me", "god's love"], w: ["love", "loved", "lovingkindness", "steadfast"],
      r: "John 3:16; Romans 5:8; Romans 8:38-39; 1 John 4:9-10; Jeremiah 31:3; Zephaniah 3:17; Ephesians 3:17-19; Psalm 136:1; 1 John 3:1; Lamentations 3:22-23" },
    { id: "sexuality", n: "Sexual purity", k: ["sex", "purity", "lust", "adultery", "fornication", "sexual immorality"], w: ["fornication", "adultery", "lust", "pure"],
      r: "1 Corinthians 6:18-20; 1 Thessalonians 4:3-5; Hebrews 13:4; Matthew 5:27-28; Psalm 119:9; 2 Timothy 2:22; Galatians 5:19-21; Proverbs 5:15-21; Ephesians 5:3; Song of Solomon 8:4" },
    { id: "divorce", n: "Divorce", k: ["divorced", "separation", "broken marriage"], w: ["divorce", "put away", "separate"],
      r: "Malachi 2:16; Matthew 19:3-9; Mark 10:2-12; 1 Corinthians 7:10-16; Matthew 5:31-32; Luke 16:18; Deuteronomy 24:1-4" },
    { id: "the-tongue", n: "Gossip", k: ["gossip", "slander", "rumors"], w: ["talebearer", "whisperer", "slander", "backbite"],
      r: "Proverbs 16:28; Proverbs 11:13; Proverbs 20:19; Ephesians 4:29; James 4:11; Proverbs 26:20; Leviticus 19:16; Psalm 101:5; Titus 3:2; Proverbs 18:8" },
    { id: "fasting", n: "Fasting", k: ["fast", "fasting"], w: ["fast", "fasted", "fasting"],
      r: "Matthew 6:16-18; Isaiah 58:6-7; Joel 2:12; Acts 13:2-3; Matthew 4:1-2; Daniel 9:3; Ezra 8:23; Esther 4:16; Luke 2:37; Matthew 9:15" },
    { id: "animals", n: "Animals", k: ["pets", "dogs", "creatures"], w: ["beast", "cattle", "birds", "animals"],
      r: "Proverbs 12:10; Genesis 1:24-25; Psalm 104:24-25; Matthew 6:26; Job 12:7-10; Psalm 36:6; Luke 12:6; Isaiah 11:6-9; Numbers 22:28-33; Genesis 9:9-10" },
    { id: "elderly", n: "Growing old", k: ["aging", "old age", "elderly", "grey hair", "retirement"], w: ["old", "age", "gray", "grey", "years"],
      r: "Isaiah 46:4; Psalm 71:9; Psalm 92:12-15; Proverbs 16:31; 2 Corinthians 4:16; Job 12:12; Psalm 71:18; Titus 2:2-3; Leviticus 19:32; Proverbs 20:29" },
    { id: "angels", n: "Angels", k: ["angel", "guardian angel"], w: ["angel", "angels"],
      r: "Psalm 91:11-12; Hebrews 1:14; Hebrews 13:2; Matthew 18:10; Luke 15:10; Psalm 34:7; Revelation 5:11; Daniel 6:22; Luke 2:13-14; Matthew 26:53" },
    { id: "christmas", n: "Christmas (the birth of Jesus)", k: ["birth of jesus", "nativity", "christmas story"], w: ["born", "manger", "bethlehem", "child"],
      r: "Luke 2:1-20; Isaiah 9:6-7; Matthew 1:18-25; Isaiah 7:14; Micah 5:2; John 1:14; Matthew 2:1-12; Galatians 4:4-5; Luke 1:26-38; Philippians 2:6-8" },
    { id: "easter", n: "Easter (the resurrection)", k: ["resurrection", "risen", "empty tomb", "cross", "crucifixion", "good friday"], w: ["risen", "resurrection", "cross", "tomb"],
      r: "1 Corinthians 15:3-8; Matthew 28:5-7; John 11:25-26; Romans 6:4-5; Isaiah 53:5; Luke 24:1-8; John 20:1-18; 1 Peter 1:3; Romans 10:9; Philippians 3:10-11" },
    { id: "faithfulness", n: "Being faithful", k: ["loyal", "loyalty", "commitment", "faithful"], w: ["faithful", "steadfast"],
      r: "Proverbs 3:3-4; Galatians 5:22; Matthew 25:21; Luke 16:10; 1 Corinthians 4:2; Revelation 2:10; Proverbs 28:20; 2 Timothy 2:13; Hebrews 10:23; Lamentations 3:22-23" },
    { id: "judging", n: "Judging others", k: ["judge others", "judgmental", "hypocrisy", "hypocrite"], w: ["judge", "judged", "hypocrite"],
      r: "Matthew 7:1-5; Luke 6:37; Romans 2:1; James 4:11-12; John 7:24; Romans 14:10-13; John 8:7; 1 Corinthians 4:5; Galatians 6:1; Matthew 23:27-28" }
  ];

  // ---------- the name of God (YHWH, the Tetragrammaton) and the name of Jesus ----------
  // Each version marks the Tetragrammaton in its own way, so it can be told apart from "Lord" (Hebrew Adonai) and "God" (Elohim):
  //  KJV, BSB: LORD (printed in small capitals), GOD after "Lord" (Adonai YHWH), JEHOVAH (KJV 4 times), Jah (Psalm 68:4)
  //  WEB: Yahweh, Yah · ASV, YLT, Darby: Jehovah, JEHOVAH, Jah / JAH.  NT quotes of the Old Testament keep the version's marking.
  //  Left alone: "LORD OF LORDS" (Revelation 19:16, a title), "UNKNOWN GOD" (Acts 17:23) and GOD = Elohim in capital-letter
  //  titles ("THE LORD THY GOD", Deuteronomy 28:58). KJV Isaiah 12:2 / 26:4 "LORD JEHOVAH" = Hebrew Yah YHWH, so that LORD is the short form.
  var GOD_OPTS = [
    { id: "", n: "As printed (LORD, Yahweh, Jehovah…)" }, { id: "lord", n: "LORD (small capitals)", full: "LORD", short: "LORD", say: "Lord" },
    { id: "yhwh", n: "YHWH", full: "YHWH", short: "YAH", say: "Yahweh" }, { id: "yhvh", n: "YHVH", full: "YHVH", short: "YAH", say: "Yahweh" },
    { id: "heb", n: "יהוה (Hebrew letters)", full: "יהוה", short: "יה", say: "Yahweh" }, { id: "yahweh", n: "Yahweh", full: "Yahweh", short: "Yah", say: "Yahweh" },
    { id: "jehovah", n: "Jehovah", full: "Jehovah", short: "Jah", say: "Jehovah" }, { id: "iam", n: "I AM (the meaning)", full: "I AM", short: "I AM", say: "I am" }
  ];
  var JESUS_OPTS = [
    { id: "", n: "Jesus (as printed)" }, { id: "yeshua", n: "Yeshua", full: "Yeshua", say: "Yeshua" }, { id: "yehoshua", n: "Yehoshua", full: "Yehoshua", say: "Yehoshua" },
    { id: "heb", n: "ישוע (Hebrew letters)", full: "ישוע", say: "Yeshua" }, { id: "saves", n: "YHWH Saves (the meaning)", full: "YHWH Saves", say: "Yahweh saves" },
    { id: "iamsaves", n: "I AM Saves", full: "I AM Saves", say: "I am saves" }
  ];
  var NAME_WORDS = {
    kjv: { LORD: "f", GOD: "f", JEHOVAH: "f", Jehovah: "f", Jah: "s", JAH: "s" }, bsb: { LORD: "f", GOD: "f" },
    web: { Yahweh: "f", Yah: "s" }, asv: { Jehovah: "f", JEHOVAH: "f", Jah: "s", JAH: "s" },
    ylt: { Jehovah: "f", JEHOVAH: "f", Jah: "s", JAH: "s" }, dby: { Jehovah: "f", JEHOVAH: "f", Jah: "s", JAH: "s" }
  };
  function optOf(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }
  // split a verse into [{t}] text pieces and [{t, k: "god"|"jesus", f: full/short, w: original word}] name pieces
  function names(text, ver) {
    var map = NAME_WORDS[ver] || NAME_WORDS.kjv, out = [], last = 0, m;
    var re = /\b(LORD|GOD|JEHOVAH|Jehovah|Yahweh|Yah|Jah|JAH|Jesus|JESUS)\b/g;
    text = String(text || "");
    while ((m = re.exec(text))) {
      var w = m[1], k = null, f = "";
      if (w === "Jesus" || w === "JESUS") k = "jesus";
      else if (map[w]) {
        var after = text.slice(re.lastIndex, re.lastIndex + 10), before = text.slice(Math.max(0, m.index - 8), m.index);
        if (w === "LORD" && /^ OF LORDS/.test(after)) continue;
        if (w === "GOD" && /(UNKNOWN|THY|YOUR|OUR|MY) $/.test(before)) continue;
        k = "god"; f = map[w];
        if (w === "LORD" && /^ JEHOVAH/.test(after)) f = "s";
      }
      if (!k) continue;
      if (m.index > last) out.push({ t: text.slice(last, m.index) });
      out.push({ t: w, k: k, f: f, w: w });
      last = re.lastIndex;
    }
    if (last < text.length) out.push({ t: text.slice(last) });
    return out;
  }
  // what a name piece becomes with the reader's choice (god / jesus option ids); "" = as printed
  function nameShown(p, godId, jesusId, say) {
    if (!p.k) return p.t;
    var o = p.k === "god" ? optOf(GOD_OPTS, godId) : optOf(JESUS_OPTS, jesusId);
    if (!o.id) return p.w;
    if (say) return p.k === "god" && p.f === "s" && o.id !== "lord" && o.id !== "iam" ? (o.id === "jehovah" ? "Jah" : "Yah") : o.say;
    var r = p.k === "god" ? (p.f === "s" ? o.short : o.full) : o.full;
    if (p.k === "jesus" && p.w === "JESUS" && !/[^\x00-\x7f]/.test(r)) r = r.toUpperCase();
    return r;
  }
  // pieces with the reader's choice applied: {t, k?, w?, s (shown text)}; "the LORD" -> "YHWH" (the "the" is dropped for a name)
  function nameParts(text, ver, godId, jesusId, say) {
    var ps = names(text, ver);
    ps.forEach(function (p, i) {
      p.s = nameShown(p, godId, jesusId, say);
      if (p.k === "god" && godId && godId !== "lord" && (p.w === "LORD" || p.w === "GOD") && i && !ps[i - 1].k)
        ps[i - 1].t = ps[i - 1].t.replace(/\b[Tt]he $/, "");
    });
    ps.forEach(function (p) { if (!p.k) p.s = p.t; });
    return ps;
  }
  function nameText(text, ver, godId, jesusId, say) {
    if (!godId && !jesusId) return String(text || "");
    return nameParts(text, ver, godId, jesusId, say).map(function (p) { return p.s; }).join("");
  }
  // how many times the name pieces occur in one version ([book][chapter][verse] array): {god, godShort, jesus, byWord}
  function nameCounts(bible, ver) {
    var c = { god: 0, godShort: 0, jesus: 0, byWord: {} };
    bible.forEach(function (bk) { bk.forEach(function (ch) { ch.forEach(function (v) { names(v, ver).forEach(function (p) {
      if (!p.k) return;
      if (p.k === "jesus") c.jesus++; else if (p.f === "s") c.godShort++; else c.god++;
      c.byWord[p.w] = (c.byWord[p.w] || 0) + 1;
    }); }); }); });
    return c;
  }

  var api = {
    setIndex: setIndex, books: function () { return BOOKS; }, index: function () { return IDX; },
    bookAt: bookAt, chapters: chapters, verses: verses, parseRefs: parseRefs, parseOne: parseOne, refText: refText, expand: expand,
    refKey: refKey, keyRef: keyRef, xrefs: xrefs, stem: stem, words: words, plain: plain, understand: understand, topicText: topicText,
    findTopic: findTopic, Searcher: Searcher, marks: marks, scopeBooks: scopeBooks, SCOPES: SCOPES,
    aiRefs: aiRefs, AI_SYS: AI_SYS, promptExplain: promptExplain, promptFind: promptFind, votd: votd, VOTD: VOTD, TOPICS: TOPICS,
    GOD_OPTS: GOD_OPTS, JESUS_OPTS: JESUS_OPTS, NAME_WORDS: NAME_WORDS, names: names, nameShown: nameShown, nameParts: nameParts, nameText: nameText, nameCounts: nameCounts
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.MESBible = api;
})(typeof window !== "undefined" ? window : globalThis);

/* Tetragrammaton (mes.fm/tetragrammaton): the "try it" box swaps the name in a few KJV verses with MESBible.nameText (the same rules as the reader). */
(function () {
  "use strict";
  var B = window.MESBible, root = document.getElementById("tg"); if (!B || !root) return;
  var KEY = "mes-bible:v1", S = {};
  try { S = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
  var VERSES = [
    ["Psalm 23:1", "The LORD [is] my shepherd; I shall not want."],
    ["Exodus 3:15", "And God said moreover unto Moses, Thus shalt thou say unto the children of Israel, The LORD God of your fathers, the God of Abraham, the God of Isaac, and the God of Jacob, hath sent me unto you: this [is] my name for ever, and this [is] my memorial unto all generations."],
    ["Psalm 83:18", "That [men] may know that thou, whose name alone [is] JEHOVAH, [art] the most high over all the earth."],
    ["Psalm 110:1", "The LORD said unto my Lord, Sit thou at my right hand, until I make thine enemies thy footstool."],
    ["Matthew 1:21", "And she shall bring forth a son, and thou shalt call his name JESUS: for he shall save his people from their sins."],
    ["John 8:58", "Jesus said unto them, Verily, verily, I say unto you, Before Abraham was, I am."]
  ];
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  var g = document.getElementById("tg-g"), j = document.getElementById("tg-j");
  g.innerHTML = B.GOD_OPTS.map(function (o) { return '<option value="' + o.id + '">' + esc(o.n) + "</option>"; }).join("");
  j.innerHTML = B.JESUS_OPTS.map(function (o) { return '<option value="' + o.id + '">' + esc(o.n) + "</option>"; }).join("");
  g.value = S.gname || "yhwh"; j.value = S.jname || "";
  function piece(p) {
    var on = p.k === "god" ? !!g.value : !!j.value, s = p.s, heb = /[\u0590-\u05ff]/.test(s);
    var t = p.k === "god" && (!g.value || g.value === "lord") && /^[A-Z]{3,}$/.test(s) ? esc(s[0]) + "<small>" + esc(s.slice(1)) + "</small>" : esc(s);
    return '<span class="tg-nm' + (on ? " is-on" : "") + (p.k === "jesus" ? " tg-nm--j" : "") + '"' + (heb ? ' lang="he" dir="rtl"' : "") + ' title="KJV prints: ' + esc(p.w) + '">' + t + "</span>";
  }
  function draw() {
    document.getElementById("tg-verses").innerHTML = VERSES.map(function (v) {
      var h = B.nameParts(v[1], "kjv", g.value, j.value).map(function (p) { return p.k ? piece(p) : esc(p.s).replace(/\[([^\]]*)\]/g, "<i>$1</i>"); }).join("");
      return '<p class="tg-v"><b>' + esc(v[0]) + "</b> " + h + "</p>";
    }).join("");
    var q = []; if (g.value) q.push("name=" + g.value); if (j.value) q.push("jname=" + j.value);
    document.getElementById("tg-open").href = "/bible" + (q.length ? "?" + q.join("&") : "");
  }
  function save() { try { var cur = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; cur.gname = g.value; cur.jname = j.value; localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) {} }
  g.addEventListener("change", function () { save(); draw(); });
  j.addEventListener("change", function () { save(); draw(); });
  draw();
})();
