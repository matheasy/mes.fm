#!/usr/bin/env python3
"""
build-www.py -- assemble pdf-app/www/ from the live MES PDF pages:
  mes.fm/pdf (editor: js/pdf.js) and the six PDF tools (merge, split, organize, jpg-to-pdf, pdf-to-jpg, compress: js/merge-pdf.js).

Same idea as the other MES apps (upscale-app, audio-app): each page keeps its tool block (<div class="tu pd" id="pd"> / <div class="tu"
id="pt" data-mode=...>), the page's inline CSS and its script, inside a small app header / menu. Web-only parts (site header, AdSense,
sidebar, comments, main.js, track.js, the FAQ text, the Cloud button) are left out. index.html is the app's home with one tile per tool.

Offline: pdf.js 3.11.174 (+ worker), pdf-lib 1.17.1 and the six handwriting fonts of the Sign tool are copied into www/vendor.
Only OCR (Tesseract.js, for scanned PDFs) still downloads when used.

App-only patches (string replacements, asserted so a web change can't silently break them):
- CDN script paths -> vendor/;
- downloads go through window.MESAppSave (native.js: Save to Files / Downloads, Share, Print);
- Print -> the phone's print dialog (window.MESAppPrint);
- links between the PDF pages -> the app's own pages; hand-offs to the Word / Text viewers are dropped.

Idempotent: wipes and regenerates www/ each run. Then `npx cap sync`.
"""

import re
import shutil
import urllib.request
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
SITE = REPO / "mes.fm"
WWW = APP / "www"
CACHE = APP / "vendor-cache"
EXT = "https://mes.fm"
VERSION = "1.0"
IOS_ID = "6840862916"   # App Store Connect app id (MES PDF: Edit, Sign & Merge)
CDN = "https://cdnjs.cloudflare.com/ajax/libs/"
VENDOR = {
    "pdf.min.js": CDN + "pdf.js/3.11.174/pdf.min.js",
    "pdf.worker.min.js": CDN + "pdf.js/3.11.174/pdf.worker.min.js",
    "pdf-lib.min.js": CDN + "pdf-lib/1.17.1/pdf-lib.min.js",
}
FONT_CSS = "https://fonts.googleapis.com/css2?family=Caveat:wght@600&family=Dancing+Script:wght@600&family=Great+Vibes&family=Homemade+Apple&family=Mrs+Saint+Delafield&family=Sacramento&display=swap"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

# app page -> (web page folder, title, short title, one-line description, icon)
TOOLS = [
    ("edit", "pdf", "Edit & sign PDF", "Edit & sign", "Add text, sign, fill forms, highlight, draw, cover, rotate and reorder pages", "✍️"),
    ("merge", "merge-pdf", "Merge PDFs", "Merge", "Join several PDFs into one, in the order you choose", "🔗"),
    ("split", "split-pdf", "Split PDF", "Split", "Cut a PDF into parts or take out the pages you need", "✂️"),
    ("organize", "organize-pdf", "Organize pages", "Organize", "Move, rotate, delete and add pages", "🗂️"),
    ("jpg-to-pdf", "jpg-to-pdf", "Photos to PDF", "Photos to PDF", "Turn photos and scans into one PDF", "🖼️"),
    ("pdf-to-jpg", "pdf-to-jpg", "PDF to pictures", "PDF to pictures", "Save PDF pages as JPG or PNG pictures", "📷"),
    ("compress", "compress-pdf", "Compress PDF", "Compress", "Make a PDF smaller to email or upload", "🗜️"),
]
LINKMAP = {"/pdf": "edit.html", "/merge-pdf": "merge.html", "/split-pdf": "split.html", "/organize-pdf": "organize.html",
           "/jpg-to-pdf": "jpg-to-pdf.html", "/pdf-to-jpg": "pdf-to-jpg.html", "/compress-pdf": "compress.html", "/pdf-tools": "index.html"}


def balanced(fragment: str) -> str:
    opens = len(re.findall(r"<div\b", fragment))
    closes = len(re.findall(r"</div>", fragment))
    while closes > opens:
        i = fragment.rfind("</div>")
        fragment = fragment[:i] + fragment[i + 6:]
        closes -= 1
    assert closes == opens, "unbalanced markup: %d open, %d close" % (opens, closes)
    return fragment


def extract(html: str, start_tag: str):
    html = re.sub(r"\s*<!-- ANDROID-TESTERS-BANNER -->.*?<!-- /ANDROID-TESTERS-BANNER -->", "", html, flags=re.S)
    head = html.split("<body", 1)[0]
    styles = re.findall(r"<style>(.*?)</style>", head, flags=re.S)
    css = "\n".join(styles[:2])
    start = html.index(start_tag)
    end = html.index("<!-- PC (Responsive/Rectangle)", start)
    tool = html[start:end].rstrip()
    tool = re.sub(r'\s*<div class="tu-seo">.*?</div>\s*(?=</div>\s*$|<div class="pt-more"|$)', "", tool, flags=re.S)
    tool = re.sub(r'<div class="tu-seo">.*', "", tool, flags=re.S)   # FAQ text is web-only (always last in the block)
    tool = re.sub(r'\s*<div class="pt-more">.*?</div>', "", tool, flags=re.S)
    tool = re.sub(r"\s*<script[^>]*>.*?</script>", "", tool, flags=re.S)
    return css, balanced(tool)


def rewrite_links(tool: str) -> str:
    for k, v in LINKMAP.items():
        tool = tool.replace('href="%s"' % k, 'href="%s"' % v)
    tool = re.sub(r'href="/([^"]*)"', r'href="%s/\1" target="_blank" rel="noopener"' % EXT, tool)
    tool = re.sub(r'<a (?![^>]*\btarget=)([^>]*href="https?://[^"]+")', r'<a target="_blank" rel="noopener" \1', tool)
    return tool


def fetch(url: str, ua: str = "mes-pdf-app-build/1.0") -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": ua})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def vendor(name: str, url: str) -> Path:
    CACHE.mkdir(exist_ok=True)
    f = CACHE / name
    if not f.exists() or f.stat().st_size < 200:
        print("  downloading", url)
        f.write_bytes(fetch(url, UA))
    return f


def fonts() -> None:
    """The Sign tool's six Google handwriting fonts (SIL OFL), Latin subset only, as local woff2 files + fonts.css."""
    css_f = CACHE / "fonts.css"
    if not css_f.exists():
        CACHE.mkdir(exist_ok=True)
        css_f.write_bytes(fetch(FONT_CSS, UA))
    css = css_f.read_text()
    blocks = re.findall(r"/\* ([\w-]+) \*/\s*(@font-face\s*\{.*?\})", css, flags=re.S)
    out = []
    (WWW / "vendor" / "fonts").mkdir(parents=True, exist_ok=True)
    for sub, block in blocks:
        if sub != "latin":
            continue
        url = re.search(r"url\((https://[^)]+)\)", block).group(1)
        fam = re.search(r"font-family: '([^']+)'", block).group(1).replace(" ", "")
        name = fam + ".woff2"
        src = vendor("font-" + name, url)
        shutil.copy(src, WWW / "vendor" / "fonts" / name)
        out.append(block.replace(url, "fonts/" + name))
    assert len(out) == 6, "expected 6 signature fonts, got %d" % len(out)
    (WWW / "vendor" / "fonts.css").write_text("\n".join(out) + "\n", encoding="utf-8")


APP_CSS = """
html,body{margin:0;padding:0;overscroll-behavior-y:none;}
html,body,button,a,input,label,summary,select{touch-action:manipulation;}
body{background:#f6f3f3;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;
  padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);}
body.dark-mode{background:#16141a;color:#e9e6ec;}
/* the site's CSS reset paints these #333; on the dark app background they must follow the page colour instead */
body.dark-mode :where(div,span,p,h1,h2,h3,h4,h5,h6,b,strong,em,small,label,li,dt,dd,td,th,i,u,legend,figcaption){color:inherit;}
#app-bar{position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:.6em;background:#d9363e;color:#fff;
  padding:calc(env(safe-area-inset-top) + .5em) .8em .55em .8em;box-shadow:0 1px 6px rgba(0,0,0,.3);}
#app-bar img{width:34px;height:34px;border-radius:8px;flex:none;}
#app-bar .name{flex:1;min-width:0;font-size:1.15em;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.hb{all:unset;cursor:pointer;color:#fff;box-sizing:border-box;}
#back-btn{width:40px;height:40px;display:flex;align-items:center;justify-content:center;flex:none;margin-left:-.3em;}
#back-btn svg{width:26px;height:26px;stroke:#fff;}
#menu-btn{width:42px;height:42px;border:1.5px solid rgba(255,255,255,.7);border-radius:11px;display:flex;align-items:center;justify-content:center;flex:none;}
#menu-btn svg{width:22px;height:22px;stroke:#fff;}
#menu{position:fixed;right:10px;top:calc(env(safe-area-inset-top) + 58px);z-index:2147483001;width:min(19em,calc(100vw - 20px));background:#fff;color:#222;border-radius:14px;
  box-shadow:0 8px 28px rgba(0,0,0,.3);padding:.4em 0;display:none;max-height:calc(100vh - env(safe-area-inset-top) - 80px);overflow:auto;border:1px solid #eedcdd;}
body.dark-mode #menu{background:#221e26;color:#e9e6ec;border-color:#3d343f;}
#menu.open{display:block;}
#menu a{display:block;width:100%;text-align:left;box-sizing:border-box;padding:.72em 1em;color:#b4232b;font-weight:600;text-decoration:none;border-top:1px solid #f1e6e7;font-size:.97em;}
#menu a.cur{background:#fbeeee;}
body.dark-mode #menu a{color:#ffb4b8;border-top-color:#352d37;}
body.dark-mode #menu a.cur{background:#33262a;}
#menu .sec{padding:.55em 1em .2em;font-size:.72em;letter-spacing:.06em;text-transform:uppercase;color:#777;border-top:1px solid #f1e6e7;}
#menu .sec:first-child{border-top:0;}
body.dark-mode #menu .sec{color:#aaa1ad;border-top-color:#352d37;}
#menu-scrim{position:fixed;inset:0;z-index:2147483000;display:none;}
#menu-scrim.open{display:block;}
#app-main{padding:.8em .6em 0 .6em;max-width:70em;margin:0 auto;}
body.app-edit #app-main{padding:0;max-width:none;}
body.app-edit #app-foot{display:none;}
body.app-edit #pd:not(.pd-win){height:calc(100dvh - var(--abh,60px)) !important;margin:0;border-radius:0;}
body.app-edit #pd-grip{display:none !important;}
#app-foot{padding:1.2em 1em calc(env(safe-area-inset-bottom) + 2em) 1em;font-size:.85em;line-height:1.5;color:#555;max-width:46em;margin:0 auto;}
body.dark-mode #app-foot{color:#aaa1ad;}
#app-foot p{margin:0 0 .8em 0;color:inherit;}
#app-foot a{color:#b4232b;font-weight:600;margin-right:1.1em;}
body.dark-mode #app-foot a{color:#ffb4b8;}
#app-foot strong{color:inherit;}
.tu-toast,.app-toast{z-index:2147483647 !important;bottom:calc(env(safe-area-inset-bottom) + 1.5em) !important;}
.app-toast{position:fixed;left:50%;transform:translateX(-50%);background:#222;color:#fff;padding:.7em 1.1em;border-radius:10px;max-width:90vw;font-size:.92em;box-shadow:0 4px 16px rgba(0,0,0,.35);}
/* home */
.hm-h{font-size:1.25em;font-weight:800;margin:.4em .2em .2em;color:#222;}
body.dark-mode .hm-h{color:#f2eef4;}
.hm-s{margin:0 .2em 1em;color:#666;font-size:.93em;line-height:1.45;}
body.dark-mode .hm-s{color:#aaa1ad;}
.hm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(15.5em,1fr));gap:.7em;}
.hm-t{display:flex;align-items:center;gap:.8em;padding:.9em 1em;background:#fff;border:1px solid #eedcdd;border-radius:14px;text-decoration:none;color:#222;box-shadow:0 1px 3px rgba(0,0,0,.05);}
.hm-t:active{transform:scale(.99);}
.hm-t.big{grid-column:1/-1;background:#d9363e;border-color:#d9363e;color:#fff;}
body.dark-mode .hm-t{background:#221e26;border-color:#3d343f;color:#e9e6ec;}
body.dark-mode .hm-t.big{background:#b4232b;border-color:#b4232b;color:#fff;}
.hm-i{font-size:1.8em;width:1.6em;text-align:center;flex:none;}
.hm-t b{display:block;font-size:1.05em;margin-bottom:.15em;color:inherit;}
.hm-t span{display:block;font-size:.85em;line-height:1.35;opacity:.8;color:inherit;}
.hm-open{display:block;width:100%;margin:1em 0 .2em;padding:.9em;border-radius:12px;border:2px dashed #d9363e;background:transparent;color:#b4232b;font:inherit;font-weight:700;font-size:1.02em;}
body.dark-mode .hm-open{color:#ffb4b8;border-color:#b4232b;}
/* save sheet (native.js) */
#as-scrim{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;}
#as-box{background:#fff;color:#222;width:min(30em,100%);border-radius:16px 16px 0 0;padding:.6em .7em calc(env(safe-area-inset-bottom) + .8em) .7em;box-sizing:border-box;}
body.dark-mode #as-box{background:#221e26;color:#e9e6ec;}
#as-box .t{font-size:.85em;color:#777;text-align:center;padding:.4em .5em .7em;word-break:break-all;}
#as-box button{display:block;width:100%;margin:.35em 0;padding:.85em;border-radius:12px;border:0;font:inherit;font-weight:700;font-size:1.02em;background:#fbecec;color:#b4232b;}
#as-box button.p{background:#d9363e;color:#fff;}
body.dark-mode #as-box button{background:#3a2b30;color:#ffd3d5;}
body.dark-mode #as-box button.p{background:#d9363e;color:#fff;}
"""
BURGER = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
BACK = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>'

CONTROLS_JS = """
(function(){
  var menu=document.getElementById("menu"), scrim=document.getElementById("menu-scrim");
  function toggle(open){ menu.classList.toggle("open",open); scrim.classList.toggle("open",open); }
  document.getElementById("menu-btn").addEventListener("click",function(e){ e.stopPropagation(); toggle(!menu.classList.contains("open")); });
  scrim.addEventListener("click",function(){ toggle(false); });
  menu.addEventListener("click",function(e){ if(e.target.tagName==="A") toggle(false); });
  var bar=document.getElementById("app-bar");
  function abh(){ document.documentElement.style.setProperty("--abh",bar.offsetHeight+"px"); }
  abh(); addEventListener("resize",abh); if(window.ResizeObserver) new ResizeObserver(abh).observe(bar);
  var back=document.getElementById("back-btn");
  if(back) back.addEventListener("click",function(e){ if(window.PD&&window.PD.dirty&&!confirm("Leave without saving your changes?")){ e.preventDefault(); } });
  var mq=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)");
  function th(){ document.body.classList.toggle("dark-mode",!!(mq&&mq.matches)); }
  th(); if(mq&&mq.addEventListener) mq.addEventListener("change",th);
  if(window.MESLinkOpen){ var P=window.MESLinkOpen.PAGE; P.pdf="edit.html"; delete P.docx; delete P.text; }
})();
"""

EDIT_JS = """
(function(){
  /* phones: the top row of the editor is too wide, so Bookmarks and Full window (and the zoom buttons on small phones) go behind the editor's own "more" button */
  var root=document.getElementById("pd"), bar=document.getElementById("pd-morebar"); if(!root||!bar) return;
  var ids=[["pd-winbtn",9999],["pd-bmbtn",9999],["pd-zout",395],["pd-zin",395]], homes={};
  ids.forEach(function(x){ var el=document.getElementById(x[0]); if(el){ var m=document.createComment(""); el.parentNode.insertBefore(m,el); homes[x[0]]=m; } });
  function fit(){ var narrow=root.classList.contains("pd-compact"), w=root.clientWidth;
    ids.forEach(function(x){ var el=document.getElementById(x[0]), m=homes[x[0]]; if(!el||!m) return; var away=narrow&&w<x[1];
      if(away&&el.parentNode!==bar) bar.appendChild(el); else if(!away&&el.parentNode===bar) m.parentNode.insertBefore(el,m.nextSibling); }); }
  fit(); if(window.ResizeObserver) new ResizeObserver(fit).observe(root); new MutationObserver(fit).observe(root,{attributes:true,attributeFilter:["class"]});
})();
"""

HOME_JS = """
(function(){
  var b=document.getElementById("hm-open"), inp=document.getElementById("hm-file");
  b.addEventListener("click",function(){ inp.click(); });
  inp.addEventListener("change",function(){ var f=inp.files&&inp.files[0]; if(f&&window.MESLinkOpen) window.MESLinkOpen.sendTo("pdf",f,{}); });
})();
"""


def menu(cur: str) -> str:
    items = ['<div class="sec">PDF tools</div>', '<a href="index.html"%s>Home</a>' % (' class="cur"' if cur == "index" else "")]
    for slug, _web, title, _s, _d, icon in TOOLS:
        items.append('<a href="%s.html"%s>%s&nbsp; %s</a>' % (slug, ' class="cur"' if cur == slug else "", icon, title))
    items += ['<div class="sec">More from MES</div>',
              '<a href="%s/docx" target="_blank" rel="noopener">Word Viewer</a>' % EXT,
              '<a href="%s/text" target="_blank" rel="noopener">Text Viewer</a>' % EXT,
              '<a href="%s/photo" target="_blank" rel="noopener">Photo Editor</a>' % EXT,
              '<div class="sec">About</div>',
              '<a href="%s/pdf-tools" target="_blank" rel="noopener">MES PDF website</a>' % EXT,
              '<a href="%s/privacy-policy#pdf-app" target="_blank" rel="noopener">Privacy Policy</a>' % EXT,
              '<a href="%s/contact" target="_blank" rel="noopener">Contact us</a>' % EXT]
    return "\n  ".join(items)


def page(cur: str, title: str, css: str, body: str, scripts: str, extra_head: str = "") -> str:
    back = "" if cur == "index" else '<a id="back-btn" class="hb" href="index.html" aria-label="Back to all PDF tools">%s</a>' % BACK
    logo = '<img src="img/logo.png" alt="" width="34" height="34">' if cur == "index" else ""
    return """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>%(title)s</title>
%(extra_head)s<style>%(css)s</style>
<style>%(app_css)s</style>
</head>
<body class="app-%(cur)s">
<header id="app-bar" role="banner">
  %(back)s%(logo)s
  <div class="name">%(title)s</div>
  <button id="menu-btn" class="hb" type="button" aria-label="Menu">%(burger)s</button>
</header>
<div id="menu-scrim"></div>
<nav id="menu" aria-label="Menu">
  %(menu)s
</nav>
<main id="app-main">
%(body)s
</main>
<div id="app-foot">
  <p><strong>Your files stay on this phone.</strong> Every PDF is opened, changed and saved on the phone itself. Nothing is uploaded. No accounts, no ads, no tracking.</p>
  <p><a href="%(ext)s/privacy-policy#pdf-app" target="_blank" rel="noopener">Privacy Policy</a><a href="%(ext)s/contact" target="_blank" rel="noopener">Contact</a><a href="%(ext)s/pdf-tools" target="_blank" rel="noopener">Website</a></p>
  <p>Version %(version)s &middot; Math Easy Solutions &middot; mes.fm</p>
</div>
%(scripts)s
<script>%(controls)s</script>
</body>
</html>
""" % dict(cur=cur, title=title, css=css, app_css=APP_CSS, back=back, logo=logo, burger=BURGER, menu=menu(cur), body=body,
           ext=EXT, version=VERSION, scripts=scripts, controls=CONTROLS_JS, extra_head=extra_head)


def patch(s: str, pairs, what: str) -> str:
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:90])
        s = s.replace(old, new)
    return s


VENDOR_PATCH = [
    ('"https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"', '"vendor/pdf.min.js"'),
    ('"https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"', '"vendor/pdf.worker.min.js"'),
    ('"https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js"', '"vendor/pdf-lib.min.js"'),
]


def build_editor() -> None:
    html = (SITE / "pdf" / "index.html").read_text(encoding="utf-8")
    css, tool = extract(html, '<div class="tu pd" id="pd"')
    tool = re.sub(r'\s*<div class="pd-empty-s">Have a Word document\?.*?</div>', "", tool, flags=re.S)   # the Word Viewer is not in the app
    tool = rewrite_links(tool)
    tool = patch(tool, [
        ("Everything happens in your browser: your PDF is never uploaded.", "Everything happens on this phone: your PDF is never uploaded."),
        ("&hellip;or drop a PDF anywhere here. Password-protected files work too. Google Docs, Google Drive and Dropbox links work if the file is shared publicly.",
         "Or open a PDF from another app (Files, Mail, WhatsApp...) with <b>Share</b> or <b>Open in</b> &rarr; MES PDF. Password-protected files work too."),
    ], "pdf/index.html empty state")
    tool = patch(tool, [('<span class="pd-lbl"> Download PDF</span>', '<span class="pd-lbl"> Save PDF</span>'), ('title="Download the edited PDF"', 'title="Save, share or print the edited PDF"')], "pdf/index.html")
    # links: the share sheet does it better (kept in the page, hidden: the script wires them up)
    tool = patch(tool, [('id="pd-openlink"', 'id="pd-openlink" hidden style="display:none"'), ('<form class="pd-linkform"', '<form class="pd-linkform" hidden style="display:none"')], "pdf/index.html links")
    js = (SITE / "pdf" / "js" / "pdf.js").read_text(encoding="utf-8")
    js = patch(js, VENDOR_PATCH + [
        ('"https://fonts.googleapis.com/css2?family=Caveat:wght@600&family=Dancing+Script:wght@600&family=Great+Vibes&family=Homemade+Apple&family=Mrs+Saint+Delafield&family=Sacramento&display=swap"', '"vendor/fonts.css"'),
        ('function save(bytes, name) { if (PD.saveCopy) return PD.saveCopy(bytes, name); var blob = new Blob([bytes], { type: "application/pdf" }),',
         'function save(bytes, name) { if (window.MESAppSave) return window.MESAppSave(new Blob([bytes], { type: "application/pdf" }), name); var blob = new Blob([bytes], { type: "application/pdf" }),'),
        ('PD.toast("Downloaded " + name + " (" + M.formatBytes(r.bytes.length) + ")", 3500);', 'if (!window.MESAppSave) PD.toast("Downloaded " + name + " (" + M.formatBytes(r.bytes.length) + ")", 3500);'),
        ('<h3>Download your PDF</h3>', '<h3>Save your PDF</h3>'),
        ('id="pd-x-go">Download</button>', 'id="pd-x-go">Save</button>'),
        ('PD.printPdf = async function () {\n\t\tif (!PD.doc) return PD.toast("Open a PDF first"); PD.endEdit();',
         'PD.printPdf = async function () {\n\t\tif (!PD.doc) return PD.toast("Open a PDF first"); PD.endEdit(); if (window.MESAppPrint) { try { PD.toast("Preparing to print..."); var rp = await PD.exportBytes({ flatten: false }); return window.MESAppPrint(new Blob([rp.bytes], { type: "application/pdf" }), M.editedName(PD.doc.name)); } catch (e) { return PD.toast("Could not prepare the PDF for printing", 4000); } }'),
        ('"/main_js/site-read-aloud.js?v=2"', '"js/site-read-aloud.js"'),
        ("Save it in this browser for next time (it never leaves your device)", "Save it on this phone for next time (it never leaves your phone)"),
        ("They are stored only in this browser.", "They are stored only on this phone."),
        ("Could not save the signature in this browser", "Could not save the signature on this phone"),
    ], "pdf.js")
    # a phone is tapped, not clicked
    for a, b in (('"Click a line', '"Tap a line'), ('"Click an item to select it. Drag to move, drag a corner to resize, press Delete to remove. Drag over the page\'s own text (or double-click a word) to copy or highlight it."', '"Tap an item to select it. Drag to move, drag a corner to resize. Drag over the page\'s own text to copy or highlight it."'),
                 ('"Click on the page', '"Tap the page'), ('"Click the page', '"Tap the page'), ('"Click to add', '"Tap to add'), ('"Click to place', '"Tap to place'),
                 ('"Click where the picture', '"Tap where the picture'), ("Click on a line of text.", "Tap a line of text.")):
        assert a in js, "pdf.js changed: " + a[:60]
        js = js.replace(a, b)
    (WWW / "js" / "pdf.js").write_text(js, encoding="utf-8")
    scripts = "\n".join('<script src="js/%s"></script>' % n for n in ("native.js", "link-open.js", "find-bar.js", "pdf.js")) + "\n<script>%s</script>" % EDIT_JS
    (WWW / "edit.html").write_text(page("edit", "Edit & sign PDF", css, tool, scripts), encoding="utf-8")


def build_tools() -> None:
    js = (SITE / "merge-pdf" / "js" / "merge-pdf.js").read_text(encoding="utf-8")
    js = patch(js, VENDOR_PATCH + [
        ('function save(blob, name) { var url', 'function save(blob, name) { if (window.MESAppSave) return window.MESAppSave(blob, name); var url'),
        ('data-dl="\' + i + \'">Download<', 'data-dl="\' + i + \'">Save<'),
        ('id="pt-zip">Download ZIP', 'id="pt-zip">Save all'),
        ('"Drop two or more PDFs here, put', '"Choose two or more PDFs, put'),
        ('"Drop a PDF here, then choose how to split', '"Choose a PDF, then choose how to split'),
        ('"Drop a PDF here to reorder,', '"Choose a PDF to reorder,'),
        ('"Drop JPG, PNG or WebP pictures here. Each', '"Choose photos or scans (JPG, PNG, WebP). Each'),
        ('"Drop a PDF here to save its pages', '"Choose a PDF to save its pages'),
        ('"Drop a PDF here, then choose how much', '"Choose a PDF, then choose how much'),
        ('"Drop more PDFs here"', '"Add more PDFs"'),
        ('"Drop more pictures here"', '"Add more pictures"'),
        ('if (e.target.id === "pt-zip") {', 'if (e.target.id === "pt-zip" && window.MESAppSaveAll && list.every(function (r) { return /^image\\//.test(r.blob.type); })) { window.MESAppSaveAll(list.map(function (r) { return { blob: r.blob, name: r.name }; })); return; } if (e.target.id === "pt-zip") {'),
    ], "merge-pdf.js")
    (WWW / "js" / "pdf-tools.js").write_text(js, encoding="utf-8")
    scripts = "\n".join('<script src="js/%s"></script>' % n for n in ("native.js", "link-open.js", "pdf-tools.js"))
    for slug, web, title, _s, _d, _i in TOOLS[1:]:
        html = (SITE / web / "index.html").read_text(encoding="utf-8")
        css, tool = extract(html, '<div class="tu" id="pt"')
        tool = rewrite_links(tool)
        tool = patch(tool, [("Private: your files are processed in this browser and never uploaded.", "Private: your files are processed on this phone and never uploaded.")], web)
        tool = patch(tool, [('<form class="pt-linkform"', '<form class="pt-linkform" hidden style="display:none"')], web)
        (WWW / (slug + ".html")).write_text(page(slug, title, css, tool, scripts), encoding="utf-8")


def build_home() -> None:
    tiles = []
    for i, (slug, _web, title, _s, desc, icon) in enumerate(TOOLS):
        tiles.append('<a class="hm-t%s" href="%s.html"><span class="hm-i">%s</span><div><b>%s</b><span>%s</span></div></a>' % (" big" if i == 0 else "", slug, icon, title, desc))
    body = """<div class="hm-h">Your PDF tools</div>
<p class="hm-s">Edit, sign, merge, split and shrink PDFs right on your phone. Free, private, works offline. Open a PDF from another app with <b>Share</b> or <b>Open in</b> &rarr; MES PDF.</p>
<div class="hm-grid">
%s
</div>
<button type="button" class="hm-open" id="hm-open">📂 Open a PDF</button>
<input type="file" id="hm-file" accept="application/pdf,.pdf" hidden>
""" % "\n".join(tiles)
    scripts = '<script src="js/native.js"></script>\n<script src="js/link-open.js"></script>\n<script>%s</script>' % HOME_JS
    (WWW / "index.html").write_text(page("index", "MES PDF", "", body, scripts), encoding="utf-8")


def main() -> None:
    if WWW.exists():
        shutil.rmtree(WWW)
    for d in ("js", "img", "vendor"):
        (WWW / d).mkdir(parents=True)
    for n, u in VENDOR.items():
        shutil.copy(vendor(n, u), WWW / "vendor" / n)
    fonts()
    build_home()
    build_editor()
    build_tools()
    shutil.copy(APP / "native.js", WWW / "js" / "native.js")
    lo = (SITE / "main_js" / "link-open.js").read_text(encoding="utf-8")
    lo = patch(lo, [('timed("/api/image-fetch?url="', 'timed("https://mes.fm/api/image-fetch?url="')], "link-open.js")
    (WWW / "js" / "link-open.js").write_text(lo, encoding="utf-8")
    for n in ("find-bar.js", "site-read-aloud.js"):
        shutil.copy(SITE / "main_js" / n, WWW / "js" / n)

    from PIL import Image
    Image.open(APP / "assets" / "icon.png").convert("RGB").resize((136, 136), Image.LANCZOS).save(WWW / "img" / "logo.png", optimize=True)

    for f in sorted(WWW.glob("*.html")):
        out = f.read_text(encoding="utf-8")
        bad = [p for p in ("googletagmanager", "adsbygoogle", "fastcomments", 'src="/main_js/', "googlesyndication", 'href="/', "data-src=", "class=\"tu-seo\"") if p in out]
        print("  %-16s %7d bytes%s" % (f.name, len(out), ("  <-- CHECK: " + ", ".join(bad)) if bad else ""))
    print("done -> %s" % WWW)


def add_update_note() -> None:
    """'Update available' note + burger-menu item (shared ../app_update.py, ../mes.fm/main_js/app-update.js)."""
    import sys
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(APP, "pdf", IOS_ID, "fm.mes.pdf", "*")


if __name__ == "__main__":
    main()
    add_update_note()
