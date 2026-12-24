"""MES Docx for Mac and Windows = mes.fm/docx (see ../../build-www.py)."""
SLUG = "docx"
START = '<div class="tu dx" id="dx">'
CUT = ['<div class="tu-card tu-card--tint dx-cross">', '<div class="tu-seo">']
VENDOR = ["jszip", "docx-preview", "mammoth", "mathjax"]
LAZY = ["/main_js/site-read-aloud.js"]
HTML = [
    ('<div class="dx-drop-t">Drop Word documents here</div>', '<div class="dx-drop-t">Open a Word document</div>'),
    (".docx files, as many as you like (each opens in its own tab). You can also paste a file or press Open.", "Or drop .docx files anywhere in this window. Each one opens in its own tab."),
    ("Private: the document is read and shown by your own browser. Nothing is uploaded.", "Your documents stay on this computer. Nothing is uploaded."),
    ('data-dl="docx"><b>Word (.docx)</b>', 'data-dl="docx" hidden><b>Word (.docx)</b>'), ('>Download &#9662;</button>', '>Export &#9662;</button>'),
    ("<small>opens the print window: choose &ldquo;Save as PDF&rdquo;</small>", "<small>the pages as you see them</small>"),
    ("(in this browser only)", "(in this app only)"),
]
JS = [
    ("edited, not downloaded yet", "not saved yet"),
    ('app.classList.remove("is-over"); addFiles(', 'app.classList.remove("is-over"); if (window.MESDesk && MESDesk.drop(e.dataTransfer.files)) return; addFiles('),
    ('if (d.dirty && !confirm("Close " + d.name + "? Your edits have not been downloaded.")) return;', 'if (!d.goAway && window.MESDesk) { MESDesk.closeTab(d); return; }'),
    ('app: "docx", folder:', 'autoSwitch: false, app: "docx", folder:'),
    ("Your original file is not changed. ", "Your file is not changed until you save. "),
    ('toast("In the print window, choose \\u201CSave as PDF\\u201D to make a PDF.");', ''),
    ('if (kind === "pdf") { printDoc(); return; }', 'if (kind === "pdf") { MESDesk.run("pdf"); return; }'),
    ('$("dx-print").onclick = printDoc;', '$("dx-print").onclick = function () { MESDesk.run("print"); };'),
    ("This file has edits you did not download yet.", "This document has edits you did not save."),
    ('"/main_js/site-read-aloud.js?v=1"', '"/js/site-read-aloud.js"'),
]
CSS = """
#dx-fill,#dx-fs,#dx-openlink,#dx-linkform,#dx-linknote,#dx-recent,.dx-remember,#dx-why,#dx a[href="#dx-lossy"]{display:none!important}
"""
