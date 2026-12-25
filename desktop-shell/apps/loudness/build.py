"""MES Loudness for Mac and Windows = mes.fm/youtube-audio (see ../../build-www.py) with a list of files (page.js) and a worker that reads them piece by piece (meter.js)."""
import shutil
from pathlib import Path

SLUG = "youtube-audio"
START = '<div class="tu ya" id="ya">'
CUT = ['<div class="tu-seo">', '<div class="tu-card ya-src">']
VENDOR = ["lame", "mediabunny"]
DROP = ["/main_js/tab-progress.js"]
CSP = {"connect-src": "https:", "media-src": "https:"}   # a pasted 3Speak, Odysee or direct link
HTML = [
    ('<p class="ya-priv">Everything is measured in this browser. Nothing you play, drop or record is uploaded.</p>', '<div id="yl"></div><p class="ya-msg" id="ya-linkmsg" role="status"></p>'),
    ("Download the recording", "Save the recording…"), ("Loudness every 0.1 s (CSV)", "Loudness every 0.1 s (CSV)…"), ("Charts as a picture (PNG)", "Charts as a picture (PNG)…"),
]
JS = [
    # the page's own places for links and tabs are not in the program: its list takes files, links and the microphone
    ("	setTab(S.tab === 'file' || S.tab === 'tab' ? S.tab : 'link');\n", ""),
    ("	$('ya-file').addEventListener('change', function () { openFile(this.files[0]); this.value = ''; });\n", ""),
    ("	var drop = $('ya-drop');\n", "	var drop = document.createElement('div');\n"),
    ("	root.addEventListener('drop', function (e) { if (e.defaultPrevented) return;", "	root.addEventListener('drop', function (e) { return;"),
    ("		if (L.kind === 'direct') { stopHls();", "		if (L.kind === '3speak') return measure3speak(L); if (L.kind === 'odysee' && L.embed) return measureOdysee(L);\n		if (L.kind !== 'direct') { msg('ya-linkmsg', (L.name && L.kind !== 'other' ? esc(L.name) + ' does not let programs read its sound. ' : 'That site does not offer its sound to programs. ') + 'Links that work: 3Speak, Odysee and direct links to a sound or video file (.mp3, .mp4, .wav …). For your own YouTube videos: YouTube Studio, Content, Download, then add the file. <a href=\"https://mes.fm/youtube-audio\" target=\"_blank\">mes.fm/youtube-audio</a> can listen to a video that plays in a browser tab.'); return; }\n		if (L.kind === 'direct') { stopHls();"),
    ("	$('ya-form').addEventListener('submit', function (e) { e.preventDefault(); openLink($('ya-url').value); });\n", ""),
    ("	$('ya-url').addEventListener('paste', function () { var me = this; setTimeout(function () { if (Y.parseLink(me.value).ok) openLink(me.value); }, 0); });\n", ""),
    ("' You can still play the video and use <b>Start listening</b>.'", "''", 2),
    ("'Odysee stopped the download part way: it only lets other web pages read the first 32 MB of some videos.' : 'The other site stopped the download part way.') + ' Try again in a minute, or play the video and use <b>Start listening</b> (tick <b>Keep my speakers silent</b>).'", "'Odysee stopped the download part way: it only gives out the first 32 MB of some videos.' : 'The other site stopped the download part way.') + ' Try again in a minute, or download the file and add it here.'"),
    ("That site doesn\\'t let other web pages read its files. <a href=\"' + esc(L.watch) + '\" target=\"_blank\" rel=\"noopener\">Download the file</a> and drop it on the <b>Drop a file</b> tab, or play it in another tab and use <b>Listen to another tab</b>.", "That site doesn\\'t let programs read its files. <a href=\"' + esc(L.watch) + '\" target=\"_blank\" rel=\"noopener\">Download the file</a> and add it here."),
    ("The browser could not read the sound of this file.", "The sound of this file can\\'t be read here."),
    ("' Play it in another tab and use <b>Listen to another tab</b>, or download the file and drop it on the <b>Drop a file</b> tab.'", "' If you may download it there, add the file here.'"),
    ("'Odysee does not let other sites read its videos any more.' : 'That site does not let other sites read this file.'", "'Odysee does not let other programs read its videos.' : 'That site does not let other programs read this file.'"),
    # live: a microphone or a sound input instead of a browser tab
    ("		if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia || !AC || !window.AudioWorkletNode) {", "		if (!AC || !window.AudioWorkletNode) {"),
    ("""			stream = await navigator.mediaDevices.getDisplayMedia({
				video: { displaySurface: 'browser', frameRate: 1 },
				audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, suppressLocalAudioPlayback: !!S.quiet },
				preferCurrentTab: !!self, selfBrowserSurface: self ? 'include' : 'exclude', surfaceSwitching: 'include', systemAudio: 'exclude', monitorTypeSurfaces: 'exclude'
			});""", "			stream = await MESLoudDesk.input();"),
    ("say(e && e.name === 'NotAllowedError' ? 'Sharing was cancelled.' :", "say(e && e.name === 'NotAllowedError' ? 'The microphone is not allowed. Allow it for MES Loudness in the privacy settings of this computer.' :"),
    ("var M = $('ya-capmsg'); M.textContent = '';\n		var say = function (t) { M.textContent = t; if ($('ya-player').hidden) toast(t); };", "var say = function (t) { msg('ya-linkmsg', esc(t)); };"),
    ("title: self && link ? link.name + ' video' : 'Tab audio', link: self && link ? link.watch : '', yt: !!(self && link && link.kind === 'youtube')", "title: MESLoudDesk.inputName(), link: '', yt: false"),
    ("		if (self && !$('ya-player').hidden) $('ya-player').appendChild(live); else root.insertBefore(live, $('ya-prog'));\n", ""),
    ("live.hidden = false; $('ya-cap').hidden = true; $('ya-res').hidden = true;", "live.hidden = false; $('ya-res').hidden = true; MESLoudDesk.live(true);"),
    ("$('ya-live').hidden = true; $('ya-cap').hidden = false;", "$('ya-live').hidden = true; MESLoudDesk.live(false);"),
    ("{ $('ya-capmsg').textContent = 'Nothing was heard. Was the video playing, with the tab\\'s sound shared?'; return; }", "{ msg('ya-linkmsg', 'Nothing was heard.'); return; }"),
    ("stopCapture(true); msg('ya-linkmsg', ''); $('ya-capmsg').textContent = '';", "stopCapture(true); msg('ya-linkmsg', '');"),
    ("		live.scrollIntoView({ block: 'nearest', behavior: 'smooth' });\n", ""),
    ("' heard from the tab'", "' heard live'"),
    ("	[].forEach.call(document.querySelectorAll('[data-cap]'), function (b) { b.addEventListener('click', function () { startCapture(b.getAttribute('data-cap') === 'self'); }); });\n", ""),
    ("	$('ya-fullbtn').addEventListener('click',", "	document.createElement('i').addEventListener('click',"),
    # the results
    ("		if (!live) $('ya-res').scrollIntoView({ block: 'start', behavior: 'smooth' });\n", "		if (!live) MESLoudDesk.done(Z, SUM, SRC);\n"),
    ("	function download(blob, name) { ", "	function download(blob, name) { return MESDesk.saveFile(blob, name).then(function (n) { if (n) toast('Saved ' + n); }).catch(function (e) { toast('Could not save: ' + (e.message || e)); }); "),
    ("else toast('Jump to ' + Y.fmtTime(t) + ' in the player.');", "else toast('This one can\\'t be played here. The place is at ' + Y.fmtTime(t) + '.');"),
    ("		MESPanel.add($('ya-player'), { bar: $('ya-pbtns'), onChange: function () { setTimeout(redraw, 30); } });\n", ""),
    ("g.fillText('mes.fm/youtube-audio', pad,", "g.fillText('MES Loudness', pad,"),
    ("	window.MESYADebug = {", "	window.MESYAApp = { Y: Y, S: S, toast: toast, link: openLink, listen: startCapture, stop: stopCapture, listening: function () { return !!cap; }, busy: function () { return !!busy; }, msg: function (h) { msg('ya-linkmsg', h); }, cancel: function () { $('ya-cancel').click(); },\n		show: function (z, src, url) { if (cap) return; setPlayback(null); Z = z; SRC = src; finish(); setPlayback(url, !!url); }, hide: function () { setPlayback(null); $('ya-res').hidden = true; }, zoom: function (f) { if (f) { if (view) zoomAt((view.a + view.b) / 2, f); } else { userZoom = false; view = null; drawAll(); } },\n		sound: function (u) { setPlayback(u, true); }, play: function () { if (!canSeek()) return; if (audio.paused) audio.play(); else audio.pause(); }, copy: copy, rec: function () { return recBlob; } };\n	window.MESYADebug = {"),
    ("if (!canCap) [].forEach", "if (false) [].forEach"),
    ("	try { var q = new URL(location.href).searchParams.get('u'); if (q) { $('ya-url').value = q; setTab('link'); openLink(q); } } catch (e) {}\n", ""),
]
CSS = """
#ya{position:fixed;inset:0;margin:0;padding:0;max-width:none;display:grid;grid-template-columns:minmax(33em,45%) minmax(0,1fr);background:#f7f5f3;color:#1f2933;font-size:14px}
html body.dark-mode #ya{background:#16181c;color:#e6e6e6}
#yl{display:flex;flex-direction:column;min-height:0;min-width:0;border-right:1px solid var(--ya-line);background:#fff}body.dark-mode #ya #yl{background:#1d2025;border-color:#33383f}
#ya-main{overflow:auto;padding:1em 1.2em 2em;min-width:0}#ya-main>*:last-child{margin-bottom:0}
.yl-top{display:flex;flex-wrap:wrap;gap:.45em;padding:.8em .9em .6em}.yl-top .tu-btn,.yl-go .tu-btn{min-height:34px;padding:.3em .85em;font-size:.95em}
.yl-set{padding:.2em .9em .7em;display:flex;flex-wrap:wrap;gap:.45em .9em;align-items:center;border-bottom:1px solid var(--ya-line)}
#ya .yl-set select,#ya .yl-set input[type=number]{font:inherit;min-height:32px;padding:.2em .5em;width:auto}#ya .yl-set input[type=number]{width:5.2em}
.yl-set label{display:inline-flex;align-items:center;gap:.4em;font-weight:400;margin:0;cursor:pointer}
.yl-box{flex:1 1 auto;overflow:auto;min-height:0;position:relative}
#ya .yl-t{width:100%;border-collapse:collapse;font-size:.95em;margin:0}
#ya .yl-t th{position:sticky;top:0;z-index:1;background:#f1efec;color:#4b5563;text-align:right;font-weight:600;padding:.45em .55em;cursor:pointer;white-space:nowrap;border:0;border-bottom:1px solid var(--ya-line)}body.dark-mode #ya .yl-t th{background:#262a30;color:#c3c9d2}
#ya .yl-t th:first-child,#ya .yl-t td:first-child{text-align:left}
#ya .yl-t td{padding:.45em .55em;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;border:0;border-bottom:1px solid var(--ya-line);vertical-align:middle}
#ya .yl-t td:first-child{max-width:0;width:100%;overflow:hidden;text-overflow:ellipsis}
#ya .yl-t tr{cursor:pointer}#ya .yl-t tbody tr:hover td{background:rgba(194,65,12,.06)}#ya .yl-t tr.on td{background:#fde8dc;color:#1f2933}body.dark-mode #ya .yl-t tr.on td{background:#4a2a18;color:#fff}
.yl-sub{display:block;font-size:.84em;color:var(--ya-muted);overflow:hidden;text-overflow:ellipsis}.yl-t tr.on .yl-sub{color:inherit}.yl-sub.bad{color:#b91c1c}body.dark-mode #ya .yl-sub.bad{color:#fca5a5}.yl-sub.good{color:#15803d}body.dark-mode #ya .yl-sub.good{color:#86efac}
.yl-bar{display:block;height:4px;border-radius:4px;background:var(--ya-line);overflow:hidden;margin-top:.35em}.yl-bar i{display:block;height:100%;background:#c2410c}
#ya .yl-x{all:unset;cursor:pointer;padding:.1em .45em;border-radius:.3em;color:var(--ya-muted)}#ya .yl-x:hover,#ya .yl-x:focus-visible{background:rgba(127,127,127,.2)}
#ya .yl-up{color:#15803d;font-weight:700}#ya .yl-down{color:#b45309;font-weight:700}body.dark-mode #ya .yl-up{color:#86efac}body.dark-mode #ya .yl-down{color:#fdba74}
.yl-go{border-top:1px solid var(--ya-line);padding:.7em .9em .8em;display:flex;flex-wrap:wrap;gap:.5em .8em;align-items:center}.yl-go .yl-note{flex:1 1 100%;font-size:.9em;color:var(--ya-muted)}
#ya .yl-go label{display:inline-flex;align-items:center;gap:.45em;font-weight:400;margin:0;white-space:nowrap}#ya .yl-go select{font:inherit;min-height:34px;padding:.2em .5em;width:auto}
#ya .yl-top [data-c=add],#ya #yl-all,#ya .yl-one [data-c=save],#ya .yl-hi .tu-btn{background:#c2410c;border-color:#c2410c;color:#fff;font-weight:600}#ya .tu-btn[disabled]{opacity:.5}
#ya .yl-set input[type=checkbox]{margin:0}
.yl-links a{color:#c2410c;font-weight:600;margin-right:1em}body.dark-mode #ya .yl-links a{color:#fdba74}
.yl-hi{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:.5em;min-height:70vh;border:2px dashed var(--ya-line);border-radius:1em;padding:2em}.yl-hi b{font-size:1.5em}.yl-hi span{max-width:34em;line-height:1.55;color:var(--ya-muted)}
.yl-hi .yl-ico{font-size:3em;line-height:1}.is-drag .yl-hi,.is-drag #yl{outline:3px solid #c2410c;outline-offset:-3px}
.yl-one{display:flex;flex-wrap:wrap;gap:.6em 1em;align-items:center;margin:0 0 1em}
#ya .ya-msg:empty{display:none}#ya-main .ya-msg{background:#fef3c7;color:#5b3a00;border-radius:.6em;padding:.7em 1em;margin:0 0 1em}body.dark-mode #ya .ya-msg{background:#3a2f12;color:#fde68a}body.dark-mode #ya .ya-msg a{color:#fff}
#ya-main.is-empty>#ya-res{display:none}
#ya .ya-lane[data-l="spec"] .ya-lname{background:#0b0b1c;padding:0 .4em;border-radius:.3em}
#ya .yl-pop{position:fixed;z-index:20;background:#fff;border:1px solid var(--ya-line);border-radius:.7em;box-shadow:0 8px 28px rgba(0,0,0,.3);padding:1em;width:min(30em,92vw);display:flex;flex-wrap:wrap;gap:.6em;align-items:center}body.dark-mode #ya .yl-pop{background:#262a30;border-color:#454b55}#ya .yl-pop[hidden]{display:none}
#ya .yl-pop .tu-input{flex:1 1 14em;min-width:0}
@media (max-width:860px){#ya{display:block;overflow:auto}#yl{border-right:0}#ya-main{overflow:visible}.yl-box{max-height:45vh}.yl-hi{min-height:12em}}
"""


def after(www):
    here = Path(__file__).parent
    shutil.copy(here / "meter.js", www / "js" / "meter.js")
    shutil.copy(here.parents[2] / "tool_apps_src" / "youtube-audio" / "lib.js", www / "js" / "meter-lib.js")
