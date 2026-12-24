"""MES Timer for Mac and Windows = mes.fm/timer. The page always fills the window, its "Sound and options" card is a drawer, and what a
browser can't do (menu bar / tray, small window on top, notifications while the window is closed) comes from src/tray.js through page.js."""
import shutil

SLUG = "timer"
START = '<div class="tu" id="tm"'
CUT = ['<div class="tu-card tm-others">', '<div class="tu-seo">', '<div class="tu-card tm-onmain"']
FILES = [("timer/audio/%s.mp3" % n, "timer/audio/%s.mp3" % n) for n in ("grandfather_alarm_clock", "annoying_alarm_clock")]
BAR = "menu bar"
HTML = [
    ('data-views="cd,sw,al"', 'data-views="cd,sw,al"'),
    ('<div class="tu-label">Sound and options</div>', '<div class="dt-top"><b>Settings</b><button type="button" class="tu-btn tu-btn--ghost" id="dt-close">Done</button></div><div id="dt-box"></div><div class="tu-label">Sound and options</div>'),
    ("Works the same on laptops, phones and tablets, and keeps counting in a background tab: it reads your device&rsquo;s clock instead of counting ticks, so it never drifts.",
     "Every timer reads your computer&rsquo;s clock instead of counting ticks, so it never drifts."),
    ("Show the time in the browser tab (pick which with the tab icon on a timer)", "Show the time in the menu bar"),
    ("Keep the screen awake while running", "Keep the screen on while something runs and this window is open"),
    ("Pop-up notification when time is up", "Show a notification when time is up"),
    ("Warn me if I close this tab while a timer or alarm is set", "Warn me"),
    ("Clock face on the page", "Clock face"),
]
JS = [
    ('	var KEY = "mes-timer:v1",', '	var BAR = window.MESDeskBridge && window.MESDeskBridge.win ? "tray" : "menu bar", KEY = "mes-timer:v1",'),
    ('Show in the browser tab">\'', 'Show in the \' + BAR + \'">\'', 2),
    ("the browser tab", 'the " + BAR + "', "*"),
    ('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M3 11h18M3 7l2-3h6l2 3"/>', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M14 6.8h4"/>', "*"),
    ('(on ? "✓ " : "+ ") + PANELS[v][0]', '(on ? "✓ " : "+ ") + ({ cd: "Countdown", al: "Alarm", iv: "Intervals", ev: "Date" }[v] || PANELS[v][0])'),
    ("Browser tab: automatic", "Automatic again"),
    # settings that make sense in a program
    ("optAwake: true, optNotify: false,", "optAwake: false, optNotify: true,"), ("optLeave: true,", "optLeave: false,"),
    ("missed = [];\n", "missed = []; S.order = ORDER.slice(0);\n", "?"),
    ("sessionStorage", "localStorage", "*"),
    # the page is always as big as the window
    ("if (S.win || q.get(\"window\") === \"1\") setWin(true);", "setWin(true);"),
    ("else if (e.key === \"Escape\" && winOn && !inScreen()) setWin(false);", ""),
    ("else if (e.key === \"w\" || e.key === \"W\") setWin(!winOn);", ""),
    ('The alarm rings from your browser, so the tab has to stay open (a background tab is fine) and your computer awake. On a phone, a countdown timer with the screen kept awake is more reliable.',
     'You can close this window: the alarm still rings while MES Timer runs in the <span data-barname>menu bar</span>. A sleeping computer can\\\'t ring. <label class="tm-check"><input type="checkbox" data-opt="awakeAlarm"> Keep the computer awake while an alarm is set</label>'),
    ("<b>Keep this page open.</b> ", ""),
    ("they keep counting if you reload the page.", "they keep counting when the program is closed."),
    ("Keep at least one timer on the page", "Keep at least one timer open"),
    ("While this page was closed: ", "While MES Timer was not running: "),
    ("(not the browser window)", "(not the window)"),
    ("Your browser is blocking storage, so timers will not survive a reload.", "Your timers can't be saved on this computer right now."),
    ("Your timers and settings are saved in this browser.", "Your timers and settings are saved on this computer."),
    ("This browser cannot speak", "This computer has no voices"),
    (' on its own page">Full page ↗</a>', ' on mes.fm">mes.fm ↗</a>'),
    # ringing goes through the shell: a real notification and the small window, also when this window is closed
    ("	function notify(title) {", "	function notify(title) { if (window.MESTimerDesk) { window.MESTimerDesk.ring(ringing[ringing.length - 1], S.optNotify); return; }"),
    ("$(\"tm-opt-notify\").onchange = function () {", "$(\"tm-opt-notify\").onchange = function () { S.optNotify = this.checked; save(); return;"),
]
SHARED = {"when-parse.js": [("s.src = '/main_js/voice-input.js?v=1'; s.async = true;", "return;")]}   # speech recognition needs a browser's own service
CSS = """
:where(body.dark-mode #tm) :is(div,span,b,strong,p,li,small,label,td,th,i,em,output,legend,h2,h3,h4){color:#e6e6e6}
body.dark-mode #tm .tm-check,body.dark-mode #tm .tm-status,body.dark-mode #tm .tm-status b{color:#e6e6e6}
body.dark-mode #tm code{background:#33383f;color:#f0f0f0}
#tm .tm-presets,#tm .tu-chips{flex-wrap:wrap;overflow:visible}
#tm .tm-lay,#tm .tm-addbar__l{display:none!important}
#dt-box label:not(.tm-check){display:block;font-weight:600}
#tm .tm-sec__l{text-decoration:none}
#tm-grip,#tm .tm-arm,#tm .tm-check:has(#tm-opt-title),#tm .tm-check:has(#tm-opt-leave){display:none!important}
body.tm-win #tm{padding:.5em 1em 1.2em}
#dt-scrim{position:fixed;inset:0;z-index:99995;background:rgba(0,0,0,.35)}#dt-scrim[hidden]{display:none}
body.tm-win #tm>#tm-settings{display:none;position:fixed;top:0;right:0;bottom:0;width:min(27em,100vw);z-index:99996;margin:0;border-radius:0;overflow:auto;background:#fff;box-shadow:0 0 30px rgba(0,0,0,.35)}
body.tm-win #tm>#tm-settings.open{display:block}
body.dark-mode.tm-win #tm>#tm-settings{background:#1b1f24}
.dt-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:.8em}.dt-top b{font-size:1.25em}
#dt-box{margin:0 0 1.2em}#dt-box select{width:100%;margin:.2em 0 .6em}#dt-box .tm-check{display:flex;align-items:flex-start;gap:.5em;margin:.55em 0;line-height:1.35}#dt-box .tm-check[hidden]{display:none}#dt-box .tm-check input{flex:none;margin:.2em 0 0}#dt-box .tu-label{margin-bottom:.6em}
#tm .dt-links{display:flex;gap:.3em;align-items:center}#tm .dt-links a{font-size:.92em;font-weight:600;color:#7d4c04;text-decoration:none;padding:.35em .55em;border-radius:.4em;white-space:nowrap}#tm .dt-links a:hover{background:#fdf0dc}
body.dark-mode #tm .dt-links a{color:#f0c27a}body.dark-mode #tm .dt-links a:hover{background:#33291a}
"""


def after(www):
    p = www / "index.html"
    t = p.read_text(encoding="utf-8")
    old = "body.tm-win #tm > :not(#tm-ring):not(#tm-addbar):not(#tm-secs):not(#tm-grip):not(#tm-barbtn) {display:none !important;}"
    assert t.count(old) == 1, "timer/app.css changed: window view"
    p.write_text(t.replace(old, ""), encoding="utf-8")
    here = __import__("pathlib").Path(__file__).resolve().parent
    for n in ("trayTemplate.png", "trayTemplate@2x.png", "tray.png"):
        shutil.copy(here / "tray" / n, www / n)
