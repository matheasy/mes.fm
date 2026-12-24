"""MES Music for Mac and Windows = mes.fm/chords, /metronome and /tuner as three tabs (put together by ../../../music-app/compose.py, the same as the phone app)."""
import json
import shutil
import sys

CSS = """
:root{--app-bar:#fff} html body.dark-mode{--app-bar:#1b1f24;color:#e6e9ee}
#app-main{position:fixed;inset:0;display:flex}
#mu-tabs>a{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;height:54px;color:#566070;font:600 12px/1.15 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;text-decoration:none;text-align:center;}
#mu-tabs>a svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round} body.dark-mode #mu-tabs>a{color:#adb6c4} #mu-tabs>a:hover{color:#6d3fc0} body.dark-mode #mu-tabs>a:hover{color:#b9a3e6} #mu-tabs>a:focus-visible{outline:3px solid #6d3fc0;outline-offset:-3px}
#mu-tabs>a span{color:inherit !important}
@media (min-width:900px) and (min-height:521px){#mu-tabs>a{flex:none;height:58px}#mu-tabs>a+a{margin-bottom:8px}}
"""
OUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9"/></svg>'
GRID = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg>'


def make(www, cfg, B):
    sys.path.insert(0, str(B.HERE.parent / "music-app"))
    import compose
    p = compose.parts()
    links = ('<a class="mu-last" id="mu-web" href="https://mes.fm/chords" title="Open this page on mes.fm">%s<span>On mes.fm</span></a>'
             '<a href="https://mes.fm/all" title="More MES apps">%s<span>More apps</span></a>') % (OUT, GRID)
    html = p["html"].replace("{{MENU}}", links)
    for f, text in p["js"].items():
        (www / "js" / f).write_text(text, encoding="utf-8")
    shutil.copy(B.HERE / "src" / "desk.js", www / "js" / "desk.js")
    shutil.copy(B.HERE / "apps/music/page.js", www / "js" / "page.js")
    shutil.copy(B.HERE / "apps/music/app.json", www / "app.json")
    shutil.copy(B.HERE / "apps/music/icon.png", www / "icon.png")
    public = {k: cfg.get(k) for k in ("id", "name", "docs", "types", "anyFile")}
    page = ('<!DOCTYPE html>\n<html lang="en" class="mes-desk"><head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            '<meta http-equiv="Content-Security-Policy" content="%s">\n<title>%s</title>\n<style>%s</style>\n<style>%s</style>\n</head>\n<body>\n<main id="app-main">\n%s\n</main>\n<script>window.MESDeskApp=%s;</script>\n%s\n</body></html>\n') % (
        "; ".join("%s %s" % kv for kv in B.CSP.items()), cfg["name"], B.BASE_CSS + p["css"], CSS, html, json.dumps(public),
        "\n".join('<script src="/js/%s"></script>' % n for n in ["desk.js"] + p["order"] + ["page.js"]))
    (www / "index.html").write_text(page, encoding="utf-8")
