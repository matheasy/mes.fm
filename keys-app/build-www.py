#!/usr/bin/env python3
"""build-www.py -- assemble keys-app/www/ from the live MES Keys (mes.fm/keys: js/keys.js). Shared parts: ../office-apps/office_app.py.
App-only parts: app.js (Face ID / fingerprint, clipboard, saving, printing, open-with) and native/ (KeysPlugin, copied over after the shared
native files). All libraries are bundled, and a policy in the page allows no connection except the check for a newer version on mes.fm.
Run with python3.14 (Pillow), then `npx cap sync`."""
import gzip
import re
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP.parent / "office-apps"))
import office_app as O

CFG = dict(key="keys", web="keys", id="fm.mes.keys", name="MES Keys", version="1.0.1", ios_id="", color="#0b5b2f", bar="#eef4f1", bard="#14181a",
           menu='<button type="button" class="r" id="app-off">Use it without internet</button>',
           private="<b>Your keys stay on this device, locked.</b> Nothing is uploaded. No account, no ads, no tracking. No outside security company has checked this app yet.")

CSP = ("default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; "
       "font-src 'self' data:; frame-src blob:; connect-src 'self' data: blob: https://mes.fm/apps/latest.json https://itunes.apple.com; base-uri 'none'; form-action 'none'")

CSS = """
/* the vault scrolls inside; "contain" makes the dialogs, which are position:fixed, fill the part under the title and above the keyboard */
#kv.kv{overflow:hidden;contain:layout;border:0;border-radius:0;display:flex;flex-direction:column;}
#kv .kv-app{flex:1 1 0;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;border:0;border-radius:0;}
#kv #kv-bio:not([hidden]){margin-top:.6em;} #kv .kv-modal{padding:10px;} #kv.kv .kv-toast{bottom:16px;} #kv.kv .kv-clip{bottom:10px;right:10px;}
#kv .mes-grip,#kv [data-pv],#kv .pv-bar{display:none !important;}
#app-top{flex:none;display:flex;align-items:center;gap:.6em;padding:6px 10px;color:#17231f;font-weight:700;font-size:1.05em;} body.dark-mode #app-top{color:#e6ecea;}
#app-top img{width:30px;height:30px;border-radius:7px;} #app-top b{flex:1;}
@media (max-height:480px){#app-top{padding:2px 10px;} #app-top img{width:24px;height:24px;}}
"""


def main():
    www = O.fresh(APP)
    css, tool = O.extract("keys", '<div class="tu kv" data-page-modes="3" id="kv" data-mes-panel>')
    tool = re.sub(r'\s*<div class="mes-deskcard".*?</div>', "", tool, count=1, flags=re.S)  # the computer programs' download card
    js = (O.SITE / "keys" / "js" / "keys.js").read_text(encoding="utf-8")
    js = O.patch(js, [
        ('gzip: true', 'gzip: false'),
        ('"/keys/js/reader-html.js?v=5"', '"js/reader-html.js"'),
        ('href="/privacy-policy#keys"', 'href="https://mes.fm/privacy-policy#keys"'),
        ('Vaults in this browser', 'Vaults in this app'), ('USB, paper, this browser, cloud', 'USB, paper, this phone, cloud'), ('"In this browser"', '"In this app"'),
        ('could not be stored in this browser', 'could not be stored in this app'), ('This browser has a <b>newer</b>', 'This app has a <b>newer</b>'), ('replaces the newer copy in this browser.', 'replaces the newer copy in this app.'),
        ("no backup outside this browser yet. If the browser's data is cleared,", "no backup outside this phone yet. If the phone is lost or the app is deleted,"),
        (', and the browser has promised not to throw it away', ''), ("This browser can't store it (a private window?).", "The phone did not let the app store it."), ("This browser can\\'t show", "The app can\\'t show"),
        ('Lock when I leave the page for more than 20 seconds (another tab, another app)', 'Lock when I leave the app for more than 20 seconds'), ('Locked, because you left the page.', 'Locked, because you left the app.'),
        ('"/main_js/photo-prep.js?v=3"', '"js/photo-prep.js"'),
    ], "keys.js")
    (www / "js" / "keys.js").write_text(js, encoding="utf-8")
    shutil.copy(O.SITE / "keys" / "js" / "reader-html.js", www / "js" / "reader-html.js")
    O.main_js(www, "photo-prep.js", "select-search.js")
    for f in (O.SITE / "keys" / "js" / "vendor").iterdir():
        if f.suffix == ".gz":  # Android's packaging unpacks .gz files and renames them: unpack it here, on both phones
            (www / "vendor" / f.stem).write_bytes(gzip.decompress(f.read_bytes()))
        else:
            shutil.copy(f, www / "vendor" / f.name)
    shutil.copy(APP / "app.js", www / "js" / "app.js")
    top = '<div id="app-top"><img src="img/logo.png" alt=""><b>MES Keys</b>%s</div>' % O.MENU_BTN
    before = 'window.MESAPP={name:"MES Keys",folder:"MES Keys",noHold:true,shareCounts:true};window.KV_VENDOR="vendor/";'
    after = 'document.getElementById("app-off").addEventListener("click",function(){window.KVAct("offline")});'
    html = O.page(CFG, css, top + O.words(tool), CSS, before, ["native.js", "app.js", "../vendor/argon2.js", "select-search.js", "keys.js"], after)
    html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="%s">' % CSP, 1).replace('src="js/../vendor/', 'src="vendor/').replace("privacy-policy#keys-app", "privacy-policy#keys").replace("<html lang", "<html data-secure-page lang", 1)
    O.finish(APP, CFG, html)
    java = APP / "android/app/src/main/java/fm/mes/keys"
    for f in (APP / "native").iterdir():
        shutil.copy(f, (java if f.suffix == ".java" else APP / "ios/App/App") / f.name)


if __name__ == "__main__":
    main()
