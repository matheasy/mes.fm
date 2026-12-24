"""MES Photo Editor for Mac and Windows = mes.fm/photo (see ../../build-www.py). What the phone app needs too is in tool_apps_src/photo-editor/app_build.py."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "tool_apps_src" / "photo-editor"))
import app_build as B

SLUG = "photo"
START = '<div class="tu pe" id="pe" data-mes-grip="mes-photo:h" data-mes-grip-min="400">'
CUT = B.CUT
VENDOR = ["ag-psd", "ort", "mathjax", "modnet"]
FILES = B.FILES
CSP = {"style-src": "https://fonts.googleapis.com", "font-src": "https://fonts.gstatic.com", "connect-src": "https:"}   # Google Fonts, the two big AI models
HTML = B.html("computer") + [(' data-mes-grip="mes-photo:h" data-mes-grip-min="400"', ""), ("</span> Save project<span","</span> Save<span"), ("or press Ctrl+V. Drop several", "or press <span class=\"pe-pk\">Ctrl+V</span>. Drop several")]
JS = B.js("computer", "Save…") + [
    ("		if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); var at", "		if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) { e.preventDefault(); if (window.MESDesk && MESDesk.photoDrop(e.dataTransfer.files)) return; var at"),
    ("		if (tabDirty(t) && !window.confirm(", "		if (window.MESDesk && !t.goAway) { MESDesk.closeTab(tabDoc(t)); return; }\n		if (tabDirty(t) && !t.goAway && !window.confirm("),
    ('if (dirty.length && !window.confirm(', "if (window.MESDesk) { list.reduce(function (q, t) { return q.then(function (ok) { return ok === false ? false : MESDesk.closeTab(tabDoc(t)); }); }, Promise.resolve(true)); return; }\n		if (dirty.length && !window.confirm("),
    ("Chrome and Edge can list every installed font (the browser asks once)", "List every font installed on this computer"),
    (" (your browser may ask to allow it)", ""), ("(a browser can only check full names)", "(only full names can be checked)"),
]
CSS = """
#pe-menubar,#pe-share,#pe-winbtn,#pe-fsbtn,.pe-vsep--fill,#pe-projst{display:none!important}
#pe.pe-win{z-index:1}
.pe-tools{overflow-x:hidden!important}
#pe ::-webkit-scrollbar{width:9px;height:9px}#pe ::-webkit-scrollbar-thumb{background:#4a4a55;border-radius:6px;border:2px solid transparent;background-clip:padding-box}#pe ::-webkit-scrollbar-track,#pe ::-webkit-scrollbar-corner{background:transparent}
"""


def after(www):
    f = www / "index.html"
    s = f.read_text()
    tag = '<script src="/js/page.js"></script>'
    assert s.count(tag) == 1
    f.write_text(s.replace(tag, '<script>window.MESPhotoAI=%s;</script>\n<script src="/js/photo-ai.js"></script>\n%s' % (json.dumps({"local": B.LOCAL_MODELS}), tag)))
    (www / "models").mkdir(exist_ok=True)
    (www / "vendor" / "modnet.onnx").rename(www / "models" / "modnet.onnx")
