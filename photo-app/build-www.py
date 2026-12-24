#!/usr/bin/env python3
"""build-www.py -- assemble photo-app/www/ (MES Photo Editor for phones and tablets) from the live editor (mes.fm/photo: js/photo.js).
Shared parts: ../office-apps/office_app.py; what the desktop app needs too: ../tool_apps_src/photo-editor/app_build.py. phone.js + phone.css = the
app's own layout (one bar on top, tools below, panels as overlays). Then `npx cap sync`."""
import json
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP.parent / "office-apps"))
sys.path.insert(0, str(APP.parent / "tool_apps_src" / "photo-editor"))
import app_build as B
import office_app as O

CFG = dict(key="photo", web="photo", id="fm.mes.photo", name="MES Photo Editor", version="1.0", ios_id="6851834817", color="#6d3be0", bar="#1d1d23", bard="#1d1d23", more=True,
           private="<b>Your pictures stay on this device.</b> They are opened, changed and saved here. Nothing is uploaded. No account, no ads, no tracking.")
CFG["menu"] = """<button type="button" class="r" id="pa-m-home">My projects</button>
  <button type="button" class="r" id="pa-m-close">Close this picture</button>
  <button type="button" class="r" id="pa-m-keys">Tips for labels and arrows</button>"""
O.LIBS.update({"ag-psd.js": B.PSD, "modnet.onnx": B.MODNET.replace("/main/", "/%s/" % B.MODNET_REV), **{n: B.ORT + n for n in ("ort.all.min.js", "ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm")}})

EMPTY = ('<div class="pe-empty-s">Layers, selections, text labels, arrows, blur / hide text or faces (▦ Blur / hide button), PSD and GIMP files. Everything stays on this device.</div>', '')


def main():
    www = O.fresh(APP)
    css, tool = O.extract("photo", '<div class="tu pe" id="pe"')
    tool = O.patch(tool, [(a, b) for a, b, *n in B.html("device") if not n] + [
        EMPTY, ('<div class="pe-menubar" id="pe-menubar"', O.MENU_BTN + '<div class="pe-menubar" id="pe-menubar"'), (' data-mes-grip="mes-photo:h" data-mes-grip-min="400"', ""),
        ('<button type="button" class="pe-btn pe-btn--primary" id="pe-e-open">Open image(s)</button> <button type="button" class="pe-btn" id="pe-e-new">New image</button> <button type="button" class="pe-btn" id="pe-e-paste">Paste</button>',
         '<button type="button" class="pe-btn pe-btn--primary" id="pa-photo">Open a photo</button> <button type="button" class="pe-btn" id="pa-cam">Take a photo</button> <button type="button" class="pe-btn" id="pe-e-open">Files</button> <button type="button" class="pe-btn" id="pe-e-new">New picture</button> <button type="button" class="pe-btn" id="pe-e-paste">Paste</button>'),
        ("…or drop pictures or a project (.mesproj / .zip) here, or press Ctrl+V. Drop several pictures to combine them as layers.", "Files also opens PSD, GIMP and project files. Pick several photos to combine them as layers."),
    ], "photo/index.html")
    js = (O.SITE / "photo" / "js" / "photo.js").read_text(encoding="utf-8")
    js = O.patch(js, [(p[0], p[1]) for p in B.js("device", "Save / Share…") if len(p) < 3 or p[2] != "?"] + [
        ('var OPEN_ACCEPT = "image/*,.psd,.xcf,.mesproj,.zip"', 'var OPEN_ACCEPT = "*/*"'), ('pickFiles("image/*,.xcf", true', 'pickFiles("image/*", true'),
        ("Use Ctrl+V to paste an image", "There is no picture to paste"), ("MAX_RECENT = 8, BUDGET = 500e6", "MAX_RECENT = 24, BUDGET = 1500e6"),
        ("It has changes that are not saved in a project file. The last autosave stays in File → Open recent.", "It stays under My projects."),
        ("changes that are not saved in a project file. Close them anyway? (Their last autosave stays in File → Open recent.)", "new changes. Close them? They stay under My projects."),
    ], "photo.js")
    (www / "js" / "photo.js").write_text(O.words(js).replace("this computer", "this device").replace("your computer", "this device"), encoding="utf-8")
    O.main_js(www, "key-names.js", "cloud-files.js", "vfx.js")
    O.vendor(www, "ag-psd.js", "mathjax.js", "modnet.onnx", "ort.all.min.js", "ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm")
    for d in ("ort", "mathjax"):
        (www / "vendor" / d).mkdir()
    for f in list((www / "vendor").glob("ort*.*")):
        f.rename(www / "vendor" / "ort" / f.name)
    (www / "vendor" / "mathjax.js").rename(www / "vendor" / "mathjax" / "tex-svg.js")
    (www / "models").mkdir()
    (www / "vendor" / "modnet.onnx").rename(www / "models" / "modnet.onnx")
    for src, dst in B.FILES:
        shutil.copy(O.SITE / src, www / dst)
    shutil.copy(APP / "phone.js", www / "js" / "phone.js")
    before = ("window.MESPhotoAI=%s;window.__mesCloudLeaving=true;"
              'window.MESAPP={dark:true,name:"MES Photo Editor",folder:"MES Photo Editor",input:"pe-file",open:function(f){return window.MESPhotoApp.open(f)},back:function(){return window.MESPhotoApp.back()},pencil:function(){window.MESPhotoApp.pencil()}};') % json.dumps({"local": B.LOCAL_MODELS})
    O.finish(APP, CFG, O.page(CFG, css, tool, O.bars(www, "#pe") + (APP / "phone.css").read_text(encoding="utf-8"), before, ["native.js", "key-names.js", "cloud-files.js", "vfx.js", "photo.js", "photo-ai.js", "bars.js", "phone.js"]))


if __name__ == "__main__":
    main()
