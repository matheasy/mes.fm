#!/usr/bin/env python3
"""
build-www.py -- assemble landsnip-app/www/ (MES Landsnip, fm.mes.landsnip) from the live page mes.fm/landsnip/index.html +
js/landsnip.js. Keeps the tool block <div class="tu ls" id="ls">, the page's inline CSS and the script. Web-only parts (site header,
AdSense, sidebar, comments, track.js, the text under the game) are left out: no ads, no tracking in the app.

The game always fills the screen; everything else (skins, goals, statistics, About) is in its own menu. Everything is bundled, so it
plays offline; only the optional "Share my score on Hive" uses the internet. The avatar kit (main_js/avatar-kit.js) goes in when the
site has it: run this again after the avatar tool is merged. Run with python3.14, then `npx cap sync`.
"""
import re
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
SITE = REPO / "mes.fm"
SRC = SITE / "landsnip"
WWW = APP / "www"
EXT = "https://mes.fm"
NAME = "MES Landsnip"
IOS_ID = "6851357290"

APP_CSS = """
*,*:before,*:after{box-sizing:border-box;}
html,body{margin:0;padding:0;height:100%;overflow:hidden;overscroll-behavior:none;}
html,body,button,a,input,label{touch-action:manipulation;}
body{background:#0b2646;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;}
#ls{position:fixed;inset:0;margin:0;}
#ls > *:not(.ls-view),#ls .ls-vbar,#ls .ls-status{display:none !important;}
#ls .ls-view.mes-pfill{position:absolute;inset:0;margin:0;padding:0 !important;}
#ls .ls-hud,#ls .ls-stage.is-low .ls-hud{inset:calc(env(safe-area-inset-top) + 8px) calc(env(safe-area-inset-right) + 8px) auto calc(env(safe-area-inset-left) + 8px);}
#ls .ls-ov{padding:calc(env(safe-area-inset-top) + 10px) calc(env(safe-area-inset-right) + 10px) calc(env(safe-area-inset-bottom) + 10px) calc(env(safe-area-inset-left) + 10px);}
.tu-toast{z-index:2147483647 !important;bottom:calc(env(safe-area-inset-bottom) + 1.5em) !important;}
"""

ABOUT = ("<h3>About MES Landsnip</h3><p>Plays offline. No ads, no accounts, no tracking, and nothing to buy: coins are only earned by playing. "
         "Your coins, skins and statistics stay on this phone.</p><p>Sharing a score on Hive is optional and uses your own Hive account.</p>"
         "<p><a href='%(e)s/landsnip' target='_blank' rel='noopener'>Play on the web</a> &middot; <a href='%(e)s/privacy-policy#landsnip-app' target='_blank' rel='noopener'>Privacy policy</a> &middot; "
         "<a href='%(e)s/contact' target='_blank' rel='noopener'>Contact</a> &middot; <a href='%(e)s/games' target='_blank' rel='noopener'>More MES games</a></p>"
         "<p class='s'>Version %(v)s &middot; Math Easy Solutions, mes.fm</p>")

BOOT = """
document.getElementById("ls-view").classList.add("mes-pfill");
(function(){var m=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)");function t(){document.body.classList.toggle("dark-mode",!!(m&&m.matches));}t();if(m&&m.addEventListener)m.addEventListener("change",t);})();
"""
AFTER = """
/* Android's Back button (MainActivity asks this first) */
window.MESBack=function(){var s=document.querySelector(".mes-ss .ss-x");if(s){s.click();return true;}return window.MESSnipDebug.back();};
"""


def patch(s, pairs, what):
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:80])
        s = s.replace(old, new)
    return s


def extract(html):
    css = "\n".join(re.findall(r"<style>(.*?)</style>", html.split("<body", 1)[0], flags=re.S)[:2])
    a = html.index('<div class="tu ls" id="ls"'); b = html.index('<div class="tu-seo">', a)
    tool = html[a:b]
    tool += "</div>" * (len(re.findall(r"<div\b", tool)) - len(re.findall(r"</div>", tool)))
    return css, tool.replace("/landsnip/img/", "img/")


def main():
    if WWW.exists():
        shutil.rmtree(WWW)
    (WWW / "js").mkdir(parents=True); (WWW / "img").mkdir()
    css, tool = extract((SRC / "index.html").read_text(encoding="utf-8"))
    ver = re.search(r'versionName\s+"([^"]+)', (APP / "android/app/build.gradle").read_text()).group(1)
    about = ABOUT % dict(e=EXT, v=ver)
    (WWW / "index.html").write_text("""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>%s</title>
<style>%s</style>
<style>%s</style>
</head>
<body>
%s
<script>window.MESSnipApp={about:%s};%s</script>
<script src="js/hive.js"></script>
<script src="js/score-share.js"></script>
<script src="js/landsnip.js"></script>
<script>%s</script>
</body>
</html>
""" % (NAME, css, APP_CSS, tool, repr(about), BOOT, AFTER), encoding="utf-8")
    js = patch((SRC / "js/landsnip.js").read_text(encoding="utf-8"), [
        ('IMG = "/landsnip/img/", KIT = "/main_js/%s"' % re.search(r"avatar-kit\.js\?v=\d+", (SRC / "js/landsnip.js").read_text(encoding="utf-8")).group(0), 'IMG = "img/", KIT = "js/avatar-kit.js"'),
    ], "landsnip.js")
    (WWW / "js/landsnip.js").write_text(js, encoding="utf-8")
    shutil.copy(SITE / "main_js/hive.js", WWW / "js/hive.js")
    shutil.copy(SITE / "main_js/score-share.js", WWW / "js/score-share.js")
    kit = SITE / "main_js/avatar-kit.js"
    if kit.exists():
        shutil.copy(kit, WWW / "js/avatar-kit.js")
    print("  avatar kit:", "bundled" if kit.exists() else "not on the site yet, left out")
    for f in ("animals.webp", "food.webp", "space.webp", "props.webp", "coin.webp", "logo.png"):
        shutil.copy(SRC / "img" / f, WWW / "img" / f)
    out = (WWW / "index.html").read_text(encoding="utf-8")
    bad = [p for p in ("googletagmanager", "adsbygoogle.js", "fastcomments", 'src="/', 'href="/') if p in out]
    print("  index.html %d bytes, landsnip.js %d bytes%s" % (len(out), len(js), "  <-- CHECK: " + ", ".join(bad) if bad else ""))
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(APP, "landsnip", IOS_ID, "fm.mes.landsnip", "index.html")
    print("done ->", WWW)


if __name__ == "__main__":
    main()
