"""MES Draw for Mac and Windows = mes.fm/draw (see ../../build-www.py). What the phone app needs too is in tool_apps_src/draw/app_build.py."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "tool_apps_src" / "draw"))
sys.modules.pop("app_build", None)   # the photo editor has a file of the same name
import app_build as B

SLUG = "draw"
START = '<div class="tu dr" id="dr">'
CUT = ['<div class="tu-seo">']
DROP = ["/main_js/panel-view.js"]
LAZY = ["/main_js/ascii-art.js", "/main_js/openverse.js"]
CSP = {"connect-src": "https:"}   # Free pictures (openverse.org)
SHARED = {"openverse.js": B.OPENVERSE}
HTML = B.html("computer", "Save…") + [
    ('<div class="dr-view" id="dr-view">', '<div class="dr-view mes-pfill" id="dr-view">'),
    ('data-t="mine" aria-selected="false" tabindex="-1">My drawings<', 'data-t="mine" aria-selected="false" tabindex="-1">Not saved<'),
]
JS = B.js("computer") + [
    ("	panelInit();\n", ""), ("S.last && !window.MESDrawFresh", "false"), ("Started “\" + t.name + \"”. Your last drawing is in My drawings.", "Started “\" + t.name + \"”"),
    ("A template starts a new drawing; the one you were working on stays in My drawings.", "A template starts a new drawing in this window."),
    ("No drawings yet.", "Nothing here. Drawings with changes that are not in a file yet are kept here too, in case the computer stops."),
    ("Kept on this computer only. To move", "To move", "?"),
    ("Kept in this browser only. To move a drawing to another computer, use Export → Save as .mesdraw file.", "Open one and press Save to keep it as a file."),
]
CSS = """
#dr .dr-view.mes-pfill{position:fixed;inset:0;border:0;border-radius:0;z-index:1}
#dr .dr-keys,#dr [data-mes-kntick],#dr-xphoto,#dr-xsave,#dr-xopen,#dr-name{display:none!important}
#dr .dr-bar .dr-grp{flex-wrap:nowrap}
"""
