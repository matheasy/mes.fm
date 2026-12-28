#!/usr/bin/env python3
"""
build-www.py -- assemble brickbuilder-app/www/ (MES Brick Builder, fm.mes.brickbuilder) from the live page
mes.fm/brick-builder/index.html + js/brick-builder.js. Keeps the tool block <div class="tu bb" id="bb">, the page's inline CSS and the
script, inside a small app header / menu / footer. Web-only parts (site header, AdSense, sidebar, comments, main.js, track.js, the FAQ
text) are left out: no ads in the app.

Fully offline: three.js 0.170.0 and the three add-ons the page imports (OrbitControls, BufferGeometryUtils, STLExporter) are bundled in
www/vendor/three/ and the page's import map points there. Saving a build (.json), a picture (.png), an STL or the parts list (.csv)
goes through the native AppSave sheet (native.js) instead of a browser download.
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
SRC = SITE / "brick-builder"
WWW = APP / "www"
CACHE = APP / "vendor-cache"
EXT = "https://mes.fm"
VERSION = "1.0"
NAME = "MES Brick Builder"
ACCENT = "#c2410c"
THREE_BASE = "https://cdn.jsdelivr.net/npm/three@0.170.0/"
THREE_FILES = ["build/three.module.min.js", "examples/jsm/controls/OrbitControls.js",
               "examples/jsm/utils/BufferGeometryUtils.js", "examples/jsm/exporters/STLExporter.js"]
IOS_ID = "6848490759"   # App Store Connect app id (MES Brick Builder)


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
    start = html.index('<script type="importmap">')
    end = html.index("<!-- PC (Responsive/Rectangle)", start)
    tool = html[start:end].rstrip()
    if '<div class="tu-seo">' in tool:   # FAQ text is web-only
        tool = tool[:tool.index('<div class="tu-seo">')]
        tool += "</div>" * (len(re.findall(r"<div\b", tool)) - len(re.findall(r"</div>", tool)))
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
    f = CACHE / name
    f.parent.mkdir(parents=True, exist_ok=True)
    if not f.exists() or f.stat().st_size < 1000:
        print("  downloading", url)
        req = urllib.request.Request(url, headers={"User-Agent": "mes-brickbuilder-app-build/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            f.write_bytes(r.read())
    return f


APP_CSS = """
html,body{margin:0;padding:0;overscroll-behavior-y:none;}
html,body,button,a,input,label,summary,select{touch-action:manipulation;}
body{background:#fbf7f3;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;
  padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);}
body.dark-mode{background:#14121c;color:#e7e5ef;}
#app-bar{position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:.7em;background:#c2410c;color:#fff;
  padding:calc(env(safe-area-inset-top) + .5em) .8em .55em .8em;box-shadow:0 1px 6px rgba(0,0,0,.3);}
#app-bar img{width:36px;height:36px;border-radius:9px;flex:none;}
#app-bar .name{flex:1;min-width:0;font-size:1.2em;font-weight:700;color:#fff;}
.hb{all:unset;cursor:pointer;color:#fff;box-sizing:border-box;}
#menu-btn{width:42px;height:42px;border:1.5px solid rgba(255,255,255,.7);border-radius:11px;display:flex;align-items:center;justify-content:center;flex:none;}
#menu-btn svg{width:22px;height:22px;stroke:#fff;}
#menu{position:fixed;right:10px;top:calc(env(safe-area-inset-top) + 58px);z-index:2147483001;width:min(19em,calc(100vw - 20px));background:#fff;color:#222;border-radius:14px;
  box-shadow:0 8px 28px rgba(0,0,0,.3);padding:.4em 0;display:none;max-height:calc(100vh - env(safe-area-inset-top) - 80px);overflow:auto;border:1px solid #f0d9c8;}
body.dark-mode #menu{background:#201d2b;color:#e7e5ef;border-color:#3a3550;}
#menu.open{display:block;}
#menu a,#menu button.mi{display:block;width:100%;text-align:left;box-sizing:border-box;padding:.75em 1em;color:#9a3412;font-weight:600;text-decoration:none;border:0;border-top:1px solid #f3e6dc;background:none;font-size:.97em;font-family:inherit;}
body.dark-mode #menu a,body.dark-mode #menu button.mi{color:#fdba74;border-top-color:#322d45;}
#menu .sec{padding:.55em 1em .2em;font-size:.72em;letter-spacing:.06em;text-transform:uppercase;color:#777;border-top:1px solid #f3e6dc;}
body.dark-mode #menu .sec{color:#a5a0b8;border-top-color:#322d45;}
#menu-scrim{position:fixed;inset:0;z-index:2147483000;display:none;}
#menu-scrim.open{display:block;}
#app-main{padding:.8em .7em 0 .7em;max-width:60em;margin:0 auto;}
#app-foot{padding:1.2em 1em calc(env(safe-area-inset-bottom) + 2em) 1em;font-size:.85em;line-height:1.5;color:#555;max-width:46em;margin:0 auto;}
body.dark-mode #app-foot{color:#a5a0b8;}
#app-foot p{margin:0 0 .8em 0;color:inherit;}
#app-foot a{color:#c2410c;font-weight:600;margin-right:1.1em;}
body.dark-mode #app-foot a{color:#fdba74;}
#app-foot strong{color:inherit;}
.up-drop-s .pc-only{display:none;}
.up-cmp{padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);}
.tu-toast{z-index:2147483647 !important;bottom:calc(env(safe-area-inset-bottom) + 1.5em) !important;}
/* save sheet (native.js) */
#as-scrim{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;}
#as-box{background:#fff;color:#222;width:min(30em,100%);border-radius:16px 16px 0 0;padding:.6em .7em calc(env(safe-area-inset-bottom) + .8em) .7em;box-sizing:border-box;}
body.dark-mode #as-box{background:#201d2b;color:#e7e5ef;}
#as-box .t{font-size:.85em;color:#777;text-align:center;padding:.4em .5em .7em;word-break:break-all;}
#as-box button{display:block;width:100%;margin:.35em 0;padding:.85em;border-radius:12px;border:0;font:inherit;font-weight:700;font-size:1.02em;background:#fdeee3;color:#9a3412;}
#as-box button.p{background:#c2410c;color:#fff;}
body.dark-mode #as-box button{background:#2e2842;color:#fed7aa;}
body.dark-mode #as-box button.p{background:#c2410c;color:#fff;}
"""
APP_CSS += """
*,*:before,*:after{box-sizing:border-box;}
html body .mes-pfill{padding-top:calc(env(safe-area-inset-top) + 8px) !important;padding-bottom:calc(env(safe-area-inset-bottom) + 6px) !important;padding-left:max(env(safe-area-inset-left),8px) !important;padding-right:max(env(safe-area-inset-right),8px) !important;}
#app-main{max-width:none;padding:.5em .4em 0 .4em;}
#bb .bb-main{margin-top:.2em;}
"""
BURGER = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'

CONTROLS_JS = """
(function(){
  var menu=document.getElementById("menu"), scrim=document.getElementById("menu-scrim");
  function toggle(open){ menu.classList.toggle("open",open); scrim.classList.toggle("open",open); }
  document.getElementById("menu-btn").addEventListener("click",function(e){ e.stopPropagation(); toggle(!menu.classList.contains("open")); });
  scrim.addEventListener("click",function(){ toggle(false); });
  menu.addEventListener("click",function(e){ if(e.target.tagName==="A"||e.target.classList.contains("mi")) toggle(false); });
  /* building is best with the 3D view filling the phone: open in Fill window (the same button brings back the page) */
  var tries=0; (function fill(){ var r=document.getElementById("bb"), b=document.getElementById("bb-fillbtn");
    if(r&&r.classList.contains("bb-fill")) return;
    if(b&&!document.getElementById("bb-loading").offsetParent){ b.click(); return; } if(++tries<80) setTimeout(fill,150); })();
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
  <div class="sec" style="border-top:0">More from MES</div>
  <a href="%(ext)s/car-sandbox" target="_blank" rel="noopener">Car Sandbox (3D driving)</a>
  <a href="%(ext)s/3d-studio" target="_blank" rel="noopener">3D Studio (3D printing)</a>
  <a href="%(ext)s/materials" target="_blank" rel="noopener">Mechanics of Materials</a>
  <a href="%(ext)s/blocks" target="_blank" rel="noopener">Falling Blocks</a>
  <div class="sec">About</div>
  <a href="%(ext)s/brick-builder" target="_blank" rel="noopener">Website version</a>
  <a href="%(ext)s/privacy-policy#brickbuilder-app" target="_blank" rel="noopener">Privacy Policy</a>
  <a href="%(ext)s/contact" target="_blank" rel="noopener">Contact us</a>
</nav>
<main id="app-main">
%(tool)s
</main>
<div id="app-foot">
  <p><strong>Works offline.</strong> No accounts, no ads, no tracking. Your builds and settings stay on this phone.</p>
  <p><a href="%(ext)s/privacy-policy#brickbuilder-app" target="_blank" rel="noopener">Privacy Policy</a><a href="%(ext)s/contact" target="_blank" rel="noopener">Contact</a><a href="%(ext)s/brick-builder" target="_blank" rel="noopener">Website</a></p>
  <p>Version %(version)s &middot; Math Easy Solutions &middot; mes.fm</p>
</div>
<script src="js/native.js"></script>
<script src="js/brick-builder.js"></script>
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
    for d in ("js", "img", "vendor"):
        (WWW / d).mkdir(parents=True)

    css, tool = extract((SRC / "index.html").read_text(encoding="utf-8"))
    css = no_hover_moves(css)
    tool = re.sub(r"\s*<script(?![^>]*importmap)[^>]*>.*?</script>", "", tool, flags=re.S)
    tool = rewrite_links(tool)
    tool = patch(tool, [('"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"',
                         '"three":"./vendor/three/build/three.module.min.js","three/addons/":"./vendor/three/examples/jsm/"')], "import map")
    (WWW / "index.html").write_text(page(css, tool), encoding="utf-8")

    js = (SRC / "js" / "brick-builder.js").read_text(encoding="utf-8")
    js = patch(js, [
        ("function download(name, blob) {", "function download(name, blob) { if (window.MESAppSave) return window.MESAppSave(blob, name);"),
        ("var url = location.origin + location.pathname + '#b=' + code;", "var url = 'https://mes.fm/brick-builder#b=' + code;"),
    ], "brick-builder.js")
    (WWW / "js" / "brick-builder.js").write_text(js, encoding="utf-8")

    shutil.copy(APP / "native.js", WWW / "js" / "native.js")
    for f in THREE_FILES:
        dst = WWW / "vendor" / "three" / f
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(vendor("three/" + f, THREE_BASE + f), dst)

    from PIL import Image
    Image.open(APP / "assets" / "icon.png").convert("RGB").resize((144, 144), Image.LANCZOS).save(WWW / "img" / "logo.png", optimize=True)

    out = (WWW / "index.html").read_text(encoding="utf-8")
    bad = [p for p in ("googletagmanager", "adsbygoogle", "fastcomments", 'src="/main_js/', "googlesyndication", 'href="/', "data-src=") if p in out]
    print("  index.html  %d bytes, brick-builder.js %d bytes%s" % (len(out), len(js), ("  <-- CHECK: " + ", ".join(bad)) if bad else ""))
    print("done -> %s" % WWW)


def add_update_note() -> None:
    """'Update available' note + burger-menu item (shared ../app_update.py, ../mes.fm/main_js/app-update.js)."""
    import sys
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(APP, "brickbuilder", IOS_ID, "fm.mes.brickbuilder", "index.html")


if __name__ == "__main__":
    main()
    add_update_note()
