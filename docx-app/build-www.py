#!/usr/bin/env python3
"""build-www.py -- assemble docx-app/www/ (MES Docx) from the live MES Word Viewer (mes.fm/docx: js/docx.js).
Shared parts: ../office-apps/office_app.py. Then `npx cap sync`."""
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP.parent / "office-apps"))
import office_app as O

CFG = dict(key="docx", web="docx", id="fm.mes.docx", name="MES Docx", version="1.0", ios_id="6851543192", color="#2b579a", bar="#f3f5f9", bard="#1f232a",
           private="<b>Your documents stay on this device.</b> They are opened, changed and saved here. Nothing is uploaded. No account, no ads, no tracking. "
                   "Editing keeps the words, headings, lists, links, tables, pictures and equations; a complicated page design is simplified in the edited copy, and your original file is never changed.")

CSS = """
#dx{display:flex;flex-direction:column;}
#dx .dx-app{flex:1 1 0;min-height:0;border:0;border-radius:0;}
#dx .dx-main{flex:1 1 0;height:auto !important;min-height:0;}
#dx-fill,#dx-fs,#dx-openlink,#dx .dx-drop-ic,#dx .mes-grip,#dx .dx-linkform,#dx .dx-linknote{display:none !important;}
#dx .dx-top{flex:none;flex-wrap:nowrap;} #dx .dx-top>*{flex:none;} #dx .dx-top .dx-tabs{flex:1 1 0;min-width:0;overflow-x:auto;scrollbar-width:none;flex-wrap:nowrap;} #dx .dx-top .dx-tabs>*{flex:none;}
#dx .dx-view{-webkit-overflow-scrolling:touch;}
#dx .dx-recent .dx-link{flex:none;border:0;background:none;padding:8px 4px;color:var(--dx-acc);white-space:nowrap;} #dx .dx-recent-s{display:none;} #dx .dx-recent-h{flex-wrap:nowrap;}
#dx .dx-drop{cursor:default;} #dx-phone[hidden]{display:none !important;}
#dx .dx-status{flex:none;}
@media (max-width:760px),(max-height:480px){
  #dx .dx-bar{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;} #dx .dx-bar>*{flex:none;} #dx .dx-grow{display:none;}
  #dx .dx-edbar{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;} #dx .dx-edbar>*{flex:none;}
  #dx .dx-bar::-webkit-scrollbar,#dx .dx-edbar::-webkit-scrollbar{display:none;}
  #dx .dx-dlwrap{position:static;} #dx .dx-menu{position:fixed;left:10px;right:10px;top:auto;bottom:calc(var(--sb) + 10px);width:auto;z-index:60;}
  #dx .dx-edwrap{padding:8px;} #dx .dx-ed{width:auto !important;max-width:none !important;min-width:0 !important;zoom:1 !important;padding:18px 16px !important;min-height:60vh !important;} html.is-ios #dx .dx-ed{font-size:calc(17px*var(--dx-tfz,1));}
  #dx.is-edit :is(#dx-zout,#dx-zoom,#dx-zin,#dx-fit,#dx-pagebox){display:none;}
  #dx-read{font-size:0;} #dx-read svg{width:19px;height:19px;}
}
@media (max-height:480px){#dx .dx-status{display:none;} #dx .dx-top,#dx .dx-bar,#dx .dx-edbar{padding-top:3px;padding-bottom:3px;} #dx .dx-btn,#dx .dx-ib,#dx .dx-zoom,#dx .dx-segb,#dx .dx-eb,#dx .dx-esel{min-height:34px;}
  #dx.is-edit #dx-note:not(.is-err){display:none;}
  html.kb #dx.is-edit :is(.dx-top,.dx-bar,.dx-edbar):not(:focus-within){display:none;} html.kb #dx .dx-edwrap{padding:0;} html.kb #dx .dx-ed{padding:8px 14px !important;}}
/* typing: only the file row and the formatting row stay, the rest is for the text (a row with the cursor in it stays too, such as Find) */
@media (max-width:760px),(max-height:480px),(orientation:landscape) and (max-height:1100px){html.kb #dx.is-edit :is(.dx-bar,.dx-status,#dx-note:not(.is-err)):not(:focus-within){display:none;}}
"""

# Save stays in sight at the end of the top row (the tool row scrolls sideways on a phone)
AFTER = """(function(){var $=function(i){return document.getElementById(i)};document.querySelector("#dx .dx-top").appendChild($("dx-dl").parentNode);
var b=document.createElement("button");b.type="button";b.id="dx-phone";b.className="dx-btn";b.hidden=true;b.title="Phone view fits the text to the screen, Page view shows the page as it prints";b.onclick=function(){MESDocxPhone()};document.querySelector("#dx .dx-bar").insertBefore(b,$("dx-zout"));
new MutationObserver(function(){$("dx").classList.toggle("is-edit",!$("dx-edbar").hidden)}).observe($("dx-edbar"),{attributes:true,attributeFilter:["hidden"]});})();"""


def main():
    www = O.fresh(APP)
    css, tool = O.extract("docx", '<div class="tu dx" id="dx"')
    tool = O.patch(tool, [
        ('<button type="button" class="dx-btn dx-btn--primary" id="dx-open"', O.MENU_BTN + '<button type="button" class="dx-btn dx-btn--primary" id="dx-open"'),
        ("Drop Word documents here", "Open a Word document"),
        (".docx files, as many as you like (each opens in its own tab). You can also paste a file or press Open.",
         ".docx files, several at once if you like: each gets its own tab. From another app (Files, Mail...), use <b>Share</b> or <b>Open with</b> and pick MES Docx."),
        ("Print / PDF</button>", "Print / PDF</button>"),
        ("Download &#9662;</button>", "Save &#9662;</button>"),
    ], "docx/index.html")
    js = (O.SITE / "docx" / "js" / "docx.js").read_text(encoding="utf-8")
    js = O.patch(js, [
        (O.LIBS["mathjax.js"], "vendor/mathjax.js"), (O.LIBS["mammoth.js"], "vendor/mammoth.js"), (O.LIBS["jszip.js"], "vendor/jszip.js"), (O.LIBS["docx-preview.js"], "vendor/docx-preview.js"),
        ('"/main_js/site-read-aloud.js?v=1"', '"js/site-read-aloud.js"'),
        ('try { w.focus(); w.print(); } catch (e) { fail(e); }', 'try { if (window.MESAppPrintDoc && window.Capacitor) window.MESAppPrintDoc(w.document, d.name); else { w.focus(); w.print(); } } catch (e) { fail(e); }'),
        (' toast("Saved " + base + ".docx to your downloads");', ''),
        # "saved" only once the person really put the file somewhere (Cancel in the sheet used to drop the kept edits)
        ('+ ".docx"); d.dirty = false; renderTabs(); status(); recentClearDraft(d); }).catch(fail);', '+ ".docx"); window.MESAPP.saved = function () { d.dirty = false; renderTabs(); status(); recentClearDraft(d); }; }).catch(fail);'),
        # Phone view: the page's text rewrapped to the screen's width (Page view = the page as printed, shrunk to fit)
        ('"a[href]{cursor:pointer}";', '":host(.is-phone) [data-dxw]{padding:8px!important}:host(.is-phone) [data-dxw]>section{width:auto!important;min-width:0!important;max-width:none!important;min-height:0!important;padding:16px 14px!important;margin-bottom:8px!important;overflow-wrap:break-word}" + ":host(.is-phone) section table{display:block;width:auto!important;max-width:100%;overflow-x:auto}:host(.is-phone) section img{max-width:100%!important;height:auto!important}" + "a[href]{cursor:pointer}";'),
        ('function zoomOf(d) { return ', 'function phoneOn(d) { return !!d && d.mode !== "edit" && innerWidth <= 760 && S.phone !== 0; } window.MESDocxPhone = function () { S.phone = S.phone === 0 ? 1 : 0; save(); applyZoom(); };\n\tfunction zoomOf(d) { if (phoneOn(d)) return d.pz || 1.1; return '),
        ('$("dx-zoom").textContent = Math.round', 'var pb = $("dx-phone"), ph = phoneOn(cur); if (pb) { pb.hidden = innerWidth > 760 || cur.mode === "edit"; pb.setAttribute("aria-pressed", String(ph)); pb.textContent = ph ? "Phone view" : "Page view"; } if (cur.host) cur.host.classList.toggle("is-phone", ph);\n\t\t$("dx-zoom").textContent = Math.round'),
        ('function setZoom(z) { if (!cur) return; ', 'function setZoom(z) { if (!cur) return; if (phoneOn(cur)) { cur.pz = z ? Math.max(0.6, Math.min(3, z)) : 0; applyZoom(); return; } '),
        ("a simplified copy of the document. Words, headings, bold / italic / underline, lists, links, tables and pictures are kept; page design (fonts, colours, spacing, page breaks, columns, text boxes, headers, footers, comments, tracked changes) is simplified. Your original file is not changed. <a href=\\\"#dx-lossy\\\" id=\\\"dx-why\\\">Details</a>",
         "words, lists, tables and pictures are kept, page design is simplified. Your original file is not changed."),
        ("edited, not downloaded yet", "edited, not saved to a file yet"),
        ("This file has edits you did not download yet.", "This file has edits that are not saved to a file yet."),
        ('LK.sendTo(k, f, { busy: !!cur }); return false;', 'note(esc(f.name) + " is a " + (k === "pdf" ? "PDF" : "text file") + ". MES Docx opens Word documents (.docx).", true); return false;'),
    ], "docx.js")
    (www / "js" / "docx.js").write_text(O.words(js), encoding="utf-8")
    O.main_js(www, "link-open.js", "find-bar.js", "omml.js", "text-size.js", "symbol-picker.js", "site-read-aloud.js")
    O.vendor(www, "mathjax.js", "mammoth.js", "jszip.js", "docx-preview.js")
    before = ('window.MESAPP={name:"MES Docx",folder:"MES Docx",input:"dx-input",back:function(){var $=function(i){return document.getElementById(i)};'
              'if(!$("dx-menu").hidden){$("dx-dl").click();return true}var q=document.querySelector(".dx-eqdlg");if(q){q.remove();return true}'
              'if(innerWidth<=760&&$("dx-side").getAttribute("aria-pressed")==="true"){$("dx-side").click();return true}'
              'var c=MESDocxApp.current();if(c&&c.mode==="edit"){MESDocxApp.setMode(c,"view");return true}return false}};')
    O.finish(APP, CFG, O.page(CFG, css, O.words(tool), CSS, before, ["native.js", "link-open.js", "find-bar.js", "omml.js", "text-size.js", "symbol-picker.js", "docx.js"], AFTER))


if __name__ == "__main__":
    main()
