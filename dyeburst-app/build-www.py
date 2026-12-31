#!/usr/bin/env python3
"""
build-www.py -- assemble dyeburst-app/www/ (MES Bubble Burst, fm.mes.dyeburst) from the live page mes.fm/bubble-burst/index.html +
js/bubble-burst.js. Keeps the tool block <div class="tu db" id="db">, the page's inline CSS and the script. Web-only parts (site header,
AdSense, sidebar, comments, track.js, the text under the game) are left out: no ads, no tracking in the app.

The game always fills the screen: levels, modes, sound, leaderboard, statistics and About are in its own menu (the round button top
left). Everything is bundled, so it plays offline; only the optional Hive leaderboard talks to https://mes.fm/api/dyeburst.
Run with python3.14 (Pillow), then `npx cap sync`.
"""
import re
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
SITE = REPO / "mes.fm"
SRC = SITE / "bubble-burst"
WWW = APP / "www"
EXT = "https://mes.fm"
NAME = "MES Bubble Burst"
IOS_ID = "6850784010"

APP_CSS = """
*,*:before,*:after{box-sizing:border-box;}
html,body{margin:0;padding:0;height:100%;overflow:hidden;overscroll-behavior:none;}
html,body,button,a,input,label{touch-action:manipulation;}
body{background:#efe5d0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;}
body.dark-mode{background:#1f2b33;}
#db{position:fixed;inset:0;margin:0;}
#db .db-tabs,#db .db-help,#db .db-vbar,#db .db-status{display:none !important;}
#db #db-p-play{position:absolute;inset:0;}
#db .db-view.mes-pfill{position:absolute;inset:0;margin:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left) !important;}
#db #db-p-lb,#db #db-p-stats{position:absolute;inset:0;overflow:auto;-webkit-overflow-scrolling:touch;background:#f7efdc;padding:calc(env(safe-area-inset-top) + 4.6em) calc(env(safe-area-inset-right) + 1em) calc(env(safe-area-inset-bottom) + 2em) calc(env(safe-area-inset-left) + 1em);}
body.dark-mode #db #db-p-lb,body.dark-mode #db #db-p-stats{background:#1f2b33;}
#app-back{position:fixed;z-index:20;left:0;right:0;top:0;padding:calc(env(safe-area-inset-top) + .5em) calc(env(safe-area-inset-right) + .8em) .5em calc(env(safe-area-inset-left) + .8em);background:#26333b;display:none;}
#app-back button{font:inherit;font-weight:700;font-size:1.05em;color:#fff;background:#b8392c;border:0;border-radius:12px;min-height:46px;padding:0 1.1em;}
.tu-toast{z-index:2147483647 !important;bottom:calc(env(safe-area-inset-bottom) + 1.5em) !important;}
"""

ABOUT = ("<h3>About MES Bubble Burst</h3><p>Plays offline. No ads, no accounts, no tracking, and nothing to buy: coins are only earned by playing. "
         "Your stars, coins and statistics stay on this phone.</p><p>Saving a score to the Hive leaderboard is optional and uses your own Hive account.</p>"
         "<p><a href='%(e)s/bubble-burst' target='_blank' rel='noopener'>Play on the web</a> &middot; <a href='%(e)s/privacy-policy#dyeburst-app' target='_blank' rel='noopener'>Privacy policy</a> &middot; "
         "<a href='%(e)s/contact' target='_blank' rel='noopener'>Contact</a> &middot; <a href='%(e)s/games' target='_blank' rel='noopener'>More MES games</a></p>"
         "<p class='s'>Version %(v)s &middot; Math Easy Solutions, mes.fm</p>")

BOOT = """
document.getElementById("db-view").classList.add("mes-pfill");
(function(){var m=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)");function t(){document.body.classList.toggle("dark-mode",!!(m&&m.matches));}t();if(m&&m.addEventListener)m.addEventListener("change",t);})();
"""
AFTER = """
(function(){
  var D=window.MESDyeDebug, bar=document.getElementById("app-back"), ov=document.getElementById("db-ov"), play=document.getElementById("db-p-play");
  function back(){D.tab("play");}
  bar.querySelector("button").addEventListener("click",back);
  new MutationObserver(function(){bar.style.display=play.hidden?"block":"none";}).observe(play,{attributes:true,attributeFilter:["hidden"]});
  /* dark clock and battery on the light paper, white ones on every other background */
  var stage=document.getElementById("db-stage"), was="";
  function bars(){ var st=stage.classList.contains("is-paper")&&!document.body.classList.contains("dark-mode")?"LIGHT":"DARK", P=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.SystemBars; if(st===was||!P)return; was=st; try{ P.setStyle({style:st}); }catch(e){} }
  var mo=new MutationObserver(bars); mo.observe(stage,{attributes:true,attributeFilter:["class"]}); mo.observe(document.body,{attributes:true,attributeFilter:["class"]}); bars();
  /* Android's Back button (MainActivity asks this first) */
  window.MESBack=function(){
    if(play.hidden){back();return true;}
    if(!ov.hidden&&ov.querySelector(".db-x")){D.closeOv();return true;}
    return D.cancel();
  };
})();
"""


def patch(s, pairs, what):
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:80])
        s = s.replace(old, new)
    return s


def extract(html):
    css = "\n".join(re.findall(r"<style>(.*?)</style>", html.split("<body", 1)[0], flags=re.S)[:2])
    a = html.index('<div class="tu db" id="db"'); b = html.index('<div class="tu-seo">', a)
    tool = html[a:b]
    tool += "</div>" * (len(re.findall(r"<div\b", tool)) - len(re.findall(r"</div>", tool)))
    return css, tool.replace("/bubble-burst/img/", "img/")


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
<div id="app-back"><button type="button">‹ Back to the game</button></div>
<script>window.MESDyeAbout=%s;%s</script>
<script src="js/hive.js"></script>
<script src="js/score-share.js"></script>
<script src="js/dyeburst.js"></script>
<script>%s</script>
</body>
</html>
""" % (NAME, css, APP_CSS, tool, repr(about), BOOT, AFTER), encoding="utf-8")
    js = patch((SRC / "js/bubble-burst.js").read_text(encoding="utf-8"), [
        (r'var MOCK = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || ', 'var MOCK = '),
        ('var API = "/api/dyeburst", IMG = "/bubble-burst/img/"', 'var API = "https://mes.fm/api/dyeburst", IMG = "img/"'),
    ], "dyeburst.js")
    (WWW / "js/dyeburst.js").write_text(js, encoding="utf-8")
    shutil.copy(SITE / "main_js/hive.js", WWW / "js/hive.js")
    shutil.copy(SITE / "main_js/score-share.js", WWW / "js/score-share.js")
    for f in ("bg.jpg", "bg-blocks.jpg", "bg-candy.jpg", "bg-space.jpg", "bg-sea.jpg", "logo.png"):
        shutil.copy(SRC / "img" / f, WWW / "img" / f)
    out = (WWW / "index.html").read_text(encoding="utf-8")
    bad = [p for p in ("googletagmanager", "adsbygoogle.js", "fastcomments", 'src="/', 'href="/') if p in out]
    print("  index.html %d bytes, dyeburst.js %d bytes%s" % (len(out), len(js), "  <-- CHECK: " + ", ".join(bad) if bad else ""))
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(APP, "dyeburst", IOS_ID, "fm.mes.dyeburst", "index.html")
    print("done ->", WWW)


if __name__ == "__main__":
    main()
