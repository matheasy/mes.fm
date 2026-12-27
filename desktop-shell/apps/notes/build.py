"""MES Notes for Mac and Windows = mes.fm/notes (see ../../build-www.py)."""
SLUG = "notes"
START = '<div class="tu nt" id="nt" data-mes-grip="mes-notes:h" data-mes-grip-min="420">'
VENDOR = ["tess", "mathjax", "pdfjs", "mammoth"]
LAZY = ["/main_js/photo-prep.js"]
DROP = ["/main_js/panel-view.js", "/main_js/height-grip.js"]
AUTOSAVE = True
HTML = [
    ('Your keys here (F4 = pause, F3 = new section) work in every tab with the tiny <a href="/record/mes-recorder-keys.zip" download>MES Recorder Keys</a> extension (its button: <b>Turn on keys in every tab</b>). From OneNote or any other app: the keyboard\'s ▶❚❚ media key pauses, and with the extension <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>8</kbd> pauses and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>6</kbd> starts a new section<span data-nomac> (Cmd on a Mac)</span>. Start / stop and screenshot have no key until you set one in the extension.', "While a recording runs, your keys here (F4 = pause and go on, F3 = new section) also work when another program is in front: function keys, and keys together with Ctrl, Alt or Cmd."),
    ('<option value="onedrive">☁ OneDrive</option><option value="dropbox">☁ Dropbox</option><option value="gdrive">☁ Google Drive</option>', ""), ('<option value="">This browser only</option>', '<option value="">This app only</option>'),
    ('<div class="tu nt" id="nt" data-mes-grip="mes-notes:h" data-mes-grip-min="420">', '<div class="tu nt mes-pfill" id="nt">'),
    ("<b>📂 Open / Save</b> keeps them in OneDrive, Dropbox, Google Drive or a file, and brings in OneNote notebooks.", "<b>📂 Notes</b> keeps them in a file too, for example in your OneDrive, Dropbox or iCloud folder, so other computers can have them."),
    ("Notes are kept in this browser.", "Notes are kept in this app."),
    ("Saved in this browser.", "Saved in this app."), ("Then remove it from this browser,", "Then remove it from this app,"), ("Keep my recordings in this browser", "Keep my recordings in this app"),
    ("The video is made in your browser and only goes where you choose above.", "The video is made on this computer and only goes where you choose above."),
    ("Notes can be open in two tabs or browsers: they stay in step. A page open in both shows what you do in the other one.", "Notes kept in a file can be open on two computers or on mes.fm/notes too: they stay in step."),
    ("On another computer: press the button above, sign in to the same account and pick your notes file. Pictures and videos are inside the file.", "Other computers open the same file with MES Notes or mes.fm/notes. Pictures and videos are inside it."),
    ('<button type="button" data-file="cloudopen">📂 Open my notes from OneDrive, Dropbox or Google Drive</button>', '<button type="button" data-file="cloudopen">📂 Open a notes file and keep it saved&hellip;</button>'),
    ('<div class="nt-mh">Save these notes to your cloud</div>', '<div class="nt-mh">Keep these notes in a file too</div>'),
    ("Import from OneNote, Word, PDF…", "Import Word, PDF, text and pictures…"),
    ('<section class="nt-impblk">\n					<h3 class="nt-h3">From OneNote</h3>', '<section class="nt-impblk" hidden>\n					<h3 class="nt-h3">From OneNote</h3>'),
    ("OneNote's own <b>.one</b> files can't be read by a browser. Use the Microsoft sign-in above, or in OneNote use <i>File &gt; Export</i> and pick Word or PDF.",
     "From OneNote: open <a href=\"https://mes.fm/notes\">mes.fm/notes</a>, use <i>Import</i> there to bring your notebooks in with their handwriting, then <i>Download all notes</i> and open that file here. Or in OneNote use <i>File &gt; Export</i> and pick Word or PDF."),
    ("The <a href=\"/video\">Video Editor</a> splits there.", "MES Video Editor splits there: <b>✂ Open in Video Editor</b> under a recording."),
    ('<li><a href="/notes-record">All recordings</a>: a full page to sort, play and send them to the Video Editor.</li>', ""),
]
JS = [
    ('"Your browser asks what to share: pick this tab (" + (window.CropTarget ? "only the page is kept, without the lists and buttons" : "your browser films the whole tab") + "). Videos playing on the page are recorded with their sound."', '"Only this page is filmed, without the lists and buttons. Videos playing on the page are recorded with their sound."'),
    ('"Your browser asks which screen or window to share. To record the computer\'s sound, share a whole screen and tick “Also share system audio” (Windows, ChromeOS and newer Macs; if there is no such switch, only a browser tab\'s sound can be shared)."', '"You pick the screen or window when the recording starts." + (MESDesk.mac ? " Your microphone is recorded; the sound of other programs can\'t be recorded on a Mac." : "")'),
    ('"Record the computer\'s sound (if your browser offers it)"', '(MESDesk.mac ? "Record the computer\'s sound (Windows only)" : "Record the computer\'s sound")'),
    ("/Macintosh/.test(navigator.userAgent) && !navigator.brave && /Chrome\\//.test(navigator.userAgent)", "false"),
    ("Use <b>📂 Open / Save</b> to open or keep them in OneDrive, Dropbox or Google Drive, or bring in your OneNote notebooks.", "Use <b>📂 Notes</b> to keep them in a file too (for example in your OneDrive, Dropbox or iCloud folder), and to bring in Word, PDF and picture files."),
    ("https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js", "/vendor/tess/tesseract.min.js"),
    ('window.Tesseract.recognize(r[1], "eng")', 'window.Tesseract.recognize(r[1], "eng", { workerPath: "/vendor/tess/worker.min.js", corePath: "/vendor/tess/tesseract-core-simd-lstm.wasm.js", langPath: "/vendor/tess", workerBlobURL: false })'),
    ('"/main_js/photo-prep.js?v=3"', '"/js/photo-prep.js"'),
    ('"https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/"', '"/vendor/pdfjs/"'),
    ('fetch("/api/image-fetch?url=" + encodeURIComponent(src))', "MESDesk.image(src)"),
    ('window.open("/latex?tex="', 'window.open("https://mes.fm/latex?tex="'),
    ("In your browser", "In this app", "?"), ("this browser", "this app", "*"), ("This browser", "This app", "*"), ("Your browser", "This app", "*"),
    ('"📂 <span class=\\"nt-lbl\\">Open / Save</span> ▾"', '"📂 <span class=\\"nt-lbl\\">Notes</span> ▾"'),
    ('"☁ <span class=\\"nt-lbl\\">" + esc(short) + "</span> ▾"', '"📂 <span class=\\"nt-lbl\\">Notes</span> ▾"'),
    ('" To have your notes on other computers, open or keep them in your cloud:"', '" To have them on other computers, keep them in a file in your OneDrive, Dropbox or iCloud folder."'),
    ('"Open your notes from OneDrive, Dropbox or Google Drive, or save these notes there"', '"Files, backups, versions, printing"'),
    ("if (api.cloud && api.cloud.open) api.cloud.open();", "if (window.MESDesk) MESDesk.run('open-linked');"),
    ("use “Sign in with Microsoft”, or export from OneNote as Word or PDF.", "export from OneNote as Word or PDF."),
]
CSP = {"img-src": "https:", "frame-src": "https://www.youtube-nocookie.com https://player.vimeo.com https://odysee.com https://rumble.com", "style-src": "https://fonts.googleapis.com", "font-src": "https://fonts.gstatic.com", "connect-src": "https://fonts.googleapis.com https://fonts.gstatic.com"}
CSS = """
#nt{position:fixed!important;inset:0;height:100%!important}
/* AutoSave to a file: shown once there is a file (the notes themselves are always saved) */
#nt:has(.nt-needcloud) .mcl-asw,#nt:has(.nt-needcloud) .mcl-chip{display:none!important}#nt .nt-b.nt-needcloud{color:inherit;box-shadow:none;font-weight:inherit}
#nt-cloudrow,#nt-recpip,#nt-rall,#nt-rmax,#nt [data-latex-open],#nt .mes-pbtn{display:none!important}
#nt .nt-recscroll a[href*="recorder-keys"]{display:none}
"""
