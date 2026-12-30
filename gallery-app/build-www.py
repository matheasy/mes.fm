#!/usr/bin/env python3
"""
build-www.py -- the pages inside the MES Gallery apps, from the built web pages mes.fm/gallery and mes.fm/watch.

One app for both pages (not two): the Gallery opens photos AND videos, Watch adds resume / Up next / video links, and two apps that both register for
the same video files would only compete for them. The same www/ goes into the phone app (this folder) and the desktop app:
  python3 build-www.py              -> gallery-app/www      (then: npx cap sync)
  python3 build-www.py --desktop    -> gallery-desktop/www  (then: npm start / npm run dist:mac / dist:win in gallery-desktop)

www/ = shell (app/shell.html + shell.js + shell.css: top bar with Gallery | Watch, settings, the device's files) with two frames: gallery.html and
watch.html = each page's tool block, its inline CSS and its script, without the site header, ads, sidebar, comments, FAQ. app/frame.js runs first in
both and connects them to the shell. Watch's accounts (YouTube sign-in, cloud sync, Hive backup) only work on mes.fm itself and are left out.
transformers.js 3.7.6 + its wasm are bundled (vendor/, downloaded once into vendor-cache/); the AI model itself (86 MB) downloads when switched on.
Text patches are asserted, so a change on the web page can't silently break the app. Idempotent: wipes and rewrites www/.
"""
import json
import re
import shutil
import sys
import urllib.request
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
SITE = REPO / "mes.fm"
DESKTOP = "--desktop" in sys.argv
WWW = (REPO / "gallery-desktop" if DESKTOP else APP) / "www"
CACHE = APP / "vendor-cache"
CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/"
VENDOR = ["transformers.min.js", "ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"]
VERSION = json.loads((REPO / ("gallery-desktop" if DESKTOP else "gallery-app") / "package.json").read_text())["version"]
DEVICE = "computer" if DESKTOP else "phone"

APP_CSS = """
html,body{margin:0;padding:0;overscroll-behavior-y:none;}
html,body,button,a,input,label,summary,select{touch-action:manipulation;}
body{background:#eef0f6;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:16px;-webkit-text-size-adjust:100%;padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);}
body.dark-mode{background:#14171d;color:#e6e9ee;}
body.dark-mode :where(div,span,p,ul,ol,dl,section,form,fieldset,h1,h2,h3,h4,b,strong,em,small,label,li,dt,dd,i,u,legend){color:inherit;}
#main-content{padding:10px;margin:0 auto;max-width:2400px;}
#main-content>.tu{margin:0;}
.mg-honest,.mg-watchlink,#mg-files,#mg-reopen,#mg-demo,.mg-start .mg-chk,[data-act=files],[data-act=add],[data-act=close]{display:none !important;}
.app-phone [data-kind=audio],.app-phone .mg-t:not(.mg-li) .mg-xb,.app-phone .mg-t:not(.mg-li) .mg-hb:not(.mg-on){display:none !important;}
.app-phone #mg-fs,.app-phone #mg-fill,.app-phone [data-act=folder]{display:none !important;}
[hidden]{display:none !important;}
.mg-how{margin-left:auto !important;margin-right:auto !important;text-align:center;}
#wt-syncbtn,#wt-sync,#wt-ytacct{display:none !important;}
@media (max-width:600px){#main-content{padding:6px;}.mg-app{border-radius:.5em;}}
"""


def balanced(fragment):
    opens, closes = len(re.findall(r"<div\b", fragment)), len(re.findall(r"</div>", fragment))
    while closes > opens:
        i = fragment.rfind("</div>")
        fragment = fragment[:i] + fragment[i + 6:]
        closes -= 1
    assert closes == opens, "unbalanced markup: %d open, %d close" % (opens, closes)
    return fragment


def extract(html, start_tag):
    css = "\n".join(re.findall(r"<style[^>]*>(.*?)</style>", html.split("<body", 1)[0], flags=re.S))
    start = html.index(start_tag)
    tool = html[start:html.index("<!-- PC (Responsive/Rectangle)", start)]
    tool = re.sub(r'<div class="tu-seo">.*', "", tool, flags=re.S)      # the FAQ text is web-only and always last
    tool = re.sub(r"\s*<script[^>]*>.*?</script>", "", tool, flags=re.S)
    opens, closes = len(re.findall(r"<div\b", tool)), len(re.findall(r"</div>", tool))
    return css, balanced(tool.rstrip() + "</div>" * max(0, opens - closes))


def patch(s, pairs, what):
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:90])
        s = s.replace(old, new)
    return s


def page(name, css, tool, scripts):
    return """<!DOCTYPE html>
<html lang="en" data-page="%s"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="color-scheme" content="light dark">
<title>MES Gallery</title>
<style>%s</style>
<style>%s</style>
<script src="frame.js"></script>
</head><body><div id="main-content">
%s
</div>
%s
</body></html>
""" % (name, css, APP_CSS, tool, "\n".join('<script src="%s"></script>' % s for s in scripts))


def main():
    if WWW.exists():
        shutil.rmtree(WWW)
    for d in ("js", "img", "vendor", "data"):
        (WWW / d).mkdir(parents=True)
    CACHE.mkdir(exist_ok=True)
    for f in VENDOR:
        if not (CACHE / f).exists():
            print("  downloading", f)
            urllib.request.urlretrieve(CDN + f, CACHE / f)
        shutil.copy(CACHE / f, WWW / "vendor" / f)
    # gallery
    css, tool = extract((SITE / "gallery/index.html").read_text(encoding="utf-8"), '<div class="tu mg" id="mg">')
    tool = patch(tool, [("Drop a folder of photos, videos or music here", "Your photos and videos, in one place"), ("It runs on this device:", "It runs on this %s:" % DEVICE)], "gallery markup")
    js = (SITE / "gallery/js/gallery.js").read_text(encoding="utf-8")
    js = patch(js, [("Images = the pictures", "Images = the pictures")] if False else [
        ("The file' + (n === 1 ? ' is' : 's are') + ' still on your computer.'", "The file' + (n === 1 ? ' is' : 's are') + ' still on your %s.'" % DEVICE),
        ("the file stays on your computer, and it shows up here.", "the file stays on your %s, and it shows up here." % DEVICE),
    ], "gallery.js")
    if not DESKTOP:
        js = js.replace("it stays on your computer and is listed under Hidden", "it stays on your phone and is listed under Hidden")
    (WWW / "js/gallery.js").write_text(js, encoding="utf-8")
    (WWW / "gallery.html").write_text(page("gallery", css, tool, ["js/gallery.js"]), encoding="utf-8")
    shutil.copy(SITE / "gallery/data/places.json", WWW / "data/places.json")
    # watch
    css, tool = extract((SITE / "watch/index.html").read_text(encoding="utf-8"), '<div class="tu wt" id="wt">')
    tool = patch(tool, [(' A whole folder of photos and videos? <a href="/gallery">Browse it in MES Gallery</a>.', "")], "watch markup")
    js = (SITE / "watch/js/watch.js").read_text(encoding="utf-8")
    js = patch(js, [("fetch('/api/", "fetch('https://mes.fm/api/"), ("location.origin + '/watch'", "'https://mes.fm/watch'"), ("On this computer", "On this %s" % DEVICE)], "watch.js")
    assert "'/api/" not in js
    if not DESKTOP:
        # Phone apps: no "Latest from" channel row. The stores' age ratings count content the app features itself; pasted links are the person's own choice.
        for a, b in ((r'\n\s*<button type="button" class="wt-chip" data-ch="mes(?:truth)?">[^<]*</button>', ""), (r'(<div class="wt-mes" id="wt-chans")>', r"\1 hidden>"),
                     (r", pick something from <em>Latest from</em>, or ", " or ")):
            tool, n = re.subn(a, b, tool); assert n, "watch page changed: " + a
        tool = tool.replace("Videos on your computer: drop them anywhere here or press <b>Play a file</b>.", "Videos on your phone: press <b>Play a file</b>, or open one in Gallery and tap Watch.").replace("or drop a video file from your computer here.", "or play a file from your phone.")
        js = js.replace("This file is on your computer", "This file is on your phone")
    (WWW / "js/watch.js").write_text(js, encoding="utf-8")
    shutil.copy(SITE / "main_js/panel-view.js", WWW / "js/panel-view.js")
    (WWW / "watch.html").write_text(page("watch", css, tool, ["js/panel-view.js", "js/watch.js"]), encoding="utf-8")
    # shell
    sh = (APP / "app/shell.html").read_text(encoding="utf-8").replace("{{APP}}", "desktop" if DESKTOP else "phone").replace("{{VERSION}}", VERSION)
    (WWW / "index.html").write_text(sh, encoding="utf-8")
    for f in ("shell.js", "shell.css", "frame.js"):
        shutil.copy(APP / "app" / f, WWW / f)
    shutil.copy(SITE / "gallery/img/logo.png", WWW / "img/logo.png")
    print("%s written (%s, version %s): %.1f MB" % (WWW.relative_to(REPO), "desktop" if DESKTOP else "phone", VERSION, sum(f.stat().st_size for f in WWW.rglob("*") if f.is_file()) / 1e6))


if __name__ == "__main__":
    main()
