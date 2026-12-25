#!/usr/bin/env python3
"""build-www.py [--test] -- assemble weather-app/www/ (MES Weather, fm.mes.weather) from the built page mes.fm/weather. Shared parts: ../office-apps/office_app.py. Then `npx cap sync`.
Never edit www/. Left out: header, ads, sidebar, comments, counting, the text under the tool.
Packed in, so it opens without a connection: the town list (GeoNames), time-zone cities, Astronomy Engine, the Moon drawing. Forecasts and warnings come from
https://mes.fm/api/weather, which asks MET Norway once for everybody, as their terms want; the last ones stay readable offline.
--test = recorded forecasts (mes.fm/weather/data/sample.json) moved to today; never release such a build."""
import re
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP.parent / "office-apps"))
import office_app as O

SITE = O.SITE
CFG = dict(key="weather", web="weather", id="fm.mes.weather", name="MES Weather", version="1.0", ios_id="6851984021", color="#0b63a5", bar="#eef3f8", bard="#14171c",
           menu='<a href="https://mes.fm/mobile-apps#sky" target="_blank" rel="noopener">MES Sky: Moon, planets and tonight\'s sky</a>',
           private="<b>No account, no ads, no tracking.</b> Your position is read only when you press \"Where I am\", rounded to about one kilometre on this device, and never in the background. "
                   "Your places stay on this device.<br><br><b>Not an official warning service.</b> The app shows official warnings for Canada, the United States and Norway, but they can arrive late or not at all. "
                   "When your safety depends on the weather, ask your national weather service.<br><br>Forecast: based on data from MET Norway (CC BY 4.0).")
CSS = """
#wx.tu{overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:var(--app-bar);padding:0 .8em calc(1.2em + var(--sb));}
#app-main{padding-bottom:0;}
#wx>*{max-width:76em;margin-left:auto;margin-right:auto;}
#wx .wx-search{position:sticky;top:0;z-index:45;max-width:none;margin:0 -.8em;padding:.5em .8em;background:var(--app-bar);}
#wx .wx-search #wx-here{display:inline-flex;align-items:center;gap:.4em;padding:.4em .7em;min-height:44px;} #wx-here svg{width:21px;height:21px;flex:none;}
#menu-btn{height:auto;min-height:44px;width:46px;}
#wx .wx-search .tu-input{min-height:44px;}
#wx #wx-vb,#wx [data-web],#wx .mes-ptheme,#wx .mes-pstep,#wx .wx-vb .mes-pbtn~.mes-pbtn{display:none !important;}
#wx .wx-vb .mes-pbtn{min-height:36px;}
#wx .mes-pfill{padding:calc(var(--st) + 10px) calc(var(--sr) + 14px) calc(var(--sb) + 10px) calc(var(--sl) + 14px) !important;}
#wx .wx-glancebox{margin:.8em 0 .1em;display:flex;flex-wrap:wrap;gap:.3em .8em;align-items:center;} #wx .wx-glancebox label{font-size:.85em;color:var(--wx-mut);}
#wx .wx-glancebox select{font:inherit;font-size:max(16px,1em);min-height:40px;max-width:100%;padding:.3em .6em;border-radius:10px;border:1px solid var(--wx-line);background:var(--wx-bg);color:var(--wx-fg);}
@media (max-width:400px){#wx .wx-search #wx-here{width:46px;padding:0;justify-content:center;} #wx-here span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);}}
/* a phone held sideways: the chart gets the height */
@media (max-height:480px){#wx .wx-search{padding:.25em .8em;} #wx .wx-saved{flex-wrap:nowrap;overflow-x:auto;} #wx .wx-pl{flex:none;}}
"""


def main():
    www = O.fresh(APP)
    css, tool = O.extract("weather", '<div class="tu wx" id="wx"')
    tool, n = re.subn(r'\s*<div class="mes-deskcard".*?</div>', "", tool, flags=re.S)   # "get the program" is for the website
    assert n == 1, "the page changed: mes-deskcard"
    end = '&#x1F4CD; Where I am</button>'
    assert tool.count(end) == 1, "the page changed: Where I am"
    pin = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 21s7-6.2 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/></svg><span>Where I am</span></button>'
    tool = tool.replace(end, pin + "\n" + O.MENU_BTN)
    js = (SITE / "weather/js/weather.js").read_text(encoding="utf-8")
    for hook in ("window.MESWeatherHost || {}", "HOST.shown", "HOST.warm", "HOST.share", "HOST.geo"):
        assert hook in js, "weather.js has no " + hook
    (www / "js/weather.js").write_text(js.replace("this site", "this app").replace("press Where I am", "press the pin (Where I am)"), encoding="utf-8")
    for f in ("host.js", "glance.js"):
        shutil.copy(APP / f, www / "js" / f)
    for src in ("moon/js/astronomy.browser.min.js", "moon/js/moon-phase.js", "main_js/zone-fix.js"):
        shutil.copy(SITE / src, www / "js" / Path(src).name)
    panel = (SITE / "main_js/panel-view.js").read_text(encoding="utf-8")
    assert "Fill window" in panel
    (www / "js/panel-view.js").write_text(panel.replace("Fill window", "Larger"), encoding="utf-8")
    (www / "data").mkdir()
    shutil.copy(SITE / "weather/data/zones.json", www / "data/zones.json")
    shutil.copy(SITE / "gallery/data/places.json", www / "data/places.json")
    before = 'window.MESAPP={name:"MES Weather",folder:"MES Weather",noHold:true,back:function(){return window.MESWeatherBack?MESWeatherBack():false;}};'
    scripts = ["native.js", "astronomy.browser.min.js", "moon-phase.js", "zone-fix.js", "panel-view.js", "host.js", "glance.js", "weather.js"]
    if "--test" in sys.argv:
        shutil.copy(SITE / "weather/data/sample.json", www / "data/sample.json")
        (www / "js/test.js").write_text("""(function(){var f=window.fetch.bind(window);window.fetch=function(u,o){var m=/api\\/weather\\?lat=([-\\d.]+)&lon=([-\\d.]+)/.exec(String(u));if(!m)return f(u,o);
return f("data/sample.json").then(function(r){return r.json();}).then(function(b){var d=Math.floor((Date.now()/36e5-b.d.rows[0][0])/24)*24;b.d.rows.forEach(function(r){r[0]+=d;});b.t=Date.now();b.next=b.t+18e5;b.lat=+m[1];b.lon=+m[2];return new Response(JSON.stringify(b),{status:200});});};})();""", encoding="utf-8")
        scripts.insert(1, "test.js")
        print("  TEST BUILD: recorded forecasts. Run again without --test before a release.")
    page = O.page(CFG, css, tool, CSS, before, scripts)
    O.finish(APP, CFG, page)
    ios, java = APP / "ios/App/App", APP / "android/app/src/main/java/fm/mes/weather"
    for f in (APP / "native").iterdir():      # this app's own native files, over the shared ones
        shutil.copy(f, (ios if f.suffix == ".swift" else java) / f.name)


if __name__ == "__main__":
    main()
