"""MES AI for Mac and Windows = the chat of mes.fm/ai (see ../../build-www.py) with the models running on the computer (WebLLM, packed in) and files to ask about (docs.js, page.js).
Same rules as the phone app (ai-app/build-www.py): no account, no payments; the daily online messages are counted per installation by mes.fm/api/ai, no key is in the program."""
import re
import shutil
from pathlib import Path

SLUG = "ai"
START = '<div class="tu ai" id="ai"'
VENDOR = ["marked", "purify", "mathjax", "pdfjs", "mammoth"]
DROP = ["/main_js/panel-view.js", "/main_js/hive.js", "/main_js/hive-store.js", "/main_js/cloud-files.js", "/main_js/link-open.js"]
FIRST = ["docs.js", "local-models.js", "ai-desk.js"]
CSP = {"connect-src": "https://mes.fm https://huggingface.co https://*.huggingface.co https://*.hf.co", "img-src": "", "worker-src": ""}
WEBLLM = "0.2.87"
LIB = "https://raw.githubusercontent.com/mlc-ai/binary-mlc-llm-libs/main/web-llm-models/v0_2_87/base/"
ENGINES = ["Qwen3.5-2B", "Qwen3.5-4B", "Qwen3.5-9B", "Qwen2-7B-Instruct"]
NPM = "https://cdn.jsdelivr.net/npm/"
FONTS = ["DejaVuSans.ttf", "DejaVuSans-Bold.ttf", "DejaVuSans-Oblique.ttf", "DejaVuSans-BoldOblique.ttf", "DejaVuSansMono.ttf"]
CUT = ['<div class="tu-seo">']
HTML = [
    ("Ask anything: code, research, math, writing…  (Ctrl+Enter sends)", "Ask anything, or drop files here and ask about them"),
    ("Pay &amp; send", "Send", "*"), ("Pay &amp; create", "Create", "*"), ("  (Ctrl+Enter)", "", "*"),
    ("Add pictures, PDFs or text files (or drop / paste them here)", "Add PDF, Word or text files to ask about (or drop them on the window)"),
    ("Save to your cloud, Hive or a file", "Save this chat, or back up all of them"),
    ("Download this chat (.md)", "Save this chat…"), ("Back up all chats (.json)", "Back up all chats…"), ("Restore from a backup", "Restore from a backup…"),
]
JS = [
    ('fetch("/api/ai"', 'fetch("https://mes.fm/api/ai"', "*"), ('fetch("/api/ai?op=', 'fetch("https://mes.fm/api/ai?op=', "*"),
    ("https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js", "/vendor/marked.min.js"), ("https://cdn.jsdelivr.net/npm/dompurify@3.1.6/dist/purify.min.js", "/vendor/purify.min.js"),
    ("https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js", "/vendor/pdf-lib.min.js"), (NPM + "@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js", "/vendor/fontkit.umd.min.js"),
    (NPM + "dejavu-fonts-ttf@2.37.3/ttf/", "/vendor/fonts/"),
    # the models: WebLLM is in the program, its own worker file, a longer memory on computers that have room for it
    (NPM + "@mlc-ai/web-llm@0.2.87/lib/index.js", "/vendor/web-llm.js"),
    ('libP = new Function("u", "return import(u)")(A.LOCAL.url)', "libP = import(A.LOCAL.url)"),
    ("CreateWebWorkerMLCEngine(worker, id, cfg)", "CreateWebWorkerMLCEngine(worker, id, cfg, { context_window_size: A.LOCAL.ctx })"), ("CreateMLCEngine(id, cfg)", "CreateMLCEngine(id, cfg, { context_window_size: A.LOCAL.ctx })"),
    ('return new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })), { type: "module" });', 'return new Worker("/js/llm-worker.js", { type: "module" });'),
    ('var mem = typeof navigator.deviceMemory === "number" ? navigator.deviceMemory : null;', "var mem = MESDeskBridge.mem || null;"),
    ("prefetch(id, onProgress).then(webllm)", "prefetch(id, onProgress).then(function () { return MESAIModels.engine(id); }).then(webllm)"),
    # what the page keeps for others
    ("	var A = window.MESAI, H = window.MESHive;\n	// translations:", "	var A = window.MESAI, H = window.MESHive;\n	A.AUTO.locals = MESAIModels.keys;\n	// translations:"),
    ('var groups = { anthropic: "Claude (Anthropic)", openai: "ChatGPT (OpenAI)", openrouter: T("Cheap (DeepSeek, Qwen, Llama)"), local: T("🎁 Free, on this device") };',
     'var groups = { local: "On this computer (private)" }; if (status.known && status.chat && FREEST.on) groups.openrouter = "Online, through mes.fm (" + FREEST.perDay + " a day)";'),
    ('\'<option value="auto">\' + esc(T("✨ Auto (free first)")) + "</option>" + Object.keys(groups)', "Object.keys(groups)"),
    ("return A.MODELS[k].prov === p; }).map(function (k) {\n				if", 'return A.MODELS[k].prov === p && (p === "local" || A.MODELS[k].free); }).map(function (k) {\n				if'),
    ("T(\"not on this device\")", '"needs more memory"'),
    ('var igroups = { openrouter: T("Cheap (FLUX, Recraft, Seedream)"), openai: "ChatGPT (OpenAI)", xai: "Grok (xAI)" };', 'var igroups = { openrouter: "Online, through mes.fm" };'),
    ("return A.IMAGES[k].prov === p; }).map(function (k) { var im", "return k === A.FREE.picModel; }).map(function (k) { var im"),
    ("if (S.auto) autoStart();\n\n	/* ---------- Auto", "autoStart();\n\n	/* ---------- Auto"),
    ("LOCST.cached[id] = !!h; }); }));\n			});\n		}).then(function () { paintPrice(); }", "LOCST.cached[id] = !!h; }); }));\n			});\n		}).then(function () { LOCST.looked = true; if (!cur().msgs.length) renderLog(); paintPrice(); MESAIDesk.paint(); }"),
    # files: read here, only for the models on this computer
    ("	function addFiles(list) {\n", "	function addFiles(list) { return MESAIDesk.add(list);\n"),
    ("		box.hidden = !PEND.length;\n", "		if (window.MESAIDesk) return MESAIDesk.files(box);\n		box.hidden = !PEND.length;\n"),
    ('$("ai-attach").addEventListener("click", function () { $("ai-file").click(); });', '$("ai-attach").addEventListener("click", function () { MESDesk.call("open"); });'),
    ("var sys = A.systemFor(S.model, LANG), maxOut = m.caps[S.len];\n		var tr = ", "var sys = A.systemFor(S.model, LANG), maxOut = m.caps[S.len], hist = validTurns(c.msgs);\n		var tr = { messages: [], dropped: 0 } || "),
    ("local: true };\n		var am = { role: \"assistant\", content: \"\", at: Date.now(), pending: true, model: S.model, cost: \"local\" };", "local: true };\n		var am = { role: \"assistant\", content: \"\", at: Date.now(), pending: true, model: S.model, cost: \"local\" }; MESAIDesk.sent(c, um);"),
    ('window.AILocal.chat(ck.id, [{ role: "system", content: sys }].concat(tr.messages), maxOut, function (p) {', 'MESAIDesk.run({ id: ck.id, chat: c, q: text, sys: sys, hist: hist, max: maxOut, am: am }, function (p) {'),
    ("var k = msgKey(m, i), c = elCache.get(m);", 'var k = msgKey(m, i) + "|" + (m.step || ""), c = elCache.get(m);'),
    ("	function localErr(e) {\n", "	function localErr(e) {\n		if (e && e.plain) return e.message;\n"),
    ("if (window.AILocal) window.AILocal.stop(); });", "MESAIDesk.stop(); });"),
    ('T("Waiting for the answer…")', '(m.step ? esc(m.step) : T("Waiting for the answer…"))'),
    ("		if (A.isLocal(S.model)) return sendLocal();\n		if (!status.chat)", '		if (A.isLocal(S.model)) return sendLocal();\n		if (MESAIDesk.refuse()) return;\n		if (!status.chat)'),
    ("	function send(force) {\n		if (busy) return;\n", "	function send(force) {\n		if (busy || MESAIDesk.wait(function () { send(force); })) return;\n"),
    # the empty chat: models to choose from at the first start
    ("var freeM = A.isLocal(S.model) || A.MODELS[S.model].free;\n", "if (MESAIDesk.empty(log)) return paintChats();\n			var freeM = 1;\n"),
    ('T("<b>Ask anything.</b> This model is free. Bigger models are in the Model list under the box, each with its price shown before you send.")', "MESAIDesk.hello()"),
    ("""' <button type="button" class="ai-mini" data-ex="' + esc(T("Make a picture of a cozy cabin in the snow at night.")) + '">' + T("Make a picture") + '</button></p></div>'""", "'</p></div>'"),
    # answers are saved as files
    ("T(\"Open in:\")", '"Save as:"'), ('T("Text Viewer") + \'</button>\'', '"Text…</button>"'), ('T("Word") + \'</button>\'', '"Word…</button>"'), ('">PDF</button>\'', '">PDF…</button>\''),
    ('(R && R.texList(m.content).length ? \'<button', "(false ? '<button"), ('"Formatted, with Read aloud and Print to PDF"', '"A Markdown file: plain text that keeps its headings and lists"'),
    ("	function openIn(kind, md, el) {\n		var name = baseName(md);\n", "	function openIn(kind, md, el) {\n		var name = baseName(md); return MESAIDesk.saveAs(kind, md, el, name);\n"),
    ('var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; a.click();\n', "return MESAIDesk.save(new Blob([text], { type: type }), name);\n"),
    ("			a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);\n", "			MESAIDesk.save(blob, a.download); URL.revokeObjectURL(a.href);\n"),
    ("a.download = name; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }", "URL.revokeObjectURL(a.href); MESAIDesk.save(blob, name); }"),
    ('$("ai-export").addEventListener("click", function () { var d = $("ai-save"); d.open = true; d.scrollIntoView({ block: "nearest", behavior: "smooth" }); });', '$("ai-export").addEventListener("click", function () { MESDesk.run("save"); });'),
    ('return localStorage.getItem(ENTER_KEY) === "1";', 'return localStorage.getItem(ENTER_KEY) !== "0";'),
    # online: nothing to pay, nothing to sign
    ('if (mock) return Promise.resolve({ day: day, sig: new Array(131).join("0") });', 'return Promise.resolve({ day: day, sig: new Array(131).join("0") });'),
    ("		setBusy(true);\n		msg(T(\"Getting the exact price…\"));\n		withFileData", "		msg(FREEST.left === 0 ? \"No online messages left today. They come back at 00:00 UTC. The models on this computer have no limit.\" : \"mes.fm can't be reached. The models on this computer work without the internet.\", \"err\"); return;\n		withFileData"),
    ('T("Send free")', 'T("Send")', "*"), ('T("Create free")', 'T("Create")', "*"), ('T("🎁 Free: {n}/{m} left today"', 'T("{n}/{m} left today"'), ('T("🎁 Free: {n}/{m} pictures left today"', 'T("{n}/{m} pictures left today"'),
    ('"<b>" + T("🎁 Free") + \'</b> <span class="ai-sub">\' + T("runs on your computer") + "</span>"', '""'), ('T("🎁 Free")', '""', "*"),
    ('T("🖥️ free, on this device") + " · " + esc(modelName(m.model))', "esc(modelName(m.model))"), ('T("🎁 free") + " · " + esc(modelName(m.model))', 'esc(modelName(m.model)) + ", online"'),
    ('T("Free and private, but much weaker than the paid models: good for quick questions, drafts and simple code. Made possible by WebLLM.")', '""'),
    ('T("You can still chat for free: log in with Hive and use the free daily messages on the cheap models (DeepSeek, Qwen, Llama).")', '"Choose a smaller one under AI > Models."'),
    ('T("Use free messages") + "</button></p>"', '"Models…</button></p>"'), ('else if (a === "usefree") { S.auto', 'else if (a === "usefree") { return MESAIDesk.models(); S.auto'),
    ('T("{name} is running on your computer. Nothing you type leaves this device.", { name: esc(m.name) })', '"Running on this computer. Nothing you type or add leaves it."'),
    ('T("{name} is already downloaded ({size}, kept in this browser). It starts when you send a message.", { name: esc(m.name), size: gb(m.mb) })', '"On this computer. It starts when you send a message."'),
    ('T("{name} needs a one-time download of about <b>{size}</b>. Your browser keeps it, so next time it starts without downloading. It runs on your graphics chip: nothing you type is sent anywhere.", { name: esc(m.name), size: gb(m.mb) })', '"<b>" + esc(m.name) + "</b> needs to be downloaded once (" + gb(m.mb) + "). After that it works without the internet."'),
    ('T("Starting {name} from this browser…", { name: esc(m.name) })', '"Starting " + esc(m.name) + "… The first start takes up to a minute."'),
    ('(cached || ready) && !LOCST.loading) h +=', "false) h +="),
    ('T("🖥️ free, on this device")', '"on this computer"'),
    ('T("The models on this device', 'T("The models on this device', "?"),
    ("paintLocalPrice() {\n", "paintLocalPrice() { MESAIDesk.paint();\n"),
    ('$("ai-attach").disabled = true; $("ai-attach").title = T("This model reads text only.");', '$("ai-attach").disabled = false;'),
    ('status = { chat: !!j.chat, image: !!j.image, video: !!j.video, known: true,', "status = { chat: !!(j.chat && j.free && j.free.on), image: !!(j.image && j.free && j.free.pics), video: false, known: true,"),
    ("var o = $(\"ai-off\");\n", 'var o = $("ai-off"); root.classList.toggle("ad-pics", !!(status.known && status.image)); if (A.isLocal(S.model) || !status.known) return void (o.hidden = true); if (!status.chat) { S.model = MESAIModels.best(); fillModels(); }  o.hidden = true; return;\n'),
    ('return wm.kind === "image"', 'return wm.kind === "image"', "?"),
    ("if (window.Capacitor) return;\n		function go()", "return;\n		function go()"),
    ("	window.MESAIDebug = {", "	window.MESAIApp = { A: A, S: S, L: LOCST, R: R, $: $, esc: esc, gb: gb, cur: cur, save: save, msg: msg, log: renderLog, price: paintPrice, files: paintFiles, newChat: function () { $(\"ai-new\").click(); }, busy: function () { return busy; }, send: send, load: localLoad, put: filePut, get: fileGet, chats: paintChats, tab: showTab, title: function () { return cur().title; },\n		free: function () { return FREEST; }, status: function () { return status; }, restore: function (t) { return mergeIn(A.readBackup(t), T(\"Restored\"), A.readFolders(t)); },\n		use: function (k) { S.model = k; S.auto = false; save(); fillModels(); paintPrice(); if (!cur().msgs.length) renderLog(); }, remove: function (id) { return window.AILocal.remove(id).then(function () { LOCST.cached[id] = false; if (LOCST.loaded === id) LOCST.loaded = null; paintPrice(); }); } };\n	MESAIDesk.ready();\n	window.MESAIDebug = {"),
]


def WORDS(t):
    for a, b in (("in this browser", "in this app"), ("In this browser", "In this app"), ("this browser", "this app"), ("your browser", "this app"), ("Your browser", "This app"), ("this device", "this computer"), ("Close other tabs", "Close other programs")):
        t = t.replace(a, b)
    return t


CSS = """
#ai{position:fixed!important;inset:0;margin:0!important;padding:0!important;max-width:none!important;display:flex;flex-direction:column;background:var(--ai-panel);font-size:15px}
#ai .ai-app{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;padding:10px 12px 0}
#ai .ai-modes{flex:none;display:none}#ai.ad-pics .ai-modes{display:flex}
#ai .ai-chat:not([hidden]),#ai .ai-img:not([hidden]){flex:1 1 auto;min-height:0;display:flex;flex-direction:column;margin:0;padding:10px 12px}
#ai .ai-bar{flex:none}#ai .ai-wrap{flex:1 1 auto;min-height:0}#ai .ai-side{max-height:none!important;height:100%;overflow:auto;box-sizing:border-box}
#ai .ai-main{display:flex;flex-direction:column;min-height:0;height:100%}
#ai .ai-log{flex:1 1 auto;min-height:0!important;max-height:none!important;height:auto!important}#ai .ai-stage{flex:1 1 auto;min-height:0;overflow:auto}
#ai .ai-compose{flex:none}#ai .ai-recipes{flex:none}
#ai .ai-m{max-width:56em}#ai .ai-m--me{margin-left:auto;width:fit-content}
#ai .ai-save{flex:none;margin:.4em 0 0}
.mes-gh,.mes-grip,#ai [data-mes-grip-h],#ai #ai-brief,#ai #ai-pay,#ai #ai-off,#ai #ai-acct-card,#ai #ai-whochip,#ai #ai-payshow,#ai #ai-howbtn,#ai #ai-tab-vid,#ai #ai-vid,#ai #ai-tab-agent,#ai #ai-agt,#ai #ai-auto,#ai #ai-typ,#ai #ai-cost,#ai #ai-freeuse,#ai #ai-ifreeuse,#ai [data-det],#ai .ai-det,#ai #ai-iattach,#ai #ai-irefs,#ai #ai-hv-main,#ai .ai-rules,#ai .ai-savebox h4,#ai .ai-savebox .tu-note,#ai #ai-cloudrow,#ai #ai-open-text,#ai .ai-lang{display:none!important}
#ai .ai-msg{position:fixed;left:50%;transform:translateX(-50%);bottom:150px;z-index:30;max-width:min(46em,90vw);margin:0;box-shadow:0 6px 24px rgba(0,0,0,.35)}
#ai .ai-undo{z-index:31}
#ai [hidden]{display:none!important}
.ad-foot{flex:none;display:flex;flex-wrap:wrap;gap:.2em 1.2em;padding:.45em 16px .55em;font-size:.88em;color:var(--ai-sub)}#ai .ad-foot a{color:var(--ai-acc);font-weight:600}
.ad-hero{max-width:60em;margin:0 auto;padding:.6em .4em 1em}#ai .ad-hero h2{font-size:1.5em;margin:.2em 0 .3em;color:var(--ai-ink);text-align:center}#ai .ad-hero>p{text-align:center;color:var(--ai-sub);margin:0 0 1em}
.ad-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(18em,1fr));gap:.7em}
#ai .ad-card{border:1px solid var(--ai-line);border-radius:.8em;padding:.8em .9em;background:var(--ai-bot);color:var(--ai-ink);display:flex;flex-direction:column;gap:.35em;text-align:left}
#ai .ad-card.on{border-color:var(--ai-acc);box-shadow:0 0 0 1px var(--ai-acc)}#ai .ad-card.no{opacity:.6}#ai .ad-card b{font-size:1.08em}#ai .ad-card small{color:var(--ai-sub);font-size:.88em}#ai .ad-card p{margin:0;font-size:.93em;flex:1}
#ai .ad-card .ad-b{display:flex;align-items:center;flex-wrap:wrap;gap:.4em;margin-top:.3em}#ai .ad-card .tu-btn{min-height:32px;padding:.3em .8em;font-size:.92em}
.ad-tag{background:var(--ai-acc);color:var(--ai-acctext);border-radius:99px;font-size:.75em;padding:.1em .65em;font-weight:700;margin-left:.4em;vertical-align:.1em}
.ad-bar{display:block;height:6px;border-radius:6px;background:var(--ai-line);overflow:hidden}.ad-bar i{display:block;height:100%;background:var(--ai-acc)}
#ai .ad-pop{position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:20px}
#ai .ad-box{background:var(--ai-panel);color:var(--ai-ink);border-radius:1em;padding:1em 1.2em 1.2em;width:min(62em,100%);max-height:100%;overflow:auto;box-sizing:border-box}
#ai .ad-box h2{display:flex;justify-content:space-between;align-items:center;font-size:1.25em;margin:0 0 .6em;color:var(--ai-ink)}
#ai .ad-doc{display:inline-flex;align-items:center;gap:.4em;border:1px solid var(--ai-line);border-radius:.6em;padding:.3em .6em;background:var(--ai-bot);color:var(--ai-ink);font-size:.92em;max-width:22em}#ai .ad-doc span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#ai .ad-doc button{all:unset;cursor:pointer;padding:0 .3em;color:var(--ai-sub)}#ai .ad-doc button:hover,#ai .ad-doc button:focus-visible{color:var(--ai-ink)}
#ai #ai-new,#ai #ai-flip,#ai .ai-flip,#ai .ai-save,#ai:has(.ad-hero) #ai-local,#ai:has(.ad-hero) #ai-recipes,#ai [data-rec="color"],#ai [data-rec="thumb"]{display:none!important}
#ai pre,#ai pre *,#ai code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace!important}#ai .ai-md ol{list-style:decimal;padding-left:2em}#ai .ai-md ul{list-style:disc;padding-left:2em}#ai .ai-md li{list-style:inherit}#ai .ai-side{overflow-x:hidden}#ai .ai-curtitle{flex:1;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#ai .ai-bar{flex-wrap:nowrap}
.is-drag #ai{outline:3px solid #4f46e5;outline-offset:-3px}
"""


def after(www):
    import importlib.util, sys
    B = sys.modules.get("__main__")
    here = Path(__file__).parent
    for n in ("docs.js", "local-models.js", "ai-desk.js", "llm-worker.js"):
        shutil.copy(here / n, www / "js" / n)
    (www / "main_js").mkdir(exist_ok=True)
    shutil.copy(here / "../../../mes.fm/main_js/omml.js", www / "main_js/omml.js")   # formulas in Word files, loaded when needed
    V = www / "vendor"
    (V / "engines").mkdir()
    (V / "fonts").mkdir()
    put = lambda name, url, to: shutil.copy(B.vendor(name, url), to)
    put("web-llm.js", NPM + "@mlc-ai/web-llm@%s/lib/index.js" % WEBLLM, V / "web-llm.js")
    for e in ENGINES:
        for q in ("q4f16_1", "q4f32_1"):
            n = "%s-%s_cs1k-webgpu.wasm" % (e, q)
            put(n, LIB + n, V / "engines" / n)
    put("pdf-lib.min.js", "https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js", V / "pdf-lib.min.js")
    put("fontkit.umd.min.js", NPM + "@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js", V / "fontkit.umd.min.js")
    for f in FONTS:
        put(f, NPM + "dejavu-fonts-ttf@2.37.3/ttf/" + f, V / "fonts" / f)
