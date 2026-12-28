#!/usr/bin/env python3
"""build-www.py -- assemble notes-app/www/ from the live MES Notes (mes.fm/notes: js/notes.js). Shared parts: ../office-apps/office_app.py.

App-only: no screen recording, no cloud button and no OneNote sign-in (a phone page can't do those); a finger draws until a real pen is
used; the Apple Pencil's double tap switches to the eraser and back; a copy of all notes is written once a day into Files (iPhone:
On My iPhone > MES Notes, Android: Download/MES Notes; one file per weekday). Then `npx cap sync`."""
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path.insert(0, str(APP.parent / "office-apps"))
import office_app as O

CFG = dict(key="notes", web="notes", id="fm.mes.notes", name="MES Notes", version="1.0", ios_id="6851542052", color="#6d3fc4", bar="#f3f4f6", bard="#20232a",
           menu='<button type="button" class="r" data-app="backup">Save a copy of all notes&hellip;</button>\n  <button type="button" class="r" data-app="restore">Open a copy (.mesnotes)&hellip;</button>\n  '
                '<label class="r">Automatic copy, once a day <select id="app-daily"><option value="1">On</option><option value="0">Off</option></select></label>',
           private="<b>Your notes stay on this device.</b> Nothing is uploaded. No account, no ads, no tracking. <span id=\"app-where\"></span>")

CSS = """
#nt{height:auto !important;min-height:0 !important;border:0 !important;border-radius:0 !important;}
#nt-recbtn,#nt-recquick,#nt-recbar,#nt-recp,#nt .mes-pbtns,#nt .mes-pbtn,#nt .mes-grip,#nt [data-file=cloudopen],#nt [data-file=keep],#nt-cloudrow,#nt-filemenu .nt-mnote,#nt-dailybtn,#nt [data-app-hide],#nt-keysbtn,#nt-hidebar,#nt-panebtn{display:none !important;}
#nt-filebtn.nt-needcloud{display:inline-flex;}
#nt .nt-bar{flex:none;}
#nt .nt-scroll{overscroll-behavior:contain;}
#nt .nt-bar .nt-b{min-height:38px;}
html.is-ios #nt .nt-title{font-size:inherit;}
#menu-btn{position:sticky;left:0;z-index:12;}
@media (max-width:760px),(max-height:480px){
  #nt .nt-bar{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;} #nt .nt-bar::-webkit-scrollbar{display:none;} #nt .nt-bar>*{flex:none;}
  #nt .nt-penopt{flex-wrap:wrap;gap:4px;} #nt .nt-penopt>.nt-swatches{flex:0 1 auto;} #nt .nt-penopt>.nt-szh{flex:1 1 auto;} #nt .nt-penopt .mz-dot{display:none;} #nt .nt-penopt .nt-pohide{position:absolute;right:6px;bottom:4px;}
  #nt .nt-bar .nt-menu,#nt .nt-bar .nt-menu--r{position:fixed;left:8px !important;right:8px !important;top:auto !important;bottom:calc(var(--sb) + 8px);width:auto;max-width:none;max-height:72%;overflow:auto;z-index:90;}
  #nt .nt-pop{position:fixed !important;left:6px !important;right:6px !important;top:calc(var(--st) + 6px) !important;bottom:auto;transform:none !important;width:auto !important;max-width:none !important;max-height:calc(var(--app-h) - var(--st) - var(--sb) - 12px);overflow:auto;z-index:95;}
}
@media (max-height:480px){#nt .nt-bar{padding-top:2px;padding-bottom:2px;} #nt .nt-bar .nt-b{min-height:34px;} html.kb #nt .nt-bar:not(:focus-within){display:none;}}
html.is-print #app-main{display:none !important;} html.is-print #nt-print{margin:10mm !important;} html.is-print #nt-print ul{list-style:disc outside !important;padding-left:1.4em !important;} html.is-print #nt-print ol{list-style:decimal outside !important;padding-left:1.6em !important;} html.is-print #nt-print li{display:list-item !important;} html.is-print #nt-print,html.is-print #nt-print *{color:#111 !important;visibility:visible !important;}
"""

APP_JS = r"""
(function(){
  var $=function(i){return document.getElementById(i)}, api=window.MESNotesApp, ios=document.documentElement.classList.contains("is-ios"), DK="mes-notes:daily";
  $("app-where").textContent="The daily copy is kept in "+(ios?"the Files app: On My iPhone (or iPad) > MES Notes.":"your Downloads, folder MES Notes.");
  var d={}; try{d=JSON.parse(localStorage.getItem(DK)||"{}")||{};}catch(e){}
  $("app-daily").value=d.mode?"1":"0";
  $("app-daily").addEventListener("change",function(){ try{localStorage.setItem(DK,JSON.stringify(this.value==="1"?{mode:"app"}:{off:1}));}catch(e){} });
  document.querySelectorAll("[data-app]").forEach(function(b){ b.addEventListener("click",function(){ document.querySelector('#nt [data-file="'+b.dataset.app+'"]').click(); }); });
  // a real pen: from then on the finger scrolls and the pen writes
  if(!localStorage.getItem("mes-notes:pen")) document.addEventListener("pointerdown",function p(e){ if(e.pointerType!=="pen") return; document.removeEventListener("pointerdown",p,true); try{localStorage.setItem("mes-notes:pen","1");}catch(x){} var c=$("nt-o-finger"); if(c.checked) c.click(); },true);
  // iPhone: right after a pen is picked WebKit still uses the page's old touch-action, so the first stroke became a scroll and was cut off
  $("nt-stage").addEventListener("touchmove",function(e){ var c=$("nt").classList; if(e.touches.length===1&&e.cancelable&&c.contains("nt-inking")&&!c.contains("nt-mtype")&&e.target.closest("#nt-page")) e.preventDefault(); },{passive:false});
  // phones: with the lists open, a tap on the strip of page beside them closes them (it used to start typing under them)
  var shut=0; ["pointerdown","touchstart","mousedown","pointerup","touchend","click"].forEach(function(t){ document.addEventListener(t,function(e){
    var first=t==="pointerdown"&&innerWidth<=760&&!$("nt").classList.contains("nt-nopanes")&&e.target.closest("#nt-scroll");
    if(!first&&!(Date.now()<shut&&t!=="pointerdown")) return;
    if(first) shut=Date.now()+700;
    if(e.cancelable) e.preventDefault(); e.stopPropagation(); if(t==="click"||t==="touchend"){ shut=0; if(!$("nt").classList.contains("nt-nopanes")) $("nt-panes").click(); }
  },{capture:true,passive:false}); });
  // phones: a new page, or one picked from the list, is what the person wants to see: put the lists away
  $("nt-pagesp").addEventListener("click",function(e){ if(innerWidth<=760&&e.target.closest("#nt-addpage,.nt-pg")&&!$("nt").classList.contains("nt-nopanes")) $("nt-panes").click(); });
  // the keyboard takes most of the screen: bring the line being typed back into view when it opens or the phone is turned
  var kt=0; addEventListener("resize",function(){ clearTimeout(kt); kt=setTimeout(function(){
    var h=$("nt-scroll"), e=document.activeElement; if(!document.documentElement.classList.contains("kb")||!e||!h.contains(e)) return;
    var r=e.getBoundingClientRect(), g=getSelection(), q=g.rangeCount&&e.contains(g.anchorNode)?g.getRangeAt(0).getClientRects()[0]:null, v=h.getBoundingClientRect();
    var top=q?q.top:r.top, bot=q?q.bottom:Math.min(r.bottom,r.top+40);
    if(top<v.top+4||bot>v.bottom-6) h.scrollTop+=top-v.top-Math.max(8,(v.height-(bot-top))/2);
  },260); });
  var was=null;
  window.MESAPP.pencil=function(){ var on=document.querySelector("#nt-tools [aria-pressed=true]"), er=document.querySelector('#nt-tools [data-tool="eraser"]'); if(on===er&&was&&document.contains(was)) was.click(); else { was=on; er.click(); } };
  window.MESAPP.back=function(){
    var pop=[].filter.call(document.querySelectorAll("#nt .nt-pop:not([hidden])"),function(x){return x.offsetParent!==null||getComputedStyle(x).position==="fixed"}).pop();
    if(pop){ var c=pop.querySelector("[data-close]"); if(c){c.click(); return true;} }
    var m=[].filter.call(document.querySelectorAll("#nt .nt-menu:not([hidden])"),function(x){return x.id})[0]; if(m){ m.hidden=true; document.querySelectorAll('[aria-controls="'+m.id+'"]').forEach(function(b){b.setAttribute("aria-expanded","false")}); return true; }
    if(innerWidth<=760&&!$("nt").classList.contains("nt-nopanes")){ $("nt-panes").click(); return true; }
    if(Math.min(innerWidth,innerHeight)<=600&&!$("nt-penopt").hidden){ $("nt-pohide").click(); return true; }
    return false;
  };
})();
"""


def main():
    www = O.fresh(APP)
    css, tool = O.extract("notes", '<div class="tu nt" id="nt"')
    # the recording section of the help window, and the OneNote sign-in of the import window
    tool = re.sub(r"<section><h3>● Recording and saving</h3>.*?</section>",
                  "<section><h3>Saving</h3><ul><li>Every change is saved on this device at once.</li><li><b>📂 Open / Save</b> prints a page, saves it as a web page or PDF, saves a copy of all notes, and brings in files.</li></ul></section>", tool, count=1, flags=re.S)
    tool, n = re.subn(r'<section class="nt-impblk">\s*<h3 class="nt-h3">From OneNote</h3>', '<section class="nt-impblk" data-app-hide><h3 class="nt-h3">From OneNote</h3>', tool)
    assert n == 1, "notes import window changed"
    tool = O.patch(tool, [
        ('<button type="button" class="nt-b nt-barbtn" id="nt-hidebar"', O.MENU_BTN + '<button type="button" class="nt-b nt-barbtn" id="nt-hidebar"'),
        ("Search all notes (Ctrl+E)", "Search all notes"), ("Drop files here or pick them:", "Pick files:"), ("Drop files here or <button", "<button"), (">choose files</button>", ">Choose files</button>"),
        ("Import from OneNote, Word, PDF…", "Import Word, PDF, pictures, text…"),
        ("⬇ Download all notes (.mesnotes)", "⬇ Save a copy of all notes (.mesnotes)"),
        ("Use the Microsoft sign-in above, or in OneNote use", "In OneNote use"),
        ('<div class="nt-mh">Open my notes</div>', ""), ('<div class="nt-mh">Save these notes to your cloud</div>', ""),
        ("Paste or drop pictures.", "Paste pictures, or use ＋ Insert."), ("Right-click it (or ⋯)", "Press ⋯ on it"), ("(right-click a page or section, or the 📂 menu)", "(the 📂 menu)"),
        ("right-click a page to make it", "press and hold a page to make it"), ("Click anywhere on the page and type", "Tap the page and type"),
        ('<p class="tu-note">Recording keys (pause, start, screenshot) are set in the <b>● Record</b> window.</p>', ""),
    ], "notes/index.html")
    js = (O.SITE / "notes" / "js" / "notes.js").read_text(encoding="utf-8")
    js = O.patch(js, [
        (O.LIBS["mathjax.js"], "vendor/mathjax.js"), (O.LIBS["mammoth.js"], "vendor/mammoth.js"), ("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/", "vendor/"),
        ('"' + O.LIBS["tesseract.min.js"] + '"', '"vendor/tesseract.min.js"'),
        ('return window.Tesseract.recognize(r[1], "eng");', 'return window.Tesseract.createWorker("eng", 1, { workerPath: location.origin + "/vendor/worker.min.js", corePath: location.origin + "/vendor/tesseract-core-simd-lstm.wasm.js", langPath: location.origin + "/vendor", workerBlobURL: false, cacheMethod: "none" }).then(function (w) { return w.recognize(r[1]).then(function (x) { w.terminate(); return x; }, function (e) { w.terminate(); throw e; }); });'),
        ('"/main_js/photo-prep.js?v=3"', '"js/photo-prep.js"'),
        ('"/api/image-fetch?url="', '"https://mes.fm/api/image-fetch?url="'),
        ('"/latex?tex="', '"https://mes.fm/latex?tex="'),
        ('if (window.NTRecord) window.NTRecord(api);', '/* no screen recording in the app */'),
        # phones: people leave soon after writing, so the daily copy is made 10 s after a change, and at the next start if that did not happen
        ('dT = setTimeout(daily, 60000); });', 'dT = setTimeout(daily, 10000); }); setTimeout(daily, 8000);'),
        ('if (o.mode === "dir") job = api.kvGet("dailydir")', 'if (o.mode === "app") job = window.MESAppKeep ? makeBackup().then(function (u8) { return window.MESAppKeep(new Blob([u8]), nm); }).then(function () { return 1; }) : Promise.resolve(0); else if (o.mode === "dir") job = api.kvGet("dailydir")'),
        ("Colour strip hidden. Click the pen you are using to show it again.", "Tap the same pen again for its colour and size."),
        ("Saved in this browser.", "Saved on this device."),
        (" To have your notes on other computers, open or keep them in your cloud:", ""),
        # pictures and PDF pages fit the phone's screen too when imported (zoom in to write)
        ('var w = Math.min(r[1].w, 900), h', 'var w = Math.min(r[1].w, 900, innerWidth <= 760 ? innerWidth - 32 : 900), h'), ('name: f.name, x: 48, y: y, w: w, h: h', 'name: f.name, x: innerWidth <= 760 ? 14 : 48, y: y, w: w, h: h'),
        ('x = at.x || 48;', 'x = innerWidth <= 760 ? 14 : at.x || 48;'),
        ('h = Math.round(vp1.height * 96 / 72); api', 'h = Math.round(vp1.height * 96 / 72); if (innerWidth <= 760 && w > innerWidth - 32) { h = Math.round(h * (innerWidth - 32) / w); w = innerWidth - 32; } api'),
        ('t: "text", x: 48, y: 110, w: 720, h', 't: "text", x: innerWidth <= 760 ? 16 : 48, y: 110, w: innerWidth <= 760 ? innerWidth - 40 : 720, h'), ('t: "text", x: 48, y: 110, w: 760, h', 't: "text", x: innerWidth <= 760 ? 16 : 48, y: 110, w: innerWidth <= 760 ? innerWidth - 40 : 760, h'),
        # a new picture, video or link is never wider than the phone's screen
        ('function addBlock(b, focus) { ', 'function addBlock(b, focus) { var mw = stage.clientWidth / ui.z - 32; if (focus && b.w > mw && mw > 180) { if (b.h) b.h = Math.round(b.h * mw / b.w); b.w = Math.round(mw); b.x = scroll.scrollLeft / ui.z + 12; } '),
        ('x: 48, y: 110, w: 640, html:', 'x: 16, y: 110, w: Math.round(Math.min(620, stage.clientWidth - 44)), html:'),
        ("p.ink.push({ id: N.uid(), k: \"pen\", c: \"#d62828\"", "if (stage.clientWidth > 900) p.ink.push({ id: N.uid(), k: \"pen\", c: \"#d62828\""),
    ], "notes.js")
    js, n = re.subn(r"<h2>How it works</h2><ul>.*?</ul>", "<h2>How it works</h2><ul><li><b>Type:</b> tap anywhere on the page and start typing. Drag the bar above a box to move it.</li>"
                    "<li><b>Write:</b> pick a pen at the top and write with your finger or a pen. Tap the same pen again for its colour and size. ⌫ erases, ◌ lassos ink to move it.</li>"
                    "<li><b>Move around:</b> drag with two fingers, pinch to zoom, or pick ✋.</li>"
                    "<li><b>Add:</b> use <b>＋ Insert</b> for pictures, videos, equations and PDF pages to write on.</li>"
                    "<li><b>Lists</b> at the side holds your notebooks, sections and pages.</li>"
                    "<li>Everything is saved on this device by itself. <b>📂</b> at the end of the toolbar prints, exports and brings in files.</li></ul>", js, count=1, flags=re.S)
    assert n == 1, "welcome page changed"
    (www / "js" / "notes.js").write_text(O.words(js), encoding="utf-8")
    O.main_js(www, "select-search.js", "mini-player.js", "num-step.js", "photo-prep.js", "math-keys.js", "symbol-picker.js", "cmd-search.js")
    O.vendor(www, "mathjax.js", "mammoth.js", "pdf.min.js", "pdf.worker.min.js", "tesseract.min.js", "worker.min.js", "tesseract-core-simd-lstm.wasm.js", "eng.traineddata.gz")
    before = ('window.MESAPP={name:"MES Notes",folder:"MES Notes",open:function(files){window.NTImportFiles(files)},title:function(){var t=document.getElementById("nt-title");return t&&t.value||"Note"}};'
              '(function(){try{var U="mes-notes:ui",u=JSON.parse(localStorage.getItem(U)||"null");if(!u)localStorage.setItem(U,JSON.stringify({finger:true,panes:innerWidth>760,mdraw:true,popt:Math.min(innerWidth,innerHeight)>600}));'
              'var D="mes-notes:daily";if(!localStorage.getItem(D))localStorage.setItem(D,JSON.stringify({mode:"app"}))}catch(e){}})();')
    O.finish(APP, CFG, O.page(CFG, css, O.words(tool), CSS, before, ["native.js", "select-search.js", "mini-player.js", "num-step.js", "math-keys.js", "cmd-search.js", "symbol-picker.js", "notes.js"], APP_JS))


if __name__ == "__main__":
    main()
