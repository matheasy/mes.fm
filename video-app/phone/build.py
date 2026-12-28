"""MES Video Editor for phones and tablets = mes.fm/video. Built by ../build-www.py with desktop-shell/build-www.py; what the desktop app changes too is in ../shared/words.py."""
import importlib.util
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]


def load(name, p):
    s = importlib.util.spec_from_file_location(name, p)
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


W = load("video_words", ROOT / "video-app" / "shared" / "words.py")
D = load("video_desktop", ROOT / "desktop-shell" / "apps" / "video" / "build.py")
VERSION = "1.0"
SLUG, START, CUT, VENDOR, LAZY, DROP, SHARED, FILES, CSP = D.SLUG, D.START, D.CUT, D.VENDOR, D.LAZY, D.DROP, D.SHARED, D.FILES, D.CSP
FIRST = ["host.js", "convert.js"]
WORDS = W.words
BURGER = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
HTML = W.HTML + [
    ('<div class="vd-top" role="toolbar" aria-label="Project">', '<div class="vd-top" role="toolbar" aria-label="Project"><button type="button" class="vd-btn vd-ico" id="menu-btn" aria-label="App menu" aria-expanded="false">' + BURGER + "</button>"),
    ('<button type="button" class="vd-btn vd-sm vd-split" id="vd-split"', '<button type="button" class="vd-btn vd-sm" id="ph-edit" aria-pressed="false" title="Size, sound, speed, effects of the picked clip">&#9881; Adjust</button><button type="button" class="vd-btn vd-sm vd-split" id="vd-split"'),
    ("Drop files here or anywhere in the editor. Drag them onto the timeline, or double-click to put one at the playhead.", "Tap + to put one on the timeline at the playhead."),
    (" Drop a .mesvideo project file to open it.", ""),
]
JS = W.JS + [
    # an export is written to a file of the app while it is made, then saved or shared from there (host.js)
    ('''(window.showSaveFilePicker ? '<div class="vd-checks"><label><input type="checkbox" id="vd-x-disk"' + (UI.exDisk !== false ? " checked" : "") + "> Write it straight to a file I choose (best for long videos)</label></div>" :''',
     '''(true ? '<p class="vd-sub">Keep the app open and on the screen while it exports. When it is done you can save it to ' + (MESVideoHost.android ? "your gallery" : "Photos") + ", save it as a file or share it.</p>" :'''),
    ('disk = $("vd-x-disk") && $("vd-x-disk").checked', "disk = true"),
    ('handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: "MP4 video", accept: { "video/mp4": [".mp4"] } }] }); } catch (e) { return; }', 'handle = await MESVideoHost.exportHandle(name); } catch (e) { toast("There is no room for the export: " + (e && e.message || e)); return; }'),
    ('" Saved where you chose."', '""'),
    # recordings are kept in the app: no safety copy in the downloads
    ('if (NS.dl2 && !wrote) {', 'dled = true; if (false) {'),
    ('else if (a === "new") { if (window.confirm(', 'else if (a === "new") { if (window.MESVideoApp) return MESVideoApp.newProject(); if (window.confirm('),
    ('toast(dlNoted ? "Project file downloaded." : "Project file downloaded.', 'if (window.MESVideoApp) { proj.savedRev = rev; return true; } toast(dlNoted ? "Project file downloaded." : "Project file downloaded.'),
    ('download(projBlob(), projFileName());', 'window.MESAppSave(projBlob(), projFileName());'),
    ('toast("The timeline is empty: add a clip first."); return; }\n\t\tif (!window.VideoEncoder) { toast("This browser cannot export video. Use Chrome, Edge or Brave on a computer."); return; }',
     'toast("The timeline is empty: add a clip first."); return; }\n\t\tif (!window.VideoEncoder) { toast(MESVideoHost.android ? "Exporting needs a newer Android System WebView: update it in the Play Store." : "Exporting needs iOS 26 or newer."); return; }'),
    ("Add videos, sound or pictures, then drag them onto the timeline", "Tap here to add videos, sound or pictures"),
    ('var HEAD = 150, RULER = 26;', 'var HEAD = window.MESVideoHost ? MESVideoHost.head : 150, RULER = 26;'),
]
CSS = W.CSS


def after(www):
    shutil.copy(ROOT / "video-app" / "shared" / "convert.js", www / "js" / "convert.js")
    shutil.copy(HERE / "host.js", www / "js" / "host.js")
    # a finger taps
    for f in (www / "js" / "video.js", www / "index.html"):
        t = f.read_text(encoding="utf-8")
        for x, y in (("Double-click", "Double-tap"), ("double-click", "double-tap"), ("Click to ", "Tap to "), ("click to ", "tap to "), ("Click it", "Tap it"), ("click it", "tap it")):
            t = t.replace(x, y)
        f.write_text(t, encoding="utf-8")
    p = www / "index.html"
    s = p.read_text(encoding="utf-8")

    def r(a, b, n=1):
        nonlocal s
        assert s.count(a) == n, (a, s.count(a))
        s = s.replace(a, b)
    r('<html lang="en" class="mes-desk">', '<html lang="en" class="mes-phone">')
    r('<meta name="viewport" content="width=device-width, initial-scale=1">', '<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover">\n<meta name="color-scheme" content="dark">')
    r('<button type="button" id="themeToggleBtn" hidden></button>', "")
    r("</head>", "<style>" + (HERE / "phone.css").read_text(encoding="utf-8") + "</style>\n</head>")
    menu = (HERE / "menu.html").read_text(encoding="utf-8").replace("{{VERSION}}", VERSION)
    r('<script>window.MESDeskApp=', menu + '\n<script>window.MESDeskApp=')
    p.write_text(s, encoding="utf-8")
