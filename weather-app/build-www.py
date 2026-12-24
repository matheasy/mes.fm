#!/usr/bin/env python3
"""
build-www.py -- assemble weather-app/www/ (MES Weather, fm.mes.weather) from the live page mes.fm/weather/index.html + js/weather.js.
Shell copied from dyeburst-app (2026-12-22). Keeps the tool block <div class="tu wx" id="wx">, the page's inline CSS and the script; the site
header, AdSense, sidebar, comments, track.js and the text under the tool are left out: no ads, no tracking in the app.

Bundled, so it opens without a connection: the town list (GeoNames), time-zone cities, Astronomy Engine and the Moon drawing shared with
mes.fm/moon. Forecasts and warnings come from https://mes.fm/api/weather (which asks MET Norway once for everybody, as their terms want); the last
ones stay readable offline. native.js = position and share sheet. Run with python3.14 (Pillow), then `npx cap sync`.
"""
import re
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
REPO = APP.parent
SITE = REPO / "mes.fm"
SRC = SITE / "weather"
WWW = APP / "www"
EXT = "https://mes.fm"
NAME = "MES Weather"
IOS_ID = ""   # App Store Connect app id: fill in once a store record exists (none yet: the owner decides)

APP_CSS = """
*,*:before,*:after{box-sizing:border-box;}
html,body{margin:0;padding:0;overscroll-behavior-y:none;}
html,body,button,a,input,label,summary{touch-action:manipulation;}
body{background:#eef3f8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;}
body.dark-mode{background:#14171c;}
#wx.tu{margin:0 auto;max-width:80em;padding:calc(env(safe-area-inset-top) + .6em) calc(env(safe-area-inset-right) + .8em) 0 calc(env(safe-area-inset-left) + .8em);}
#wx .wx-vb,[data-web]{display:none !important;}
#wx .wx-search{position:sticky;top:0;z-index:45;margin:0 -.8em;padding:calc(env(safe-area-inset-top) + .5em) .8em .5em;margin-top:calc(-1 * env(safe-area-inset-top) - .5em);background:#eef3f8;}
body.dark-mode #wx .wx-search{background:#14171c;}
#menu-btn{flex:none;width:2.9em;border-radius:.35em;border:1px solid #b9c4d1;background:#fff;color:#1f2937;font:inherit;display:flex;align-items:center;justify-content:center;}
body.dark-mode #menu-btn{background:#1f2329;color:#e8ecf2;border-color:#3c444f;}
#menu{position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.45);display:none;align-items:flex-end;justify-content:center;}
#menu.open{display:flex;}
#menu > div{background:#fff;color:#1f2937;width:min(34em,100%);max-height:88vh;overflow:auto;border-radius:18px 18px 0 0;padding:1.1em 1.2em calc(env(safe-area-inset-bottom) + 1.2em);line-height:1.5;}
body.dark-mode #menu > div{background:#1f2329;color:#e8ecf2;}
#menu h2,#menu p{color:inherit;}
#menu h2{margin:0 0 .4em;font-size:1.25em;}
#menu p{margin:0 0 .7em;}
#menu a{display:block;padding:.75em 0;color:#0b63a5;font-weight:600;text-decoration:none;border-top:1px solid #d6dde6;}
body.dark-mode #menu a{color:#7cb9ee;border-color:#3c444f;}
#menu button{width:100%;font:inherit;font-weight:700;min-height:48px;margin-top:.8em;border:0;border-radius:12px;background:#0b63a5;color:#fff;}
#menu small{color:#4b5563;} body.dark-mode #menu small{color:#b6bfca;}
#app-end{height:calc(env(safe-area-inset-bottom) + 1.4em);}
.tu-toast{z-index:2147483647 !important;bottom:calc(env(safe-area-inset-bottom) + 1.5em) !important;}
"""

BOOT = """
(function(){var m=window.matchMedia&&matchMedia("(prefers-color-scheme: dark)");function t(){document.body.classList.toggle("dark-mode",!!(m&&m.matches));}t();if(m&&m.addEventListener)m.addEventListener("change",t);
var f=document.getElementById("wx-sform"),b=document.createElement("button");b.type="button";b.id="menu-btn";b.setAttribute("aria-label","About and more");b.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';f.appendChild(b);
var n=document.getElementById("menu");b.addEventListener("click",function(){n.classList.add("open");});n.addEventListener("click",function(e){if(e.target===n||e.target.closest("button"))n.classList.remove("open");});
/* Android's Back button (MainActivity asks this first) */
window.MESBack=function(){if(n.classList.contains("open")){n.classList.remove("open");return true;}var l=document.getElementById("wx-list");if(l&&!l.hidden){l.hidden=true;document.getElementById("wx-q").blur();return true;}var d=document.querySelector('#wx-ranges [data-r="day"]');if(d){d.click();return true;}return false;};})();
"""


def patch(s, pairs, what):
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:80])
        s = s.replace(old, new)
    return s


def extract(html):
    css = "\n".join(re.findall(r"<style>(.*?)</style>", html.split("<body", 1)[0], flags=re.S)[:2])
    a = html.index('<div class="tu wx" id="wx"')
    b = html.index('<div class="tu-seo">', a)
    tool = html[a:b]
    tool += "</div>" * (len(re.findall(r"<div\b", tool)) - len(re.findall(r"</div>", tool)))
    return css, re.sub(r'href="/([^"]*)"', r'href="%s/\1" target="_blank" rel="noopener"' % EXT, tool)


def main():
    if WWW.exists():
        shutil.rmtree(WWW)
    for d in ("js", "data"):
        (WWW / d).mkdir(parents=True)
    css, tool = extract((SRC / "index.html").read_text(encoding="utf-8"))
    ver = re.search(r'versionName\s+"([^"]+)', (APP / "android/app/build.gradle").read_text()).group(1)
    about = """<div id="menu" role="dialog" aria-label="About MES Weather"><div>
<h2>MES Weather</h2>
<p>The forecast in plain words. No ads, no account, no tracking.</p>
<p>Your position is read only when you press "Where I am". It is rounded to about one kilometre on the phone before a forecast is asked for, and never read in the background. Your places stay on this phone.</p>
<p>Official warnings: Canada, the United States and Norway. Elsewhere look at your national weather service. Never rely on this app alone when your safety depends on the weather.</p>
<a href="%(e)s/weather" target="_blank" rel="noopener">MES Weather on the web</a>
<a href="%(e)s/moon" target="_blank" rel="noopener">Tonight's Moon, planets and sky</a>
<a href="%(e)s/privacy-policy#weather" target="_blank" rel="noopener">Privacy policy</a>
<a href="%(e)s/contact" target="_blank" rel="noopener">Contact</a>
<p><small>Version %(v)s &middot; Math Easy Solutions, mes.fm</small></p>
<button type="button">Close</button></div></div>""" % dict(e=EXT, v=ver)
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
<div id="app-end"></div>
%s
<script>%s</script>
<script src="js/native.js"></script>
<script src="js/astronomy.browser.min.js"></script>
<script src="js/moon-phase.js"></script>
<script src="js/zone-fix.js"></script>
<script src="js/weather.js"></script>
</body>
</html>
""" % (NAME, css, APP_CSS, tool, about, BOOT), encoding="utf-8")
    js = (SRC / "js/weather.js").read_text(encoding="utf-8")
    patch(js, [("window.MESWeatherHost || {}", "")], "weather.js")   # the hooks native.js uses must still be there
    (WWW / "js/weather.js").write_text(js, encoding="utf-8")
    shutil.copy(APP / "native.js", WWW / "js/native.js")
    for f in ("astronomy.browser.min.js", "moon-phase.js"):
        shutil.copy(SITE / "moon/js" / f, WWW / "js" / f)
    shutil.copy(SITE / "main_js/zone-fix.js", WWW / "js/zone-fix.js")
    shutil.copy(SRC / "data/zones.json", WWW / "data/zones.json")
    shutil.copy(SITE / "gallery/data/places.json", WWW / "data/places.json")
    out = (WWW / "index.html").read_text(encoding="utf-8")
    bad = [p for p in ("googletagmanager", "adsbygoogle.js", "fastcomments", "track.js", 'src="/', 'href="/') if p in out]
    print("  index.html %d bytes, weather.js %d bytes%s" % (len(out), len(js), "  <-- CHECK: " + ", ".join(bad) if bad else ""))
    if "--test" in sys.argv:   # simulator / emulator run before mes.fm/api/weather is live: forecasts recorded in mes.fm/weather/data/sample.json, moved to today
        (WWW / "js/native.js").open("a", encoding="utf-8").write("""
(function(){var f=window.fetch.bind(window);window.fetch=function(u,o){var m=/api\\/weather\\?lat=([-\\d.]+)&lon=([-\\d.]+)/.exec(String(u));if(!m)return f(u,o);
return f("data/sample.json").then(function(r){return r.json();}).then(function(b){var d=Math.floor((Date.now()/36e5-b.d.rows[0][0])/24)*24;b.d.rows.forEach(function(r){r[0]+=d;});b.t=Date.now();b.next=b.t+18e5;b.lat=+m[1];b.lon=+m[2];return new Response(JSON.stringify(b),{status:200});});};})();
""")
        shutil.copy(SRC / "data/sample.json", WWW / "data/sample.json")
        print("  TEST BUILD: recorded forecasts. Run again without --test before a release.")
    sys.path.insert(0, str(REPO))
    import app_update
    app_update.inject(APP, "weather", IOS_ID, "fm.mes.weather", "index.html")
    print("done ->", WWW)


if __name__ == "__main__":
    main()
