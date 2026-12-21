#!/usr/bin/env python3
"""
build-www.py -- assemble screenshot-desktop/www/ (the editor inside the MES Screenshot desktop app) from the built page
mes.fm/screenshot/index.html + js/screenshot.js. Same idea as the phone apps' build-www.py: keep the tool block
<div class="tu ss" id="ss">, the page's head CSS and the script; leave out the site header, ads, sidebar, comments,
main.js / track.js and the FAQ text; wrap it in a small app bar.

The page itself switches to desktop mode when window.MESDesktop exists (src/preload.js): native capture, saving
into the screenshots folder, copying through the system clipboard, pins. Everything is local: the app works offline.

Re-run after `build_tool_apps.py --only=screenshot --apply`, then `npm start` (test) or `npm run dist:mac` / `dist:win`.
Idempotent: wipes and rewrites www/.
"""
import re
import shutil
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
SITE = REPO / "mes.fm"
SRC = SITE / "screenshot"
WWW = APP / "www"
VERSION = __import__("json").loads((APP / "package.json").read_text())["version"]


def balanced(fragment):
    opens, closes = len(re.findall(r"<div\b", fragment)), len(re.findall(r"</div>", fragment))
    while closes > opens:
        i = fragment.rfind("</div>")
        fragment = fragment[:i] + fragment[i + 6:]
        closes -= 1
    assert closes == opens, "unbalanced markup: %d open, %d close" % (opens, closes)
    return fragment


def extract(html):
    head = html.split("<body", 1)[0]
    css = "\n".join(re.findall(r"<style[^>]*>(.*?)</style>", head, flags=re.S))
    start = html.index('<div class="tu ss" id="ss"')
    end = html.index("<!-- PC (Responsive", start)
    tool = html[start:end]
    tool = re.sub(r"\s*<script[^>]*>.*?</script>", "", tool, flags=re.S)
    tool = re.sub(r'\s*<div class="tu-seo">.*?</dl>\s*</div>', "", tool, flags=re.S)
    tool = re.sub(r'\s*<div class="tu-card ss-app ss-webonly".*?</div>\s*</div>', "", tool, flags=re.S)
    tool = re.sub(r'\s*<div class="tu-card ss-rel ss-webonly">.*?</div>\s*</div>\s*</div>', "", tool, flags=re.S)
    tool = tool.replace('data-mes-grip="mes-screenshot:h" data-mes-grip-min="240"', "")
    assert "ss-seo" not in tool and "tu-seo" not in tool
    return css, balanced(tool.rstrip())


def patch(s, pairs, what):
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:80])
        s = s.replace(old, new)
    return s


APP_CSS = """
html,body{margin:0;padding:0;}
body{background:#eef2f8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;}
body.dark-mode{background:#11141a;color:#e8ebf1;}
#ab{position:sticky;top:0;z-index:60;display:flex;align-items:center;gap:6px;padding:8px 12px;background:#1d4ed8;color:#fff;-webkit-app-region:drag;user-select:none;box-shadow:0 1px 6px rgba(0,0,0,.25);}
html.mac #ab{padding-left:84px;}
#ab img{width:26px;height:26px;border-radius:7px;flex:none;}
#ab .nm{font-weight:700;font-size:15px;margin-right:10px;white-space:nowrap;}
#ab button,#ab select{-webkit-app-region:no-drag;all:unset;-webkit-app-region:no-drag;cursor:pointer;color:#fff;padding:6px 10px;border-radius:8px;font-size:13px;font-weight:600;white-space:nowrap;background:rgba(255,255,255,.12);}
#ab button:hover{background:rgba(255,255,255,.24);}
#ab button.p{background:#fff;color:#1d4ed8;}
#ab .sp{flex:1;}
#ab small{opacity:.75;font-weight:500;margin-left:4px;}
#main{max-width:1400px;margin:0 auto;padding:12px 14px 30px;}
#main .tu{margin:0;}
#foot{max-width:1400px;margin:0 auto;padding:0 16px 24px;font-size:12px;color:#6b7280;}
body.dark-mode #foot{color:#9aa3b2;}
#foot a{color:inherit;}
.ss-toast{z-index:2147483647 !important;}
#ab .nm,#ab small,#ab button span{color:#fff !important;}
#ab button.p,#ab button.p small{color:#1d4ed8 !important;}
#ab select{color:#fff !important;}
#ab select option{color:#111;background:#fff;}
#foot,#foot span,#foot a{color:#4b5563 !important;}
body.dark-mode #foot,body.dark-mode #foot span,body.dark-mode #foot a{color:#aab2bf !important;}
body.dark-mode #ss,body.dark-mode #ss .ss-h,body.dark-mode #ss label,body.dark-mode #ss .ss-ck{color:#e8ebf1 !important;}
body.dark-mode #ss .tu-note,body.dark-mode #ss .tu-label,body.dark-mode #ss .ss-hint,body.dark-mode #ss .ss-size{color:#b8bfca !important;}
body.dark-mode #ss .tu-seg button{color:#e8ebf1;}
body.dark-mode #ss .tu-seg button[aria-pressed="true"]{color:#fff;}
@media (max-width:900px){#ab small{display:none;}}
"""

CONTROLS_JS = """
(function(){
  var D=window.MESDesktop; if(!D) return;
  if(/Mac/.test(navigator.platform)) document.documentElement.classList.add("mac");
  var mq=matchMedia("(prefers-color-scheme: dark)"), saved=localStorage.getItem("mes-shotapp:theme");
  function th(){ var dark=saved?saved==="dark":mq.matches; document.body.classList.toggle("dark-mode",dark); document.getElementById("ab-theme").textContent=dark?"☀️":"🌙"; }
  th(); mq.addEventListener("change",th);
  document.getElementById("ab-theme").onclick=function(){ saved=document.body.classList.contains("dark-mode")?"light":"dark"; localStorage.setItem("mes-shotapp:theme",saved); th(); };
  function delay(){ return +document.getElementById("ab-delay").value||0; }
  document.getElementById("ab-area").onclick=function(){ D.capture("area",delay()); };
  document.getElementById("ab-screen").onclick=function(){ D.capture("screen",delay()); };
  document.getElementById("ab-window").onclick=function(){ D.capture("window",delay()); };
  document.getElementById("ab-folder").onclick=function(){ D.openFolder(); };
  document.getElementById("ab-set").onclick=function(){ D.settings(); };
  function hk(labels){ [["area","ab-area"],["screen","ab-screen"],["window","ab-window"]].forEach(function(p){ var b=document.getElementById(p[1]), s=b.querySelector("small.ab-hk"), l=labels[p[0]]; if(!l||l==="none"){ if(s) s.remove(); return; } if(!s){ s=document.createElement("small"); s.className="ab-hk"; b.appendChild(s); } s.textContent=l; }); }
  D.info().then(function(i){ hk(i.labels); document.getElementById("ver").textContent=i.version; });
  if(D.onHotkeys) D.onHotkeys(hk);
})();
"""


def page(css, tool):
    return """<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta http-equiv="Content-Security-Policy" content="default-src 'self' blob: data:; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:">
<title>MES Screenshot</title>
<style>%(css)s</style>
<style>%(app_css)s</style>
</head>
<body>
<header id="ab">
  <img src="img/logo.png" alt=""><span class="nm">MES Screenshot</span>
  <button type="button" class="p" id="ab-area" title="Drag over any part of the screen">✂️ Area</button>
  <button type="button" id="ab-screen" title="The whole screen under the pointer">🖥️ Screen</button>
  <button type="button" id="ab-window" title="Pick a window">🪟 Window</button>
  <select id="ab-delay" title="Wait before taking it" aria-label="Wait before taking it"><option value="0">Now</option><option value="3">In 3 s</option><option value="5">In 5 s</option><option value="10">In 10 s</option></select>
  <span class="sp"></span>
  <button type="button" id="ab-folder" title="Open the screenshots folder">📁 Folder</button>
  <button type="button" id="ab-set" title="Shortcuts, folder, what happens after a screenshot">⚙️ Settings</button>
  <button type="button" id="ab-theme" title="Light / dark">🌙</button>
</header>
<main id="main">
%(tool)s
</main>
<div id="foot">MES Screenshot <span id="ver">%(version)s</span> · Math Easy Solutions · Nothing is uploaded. · <a href="https://mes.fm/screenshot" target="_blank">mes.fm/screenshot</a> · <a href="https://mes.fm/contact" target="_blank">Contact</a></div>
<script src="js/panel-view.js"></script>
<script src="js/screenshot.js"></script>
<script>%(controls)s</script>
</body></html>
""" % dict(css=css, app_css=APP_CSS, tool=tool, version=VERSION, controls=CONTROLS_JS)


def main():
    if WWW.exists():
        shutil.rmtree(WWW)
    (WWW / "js").mkdir(parents=True)
    (WWW / "img").mkdir()
    css, tool = extract((SRC / "index.html").read_text(encoding="utf-8"))
    js = (SRC / "js" / "screenshot.js").read_text(encoding="utf-8")
    js = patch(js, [('"/main_js/photo-prep.js?v=2"', '"js/photo-prep.js"')], "screenshot.js")
    (WWW / "js" / "screenshot.js").write_text(js, encoding="utf-8")
    shutil.copy(SITE / "main_js" / "panel-view.js", WWW / "js" / "panel-view.js")
    shutil.copy(SITE / "main_js" / "photo-prep.js", WWW / "js" / "photo-prep.js")
    shutil.copy(APP / "build" / "icon.png", WWW / "img" / "logo.png")
    (WWW / "index.html").write_text(page(css, tool), encoding="utf-8")
    print("www/ written: %d KB html, %d KB js" % (len(page(css, tool)) // 1024, len(js) // 1024))


if __name__ == "__main__":
    main()
