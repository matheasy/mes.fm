#!/usr/bin/env python3.14
"""build-www.py -- assemble converter-app/www/ (compose.py: the converter) for iPhone, iPad and Android. Shared parts: ../office-apps/office_app.py. ./sync.sh runs it. Never edit www/."""
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path[:0] = [str(APP), str(APP.parent / "office-apps")]
import compose
import office_app as O

CFG = dict(key="converter", web="tools", id="fm.mes.converter", name="MES Converter", version="1.0", ios_id="6851990039", color="#0b6e66", bar="#ffffff", bard="#1c2322",
           menu='<button type="button" class="r" onclick="MESConvert.licences()">Licences</button>', private="<b>Your files stay on this device.</b> Nothing is uploaded. No account, no ads, no tracking.")
CSS = """
#app-main>.cv{position:relative;inset:auto;flex:1 1 0;min-height:0;width:100%}
.cv-dlg{padding:calc(var(--st) + 10px) calc(var(--sr) + 10px) calc(var(--sb) + 10px) calc(var(--sl) + 10px)}.cv-toast{bottom:calc(var(--sb) + 104px);z-index:2147483640}
#menu-btn{background:none;margin-right:-6px}#menu-btn svg{stroke:var(--ink)}.cv-over{display:none!important}
.cv,.cv-dlg{-webkit-user-select:none;user-select:none}.cv-dbody pre{-webkit-user-select:text;user-select:text}
"""
SHOULD = 'fetch(C.convertFileSrc(x.path)).then(function (res) { return res.blob(); }).then(function (b) { return new File([b], x.name || "file", { type: mimeOf(x.name, b.type) }); })'


def main():
    www = O.fresh(APP)
    compose.pieces(www)
    n = www / "js" / "native.js"
    s = n.read_text(encoding="utf-8")
    assert s.count(SHOULD) == 1
    n.write_text(s.replace(SHOULD, 'MESConvHost.fromPath(x.path, x.name || "file", mimeOf(x.name, ""))'), encoding="utf-8")
    shutil.copy(APP / "phone.js", www / "js" / "phone.js")
    if not (www / "logo.png").exists():
        shutil.copy(www / "img" / "logo.png", www / "logo.png")
    p = compose.parts("device", O.MENU_BTN, "Choose anything to convert")
    page = O.page(CFG, "", p["html"], p["css"] + CSS, 'window.MESAPP={name:"MES Converter",folder:"MES Converter",noHold:true};', ["native.js", "phone.js"])
    page = page.replace("<script></script>\n</body>", p["tail"] + "\n</body>")
    assert "/media.mjs" in page
    O.finish(APP, CFG, page)
    ios, java = APP / "ios/App/App", APP / "android/app/src/main/java/fm/mes/converter"
    for f in (APP / "native").iterdir():      # this app's own native files, over the shared ones
        shutil.copy(f, (ios if f.suffix == ".swift" else java) / f.name)


if __name__ == "__main__":
    main()
