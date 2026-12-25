"""MES Converter for Mac and Windows = converter-app/ (put together by its compose.py) + page.js, which gives it the folder for results."""
import json
import shutil
import sys

CSS = "\n.cv-out{display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--line);padding-top:12px}.cv-out span{overflow-wrap:anywhere}"


def make(www, cfg, B):
    sys.path.insert(0, str(B.HERE.parent / "converter-app"))
    import compose
    compose.pieces(www)
    p = compose.parts("computer", '<a href="https://mes.fm/all" title="More MES apps">More apps</a>', "Drop anything here")
    here = B.HERE / "apps/converter"
    shutil.copy(B.HERE / "src" / "desk.js", www / "js" / "desk.js")
    for f in ("page.js", "app.json", "icon.png"):
        shutil.copy(here / f, www / ("js/page.js" if f == "page.js" else f))
    shutil.copy(here / "icon.png", www / "logo.png")
    public = {k: cfg.get(k) for k in ("id", "name", "docs", "types", "anyFile", "bigFiles")}
    page = ('<!DOCTYPE html>\n<html lang="en" class="mes-desk"><head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            '<meta http-equiv="Content-Security-Policy" content="%s">\n<title>%s</title>\n<style>%s</style>\n</head>\n<body>\n%s\n<script>window.MESDeskApp=%s;</script>\n<script src="/js/desk.js"></script>\n%s\n</body></html>\n') % (
        "; ".join("%s %s" % kv for kv in B.CSP.items()), cfg["name"], B.BASE_CSS + p["css"] + CSS, p["html"], json.dumps(public), p["tail"].replace('<script src="/app.js"></script>', '<script src="/app.js"></script>\n<script src="/js/page.js"></script>'))
    (www / "index.html").write_text(page, encoding="utf-8")
