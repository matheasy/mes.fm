"""What MES Video Editor (phones: video-app/build-www.py, Mac and Windows: desktop-shell/apps/video/build.py) changes in the web page mes.fm/video.
Pairs (old, new[, count]) as in desktop-shell/build-www.py: an old text that is gone stops the build. words() is a last pass over the text people read."""
import re

FROM_BROWSER = [
    (r"\bin the browser tab\b", "in the app"), (r"\b([Ii])n your browser\b", r"\1n the app"), (r"\b([Ii])n this browser\b", r"\1n this app"), (r"\b([Ff])rom this browser\b", r"\1rom this app"),
    (r"\b([Tt]his|[Tt]he|[Yy]our) browser\b", r"\1 app"),
]


def words(t):
    for a, b in FROM_BROWSER:
        t = re.sub(a, b, t)
    return t


HTML = [
    ('<a role="menuitem" href="/convert-video" target="_blank" rel="noopener">Video Converter (AVI, MKV, WMV to MP4)</a>', '<a role="menuitem" href="/video" target="_blank" rel="noopener">Open on mes.fm</a>'),
    ('<a role="menuitem" href="/record" target="_blank" rel="noopener">Screen Recorder (record screen, camera, voice)</a>', '<a role="menuitem" href="/all" target="_blank" rel="noopener">More MES apps</a>'),
    # computer voices: kokoro-js needs eSpeak NG (GPL-3.0), which can't be packed into a store app
    ('<div class="vd-nai">', '<p class="vd-hint" id="vd-novoice">Want a computer voice? Make it on <a href="/narration" target="_blank" rel="noopener">mes.fm/narration</a>, save the sound file and import it here.</p>\n\t\t\t\t\t\t\t<div class="vd-nai" hidden>'),
    ("or let a computer voice say it. Both land at the playhead as a sound clip.", "and it lands at the playhead as a sound clip."), ("then record yourself reading it, ", "then record yourself reading it "),
    ("AVI, MKV, WMV and other formats are converted to MP4 first.", "AVI, MKV and WebM are turned into MP4 first."),
    ("(it stays in this browser)", "(it stays on this device)"), ("Let the browser clean up the sound", "Clean up the sound"),
    (",.wmv,.flv,.mov,.mpg,.mpeg,.ts,.mts,.m2ts,.3gp,", ",.mov,.ts,.mts,.m2ts,.3gp,"), (",.trec\">", "\">"),
]
JS = [
    # libraries are packed in
    ('"https://cdn.jsdelivr.net/npm/mp4box@0.5.2/dist/mp4box.all.min.js"', '"/vendor/mp4box.all.min.js"'), ('"https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.js"', '"/vendor/mp4-muxer.js"', "*"),
    ('T = await imp("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.6/dist/transformers.min.js").catch(function () { return imp("https://unpkg.com/@huggingface/transformers@3.7.6/dist/transformers.min.js"); });',
     'T = await import("/vendor/transformers/transformers.min.js"); T.env.backends.onnx.wasm.wasmPaths = location.origin + "/vendor/transformers/"; T.env.allowLocalModels = false;'),
    ('var imp = new Function("u", "return import(u)"), T =', "var T ="),
    ('capProg((e && e.message) || String(e), 0);', 'capProg(!navigator.onLine || /fetch|network/i.test(String(e && e.message)) ? "The speech model has to be downloaded once: connect to the internet and try again." : (e && e.message) || String(e), 0);'),
    ('"/main_js/denoise.js?v=2"', '"/js/denoise.js"'), ('"/main_js/openverse.js?v=1"', '"/js/openverse.js"'), ('"/main_js/ascii-art.js?v=1"', '"/js/ascii-art.js"'), ('"/main_js/narrate.js?v=1"', '"/js/narrate.js"'),
    # no ffmpeg (GPL core): AVI = our own reader, MKV / WebM / TS and odd sound = convert.js (mediabunny, MPL-2.0)
    ("return convertFfmpeg(file, p, opts);", "return window.MESConvertApp(file, opts);"), ('trying ffmpeg", e); }\n\t\t}\n\t\tif (file.size > C.FFMPEG_SAFE_BYTES', 'trying the other one", e); }\n\t\t}\n\t\tif (false'),
    ("var mod = await import(FF_MOD), inst = new mod.FFmpeg();", 'throw new Error("this kind of file can\'t be read here. mes.fm/convert-video can turn it into an MP4"); var mod, inst;'),
    ("m.file = new File([res.blob], C.outName(m.file.name), { type: \"video/mp4\" }); m.converted = true;", "m.file = Object.assign(new File([res.blob], C.outName(m.file.name), { type: \"video/mp4\" }), { __opfs: res.opfs }); m.converted = true;"),
    ('missFile.accept = "video/*,audio/*,image/*,.avi,.mkv,.wmv,.flv,.mts,.m2ts,.trec"', 'missFile.accept = "video/*,audio/*,image/*,.avi,.mkv,.mts,.m2ts"'),
    # the picture tools of the website that an app has no second tab for
    ('<label title="A tab opens now and waits;', '<label hidden title="A tab opens now and waits;'), ("wantCmp = $(\"vd-x-cmp\").checked", "wantCmp = false"),
    ('$("vd-x-txt").appendChild(document.createTextNode(" ")); $("vd-x-txt").appendChild(cb);', "if (window.MESVideoHost && MESVideoHost.exported) MESVideoHost.exported($(\"vd-x-txt\"), handle, res, name);"),
    ('<label title="While it exports, the browser tab', '<label hidden title="While it exports, the browser tab'),
    ("Save a project file of the current one first", "Save the current project to a file first"),
]
CSS = """
#vd-win,#vd-novoice+div,.mes-tp-ck,[data-mes-kntick]{display:none!important}
#vd{margin:0;padding:0;height:100%}
#vd-binsearch{flex:none;height:34px;margin:0 0 6px}
html.mes-app-off #vd-mu-form,html.mes-app-off #vd-ft-form{opacity:.6}
"""
