#!/usr/bin/env python3
"""
build-www.py -- assemble gps-camera-app/www/ from the live MES GPS Camera page (mes.fm/gps-camera/index.html + js/gps-camera.js).

Same idea as scan-app: keeps the tool block <div class="tu gc" id="gc">, the page's inline CSS and the script, and writes a small
app header / menu / footer around them. Web-only parts (site header, AdSense, sidebar, comments, main.js, track.js, the FAQ text)
are left out; data-web buttons (Photo Editor) and the "Download each photo" option are hidden. select-search.js is copied in.
GPS goes through @capacitor/geolocation (native.js shim of navigator.geolocation); photos can be saved straight to the photo
library (window.MESAppSavePhoto). The small map (MapLibre + OpenFreeMap) and the address lookup need a connection.

Idempotent: wipes and regenerates www/ each run. Re-run after build_tool_apps.py --only=gps-camera, then `npx cap sync`.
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
SRC = SITE / "gps-camera"
WWW = APP / "www"
CACHE = APP / "vendor-cache"
EXT = "https://mes.fm"
VERSION = "1.0"
VENDOR = {}
IOS_ID = "6847478686"   # App Store Connect app id (filled in once the app record exists)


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
    start = html.index('<div class="tu gc" id="gc"')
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
        req = urllib.request.Request(VENDOR[name], headers={"User-Agent": "mes-gps-camera-app-build/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            f.write_bytes(r.read())
    return f


APP_CSS = """
html,body{margin:0;padding:0;overscroll-behavior-y:none;}
html,body,button,a,input,label,summary,select{touch-action:manipulation;}
body{background:#f3f6fb;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;
  padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);}
body.dark-mode{background:#121418;color:#e7e5ef;}
#app-bar{position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:.7em;background:#0f766e;color:#fff;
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
#menu a,#menu button.mi{display:block;width:100%;text-align:left;box-sizing:border-box;padding:.75em 1em;color:#115e59;font-weight:600;text-decoration:none;border:0;border-top:1px solid #e5eaf3;background:none;font-size:.97em;font-family:inherit;}
body.dark-mode #menu a,body.dark-mode #menu button.mi{color:#5eead4;border-top-color:#322d45;}
#menu .sec{padding:.55em 1em .2em;font-size:.72em;letter-spacing:.06em;text-transform:uppercase;color:#777;border-top:1px solid #ece8f7;}
body.dark-mode #menu .sec{color:#a5a0b8;border-top-color:#322d45;}
#menu-scrim{position:fixed;inset:0;z-index:2147483000;display:none;}
#menu-scrim.open{display:block;}
#app-main{padding:.8em .7em 0 .7em;max-width:60em;margin:0 auto;}
#app-foot{padding:1.2em 1em calc(env(safe-area-inset-bottom) + 2em) 1em;font-size:.85em;line-height:1.5;color:#555;max-width:46em;margin:0 auto;}
body.dark-mode #app-foot{color:#a5a0b8;}
#app-foot p{margin:0 0 .8em 0;color:inherit;}
#app-foot a{color:#0f766e;font-weight:600;margin-right:1.1em;}
body.dark-mode #app-foot a{color:#5eead4;}
#app-foot strong{color:inherit;}
[data-web]{display:none !important;}
#gc .gc-cam,#gc .gc-view{padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);}
.tu-toast{z-index:2147483647 !important;bottom:calc(env(safe-area-inset-bottom) + 1.5em) !important;}
/* save sheet (native.js) */
#as-scrim{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;}
#as-box{background:#fff;color:#222;width:min(30em,100%);border-radius:16px 16px 0 0;padding:.6em .7em calc(env(safe-area-inset-bottom) + .8em) .7em;box-sizing:border-box;}
body.dark-mode #as-box{background:#201d2b;color:#e7e5ef;}
#as-box .t{font-size:.85em;color:#777;text-align:center;padding:.4em .5em .7em;word-break:break-all;}
#as-box button{display:block;width:100%;margin:.35em 0;padding:.85em;border-radius:12px;border:0;font:inherit;font-weight:700;font-size:1.02em;background:#dcf2ef;color:#115e59;}
#as-box button.p{background:#0f766e;color:#fff;}
body.dark-mode #as-box button{background:#26303f;color:#b9efe6;}
body.dark-mode #as-box button.p{background:#0f766e;color:#fff;}
"""
BURGER = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'

CONTROLS_JS = """
(function(){
  var menu=document.getElementById("menu"), scrim=document.getElementById("menu-scrim");
  function toggle(open){ menu.classList.toggle("open",open); scrim.classList.toggle("open",open); }
  document.getElementById("menu-btn").addEventListener("click",function(e){ e.stopPropagation(); toggle(!menu.classList.contains("open")); });
  scrim.addEventListener("click",function(){ toggle(false); });
  menu.addEventListener("click",function(e){ if(e.target.tagName==="A"||e.target.classList.contains("mi")) toggle(false); });
  document.getElementById("mi-cam").addEventListener("click",function(){ var b=document.getElementById("gc-cambtn"); if(b) b.click(); });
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
<title>MES GPS Camera</title>
<style>%(css)s</style>
<style>%(app_css)s</style>
</head>
<body>
<header id="app-bar" role="banner">
  <img src="img/logo.png" alt="" width="36" height="36">
  <div class="name">MES GPS Camera</div>
  <button id="menu-btn" class="hb" type="button" aria-label="Menu">%(burger)s</button>
</header>
<div id="menu-scrim"></div>
<nav id="menu" aria-label="Menu">
  <button class="mi" type="button" id="mi-cam" style="border-top:0">Open the camera</button>
  <div class="sec">More from MES</div>
  <a href="%(ext)s/maps" target="_blank" rel="noopener">MES Maps</a>
  <a href="%(ext)s/exif-viewer" target="_blank" rel="noopener">EXIF Viewer</a>
  <a href="%(ext)s/scan" target="_blank" rel="noopener">Document Scanner</a>
  <div class="sec">About</div>
  <a href="%(ext)s/gps-camera" target="_blank" rel="noopener">MES GPS Camera website</a>
  <a href="%(ext)s/privacy-policy#gps-camera" target="_blank" rel="noopener">Privacy Policy</a>
  <a href="%(ext)s/contact" target="_blank" rel="noopener">Contact us</a>
</nav>
<main id="app-main">
%(tool)s
</main>
<div id="app-foot">
  <p><strong>Your photos stay on this phone.</strong> The stamp and the photo files are made on the phone itself. To show the address and the small map, only your coordinates are sent to the address service (Photon / BigDataCloud) and the map service (OpenFreeMap). No accounts, no ads, no watermark.</p>
  <p>Map data &copy; OpenStreetMap contributors, OpenFreeMap, OpenMapTiles.</p>
  <p><a href="%(ext)s/privacy-policy#gps-camera" target="_blank" rel="noopener">Privacy Policy</a><a href="%(ext)s/contact" target="_blank" rel="noopener">Contact</a><a href="%(ext)s/gps-camera" target="_blank" rel="noopener">Website</a></p>
  <p>Version %(version)s &middot; Math Easy Solutions &middot; mes.fm</p>
</div>
<script src="js/native.js"></script>
<script src="js/select-search.js"></script>
<script src="js/zone-fix.js"></script>
<script src="js/gps-camera.js"></script>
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
        ("Uses the location saved in each photo, or yours. Drop or paste them here too.", "Uses the location saved in each photo, or yours."),
        ('<label class="gc-ck"><input type="checkbox" id="gc-autodl">', '<label class="gc-ck" data-web><input type="checkbox" id="gc-autodl">'),
    ], "gps-camera index.html")
    tool = rewrite_links(tool)
    (WWW / "index.html").write_text(page(css, tool), encoding="utf-8")

    js = (SRC / "js" / "gps-camera.js").read_text(encoding="utf-8")
    (WWW / "js" / "gps-camera.js").write_text(js, encoding="utf-8")
    shutil.copy(SITE / "main_js" / "select-search.js", WWW / "js" / "select-search.js")
    shutil.copy(SITE / "main_js" / "zone-fix.js", WWW / "js" / "zone-fix.js")
    shutil.copy(APP / "native.js", WWW / "js" / "native.js")
    for n in VENDOR:
        shutil.copy(vendor(n), WWW / "vendor" / n)

    from PIL import Image
    Image.open(APP / "assets" / "icon.png").convert("RGB").resize((144, 144), Image.LANCZOS).save(WWW / "img" / "logo.png", optimize=True)

    out = (WWW / "index.html").read_text(encoding="utf-8")
    bad = [p for p in ("googletagmanager", "adsbygoogle", "fastcomments", 'src="/main_js/', "googlesyndication", 'href="/', "data-src=") if p in out]
    print("  index.html  %d bytes, gps-camera.js %d bytes%s" % (len(out), len(js), ("  <-- CHECK: " + ", ".join(bad)) if bad else ""))
    print("done -> %s" % WWW)


def add_update_note() -> None:
    """'Update available' note + burger-menu item (shared ../app_update.py, ../mes.fm/main_js/app-update.js)."""
    import sys
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(APP, "gpscamera", IOS_ID, "fm.mes.gpscamera", "index.html")


if __name__ == "__main__":
    main()
    add_update_note()
