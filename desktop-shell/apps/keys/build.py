"""MES Keys for Mac and Windows = mes.fm/keys (see ../../build-www.py). desk-keys.js joins the page to src/vault.js; it must run before the page's script."""
import re
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
KEYS = HERE.parents[2] / "mes.fm" / "keys"
SLUG = "keys"
START = '<div class="tu kv" data-page-modes="3" id="kv" data-mes-panel>'
CUT = ['<div class="tu-seo">']
FIRST = ["desk-keys.js"]
AUTOSAVE = True   # 1.0.0 was built without it: a vault linked to a file was only saved there on "Save now"
LAZY = ["/main_js/photo-prep.js"]
DROP = ["/main_js/desktop-card.js", "/main_js/app-links.js", "/main_js/hub-theatre.js", "/main_js/lazysizes.min.js", "/main_js/jquery-1.11.3.min.js"] + ["/keys/js/" + f.name for f in (KEYS / "js").glob("shell-*.js")]
JS = [
    ('"/keys/js/reader-html.js?v=4"', '"/js/reader-html.js"'), ('"/main_js/photo-prep.js?v=3"', '"/js/photo-prep.js"'),
    ("Vaults in this browser", "Vaults in this program"), ("USB, paper, this browser, cloud", "USB, paper, this computer"), ('"In this browser"', '"In this program"'),
    ("could not be stored in this browser", "could not be stored in this program"), ("This browser has a <b>newer</b>", "This program has a <b>newer</b>"), ("replaces the newer copy in this browser.", "replaces the newer copy in this program."),
    ("no backup outside this browser yet. If the browser's data is cleared,", "no backup outside this program yet. If this computer breaks,"),
    ("It is gone when the browser's data is cleared, so never let it be the only copy.", "It is gone when this computer breaks, so never let it be the only copy."), (", and the browser has promised not to throw it away", ""),
    ("This browser can't store it (a private window?).", "The program could not store it."), ("This browser can\\'t show", "The program can\\'t show"),
    ("Lock when I leave the page for more than 20 seconds (another tab, another app)", "Lock when the window is hidden for more than 20 seconds", "*"), ("Locked, because you left the page.", "Locked, because the window was hidden."),
    ('(X.noFs ? "app" : "browser")', '"program"', "*"), ('(X.noFs ? "phone" : "browser")', '"program"', "*"),
]
CSS = """
html,body{overflow:hidden}
#kv.kv{position:fixed;inset:0;margin:0;max-width:none;width:auto;height:auto;display:flex;flex-direction:column;border:0;border-radius:0}
#kv .kv-app{flex:1 1 0;min-height:0;overflow:auto;border:0;border-radius:0;padding:1.2em max(1.2em,calc((100vw - 1900px) / 2)) 2em}
#kv .mes-grip,#kv [data-pv],#kv .pv-bar{display:none!important}
#kv #kv-bio:not([hidden]){margin-top:.6em}
@media print{html,body,#kv.kv{position:static!important;overflow:visible!important;display:block!important}}
"""


def after(www):
    shutil.copy(KEYS / "js" / "reader-html.js", www / "js" / "reader-html.js")
    (www / "vendor" / "keys").mkdir()
    for f in (KEYS / "js" / "vendor").iterdir():
        shutil.copy(f, www / "vendor" / "keys" / f.name)
    shutil.copy(HERE / "desk-keys.js", www / "js" / "desk-keys.js")
    p = www / "index.html"
    s = p.read_text(encoding="utf-8")
    s, n = re.subn(r"img-src 'self' blob: data: https:", "img-src 'self' blob: data:", s)   # nothing at all from other places
    assert n == 1
    p.write_text(s, encoding="utf-8")
