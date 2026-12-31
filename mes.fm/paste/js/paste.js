/* MES Text Viewer -- pure helpers (window.MESText; node: require). Used by app.js on mes.fm/text.
   decode(bytes, enc?)  -> {text, enc, bom}    UTF-8 / UTF-16 by byte-order mark, else UTF-8 if it decodes, else windows-1252
   info(name, text)     -> {kind, lang, label} kind: rtf | md | html | csv | tsv | json | code | text; lang = highlight.js language
   rtfToHtml(rtf)       -> {html, text}      own RTF reader: paragraphs, bold / italic / underline / strike / super / sub, sizes,
                                             colours, alignment, tables, \uN and \'hh characters; skips fonts, styles, pictures, info
   parseCsv(text, sep)  -> rows (array of arrays), RFC 4180 quotes; guessSep(text)
   stats(text)          -> {lines, words, chars}
   shouldUnwrap(text)   -> true when the lines look hard-wrapped (an old e-text, an email): the reading view then joins them
   splitHtmlLines(html) -> array of HTML strings, one per line, with open <span>s closed and reopened (highlighted code with line numbers)
   escapeHtml, linkify */
(function (root) {
  "use strict";

  // ---------- decoding ----------
  var CP1252 = { 0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x2c6, 0x89: 0x2030, 0x8a: 0x160, 0x8b: 0x2039, 0x8c: 0x152, 0x8e: 0x17d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x2dc, 0x99: 0x2122, 0x9a: 0x161, 0x9b: 0x203a, 0x9c: 0x153, 0x9e: 0x17e, 0x9f: 0x178 };
  function cp1252(b) { var out = ""; for (var i = 0; i < b.length; i += 8192) { var chunk = []; for (var j = i; j < Math.min(b.length, i + 8192); j++) chunk.push(CP1252[b[j]] || b[j]); out += String.fromCharCode.apply(null, chunk); } return out; }
  function td(enc, b, fatal) { return new TextDecoder(enc, { fatal: !!fatal }).decode(b); }
  function decode(bytes, enc) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var bom = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? "utf-8" : b[0] === 0xff && b[1] === 0xfe ? "utf-16le" : b[0] === 0xfe && b[1] === 0xff ? "utf-16be" : "";
    if (enc && enc !== "auto") {
      if (enc === "windows-1252") return { text: cp1252(b), enc: enc, bom: bom };
      try { return { text: td(enc, bom && enc === bom ? b.subarray(bom === "utf-8" ? 3 : 2) : b), enc: enc, bom: bom }; } catch (e) { /* unknown label: fall through */ }
    }
    if (bom) return { text: td(bom, b.subarray(bom === "utf-8" ? 3 : 2)), enc: bom, bom: bom };
    try { return { text: td("utf-8", b, true), enc: "utf-8", bom: "" }; } catch (e) { return { text: cp1252(b), enc: "windows-1252", bom: "" }; }
  }
  /* The way back (2026-12-23): an edited file is written as it was found: same line endings, same characters, same byte-order mark.
     eolOf = the line ending most lines have; toLf = the text as an edit box holds it (\n only); withEol puts the file's own back. */
  function eolOf(t) { t = String(t || ""); var rn = (t.match(/\r\n/g) || []).length, r = (t.match(/\r(?!\n)/g) || []).length, n = (t.match(/\n/g) || []).length - rn; return rn && rn >= n && rn >= r ? "\r\n" : r > n ? "\r" : "\n"; }
  function toLf(t) { return String(t || "").replace(/\r\n?/g, "\n"); }
  function withEol(t, eol) { t = toLf(t); return eol && eol !== "\n" ? t.replace(/\n/g, eol) : t; }
  var TABLES = {};
  function tableOf(enc) {   // letter -> bytes for a one or two byte character set, made by reading every byte (pair) once
    if (TABLES[enc]) return TABLES[enc]; var m = new Map(), i, j, c, d;
    if (enc === "windows-1252") { for (i = 0; i < 256; i++) m.set(cp1252([i]), [i]); return (TABLES[enc] = m); }
    d = new TextDecoder(enc); for (i = 0; i < 256; i++) { c = d.decode(new Uint8Array([i])); if (c.length === 1 && c !== "\ufffd" && !m.has(c)) m.set(c, [i]); }
    if (/^(shift_jis|gbk|big5|euc-kr)$/.test(enc)) for (i = 0x81; i < 0xff; i++) for (j = 0x40; j < 0xff; j++) { c = d.decode(new Uint8Array([i, j])); if (c.length === 1 && c !== "\ufffd" && !m.has(c)) m.set(c, [i, j]); }
    return (TABLES[enc] = m);
  }
  /* encode(text, enc, bom) -> {bytes, enc}: enc comes back as "utf-8" when the text has a letter the old character set can't hold */
  function encode(text, enc, bom) {
    var t = String(text == null ? "" : text), out, i, k = 0;
    if (enc === "utf-16le" || enc === "utf-16be") {
      out = new Uint8Array(t.length * 2 + (bom ? 2 : 0)); var be = enc === "utf-16be"; if (bom) { out[0] = be ? 0xfe : 0xff; out[1] = be ? 0xff : 0xfe; k = 2; }
      for (i = 0; i < t.length; i++, k += 2) { var u = t.charCodeAt(i); out[k + (be ? 1 : 0)] = u & 255; out[k + (be ? 0 : 1)] = u >> 8; }
      return { bytes: out, enc: enc };
    }
    if (enc && enc !== "utf-8" && enc !== "auto") {
      try {
        var tb = tableOf(enc), arr = [], ok = true;
        for (i = 0; i < t.length; i++) { var b = tb.get(t[i]); if (!b) { ok = false; break; } arr.push(b[0]); if (b.length > 1) arr.push(b[1]); }
        if (ok) return { bytes: Uint8Array.from(arr), enc: enc };
      } catch (e) { /* unknown name: UTF-8 */ }
      return { bytes: new TextEncoder().encode(t), enc: "utf-8" };
    }
    var u8 = new TextEncoder().encode(t); if (bom) { out = new Uint8Array(u8.length + 3); out.set([0xef, 0xbb, 0xbf]); out.set(u8, 3); u8 = out; }
    return { bytes: u8, enc: "utf-8" };
  }

  // ---------- what kind of file ----------
  var LANG = {
    js: "javascript", mjs: "javascript", cjs: "javascript", jsx: "javascript", ts: "typescript", tsx: "typescript", json: "json", jsonl: "json", ndjson: "json", geojson: "json",
    py: "python", pyw: "python", rb: "ruby", php: "php", java: "java", kt: "kotlin", kts: "kotlin", c: "c", h: "c", cc: "cpp", cpp: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp",
    cs: "csharp", go: "go", rs: "rust", swift: "swift", m: "objectivec", mm: "objectivec", scala: "scala", sql: "sql", sh: "bash", bash: "bash", zsh: "bash", fish: "bash",
    ps1: "powershell", psm1: "powershell", bat: "dos", cmd: "dos", pl: "perl", pm: "perl", r: "r", lua: "lua", dart: "dart", vue: "xml", svelte: "xml",
    yaml: "yaml", yml: "yaml", toml: "ini", ini: "ini", cfg: "ini", conf: "ini", properties: "properties", env: "bash", xml: "xml", svg: "xml", xhtml: "xml", plist: "xml",
    rss: "xml", atom: "xml", opml: "xml", kml: "xml", gpx: "xml", html: "xml", htm: "xml", css: "css", scss: "scss", sass: "scss", less: "less", tex: "latex", bib: "latex",
    diff: "diff", patch: "diff", dockerfile: "dockerfile", makefile: "makefile", mk: "makefile", gradle: "gradle", cmake: "cmake", asm: "x86asm", s: "x86asm",
    hs: "haskell", elm: "elm", ex: "elixir", exs: "elixir", erl: "erlang", clj: "clojure", cljs: "clojure", lisp: "lisp", scm: "scheme", ml: "ocaml", fs: "fsharp",
    jl: "julia", nim: "nim", zig: "zig", pas: "delphi", f: "fortran", f90: "fortran", vb: "vbnet", vbs: "vbscript", graphql: "graphql", gql: "graphql", proto: "protobuf",
    tf: "ini", hcl: "ini", nix: "nix", v: "verilog", vhd: "vhdl", vhdl: "vhdl", md: "markdown", markdown: "markdown", log: "accesslog", srt: "plaintext", vtt: "plaintext", reg: "ini", inf: "ini", ics: "plaintext", vcf: "plaintext"
  };
  var KIND_LABEL = { rtf: "Rich text (RTF)", md: "Markdown", html: "Web page (HTML)", csv: "Spreadsheet (CSV)", tsv: "Spreadsheet (TSV)", json: "JSON data", code: "Code", text: "Plain text" };
  function extOf(name) { var n = String(name || "").toLowerCase(), base = n.split(/[\\/]/).pop(); if (/^(dockerfile|makefile)$/.test(base)) return base; var m = /\.([a-z0-9]+)$/.exec(base); return m ? m[1] : ""; }
  function info(name, text) {
    var ext = extOf(name), t = String(text || ""), head = t.slice(0, 2000), kind, lang = LANG[ext] || "";
    if (/^\s*\{\\rtf/.test(head) || ext === "rtf") kind = "rtf";
    else if (ext === "md" || ext === "markdown" || ext === "mdown" || ext === "mkd") kind = "md";
    else if (ext === "html" || ext === "htm" || ext === "xhtml" || (!ext && /^\s*(<!doctype html|<html)/i.test(head))) kind = "html";
    else if (ext === "csv") kind = "csv";
    else if (ext === "tsv" || ext === "tab") kind = "tsv";
    else if (ext === "json" || ext === "geojson" || (!ext && /^\s*[\[{]/.test(head) && isJson(t))) kind = "json";
    else if (lang && lang !== "plaintext" && lang !== "accesslog") kind = "code";
    else if (!ext && /^#!/.test(head)) { kind = "code"; lang = /python/.test(head.split("\n")[0]) ? "python" : /node/.test(head.split("\n")[0]) ? "javascript" : "bash"; }
    else if (!ext && looksMarkdown(head)) kind = "md";
    else kind = "text";
    if (kind === "md") lang = "markdown"; if (kind === "json") lang = "json"; if (kind === "html") lang = "xml";
    return { kind: kind, lang: lang, ext: ext, label: kind === "code" ? (lang ? (NICE[lang] || lang.charAt(0).toUpperCase() + lang.slice(1)) + " code" : "Code") : KIND_LABEL[kind] };
  }
  var NICE = { javascript: "JavaScript", typescript: "TypeScript", csharp: "C#", cpp: "C++", objectivec: "Objective-C", php: "PHP", sql: "SQL", css: "CSS", scss: "SCSS", xml: "XML", yaml: "YAML", ini: "Settings (INI)", bash: "Shell", powershell: "PowerShell", dos: "Batch", x86asm: "Assembly", latex: "LaTeX", vbnet: "VB.NET", graphql: "GraphQL", fsharp: "F#", ocaml: "OCaml" };
  function isJson(t) { if (t.length > 5e6) return false; try { JSON.parse(t); return true; } catch (e) { return false; } }
  function looksMarkdown(h) { var n = 0; if (/^#{1,6} \S/m.test(h)) n++; if (/^\s*[-*] \S/m.test(h)) n++; if (/\[[^\]]+\]\([^)]+\)/.test(h)) n++; if (/^```/m.test(h)) n++; if (/\*\*[^*]+\*\*/.test(h)) n++; return n >= 2; }

  // ---------- RTF ----------
  var SKIP = { fonttbl: 1, colortbl: 0, stylesheet: 1, info: 1, pict: 1, object: 1, header: 1, headerl: 1, headerr: 1, headerf: 1, footer: 1, footerl: 1, footerr: 1, footerf: 1,
    themedata: 1, datastore: 1, latentstyles: 1, xmlnstbl: 1, listtable: 1, listoverridetable: 1, rsidtbl: 1, generator: 1, mmathPr: 1, filetbl: 1, revtbl: 1, pgdsctbl: 1,
    colorschememapping: 1, fldinst: 1, field: 0, fldrslt: 0, bkmkstart: 1, bkmkend: 1, protusertbl: 1, xe: 1, tc: 1, private: 1, blipuid: 1, wgrffmtfilter: 1, docvar: 1,
    footnote: 1, annotation: 1, atnid: 1, atnauthor: 1, nonshppict: 1, shppict: 0, shpinst: 1, sp: 1, sn: 1, sv: 1, title: 1, author: 1, operator: 1, company: 1, listpicture: 1, defchp: 1, defpap: 1, ftnsep: 1, ftnsepc: 1, aftnsep: 1, aftnsepc: 1 };
  var SYM = { emdash: "—", endash: "–", lquote: "‘", rquote: "’", ldblquote: "“", rdblquote: "”", bullet: "•", emspace: " ", enspace: " ", qmspace: " ", zwj: "‍", zwnj: "‌", ltrmark: "‎", rtlmark: "‏" };
  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function byteDecoder(cp) {
    if (!cp || cp === 1252) return function (n) { return String.fromCharCode(CP1252[n] || n); };
    var dec = null; try { dec = new TextDecoder("windows-" + cp); } catch (e) { try { dec = new TextDecoder(cp === 10000 ? "macintosh" : "cp" + cp); } catch (e2) { dec = null; } }
    return function (n) { return dec ? dec.decode(new Uint8Array([n])) : String.fromCharCode(n); };
  }
  function rtfToHtml(src) {
    src = String(src || "");
    var st = { b: 0, i: 0, u: 0, s: 0, sup: 0, sub: 0, fs: 24, cf: 0, skip: 0, uc: 1, dest: "" }, stack = [], colors = [], colorBuf = null, cp = 1252, bytes = byteDecoder(1252);
    var paras = [], runs = [], para = { align: "" }, plainOut = [], ucSkip = 0;
    var table = null, row = null, cell = null, inTbl = false, rowsDone = [];
    function push(text) {
      if (st.skip || !text) return;
      if (st.dest === "colortbl") return;
      var last = runs[runs.length - 1], key = st.b + "|" + st.i + "|" + st.u + "|" + st.s + "|" + st.sup + "|" + st.sub + "|" + st.fs + "|" + st.cf;
      if (last && last.key === key) last.t += text; else runs.push({ key: key, t: text, b: st.b, i: st.i, u: st.u, s: st.s, sup: st.sup, sub: st.sub, fs: st.fs, cf: st.cf });
    }
    function runHtml(r) {
      var h = escapeHtml(r.t).replace(/\t/g, " ").replace(/\n/g, "<br>"), sty = [];
      if (r.fs && r.fs !== 24) sty.push("font-size:" + (Math.round(r.fs / 24 * 100) / 100) + "em");
      if (r.cf && colors[r.cf]) sty.push("color:" + colors[r.cf]);
      if (sty.length) h = '<span style="' + sty.join(";") + '">' + h + "</span>";
      if (r.b) h = "<b>" + h + "</b>"; if (r.i) h = "<i>" + h + "</i>"; if (r.u) h = "<u>" + h + "</u>"; if (r.s) h = "<s>" + h + "</s>";
      if (r.sup) h = "<sup>" + h + "</sup>"; else if (r.sub) h = "<sub>" + h + "</sub>";
      return h;
    }
    function endPara(force) {
      var text = runs.map(function (r) { return r.t; }).join("");
      if (!force && !runs.length) { if (!inTbl) { if (table) flushTable(); paras.push({ html: "", text: "" }); } return; }
      var maxFs = runs.reduce(function (m, r) { return /\S/.test(r.t) ? Math.max(m, r.fs || 24) : m; }, 0), allBold = runs.every(function (r) { return r.b || !/\S/.test(r.t); });
      var tag = "p";
      if (text.length < 120 && /\S/.test(text) && (maxFs >= 36 || (maxFs >= 28 && allBold))) tag = maxFs >= 40 ? "h1" : maxFs >= 32 ? "h2" : "h3";
      var html = runs.map(function (r) { return tag === "p" ? runHtml(r) : runHtml(Object.assign({}, r, { fs: 24, b: 0 })); }).join("");   // a heading takes its size from the heading style
      var al = para.align ? ' style="text-align:' + para.align + '"' : "";
      var p = { html: "<" + tag + al + ">" + (html || "&nbsp;") + "</" + tag + ">", text: text };
      if (inTbl) { cell = cell || []; cell.push(p); } else { if (table) flushTable(); paras.push(p); }
      plainOut.push(text); runs = [];
    }
    var i = 0, n = src.length;
    while (i < n) {
      var c = src[i];
      if (c === "{") { stack.push(Object.assign({}, st)); i++; continue; }
      if (c === "}") { if (st.dest === "colortbl" && colorBuf) colorBuf = null; st = stack.pop() || st; i++; continue; }
      if (c === "\\") {
        var nx = src[i + 1];
        if (nx === "'") { var hx = parseInt(src.substr(i + 2, 2), 16); i += 4; if (ucSkip > 0) { ucSkip--; continue; } if (!isNaN(hx)) push(bytes(hx)); continue; }
        if (nx === "\\" || nx === "{" || nx === "}") { i += 2; if (ucSkip > 0) { ucSkip--; continue; } push(nx); continue; }
        if (nx === "~") { i += 2; push(" "); continue; }
        if (nx === "_") { i += 2; push("‑"); continue; }
        if (nx === "-") { i += 2; continue; }
        if (nx === "*") { st.skip = 1; i += 2; continue; }
        if (nx === "\n" || nx === "\r") { i += 2; if (!st.skip) endPara(); continue; }
        var m = /^([a-zA-Z]{1,32})(-?\d{1,10})? ?/.exec(src.substr(i + 1, 48));
        if (!m) { i += 2; continue; }
        i += 1 + m[0].length;
        var w = m[1], arg = m[2] !== undefined ? parseInt(m[2], 10) : null;
        if (ucSkip > 0 && w !== "u") { ucSkip--; continue; }
        if (SKIP[w] === 1) { st.skip = 1; continue; }
        if (w === "colortbl") { st.dest = "colortbl"; colorBuf = {}; continue; }
        if (st.dest === "colortbl") { if (w === "red") colorBuf.r = arg; else if (w === "green") colorBuf.g = arg; else if (w === "blue") colorBuf.b = arg; continue; }
        if (st.skip) continue;
        switch (w) {
          case "ansicpg": cp = arg; bytes = byteDecoder(arg); break;
          case "mac": cp = 10000; bytes = byteDecoder(10000); break;
          case "par": case "sect": case "page": endPara(); break;
          case "line": push("\n"); break;
          case "tab": push("\t"); break;
          case "pard": para = { align: "" }; inTbl = false; break;
          case "intbl": inTbl = true; break;
          case "ql": para.align = ""; break; case "qc": para.align = "center"; break; case "qr": para.align = "right"; break; case "qj": para.align = "justify"; break;
          case "plain": st.b = st.i = st.u = st.s = st.sup = st.sub = 0; st.fs = 24; st.cf = 0; break;
          case "b": st.b = arg === 0 ? 0 : 1; break;
          case "i": st.i = arg === 0 ? 0 : 1; break;
          case "ul": case "uld": case "uldb": case "ulw": st.u = arg === 0 ? 0 : 1; break;
          case "ulnone": st.u = 0; break;
          case "strike": case "striked": st.s = arg === 0 ? 0 : 1; break;
          case "super": st.sup = 1; st.sub = 0; break; case "sub": st.sub = 1; st.sup = 0; break; case "nosupersub": st.sup = st.sub = 0; break;
          case "fs": if (arg > 0) st.fs = arg; break;
          case "cf": st.cf = arg || 0; break;
          case "uc": st.uc = arg || 0; break;
          case "u": { var cc = arg < 0 ? arg + 65536 : arg; push(String.fromCharCode(cc)); ucSkip = st.uc; break; }
          case "cell": endPara(true); row = row || []; row.push(cell || []); cell = null; break;
          case "row": if (row) { table = table || []; table.push(row); row = null; } inTbl = false; break;
          default: if (SYM[w]) push(SYM[w]);
        }
        // a table ends at the first paragraph that is not in it
        continue;
      }
      if (c === "\r" || c === "\n") { i++; continue; }
      if (st.dest === "colortbl") { if (c === ";") { colors.push(colorBuf && colorBuf.r != null ? "rgb(" + (colorBuf.r | 0) + "," + (colorBuf.g | 0) + "," + (colorBuf.b | 0) + ")" : null); colorBuf = {}; } i++; continue; }
      // plain text up to the next special character
      var j = i; while (j < n && src[j] !== "\\" && src[j] !== "{" && src[j] !== "}" && src[j] !== "\r" && src[j] !== "\n") j++;
      var txt = src.slice(i, j); i = j;
      if (ucSkip > 0) { var k = Math.min(ucSkip, txt.length); txt = txt.slice(k); ucSkip -= k; }
      push(txt);
    }
    function flushTable() {
      if (!table) return;
      var h = "<table>" + table.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c.map(function (p) { return p.html; }).join("") + "</td>"; }).join("") + "</tr>"; }).join("") + "</table>";
      paras.push({ html: h, text: table.map(function (r) { return r.map(function (c) { return c.map(function (p) { return p.text; }).join(" "); }).join("\t"); }).join("\n") }); table = null;
    }
    if (runs.length) endPara();
    flushTable();
    // drop the run of empty paragraphs at the end and collapse 3+ empty ones in a row
    var out = [], empties = 0;
    paras.forEach(function (p) { if (!p.text && !/<table/.test(p.html)) { empties++; if (empties <= 1) out.push(p); } else { empties = 0; out.push(p); } });
    while (out.length && !out[out.length - 1].text && !/<table/.test(out[out.length - 1].html)) out.pop();
    var colorsUsed = colors.some(Boolean);
    return { html: out.map(function (p) { return p.html || "<p>&nbsp;</p>"; }).join("\n"), text: out.map(function (p) { return p.text; }).join("\n"), colors: colorsUsed, codepage: cp };
  }

  // ---------- CSV ----------
  function guessSep(t) { var line = String(t || "").split(/\r?\n/).slice(0, 5).join("\n"), best = ",", bn = -1; [",", ";", "\t", "|"].forEach(function (s) { var n = line.split(s).length; if (n > bn) { bn = n; best = s; } }); return best; }
  function parseCsv(t, sep, max) {
    t = String(t || ""); sep = sep || guessSep(t); max = max || 1e6;
    var rows = [], row = [], f = "", q = false, i = 0, n = t.length;
    while (i < n) {
      var c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i += 2; continue; } q = false; i++; continue; } f += c; i++; continue; }
      if (c === '"' && f === "") { q = true; i++; continue; }
      if (c === sep) { row.push(f); f = ""; i++; continue; }
      if (c === "\r") { i++; continue; }
      if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; i++; if (rows.length >= max) return rows; continue; }
      f += c; i++;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return rows;
  }

  // ---------- text helpers ----------
  function stats(t) { t = String(t || ""); var m = t.match(/\S+/g); return { lines: t ? t.split(/\r\n|\r|\n/).length : 0, words: m ? m.length : 0, chars: t.length }; }
  function shouldUnwrap(t) {
    var lines = String(t || "").split(/\r?\n/).slice(0, 400).filter(function (l) { return l.trim(); });
    if (lines.length < 12) return false;
    var lens = lines.map(function (l) { return l.length; }).sort(function (a, b) { return a - b; }), med = lens[lens.length >> 1];
    if (med < 50 || med > 90) return false;
    var band = lines.filter(function (l) { return l.length >= med - 18 && l.length <= med + 6; }).length;
    return band / lines.length > 0.6;
  }
  // paragraphs for the reading view: blank lines split paragraphs; single line breaks kept, or joined when unwrap
  function paragraphs(t, unwrap) {
    return String(t || "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n+/).map(function (p) {
      p = p.replace(/^\n+|\n+$/g, "");
      if (!unwrap) return p;
      // keep breaks before list-like lines and very short lines (headings, poems)
      return p.split("\n").reduce(function (acc, l, k, arr) { if (!k) return l; var prev = arr[k - 1]; return acc + (/^\s*([-*•]|\d+[.)])\s/.test(l) || prev.trim().length < 40 ? "\n" : " ") + l.replace(/^\s+/, ""); }, "");
    }).filter(function (p) { return p !== ""; });
  }
  function linkify(escaped) { return escaped.replace(/\b(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]])/g, '<a href="$1" target="_blank" rel="noopener nofollow ugc">$1</a>'); }
  // hljs output can open a <span> on one line and close it on another: close the open ones at each line end and reopen them on the next line
  function splitHtmlLines(html) {
    var out = [], open = [], cur = "", re = /<span[^>]*>|<\/span>|\n|[^<\n]+|</g, m;
    while ((m = re.exec(html))) {
      var tk = m[0];
      if (tk === "\n") { out.push(cur + "</span>".repeat(open.length)); cur = open.join(""); continue; }
      if (tk.charAt(0) === "<" && tk.charAt(1) === "s") open.push(tk); else if (tk === "</span>") open.pop();
      cur += tk;
    }
    out.push(cur + "</span>".repeat(open.length));
    return out;
  }

  /* find (2026-11-23): start offset of every line (\n, \r\n or \r) and the line + column of an offset */
  function lineStarts(t) { var out = [0], re = /\r\n|\r|\n/g, m; t = String(t || ""); while ((m = re.exec(t))) out.push(m.index + m[0].length); return out; }
  function lineCol(starts, off) { var lo = 0, hi = starts.length - 1; while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (starts[mid] <= off) lo = mid; else hi = mid - 1; } return { line: lo, col: off - starts[lo] }; }
  /* TeX in Markdown (2026-11-23, same rules as MES AI's answers): code (``` fences, `inline`) is left alone; $$..$$ and \[..\] = display,
     \(..\) and $..$ = inline ($ only when no space sits just inside the signs and no letter / digit follows, so $5 and $10 stay money).
     pullMath(md) -> {text with MESTEX<n>Z tokens, list: [{tex, d}]}; putMath(html, list, esc) puts <span class="tx-tex"> back. */
  function pullMath(src) {
    var list = [], tok = function (tex, d) { list.push({ tex: tex.trim(), d: d }); return "MESTEX" + (list.length - 1) + "Z"; };
    var parts = String(src).split(/(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]+`)/);
    for (var i = 0; i < parts.length; i += 2) {
      parts[i] = parts[i]
        .replace(/\$\$([\s\S]+?)\$\$/g, function (m, t) { return tok(t, true); })
        .replace(/\\\[([\s\S]+?)\\\]/g, function (m, t) { return tok(t, true); })
        .replace(/\\\(([\s\S]+?)\\\)/g, function (m, t) { return tok(t, false); })
        .replace(/(^|[^\\$\w])\$(?![\s$])([^$\n]*?[^\s\\$])\$(?![\w$])/g, function (m, pre, t) { return pre + tok(t, false); });
    }
    return { text: parts.join(""), list: list };
  }
  function putMath(html, list) {
    function one(x, d) { return d ? '<div class="tx-tex tx-texd" data-tex="' + escapeHtml(x.tex) + '">\\[' + escapeHtml(x.tex) + "\\]</div>" : '<span class="tx-tex tx-texi" data-tex="' + escapeHtml(x.tex) + '">\\(' + escapeHtml(x.tex) + "\\)</span>"; }
    return String(html).replace(/<p>\s*MESTEX(\d+)Z\s*<\/p>/g, function (m, n) { var x = list[+n]; return x ? one(x, true) : m; })
      .replace(/MESTEX(\d+)Z/g, function (m, n) { var x = list[+n]; return x ? one(x, x.d) : m; });
  }
  var api = { pullMath: pullMath, putMath: putMath, lineStarts: lineStarts, lineCol: lineCol, decode: decode, encode: encode, eolOf: eolOf, toLf: toLf, withEol: withEol, info: info, extOf: extOf, rtfToHtml: rtfToHtml, parseCsv: parseCsv, guessSep: guessSep, stats: stats, shouldUnwrap: shouldUnwrap, paragraphs: paragraphs, linkify: linkify, splitHtmlLines: splitHtmlLines, escapeHtml: escapeHtml, isJson: isJson, LANG: LANG };
  root.MESText = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);

/* MES Image Converter helpers -- pure code shared by mes.fm/image-converter and mes.fm/photo-editor (lib_from), node-testable:
 * node tool_apps_src/image-converter-tests.js. Formats, output sizes, file names, a store-only ZIP writer / reader (crc32). */
var MESImg = (function () {
	"use strict";
	var FORMATS = {
		jpg: { mime: "image/jpeg", ext: "jpg", name: "JPEG", lossy: true, alpha: false },
		png: { mime: "image/png", ext: "png", name: "PNG", lossy: false, alpha: true },
		webp: { mime: "image/webp", ext: "webp", name: "WebP", lossy: true, alpha: true }
	};
	function extOf(name) { var m = /\.([A-Za-z0-9]+)$/.exec(name || ""); return m ? m[1].toLowerCase() : ""; }
	function baseName(name) { return String(name || "image").replace(/^.*[\\\/]/, "").replace(/\.[A-Za-z0-9]+$/, "") || "image"; }
	function cleanFileName(s) { return String(s).replace(/[\\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "").slice(0, 150) || "image"; }
	/* output size: mode "keep" | "width" | "height" | "box" | "percent"; never enlarges unless `enlarge` */
	function fitSize(w, h, o) {
		o = o || {}; var mode = o.mode || "keep", s = 1;
		if (mode === "width" && o.w > 0) s = o.w / w;
		else if (mode === "height" && o.h > 0) s = o.h / h;
		else if (mode === "box" && (o.w > 0 || o.h > 0)) s = Math.min(o.w > 0 ? o.w / w : Infinity, o.h > 0 ? o.h / h : Infinity);
		else if (mode === "percent" && o.p > 0) s = o.p / 100;
		if (!o.enlarge && s > 1) s = 1;
		return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), scale: s };
	}
	/* de-duplicate names inside one batch / ZIP: a.jpg, a (2).jpg, a (3).jpg */
	function uniqueName(name, used) {
		var key = name.toLowerCase();
		if (!used[key]) { used[key] = 1; return name; }
		var ext = extOf(name), base = ext ? name.slice(0, -ext.length - 1) : name, n = ++used[key], cand;
		do { cand = base + " (" + n + ")" + (ext ? "." + ext : ""); n++; } while (used[cand.toLowerCase()]);
		used[cand.toLowerCase()] = 1; return cand;
	}
	/* output file name: pattern with {name}, {n} (1-based), {w}, {h}; falls back to name + suffix */
	function outName(pattern, file, n, fmt, w, h) {
		var base = baseName(file);
		var p = (pattern && pattern.indexOf("{") >= 0) ? pattern : (base + (pattern || ""));
		p = p.replace(/\{name\}/g, base).replace(/\{n\}/g, String(n)).replace(/\{w\}/g, String(w || "")).replace(/\{h\}/g, String(h || ""));
		return cleanFileName(p) + "." + FORMATS[fmt].ext;
	}
	function formatBytes(b) {
		if (b < 1024) return b + " B";
		if (b < 1048576) return (b / 1024).toFixed(b < 10240 ? 1 : 0) + " KB";
		return (b / 1048576).toFixed(b < 10485760 ? 2 : 1) + " MB";
	}
	var CRC = null;
	function crc32(u8) {
		if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
		var crc = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) crc = CRC[(crc ^ u8[i]) & 255] ^ (crc >>> 8);
		return (crc ^ 0xFFFFFFFF) >>> 0;
	}
	function utf8(s) { return typeof TextEncoder !== "undefined" ? new TextEncoder().encode(s) : Uint8Array.from(unescape(encodeURIComponent(s)), function (c) { return c.charCodeAt(0); }); }
	/* ZIP, "store" method only (images are already compressed): files = [{name, data: Uint8Array}] -> Uint8Array */
	function zipStore(files, when) {
		var d = when || new Date(), dt = ((d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate()) & 0xFFFF, tm = (d.getHours() << 11 | d.getMinutes() << 5 | (d.getSeconds() >> 1)) & 0xFFFF;
		var parts = [], central = [], offset = 0;
		files.forEach(function (f) {
			var nm = utf8(f.name), crc = crc32(f.data), size = f.data.length;
			var lh = new DataView(new ArrayBuffer(30)); lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
			lh.setUint16(10, tm, true); lh.setUint16(12, dt, true); lh.setUint32(14, crc, true); lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
			parts.push(new Uint8Array(lh.buffer), nm, f.data);
			var ch = new DataView(new ArrayBuffer(46)); ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
			ch.setUint16(12, tm, true); ch.setUint16(14, dt, true); ch.setUint32(16, crc, true); ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, nm.length, true);
			ch.setUint32(42, offset, true);
			central.push(new Uint8Array(ch.buffer), nm);
			offset += 30 + nm.length + size;
		});
		var csize = 0; central.forEach(function (c) { csize += c.length; });
		var end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, offset, true);
		var all = parts.concat(central, [new Uint8Array(end.buffer)]), total = 0; all.forEach(function (p) { total += p.length; });
		var out = new Uint8Array(total), pos = 0; all.forEach(function (p) { out.set(p, pos); pos += p.length; });
		return out;
	}
	/* read a stored-only ZIP (the ones zipStore() writes) -> [{name, data}] ; returns null when it is not one */
	function zipRead(u8) {
		var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), i = u8.length - 22;
		while (i >= 0 && dv.getUint32(i, true) !== 0x06054b50) i--;
		if (i < 0) return null;
		var n = dv.getUint16(i + 10, true), p = dv.getUint32(i + 16, true), out = [], dec = new TextDecoder();
		for (var k = 0; k < n; k++) {
			if (dv.getUint32(p, true) !== 0x02014b50) return null;
			var method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
			if (method !== 0) return null;
			var name = dec.decode(u8.subarray(p + 46, p + 46 + nl)), lnl = dv.getUint16(lo + 26, true), lel = dv.getUint16(lo + 28, true), st = lo + 30 + lnl + lel;
			out.push({ name: name, data: u8.subarray(st, st + csz) });
			p += 46 + nl + el + cl;
		}
		return out;
	}
	/* ---------- hand pictures from one MES tool to another in the same browser (round 10: Photo Editor <-> Compressor <-> Image Converter) ----------
	 * The pictures go through IndexedDB "mes-handoff" (same site, never uploaded) under a random id; the other page is opened with ?handoff=<id> and
	 * takes them (they are deleted when taken, and anything older than an hour is cleared). send() opens the new tab inside the click so pop-up
	 * blockers allow it, then points it at the page once the pictures are stored. */
	var HDB = "mes-handoff";
	function hdb() { return new Promise(function (res, rej) { if (typeof indexedDB === "undefined") { rej(new Error("no IndexedDB")); return; } var r = indexedDB.open(HDB, 1); r.onupgradeneeded = function () { r.result.createObjectStore("h"); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
	function htx(mode, fn) { return hdb().then(function (db) { return new Promise(function (res, rej) { var t = db.transaction("h", mode), st = t.objectStore("h"), out = fn(st); t.oncomplete = function () { db.close(); res(out && out.result !== undefined ? out.result : out); }; t.onerror = function () { db.close(); rej(t.error); }; }); }); }
	function handoffPut(files) {
		var id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10), list = (files || []).map(function (f) { return { name: f.name || "picture.png", type: f.type || (f.blob && f.blob.type) || "image/png", blob: f.blob || f }; });
		return htx("readwrite", function (st) { var c = st.openCursor(); c.onsuccess = function () { var cur = c.result; if (!cur) return; if (!cur.value || Date.now() - cur.value.t > 3600e3) cur.delete(); cur.continue(); }; st.put({ t: Date.now(), files: list }, id); }).then(function () { return id; });
	}
	function handoffTake(id) {
		var got = null; return htx("readwrite", function (st) { var g = st.get(String(id)); g.onsuccess = function () { got = g.result || null; if (got) st.delete(String(id)); }; }).then(function () {
			if (!got) return []; return got.files.map(function (f) { try { return new File([f.blob], f.name, { type: f.type }); } catch (e) { var b = f.blob; b.name = f.name; return b; } });
		});
	}
	/* to = "/photo" | "/compress" | "/image-converter"; files = [File or {blob, name}]. Returns a promise; onBlocked(url) is called when no tab could open. */
	function handoffSend(to, files, onBlocked) {
		var w = null; try { w = window.open("about:blank", "_blank"); } catch (e) {}
		return handoffPut(files).then(function (id) { var url = to + (to.indexOf("?") < 0 ? "?" : "&") + "handoff=" + encodeURIComponent(id); if (w && !w.closed) { try { w.opener = null; } catch (e) {} w.location.href = url; } else if (onBlocked) onBlocked(url); else location.href = url; return id; }, function (e) { if (w) w.close(); throw e; });
	}
	/* the pictures handed to this page (?handoff=<id>), and the address cleaned so a reload doesn't ask again */
	function handoffReceive() {
		if (typeof location === "undefined") return Promise.resolve([]); var m = /[?&]handoff=([\w-]+)/.exec(location.search); if (!m) return Promise.resolve([]);
		try { var u = new URL(location.href); u.searchParams.delete("handoff"); history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash); } catch (e) {}
		return handoffTake(m[1]).catch(function () { return []; });
	}
	var api = { FORMATS: FORMATS, extOf: extOf, baseName: baseName, cleanFileName: cleanFileName, fitSize: fitSize, uniqueName: uniqueName, outName: outName, formatBytes: formatBytes, crc32: crc32, zipStore: zipStore, zipRead: zipRead, handoffPut: handoffPut, handoffTake: handoffTake, handoffSend: handoffSend, handoffReceive: handoffReceive };
	if (typeof module !== "undefined" && module.exports) module.exports = api;
	return api;
})();

/* MESPaste: the rules of mes.fm/paste, shared by the page and the server (mes.fm/api/_paste-lib.js is a byte-identical copy: cp after editing;
   tool_apps_src/paste-tests.js checks). Pure except encrypt / decrypt, which need Web Crypto (browser or node 18+).

   Two kinds of paste:
   - open     {x text, t title, l language}: readable by mes.fm, so it is checked (slurs, link spam) and can have a raw view.
   - private  {d ciphertext, iv, z, kc, s?, i?}: title, text and language are packed and encrypted in the browser with AES-256-GCM. The key is 32
              random bytes that only ever sit in the link after the "#" (browsers never send that part to a server); an optional password is mixed in
              (PBKDF2-SHA256, 600,000 rounds). kc = a hash made from the link key: the server hands the ciphertext out only to someone who has the
              link, so knowing the id alone can't burn a "burn after reading" paste.
   Every paste has an end date, at most a year away. */
(function (root) {
	"use strict";
	var P = {};
	P.MAX_TEXT = 500000;                 // bytes of UTF-8 text in one paste
	P.MAX_CIPHER = 700000;               // base64url characters of a private paste
	P.MAX_TITLE = 120;
	P.MAX_DAYS = 366;
	P.HIVE_MAX = 55000;                  // bytes of a public Hive post (a Hive transaction must stay under 64 KB)
	P.ROUNDS = 600000;
	P.ID_RE = /^[a-z0-9]{8}$/;
	P.HEX_RE = /^[a-f0-9]{32}$/;
	P.REASONS = [["spam", "Spam or scam"], ["malware", "Malware or phishing"], ["personal", "Someone's private information"], ["hate", "Hate or harassment"], ["sexual", "Sexual content"], ["violence", "Violence or threats"], ["copyright", "Copyright"], ["other", "Something else"]];
	P.EXPIRY = [["10m", "10 minutes", 600], ["1h", "1 hour", 3600], ["1d", "1 day", 86400], ["1w", "1 week", 604800], ["1mo", "1 month", 2592000], ["6mo", "6 months", 15768000], ["1y", "1 year", 31536000]];

	/* [id = highlight.js name, label, file ending, words the search box also finds] */
	P.LANGS = [["text", "Plain text", "txt", "none txt prose"], ["markdown", "Markdown", "md", "md readme"], ["apache", "Apache config", "conf", "htaccess"], ["bash", "Bash / shell", "sh", "zsh sh terminal"], ["c", "C", "c", ""], ["cpp", "C++", "cpp", "cxx"],
		["csharp", "C#", "cs", "dotnet"], ["clojure", "Clojure", "clj", ""], ["css", "CSS", "css", "style"], ["dart", "Dart", "dart", "flutter"], ["diff", "Diff / patch", "diff", "git"], ["dockerfile", "Dockerfile", "dockerfile", "docker"],
		["dos", "Batch (Windows)", "bat", "cmd"], ["elixir", "Elixir", "ex", ""], ["fortran", "Fortran", "f90", ""], ["go", "Go", "go", "golang"], ["graphql", "GraphQL", "graphql", ""], ["groovy", "Groovy", "groovy", "gradle"], ["haskell", "Haskell", "hs", ""],
		["http", "HTTP", "http", "headers"], ["ini", "INI / TOML", "ini", "toml conf"], ["java", "Java", "java", ""], ["javascript", "JavaScript", "js", "node jsx"], ["json", "JSON", "json", ""], ["julia", "Julia", "jl", ""], ["kotlin", "Kotlin", "kt", "android"],
		["latex", "LaTeX", "tex", "tex math"], ["less", "Less", "less", ""], ["lua", "Lua", "lua", ""], ["makefile", "Makefile", "mk", "make"], ["matlab", "MATLAB", "m", "octave"], ["nginx", "Nginx", "conf", ""], ["objectivec", "Objective-C", "m", ""],
		["perl", "Perl", "pl", ""], ["php", "PHP", "php", ""], ["pgsql", "PostgreSQL", "sql", "postgres"], ["powershell", "PowerShell", "ps1", "windows"], ["properties", "Properties", "properties", ""], ["python", "Python", "py", ""], ["r", "R", "r", ""], ["ruby", "Ruby", "rb", ""],
		["rust", "Rust", "rs", ""], ["scala", "Scala", "scala", ""], ["scss", "SCSS", "scss", "sass"], ["sql", "SQL", "sql", "mysql sqlite"], ["swift", "Swift", "swift", "ios"], ["typescript", "TypeScript", "ts", "tsx"], ["vbnet", "Visual Basic", "vb", ""], ["vim", "Vim script", "vim", ""],
		["wasm", "WebAssembly", "wat", ""], ["x86asm", "Assembly (x86)", "asm", "nasm"], ["xml", "HTML / XML", "html", "svg web"], ["yaml", "YAML", "yml", ""]];
	var BY = {}; P.LANGS.forEach(function (l) { BY[l[0]] = l; });
	P.okLang = function (l) { return Object.prototype.hasOwnProperty.call(BY, l); };
	P.langName = function (l) { return P.okLang(l) ? BY[l][1] : "Plain text"; };
	P.langExt = function (l) { return P.okLang(l) ? BY[l][2] : "txt"; };
	/** language from a file name, or "" */
	P.langOf = function (name) {
		var b = String(name || "").toLowerCase().split(/[\\/]/).pop(), m = /\.([a-z0-9]+)$/.exec(b), e = m ? m[1] : b;
		var also = { htm: "xml", html: "xml", xml: "xml", svg: "xml", vue: "xml", mjs: "javascript", cjs: "javascript", jsx: "javascript", tsx: "typescript", yaml: "yaml", h: "c", hpp: "cpp", cc: "cpp", toml: "ini", cfg: "ini", zsh: "bash", bash: "bash", markdown: "markdown", patch: "diff", makefile: "makefile", m: "", conf: "", sql: "sql", log: "text", txt: "text", cmd: "dos", psm1: "powershell", gradle: "groovy" };
		if (Object.prototype.hasOwnProperty.call(also, e)) return also[e];
		for (var i = 0; i < P.LANGS.length; i++) if (P.LANGS[i][2] === e) return P.LANGS[i][0];
		return "";
	};
	P.fileName = function (title, lang, ext) {
		var b = String(title || "").replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").replace(/^[.\s-]+|[.\s-]+$/g, "").slice(0, 80) || "paste", e = ext || P.langExt(lang);
		if (e === "dockerfile") return "Dockerfile";
		return new RegExp("\\." + e + "$", "i").test(b) ? b : (ext ? b.replace(/\.[a-z0-9]{1,8}$/i, "") || b : b) + "." + e;
	};

	P.bytes = function (s) { var n = 0, i, c; s = String(s); for (i = 0; i < s.length; i++) { c = s.charCodeAt(i); if (c < 128) n++; else if (c < 2048) n += 2; else if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) { n += 4; i++; } else n += 3; } return n; };
	P.kb = function (n) { return n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + " KB" : (n / 1048576).toFixed(1) + " MB"; };
	P.title = function (s) { return String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim(); };
	/** line ends to \n, control characters out (tab kept). Right-to-left overrides go too: they can make code read differently from what it does */
	P.text = function (s) { return String(s == null ? "" : s).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ""); };
	P.left = function (ms) {
		if (ms <= 0) return "now";
		var m = Math.round(ms / 60000); if (m < 1) return "less than a minute"; if (m < 60) return m + (m === 1 ? " minute" : " minutes");
		var h = Math.round(ms / 3600000); if (h < 36) return h + (h === 1 ? " hour" : " hours");
		var d = Math.round(ms / 86400000); return d < 60 ? d + " days" : Math.round(d / 30.4) + " months";
	};

	/* ---------- checks on open pastes ---------- */
	// slurs only, not swear words (the list of api/poll.js minus "retard", an everyday French word, and the country Niger)
	var BLOCK = /(^|[^a-z])(n+i+gg+(?:e+r+|a+h?|u+h)s?|f+a+g+(?:o+t+)s?|k+i+k+e+s?|s+p+i+c+k?s|w+e+t+b+a+c+k+s?|t+r+a+n+n+(?:y|i+e)s?|g+o+o+k+s?)(?=$|[^a-z])/;
	var LEET = { "1": "i", "!": "i", "|": "i", "3": "e", "0": "o", "@": "a", "4": "a", "$": "s", "5": "s", "7": "t" };
	P.hasSlur = function (t) {
		var s = String(t || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/\S{60,}/g, " ");   // base64 and other long unbroken strings hold any word by chance
		if (BLOCK.test(s)) return true;
		// look-alike characters: only words that also hold real letters, so hex dumps and numbers are left alone
		s = s.replace(/[a-z0-9!|@$]*[a-z][a-z0-9!|@$]*/g, function (w) { return w.length > 12 ? " " : w.replace(/[1!|30@4$57]/g, function (c) { return LEET[c]; }); });
		return BLOCK.test(s);
	};
	var SPAMMY = /\b(casino|viagra|cialis|porn|xxx|escorts?|payday loans?|betting|slot online|judi|togel|sex cams?|onlyfans leak|crack(?:ed)? download|keygen|free (?:robux|v-?bucks|gift ?cards?)|double your (?:btc|bitcoin|crypto)|seo backlinks?|followers? cheap|buy (?:followers|likes))\b/gi;
	/** "" or why an open paste looks like link spam */
	P.linkSpam = function (title, text) {
		var links = String(text).match(/\bhttps?:\/\/[^\s<>"')\]]+/gi) || [];
		if (/https?:\/\/|\bwww\./i.test(title)) return "the title can't hold a link";
		if (!links.length) return "";
		var chars = links.reduce(function (a, l) { return a + l.length; }, 0), solid = String(text).replace(/\s+/g, "").length || 1;
		var words = (String(title) + " " + text).slice(0, 20000).match(SPAMMY) || [];
		if (words.length >= 2) return "it reads like an advert with links";
		if (links.length >= 5 && chars / solid > 0.6) return "it is almost only links";
		if (links.length > 300) return "it has more than 300 links";
		return "";
	};
	/** things people paste by accident: shown as a warning before an open paste is made */
	P.secrets = function (text) {
		var t = String(text), out = [];
		if (/-----BEGIN (?:[A-Z]+ )*PRIVATE KEY/.test(t)) out.push("a private key");
		if (/\bAKIA[0-9A-Z]{16}\b/.test(t)) out.push("an Amazon access key");
		if (/\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,}|xox[abprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35})/.test(t)) out.push("an API key");
		if (/\b5[HJK][1-9A-HJ-NP-Za-km-z]{49}\b/.test(t)) out.push("a Hive or Bitcoin private key");
		if (/\b(?:password|passwd|pwd|secret|api_?key|token)\b["']?\s*[:=]\s*["']?[^\s"']{6,}/i.test(t)) out.push("a password or token");
		if (/\b(?:4\d{3}|5[1-5]\d{2})[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b/.test(t)) out.push("a card number");
		return out;
	};

	/* ---------- what the server accepts ---------- */
	var B64 = /^[A-Za-z0-9_-]+$/;
	/** check a new / edited paste. b = the request, now = ms. returns {rec} or {error} */
	P.clean = function (b, now) {
		var known = { act: 1, id: 1, key: 1, x: 1, t: 1, l: 1, d: 1, iv: 1, z: 1, kc: 1, s: 1, i: 1, e: 1, b: 1, tm: 1, hp: 1 };
		for (var k in b) if (!known[k]) return { error: "unknown field " + String(k).slice(0, 20) };
		if (!Number.isInteger(b.e) || b.e < now + 60000 || b.e > now + P.MAX_DAYS * 86400000) return { error: "pick when it ends: between a minute and a year from now" };
		if (b.b !== undefined && typeof b.b !== "boolean") return { error: "bad burn setting" };
		var rec = { v: 1, e: b.e, b: b.b ? 1 : 0 };
		if (b.d !== undefined) {
			if (b.x !== undefined || b.t !== undefined || b.l !== undefined) return { error: "a private paste must not carry readable text" };
			if (typeof b.d !== "string" || !B64.test(b.d) || b.d.length < 20) return { error: "bad encrypted text" };
			if (b.d.length > P.MAX_CIPHER) return { error: "too big: " + P.kb(P.MAX_TEXT) + " at most" };
			if (typeof b.iv !== "string" || !B64.test(b.iv) || b.iv.length !== 16) return { error: "bad encryption header" };
			if (!P.HEX_RE.test(String(b.kc || ""))) return { error: "bad link check" };
			rec.d = b.d; rec.iv = b.iv; rec.kc = b.kc; rec.z = b.z ? 1 : 0;
			if (b.s !== undefined) {
				if (typeof b.s !== "string" || !B64.test(b.s) || b.s.length !== 22 || !Number.isInteger(b.i) || b.i < 100000 || b.i > 5000000) return { error: "bad password header" };
				rec.s = b.s; rec.i = b.i;
			}
			return { rec: rec };
		}
		if (typeof b.x !== "string") return { error: "nothing to save" };
		if (b.x.length > P.MAX_TEXT) return { error: "too big: " + P.kb(P.MAX_TEXT) + " at most" };
		var x = P.text(b.x), t = P.title(b.t);
		if (!x.trim()) return { error: "nothing to save" };
		if (P.bytes(x) > P.MAX_TEXT) return { error: "too big: " + P.kb(P.MAX_TEXT) + " at most" };
		if (t.length > P.MAX_TITLE) return { error: "the title is too long (" + P.MAX_TITLE + " characters at most)" };
		if (!P.okLang(b.l)) return { error: "unknown language" };
		if (P.hasSlur(t) || P.hasSlur(x)) return { error: "it contains a slur, which open pastes may not have" };
		var sp = P.linkSpam(t, x); if (sp) return { error: "it looks like spam: " + sp };
		rec.x = x; rec.t = t; rec.l = b.l;
		return { rec: rec };
	};

	/* ---------- encryption in the browser ---------- */
	function sub() { return root.crypto.subtle; }
	function u8(s) { return new TextEncoder().encode(s); }
	P.b64u = function (b) { var s = ""; for (var i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
	P.unb64u = function (s) { var t = atob(String(s).replace(/-/g, "+").replace(/_/g, "/")), o = new Uint8Array(t.length); for (var i = 0; i < t.length; i++) o[i] = t.charCodeAt(i); return o; };
	function rnd(n) { var a = new Uint8Array(n); root.crypto.getRandomValues(a); return a; }
	function pipe(bytes, st) { return new Response(new Blob([bytes]).stream().pipeThrough(st)).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
	P.newLinkKey = function () { return P.b64u(rnd(32)); };
	P.okLinkKey = function (k) { return typeof k === "string" && /^[A-Za-z0-9_-]{43}$/.test(k); };
	P.linkCheck = function (lk) { return sub().digest("SHA-256", u8("mes-paste-open|" + lk)).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join("").slice(0, 32); }); };
	/** the first 32 hex characters of a SHA-256: a permanent link's header carries it of linkCheck(), so only a reader can report it */
	P.sha32 = function (s) { return sub().digest("SHA-256", u8(s)).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join("").slice(0, 32); }); };
	function keyFrom(lk, pass, salt, rounds, use) {
		var link = P.unb64u(lk);
		var pw = pass ? sub().importKey("raw", u8(String(pass).normalize("NFC")), "PBKDF2", false, ["deriveBits"]).then(function (k) { return sub().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: rounds }, k, 256); }) : Promise.resolve(new ArrayBuffer(0));
		return pw.then(function (bits) {
			var all = new Uint8Array(link.length + bits.byteLength); all.set(link); all.set(new Uint8Array(bits), link.length);
			return sub().importKey("raw", all, "HKDF", false, ["deriveKey"]);
		}).then(function (k) { return sub().deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: u8("mes-paste/1") }, k, { name: "AES-GCM", length: 256 }, false, use); });
	}
	var AAD = "mes-paste/1";
	/** {t, x, l} -> {d, iv, z, kc, s?, i?}: what is sent. o = {lk, pass, rounds} */
	P.encrypt = function (doc, o) {
		var raw = u8(JSON.stringify({ t: doc.t, x: doc.x, l: doc.l })), iv = rnd(12), salt = o.pass ? rnd(16) : null, rounds = o.rounds || P.ROUNDS, out = { iv: P.b64u(iv), z: 0 };
		return (typeof CompressionStream === "undefined" ? Promise.resolve(null) : pipe(raw, new CompressionStream("deflate-raw"))).then(function (z) {
			if (z && z.length < raw.length) { raw = z; out.z = 1; }
			return Promise.all([keyFrom(o.lk, o.pass, salt, rounds, ["encrypt"]), P.linkCheck(o.lk)]);
		}).then(function (r) {
			out.kc = r[1]; if (salt) { out.s = P.b64u(salt); out.i = rounds; }
			return sub().encrypt({ name: "AES-GCM", iv: iv, additionalData: u8(AAD) }, r[0], raw);
		}).then(function (c) { out.d = P.b64u(new Uint8Array(c)); return out; });
	};
	/** the reverse; rejects with code "key" when the link or password is wrong */
	P.decrypt = function (r, lk, pass) {
		return keyFrom(lk, r.s ? pass : "", r.s ? P.unb64u(r.s) : null, r.i, ["decrypt"]).then(function (k) {
			return sub().decrypt({ name: "AES-GCM", iv: P.unb64u(r.iv), additionalData: u8(AAD) }, k, P.unb64u(r.d));
		}).then(function (b) { b = new Uint8Array(b); return r.z ? pipe(b, new DecompressionStream("deflate-raw")) : b; }, function () { var e = new Error(r.s ? "That password doesn't open it." : "The key in this link doesn't open it. Is the whole link there?"); e.code = "key"; throw e; })
			.then(function (b) { var j = JSON.parse(new TextDecoder().decode(b)); return { t: P.title(j.t).slice(0, P.MAX_TITLE), x: P.text(j.x || ""), l: P.okLang(j.l) ? j.l : "text" }; });
	};

	/* ---------- permanent links: a paste kept on Hive, read at mes.fm/paste/<number> (2026-12-31) ----------
	   The text is one save of MESHiveStore (custom_json "mes_store", app "paste", name "forever"; main_js/hive-store.js writes and unpacks it):
	   header e:0 = public, e:3 = locked with the key in the link. Its address is the number mes.fm gave it, or the id of its last
	   transaction (40 hex characters), which needs no list of mes.fm. Everything here is pure; the server uses it too. */
	P.HV = { id: "mes_store", app: "paste", name: "forever" };
	P.NUM_RE = /^[1-9]\d{0,8}$/; P.TRX_RE = /^[0-9a-f]{40}$/;
	P.hiveLink = function (ref, lk) { return "https://mes.fm/paste/" + ref + (lk ? "#" + lk : ""); };
	/** {ref, lk} from /paste/123#key or /paste/<transaction>#key */
	P.parseHive = function (href) { var m = /\/paste\/([1-9]\d{0,8}|[0-9a-f]{40})\/?(?:\?[^#]*)?(?:#([A-Za-z0-9_-]{43}))?(?:#.*)?$/.exec(String(href)); return m ? { ref: m[1], lk: m[2] || "" } : null; };
	/** our records in a transaction as [account, json] */
	function records(tx) {
		var out = [];
		(tx && Array.isArray(tx.operations) ? tx.operations : []).forEach(function (op) {
			var b = op && op[0] === "custom_json" && op[1]; if (!b || b.id !== P.HV.id || (b.required_auths || []).length || (b.required_posting_auths || []).length !== 1) return;
			var j; try { j = JSON.parse(b.json); } catch (e) { return; }
			if (j && j.v === 1 && j.a === P.HV.app && j.n === P.HV.name) out.push([b.required_posting_auths[0], j]);
		});
		return out;
	}
	/** the start of a permanent paste in its last transaction: {a account, s save id, c pieces, h header, p earlier transactions} or null */
	P.hiveHead = function (tx) {
		var r = records(tx).filter(function (x) { var j = x[1]; return j.i === 0 && j.h && typeof j.h === "object" && /^[0-9a-f]{4,32}$/.test(j.s) && j.c >= 1 && j.c <= 20 && (j.h.e === 0 || j.h.e === 3); })[0]; if (!r) return null;
		var j = r[1], p = Array.isArray(j.h.p) ? j.h.p : []; if (p.length > 3 || !p.every(function (t) { return P.TRX_RE.test(t); })) return null;
		return { a: r[0], s: j.s, c: j.c, h: j.h, p: p };
	};
	/** all its transactions -> what MESHiveStore.unpack() reads */
	P.hiveEntry = function (head, txs) {
		var parts = {}; txs.forEach(function (tx) { records(tx).forEach(function (r) { var j = r[1]; if (r[0] === head.a && j.s === head.s && j.c === head.c && j.i >= 0 && j.i < head.c && typeof j.d === "string" && parts[j.i] === undefined) parts[j.i] = j.d; }); });
		var pay = "", n = 0; for (var i = 0; i < head.c; i++) if (parts[i] !== undefined) { pay += parts[i]; n++; }
		return { app: P.HV.app, name: P.HV.name, s: head.s, header: head.h, complete: n === head.c, payload: n === head.c ? pay : "" };
	};
	/** did the account that saved it sign a "take it down" in this transaction? */
	P.hiveGone = function (tx, account, s) { return records(tx).some(function (r) { return r[0] === account && r[1].x === s; }); };
	/** what was saved -> {t, x, l}, cleaned */
	P.hiveDoc = function (j) { j = j && typeof j === "object" ? j : {}; return { t: P.title(typeof j.t === "string" ? j.t : "").slice(0, P.MAX_TITLE), x: P.text(typeof j.x === "string" ? j.x : ""), l: P.okLang(j.l) ? j.l : "text" }; };
	/** why a public one gets no page here, or "" */
	P.hiveBad = function (d) {
		if (!d.x.trim()) return "there is no text in it";
		if (P.bytes(d.x) > P.MAX_TEXT) return "too big: " + P.kb(P.MAX_TEXT) + " at most";
		if (P.hasSlur(d.t) || P.hasSlur(d.x)) return "it contains a slur, which public pastes may not have";
		var sp = P.linkSpam(d.t, d.x); return sp ? "it looks like spam: " + sp : "";
	};

	/* ---------- a public Hive post whose rewards are burned ---------- */
	P.fence = function (x) { var m = x.match(/`{3,}/g) || [], n = 3; m.forEach(function (s) { n = Math.max(n, s.length + 1); }); return "`".repeat(n); };
	P.permlink = function (title, now, r) {
		var s = P.title(title).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
		return (s ? s + "-" : "paste-") + now.toString(36) + r;
	};
	P.hiveBody = function (doc) {
		var x = doc.x.replace(/\s+$/, ""), f;
		if (doc.l !== "markdown") { f = P.fence(x); x = doc.l === "text" && P.isProse(x) ? x : f + (doc.l === "text" ? "" : doc.l) + "\n" + x + "\n" + f; }
		return x + "\n\n---\nPosted with [MES Paste](https://mes.fm/paste). All rewards of this post are burned (sent to @null).";
	};
	/** the two operations: the post, and its options with 100% of the author reward going to @null */
	P.hiveOps = function (author, doc, permlink) {
		return [["comment", { parent_author: "", parent_permlink: "mespaste", author: author, permlink: permlink, title: P.title(doc.t) || "Untitled paste", body: P.hiveBody(doc),
			json_metadata: JSON.stringify({ app: "mes.fm/1", format: "markdown", tags: ["mespaste", "paste"].concat(doc.l === "text" || doc.l === "markdown" ? [] : ["code"]), mespaste: { v: 1, lang: doc.l } }) }],
		["comment_options", { author: author, permlink: permlink, max_accepted_payout: "1000000.000 HBD", percent_hbd: 10000, allow_votes: true, allow_curation_rewards: true, extensions: [[0, { beneficiaries: [{ account: "null", weight: 10000 }] }]] }]];
	};

	/** where a Hive post can be read: [site, address]; at = author/permlink */
	P.hiveSites = function (at) { return [["PeakD", "peakd.com"], ["InLeo", "inleo.io"], ["Ecency", "ecency.com"], ["Hive.blog", "hive.blog"]].map(function (s) { return [s[0], "https://" + s[1] + "/@" + at]; }); };

	/* ---------- small helpers ---------- */
	/** ordinary sentences rather than code or columns: exported and posted as paragraphs instead of fixed-width lines */
	P.isProse = function (x) {
		var ls = String(x).split("\n").filter(function (l) { return l.trim(); }).slice(0, 400); if (!ls.length) return true;
		var odd = ls.filter(function (l) { return /\t|\S {3,}\S|^ {2,}\S|[{};]\s*$|^\s*(?:#include|import |from |def |function |const |var |let |<\/?[a-z])/.test(l); }).length;
		return odd / ls.length < 0.12;
	};
	/** first and last line that differ between two arrays: only those are drawn again while typing. {from, oldTo, newTo} */
	P.lineDiff = function (a, b) {
		var i = 0, n = Math.min(a.length, b.length), x = a.length, y = b.length;
		while (i < n && a[i] === b[i]) i++;
		while (x > i && y > i && a[x - 1] === b[y - 1]) { x--; y--; }
		return { from: i, oldTo: x, newTo: y };
	};
	P.stats = function (x) { var w = x.match(/\S+/g); return { lines: x ? x.split("\n").length : 0, words: w ? w.length : 0, chars: x.length, bytes: P.bytes(x) }; };
	/** {id, lk} from an address such as /pb/abcd2345#key */
	P.parseLink = function (href) { var m = /\/pb\/([a-z0-9]{8})(?:[/?][^#]*)?(?:#([A-Za-z0-9_-]{43}))?/.exec(String(href)); return m ? { id: m[1], lk: m[2] || "" } : null; };
	P.link = function (id, lk) { return "https://mes.fm/pb/" + id + (lk ? "#" + lk : ""); };

	/* ---------- My pastes (tiles, folders, order): only in the visitor's browser ---------- */
	/** the first lines for a tile */
	P.snip = function (x) { return String(x || "").replace(/^\s*\n/, "").replace(/\t/g, "  ").split("\n").slice(0, 9).map(function (l) { return l.slice(0, 90); }).join("\n").slice(0, 420).replace(/\s+$/, ""); };
	P.firstLine = function (x) { return P.title((String(x || "").match(/[^\s#/*<>-][^\n]*/) || [""])[0]).slice(0, 60); };
	P.folderName = function (s) { return P.title(s).replace(/^[*+]+/, "").trim().slice(0, 40); };
	/** a colour per language that stays the same */
	P.hue = function (l) { if (!l || l === "text") return 14; var h = 7; for (var i = 0; i < l.length; i++) h = (h * 31 + l.charCodeAt(i)) >>> 0; return h % 24 * 15; };
	/** [[folder, how many]] A-Z */
	P.folders = function (list) { var c = {}; list.forEach(function (m) { if (m.g) c["$" + m.g] = (c["$" + m.g] || 0) + 1; }); return Object.keys(c).map(function (k) { return [k.slice(1), c[k]]; }).sort(function (a, b) { return a[0].localeCompare(b[0], undefined, { sensitivity: "base", numeric: true }); }); };
	/** what the shelf shows. o = {q words, g folder or "*pin", sort new|end|name|big|lang}; pinned ones first */
	P.shelf = function (list, o) {
		o = o || {}; var w = String(o.q || "").toLowerCase().split(/\s+/).filter(Boolean);
		var name = function (a, b) { return String(a.t || "Untitled").localeCompare(String(b.t || "Untitled"), undefined, { sensitivity: "base", numeric: true }); };
		var by = { end: function (a, b) { return (a.e || Infinity) - (b.e || Infinity) || 0; }, name: name, big: function (a, b) { return (b.n || 0) - (a.n || 0); }, lang: function (a, b) { return P.langName(a.l).localeCompare(P.langName(b.l)) || name(a, b); } }[o.sort];
		return list.filter(function (m) {
			if (o.g === "*pin" ? !m.pin : o.g && m.g !== o.g) return false;
			var hay = ((m.t || "untitled") + " " + P.langName(m.l) + " " + (m.g || "") + " " + (m.s || "")).toLowerCase(); return w.every(function (x) { return hay.indexOf(x) >= 0; });
		}).sort(function (a, b) { return (b.pin || 0) - (a.pin || 0) || (by ? by(a, b) : 0) || (b.c || 0) - (a.c || 0); });
	};
	/* [button, title, language, text]: tiles on an empty page */
	P.STARTERS = [
		["To-do list", "To do", "markdown", "- [ ] First thing\n- [ ] Second thing\n- [ ] \n"],
		["Meeting notes", "Meeting notes", "markdown", "# Meeting notes\n\n**Who:** \n**About:** \n\n## Decided\n- \n\n## Next steps\n- "],
		["Bug report", "Bug report", "markdown", "## What happened\n\n\n## What should happen\n\n\n## How to see it\n1. \n2. \n\n## Device and version\n"],
		["JSON", "", "json", "{\n  \"name\": \"example\",\n  \"items\": [1, 2, 3],\n  \"on\": true\n}\n"]
	];

	root.MESPaste = P;
	if (typeof module !== "undefined" && module.exports) module.exports = P;
})(typeof window !== "undefined" ? window : globalThis);

/* MES AI rich answers (2026-11-20) -- window.MESAIRich, used by app.js (a js_parts file, so it is in the same served script).
 *   render(markdown, {pending}) -> sanitised HTML: Markdown (marked + DOMPurify, loaded by app.js) with LaTeX kept out of Markdown's way:
 *     $...$ / \(...\) inline and $$...$$ / \[...\] display become <span|div class="ai-tex"> typeset later by MathJax 3 (cdnjs, on first use).
 *   enhance(el, {pending}) -> code blocks get a language tag + Copy, ```chart blocks become SVG charts, tables get filter / sort /
 *     column resize / Copy / "Show as chart", math is typeset (not while the answer is still streaming).
 *   openIn(kind, mdText, el) -> "latex" (/latex?tex=), "text" (/text, Markdown), "docx" (/docx, a .docx made here), "pdf" (/pdf, a PDF made here).
 *   Everything shown comes out of DOMPurify or is built with textContent / escaped strings. */
(function () {
	"use strict";
	var T = function (s, v) { return v ? s.replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? v[k] : m; }) : s; };
	var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

	/* ---------- math kept out of Markdown ---------- */
	// splits off code (``` fences and `inline`), then pulls math out of the rest; returns {text with tokens, list:[{tex, d}]}
	function pullMath(src) {
		var list = [], tok = function (tex, d) { list.push({ tex: tex.trim(), d: d }); return "MESTEX" + (list.length - 1) + "Z"; };
		var parts = String(src).split(/(```[\s\S]*?(?:```|$)|`[^`\n]+`)/);
		for (var i = 0; i < parts.length; i += 2) {
			parts[i] = parts[i]
				.replace(/\$\$([\s\S]+?)\$\$/g, function (m, t) { return tok(t, true); })
				.replace(/\\\[([\s\S]+?)\\\]/g, function (m, t) { return tok(t, true); })
				.replace(/\\\(([\s\S]+?)\\\)/g, function (m, t) { return tok(t, false); })
				// $x$ but not money: no space just inside the $ signs, no digit / letter right after the closing $
				.replace(/(^|[^\\$\w])\$(?![\s$])([^$\n]*?[^\s\\$])\$(?![\w$])/g, function (m, pre, t) { return pre + tok(t, false); });
		}
		return { text: parts.join(""), list: list };
	}
	function texHtml(x) { return x.d ? '<div class="ai-tex ai-texd" data-tex="' + esc(x.tex) + '">\\[' + esc(x.tex) + "\\]</div>" : '<span class="ai-tex ai-texi" data-tex="' + esc(x.tex) + '">\\(' + esc(x.tex) + "\\)</span>"; }
	function putMath(html, list) {
		return html.replace(/<p>\s*MESTEX(\d+)Z\s*<\/p>/g, function (m, n) { var x = list[+n]; return x ? texHtml({ tex: x.tex, d: true }) : m; })
			.replace(/MESTEX(\d+)Z/g, function (m, n) { var x = list[+n]; return x ? texHtml(x) : m; });
	}
	function texList(md) { return pullMath(md).list; }

	var MJ = null;
	function mathJax() {
		if (MJ) return MJ;
		if (window.MathJax && window.MathJax.typesetPromise) return (MJ = Promise.resolve(window.MathJax));
		window.MathJax = { tex: { inlineMath: [["\\(", "\\)"]], displayMath: [["\\[", "\\]"]], processEscapes: true }, svg: { fontCache: "local" }, options: { processHtmlClass: "ai-tex", ignoreHtmlClass: ".*" }, startup: { typeset: false } };
		MJ = new Promise(function (res, rej) {
			var s = document.createElement("script"); s.async = true; s.src = "https://cdnjs.cloudflare.com/ajax/libs/mathjax/3.2.2/es5/tex-svg.min.js";
			s.onload = function () { window.MathJax.startup.promise.then(function () { res(window.MathJax); }, rej); };
			s.onerror = function () { MJ = null; rej(new Error("MathJax did not load")); };
			document.head.appendChild(s);
		});
		return MJ;
	}
	function typeset(el) {
		// only shown, finished math: MathJax can't measure a detached / hidden element (NaN sizes), and a streaming answer is retyped each piece
		function pick() { return [].slice.call(el.querySelectorAll(".ai-tex:not(.is-done)")).filter(function (e) { return e.isConnected && e.offsetParent !== null && !e.closest("[data-pending]"); }); }
		var els = pick();
		if (!els.length) return Promise.resolve();
		return mathJax().then(function (M) { els = pick(); return els.length ? M.typesetPromise(els) : null; }).then(function () { els.forEach(function (e) { e.classList.add("is-done"); }); }).catch(function () {});
	}

	/* ---------- Markdown ---------- */
	function render(md, mdOn, plain) {
		var p = pullMath(md), html;
		if (mdOn && window.marked && window.DOMPurify) html = window.DOMPurify.sanitize(window.marked.parse(p.text, { gfm: true, breaks: false }), { ADD_ATTR: ["target"] });
		else html = plain(p.text);
		return putMath(html, p.list);
	}

	/* ---------- numbers in table cells ---------- */
	function num(s) {
		s = String(s).trim().replace(/[\s,\u00a0$€£¥%]/g, "").replace(/^\((.*)\)$/, "-$1").replace(/^−/, "-");
		return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? parseFloat(s) : NaN;
	}

	/* ---------- charts (plain SVG, drawn at the box's real width) ---------- */
	var PAL = ["#4f46e5", "#0ea5e9", "#f59e0b", "#10b981", "#ef4444", "#8b5cf6", "#ec4899", "#14b8a6"];
	function normSpec(o) {
		if (!o || typeof o !== "object") return null;
		var type = String(o.type || (o.chart && o.chart.type) || "bar").toLowerCase(), labels = o.labels || o.x || o.categories, series = o.series || o.datasets;
		if (o.data && !Array.isArray(o.data) && typeof o.data === "object") { labels = labels || o.data.labels; series = series || o.data.datasets || o.data.series; }
		if (Array.isArray(o.data) && Array.isArray(o.data[0])) {
			var cols = o.columns || [];
			labels = o.data.map(function (r) { return r[0]; });
			series = o.data[0].slice(1).map(function (x, j) { return { name: cols[j + 1] || "", data: o.data.map(function (r) { return r[j + 1]; }) }; });
		} else if (Array.isArray(o.data) && o.data.length && typeof o.data[0] === "object" && o.data[0] && !Array.isArray(o.data[0]) && !series) {
			var keys = Object.keys(o.data[0]), lk = keys.filter(function (k) { return isNaN(num(o.data[0][k])); })[0] || keys[0];
			labels = o.data.map(function (r) { return r[lk]; });
			series = keys.filter(function (k) { return k !== lk; }).map(function (k) { return { name: k, data: o.data.map(function (r) { return r[k]; }) }; });
		} else if (Array.isArray(o.data) && !series) series = [{ name: o.name || "", data: o.data }];
		if (!Array.isArray(series)) return null;
		series = series.slice(0, 8).map(function (s) { return Array.isArray(s) ? { name: "", data: s } : { name: String((s && (s.name || s.label)) || ""), data: ((s && (s.data || s.values)) || []).slice(0, 300).map(function (v) { return typeof v === "number" ? v : num(v); }) }; });
		var n = Math.max.apply(null, series.map(function (s) { return s.data.length; }).concat([0]));
		if (!n) return null;
		labels = (Array.isArray(labels) ? labels : []).slice(0, n).map(String);
		while (labels.length < n) labels.push(String(labels.length + 1));
		type = /pie|doughnut|donut/.test(type) ? "pie" : /line|area|scatter/.test(type) ? "line" : "bar";
		return { type: type, title: String(o.title || (o.options && o.options.title && o.options.title.text) || "").slice(0, 120), labels: labels, series: series };
	}
	function nice(lo, hi) {
		if (lo === hi) { hi = lo + 1; lo = lo - (lo ? 1 : 0); }
		var span = hi - lo, step = Math.pow(10, Math.floor(Math.log10(span / 5))), r = span / 5 / step;
		step *= r > 5 ? 10 : r > 2 ? 5 : r > 1 ? 2 : 1;
		var a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, ticks = [];
		for (var v = a; v <= b + step / 2; v += step) ticks.push(+v.toPrecision(12));
		return { lo: a, hi: b, ticks: ticks };
	}
	function fmt(v) { var a = Math.abs(v); return a >= 1e9 ? +(v / 1e9).toFixed(2) + "B" : a >= 1e6 ? +(v / 1e6).toFixed(2) + "M" : a >= 1e4 ? +(v / 1e3).toFixed(1) + "k" : String(+v.toPrecision(6)); }
	function chartSvg(sp, W) {
		W = Math.max(260, Math.round(W)); var fs = 12, top = sp.title ? 26 : 8, multi = sp.series.length > 1;
		var H = Math.round(Math.min(380, Math.max(220, W * 0.55))), o = [];
		var t = function (x, y, s, a, extra) { return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" font-size="' + fs + '" fill="currentColor"' + (a ? ' text-anchor="' + a + '"' : "") + (extra || "") + ">" + esc(s) + "</text>"; };
		if (sp.title) o.push('<text x="' + W / 2 + '" y="17" font-size="14" font-weight="700" fill="currentColor" text-anchor="middle">' + esc(sp.title) + "</text>");
		if (sp.type === "pie") {
			var d = sp.series[0].data.map(function (v) { return v > 0 ? v : 0; }), sum = d.reduce(function (a, b) { return a + b; }, 0) || 1;
			var legendW = W > 520 ? Math.min(220, W * 0.38) : 0, R = Math.min((W - legendW) / 2, (H - top) / 2) - 10, cx = (W - legendW) / 2, cy = top + (H - top) / 2, a0 = -Math.PI / 2;
			d.forEach(function (v, i) {
				var a1 = a0 + v / sum * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0, c = PAL[i % PAL.length], tip = esc(sp.labels[i] + ": " + fmt(v) + " (" + Math.round(v / sum * 1000) / 10 + "%)");
				if (v / sum > 0.9999) o.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + R + '" fill="' + c + '"><title>' + tip + "</title></circle>");
				else if (v > 0) o.push('<path d="M' + cx + " " + cy + "L" + (cx + R * Math.cos(a0)).toFixed(1) + " " + (cy + R * Math.sin(a0)).toFixed(1) + "A" + R + " " + R + " 0 " + big + " 1 " + (cx + R * Math.cos(a1)).toFixed(1) + " " + (cy + R * Math.sin(a1)).toFixed(1) + 'Z" fill="' + c + '" stroke="var(--ai-bot,#fff)" stroke-width="1.5"><title>' + tip + "</title></path>");
				a0 = a1;
			});
			var ly = legendW ? top + 10 : H + 6, lx = legendW ? W - legendW + 8 : 8;
			if (!legendW) H += Math.ceil(d.length / Math.max(1, Math.floor(W / 150))) * 18 + 6;
			d.forEach(function (v, i) {
				var x = legendW ? lx : 8 + (i % Math.max(1, Math.floor(W / 150))) * 150, y = legendW ? ly + i * 18 : ly + Math.floor(i / Math.max(1, Math.floor(W / 150))) * 18;
				o.push('<rect x="' + x + '" y="' + (y - 10) + '" width="11" height="11" rx="2" fill="' + PAL[i % PAL.length] + '"/>' + t(x + 16, y, (sp.labels[i] + " " + Math.round(v / sum * 1000) / 10 + "%").slice(0, 30)));
			});
			return '<svg viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(sp.title || "Chart") + '">' + o.join("") + "</svg>";
		}
		var all = []; sp.series.forEach(function (s) { s.data.forEach(function (v) { if (isFinite(v)) all.push(v); }); });
		if (!all.length) return "";
		var sc = nice(Math.min(0, Math.min.apply(null, all)), Math.max(0, Math.max.apply(null, all)));
		var lw = Math.max.apply(null, sc.ticks.map(function (v) { return fmt(v).length; })) * 7 + 12;
		if (multi) top += 22;
		var n = sp.labels.length, l = lw, r = 12, pw = W - l - r, maxLab = Math.max.apply(null, sp.labels.map(function (s) { return s.length; })), slot = pw / n;
		var rot = maxLab * 6.5 > slot * 0.95, b = rot ? Math.min(90, maxLab * 5 + 20) : 28, ph = H - top - b;
		var y = function (v) { return top + ph - (v - sc.lo) / (sc.hi - sc.lo) * ph; };
		sc.ticks.forEach(function (v) { o.push('<line x1="' + l + '" x2="' + (W - r) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="currentColor" stroke-opacity="' + (v === 0 ? 0.45 : 0.13) + '"/>' + t(l - 6, y(v) + 4, fmt(v), "end")); });
		var every = Math.max(1, Math.ceil((rot ? 14 : maxLab * 6.5 + 8) / slot));
		sp.labels.forEach(function (s, i) {
			if (i % every) return;
			var x = l + slot * (i + 0.5), lab = s.length > 24 ? s.slice(0, 23) + "…" : s;
			o.push(rot ? t(x, top + ph + 12, lab, "end", ' transform="rotate(-38 ' + x.toFixed(1) + " " + (top + ph + 12) + ')"') : t(x, top + ph + 17, lab, "middle"));
		});
		if (sp.type === "bar") {
			var gw = slot * 0.78, bw = gw / sp.series.length;
			sp.series.forEach(function (s, k) {
				s.data.forEach(function (v, i) {
					if (!isFinite(v)) return;
					var x = l + slot * i + (slot - gw) / 2 + bw * k, y0 = y(Math.max(0, v)), h = Math.abs(y(v) - y(0));
					o.push('<rect x="' + x.toFixed(1) + '" y="' + y0.toFixed(1) + '" width="' + Math.max(1, bw - 1).toFixed(1) + '" height="' + Math.max(0.5, h).toFixed(1) + '" rx="2" fill="' + PAL[k % PAL.length] + '"><title>' + esc((s.name ? s.name + ", " : "") + sp.labels[i] + ": " + fmt(v)) + "</title></rect>");
				});
			});
		} else {
			sp.series.forEach(function (s, k) {
				var pts = [], c = PAL[k % PAL.length];
				s.data.forEach(function (v, i) { if (isFinite(v)) pts.push([l + slot * (i + 0.5), y(v), v, i]); });
				o.push('<polyline fill="none" stroke="' + c + '" stroke-width="2.2" stroke-linejoin="round" points="' + pts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") + '"/>');
				if (pts.length <= 80) pts.forEach(function (p) { o.push('<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.2" fill="' + c + '"><title>' + esc((s.name ? s.name + ", " : "") + sp.labels[p[3]] + ": " + fmt(p[2])) + "</title></circle>"); });
			});
		}
		if (multi) {
			var x = l;
			sp.series.forEach(function (s, k) {
				var nm = (s.name || T("Series {n}", { n: k + 1 })).slice(0, 24);
				o.push('<rect x="' + x + '" y="' + (top - 18) + '" width="11" height="11" rx="2" fill="' + PAL[k % PAL.length] + '"/>' + t(x + 15, top - 8, nm));
				x += nm.length * 7 + 30;
			});
		}
		return '<svg viewBox="0 0 ' + W + " " + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(sp.title || "Chart") + '">' + o.join("") + "</svg>";
	}
	var RO = window.ResizeObserver ? new ResizeObserver(function (es) { es.forEach(function (e) { var b = e.target; if (b.__sp && Math.abs((b.__w || 0) - b.clientWidth) > 4) drawChart(b); }); }) : null;
	function drawChart(box) { box.__w = box.clientWidth; box.querySelector(".ai-chsvg").innerHTML = chartSvg(box.__sp, box.clientWidth - 2); }
	function chartBox(sp, opts) {
		var box = document.createElement("div"); box.className = "ai-chart"; box.__sp = sp;
		var types = sp.series.length === 1 ? ["bar", "line", "pie"] : ["bar", "line"];
		box.innerHTML = '<div class="ai-chbar">' + types.map(function (k) { return '<button type="button" class="ai-mini" data-ct="' + k + '" aria-pressed="' + (k === sp.type) + '">' + esc({ bar: T("Bars"), line: T("Line"), pie: T("Pie") }[k]) + "</button>"; }).join("") +
			'<button type="button" class="ai-mini" data-cpng>' + esc(T("Save picture")) + "</button>" + (opts && opts.close ? '<button type="button" class="ai-mini" data-cclose>' + esc(T("Hide chart")) + "</button>" : "") + '</div><div class="ai-chsvg"></div>';
		box.addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.dataset.ct) { sp.type = b.dataset.ct; [].forEach.call(box.querySelectorAll("[data-ct]"), function (x) { x.setAttribute("aria-pressed", x === b); }); drawChart(box); }
			if (b.hasAttribute("data-cpng")) svgPng(box.querySelector("svg"), (sp.title || "chart").replace(/[^\w -]+/g, "").trim().slice(0, 40) || "chart");
			if (b.hasAttribute("data-cclose")) { box.remove(); if (opts.onClose) opts.onClose(); }
		});
		setTimeout(function () { drawChart(box); if (RO) RO.observe(box); }, 0);
		return box;
	}
	function svgText(svg) { // a stand-alone copy with real colours (for pictures and the PDF)
		var c = svg.cloneNode(true), dark = document.body.classList.contains("dark-mode");
		c.setAttribute("xmlns", "http://www.w3.org/2000/svg");
		return new XMLSerializer().serializeToString(c).replace(/currentColor/g, "#222").replace(/var\(--ai-bot,#fff\)/g, "#fff") + (dark ? "" : "");
	}
	function svgImage(svg, scale) {
		var w = svg.width.baseVal.value || svg.getBoundingClientRect().width, h = svg.height.baseVal.value || svg.getBoundingClientRect().height;
		return new Promise(function (res, rej) {
			var im = new Image(); im.onload = function () { var cv = document.createElement("canvas"); cv.width = Math.ceil(w * scale); cv.height = Math.ceil(h * scale); var x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(im, 0, 0, cv.width, cv.height); res(cv); };
			im.onerror = rej; im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgText(svg));
		});
	}
	function svgPng(svg, name) { if (!svg) return; svgImage(svg, 2).then(function (cv) { cv.toBlob(function (b) { dl(b, name + ".png"); }); }); }
	function dl(blob, name) { var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }

	/* ---------- tables: filter, sort, resize, copy, chart ---------- */
	function tableData(t, onlyShown) {
		var rows = [].slice.call(t.rows).filter(function (r) { return !onlyShown || !r.hidden; });
		return rows.map(function (r) { return [].map.call(r.cells, function (c) { return c.innerText.replace(/\s+/g, " ").trim(); }); });
	}
	function tableSpec(t) {
		var d = tableData(t, true); if (d.length < 3 || d[0].length < 2) return null;
		var head = d[0], body = d.slice(1), cols = [];
		for (var j = 1; j < head.length; j++) { var ok = body.filter(function (r) { return isFinite(num(r[j])); }).length; if (ok >= Math.max(2, body.length * 0.6)) cols.push(j); }
		if (!cols.length) return null;
		return { type: body.length > 14 && cols.length < 3 ? "line" : "bar", title: "", labels: body.map(function (r) { return r[0]; }), series: cols.slice(0, 8).map(function (j) { return { name: head[j], data: body.map(function (r) { return num(r[j]); }) }; }) };
	}
	function enhanceTable(t, copy) {
		if (t.parentNode && t.parentNode.classList && t.parentNode.classList.contains("ai-tscroll")) return;
		var head = t.tHead && t.tHead.rows[0], body = t.tBodies[0]; if (!head || !body) return;
		var wrap = document.createElement("div"), scroll = document.createElement("div"), bar = document.createElement("div");
		wrap.className = "ai-tbl"; scroll.className = "ai-tscroll"; bar.className = "ai-tbar";
		t.parentNode.insertBefore(wrap, t); scroll.appendChild(t); wrap.appendChild(bar); wrap.appendChild(scroll);
		var rows = [].slice.call(body.rows); rows.forEach(function (r, i) { r.__i = i; });
		var many = rows.length > 4, canChart = !!tableSpec(t);
		bar.innerHTML = (many ? '<input type="search" class="ai-tfilter" placeholder="' + esc(T("Filter rows")) + '" aria-label="' + esc(T("Filter rows")) + '"><span class="ai-tcount"></span>' : "") +
			'<button type="button" class="ai-mini" data-tcopy title="' + esc(T("Copy the table (pastes into Excel or Sheets)")) + '">' + esc(T("Copy table")) + "</button>" +
			(canChart ? '<button type="button" class="ai-mini" data-tchart>' + esc(T("📊 Show as chart")) + "</button>" : "");
		var fi = bar.querySelector(".ai-tfilter"), cnt = bar.querySelector(".ai-tcount");
		function count() { if (!cnt) return; var n = rows.filter(function (r) { return !r.hidden; }).length; cnt.textContent = n === rows.length ? "" : T("{n} of {all} rows", { n: n, all: rows.length }); }
		if (fi) fi.addEventListener("input", function () { var w = fi.value.toLowerCase().split(/\s+/).filter(Boolean); rows.forEach(function (r) { var s = r.innerText.toLowerCase(); r.hidden = !w.every(function (x) { return s.indexOf(x) >= 0; }); }); count(); });
		bar.addEventListener("click", function (e) {
			var b = e.target.closest("button"); if (!b) return;
			if (b.hasAttribute("data-tcopy")) copy(tableData(t, true).map(function (r) { return r.join("\t"); }).join("\n"), b);
			if (b.hasAttribute("data-tchart")) {
				var old = wrap.querySelector(".ai-chart"); if (old) { old.remove(); b.setAttribute("aria-pressed", "false"); return; }
				var sp = tableSpec(t); if (!sp) return;
				b.setAttribute("aria-pressed", "true");
				wrap.appendChild(chartBox(sp, { close: true, onClose: function () { b.setAttribute("aria-pressed", "false"); } }));
			}
		});
		[].forEach.call(head.cells, function (th, j) {
			th.classList.add("ai-th"); th.tabIndex = 0; th.setAttribute("aria-sort", "none"); th.title = T("Click to sort");
			var g = document.createElement("span"); g.className = "ai-rz"; g.setAttribute("aria-hidden", "true"); th.appendChild(g);
			function sort() {
				var st = th.getAttribute("aria-sort"), next = st === "none" ? "ascending" : st === "ascending" ? "descending" : "none";
				[].forEach.call(head.cells, function (x) { x.setAttribute("aria-sort", "none"); });
				th.setAttribute("aria-sort", next);
				var cell = function (r) { return r.cells[j] ? r.cells[j].innerText.trim() : ""; };
				var sorted = rows.slice().sort(function (a, b) {
					if (next === "none") return a.__i - b.__i;
					var x = cell(a), y = cell(b), nx = num(x), ny = num(y), c = isFinite(nx) && isFinite(ny) ? nx - ny : isFinite(nx) ? -1 : isFinite(ny) ? 1 : x.localeCompare(y, undefined, { numeric: true, sensitivity: "base" });
					return next === "ascending" ? c : -c;
				});
				sorted.forEach(function (r) { body.appendChild(r); });
			}
			th.addEventListener("click", function (e) { if (e.target === g) return; sort(); });
			th.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); sort(); } });
			g.addEventListener("pointerdown", function (e) {
				e.preventDefault(); e.stopPropagation();
				if (t.style.tableLayout !== "fixed") { var ws = [].map.call(head.cells, function (c) { return c.offsetWidth; }); [].forEach.call(head.cells, function (c, k) { c.style.width = ws[k] + "px"; }); t.style.width = ws.reduce(function (a, b2) { return a + b2; }, 0) + "px"; t.style.tableLayout = "fixed"; }
				var x0 = e.clientX, w0 = th.offsetWidth, tw0 = t.offsetWidth;
				g.setPointerCapture(e.pointerId); wrap.classList.add("is-rz");
				function mv(ev) { var w = Math.max(40, w0 + ev.clientX - x0); th.style.width = w + "px"; t.style.width = (tw0 + w - w0) + "px"; }
				function up() { g.removeEventListener("pointermove", mv); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); wrap.classList.remove("is-rz"); }
				g.addEventListener("pointermove", mv); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up);
			});
			g.addEventListener("dblclick", function (e) { e.stopPropagation(); [].forEach.call(head.cells, function (c) { c.style.width = ""; }); t.style.width = ""; t.style.tableLayout = ""; });
		});
		count();
	}

	/* ---------- code blocks and chart blocks ---------- */
	function enhance(el, opts, copy) {
		opts = opts || {};
		el.querySelectorAll("pre > code").forEach(function (code) {
			var pre = code.parentNode, lang = ((code.className.match(/language-([\w+#-]+)/) || [])[1] || "").toLowerCase();
			if (lang === "chart" || lang === "json-chart") {
				if (opts.pending) return;
				var sp = null; try { sp = normSpec(JSON.parse(code.textContent)); } catch (e) { sp = null; }
				if (!sp) { pre.insertAdjacentHTML("beforebegin", '<p class="ai-note">' + esc(T("This chart could not be drawn (its data is not valid JSON).")) + "</p>"); }
				else {
					var box = chartBox(sp, {}); pre.parentNode.insertBefore(box, pre); pre.hidden = true;
					var tg = document.createElement("button"); tg.type = "button"; tg.className = "ai-mini"; tg.textContent = T("Data");
					tg.addEventListener("click", function () { pre.hidden = !pre.hidden; tg.setAttribute("aria-pressed", !pre.hidden); });
					box.querySelector(".ai-chbar").appendChild(tg);
				}
			}
			if (pre.querySelector(".ai-copy")) return;
			if (lang && lang !== "chart") { var lt = document.createElement("span"); lt.className = "ai-lang-tag"; lt.textContent = lang; pre.appendChild(lt); }
			var b = document.createElement("button"); b.type = "button"; b.className = "ai-copy"; b.textContent = T("Copy");
			b.addEventListener("click", function () { copy(code.innerText, b); });
			pre.appendChild(b);
		});
		el.querySelectorAll(".ai-md table").forEach(function (t) { enhanceTable(t, copy); });
	}

	/* ---------- hand-offs to /latex, /text, /docx, /pdf ---------- */
	function hput(file) { // same format as MESLinkOpen.sendTo / MESImg (IndexedDB "mes-handoff")
		return new Promise(function (res, rej) {
			var r = indexedDB.open("mes-handoff", 1);
			r.onupgradeneeded = function () { r.result.createObjectStore("h"); };
			r.onerror = function () { rej(r.error); };
			r.onsuccess = function () {
				var db = r.result, id = Date.now().toString(36) + Math.random().toString(36).slice(2, 10), tx = db.transaction("h", "readwrite");
				tx.objectStore("h").put({ t: Date.now(), files: [{ name: file.name, type: file.type, blob: file }], src: "" }, id);
				tx.oncomplete = function () { db.close(); res(id); }; tx.onerror = function () { db.close(); rej(tx.error); };
			};
		});
	}
	// a window is opened inside the click (pop-up blockers), the file is made, then the window goes to the page
	function sendFile(page, make) {
		var w = null; try { w = window.open("about:blank", "_blank"); } catch (e) {}
		if (w) try { w.document.title = T("Opening…"); w.document.body.innerHTML = '<p style="font:16px system-ui;padding:2em">' + esc(T("Making the file…")) + "</p>"; } catch (e) {}
		return Promise.resolve().then(make).then(function (file) { return hput(file); }).then(function (id) {
			var url = page + "?handoff=" + encodeURIComponent(id);
			if (w && !w.closed) { try { w.opener = null; } catch (e) {} w.location.href = url; } else location.href = url;
		}, function (e) { if (w) w.close(); throw e; });
	}
	function baseName(md) { var h = (String(md).match(/^#+\s*(.+)$/m) || [])[1] || String(md).replace(/[#*_`>$\\]/g, " ").trim().split(/\s+/).slice(0, 6).join(" "); return (h.replace(/[^\w -]+/g, "").trim().slice(0, 50).replace(/ +/g, "-") || "mes-ai-answer"); }

	// the answer as blocks: {k: h|p|li|code|quote|table|tex|img, ...} read from the shown message (math as TeX, charts as pictures)
	function blocks(el) {
		var out = [];
		function inl(node) { // -> runs [{t, b, i, m (mono), u (link)}]
			var runs = [];
			(function walk(n, st) {
				if (n.nodeType === 3) { if (n.nodeValue) runs.push({ t: n.nodeValue, b: st.b, i: st.i, m: st.m, u: st.u }); return; }
				if (n.nodeType !== 1 || n.matches("button, .ai-rz, .ai-copy, .ai-lang-tag, .ai-tbar")) return;
				if (n.classList.contains("ai-tex")) { runs.push({ t: n.dataset.tex || "", i: true, m: false, b: st.b, tex: true, svg: n.querySelector("svg") }); return; }
				var s = { b: st.b || /^(B|STRONG|TH)$/.test(n.nodeName), i: st.i || /^(I|EM)$/.test(n.nodeName), m: st.m || n.nodeName === "CODE", u: st.u || (n.nodeName === "A" ? n.href : "") };
				if (n.nodeName === "BR") { runs.push({ t: "\n" }); return; }
				[].forEach.call(n.childNodes, function (c) { walk(c, s); });
			})(node, {});
			return runs;
		}
		(function walk(n, depth, listType) {
			[].forEach.call(n.children, function (c) {
				var tag = c.nodeName;
				if (c.hidden) return;
				if (/^H[1-6]$/.test(tag)) out.push({ k: "h", lv: +tag[1], runs: inl(c) });
				else if (tag === "P") out.push({ k: "p", runs: inl(c), d: depth });
				else if (tag === "UL" || tag === "OL") { var i = 0; [].forEach.call(c.children, function (li) { i++; var sub = [].filter.call(li.children, function (x) { return /^(UL|OL|PRE|TABLE)$/.test(x.nodeName); }); var cl = li.cloneNode(true); [].forEach.call(cl.querySelectorAll("ul, ol, pre, table"), function (x) { x.remove(); }); out.push({ k: "li", runs: inl(cl), d: depth, mark: tag === "OL" ? i + "." : "•" }); sub.forEach(function (s) { var tmp = document.createElement("div"); tmp.appendChild(s.cloneNode(true)); walk(tmp, depth + 1); }); }); }
				else if (tag === "PRE") { var code = c.querySelector("code") || c; out.push({ k: "code", text: code.innerText.replace(/\s+$/, "") }); }
				else if (tag === "BLOCKQUOTE") out.push({ k: "quote", runs: inl(c) });
				else if (tag === "TABLE") out.push({ k: "table", rows: tableData(c, false) });
				else if (c.classList.contains("ai-texd")) out.push({ k: "tex", tex: c.dataset.tex || "", svg: c.querySelector("svg") });
				else if (c.classList.contains("ai-chart")) { var sv = c.querySelector("svg"); if (sv) out.push({ k: "img", svg: sv }); }
				else if (tag === "HR") out.push({ k: "p", runs: [{ t: "" }] });
				else walk(c, depth, listType);
			});
		})(el, 0);
		return out;
	}

	// a small .docx (store-only zip, no library): headings, paragraphs with bold / italic / code, lists, code blocks, tables
	var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
	function crc32(u) { var c = 0xffffffff; for (var i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
	function zip(files) {
		var enc = new TextEncoder(), parts = [], cent = [], off = 0;
		files.forEach(function (f) {
			var name = enc.encode(f.name), data = typeof f.data === "string" ? enc.encode(f.data) : f.data, crc = crc32(data);
			var h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
			parts.push(new Uint8Array(h.buffer), name, data);
			var c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
			cent.push(new Uint8Array(c.buffer), name);
			off += 30 + name.length + data.length;
		});
		var csize = cent.reduce(function (a, b) { return a + b.length; }, 0), e = new DataView(new ArrayBuffer(22));
		e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
		return new Blob(parts.concat(cent, [new Uint8Array(e.buffer)]));
	}
	function x(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""); }
	// Word equations (2026-11-23): TeX -> MathJax.tex2mml -> OMML (main_js/omml.js, loaded on first use); a failure keeps the TeX as text
	var OM = null;
	function omml() { return OM || (OM = new Promise(function (res, rej) { if (window.MESOmml) return res(window.MESOmml); var s = document.createElement("script"); s.src = "/main_js/omml.js?v=1"; s.onload = function () { res(window.MESOmml); }; s.onerror = function () { OM = null; rej(new Error("omml")); }; document.head.appendChild(s); })); }
	function withOmml(B) {
		var all = []; B.forEach(function (b) { if (b.k === "tex") all.push(b); (b.runs || []).forEach(function (r) { if (r.tex) all.push(r); }); });
		if (!all.length) return Promise.resolve(B);
		return Promise.all([mathJax(), omml()]).then(function (r) {
			var M = r[0], O = r[1];
			all.forEach(function (o) { var tex = o.k === "tex" ? o.tex : o.t; try { o.omml = O.fromMathML(M.tex2mml(tex, { display: o.k === "tex" }), o.k === "tex"); } catch (e) { o.omml = ""; } });
			return B;
		}, function () { return B; });
	}
	function docx(el, title) { return withOmml(blocks(el)).then(function (B) { return docxFile(B, title); }); }
	function docxFile(B, title) {
		var body = [];
		function runXml(r, size) {
			if (r.t === "\n") return "<w:r><w:br/></w:r>";
			var pr = (r.b ? "<w:b/>" : "") + (r.i ? "<w:i/>" : "") + (r.m || r.tex ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : "") + (r.u ? '<w:color w:val="1F4FBF"/><w:u w:val="single"/>' : "") + (size ? '<w:sz w:val="' + size + '"/>' : "");
			if (r.tex && r.omml) return r.omml;
			var t = r.tex ? "$" + r.t + "$" : r.t;
			return "<w:r>" + (pr ? "<w:rPr>" + pr + "</w:rPr>" : "") + '<w:t xml:space="preserve">' + x(t) + "</w:t></w:r>" + (r.u && r.u.indexOf(r.t.trim()) < 0 && /^https?:/.test(r.u) ? '<w:r><w:rPr><w:color w:val="666666"/></w:rPr><w:t xml:space="preserve"> (' + x(r.u) + ")</w:t></w:r>" : "");
		}
		function para(runs, ppr, size) { return "<w:p>" + (ppr ? "<w:pPr>" + ppr + "</w:pPr>" : "") + runs.map(function (r) { return runXml(r, size); }).join("") + "</w:p>"; }
		B.forEach(function (b) {
			if (b.k === "h") body.push(para(b.runs.map(function (r) { r.b = true; return r; }), '<w:spacing w:before="240" w:after="120"/>', [0, 36, 32, 28, 26, 24, 24][b.lv]));
			else if (b.k === "p") body.push(para(b.runs, b.d ? '<w:ind w:left="' + 360 * b.d + '"/>' : "", 0));
			else if (b.k === "li") body.push(para([{ t: b.mark + " " }].concat(b.runs), '<w:ind w:left="' + (360 + 360 * b.d) + '" w:hanging="300"/>', 0));
			else if (b.k === "quote") body.push(para(b.runs.map(function (r) { r.i = true; return r; }), '<w:ind w:left="567"/>', 0));
			else if (b.k === "code") b.text.split("\n").forEach(function (l) { body.push(para([{ t: l || " ", m: true }], '<w:shd w:val="clear" w:fill="F2F3F6"/><w:spacing w:after="0"/>', 19)); });
			else if (b.k === "tex") body.push(b.omml ? '<w:p><w:pPr><w:jc w:val="center"/></w:pPr>' + b.omml + "</w:p>" : para([{ t: b.tex, tex: true }], '<w:jc w:val="center"/>', 0));
			else if (b.k === "table" && b.rows.length) {
				var bd = '<w:tblBorders>' + ["top", "left", "bottom", "right", "insideH", "insideV"].map(function (s) { return "<w:" + s + ' w:val="single" w:sz="4" w:color="BBBBBB"/>'; }).join("") + "</w:tblBorders>";
				body.push('<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>' + bd + "</w:tblPr>" + b.rows.map(function (r, i) { return "<w:tr>" + r.map(function (c) { return '<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/>' + (i ? "" : '<w:shd w:val="clear" w:fill="EEF0F6"/>') + "</w:tcPr>" + para([{ t: c, b: !i }], "", 0) + "</w:tc>"; }).join("") + "</w:tr>"; }).join("") + "</w:tbl>", "<w:p/>");
			} else if (b.k === "img") body.push(para([{ t: "[" + T("Chart: see the answer on mes.fm/ai") + "]", i: true }], "", 0));
		});
		var doc = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>' + body.join("") + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';
		var blob = zip([
			{ name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
			{ name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
			{ name: "docProps/core.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + x(title) + '</dc:title><dc:creator>MES AI</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + new Date().toISOString().replace(/\.\d+Z$/, "Z") + "</dcterms:created></cp:coreProperties>" },
			{ name: "word/document.xml", data: doc }
		]);
		return new File([blob], title + ".docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
	}

	// a PDF made of page pictures drawn here (any script and symbol works; equations and charts as pictures), no library
	function pdf(el, title) {
		var B = blocks(el), PW = 595, PH = 842, S = 2, M = 50, pages = [], cv, cx, y;
		function page() { cv = document.createElement("canvas"); cv.width = PW * S; cv.height = PH * S; cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); cx.scale(S, S); cx.textBaseline = "alphabetic"; pages.push(cv); y = M; }
		function room(h) { if (y + h > PH - M) page(); }
		function font(r, size) { return (r.i ? "italic " : "") + (r.b ? "700 " : "400 ") + size + "px " + (r.m || r.tex ? "Menlo, Consolas, monospace" : "-apple-system, 'Segoe UI', Roboto, Arial, sans-serif"); }
		function flow(runs, size, left, color) { // word-wraps runs across lines
			var lh = size * 1.45, x0 = M + left, xr = PW - M, xp = x0, line = [];
			function flush() { room(lh); line.forEach(function (w) { cx.font = w.f; cx.fillStyle = w.c; cx.fillText(w.t, w.x, y + size); if (w.u) { cx.fillRect(w.x, y + size + 1.5, w.w, 0.6); } }); y += lh; line = []; xp = x0; }
			runs.forEach(function (r) {
				if (r.t === "\n") { flush(); return; }
				var f = font(r, size), c = r.u ? "#1f4fbf" : color || "#1f2430", t = r.tex ? r.t : r.t;
				cx.font = f;
				t.split(/(\s+)/).forEach(function (w) {
					if (!w) return;
					var ww = cx.measureText(w).width;
					if (/^\s+$/.test(w)) { if (xp > x0) xp += cx.measureText(" ").width; return; }
					if (xp + ww > xr && xp > x0) flush();
					while (ww > xr - x0 && w.length > 1) { var k = Math.floor(w.length * (xr - x0) / ww); line.push({ t: w.slice(0, k), x: xp, f: f, c: c, u: r.u, w: cx.measureText(w.slice(0, k)).width }); flush(); w = w.slice(k); ww = cx.measureText(w).width; }
					line.push({ t: w, x: xp, f: f, c: c, u: r.u, w: ww }); xp += ww;
				});
			});
			if (line.length) flush();
		}
		var imgs = B.filter(function (b) { return b.svg; }).map(function (b) { return svgImage(b.svg, 3).then(function (c) { b.cv = c; }, function () {}); });
		return Promise.all(imgs).then(function () {
			page();
			cx.font = "700 20px -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
			B.forEach(function (b) {
				if (b.k === "h") { y += 6; flow(b.runs, [0, 19, 16.5, 14.5, 13, 12, 12][b.lv], 0); y += 2; }
				else if (b.k === "p") { flow(b.runs, 11, 18 * (b.d || 0)); y += 5; }
				else if (b.k === "li") { flow([{ t: b.mark + " " }].concat(b.runs), 11, 12 + 18 * b.d); y += 2; }
				else if (b.k === "quote") { var y0 = y; flow(b.runs, 11, 14, "#555"); cx.fillStyle = "#ccd"; cx.fillRect(M + 3, y0, 2.5, y - y0); y += 5; }
				else if (b.k === "code") {
					b.text.split("\n").forEach(function (l) { room(13); cx.fillStyle = "#f2f3f6"; cx.fillRect(M, y, PW - 2 * M, 13); cx.font = "9.5px Menlo, Consolas, monospace"; cx.fillStyle = "#1f2430"; var s = l; while (cx.measureText(s).width > PW - 2 * M - 10 && s.length > 1) s = s.slice(0, -1); cx.fillText(s, M + 5, y + 9.8); y += 13; });
					y += 7;
				} else if ((b.k === "tex" || b.k === "img") && b.cv) {
					var w = b.cv.width / 3, h = b.cv.height / 3, k = Math.min(1, (PW - 2 * M) / w); w *= k; h *= k;
					if (h > PH - 2 * M) { k = (PH - 2 * M) / h; w *= k; h *= k; }
					room(h + 8); cx.drawImage(b.cv, b.k === "tex" ? (PW - w) / 2 : M, y, w, h); y += h + 8;
				} else if (b.k === "tex") { flow([{ t: b.tex, tex: true }], 11, 30); y += 5; }
				else if (b.k === "table" && b.rows.length) {
					var n = Math.max.apply(null, b.rows.map(function (r) { return r.length; })), cw = (PW - 2 * M) / n;
					b.rows.forEach(function (r, i) {
						cx.font = (i ? "400 " : "700 ") + "9.5px -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
						var lines = r.map(function (c) { var out = [], cur = ""; String(c).split(/\s+/).forEach(function (w) { var tst = cur ? cur + " " + w : w; if (cx.measureText(tst).width > cw - 8 && cur) { out.push(cur); cur = w; } else cur = tst; }); out.push(cur); return out; });
						var h = Math.max.apply(null, lines.map(function (l) { return l.length; })) * 12 + 6; room(h);
						if (!i) { cx.fillStyle = "#eef0f6"; cx.fillRect(M, y, PW - 2 * M, h); }
						cx.strokeStyle = "#c8ccd6"; cx.lineWidth = 0.6;
						for (var j = 0; j < n; j++) { cx.strokeRect(M + j * cw, y, cw, h); cx.fillStyle = "#1f2430"; (lines[j] || []).forEach(function (l, q) { cx.fillText(l, M + j * cw + 4, y + 12 + q * 12); }); }
						y += h;
					});
					y += 8;
				}
			});
			return Promise.all(pages.map(function (c) { return new Promise(function (res) { c.toBlob(function (bl) { bl.arrayBuffer().then(function (a) { res(new Uint8Array(a)); }); }, "image/jpeg", 0.9); }); }));
		}).then(function (jpgs) {
			var enc = new TextEncoder(), parts = [], off = 0, xref = [], n = 2 + jpgs.length * 3;
			function add(s) { var u = typeof s === "string" ? enc.encode(s) : s; parts.push(u); off += u.length; }
			function obj(i, body) { xref[i] = off; add(i + " 0 obj\n"); body.forEach(add); add("\nendobj\n"); }
			add("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
			obj(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
			var kids = jpgs.map(function (j, i) { return (3 + i * 3) + " 0 R"; }).join(" ");
			obj(2, ["<< /Type /Pages /Kids [" + kids + "] /Count " + jpgs.length + " >>"]);
			jpgs.forEach(function (j, i) {
				var p = 3 + i * 3, im = p + 1, ct = p + 2, cmd = "q " + PW + " 0 0 " + PH + " 0 0 cm /Im0 Do Q";
				obj(p, ["<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + PW + " " + PH + "] /Resources << /XObject << /Im0 " + im + " 0 R >> >> /Contents " + ct + " 0 R >>"]);
				obj(im, ["<< /Type /XObject /Subtype /Image /Width " + PW * S + " /Height " + PH * S + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + j.length + " >>\nstream\n", j, "\nendstream"]);
				obj(ct, ["<< /Length " + cmd.length + " >>\nstream\n" + cmd + "\nendstream"]);
			});
			var info = n + 1; obj(info, ["<< /Title (" + title.replace(/[()\\]/g, "") + ") /Creator (MES AI, mes.fm/ai) >>"]);
			var xo = off; add("xref\n0 " + (info + 1) + "\n0000000000 65535 f \n");
			for (var i = 1; i <= info; i++) add(String(xref[i] || 0).padStart(10, "0") + " 00000 n \n");
			add("trailer\n<< /Size " + (info + 1) + " /Root 1 0 R /Info " + info + " 0 R >>\nstartxref\n" + xo + "\n%%EOF\n");
			return new File([new Blob(parts)], title + ".pdf", { type: "application/pdf" });
		});
	}

	/* ---------- a real PDF (2026-11-23): selectable, searchable text in an embedded Unicode font (DejaVu Sans, subset), equations drawn
	   as vector paths straight from MathJax's SVG, tables / code / lists / links; pdf-lib 1.17.1 (cdnjs) + @pdf-lib/fontkit 1.1.1 + DejaVu
	   (jsDelivr), loaded on first use. Characters the font lacks (emoji, Chinese ...) are drawn as small pictures of that word; charts are
	   pictures too. If the libraries cannot load, the older picture-only pdf() is used. */
	var LIBS = { pdf: "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js", fk: "https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js", font: "https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/" };
	var scr = {}, fontBytes = {};
	function js(u) { return scr[u] || (scr[u] = new Promise(function (res, rej) { var s = document.createElement("script"); s.src = u; s.onload = res; s.onerror = function () { delete scr[u]; rej(new Error("load")); }; document.head.appendChild(s); })); }
	function fontFile(n) { return fontBytes[n] || (fontBytes[n] = fetch(LIBS.font + n).then(function (r) { if (!r.ok) throw new Error("font"); return r.arrayBuffer(); }).catch(function (e) { delete fontBytes[n]; throw e; })); }
	function mul(m, n) { return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]; }
	function tf(s) { // an SVG transform attribute -> matrix
		var m = [1, 0, 0, 1, 0, 0], re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g, a;
		while ((a = re.exec(s || ""))) {
			var v = a[2].split(/[\s,]+/).filter(Boolean).map(Number), t;
			if (a[1] === "matrix") t = v; else if (a[1] === "translate") t = [1, 0, 0, 1, v[0] || 0, v[1] || 0]; else if (a[1] === "scale") t = [v[0], 0, 0, v[1] == null ? v[0] : v[1], 0, 0];
			else if (a[1] === "rotate") { var r = (v[0] || 0) * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r); t = [c, sn, -sn, c, 0, 0]; if (v.length > 2) t = mul(mul([1, 0, 0, 1, v[1], v[2]], t), [1, 0, 0, 1, -v[1], -v[2]]); }
			else if (a[1] === "skewX") t = [1, 0, Math.tan(v[0] * Math.PI / 180), 1, 0, 0]; else t = [1, Math.tan(v[0] * Math.PI / 180), 0, 1, 0, 0];
			m = mul(m, t);
		}
		return m;
	}
	// SVG path data -> pdf-lib operators (own parser: pdf-lib's drawSvgPath draws quadratic curves wrongly, and MathJax glyphs are made of them)
	function pathOps(P, d) {
		var t = String(d).match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/g) || [], i = 0, ops = [], cmd = "", x = 0, y = 0, sx = 0, sy = 0, cx = null, cy = null, qx = null, qy = null;
		function n() { return +t[i++]; }
		function more() { return i < t.length && !/^[a-zA-Z]$/.test(t[i]); }
		function cub(x1, y1, x2, y2, x3, y3) { ops.push(P.appendBezierCurve(x1, y1, x2, y2, x3, y3)); cx = x2; cy = y2; qx = qy = null; x = x3; y = y3; }
		function quad(x1, y1, x2, y2) { ops.push(P.appendBezierCurve(x + 2 / 3 * (x1 - x), y + 2 / 3 * (y1 - y), x2 + 2 / 3 * (x1 - x2), y2 + 2 / 3 * (y1 - y2), x2, y2)); qx = x1; qy = y1; cx = cy = null; x = x2; y = y2; }
		while (i < t.length) {
			if (/^[a-zA-Z]$/.test(t[i])) cmd = t[i++];
			var r = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = r ? x : 0, oy = r ? y : 0;
			if (C === "Z") { ops.push(P.closePath()); x = sx; y = sy; cx = qx = null; continue; }
			if (!more()) { i++; continue; }
			if (C === "M") { x = ox + n(); y = oy + n(); sx = x; sy = y; ops.push(P.moveTo(x, y)); cx = qx = null; cmd = r ? "l" : "L"; continue; }
			if (C === "L") { x = ox + n(); y = oy + n(); ops.push(P.lineTo(x, y)); cx = qx = null; continue; }
			if (C === "H") { x = ox + n(); ops.push(P.lineTo(x, y)); cx = qx = null; continue; }
			if (C === "V") { y = (r ? y : 0) + n(); ops.push(P.lineTo(x, y)); cx = qx = null; continue; }
			if (C === "C") { var a1 = ox + n(), b1 = oy + n(), a2 = ox + n(), b2 = oy + n(); cub(a1, b1, a2, b2, ox + n(), oy + n()); continue; }
			if (C === "S") { var rx = cx == null ? x : 2 * x - cx, ry = cy == null ? y : 2 * y - cy, s2 = ox + n(), t2 = oy + n(); cub(rx, ry, s2, t2, ox + n(), oy + n()); continue; }
			if (C === "Q") { var q1 = ox + n(), q2 = oy + n(); quad(q1, q2, ox + n(), oy + n()); continue; }
			if (C === "T") { var tx = qx == null ? x : 2 * x - qx, ty = qy == null ? y : 2 * y - qy; quad(tx, ty, ox + n(), oy + n()); continue; }
			if (C === "A") { n(); n(); n(); n(); n(); x = ox + n(); y = oy + n(); ops.push(P.lineTo(x, y)); cx = qx = null; continue; }
			i++;
		}
		return ops;
	}
	function svgBox(svg) { var vb = (svg.getAttribute("viewBox") || "0 0 0 0").split(/[\s,]+/).map(Number); return { x: vb[0], y: vb[1], w: vb[2], h: vb[3] }; }
	// draws a MathJax SVG with its left edge at x (pt) and baseline at yb (PDF y, pt); 1000 SVG units = size pt
	function drawSvg(P, page, svg, x, yb, size, F, color) {
		var b = svgBox(svg), k = size / 1000, base = [k, 0, 0, -k, x - b.x * k, yb];
		var black = color || P.rgb(0, 0, 0);
		var rgbC = black.red != null ? [black.red, black.green, black.blue] : [0, 0, 0];
		function path(m, d, stroke, sw) {
			var ops = pathOps(P, d); if (!ops.length) return;
			page.pushOperators.apply(page, [P.pushGraphicsState(), P.concatTransformationMatrix(m[0], m[1], m[2], m[3], m[4], m[5]), stroke ? P.setStrokingRgbColor(rgbC[0], rgbC[1], rgbC[2]) : P.setFillingRgbColor(rgbC[0], rgbC[1], rgbC[2])].concat(stroke ? [P.setLineWidth(sw || 30)] : [], ops, [stroke ? P.stroke() : P.fill(), P.popGraphicsState()]));
		}
		(function walk(n, m) {
			if (n.nodeType !== 1) return;
			var tag = n.nodeName.toLowerCase(); if (tag === "defs" || tag === "title" || tag === "desc" || n.getAttribute("data-mml-node") === "merror" && false) return;
			if (n.getAttribute("visibility") === "hidden" || n.style && n.style.display === "none") return;
			var mm = n.getAttribute("transform") ? mul(m, tf(n.getAttribute("transform"))) : m;
			if (tag === "path") { var d = n.getAttribute("d"); if (d && d.trim()) path(mm, d, n.getAttribute("fill") === "none", +n.getAttribute("stroke-width") || 0); return; }
			if (tag === "rect") { var rx = +n.getAttribute("x") || 0, ry = +n.getAttribute("y") || 0, rw = +n.getAttribute("width") || 0, rh = +n.getAttribute("height") || 0; if (rw > 0 && rh > 0 && n.getAttribute("fill") !== "none") path(mm, "M" + rx + " " + ry + "h" + rw + "v" + rh + "h" + -rw + "Z"); return; }
			if (tag === "line") { path(mm, "M" + (+n.getAttribute("x1") || 0) + " " + (+n.getAttribute("y1") || 0) + "L" + (+n.getAttribute("x2") || 0) + " " + (+n.getAttribute("y2") || 0), true, +n.getAttribute("stroke-width") || 40); return; }
			if (tag === "use") {
				var id = (n.getAttribute("href") || n.getAttribute("xlink:href") || "").replace(/^#/, ""), ref = id && svg.querySelector('[id="' + id.replace(/"/g, "") + '"]');
				if (ref) walk(ref.cloneNode(true), mul(mm, [1, 0, 0, 1, +n.getAttribute("x") || 0, +n.getAttribute("y") || 0]));
				return;
			}
			if (tag === "text") {
				var t = n.textContent; if (!t) return; var fs = parseFloat(n.getAttribute("font-size")) || 1000, f = F.reg;
				var fm = mul(mm, [1, 0, 0, -1, 0, 0]);
				page.pushOperators(P.pushGraphicsState(), P.concatTransformationMatrix(fm[0], fm[1], fm[2], fm[3], fm[4], fm[5]));
				try { page.drawText(F.safe(t, f), { x: +n.getAttribute("x") || 0, y: -(+n.getAttribute("y") || 0), size: fs, font: f, color: black }); } catch (e) { /* unknown glyphs */ }
				page.pushOperators(P.popGraphicsState());
				return;
			}
			[].forEach.call(n.childNodes, function (c) { walk(c, mm); });
		})(svg, base);
	}
	function pdfVec(el, title) {
		var B = blocks(el), P, doc, F = {}, sets = {};
		return js(LIBS.pdf).then(function () { P = window.PDFLib; return js(LIBS.fk).catch(function () {}); }).then(function () {
			return P.PDFDocument.create();
		}).then(function (d) {
			doc = d;
			var names = { reg: "DejaVuSans.ttf", bold: "DejaVuSans-Bold.ttf", it: "DejaVuSans-Oblique.ttf", bi: "DejaVuSans-BoldOblique.ttf", mono: "DejaVuSansMono.ttf" };
			var std = { reg: "Helvetica", bold: "HelveticaBold", it: "HelveticaOblique", bi: "HelveticaBoldOblique", mono: "Courier" };
			var useTtf = !!window.fontkit; if (useTtf) doc.registerFontkit(window.fontkit);
			return Promise.all(Object.keys(names).map(function (k) {
				var p = useTtf ? fontFile(names[k]).then(function (bytes) { return doc.embedFont(bytes, { subset: true }); }) : Promise.reject();
				return p.catch(function () { return doc.embedFont(P.StandardFonts[std[k]]); }).then(function (f) { F[k] = f; sets[k] = new Set(f.getCharacterSet()); });
			}));
		}).then(function () {
			return Promise.all(B.filter(function (b) { return b.k === "img" && b.svg; }).map(function (b) { return svgImage(b.svg, 3).then(function (c) { return new Promise(function (res) { c.toBlob(function (bl) { bl.arrayBuffer().then(function (a) { return doc.embedPng(a); }).then(function (im) { b.png = im; b.pw = c.width / 3; b.ph = c.height / 3; res(); }, function () { res(); }); }); }); }, function () {}); }));
		}).then(function () {
			var PW = 595.28, PH = 841.89, M = 54, W = PW - 2 * M, page, y, ink = P.rgb(0.12, 0.14, 0.19), blue = P.rgb(0.12, 0.31, 0.75), grey = P.rgb(0.42, 0.45, 0.5);
			F.safe = function (t, f) { var s = sets[Object.keys(F).filter(function (k) { return F[k] === f; })[0]] || sets.reg, o = ""; for (var c of t) o += s.has(c.codePointAt(0)) ? c : "?"; return o; };
			function newPage() { page = doc.addPage([PW, PH]); y = M; }
			function room(h) { if (y + h > PH - M) newPage(); }
			function fontOf(r) { return r.m || r.tex ? F.mono : r.b && r.i ? F.bi : r.b ? F.bold : r.i ? F.it : F.reg; }
			function setOf(f) { for (var k in F) if (F[k] === f && sets[k]) return sets[k]; return sets.reg; }
			function ok(t, f) { var s = setOf(f); for (var c of t) if (!s.has(c.codePointAt(0))) return false; return true; }
			var picCache = {};
			function wordPic(t, size, r) { // a word with characters the font does not have (emoji, CJK...): a small picture, measured by the browser
				var key = t + "|" + size + "|" + !!r.b; if (picCache[key]) return picCache[key];
				var cv = document.createElement("canvas"), cx = cv.getContext("2d"), S = 4, f = (r.b ? "700 " : "400 ") + size * S + "px -apple-system, 'Segoe UI', 'Noto Sans', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";
				cx.font = f; var w = Math.ceil(cx.measureText(t).width) + 2; cv.width = w; cv.height = Math.ceil(size * S * 1.35);
				cx.font = f; cx.fillStyle = r.u ? "#1f4fbf" : "#1f2430"; cx.textBaseline = "alphabetic"; cx.fillText(t, 1, size * S * 1.02);
				return (picCache[key] = new Promise(function (res) { cv.toBlob(function (bl) { bl.arrayBuffer().then(function (a) { return doc.embedPng(a); }).then(function (im) { res({ im: im, w: w / S, h: cv.height / S, asc: size * 1.02 }); }, function () { res(null); }); }); }));
			}
			var links = [];
			function addLink(x1, y1, x2, y2, url) { links.push({ page: page, r: [x1, y1, x2, y2], url: url }); }
			// one paragraph of runs, wrapped; inline math is placed on the baseline at its own height
			function flow(runs, size, left, color, extraLead) {
				var items = [], x0 = M + left, maxW = W - left;
				runs.forEach(function (r) {
					if (r.t === "\n") { items.push({ br: true }); return; }
					if (r.tex && r.svg) { var bx = svgBox(r.svg), k = size / 1000; items.push({ m: r.svg, w: bx.w * k, asc: -bx.y * k, desc: (bx.h + bx.y) * k }); return; }
					var f = fontOf(r), sz = r.m || r.tex ? size * 0.92 : size;
					String(r.t).split(/(\s+)/).forEach(function (wd) {
						if (!wd) return;
						if (/^\s+$/.test(wd)) { items.push({ sp: f.widthOfTextAtSize(" ", sz) }); return; }
						if (ok(wd, f)) items.push({ t: wd, f: f, sz: sz, w: f.widthOfTextAtSize(wd, sz), u: r.u, c: r.u ? blue : color || ink });
						else items.push({ pic: wd, sz: sz, r: r, w: 0 });
					});
				});
				return Promise.all(items.map(function (it) { return it.pic ? wordPic(it.pic, it.sz, it.r).then(function (p) { it.p = p; it.w = p ? p.w : 0; }) : null; })).then(function () {
					var line = [], xp = 0;
					function flush() {
						while (line.length && line[line.length - 1].sp) line.pop();
						var asc = size * 0.93, desc = size * 0.27;
						line.forEach(function (it) { if (it.m) { asc = Math.max(asc, it.asc + 1); desc = Math.max(desc, it.desc + 1); } });
						room(asc + desc); var yb = PH - (y + asc), xx = x0;
						line.forEach(function (it) {
							if (it.sp) { xx += it.sp; return; }
							if (it.m) drawSvg(P, page, it.m, xx, yb, size, F, color || ink);
							else if (it.p) page.drawImage(it.p.im, { x: xx, y: yb - (it.p.h - it.p.asc), width: it.p.w, height: it.p.h });
							else if (it.t) { page.drawText(it.t, { x: xx, y: yb, size: it.sz, font: it.f, color: it.c }); if (it.u) { page.drawLine({ start: { x: xx, y: yb - 1.4 }, end: { x: xx + it.w, y: yb - 1.4 }, thickness: 0.5, color: blue }); if (/^(https?:|mailto:)/.test(it.u)) addLink(xx, yb - 2, xx + it.w, yb + it.sz * 0.8, it.u); } }
							xx += it.w;
						});
						y += asc + desc + size * (0.3 + (extraLead || 0)); line = []; xp = 0;
					}
					items.forEach(function (it) {
						if (it.br) { flush(); return; }
						if (it.sp) { if (line.length) { line.push(it); xp += it.sp; } return; }
						if (xp + it.w > maxW && line.length) flush();
						if (it.t && it.w > maxW) { // a very long word: cut it
							var s = it.t; while (s) { var n = s.length; while (n > 1 && it.f.widthOfTextAtSize(s.slice(0, n), it.sz) > maxW - xp) n--; var part = s.slice(0, n); line.push({ t: part, f: it.f, sz: it.sz, w: it.f.widthOfTextAtSize(part, it.sz), u: it.u, c: it.c }); s = s.slice(n); if (s) flush(); else xp += line[line.length - 1].w; }
							return;
						}
						if (it.m && it.w > maxW) { var k2 = maxW / it.w; it.w *= k2; it.asc *= k2; it.desc *= k2; }
						line.push(it); xp += it.w;
					});
					if (line.length) flush();
				});
			}
			newPage();
			var chain = Promise.resolve();
			B.forEach(function (b) {
				chain = chain.then(function () {
					if (b.k === "h") { y += 7; var hs = [0, 19, 16, 14, 12.5, 11.5, 11.5][b.lv] || 12; return flow(b.runs.map(function (r) { var c = {}; for (var q in r) c[q] = r[q]; c.b = true; return c; }), hs, 0).then(function () { y += 2; }); }
					if (b.k === "p") return flow(b.runs, 10.5, 18 * (b.d || 0)).then(function () { y += 5; });
					if (b.k === "li") return flow([{ t: b.mark + " " }].concat(b.runs), 10.5, 14 + 18 * b.d).then(function () { y += 2; });
					if (b.k === "quote") { var y0 = y, p0 = page; return flow(b.runs, 10.5, 16, grey).then(function () { if (page === p0) page.drawRectangle({ x: M + 3, y: PH - y, width: 2.5, height: y - y0 - 3, color: P.rgb(0.8, 0.82, 0.88) }); y += 5; }); }
					if (b.k === "code") {
						var cs = 8.8, lh = cs * 1.45, cw = F.mono.widthOfTextAtSize("M", cs), per = Math.max(10, Math.floor((W - 12) / cw));
						b.text.split("\n").forEach(function (l) {
							var parts = []; if (!l) parts.push(""); while (l.length) { parts.push(l.slice(0, per)); l = l.slice(per); }
							parts.forEach(function (s) { room(lh); page.drawRectangle({ x: M, y: PH - y - lh, width: W, height: lh, color: P.rgb(0.95, 0.953, 0.965) }); if (s) page.drawText(F.safe(s, F.mono), { x: M + 6, y: PH - y - lh + cs * 0.42, size: cs, font: F.mono, color: ink }); y += lh; });
						});
						y += 8; return;
					}
					if (b.k === "tex" && b.svg) {
						var bx = svgBox(b.svg), size = 12, k = size / 1000, w = bx.w * k, asc = -bx.y * k, desc = (bx.h + bx.y) * k;
						if (w > W) { size *= W / w; k = size / 1000; w = W; asc = -bx.y * k; desc = (bx.h + bx.y) * k; }
						y += 4; room(asc + desc); drawSvg(P, page, b.svg, M + (W - w) / 2, PH - (y + asc), size, F, ink); y += asc + desc + 9; return;
					}
					if (b.k === "tex") return flow([{ t: b.tex, tex: true }], 10.5, 30).then(function () { y += 5; });
					if (b.k === "img" && b.png) { var iw = b.pw, ih = b.ph, s2 = Math.min(1, W / iw, (PH - 2 * M) / ih); iw *= s2; ih *= s2; room(ih + 8); page.drawImage(b.png, { x: M, y: PH - y - ih, width: iw, height: ih }); y += ih + 8; return; }
					if (b.k === "table" && b.rows.length) {
						var n = Math.max.apply(null, b.rows.map(function (r) { return r.length; })), colW = W / n, ts = 9, tl = ts * 1.3;
						b.rows.forEach(function (r, i) {
							var f = i ? F.reg : F.bold;
							var lines = []; for (var j = 0; j < n; j++) { var out = [], cur = ""; String(r[j] == null ? "" : r[j]).split(/\s+/).forEach(function (wd) { wd = F.safe(wd, f); var tst = cur ? cur + " " + wd : wd; if (f.widthOfTextAtSize(tst, ts) > colW - 8 && cur) { out.push(cur); cur = wd; } else cur = tst; }); out.push(cur); lines.push(out); }
							var h = Math.max.apply(null, lines.map(function (l) { return l.length; })) * tl + 6; room(h);
							if (!i) page.drawRectangle({ x: M, y: PH - y - h, width: W, height: h, color: P.rgb(0.933, 0.94, 0.965) });
							for (var c = 0; c < n; c++) { page.drawRectangle({ x: M + c * colW, y: PH - y - h, width: colW, height: h, borderColor: P.rgb(0.78, 0.8, 0.84), borderWidth: 0.6 }); lines[c].forEach(function (l, q) { if (l) page.drawText(l, { x: M + c * colW + 4, y: PH - y - 3 - ts - q * tl, size: ts, font: f, color: ink }); }); }
							y += h;
						});
						y += 8;
					}
				});
			});
			return chain.then(function () {
				links.forEach(function (L) { try { var a = doc.context.register(doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: L.r, Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: P.PDFString.of(L.url) } })); L.page.node.addAnnot(a); } catch (e) { /* no link */ } });
				doc.setTitle(title.replace(/-/g, " ")); doc.setCreator("MES AI, mes.fm/ai"); doc.setProducer("MES AI (pdf-lib)");
				return doc.save();
			});
		}).then(function (bytes) { return new File([bytes], title + ".pdf", { type: "application/pdf" }); });
	}

	function openIn(kind, md, el) {
		var name = baseName(md);
		if (kind === "latex") {
			var L = texList(md), out = [], len = 0;
			L.forEach(function (t) { var s = t.d ? "$$\n" + t.tex + "\n$$" : "$" + t.tex + "$"; if (len + s.length < 6000) { out.push(s); len += s.length + 2; } });
			if (!out.length) return Promise.reject(new Error("This answer has no math to open."));
			window.open("/latex?tex=" + encodeURIComponent(out.join("\n\n")), "_blank", "noopener");
			return Promise.resolve(out.length < L.length ? "some" : "all");
		}
		if (kind === "text") return sendFile("/text", function () { return new File([md], name + ".md", { type: "text/markdown" }); });
		if (kind === "docx") return sendFile("/docx", function () { return docx(el, name); });
		if (kind === "pdf") return sendFile("/pdf", function () { return typeset(el).then(function () { return pdfVec(el, name).catch(function () { return pdf(el, name); }); }); });
		return Promise.reject(new Error("unknown"));
	}

	window.MESAIRich = { setT: function (fn) { T = fn; }, render: render, enhance: enhance, typeset: typeset, texList: texList, pullMath: pullMath, normSpec: normSpec, chartSvg: chartSvg, num: num, openIn: openIn, blocks: blocks, docx: docx, pdf: pdf, pdfVec: pdfVec, zip: zip, crc32: crc32 };
	if (typeof module !== "undefined" && module.exports) module.exports = window.MESAIRich;
})();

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
