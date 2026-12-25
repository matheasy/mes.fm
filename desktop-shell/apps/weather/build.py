"""MES Weather for Mac and Windows = the page mes.fm/weather (see ../../build-www.py). Forecasts come from https://mes.fm/api/weather, which asks MET Norway once for everybody.
glance.js and brief.js are the phone app's (weather-app/): there they fill the home-screen widget, here the menu bar / tray (page.js).
"Where I am" is left out: a program made with Electron has no location service, so the place is guessed from the time zone or searched."""
import json
import shutil

SLUG = "weather"
START = '<div class="tu wx" id="wx"'
CUT = ['<div class="tu-seo">']
CSP = {"connect-src": "https://mes.fm"}
FIRST = ["host.js", "brief.js", "glance.js"]
FILES = [("weather/data/zones.json", "data/zones.json"), ("gallery/data/places.json", "data/places.json")]
HTML = [('<button type="button" class="tu-btn" id="wx-here">', '<button type="button" id="wx-here" hidden>')]
JS = [("Search your town above, or press Where I am.", "Search your town above.", 2), ("Try the nearest bigger town, or press Where I am.", "Try the nearest bigger town."), ("this site", "this app", "?")]
SHARED = {"panel-view.js": [("Fill window", "Larger", "*")]}
CSS = """
#wx.tu{position:fixed;inset:0;overflow:auto;margin:0;padding:0 18px 16px;max-width:none;font-size:15px;line-height:1.45;background:var(--dk-bg);--dk-bg:#eef3f8}
html body.dark-mode #wx.tu{--dk-bg:#14171c;background:var(--dk-bg)}
#wx>*{max-width:88em;margin-left:auto;margin-right:auto}
#wx .wx-search{position:sticky;top:0;z-index:45;max-width:none;margin:0 -18px;padding:12px max(18px,calc(50% + 18px - 44em)) 8px;background:var(--dk-bg)}
#wx .wx-saved{width:100%;margin-left:auto;margin-right:auto}
#wx .wx-search .wx-sbox{max-width:34em}
#wx [data-web],#wx #wx-vb,#wx .mes-ptheme,#wx .mes-pstep,#wx .wx-vb .mes-pbtn~.mes-pbtn{display:none!important}
#wx .wx-desk{margin-top:.9em;display:grid;gap:.2em} #wx .wx-desk label{display:flex;gap:.6em;align-items:center;min-height:30px;margin:0;font-weight:400}
#wx .wx-desk input{width:17px;height:17px;margin:0;flex:none;accent-color:var(--wx-acc)}
#wx .wx-glancebox{margin:.9em 0 0;display:flex;flex-wrap:wrap;gap:.4em .8em;align-items:center}
#wx .wx-glancebox select{font:inherit;min-height:34px;max-width:100%;padding:.2em .6em;border-radius:8px;border:1px solid var(--wx-line);background:var(--wx-bg);color:var(--wx-fg)}
"""


def after(www):
    here = __import__("pathlib").Path(__file__).resolve().parent
    app = here.parents[2] / "weather-app"
    for f in ("brief.js", "glance.js"):
        shutil.copy(app / f, www / "js" / f)
    (www / "js/host.js").write_text('window.MESWeatherHost={api:"https://mes.fm",site:"https://mes.fm",data:"/data/",towns:"/data/places.json",warm:true};\n', encoding="utf-8")
    for f in ("trayTemplate.png", "trayTemplate@2x.png", "tray.png"):
        shutil.copy(here / "tray" / f, www / f)
    json.loads((www / "data/zones.json").read_text(encoding="utf-8"))
