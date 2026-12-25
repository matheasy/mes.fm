"""MES Screen Recorder for Mac and Windows = mes.fm/record (see ../../build-www.py), recording straight into a folder. What a web page can't do is in ../../src/recorder.js, the rest in page.js."""
import shutil
from pathlib import Path

SLUG = "record"
START = '<div class="tu sr" id="sr">'
ALSO = ['<div class="sr-modal" id="sr-shotm"', '<div class="sr-modal" id="sr-cropm"']
CUT = ['<div class="tu-seo">']
VENDOR = ["mp4box", "mp4-muxer"]
LAZY = ["/main_js/mp4-fix.js"]
HTML = [
    ("🖥 Add a screen, window or tab", "🖥 Add a screen or window"),
    ("Record the sound of the tab / screen too", "Record the sound of the computer too"),
    ("choose a box after sharing: 1080p", "choose a box afterwards: 1080p"),
    ("Add a screen, window or tab, the camera or a microphone above. Add several: drag the boxes here to place them, pull a corner to resize.", "Add a screen or a window, the camera or a microphone. Add several: drag the boxes here to place them, pull a corner to resize."),
    ("They stay in this tab until you download them (or are already in your folder). Closing the tab forgets the ones not saved.", "Every recording is a normal file in your folder."),
    ('<p class="tu-note">Only need a still picture? <a href="/screenshot">MES Screenshot</a> captures a screen, window or tab and lets you crop it and add arrows, text, numbered steps and blur.</p>', ""),
    ("Your browser can't draw the box on your real screen, so keep this window where you can see it and move your other windows into the box.", "The box is not drawn on your real screen, so keep this window where you can see it and move your other windows into the box."),
]
JS = [
    ('fmt: "mp4", q: "1", fps: "30", cd: "3", to: "mem"', 'fmt: "mp4", q: "1", fps: "30", cd: "3", to: "dir", gk: null, away: true'),
    ("if (!S.mk2) { S.mkey = true; S.mk2 = 1; }", 'S.mkey = false; S.kp = "std"; S.to = "dir"; '),
    ("var caps = R.caps(navigator, window);", "var caps = R.caps(navigator, window); caps.tabAudio = caps.systemAudio = caps.folder = true; caps.pip = false;"),
    ('$("sr-caps").textContent = t.join(" ");', '$("sr-caps").textContent = "";'),
    ('$("sr-dirname").textContent = dirHandle ? "Saving into “" + dirHandle.name + "”" : "No folder chosen yet";', '$("sr-dirname").textContent = dirHandle ? "" : "No folder chosen yet: you are asked at the first recording."; window.dispatchEvent(new Event("mes-rec-dir"));'),
    # a program gets 1920 at most unless it asks for more
    ('var o = { video: { frameRate: { ideal: +S.fps, max: 60 } }', 'var o = { video: { width: { max: 7680 }, height: { max: 4320 }, frameRate: { ideal: +S.fps, max: 60 } }'),
    # adding a screen: the Mac's permission
    ('if (at) hookAudio(s, at); else if (S.sys', 'if (at) { hookAudio(s, at); setTimeout(function () { if (at.readyState === "ended" && srcs.indexOf(s) >= 0) window.dispatchEvent(new Event("mes-rec-nosound")); }, 1200); } else if (S.sys'),
    ('if (e && e.name !== "NotAllowedError" && e.name !== "AbortError") toast("Could not share the screen: "', 'window.dispatchEvent(new Event("mes-rec-noscreen")); if (e && e.name !== "NotAllowedError" && e.name !== "AbortError") toast("Could not add the screen: "'),
    ('toast(surf === "browser" ? "No sound: tick \\"Also share tab audio\\" in the share box next time." : caps.systemAudio ? "No sound: tick \\"Also share system audio\\" in the share box next time." : "Only tabs can share their sound on this computer.", 5200);', 'toast("The sound of the computer can\'t be recorded here.", 5200);'),
    ('permission was refused (allow the camera in the address bar).', 'it is not allowed for this program (see the privacy settings of your computer).'),
    ('permission was refused (allow the microphone in the address bar).', 'it is not allowed for this program (see the privacy settings of your computer).'),
    ("This browser can't use a microphone.", "No microphone can be used."),
    # into the folder, always
    ('if (S.to === "dir" && caps.folder && !dir) toast("No folder: the recording is kept here for you to download.");', 'if (!dir) { toast("Choose a folder for your recordings first."); state(); return new Promise(function () { }); }'),
    ('function (e) { toast("Could not write into the folder (" + (e.message || e.name) + "): keeping it here."); start(); });', 'function (e) { if (pic) pic.stop(); recInfo = null; state(); window.dispatchEvent(new Event("mes-rec-failed")); toast("Could not write into the folder: " + (e.message || e.name) + " Choose another one.", 8000); });'),
    (".catch(function (er) { recInfo.werr = er; });", '.catch(function (er) { if (info.werr) return; info.werr = er; toast("The recording stopped: " + (er.message || er), 12000); stopRec(); });'),
    ("				if (recInfo.writer) { var d = e.data, w = recInfo.writer; recInfo.wq", "				if (recInfo.writer) { var d = e.data, w = recInfo.writer, info = recInfo; recInfo.wq"),
    ("setTimeout(function () { go(dir); }, 260); };", "(window.MESRecHost ? MESRecHost.before() : Promise.resolve()).then(function () { setTimeout(function () { if (counting) go(dir); else state(); }, 260); }); };"),
    ("var begin = function () { box.hidden = true; counting = false;", "var begin = function () { box.hidden = true; counting = true;"),
    ("		var vs = vids(), s = vs[0], pic;\n", "		var vs = vids(), s = vs[0], pic; counting = false;\n"),
    ("if (info.done) return; info.done = true;", "if (info.done) return; info.done = true; saving++;"),
    ('addResult(out); toast(out.dir ? "Saved “" + info.name + "” in " + out.dir + "." : "Recording ready below: " + fmtB(file.size) + "."); })', 'saving--; addResult(out); toast("Saved “" + info.name + "” (" + fmtB(file.size) + ")."); window.dispatchEvent(new CustomEvent("mes-rec-done", { detail: out })); })'),
    ('.catch(function (e) { toast("Could not finish the file: " + (e.message || e.name)); if', '.catch(function (e) { saving--; toast("Could not finish the file: " + (e.message || e), 9000); window.dispatchEvent(new CustomEvent("mes-rec-done", { detail: null })); if'),
    ("var dirHandle = null, pip = null;", "var dirHandle = null, pip = null, saving = 0;"),
    ('s.src = "/main_js/mp4-fix.js?v=1"', 's.src = "/js/mp4-fix.js"'),
    ("window.addEventListener(\"beforeunload\", function (e) { if (rec || results.some(function (x) { return !x.dir && !x.saved; })) { e.preventDefault(); e.returnValue = \"\"; } });", ""),
    # sections are read by the editor on the website only
    ('{ rec: "r", pause: "p", shot: "s", sec: "F3" }; }', '{ rec: "r", pause: "p", shot: "s" }; }'),
    # a piece reaches the disk with every full picture: that is what a crash costs
    ('var opt = { audioBitsPerSecond: 160000 };', 'var opt = { audioBitsPerSecond: 160000, videoKeyFrameIntervalDuration: 2000 };'),
    # the finished files
    ("""(o.dir ? "" : '<button type="button" class="tu-btn tu-btn--primary" data-a="dl">⬇ Download</button>')""", """(o.dir ? '<button type="button" class="tu-btn tu-btn--primary" data-a="reveal">📁 Show the file</button>' : '<button type="button" class="tu-btn tu-btn--primary" data-a="dl">⬇ Save…</button>')"""),
    ("""<button type="button" class="tu-btn" data-a="open">Open / crop</button><button type="button" class="tu-btn" data-a="photo">Edit in Photo Editor</button>'""", """<button type="button" class="tu-btn" data-a="open">Open / crop</button>'"""),
    ("""data-a="video">Open in Video Editor</button>' : "") + '<button type="button" class="tu-btn" data-a="audio">Open in Audio Editor</button>' + (o.kind === "video" && /webm/.test(o.type) ? '<a class="tu-btn tu-btn--ghost" href="/convert-video" target="_blank" rel="noopener">Make it MP4</a>' : ""))""", """data-a="video">' + (window.MESRecHost && !MESRecHost.editor ? "Get MES Video Editor" : "Edit in MES Video Editor") + '</button>' : ""))"""),
    ('data-a="del">Remove</button>', 'data-a="del" title="The file stays in your folder">Remove from this list</button>'),
    ('" · saved in “" + esc(o.dir) + "”"', '""'),
    ('if (a === "dl") { download(o.file, o.name); o.saved = true; renderResults(); }', 'if (a === "dl") MESDesk.saveFile(o.file, o.name).then(function (n) { if (n) { o.saved = true; renderResults(); } }, function (er) { toast("Could not save: " + (er.message || er)); });\n\t\telse if (a === "reveal") MESDesk.call("reveal", o.path).catch(function () { toast("The file is not there any more."); });'),
    ('else if (a === "video") handTo("/video", o);', 'else if (a === "video") MESRecHost.edit(o);'),
    ("o.id = ++seq; o.url = URL.createObjectURL(o.file); results.unshift(o); renderResults();", "o.id = ++seq; o.url = URL.createObjectURL(o.file); if (o.fh) o.path = o.fh.deskPath; results.unshift(o); renderResults();"),
    ("o.dir = dirHandle.name; renderResults(); });", "o.dir = dirHandle.name; o.path = fh1.deskPath; renderResults(); });"),
    ("return dirHandle.getFileHandle(o.name, { create: true }).then(function (fh) { return fh.createWritable(); })", "var fh1; return dirHandle.getFileHandle(o.name, { create: true }).then(function (fh) { fh1 = fh; return fh.createWritable(); })"),
    ('$("sr-shotsave").onclick = function () { if (!shot || !shot.res) return; download(shot.res.file, shot.res.name); shot.res.saved = true; renderResults(); };', '$("sr-shotsave").onclick = function () { if (!shot || !shot.res) return; var r0 = shot.res; MESDesk.saveFile(r0.file, r0.name).then(function (n) { if (n) { r0.saved = true; renderResults(); toast("Saved " + n); } }, function (er) { toast("Could not save: " + (er.message || er)); }); };'),
    ("Your browser can't draw the box on your real screen, so keep this window where you can see it and move your other windows into the box.", "The box is not drawn on your real screen, so keep this window where you can see it and move your other windows into the box."),
    ("	window.MESRecDebug = {", """	window.MESRecApp = {
		S: S, save: save, toast: toast, bitrate: function () { return R.bitrate(W, H, +S.fps, +S.q); }, screens: screens, vids: vids, real: real, showDir: showDir, pickDir: pickDir, doAct: doAct, keyName: keyName, results: results, renderResults: renderResults,
		busy: function () { return !!rec || counting || saving > 0; }, recording: function () { return rec ? rec.state : ""; }, counting: function () { return counting; }, time: function () { return rec ? R.fmtTime(timer.elapsed(performance.now())) : ""; },
		dir: function () { return dirHandle; }, setDir: function (h) { dirHandle = h; showDir(); }, unsaved: function () { return results.filter(function (o) { return !o.dir && !o.saved && o.kind !== "shot"; }).length; }
	};
	window.MESRecDebug = {"""),
]
CSS = """
html body.dark-mode{color:#e8ebf0} #sr .sr-miclab{display:flex;flex-wrap:wrap;gap:4px 8px;width:100%} #sr #sr-mic{flex:1 1 180px;min-width:0;max-width:100%}
#sr .tu-card>h2:first-child,#sr .tu-card>h3:first-child{margin-top:0}
#sr{position:fixed;inset:0;overflow:auto;padding:14px 16px 22px;max-width:none;margin:0;box-sizing:border-box}
#sr .rc-cols{display:grid;grid-template-columns:minmax(0,1fr) 400px;gap:14px;align-items:start} #sr .tu-card{margin:0 0 14px}
@media (max-width:980px){#sr .rc-cols{display:flex;flex-direction:column;gap:0} #sr .rc-cols>div{display:contents} #sr .sr-add{order:1}#sr .sr-view{order:2}#sr .sr-srcs{order:3}#sr .sr-out{order:4}#sr .sr-opts{order:5} #sr .tu-card{width:100%}}
#sr-stop,#sr-sec,#sr-fsec,#sr-pop,#sr-caps,#sr #sr-to,#sr .sr-keys>*:not(.rc-keys),#sr-shotedit,#sr-shotm .sr-mhint a{display:none!important}
#sr-dirbox{display:block!important} #sr .sr-opts .sr-grid{grid-template-columns:1fr!important}
#sr .sr-addrow{display:flex;flex-direction:column;gap:8px} #sr .sr-addrow button{width:100%;text-align:left;padding:.7em .95em}
#sr .rc-warn{border:2px solid #d97706;border-radius:10px;padding:12px 14px;margin:0 0 14px;background:#fff7ed;color:#3a2a10} #sr .rc-warn b{color:inherit} #sr .rc-warn p{margin:.4em 0 .7em;color:inherit}
body.dark-mode #sr .rc-warn{background:#33260f;color:#f6e7cc}
#sr .rc-path{font-size:.85em;overflow-wrap:anywhere;margin:.35em 0} #sr .rc-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:.4em}
#sr .rc-key{display:flex;align-items:center;gap:8px;margin:.3em 0} #sr .rc-key span{flex:1} #sr .rc-key button{min-width:9.5em;flex:none} #sr .rc-key .sr-mini{min-width:32px;width:auto;flex:none} #sr .rc-key em{color:#b3261e;font-style:normal;font-size:.82em} body.dark-mode #sr .rc-key em{color:#ff9d94}
"""


def after(www):
    here = Path(__file__).parent / "tray"
    for f in ("trayTemplate.png", "trayTemplate@2x.png", "tray.png"):
        shutil.copy(here / f, www / f)
