"""MES Text for Mac and Windows = mes.fm/text (see ../../build-www.py)."""
SLUG = "text"
START = '<div class="tu tx" id="tx">'
VENDOR = ["marked", "purify", "hljs", "mathjax"]
LAZY = ["/main_js/site-read-aloud.js"]
HTML = [
    ('<div class="tx-drop-t">Drop a text file here</div>', '<div class="tx-drop-t">Open a text file</div>'),
    (".txt, .md, .rtf, .csv, .json, .html, .log, code (.js, .py, .css &hellip;) and more. Read it laid out nicely, or as code with line numbers.",
     "Or drop files anywhere in this window. .txt, .md, .rtf, .csv, .json, .html, .log, code and more: read them laid out nicely, or as code with line numbers."),
    ("Private: the file is read and shown by your own browser. Nothing is uploaded.", "Your files stay on this computer. Nothing is uploaded."),
    ('PDFs open in the <a href="/pdf">PDF Editor</a>, Word files in the <a href="/docx">Word Viewer</a>.', 'PDFs open in <a href="/pdf">MES PDF</a>, Word files in <a href="/docx">MES Docx</a>.'),
    ('>Download</button>', ' hidden>Download</button>'), ('id="tx-dltxt" disabled>Download as .txt<', 'id="tx-dltxt" disabled>Save as plain text<'),
    ('<option value="auto">Follow the site</option>', '<option value="auto">Light or dark, like the app</option>'),
]
JS = [
    ('e.preventDefault(); openFile(e.dataTransfer.files[0]); });', 'e.preventDefault(); if (window.MESDesk && MESDesk.drop(e.dataTransfer.files)) return; openFile(e.dataTransfer.files[0]); });'),
    ('Showing the first \' + MAX.toLocaleString() + \' rows. Open it in <a href="/excel">MES Excel</a>', 'Showing the first \' + MAX.toLocaleString() + \' rows. Open it in <a href="https://mes.fm/excel">MES Sheets</a>'),
    ('"/main_js/site-read-aloud.js?v=1"', '"/js/site-read-aloud.js"'),
]
CSS = """
#tx-fill,#tx-fs,#tx-openlink,#tx-linkform,#tx-linknote,#tx-share,#tx-dl{display:none!important}
#tx.tx-fill{z-index:1}
@media print{#tx.tx-fill{position:static;display:block}#tx.tx-fill .tx-stage{overflow:visible;height:auto}}
"""
