#!/usr/bin/env python3
"""
build-www.py -- assemble carsandbox-app/www/ (MES Car Sandbox, fm.mes.carsandbox) from the live page mes.fm/car-sandbox/index.html +
js/car-sandbox.js. Keeps the tool block <div class="tu cs" id="cs">, the page's inline CSS and the script, inside a small app header /
menu / footer. Web-only parts (site header, AdSense, sidebar, comments, main.js, track.js, the FAQ text) are left out.

Offline: three.js 0.170.0 and Rapier 0.14.0 (rapier3d-compat, wasm inlined) are bundled in www/vendor/, the ground pictures in
www/car-sandbox/img/ (the script asks for /car-sandbox/img/tex-*.jpg and the app serves www/ as its root), panel-view.js and
ascii-art.js in www/js/. Online rooms (WebRTC, signalling through https://mes.fm/api/car-room, which allows the app origins) still
need a connection; everything else works offline.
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
SRC = SITE / "car-sandbox"
WWW = APP / "www"
CACHE = APP / "vendor-cache"
EXT = "https://mes.fm"
VERSION = "1.2"
NAME = "MES Car Sandbox"
ACCENT = "#d9480f"
THREE = "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js"
RAPIER = "https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js"
IOS_ID = "6841189194"   # App Store Connect app id (MES Car Sandbox: 3D Driving)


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
    start = html.index('<div class="tu cs" id="cs"')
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
    CACHE.mkdir(exist_ok=True)
    f = CACHE / name
    if not f.exists() or f.stat().st_size < 1000:
        print("  downloading", url)
        req = urllib.request.Request(url, headers={"User-Agent": "mes-carsandbox-app-build/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            f.write_bytes(r.read())
    return f


APP_CSS = """
html,body{margin:0;padding:0;overscroll-behavior-y:none;}
html,body,button,a,input,label,summary,select{touch-action:manipulation;}
body{background:#fbf6f3;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;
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
  box-shadow:0 8px 28px rgba(0,0,0,.3);padding:.4em 0;display:none;max-height:calc(100vh - env(safe-area-inset-top) - 80px);overflow:auto;border:1px solid #ead7cc;}
body.dark-mode #menu{background:#201d2b;color:#e7e5ef;border-color:#3a3550;}
#menu.open{display:block;}
#menu a,#menu button.mi{display:block;width:100%;text-align:left;box-sizing:border-box;padding:.75em 1em;color:#9a3412;font-weight:600;text-decoration:none;border:0;border-top:1px solid #f1e6df;background:none;font-size:.97em;font-family:inherit;}
body.dark-mode #menu a,body.dark-mode #menu button.mi{color:#fdba74;border-top-color:#322d45;}
#menu .sec{padding:.55em 1em .2em;font-size:.72em;letter-spacing:.06em;text-transform:uppercase;color:#777;border-top:1px solid #f1e6df;}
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
#as-box button{display:block;width:100%;margin:.35em 0;padding:.85em;border-radius:12px;border:0;font:inherit;font-weight:700;font-size:1.02em;background:#fbeee6;color:#9a3412;}
#as-box button.p{background:#c2410c;color:#fff;}
body.dark-mode #as-box button{background:#2e2842;color:#ffd7c0;}
body.dark-mode #as-box button.p{background:#c2410c;color:#fff;}
"""
APP_CSS += """
*,*:before,*:after{box-sizing:border-box;}
html body .mes-pfill{padding-top:calc(env(safe-area-inset-top) + 8px) !important;padding-bottom:calc(env(safe-area-inset-bottom) + 6px) !important;padding-left:env(safe-area-inset-left) !important;padding-right:env(safe-area-inset-right) !important;}
#app-main{max-width:none;padding:.5em .4em 0 .4em;}
html body .mes-pfill:not(.mes-pside) .cs-stage{height:calc(var(--cs-fh, 70vh) - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 14px) !important;}
/* phone sideways with the panel hidden: the picture fills the whole screen, but the boxes at its sides and the little strip that
   brings the panel back stay clear of the camera cut-out (2026-12-22: the strip was under it, so the panel could not be brought back) */
html body .mes-pside.mes-pmini>.mes-ptools{left:env(safe-area-inset-left);top:calc(50% + 30px);}
html body .mes-pside.mes-pmini.mes-pright>.mes-ptools{left:auto;right:env(safe-area-inset-right);}
html body .mes-pmini .cs-hud,html body .mes-pmini .cs-fhud,html body .mes-pmini .cs-rg,html body .mes-pmini .cs-ms,html body .mes-pmini .cs-shpill{margin-left:env(safe-area-inset-left);}
html body .mes-pmini .cs-mm,html body .mes-pmini .cs-speedo{margin-right:env(safe-area-inset-right) !important;}
"""
BURGER = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'

CONTROLS_JS = """
(function(){
  var menu=document.getElementById("menu"), scrim=document.getElementById("menu-scrim");
  function toggle(open){ menu.classList.toggle("open",open); scrim.classList.toggle("open",open); }
  document.getElementById("menu-btn").addEventListener("click",function(e){ e.stopPropagation(); toggle(!menu.classList.contains("open")); });
  scrim.addEventListener("click",function(){ toggle(false); });
  menu.addEventListener("click",function(e){ if(e.target.tagName==="A"||e.target.classList.contains("mi")) toggle(false); });
  /* the game is best with the picture filling the phone: open in Fill window (its own Close button brings back the settings) */
  window.addEventListener("load",function(){ setTimeout(function(){ var b=[].filter.call(document.querySelectorAll("#cs button"),function(x){ return /Fill window/.test(x.textContent)&&x.offsetParent; })[0]; if(b) b.click(); },800); });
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
  <a href="%(ext)s/gta-stunt-jump-simulator" target="_blank" rel="noopener">Stunt Jump Simulator</a>
  <a href="%(ext)s/crash-physics" target="_blank" rel="noopener">Crash Physics</a>
  <a href="%(ext)s/blocks" target="_blank" rel="noopener">Falling Blocks</a>
  <div class="sec">About</div>
  <a href="%(ext)s/car-sandbox" target="_blank" rel="noopener">Website version</a>
  <a href="%(ext)s/privacy-policy#carsandbox-app" target="_blank" rel="noopener">Privacy Policy</a>
  <a href="%(ext)s/contact" target="_blank" rel="noopener">Contact us</a>
</nav>
<main id="app-main">
%(tool)s
</main>
<div id="app-foot">
  <p><strong>Plays offline.</strong> No accounts, no ads, no tracking. Online rooms with friends connect the phones directly (WebRTC); mes.fm only passes the connection details along.</p>
  <p><a href="%(ext)s/privacy-policy#carsandbox-app" target="_blank" rel="noopener">Privacy Policy</a><a href="%(ext)s/contact" target="_blank" rel="noopener">Contact</a><a href="%(ext)s/car-sandbox" target="_blank" rel="noopener">Website</a></p>
  <p>Version %(version)s &middot; Math Easy Solutions &middot; mes.fm</p>
</div>
<script src="js/native.js"></script>
<script>/* sideways the picture gets the whole screen: the side panel starts hidden until the person opens it from the strip at the edge */
try{if(!localStorage.getItem("mes-panel:side"))localStorage.setItem("mes-panel:side",'{"r":false,"m":true}')}catch(e){}</script>
<script src="js/panel-view.js"></script>
<script src="js/car-sandbox.js"></script>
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
    tool = re.sub(r"\s*<script[^>]*>.*?</script>", "", tool, flags=re.S)
    tool = rewrite_links(tool)
    (WWW / "index.html").write_text(page(css, tool), encoding="utf-8")

    js = (SRC / "js" / "car-sandbox.js").read_text(encoding="utf-8")
    js = patch(js, [
        ('imp("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js")', 'imp(new URL("vendor/three.module.min.js", location.href).href)'),
        ('imp("https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.14.0/rapier.es.js")', 'imp(new URL("vendor/rapier.es.js", location.href).href)'),
        ('fetch("/api/car-room?code="', 'fetch("https://mes.fm/api/car-room?code="'),
        ('fetch("/api/car-room", {', 'fetch("https://mes.fm/api/car-room", {'),
        ('sc.src = "/main_js/ascii-art.js"', 'sc.src = "js/ascii-art.js"'),
    ], "car-sandbox.js")
    (WWW / "js" / "car-sandbox.js").write_text(js, encoding="utf-8")

    shutil.copy(APP / "native.js", WWW / "js" / "native.js")
    shutil.copy(SITE / "main_js" / "panel-view.js", WWW / "js" / "panel-view.js")
    shutil.copy(SITE / "main_js" / "ascii-art.js", WWW / "js" / "ascii-art.js")
    shutil.copy(vendor("three.module.min.js", THREE), WWW / "vendor" / "three.module.min.js")
    shutil.copy(vendor("rapier.es.js", RAPIER), WWW / "vendor" / "rapier.es.js")
    shutil.copytree(SRC / "img", WWW / "car-sandbox" / "img", ignore=shutil.ignore_patterns("logo*.png"))

    from PIL import Image
    Image.open(APP / "assets" / "icon.png").convert("RGB").resize((144, 144), Image.LANCZOS).save(WWW / "img" / "logo.png", optimize=True)

    out = (WWW / "index.html").read_text(encoding="utf-8")
    bad = [p for p in ("googletagmanager", "adsbygoogle", "fastcomments", 'src="/main_js/', "googlesyndication", 'href="/', "data-src=") if p in out]
    print("  index.html  %d bytes, car-sandbox.js %d bytes%s" % (len(out), len(js), ("  <-- CHECK: " + ", ".join(bad)) if bad else ""))
    print("done -> %s" % WWW)


def add_update_note() -> None:
    """'Update available' note + burger-menu item (shared ../app_update.py, ../mes.fm/main_js/app-update.js)."""
    import sys
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(APP, "car", IOS_ID, "fm.mes.carsandbox", "index.html")


if __name__ == "__main__":
    main()
    add_update_note()
