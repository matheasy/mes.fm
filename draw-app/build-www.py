#!/usr/bin/env python3
"""build-www.py -- assemble draw-app/www/ (MES Draw for phones and tablets) from the live page (mes.fm/draw: js/draw.js).
Shared parts: ../office-apps/office_app.py (bars.js + bars.css = the bars of the picture apps); what the desktop app needs too:
../tool_apps_src/draw/app_build.py. phone.js + phone.css = the app's own layout. Then `npx cap sync`."""
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP.parent / "office-apps"))
sys.path.insert(0, str(APP.parent / "tool_apps_src" / "draw"))
import app_build as B
import office_app as O

CFG = dict(key="draw", web="draw", id="fm.mes.draw", name="MES Draw", version="1.0.1", ios_id="6851835165", color="#7048e8", bar="#ffffff", bard="#23262b", more=True,
           private="<b>Your drawings stay on this device.</b> Nothing is uploaded. No account, no ads, no tracking. Only the search for free pictures uses the internet, when you open it.")
CFG["menu"] = """<button type="button" class="r" id="pa-m-new">New drawing</button>
  <button type="button" class="r" id="pa-m-mine">My drawings</button>
  <button type="button" class="r" id="pa-m-tpl">Templates and colouring pages</button>"""


def main():
    www = O.fresh(APP)
    css, tool = O.extract("draw", '<div class="tu dr" id="dr">')
    tool = O.patch(tool, [(p[0], p[1]) for p in B.html("device", "Save / Share…") if len(p) < 3] + [
        ('<div class="dr-bar" id="dr-bar">', O.MENU_BTN + '<div class="dr-bar" id="dr-bar">'), ("Page size, paper and background colour", "Page"),
    ], "draw/index.html")
    js = (O.SITE / "draw" / "js" / "draw.js").read_text(encoding="utf-8")
    js = O.patch(js, B.js("device") + [
        ("	panelInit();\n", ""), ('root.classList.toggle("dr-ph", ph); root.classList.toggle("dr-land", land);', 'root.classList.add("dr-ph");'),
        ("Kept in this browser only. To move a drawing to another computer, use Export → Save as .mesdraw file.", "Kept by the app on this device. To move a drawing to another device, use Save → Drawing file."),
        ("Click to put it in the middle of the page, or drag it onto the page.", "Tap to put it in the middle of the page."), ("Pick a shape, then drag on the page", "Tap a shape, then drag on the page"),
        ("Fill, line width, dashes and colour are in the bar above. Hold <b>Shift</b> while dragging for a perfect square, circle or straight line.", "Fill, line width, dashes and colour are in the row above the tools."),
        ("Draw. Hold Shift for a straight line.", ""), ("Drag to draw. Shift = square / circle, Alt = from the centre", "Drag on the page to draw it"), ("Click or drag a box to select. Drag to move.", "Tap something to select it, or drag a box around it"),
        ("Click something to paint it, or the page to change its colour", "Tap something to paint it, or the page to change its colour"), ("Click the drawing to take a colour", "Tap the drawing to take a colour"),
        ("Type, then click outside or press Ctrl+Enter. Esc cancels.", "Type, then tap outside"), ("Copied: paste it anywhere with Ctrl+V", "Copied"),
    ], "draw.js")
    (www / "js" / "draw.js").write_text(O.words(js), encoding="utf-8")
    O.main_js(www, "key-names.js", "cloud-files.js", "ascii-art.js", "openverse.js")
    ov = www / "js" / "openverse.js"
    ov.write_text(O.patch(ov.read_text(encoding="utf-8"), B.OPENVERSE, "openverse.js"), encoding="utf-8")
    shutil.copy(APP / "phone.js", www / "js" / "phone.js")
    before = ('window.MESDrawMax=16e6;window.__mesCloudLeaving=true;'
              'window.MESAPP={name:"MES Draw",folder:"MES Draw",input:"dr-file",open:function(f){return window.MESDrawPhone.open(f)},back:function(){return window.MESDrawPhone.back()},pencil:function(){window.MESDrawPhone.pencil()}};')
    O.finish(APP, CFG, O.page(CFG, css, tool, O.bars(www, "#dr") + (APP / "phone.css").read_text(encoding="utf-8"), before, ["native.js", "key-names.js", "cloud-files.js", "draw.js", "bars.js", "phone.js"]))


if __name__ == "__main__":
    main()
