#!/usr/bin/env python3
"""
build-www.py -- assemble bible-app/www/ from the live MES Bible page (mes.fm/bible/index.html + js/bible.js + data).

Keeps the tool block <div class="tu bb" id="bb"> (with its help text and credits: the CC BY cross references need the credit),
the page's inline CSS and the script, inside a small app header / menu / footer. Web-only parts (site header, AdSense, sidebar,
comments, main.js, track.js) are left out. All six Bibles + cross references (mes.fm/bible/data, ~27 MB) are copied in, so the
app works offline. AI on this device is not offered in the app (no WebGPU in the WebViews); "MES AI" opens mes.fm/ai in the browser.
Native glue (native.js): Share sheet (@capacitor/share) and read aloud (@capacitor-community/text-to-speech: Android's WebView has
no speechSynthesis) behind window.MESAppShare / window.MESAppTTS, which bible.js uses when they exist.

Idempotent: wipes and regenerates www/ each run. Re-run after build_tool_apps.py --only=bible, then `npx cap sync`.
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
SRC = SITE / "bible"
WWW = APP / "www"
CACHE = APP / "vendor-cache"
EXT = "https://mes.fm"
VERSION = "1.1.1"
NAME = "MES Bible"
ACCENT = "#7a3e12"
IOS_ID = "6847975052"   # App Store Connect app id (MES Bible: Search & Study)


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
    start = html.index('<div class="tu bb" id="bb"')
    end = html.index("<!-- PC (Responsive/Rectangle)", start)
    tool = html[start:end].rstrip()
    return css, balanced(tool)


def rewrite_links(tool: str) -> str:
    tool = re.sub(r'href="/([^"]*)"', r'href="%s/\1" target="_blank" rel="noopener"' % EXT, tool)
    tool = re.sub(r'<a (?![^>]*\btarget=)([^>]*href="https?://[^"]+")', r'<a target="_blank" rel="noopener" \1', tool)
    return tool



def no_hover_moves(css: str) -> str:
    """iOS treats the first tap on an element whose :hover rule moves / scales it as 'hover' and needs a second tap to follow
    it; on a phone those hover effects are useless anyway, so such rules apply to keyboard focus only."""
    def fix(m):
        sel, body = m.group(1), m.group(2)
        if ":hover" not in sel or "transform" not in body:
            return m.group(0)
        return sel.replace(":hover", ":focus-visible") + "{" + body + "}"
    return re.sub(r"([^{}]+)\{([^{}]*)\}", fix, css)


def vendor(name: str, url: str) -> Path:
    CACHE.mkdir(exist_ok=True)
    f = CACHE / name
    if not f.exists() or f.stat().st_size < 1000:
        print("  downloading", url)
        req = urllib.request.Request(url, headers={"User-Agent": "mes-bible-app-build/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            f.write_bytes(r.read())
    return f


APP_CSS = """
html,body{margin:0;padding:0;overscroll-behavior-y:none;}
html,body,button,a,input,label,summary,select{touch-action:manipulation;}
body{background:#fbf7f1;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;
  padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);}
body.dark-mode{background:#16120f;color:#e7e5ef;}
#app-bar{position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:.7em;background:#7a3e12;color:#fff;
  padding:calc(env(safe-area-inset-top) + .5em) .8em .55em .8em;box-shadow:0 1px 6px rgba(0,0,0,.3);}
#app-bar img{width:36px;height:36px;border-radius:9px;flex:none;}
#app-bar .name{flex:1;min-width:0;font-size:1.2em;font-weight:700;color:#fff;}
.hb{all:unset;cursor:pointer;color:#fff;box-sizing:border-box;}
#menu-btn{width:42px;height:42px;border:1.5px solid rgba(255,255,255,.7);border-radius:11px;display:flex;align-items:center;justify-content:center;flex:none;}
#menu-btn svg{width:22px;height:22px;stroke:#fff;}
#menu{position:fixed;right:10px;top:calc(env(safe-area-inset-top) + 58px);z-index:2147483001;width:min(19em,calc(100vw - 20px));background:#fff;color:#222;border-radius:14px;
  box-shadow:0 8px 28px rgba(0,0,0,.3);padding:.4em 0;display:none;max-height:calc(100vh - env(safe-area-inset-top) - 80px);overflow:auto;border:1px solid #e3d7c9;}
body.dark-mode #menu{background:#201d2b;color:#e7e5ef;border-color:#3a3550;}
#menu.open{display:block;}
#menu a,#menu button.mi{display:block;width:100%;text-align:left;box-sizing:border-box;padding:.75em 1em;color:#5c2e0d;font-weight:600;text-decoration:none;border:0;border-top:1px solid #efe6db;background:none;font-size:.97em;font-family:inherit;}
body.dark-mode #menu a,body.dark-mode #menu button.mi{color:#f1b16e;border-top-color:#322d45;}
#menu .sec{padding:.55em 1em .2em;font-size:.72em;letter-spacing:.06em;text-transform:uppercase;color:#777;border-top:1px solid #efe6db;}
body.dark-mode #menu .sec{color:#a5a0b8;border-top-color:#322d45;}
#menu-scrim{position:fixed;inset:0;z-index:2147483000;display:none;}
#menu-scrim.open{display:block;}
#app-main{padding:.8em .7em 0 .7em;max-width:60em;margin:0 auto;}
#app-foot{padding:1.2em 1em calc(env(safe-area-inset-bottom) + 2em) 1em;font-size:.85em;line-height:1.5;color:#555;max-width:46em;margin:0 auto;}
body.dark-mode #app-foot{color:#a5a0b8;}
#app-foot p{margin:0 0 .8em 0;color:inherit;}
#app-foot a{color:#7a3e12;font-weight:600;margin-right:1.1em;}
body.dark-mode #app-foot a{color:#f1b16e;}
#app-foot strong{color:inherit;}
.up-drop-s .pc-only{display:none;}
.up-cmp{padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);}
.tu-toast{z-index:2147483647 !important;bottom:calc(env(safe-area-inset-bottom) + 1.5em) !important;}
/* save sheet (native.js) */
#as-scrim{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;}
#as-box{background:#fff;color:#222;width:min(30em,100%);border-radius:16px 16px 0 0;padding:.6em .7em calc(env(safe-area-inset-bottom) + .8em) .7em;box-sizing:border-box;}
body.dark-mode #as-box{background:#201d2b;color:#e7e5ef;}
#as-box .t{font-size:.85em;color:#777;text-align:center;padding:.4em .5em .7em;word-break:break-all;}
#as-box button{display:block;width:100%;margin:.35em 0;padding:.85em;border-radius:12px;border:0;font:inherit;font-weight:700;font-size:1.02em;background:#f8ede3;color:#5c2e0d;}
#as-box button.p{background:#7a3e12;color:#fff;}
body.dark-mode #as-box button{background:#3a2c20;color:#f6d3ad;}
body.dark-mode #as-box button.p{background:#7a3e12;color:#fff;}
"""
APP_CSS += """
*,*:before,*:after{box-sizing:border-box;}
html body .mes-pfill{padding-top:calc(env(safe-area-inset-top) + 8px) !important;padding-bottom:calc(env(safe-area-inset-bottom) + 6px) !important;padding-left:max(env(safe-area-inset-left),8px) !important;padding-right:max(env(safe-area-inset-right),8px) !important;}
#app-main{max-width:none;padding:.5em .4em 0 .4em;}
#bb .bb-tabs{position:sticky;top:calc(env(safe-area-inset-top) + 56px);z-index:40;background:#fbf7f1;}
body.dark-mode #bb .bb-tabs{background:#16120f;}
#bb .bb-tab{padding:.55em .55em;}
[data-web]{display:none !important;}
#bb .bb-read.mes-pfill{padding-top:calc(env(safe-area-inset-top) + 8px) !important;}
"""
BURGER = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'

CONTROLS_JS = """
(function(){
  var menu=document.getElementById("menu"), scrim=document.getElementById("menu-scrim");
  function toggle(open){ menu.classList.toggle("open",open); scrim.classList.toggle("open",open); }
  document.getElementById("menu-btn").addEventListener("click",function(e){ e.stopPropagation(); toggle(!menu.classList.contains("open")); });
  scrim.addEventListener("click",function(){ toggle(false); });
  menu.addEventListener("click",function(e){ if(e.target.tagName==="A"||e.target.classList.contains("mi")) toggle(false); });
  [].forEach.call(menu.querySelectorAll("[data-tab]"),function(b){ b.addEventListener("click",function(){ var t=document.getElementById("bb-t-"+b.getAttribute("data-tab")); if(t){ t.click(); t.scrollIntoView({block:"start"}); } }); });
  var mq=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)");
  function th(){ document.body.classList.toggle("dark-mode",!!(mq&&mq.matches)); }
  th(); if(mq&&mq.addEventListener) mq.addEventListener("change",th);
})();
"""


LINK_JS = ""


def page(css: str, tool: str) -> str:
    return """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>%(name)s</title>
<style>%(css)s</style>
<style>%(app_css)s</style>
</head>
<body>
<header id="app-bar" role="banner">
  <img src="img/logo.png" alt="" width="36" height="36">
  <div class="name">%(name)s</div>
  <button id="menu-btn" class="hb" type="button" aria-label="Menu">%(burger)s</button>
</header>
<div id="menu-scrim"></div>
<nav id="menu" aria-label="Menu">
  <button class="mi" type="button" data-tab="read" style="border-top:0">Read</button>
  <button class="mi" type="button" data-tab="topics">Verses by topic</button>
  <button class="mi" type="button" data-tab="saved">My verses</button>
  <div class="sec">More from MES</div>
  <a href="%(ext)s/ai" target="_blank" rel="noopener">MES AI</a>
  <a href="%(ext)s/kids-bible" target="_blank" rel="noopener">Bible stories for kids</a>
  <a href="%(ext)s/translate" target="_blank" rel="noopener">Translate</a>
  <div class="sec">About</div>
  <a href="%(ext)s/bible" target="_blank" rel="noopener">Website version</a>
  <a href="%(ext)s/privacy-policy#bible-app" target="_blank" rel="noopener">Privacy Policy</a>
  <a href="%(ext)s/contact" target="_blank" rel="noopener">Contact us</a>
</nav>
<main id="app-main">
%(tool)s
</main>
<div id="app-foot">
  <p><strong>Works offline.</strong> Six full Bibles are inside the app. No accounts, no ads, no tracking: your bookmarks, highlights and notes stay on this phone. Only "MES AI" and links open the internet.</p>
  <p><a href="%(ext)s/privacy-policy#bible-app" target="_blank" rel="noopener">Privacy Policy</a><a href="%(ext)s/contact" target="_blank" rel="noopener">Contact</a><a href="%(ext)s/bible" target="_blank" rel="noopener">Website</a></p>
  <p>Version %(version)s &middot; Math Easy Solutions &middot; mes.fm</p>
</div>
<script>window.MES_BIBLE_DATA="data/";</script>
<script src="js/native.js"></script>
<script src="js/select-search.js"></script>
<script src="js/panel-view.js"></script>
<script src="js/text-size.js"></script>
<script src="js/bible.js"></script>
<script>%(controls)s</script>
</body>
</html>
""" % dict(name=NAME, css=css, app_css=APP_CSS, tool=tool, ext=EXT, version=VERSION, controls=CONTROLS_JS, burger=BURGER)


def patch(s: str, pairs, what: str) -> str:
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:80])
        s = s.replace(old, new)
    return s


def main() -> None:
    if WWW.exists():
        shutil.rmtree(WWW)
    for d in ("js", "img"):
        (WWW / d).mkdir(parents=True)

    css, tool = extract((SRC / "index.html").read_text(encoding="utf-8"))
    css = no_hover_moves(css)
    tool = re.sub(r"\s*<script[^>]*>.*?</script>", "", tool, flags=re.S)
    tool = rewrite_links(tool)
    (WWW / "index.html").write_text(page(css, tool), encoding="utf-8")

    js = (SRC / "js" / "bible.js").read_text(encoding="utf-8")
    js = patch(js, [
        ('window.open((isApp ? "https://mes.fm" : "") + "/translate', 'window.open("https://mes.fm/translate'),
    ], "bible.js")
    (WWW / "js" / "bible.js").write_text(js, encoding="utf-8")

    shutil.copy(APP / "native.js", WWW / "js" / "native.js")
    for n in ("select-search.js", "panel-view.js", "text-size.js"):
        shutil.copy(SITE / "main_js" / n, WWW / "js" / n)
    shutil.copytree(SRC / "data", WWW / "data")

    from PIL import Image
    Image.open(APP / "assets" / "icon.png").convert("RGB").resize((144, 144), Image.LANCZOS).save(WWW / "img" / "logo.png", optimize=True)

    out = (WWW / "index.html").read_text(encoding="utf-8")
    bad = [p for p in ("googletagmanager", "adsbygoogle", "fastcomments", 'src="/main_js/', "googlesyndication", 'href="/', "data-src=") if p in out]
    print("  index.html  %d bytes, bible.js %d bytes%s" % (len(out), len(js), ("  <-- CHECK: " + ", ".join(bad)) if bad else ""))
    print("done -> %s" % WWW)


def add_update_note() -> None:
    """'Update available' note + burger-menu item (shared ../app_update.py, ../mes.fm/main_js/app-update.js)."""
    import sys
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(APP, "bible", IOS_ID, "fm.mes.bible", "index.html")


if __name__ == "__main__":
    main()
    add_update_note()
