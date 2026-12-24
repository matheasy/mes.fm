"""MES Sheets for Mac and Windows = mes.fm/excel (see ../../build-www.py)."""
SLUG = "excel"
START = '<div class="tu xl" id="xl">'
CUT = ['<div class="tu-card tu-card--tint xl-cross">', '<div class="tu-seo">']
DROP = ["/main_js/panel-view.js", "/main_js/height-grip.js"]
FILES = [("main_js/sheetjs/0.20.3/xlsx.full.min.js", "vendor/xlsx.full.min.js")]
HTML = [
    ('<div class="xl-app" id="xl-app">', '<div class="xl-app mes-pfill" id="xl-app">'),
    ('<div class="xl-drop-t">Drop a spreadsheet here</div>', '<div class="xl-drop-t">Open a spreadsheet</div>'),
    (".xlsx, .xlsm, .xls, .ods, .csv or .tsv. You can also paste a file or press Open.", "Or drop files anywhere in this window: .xlsx, .xlsm, .xls, .ods, .csv or .tsv. Each one opens in its own tab."),
    ("Private: the file is read and shown by your own browser. Nothing is uploaded.", "Your files stay on this computer. Nothing is uploaded."),
    ("<b>&#128190; Save to a file and keep it saved</b><small>pick a folder (OneDrive, Dropbox, iCloud...): changes are saved there by themselves</small>", "<b>Save as&hellip;</b><small>under another name or in another folder</small>"),
    ("earlier saved versions: look at one or go back to it", "earlier versions saved on this computer: look at one or go back to it"),
]
JS = [
    ('"/main_js/sheetjs/0.20.3/xlsx.full.min.js"', '"/vendor/xlsx.full.min.js"'),
    ("remember: true, zoom", "remember: false, zoom"),
    ('app.classList.remove("is-over"); openFiles(', 'app.classList.remove("is-over"); if (window.MESDesk && MESDesk.drop(e.dataTransfer.files)) return; openFiles('),
    ('if (f && f.dirty && !f.autosaved && !f.saved && !confirm("“" + f.name + "” has changes that are not saved yet. Close it anyway?")) return;', 'if (f && !f.goAway && window.MESDesk) { MESDesk.closeTab(f); return; }'),
    (' <a href="/pdf">Open it in the PDF Editor</a>.', " MES PDF opens it."), (' <a href="/docx">Open it in the Word Viewer</a>.', " MES Docx opens it."),
    ('$("xl-print").onclick = printSheet;', '$("xl-print").onclick = function () { MESDesk.run("print"); };'),
    ('if (sv === "hist") verOpen(); else if (sv === "link") linkToFile();', 'if (sv === "hist") verOpen(); else if (sv === "link") MESDesk.saveAs();'),
    ("Your edits are safe in this browser. ", "Your edits are still open here. "),
    ("The file is unlocked here in your browser: ", "The file is unlocked here: "),
    ('"AutoSave: pick a file (OneDrive, Dropbox, iCloud folder...) and every change is saved there by itself, like Excel."', '"AutoSave: pick a file and every change is saved there by itself, like Excel."'),
    ("which this page can't calculate", "which MES Sheets can't calculate"),
]
CSS = """
#xl .xl-app{position:fixed;inset:0;border-radius:0}
#xl-theme,#xl-pv,#xl-recent,.xl-remember,#xl .xl-ftab-ln{display:none!important}
#xl-print{white-space:nowrap}
"""
