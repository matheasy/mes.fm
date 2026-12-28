#!/usr/bin/env python3
"""
build-www.py -- assemble scan-app/www/ from the live MES Document Scanner page (mes.fm/scan/index.html + js/scan.js).

Same idea as the other MES apps (audio-app, polls-app): keeps the tool block <div class="tu sc" id="sc">, the page's inline CSS
and the script, and writes a small app header / menu / footer around them. Web-only parts (site header, AdSense, sidebar,
comments, main.js, track.js, the FAQ text) are left out.

Offline: pdf-lib 1.17.1 is copied into www/vendor, so scanning and making PDFs work without a connection. Only reading the text
(Tesseract.js) downloads its files when first used.

App-only patches to scan.js (string replacements, asserted so a web change can't silently break them):
- pdf-lib points at the bundled copy;
- downloads already go through window.MESAppSave / MESAppSaveAll (native.js) when they exist;
- buttons marked data-web (Open in PDF Editor, Translate) are left out.

Idempotent: wipes and regenerates www/ each run. Re-run after build_tool_apps.py --only=scan, then `npx cap sync`.
"""

import re
import shutil
import sys
import urllib.request
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
sys.path.insert(0, str(REPO))
import app_styles   # noqa: E402  (the page's CSS, found by content)
SITE = REPO / "mes.fm"
SRC = SITE / "scan"
WWW = APP / "www"
CACHE = APP / "vendor-cache"
EXT = "https://mes.fm"
VERSION = "1.0"
VENDOR = {"pdf-lib.min.js": "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js"}
IOS_ID = "6846637539"   # App Store Connect app id (MES Scanner: Scan to PDF)


def balanced(fragment: str) -> str:
    opens = len(re.findall(r"<div\b", fragment))
    closes = len(re.findall(r"</div>", fragment))
    while closes > opens:
        i = fragment.rfind("</div>")
        fragment = fragment[:i] + fragment[i + 6:]
        closes -= 1
    assert closes == opens, "unbalanced markup: %d open, %d close" % (opens, closes)
    return fragment


def extract(html: str):
    html = re.sub(r"\s*<!-- ANDROID-TESTERS-BANNER -->.*?<!-- /ANDROID-TESTERS-BANNER -->", "", html, flags=re.S)
    css = app_styles.page_css(html)
    start = html.index('<div class="tu sc" id="sc"')
    end = html.index("<!-- PC (Responsive/Rectangle)", start)
    tool = html[start:end].rstrip()
    tool = re.sub(r'\s*<div class="tu-seo">.*?</dl>\s*</div>', "", tool, flags=re.S)   # FAQ text is web-only
    return css, balanced(tool)


def rewrite_links(tool: str) -> str:
    tool = re.sub(r'href="/([^"]*)"', r'href="%s/\1" target="_blank" rel="noopener"' % EXT, tool)
    tool = re.sub(r'<a (?![^>]*\btarget=)([^>]*href="https?://[^"]+")', r'<a target="_blank" rel="noopener" \1', tool)
    return tool


def vendor(name: str) -> Path:
    CACHE.mkdir(exist_ok=True)
    f = CACHE / name
    if not f.exists() or f.stat().st_size < 1000:
        print("  downloading", VENDOR[name])
        req = urllib.request.Request(VENDOR[name], headers={"User-Agent": "mes-scan-app-build/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            f.write_bytes(r.read())
    return f


APP_CSS = """
html,body{margin:0;padding:0;overscroll-behavior-y:none;}
html,body,button,a,input,label,summary,select{touch-action:manipulation;}
body{background:#f3f6fb;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;
  padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);}
body.dark-mode{background:#121418;color:#e7e5ef;}
#app-bar{position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:.7em;background:#2563eb;color:#fff;
  padding:calc(env(safe-area-inset-top) + .5em) .8em .55em .8em;box-shadow:0 1px 6px rgba(0,0,0,.3);}
#app-bar img{width:36px;height:36px;border-radius:9px;flex:none;}
#app-bar .name{flex:1;min-width:0;font-size:1.2em;font-weight:700;color:#fff;}
.hb{all:unset;cursor:pointer;color:#fff;box-sizing:border-box;}
#menu-btn{width:42px;height:42px;border:1.5px solid rgba(255,255,255,.7);border-radius:11px;display:flex;align-items:center;justify-content:center;flex:none;}
#menu-btn svg{width:22px;height:22px;stroke:#fff;}
#menu{position:fixed;right:10px;top:calc(env(safe-area-inset-top) + 58px);z-index:2147483001;width:min(19em,calc(100vw - 20px));background:#fff;color:#222;border-radius:14px;
  box-shadow:0 8px 28px rgba(0,0,0,.3);padding:.4em 0;display:none;max-height:calc(100vh - env(safe-area-inset-top) - 80px);overflow:auto;border:1px solid #ddd6f3;}
body.dark-mode #menu{background:#201d2b;color:#e7e5ef;border-color:#3a3550;}
#menu.open{display:block;}
#menu a,#menu button.mi{display:block;width:100%;text-align:left;box-sizing:border-box;padding:.75em 1em;color:#1d4ed8;font-weight:600;text-decoration:none;border:0;border-top:1px solid #e5eaf3;background:none;font-size:.97em;font-family:inherit;}
body.dark-mode #menu a,body.dark-mode #menu button.mi{color:#c4b5fd;border-top-color:#322d45;}
#menu .sec{padding:.55em 1em .2em;font-size:.72em;letter-spacing:.06em;text-transform:uppercase;color:#777;border-top:1px solid #ece8f7;}
body.dark-mode #menu .sec{color:#a5a0b8;border-top-color:#322d45;}
#menu-scrim{position:fixed;inset:0;z-index:2147483000;display:none;}
#menu-scrim.open{display:block;}
#app-main{padding:.8em .7em 0 .7em;max-width:60em;margin:0 auto;}
#app-foot{padding:1.2em 1em calc(env(safe-area-inset-bottom) + 2em) 1em;font-size:.85em;line-height:1.5;color:#555;max-width:46em;margin:0 auto;}
body.dark-mode #app-foot{color:#a5a0b8;}
#app-foot p{margin:0 0 .8em 0;color:inherit;}
#app-foot a{color:#2563eb;font-weight:600;margin-right:1.1em;}
body.dark-mode #app-foot a{color:#c4b5fd;}
#app-foot strong{color:inherit;}
[data-web]{display:none !important;}
#sc .sc-cam,#sc .sc-ed{padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);}
.tu-toast{z-index:2147483647 !important;bottom:calc(env(safe-area-inset-bottom) + 1.5em) !important;}
/* save sheet (native.js) */
#as-scrim{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;}
#as-box{background:#fff;color:#222;width:min(30em,100%);border-radius:16px 16px 0 0;padding:.6em .7em calc(env(safe-area-inset-bottom) + .8em) .7em;box-sizing:border-box;}
body.dark-mode #as-box{background:#201d2b;color:#e7e5ef;}
#as-box .t{font-size:.85em;color:#777;text-align:center;padding:.4em .5em .7em;word-break:break-all;}
#as-box button{display:block;width:100%;margin:.35em 0;padding:.85em;border-radius:12px;border:0;font:inherit;font-weight:700;font-size:1.02em;background:#e8effd;color:#1d4ed8;}
#as-box button.p{background:#2563eb;color:#fff;}
body.dark-mode #as-box button{background:#26303f;color:#cfe0ff;}
body.dark-mode #as-box button.p{background:#2563eb;color:#fff;}
"""
BURGER = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'

CONTROLS_JS = """
(function(){
  var menu=document.getElementById("menu"), scrim=document.getElementById("menu-scrim");
  function toggle(open){ menu.classList.toggle("open",open); scrim.classList.toggle("open",open); }
  document.getElementById("menu-btn").addEventListener("click",function(e){ e.stopPropagation(); toggle(!menu.classList.contains("open")); });
  scrim.addEventListener("click",function(){ toggle(false); });
  menu.addEventListener("click",function(e){ if(e.target.tagName==="A"||e.target.classList.contains("mi")) toggle(false); });
  document.getElementById("mi-sample").addEventListener("click",function(){ var b=document.getElementById("sc-sample"); if(b) b.click(); });
  var mq=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)");
  function th(){ document.body.classList.toggle("dark-mode",!!(mq&&mq.matches)); }
  th(); if(mq&&mq.addEventListener) mq.addEventListener("change",th);
})();
"""


def page(css: str, tool: str) -> str:
    return """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>MES Scanner</title>
<style>%(css)s</style>
<style>%(app_css)s</style>
</head>
<body>
<header id="app-bar" role="banner">
  <img src="img/logo.png" alt="" width="36" height="36">
  <div class="name">MES Scanner</div>
  <button id="menu-btn" class="hb" type="button" aria-label="Menu">%(burger)s</button>
</header>
<div id="menu-scrim"></div>
<nav id="menu" aria-label="Menu">
  <button class="mi" type="button" id="mi-sample" style="border-top:0">Try a sample page</button>
  <div class="sec">More from MES</div>
  <a href="%(ext)s/pdf-tools" target="_blank" rel="noopener">PDF Tools</a>
  <a href="%(ext)s/image-to-text" target="_blank" rel="noopener">Image to Text</a>
  <a href="%(ext)s/translate" target="_blank" rel="noopener">Translate</a>
  <div class="sec">About</div>
  <a href="%(ext)s/scan" target="_blank" rel="noopener">MES Scanner website</a>
  <a href="%(ext)s/privacy-policy#scan-app" target="_blank" rel="noopener">Privacy Policy</a>
  <a href="%(ext)s/contact" target="_blank" rel="noopener">Contact us</a>
</nav>
<main id="app-main">
%(tool)s
</main>
<div id="app-foot">
  <p><strong>Your documents stay on this phone.</strong> Finding the edges, the looks and the PDF are all made on the phone itself. Only reading the text downloads the reader (Tesseract) the first time. Nothing is uploaded. No accounts, no ads, no watermark.</p>
  <p><a href="%(ext)s/privacy-policy#scan-app" target="_blank" rel="noopener">Privacy Policy</a><a href="%(ext)s/contact" target="_blank" rel="noopener">Contact</a><a href="%(ext)s/scan" target="_blank" rel="noopener">Website</a></p>
  <p>Version %(version)s &middot; Math Easy Solutions &middot; mes.fm</p>
</div>
<script src="js/native.js"></script>
<script src="js/scan.js"></script>
<script>%(controls)s</script>
</body>
</html>
""" % dict(css=css, app_css=APP_CSS, tool=tool, ext=EXT, version=VERSION, controls=CONTROLS_JS, burger=BURGER)


def patch(s: str, pairs, what: str) -> str:
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:80])
        s = s.replace(old, new)
    return s


def main() -> None:
    if WWW.exists():
        shutil.rmtree(WWW)
    for d in ("js", "img", "vendor"):
        (WWW / d).mkdir(parents=True)

    css, tool = extract((SRC / "index.html").read_text(encoding="utf-8"))
    tool = re.sub(r"\s*<script[^>]*>.*?</script>", "", tool, flags=re.S)
    tool = patch(tool, [
        ("Photos of documents, receipts, whiteboards… (or drop / paste them here)", "Photos of documents, receipts, whiteboards… from your phone"),
        ("⬇ Save PDF", "⬇ Save PDF"),
    ], "scan index.html")
    tool = re.sub(r'\s*<p class="tu-note">More PDF tools:.*?</p>', "", tool, flags=re.S)
    tool = rewrite_links(tool)
    (WWW / "index.html").write_text(page(css, tool), encoding="utf-8")

    js = (SRC / "js" / "scan.js").read_text(encoding="utf-8")
    js = patch(js, [
        ('PDFLIB = "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js"', 'PDFLIB = "vendor/pdf-lib.min.js"'),
        ('window.open("/translate?q="', 'window.open("https://mes.fm/translate?q="'),
    ], "scan.js")
    (WWW / "js" / "scan.js").write_text(js, encoding="utf-8")

    shutil.copy(APP / "native.js", WWW / "js" / "native.js")
    for n in VENDOR:
        shutil.copy(vendor(n), WWW / "vendor" / n)

    from PIL import Image
    Image.open(APP / "assets" / "icon.png").convert("RGB").resize((144, 144), Image.LANCZOS).save(WWW / "img" / "logo.png", optimize=True)

    out = (WWW / "index.html").read_text(encoding="utf-8")
    bad = [p for p in ("googletagmanager", "adsbygoogle", "fastcomments", 'src="/main_js/', "googlesyndication", 'href="/', "data-src=") if p in out]
    print("  index.html  %d bytes, scan.js %d bytes%s" % (len(out), len(js), ("  <-- CHECK: " + ", ".join(bad)) if bad else ""))
    print("done -> %s" % WWW)


def add_update_note() -> None:
    """'Update available' note + burger-menu item (shared ../app_update.py, ../mes.fm/main_js/app-update.js)."""
    import sys
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(APP, "scan", IOS_ID, "fm.mes.scan", "index.html")


if __name__ == "__main__":
    main()
    add_update_note()
