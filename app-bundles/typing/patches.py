"""What the three typing pages need changed inside MES Typing Test: no public leaderboard (nothing leaves the device), results of all three tests
on one page (home.html + home-extra.js), and speech through the phone itself (tool-extra-1-speech.js)."""
from pathlib import Path

HERE = Path(__file__).resolve().parent
_LONG = [("if (store.hist.length > 300) store.hist = store.hist.slice(-300);", "if (store.hist.length > 5000) store.hist = store.hist.slice(-5000);")]
PATCH = {
    "typing-test": {
        "cut": ['<div class="tu-card tt-lb"'],
        "html": [(" Your history stays in your browser; the daily, weekly and all-time leaderboards only get what you choose to post.", " Your history stays on this device."),
                 ("<h3>Leaderboard</h3>", "<h3>New words every time</h3>"),
                 ("<p>Finish a timed test, a word-count test or a passage and you can post your name, WPM and accuracy to the <strong>daily, weekly and all-time leaderboard</strong> for that exact test (the length and difficulty form one board). Daily and weekly boards reset at 00:00 UTC; only your best score on each board counts, and you need 90% accuracy or more. Restart and Esc always give you brand-new words, so a text cannot be memorised; replaying the same text with \"Same text again\" is practice and is not ranked. Tests on your own text, weak-key practice, and tests with capitals, punctuation or numbers that do not match the difficulty are for practice and are not ranked.</p>",
                  "<p>Restart and Esc always give you brand-new words, so a text cannot be memorised. \"Same text again\" on the result repeats the one you just typed.</p>")],
        "js": _LONG + [
            ("	function lbStart() {\n", "	function lbStart() {\n		return;\n"),
            ("	function lbApi(body) { return fetch(", "	function lbApi(body) { return Promise.reject(); fetch("),
            ("	function canPost(R) { return rankable(R.c)", "	function canPost(R) { return false && rankable(R.c)"),
            ("	function postBox(R) {\n", "	function postBox(R) {\n		return \"\";\n"),
            ("	el.lbbody.addEventListener(\"click\"", "	[\"lbbody\", \"lbfilter\", \"lbperiod\", \"lbboard\", \"lbdev\", \"lbmine\", \"lbnote\", \"lb\"].forEach(function (k) { el[k] = el[k] || document.createElement(\"div\"); });\n	el.lbbody.addEventListener(\"click\""),
            # the Progress page starts a practice test for the keys that go wrong most: /typing-test?weak=eio
            ("	drawControls(); build(true); lbStart();", "	var wk = (new URLSearchParams(location.search).get(\"weak\") || \"\").replace(/[^a-z]/g, \"\"); if (wk) { T.practice = wk.split(\"\"); S.mode = \"words\"; S.len.words = 25; history.replaceState(null, \"\", location.pathname); }\n	drawControls(); build(true); lbStart();\n	window.MESTyping = { restart: restart, focus: focusIn, test: T };\n	// a keyboard without a click first (computer, tablet with a keyboard)\n	document.addEventListener(\"keydown\", function (e) { if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || T.sess.finished || document.activeElement === el.in || /^(INPUT|TEXTAREA|SELECT|BUTTON|A|SUMMARY)$/.test((document.activeElement || {}).nodeName) || e.key.length !== 1) return; focusIn(); });"),
        ],
    },
    "typing-test-transcribe": {
        "cut": ['<div class="tu-card tt-lb"'],
        "html": [("by a voice from your browser", "by a voice of your device")],
        "js": [
            ("if (store.hist.length > 200) store.hist = store.hist.slice(-200);", "if (store.hist.length > 5000) store.hist = store.hist.slice(-5000);"),
            ("	/* ---------- speech ---------- */\n", "	[\"lbbody\", \"lbfilter\", \"lbperiod\", \"lbboard\", \"lbdev\", \"lbmine\", \"lbnote\", \"lb\"].forEach(function (k) { el[k] = el[k] || document.createElement(\"div\"); });\n	/* ---------- speech ---------- */\n"),
            ("press <b>Done</b> (Ctrl+Enter).", 'press <b>Done</b>" + (document.documentElement.classList.contains("ba-touch") ? "" : " (Ctrl+Enter)") + ".'),
            ("rep: T.replays });", "rep: T.replays, secs: Math.round(r.secs) });"),
            ("	function lbStart() {\n", "	function lbStart() {\n		return;\n"),
            ("	function lbApi(body) { return fetch(", "	function lbApi(body) { return Promise.reject(); fetch("),
            ("	function canPost(R) { return ranked(R.c)", "	function canPost(R) { return false && ranked(R.c)"),
            ("	function postBox(R) {\n", "	function postBox(R) {\n		return \"\";\n"),
            ("This browser cannot read text aloud (no Web Speech API), so this test cannot run here. Chrome, Edge, Safari and most Android and iOS browsers support it.", "This device has no voice to read the text aloud. Add one in its settings (Text-to-speech) and open the app again."),
            ("\"Ranked: a passage at a preset pace, no captions, no waiting. Scores of \" + MIN_ACC + \"% accuracy or more can go on the leaderboard.\"", "\"The full test: a passage at a steady pace, no captions, no waiting.\""),
            ("\"Practice only: the leaderboard takes the passage test with Wait for me, Captions and Strict off.\"", "\"Practice: change what you like. The full test is a passage without Wait for me and Captions.\""),
        ],
    },
    "typing-test-voice": {
        "cut": ['<div class="tu-card tt-lb"'],
        "html": [(" and the leaderboard is kept apart from the keyboard tests.", " and the results are kept apart from the keyboard tests."),
                 ("your browser's <strong>speech recognition (dictation)</strong>", "your device's <strong>speech recognition (dictation)</strong>"),
                 (" A score needs <strong>90% accuracy</strong> to be posted to the leaderboard. Scores are reported by your own browser, so treat the board as for fun.", " Aim for <strong>90% accuracy</strong> before you speed up."),
                 ("What the computer heard", "What your device heard"),
                 ("<h3>Tips and browser support</h3>", "<h3>Tips</h3>"),
                 ("<li>Speech recognition works in <strong>Chrome, Edge and Safari</strong> (desktop and phone). Firefox does not support it yet. On Chrome the audio is processed by Google's speech service; this page never records or stores it.</li>",
                  "<li>Your phone or tablet turns the speech into text, with its own speech recognition. It may use the internet for that. This app never records, stores or sends your voice.</li>")],
        "js": [
            ("	function lbStart() {\n", "	function lbStart() {\n		return;\n"),
            ("	function lbApi(body) { return fetch(", "	function lbApi(body) { return Promise.reject(); fetch("),
            ("(canPost(R) ? postBox(R) : '<div class=\"tt-post\"><span class=\"tu-note\">' + (r.acc < MIN_ACC ? \"Leaderboard scores need \" + MIN_ACC + \"% accuracy or more.\" : \"\") + \"</span></div>\")", "\"\""),
            ("	el.lbfilter.addEventListener(\"input\"", "	[\"lbbody\", \"lbfilter\", \"lbperiod\", \"lbboard\", \"lbmine\", \"lbnote\", \"lb\"].forEach(function (k) { el[k] = el[k] || document.createElement(\"div\"); });\n	el.lbfilter.addEventListener(\"input\""),
            ("Over 90% accuracy gets your score on the leaderboard.", "Aim for more than 90% before you speed up."),
            ("status(\"Done. Your score is below.\", false);", "try { var hs = JSON.parse(localStorage.getItem(\"mes-voicetest:hist\") || \"[]\"); hs.push({ ts: Date.now(), len: S.len, strict: +S.strict, wpm: Math.round(r.wpm * 10) / 10, acc: Math.round(r.acc * 10) / 10, secs: Math.round(secs) }); localStorage.setItem(\"mes-voicetest:hist\", JSON.stringify(hs.slice(-5000))); } catch (e) {}\n		status(\"Done. Your score is below.\", false);"),
            ("This browser can't do speech recognition. Try Chrome, Edge or Safari.", "This device has no speech recognition."),
            ("The microphone is blocked. Allow it in the address bar (the camera / lock icon), then press Start again.", "The microphone or speech recognition is not allowed. Turn both on for MES Typing Test in the settings of your device, then press Start again."),
            ("Speech recognition needs an internet connection (the browser sends the audio to its speech service).", "Speech recognition on this device needs an internet connection. The other two tests work without."),
            ("That language is not supported by this browser.", "This device can't recognise that language. Choose another accent above."),
            ("\"Speech recognition isn't available in this browser. Open this page in Chrome, Edge or Safari. (Firefox does not support it yet.)\"", "\"This device has no speech recognition, so this test can't run here. The other two tests work.\""),
            ("\"Chrome sends your audio to Google's speech service to turn it into text (Safari uses Apple's). This page never records or stores audio.\"", "\"Your device turns the speech into text itself, and may use the internet for it. This app never records, stores or sends your voice.\""),
        ],
    },
}
CSS = """
#main-content .tt-hist,#main-content .tt-pbar{display:none!important}
html.ba-touch .tt-keys{display:none!important}
/* while a listening or speaking test runs, only the test is on the screen */
html.ty-run .ty-opts{display:none!important}
.ty-opts{margin:0 0 .5em}.ty-opts>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;gap:.5em;font-weight:700;color:inherit;list-style:none}.ty-opts>summary::-webkit-details-marker{display:none}.ty-opts>summary::after{content:"\\25BE";color:var(--accent)}.ty-opts[open]>summary::after{content:"\\25B4"}.ty-opts>summary>span{color:inherit}
@media (min-width:900px) and (min-height:700px){.ty-opts>summary{display:none}}
html.ba-typing.ba-touch #main-content .tc-in{min-height:0;height:max(5.5em,calc(var(--see,100dvh) - 17em - env(safe-area-inset-top,0px)))}
#ba-bar #ba-fav{display:none!important}
html.ba-typing.ba-touch #main-content :is(.tt-topbar,.tt-hint){display:none!important}
@media (max-width:640px){#main-content .tt-main{padding:.7em .8em}}
@media (max-height:520px){html.ba-typing.ba-touch #ba-bar{display:none}html.ba-typing.ba-touch #main-content .tc-in{height:max(4.5em,calc(var(--see,100dvh) - 9em - env(safe-area-inset-top,0px)))}}
"""
for _p in PATCH.values():
    _p["css"] = CSS


def EXTRA(b):
    """the maths of the Progress page, and the list of tests of this build"""
    (b.www / "bundle" / "home-extra-lib.js").write_text((HERE / "progress-lib.js").read_text(encoding="utf-8"), encoding="utf-8")
