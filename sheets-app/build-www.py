#!/usr/bin/env python3
"""build-www.py -- assemble sheets-app/www/ (MES Sheets) from the live MES Spreadsheet Viewer (mes.fm/excel: js/excel.js).
Shared parts: ../office-apps/office_app.py. Then `npx cap sync`."""
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP.parent / "office-apps"))
import office_app as O

CFG = dict(key="sheets", web="excel", id="fm.mes.sheets", name="MES Sheets", version="1.0", ios_id="6851542807", color="#217346", bar="#f3f6f4", bard="#1f2421",
           private="<b>Your spreadsheets stay on this device.</b> They are opened, worked out, changed and saved here. Nothing is uploaded. No account, no ads, no tracking.")

CSS = """
#xl{display:flex;flex-direction:column;}
#xl .xl-app{flex:1 1 0;min-height:0;border:0;border-radius:0;}
#xl .xl-grid{flex:1 1 0;height:auto !important;min-height:0;}
#xl-pv,#xl-theme,#xl-autosave,#xl-keys,#xl .mes-grip,#xl [data-save=link],#xl [data-ca] small:not(.k),#xl .xl-drop-ic{display:none !important;}
#xl .xl-top{flex:none;} #xl .xl-top .xl-dd{margin-left:auto;order:1;}
#xl .xl-drop{cursor:default;}
#xl .xl-scroll{-webkit-overflow-scrolling:touch;overscroll-behavior:none;}
@media (max-width:760px){
  #xl .xl-bar{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;} #xl .xl-bar>*{flex:none;} #xl .xl-bar .xl-grow{display:none;} #xl .xl-bar::-webkit-scrollbar{display:none;}
  #xl :is(.xl-bar,.xl-top) .xl-menu{position:fixed;left:10px !important;right:10px;top:auto !important;bottom:calc(var(--sb) + 10px);width:auto;max-height:70%;overflow:auto;z-index:80;}
  #xl .xl-fname{order:0;flex:1 1 0;min-width:0;} #xl .xl-ftabs{order:5;} #xl .xl-find{flex-basis:auto;}
}
@media (max-height:480px){#xl .xl-bar{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;} #xl .xl-bar>*{flex:none;} #xl .xl-bar .xl-grow{display:none;} #xl .xl-bar::-webkit-scrollbar{display:none;}
  #xl :is(.xl-bar,.xl-top) .xl-menu{position:fixed;left:auto !important;right:10px;top:10px !important;bottom:auto;width:min(420px,90vw);max-height:calc(100% - 20px);overflow:auto;z-index:80;} #xl .xl-find{flex-basis:auto;}
  #xl .xl-top,#xl .xl-bar,#xl .xl-fx{padding-top:2px;padding-bottom:2px;} #xl .xl-btn,#xl .xl-ib{min-height:34px;} #xl .xl-status{display:none;} html.kb #xl :is(.xl-top,.xl-bar,.xl-sheets):not(:focus-within){display:none;}}
html.kb #xl .xl-status{display:none;}
/* typing in a cell: the rows of buttons make room for the cells (not the row that has the cursor, such as the font size box) */
@media (max-width:760px),(orientation:landscape) and (max-height:1100px){html.kb #xl :is(.xl-bar,.xl-sheets):not(:focus-within){display:none;}}
"""

# Save stays in sight at the end of the top row (the tool row scrolls sideways on a phone)
AFTER = """document.querySelector("#xl .xl-top").appendChild(document.getElementById("xl-save").parentNode);"""


def main():
    www = O.fresh(APP)
    css, tool = O.extract("excel", '<div class="tu xl" id="xl"')
    tool = O.patch(tool, [
        ('<button type="button" class="xl-btn xl-btn--primary" id="xl-open"', O.MENU_BTN + '<button type="button" class="xl-btn xl-btn--primary" id="xl-open"'),
        ("Drop a spreadsheet here", "Open or start a spreadsheet"),
        ("You can also paste a file or press Open.", "From another app (Files, Mail...), use <b>Share</b> or <b>Open with</b> and pick MES Sheets."),
    ], "excel/index.html")
    js = (O.SITE / "excel" / "js" / "excel.js").read_text(encoding="utf-8")
    js = O.patch(js, [
        # the keyboard makes the grid smaller: keep the cell being typed in sight
        ('if (window.ResizeObserver) new ResizeObserver(function () { render(); }).observe(grid);', 'if (window.ResizeObserver) new ResizeObserver(function () { if (editing && editing.si === si && !editing.pick) { reveal(editing.dr, editing.c); render(); placeEditor(); } else render(); }).observe(grid);'),
        ("/main_js/sheetjs/0.20.3/xlsx.full.min.js", "vendor/xlsx.full.min.js"),
        ('setTimeout(function () { try { w.focus(); w.print(); } catch (e) {', 'setTimeout(function () { try { if (window.MESAppPrintDoc && window.Capacitor) window.MESAppPrintDoc(w.document, file && file.name); else { w.focus(); w.print(); } } catch (e) {'),
        # "saved" only once the person really put the file somewhere, not on Cancel
        ('if (f === file) { file.saved = true; file.dirty = false; renderName(); }\n				if (bt', 'window.MESAPP.saved = function () { if (f === file) { file.saved = true; file.dirty = false; renderName(); } };\n				if (bt'),
        ('toast("Saved " + b + "." + bt + (res.pw', 'if (res.pw || f.locked || (f.pw && bt === "ods")) toast(b + "." + bt + (res.pw'),
        ('toast("Saved this sheet as ." + kind); return;', 'return;'),
    ], "excel.js")
    (www / "js" / "excel.js").write_text(O.words(js), encoding="utf-8")
    O.shutil.copy(O.SITE / "main_js" / "sheetjs" / "0.20.3" / "xlsx.full.min.js", www / "vendor" / "xlsx.full.min.js")
    before = ('window.MESAPP={name:"MES Sheets",folder:"MES Sheets",input:"xl-input",back:function(){var m=[].filter.call(document.querySelectorAll("#xl .xl-menu"),function(x){return !x.hidden&&x.offsetParent!==null});'
              'if(m.length){document.body.click();document.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));return true}'
              'var o=document.querySelector("#xl .xl-pwbg,#xl [role=dialog]:not([hidden]):not(.xl-menu)");if(o&&o.offsetParent!==null){document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));return true}return false}};')
    O.main_js(www, "symbol-picker.js")
    O.finish(APP, CFG, O.page(CFG, css, O.words(tool), CSS, before, ["native.js", "symbol-picker.js", "excel.js"], AFTER))


if __name__ == "__main__":
    main()
