"""MES Calendar for Mac and Windows = the month and year views of mes.fm/calendar and the reminders of the phone app (put together by ../../../calendar-app/compose.py)."""
import json
import shutil
import sys

CSS = """
:root{--app-bar:#fff;--app-h:100vh} html body.dark-mode{--app-bar:#1e2127;color:#e8ebf0}
#app-main{position:fixed;inset:0;display:flex}
#cl #ca-tabs>a:hover{color:var(--accent-dark)}
.ca-desk{margin-top:14px} .ca-desk label{display:flex;gap:.6em;align-items:center;min-height:34px}
"""
OUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9"/></svg>'
GRID = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>'
BOX = ('<div class="ca-card ca-desk" id="ca-desk"><h3>When the window is closed</h3>'
       '<label><input type="checkbox" id="dk-keep"> Stay in the background while reminders are waiting</label>'
       '<label id="dk-loginl" hidden><input type="checkbox" id="dk-login"> Open quietly when the computer starts</label></div>')


def make(www, cfg, B):
    sys.path.insert(0, str(B.HERE.parent / "calendar-app"))
    import compose
    p = compose.parts()
    links = ('<a class="ca-last" id="ca-web" href="https://mes.fm/calendar" title="Open this page on mes.fm">%s<span>On mes.fm</span></a>'
             '<a href="https://mes.fm/all" title="More MES apps">%s<span>More apps</span></a>') % (OUT, GRID)
    html = p["html"].replace("{{MENU}}", links)
    honest = '<p class="tu-note" id="ca-honest"></p>'
    assert html.count(honest) == 1
    html = html.replace(honest, BOX + honest)
    for f, text in p["js"].items():
        (www / "js" / f).write_text(text, encoding="utf-8")
    here = B.HERE / "apps/calendar"
    shutil.copy(B.HERE / "src" / "desk.js", www / "js" / "desk.js")
    for f, to in (("alerts.js", "js/alerts.js"), ("page.js", "js/page.js"), ("app.json", "app.json"), ("icon.png", "icon.png"), ("tray/trayTemplate.png", "trayTemplate.png"), ("tray/trayTemplate@2x.png", "trayTemplate@2x.png"), ("tray/tray.png", "tray.png")):
        shutil.copy(here / f, www / to)
    public = {k: cfg.get(k) for k in ("id", "name", "docs", "types", "anyFile")}
    page = ('<!DOCTYPE html>\n<html lang="en" class="mes-desk"><head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            '<meta http-equiv="Content-Security-Policy" content="%s">\n<title>%s</title>\n<style>%s</style>\n<style>%s</style>\n</head>\n<body>\n<main id="app-main">\n%s\n</main>\n<script>window.MESDeskApp=%s;</script>\n%s\n</body></html>\n') % (
        "; ".join("%s %s" % kv for kv in B.CSP.items()), cfg["name"], B.BASE_CSS + p["css"], CSS, html, json.dumps(public),
        "\n".join('<script src="/js/%s"></script>' % n for n in ["desk.js"] + p["order"][:-2] + ["alerts.js"] + p["order"][-2:] + ["page.js"]))
    (www / "index.html").write_text(page, encoding="utf-8")
