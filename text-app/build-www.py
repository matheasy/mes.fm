#!/usr/bin/env python3
"""build-www.py -- assemble text-app/www/ from the live MES Text Viewer (mes.fm/text: js/text.js). Shared parts: ../office-apps/office_app.py.
App-only parts: app.js (new file, recent files, typing kept when the app is closed). Then `npx cap sync`."""
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP.parent / "office-apps"))
import office_app as O

CFG = dict(key="text", web="text", id="fm.mes.text", name="MES Text", version="1.0", ios_id="6851542766", color="#0f766e", bar="#ffffff", bard="#1b1f24",
           private="<b>Your files stay on this device.</b> They are opened, changed and saved here. Nothing is uploaded. No account, no ads, no tracking.")

CSS = """
#tx .tx-read ul{list-style:disc outside;} #tx .tx-read ol{list-style:decimal outside;} #tx .tx-read li{display:list-item;}
#tx{display:flex;flex-direction:column;}
#tx .tx-stage{flex:1 1 0;height:auto !important;min-height:0;border-left:0;border-right:0;border-radius:0;-webkit-overflow-scrolling:touch;}
#tx .tx-top{border-radius:0;border-left:0;border-right:0;flex:none;}
#tx .tx-top .tx-btn,#tx .tx-ib,#tx .tx-seg button{min-height:40px;}
#tx-new,#tx .tx-info:empty,#tx-fill,#tx-fs,#tx-openlink,#tx .tx-drop-ic,#tx .mes-grip{display:none !important;}
#tx .tx-menu{flex:none;max-height:min(60%,26em);overflow:auto;}
#tx .tx-drop{cursor:default;padding:1.2em 1em;}
#tx .tx-name{flex:1 1 100%;order:9;max-width:none;}
#app-recent{margin:1.2em auto 0;width:100%;max-width:40em;box-sizing:border-box;text-align:left;} #app-recent h2{font-size:1.05em;margin:0 0 .4em;font-weight:700;}
#app-recent .ar{display:flex;border-top:1px solid var(--tx-line);} #app-recent .ao{flex:1;min-width:0;text-align:left;background:none;border:0;padding:.7em .2em;font:inherit;color:inherit;}
#app-recent .ao b,#app-recent .ao small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;} #app-recent .ao small{opacity:.75;margin-top:.15em;} #app-recent .ax{flex:none;width:44px;background:none;border:0;color:inherit;opacity:.7;font-size:1em;}
@media (max-width:480px){#tx .tx-top{gap:5px;padding:5px;} #tx .tx-top .tx-btn{padding-left:9px;padding-right:9px;} #tx-read,#tx-findbtn{font-size:0;} #tx-read svg,#tx-findbtn svg{width:19px;height:19px;} #tx .tx-tsz,#tx-linebox{display:none;} #tx.has-doc #tx-openb{display:none;}}
@media (max-height:480px){#tx .tx-name{flex:1 1 auto;order:0;} #tx .tx-top{padding:3px 6px;} #tx .tx-info{display:none;} #tx .tx-top .tx-btn,#tx .tx-ib,#tx .tx-seg button{min-height:36px;}
  html.kb #tx :is(.tx-top,.tx-info){display:none;} html.kb #tx.msv-on .tx-stage>:is(.msv-grip,.msv-b){display:none !important;} html.kb #tx.msv-on .tx-stage>.tx-editor{flex:1 1 auto !important;min-height:0;padding:.5em .8em;}}
html.is-print #tx .tx-stage{height:auto !important;overflow:visible !important;border:0;} html.is-print #tx>:not(.tx-stage),html.is-print .tx-stage>:not(.tx-read):not(.tx-code){display:none !important;}
"""


def main():
    www = O.fresh(APP)
    css, tool = O.extract("text", '<div class="tu tx" id="tx"')
    tool = O.patch(tool, [
        ('<button type="button" class="tx-btn tx-btn--pri" id="tx-open" title="Open a text file (Ctrl+O)">Open</button>',
         O.MENU_BTN + '<button type="button" class="tx-btn" id="app-new">New</button><button type="button" class="tx-btn tx-btn--pri" id="tx-open">Open</button>'),
        ("Drop a text file here", "Open or write a text file"),
        ('<button type="button" class="tx-btn tx-btn--pri tx-big" id="tx-e-open">Choose a file</button>',
         '<button type="button" class="tx-btn tx-btn--pri tx-big" id="tx-e-open">Open a file</button> <button type="button" class="tx-btn tx-big" id="app-new2">New file</button>'),
        ('<form class="tx-linkform"', '<div id="app-recent" hidden><h2>Recent files</h2><div></div></div><form class="tx-linkform" hidden style="display:none"'),
        ('<p class="tx-note" id="tx-linknote">', '<p class="tx-note" id="tx-linknote" hidden>'),
        ('PDFs open in the <a href="https://mes.fm/pdf" target="_blank" rel="noopener">PDF Editor</a>, Word files in the <a href="https://mes.fm/docx" target="_blank" rel="noopener">Word Viewer</a>.',
         "To open a file from another app (Files, Mail...), use <b>Share</b> or <b>Open with</b> there and pick MES Text."),
        ('id="tx-dl" disabled>Download</button>', 'id="tx-dl" disabled>Save or share</button>'),
        ('disabled>Download as .txt</button>', 'disabled>Save as .txt</button>'),
        ('<option value="auto">Follow the site</option>', '<option value="auto">Follow the app</option>'),
    ], "text/index.html")
    js = (O.SITE / "text" / "js" / "text.js").read_text(encoding="utf-8")
    js = O.patch(js, [
        (O.LIBS["marked.js"], "vendor/marked.js"), (O.LIBS["purify.js"], "vendor/purify.js"), (O.LIBS["highlight.js"], "vendor/highlight.js"), (O.LIBS["mathjax.js"], "vendor/mathjax.js"),
        ('"/main_js/site-read-aloud.js?v=1"', '"js/site-read-aloud.js"'),
        # the typing is kept in the list of recent files, so nothing is dropped
        ('function confirmDrop() { syncEdit(); return !D', 'function confirmDrop() { syncEdit(); if (window.MESTextKeep) return window.MESTextKeep(); return !D'),
        # "saved" only once the person really put the file somewhere, not on Cancel
        ('if (!asTxt) { D.dirty = false; $("tx-name").textContent = D.name; }', 'if (!asTxt) { var d0 = D; window.MESAPP.saved = function () { d0.dirty = false; if (d0 === D) $("tx-name").textContent = D.name; }; }'),
        ('kind === "pdf" || kind === "docx") return LO.sendTo(kind, f, { busy: !!D });', 'kind === "pdf" || kind === "docx") return info((f.name || "That file") + " is a " + (kind === "pdf" ? "PDF" : "Word document") + ". MES Text opens text files: .txt, .md, .rtf, .csv, .json, .html, code...", true);'),
        ('k2 === "pdf" || k2 === "docx") return LO.sendTo(k2, f, { busy: !!D });', 'k2 === "pdf" || k2 === "docx") return info((f.name || "That file") + " is a " + (k2 === "pdf" ? "PDF" : "Word document") + ". MES Text opens text files: .txt, .md, .rtf, .csv, .json, .html, code...", true);'),
        ('Open it in Word or Google Docs and save it as .docx (then open it in the Word Viewer).', 'It is not a text file.'),
    ], "text.js")
    (www / "js" / "text.js").write_text(O.words(js), encoding="utf-8")
    O.main_js(www, "link-open.js", "find-bar.js", "split-view.js", "text-size.js", "symbol-picker.js", "site-read-aloud.js")
    O.shutil.copy(APP / "app.js", www / "js" / "app.js")
    O.vendor(www, "marked.js", "purify.js", "highlight.js", "mathjax.js")
    before = 'window.MESAPP={name:"MES Text",folder:"MES Text",input:"tx-file",title:function(){var d=window.MESTextDebug&&MESTextDebug.doc;return d?d.name:"";}};'
    after = 'new MutationObserver(function(){document.getElementById("tx").classList.toggle("has-doc",document.getElementById("tx-empty").hidden);}).observe(document.getElementById("tx-empty"),{attributes:true});'
    O.finish(APP, CFG, O.page(CFG, css, O.words(tool), CSS, before, ["native.js", "link-open.js", "find-bar.js", "split-view.js", "text-size.js", "symbol-picker.js", "text.js", "app.js"], after))


if __name__ == "__main__":
    main()
