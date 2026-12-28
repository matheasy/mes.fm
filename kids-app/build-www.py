#!/usr/bin/env python3
"""
build-www.py -- assemble kids-app/www/ (MES Kids, fm.mes.kids) from the live MES Kids pages: the hub mes.fm/kids and the six activities
(kids-flashcards, kids-animal-sounds, kids-abc, kids-shapes, kids-numbers, kids-math, kids-bible), all run by one script, kids/js/kids.js.

Each page keeps its tool block <div class="tu kd" id="kd">, the page's inline CSS and the script, inside a small app header (back arrow
to the hub, menu). Web-only parts (site header, sidebar, comments, main.js, track.js, the FAQ text, the width switch) are left out.

Made for children, so:
- no ads, no tracking, no analytics, no accounts, no network calls: every photo, counting picture, animal recording and the pre-made
  Kokoro voice clips of all five voices are copied into www/kids/ (the pages ask for /kids/... and the app serves www/ as its root);
- the live AI voice download (narrate.js, 92 MB from Hugging Face) is switched off: sentences without a clip use the device voice;
- no outbound link a child can reach: the menu (website, privacy policy, contact) opens only after a 2-second hold, like the
  pages' own grown-ups button, the recording credits are plain text, and the 'Update available' store link is not added.
  Instead that menu has "See if there is an update", which opens the app's page in the store: the app itself asks nothing over the internet.

Idempotent: wipes and regenerates www/ each run. Re-run after build_tool_apps.py --only=kids,kids-flashcards,..., then `npx cap sync`.
"""

import re
import shutil
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
SITE = REPO / "mes.fm"
WWW = APP / "www"
EXT = "https://mes.fm"
VERSION = "1.1"
NAME = "MES Kids"
PAGES = [  # (site folder, app file, title)
    ("kids", "index.html", "MES Kids"),
    ("kids-flashcards", "flashcards.html", "Flashcards"),
    ("kids-animal-sounds", "animal-sounds.html", "Animal Sounds"),
    ("kids-abc", "abc.html", "ABC"),
    ("kids-shapes", "shapes.html", "Shapes & Colours"),
    ("kids-numbers", "numbers.html", "Numbers"),
    ("kids-math", "math.html", "Math"),
    ("kids-bible", "bible.html", "Bible Stories"),
]


def extract(html: str):
    head = html.split("<body", 1)[0]
    css = "\n".join(re.findall(r"<style>(.*?)</style>", head, flags=re.S)[:2])
    start = html.index('<div class="tu kd" id="kd"')
    end = html.index("<!-- PC (Responsive/Rectangle)", start)
    tool = html[start:end]
    tool = re.sub(r"\s*<script[^>]*>.*?</script>", "", tool, flags=re.S)
    if '<div class="tu-seo">' in tool:   # FAQ text is web-only
        tool = tool[:tool.index('<div class="tu-seo">')]
    tool = tool.rstrip()
    tool += "</div>" * (len(re.findall(r"<div\b", tool)) - len(re.findall(r"</div>", tool)))
    tool = tool.replace(' data-page-modes="3"', "")
    return css, tool


def no_hover_moves(css: str) -> str:
    """iOS treats the first tap on an element whose :hover rule moves / scales it as 'hover' and needs a second tap to follow
    it; on a phone those hover effects are useless anyway, so such rules apply to keyboard focus only."""
    def fix(m):
        sel, body = m.group(1), m.group(2)
        if ":hover" not in sel or "transform" not in body:
            return m.group(0)
        return sel.replace(":hover", ":focus-visible") + "{" + body + "}"
    return re.sub(r"([^{}]+)\{([^{}]*)\}", fix, css)


def patch(s: str, pairs, what: str) -> str:
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:80])
        s = s.replace(old, new)
    return s


APP_CSS = """
*,*:before,*:after{box-sizing:border-box;}
html,body{margin:0;padding:0;overscroll-behavior-y:none;}
html,body,button,a,input,label,summary,select{touch-action:manipulation;}
body{background:#fff7ef;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;
  padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right);-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;}
body.dark-mode{background:#17120e;color:#efe7df;}
#app-bar{position:sticky;top:0;z-index:50;display:flex;align-items:center;gap:.6em;background:#c2410c;color:#fff;
  padding:calc(env(safe-area-inset-top) + .45em) .7em .5em .7em;box-shadow:0 1px 6px rgba(0,0,0,.3);}
#app-bar img{width:34px;height:34px;border-radius:9px;flex:none;}
#app-bar .name{flex:1;min-width:0;font-size:1.2em;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.hb{all:unset;cursor:pointer;color:#fff;box-sizing:border-box;}
#back-btn{width:44px;height:44px;display:flex;align-items:center;justify-content:center;flex:none;margin-left:-.25em;border-radius:12px;background:rgba(255,255,255,.18);}
#back-btn svg{width:28px;height:28px;stroke:#fff;}
#menu-btn{position:relative;width:44px;height:44px;border:1.5px solid rgba(255,255,255,.7);border-radius:12px;display:flex;align-items:center;justify-content:center;flex:none;}
#menu-btn svg{width:22px;height:22px;stroke:#fff;}
#menu-btn .ring{position:absolute;inset:-3px;border-radius:14px;border:3px solid #fff;clip-path:inset(0 100% 0 0);}
#menu-btn.holding .ring{transition:clip-path 2s linear;clip-path:inset(0 0 0 0);}
#hold-tip{position:fixed;right:10px;top:calc(env(safe-area-inset-top) + 60px);z-index:60;background:#222;color:#fff;font-size:.9em;padding:.55em .8em;border-radius:10px;display:none;}
#hold-tip.on{display:block;}
#menu{position:fixed;right:10px;top:calc(env(safe-area-inset-top) + 60px);z-index:2147483001;width:min(19em,calc(100vw - 20px));background:#fff;color:#222;border-radius:14px;
  box-shadow:0 8px 28px rgba(0,0,0,.3);padding:.4em 0;display:none;max-height:calc(100vh - env(safe-area-inset-top) - 80px);overflow:auto;border:1px solid #f0d9c8;}
body.dark-mode #menu{background:#251c16;color:#efe7df;border-color:#4a372a;}
#menu.open{display:block;}
#menu a{display:block;padding:.75em 1em;color:#9a3412;font-weight:600;text-decoration:none;border-top:1px solid #f6e6da;font-size:.97em;}
body.dark-mode #menu a{color:#fdba74;border-top-color:#3a2b21;}
#menu .sec{padding:.55em 1em .2em;font-size:.72em;letter-spacing:.06em;text-transform:uppercase;color:#777;border-top:1px solid #f6e6da;}
#menu .sec:first-child{border-top:0;}
body.dark-mode #menu .sec{color:#b5a597;border-top-color:#3a2b21;}
#menu-scrim{position:fixed;inset:0;z-index:2147483000;display:none;}
#menu-scrim.open{display:block;}
#app-main{padding:.7em .6em 0 .6em;max-width:70em;margin:0 auto;}
#app-foot{padding:1em 1em calc(env(safe-area-inset-bottom) + 1.5em) 1em;font-size:.85em;line-height:1.5;color:#6b5a4c;max-width:46em;margin:0 auto;}
body.dark-mode #app-foot{color:#b5a597;}
#app-foot p{margin:0 0 .6em 0;color:inherit;}
html.kd-lock #app-bar,html.kd-lock #app-foot{display:none !important;}
.tu-toast{z-index:2147483647 !important;bottom:calc(env(safe-area-inset-bottom) + 1.5em) !important;}
@media (max-width:700px){ #kd .kd-wrap:not(.kd-on){height:calc(100svh - 70px - env(safe-area-inset-top));} }
"""
BURGER = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
BACK = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>'

CONTROLS_JS = """
(function(){
  if(window.Capacitor&&Capacitor.getPlatform&&Capacitor.getPlatform()==="android") document.getElementById("kd-store").href="https://play.google.com/store/apps/details?id=fm.mes.kids";
  var menu=document.getElementById("menu"), scrim=document.getElementById("menu-scrim"), btn=document.getElementById("menu-btn"), tip=document.getElementById("hold-tip");
  function toggle(open){ menu.classList.toggle("open",open); scrim.classList.toggle("open",open); }
  /* grown-ups only: the menu has links that leave the app, so it opens after a 2-second hold (a tap just shows how) */
  var t=null, tt=null;
  function cancel(){ clearTimeout(t); t=null; btn.classList.remove("holding"); }
  btn.addEventListener("pointerdown",function(e){ e.preventDefault(); if(menu.classList.contains("open")){ toggle(false); return; } btn.classList.add("holding");
    t=setTimeout(function(){ cancel(); tip.classList.remove("on"); toggle(true); },2000); });
  ["pointerup","pointerleave","pointercancel"].forEach(function(ev){ btn.addEventListener(ev,function(){ if(t){ cancel(); tip.classList.add("on"); clearTimeout(tt); tt=setTimeout(function(){ tip.classList.remove("on"); },2600); } }); });
  btn.addEventListener("contextmenu",function(e){ e.preventDefault(); });
  scrim.addEventListener("click",function(){ toggle(false); });
  menu.addEventListener("click",function(e){ if(e.target.tagName==="A") toggle(false); });
  var mq=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)");
  function th(){ document.body.classList.toggle("dark-mode",!!(mq&&mq.matches)); }
  th(); if(mq&&mq.addEventListener) mq.addEventListener("change",th);
})();
"""


def page(fname: str, title: str, css: str, tool: str, scripts: str) -> str:
    back = "" if fname == "index.html" else '<a id="back-btn" class="hb" href="index.html" aria-label="Back to all games">%s</a>' % BACK
    return """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>%(title)s</title>
<style>%(css)s</style>
<style>%(app_css)s</style>
</head>
<body>
<header id="app-bar" role="banner">
  %(back)s<img src="img/logo.png" alt="" width="34" height="34">
  <div class="name">%(title)s</div>
  <button id="menu-btn" class="hb" type="button" aria-label="Menu for grown-ups: hold for 2 seconds"><span class="ring" aria-hidden="true"></span>%(burger)s</button>
</header>
<div id="hold-tip" role="status">Grown-ups: hold for 2 seconds</div>
<div id="menu-scrim"></div>
<nav id="menu" aria-label="Menu for grown-ups">
  <div class="sec">Games</div>
  <a href="index.html">All games</a><a href="flashcards.html">Flashcards</a><a href="animal-sounds.html">Animal Sounds</a><a href="abc.html">ABC</a>
  <a href="shapes.html">Shapes &amp; Colours</a><a href="numbers.html">Numbers</a><a href="math.html">Math</a><a href="bible.html">Bible Stories</a>
  <div class="sec">For grown-ups (opens the browser)</div>
  <a href="https://apps.apple.com/app/id6841188586" id="kd-store" target="_blank" rel="noopener">See if there is an update</a>
  <a href="%(ext)s/kids" target="_blank" rel="noopener">MES Kids website</a>
  <a href="%(ext)s/privacy-policy#kids-app" target="_blank" rel="noopener">Privacy Policy</a>
  <a href="%(ext)s/contact" target="_blank" rel="noopener">Contact us</a>
</nav>
<main id="app-main">
%(tool)s
</main>
<div id="app-foot">
  <p>No ads, no tracking, no accounts, nothing uploaded. Works offline. Version %(version)s &middot; Math Easy Solutions &middot; mes.fm</p>
</div>
<script src="js/native.js"></script>
%(scripts)s
<script>%(controls)s</script>
</body>
</html>
""" % dict(title=title, css=css, app_css=APP_CSS, tool=tool, ext=EXT, version=VERSION, controls=CONTROLS_JS, burger=BURGER, back=back, scripts=scripts)


def main() -> None:
    if WWW.exists():
        shutil.rmtree(WWW)
    (WWW / "js").mkdir(parents=True)
    (WWW / "img").mkdir()
    links = {"/" + folder: f for folder, f, _ in PAGES}
    for folder, fname, title in PAGES:
        css, tool = extract((SITE / folder / "index.html").read_text(encoding="utf-8"))
        css = no_hover_moves(css)
        for href, f in sorted(links.items(), key=lambda x: -len(x[0])):
            tool = tool.replace('href="%s"' % href, 'href="%s"' % f)
        if fname == "index.html":
            tool = patch(tool, [
                ("The voice is your device's own speech voice.", "Everything is built into the app, so it works offline."),
                ("Settings stay in this browser.", "Settings stay on this device."),
                ("Fill window or Full screen hides everything else; to leave, hold ✕ for 2 seconds.", "Fill window or Full screen hides everything else; to leave, hold ✕ for 2 seconds. The menu ☰ also opens only after a 2-second hold."),
            ], "kids hub")
        else:
            tool = patch(tool, [('Every recording is from <a href="https://commons.wikimedia.org/" rel="noopener">Wikimedia Commons</a>', "Every recording is from Wikimedia Commons")], folder)
        bad = re.findall(r'href="(https?:[^"]+|/[^"]*)"', tool)
        assert not bad, "%s still links out: %s" % (folder, bad[:3])
        scripts = ('<script src="js/voice-picker.js"></script>\n' if fname != "index.html" else "") + '<script src="js/kids.js"></script>'
        (WWW / fname).write_text(page(fname, title, css, tool, scripts), encoding="utf-8")

    js = (SITE / "kids" / "js" / "kids.js").read_text(encoding="utf-8")
    js = patch(js, [
        ("return S.ailive ? sayLive(text, tk) : sayDevice(text, tk);", "return sayDevice(text, tk);"),
        ('$("kd-row-ailive").hidden = !S.ai;', '$("kd-row-ailive").hidden = true;'),
        ('<a href="\' + esc(s[1]) + \'" rel="noopener" target="_blank">\' + esc(s[0]) + "</a>, by "', '\' + esc(s[0]) + ", by "'),
    ], "kids.js")
    (WWW / "js" / "kids.js").write_text(js, encoding="utf-8")
    shutil.copy(SITE / "main_js" / "voice-picker.js", WWW / "js" / "voice-picker.js")
    shutil.copy(APP / "native.js", WWW / "js" / "native.js")
    for d in ("img", "sounds", "voice"):
        shutil.copytree(SITE / "kids" / d, WWW / "kids" / d, ignore=shutil.ignore_patterns("logo*.png", ".DS_Store"))

    from PIL import Image
    Image.open(APP / "assets" / "icon.png").convert("RGB").resize((136, 136), Image.LANCZOS).save(WWW / "img" / "logo.png", optimize=True)
    for f in sorted(WWW.glob("*.html")):
        out = f.read_text(encoding="utf-8")
        bad = [p for p in ("googletagmanager", "adsbygoogle", "fastcomments", 'src="/main_js/', "googlesyndication", "track.js") if p in out]
        print("  %-20s %7d bytes%s" % (f.name, len(out), ("  <-- CHECK: " + ", ".join(bad)) if bad else ""))
    print("done -> %s" % WWW)


if __name__ == "__main__":
    main()
