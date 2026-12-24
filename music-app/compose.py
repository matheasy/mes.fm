"""The inside of MES Music, shared by the phone app (build-www.py) and the desktop app (desktop-shell/apps/music/build.py):
the three BUILT web pages (mes.fm/chords, /metronome, /tuner) as three tabs of one page.

parts() -> dict(css, html, js = {file: text}, order). The web sources are never edited: each change is a (old, new) pair that stops the
build when the web text is gone, so look at the web change and rewrite the pair."""
import re
from pathlib import Path

APP = Path(__file__).resolve().parent
SITE = APP.parent / "mes.fm"
TOOLS = [("chords", "ch", "Chords", "Chords & Scales"), ("metronome", "mm", "Metronome", "Metronome"), ("tuner", "tn", "Tuner", "Tuner")]
ICON = {
    "ch": '<path d="M4 5h16v14H4zM9.3 5v14M14.7 5v14"/><path d="M8 5h2.6v7H8zM13.4 5H16v7h-2.6z" fill="currentColor"/>',
    "mm": '<path d="M9 3h6l4 18H5zM7 15h10M12 15l5-9"/>',
    "tn": '<path d="M3 17a9 9 0 0 1 18 0M12 17l3-8"/><circle cx="12" cy="17" r="1.6" fill="currentColor"/>',
}


def patch(s, pairs, what):
    for old, new in pairs:
        assert old in s, "%s changed: %s" % (what, old[:140])
        s = s.replace(old, new)
    return s


def box(html, start):
    i, depth = html.index(start), 0
    tag = re.match(r"<(\w+)", start).group(1)
    for m in re.finditer(r"<(/?)%s\b" % tag, html[i:]):
        depth += -1 if m.group(1) else 1
        if not depth:
            return html[i:html.index(">", i + m.start()) + 1]
    raise SystemExit("no end of " + start)


# one kit for three tools: the screen stays on while ANY of them wants it, and the three volume sliders are one volume
KIT = [
    ('	K.awake = function (on) { want = on;', '	var holds = {}; K.tool = function (id) { var k = Object.create(K); k.awake = function (on) { holds[id] = on; K.awake(Object.keys(holds).some(function (x) { return holds[x]; })); }; return k; };\n'
     '	K.awake = function (on) { want = on; if (window.MESPhoneAwake) return window.MESPhoneAwake(on);'),
    ('localStorage.setItem(VK, String(K.vol)); } catch (e) { /* no storage */ } });', 'localStorage.setItem(VK, String(K.vol)); } catch (e) { /* no storage */ } vols.forEach(function (x) { if (x !== inp) x.value = inp.value; }); if (window.MESBeat) window.MESBeat.volume(K.vol * K.vol); }); vols.push(inp);'),
    ('	K.volume = function (inp)', '	var vols = []; K.volume = function (inp)'),
    ('return location.origin + location.pathname + (s ? "?" + s : ""); }', 'return "https://mes.fm/" + key.replace(/^mes-|:.*$/g, "") + (s ? "?" + s : ""); }'),
    ('new URLSearchParams(location.search), linked', 'new URLSearchParams(""), linked'),
    ('document.fullscreenElement || document.querySelector(".mu-app.mes-pfill") || document.querySelector(".tu"); if (toast.parentNode', 'document.getElementById("mu-tabs-root"); if (toast.parentNode'),
    ("This browser has no sound for web pages", "The sound could not start"),
]
KEYS = ('document.addEventListener("keydown", function (e) {', 'document.addEventListener("keydown", function (e) { if (root.hidden || document.querySelector(".mu-sheet.open")) return;')
CHORDS = [
    KEYS, ("K = window.MESKitM, root", 'K = window.MESKitM && window.MESKitM.tool("ch"), root'),
    ("The page tells you what the chord is called.", "The app tells you what the chord is called."),
    # MIDI keyboards: the button and the sentence of the help hide where the system has no MIDI for the app (iPhone)
    ('$("ch-midi").hidden = true;', '{ $("ch-midi").hidden = true; document.querySelectorAll(".mu-midi").forEach(function (e) { e.hidden = true; }); }'),
    ("The browser did not allow MIDI", "MIDI keyboards are not allowed on this device"),
    ('if (m != null) up(m + oct * 12); });', 'if (m != null && !root.hidden) up(m + oct * 12); });'),
]
METRO = [
    KEYS, ("K = window.MESKitM, root", 'K = window.MESKitM && window.MESKitM.tool("mm"), root'),
    ("L = Math.min(h - 34, w * 0.62)", "L = Math.min(h - 34, w * 0.95)"), ('["flash", "Big number"]', '["flash", "Number"]'),
    ("gap: false, g0: 2,", "gap: false, scr: true, mix: false, g0: 2,"),
    # --- the phone plays the clicks itself (window.MESBeat = phone.js); the page keeps count beside it and shows the picture ---
    ("	/* ---------- player ---------- */\n", """	/* ---------- player ---------- */
	var N = window.MESBeat || null, given = -1, curL = null, sent = "";
	function sendPlan() { curL = live(); sent = JSON.stringify(curL) + S.end + S.e0; N.plan(MESBeatPlan.make({ __proto__: T, next: rawNext }, cur, curL, S.end ? t0 + S.e0 * 60 : 0, given)); }
	function tickN() {
		if (!on) return; var t = N.now(), n = 0, last = given; if (t == null) return; var far = t + N.ahead() + 0.15;
		while (n++ < 4e5) { if (!nextEv) nextEv = (last < t - 6 ? rawNext : T.next)(cur, curL); if (nextEv.t > far) break; seen.push(nextEv); last = given = nextEv.t; nextEv = null; }
		for (n = 0; seen.length - n > 2 && seen[n + 1].t < t - 0.4;) n++; if (n) seen.splice(0, n);
		if (S.end && t - t0 > S.e0 * 60) finish();
	}
	function retakeN() { if (!on || !cur) return; tickN(); if (!on || sent === JSON.stringify(live()) + S.end + S.e0) return; if (nextEv && snap) { cur = JSON.parse(snap); nextEv = null; } sendPlan(); }
	function finish() { stop(); say("Done: " + S.e0 + (S.e0 === 1 ? " minute" : " minutes") + " of practice."); }
	function startN() {
		on = true; t0 = 0.15; cur = T.make(t0, live()); nextEv = null; given = -1; seen = []; now = null; sent = "";
		N.start({ sounds: ["hi", "mid", "lo", "sub", "poly"].map(function (p) { return T.sound(S.snd, p, N.rate); }), volume: K.vol * K.vol, mix: S.mix, text: S.b + " beats per minute" }).catch(function (e) { stop(); K.toast("The sound could not start" + (e && e.message ? ": " + e.message : "")); });
		sendPlan(); wake(true); K.awake(S.scr); btn(); loop();
	}
	if (N) N.onStop = function (why) { if (!on) return; if (why === "end") return finish(); stop(); if (why === "headphones") say("Stopped: the headphones were unplugged."); else if (why === "call") say("Stopped by another app or a call."); };
"""),
    ("	function tick() {\n		if (!on) return;", "	function tick() {\n		if (!on) return; if (N) return tickN();"),
    ("	function start() {\n		var ac", "	function start() {\n		if (on) return; if (N) return startN();\n		var ac"),
    ("tick(); K.awake(true); btn(); loop();", "tick(); K.awake(S.scr); btn(); loop();"),
    ("var t = K.ac().currentTime; on = false; wake(false);", "var t = N ? 0 : K.ac().currentTime; on = false; wake(false); if (N) N.stop();"),
    ("function retake() { if (!on) return;", "function retake() { if (N) return retakeN(); if (!on) return;"),
    ("var ac = K.ac(); if (!on || !ac) return null; var t = ac.currentTime - (ac.outputLatency > 0 && ac.outputLatency < 0.5 ? ac.outputLatency : ac.baseLatency || 0),",
     "var ac = K.ac(); if (!on || !ac && !N) return null; var t = N ? N.now() : ac.currentTime - (ac.outputLatency > 0 && ac.outputLatency < 0.5 ? ac.outputLatency : ac.baseLatency || 0),"),
    ("function (v) { S.snd = v; if (K.audio()) {", "function (v) { S.snd = v; if (on && N) N.sounds([\"hi\", \"mid\", \"lo\", \"sub\", \"poly\"].map(function (p) { return T.sound(S.snd, p, N.rate); })); else if (K.audio()) {"),
    ("if (on) { S.tr = false; sounds(); }", "if (on) { S.tr = false; if (N) N.sounds([\"hi\", \"mid\", \"lo\", \"sub\", \"poly\"].map(function (p) { return T.sound(S.snd, p, N.rate); })); else sounds(); }"),
    ('window.addEventListener("pagehide", function () { stop(); });', 'window.addEventListener("pagehide", function () { stop(); });\n'
     '	$("mm-scr").checked = S.scr; $("mm-scr").addEventListener("change", function () { S.scr = this.checked; if (on) K.awake(S.scr); st.save(); });\n'
     '	$("mm-mix").checked = S.mix; $("mm-mixw").hidden = !N; $("mm-mix").addEventListener("change", function () { S.mix = this.checked; if (N) N.mix(S.mix); st.save(); });\n'
     '	window.MESMetroApp = { stop: stop, start: start, toggle: function () { if (on) stop(); else start(); }, on: function () { return on; }, tap: function () { tap(); }, step: function (d) { setB(S.b + d); } };'),
    ("b.textContent = on ?", 'document.body.classList.toggle("beat-on", on); b.textContent = on ?'),
    ('$("mm-app").scrollIntoView({ block: "start", behavior: K.reduced ? "auto" : "smooth" });', "MESTabs.closeAll();"),
]
MM_NEW = """<div class="mu-box"><span class="mu-l">While it plays</span><label class="mu-ck"><input type="checkbox" id="mm-scr"> Keep the screen on</label>
					<label class="mu-ck" id="mm-mixw"><input type="checkbox" id="mm-mix"> Let music from other apps play along</label></div>
				<div class="mu-box mu-row"><button type="button" class="mu-b" id="mm-link">"""
TUNER = [
    KEYS, ("K = window.MESKitM, root", 'K = window.MESKitM && window.MESKitM.tool("tn"), root'),
    ("demoOff(); hushRef(); asking = true;", "demoOff(); hushRef(); if (window.MESMetroApp) MESMetroApp.stop(); asking = true;"),
    ("<b>This browser gives web pages no microphone.</b> Open mes.fm/tuner in Safari, Chrome, Edge or Firefox. You can still press", "<b>There is no microphone here.</b> You can still press"),
    ("<b>The microphone is blocked for this page.</b> Press the icon at the left of the address bar, allow the microphone, then try again. If it stays blocked, allow your browser in the microphone settings of your phone or computer. You can still press a string to hear its note and tune by ear.",
     "<b>MES Music may not use the microphone.</b> Allow it in the settings of this device, then try again. <button type='button' class='mu-b' data-mes='mic-settings'>Open settings</button> You can still press a string to hear its note and tune by ear."),
    ('document.addEventListener("visibilitychange", function () { if (document.hidden) {', 'window.addEventListener("mes-tab", function () { if (root.hidden) { hushRef(); demoOff(); if (stream) { micOff(); $("tn-say").textContent = "The microphone was turned off when you left the tuner."; } } }); document.addEventListener("visibilitychange", function () { if (document.hidden) {'),
    ("The microphone was turned off when you left the page.", "The microphone was turned off when you left the app."),
    ('$("tn-app").scrollIntoView({ block: "start", behavior: K.reduced ? "auto" : "smooth" });', "MESTabs.closeAll();"),
]


def rules(text):
    """top-level rules of a style sheet (an @media block is one rule)"""
    text, out, depth, start = re.sub(r"/\*.*?\*/", "", text, flags=re.S), [], 0, 0
    for i, c in enumerate(text):
        depth += (c == "{") - (c == "}")
        if c == "}" and not depth:
            out.append(text[start:i + 1].strip())
            start = i + 1
    assert not depth, "braces of a page's CSS do not match"
    return out


def css():
    """the shared page CSS once, then what each page has of its own, its colours held to its own root"""
    out, seen = [], set()
    for i, (slug, rid, _, _) in enumerate(TOOLS):
        head = (SITE / slug / "index.html").read_text(encoding="utf-8").split("<body", 1)[0]
        for part in re.findall(r"<style[^>]*>(.*?)</style>", head, flags=re.S)[:2]:
            for r in rules(part):
                sel = r.split("{", 1)[0]
                if r in seen or re.search(r"navbar|compact-nav|info-bar|is-stuck|\.footer|\.header|inner-container", sel):
                    continue
                seen.add(r)
                if re.match(r"(html )?(body\.dark-mode )?\.tu\s*$", sel.strip()) and "--" in r:      # the tool's colours: only inside its own tab
                    r = sel.replace(".tu", "#%s.tu" % rid) + r[len(sel):]
                out.append(r)
    return "\n".join(out)


def tool(slug, rid, title):
    html = (SITE / slug / "index.html").read_text(encoding="utf-8")
    t = box(html, '<div class="tu mu" id="%s">' % rid)
    t = re.sub(r"<script\b.*?</script>", "", t, flags=re.S)
    seo = box(t, '<div class="tu-seo">')
    t = t.replace(seo, "").replace(box(t, '<nav class="mu-nav"'), "")
    for b in re.findall(r"<div class=\"mes-(?:deskcard|appcard)\"", t):
        t = t.replace(box(t, b), "")
    # Help is a window of its own: the short help, then the page's text without the parts about browsers and the links
    h = box(t, '<div class="mu-help" id="%s-help"' % rid)
    t = t.replace(h, "")
    seo = re.sub(r"<p>More:.*?</p>", "", seo, flags=re.S)
    if rid == "mm":
        t = patch(t, [('<div class="mu-box mu-row"><button type="button" class="mu-b" id="mm-link">', MM_NEW)], slug)
        seo = re.sub(r"<h4>Does it keep running in another tab.*?</p>", "", seo, flags=re.S)
        seo = patch(seo, [("Every click is placed on the clock of the sound card, not on the timer of the page, so the clicks stay even when the browser is busy.", "Every click is placed on the clock of the sound itself, so the clicks stay even when the device is busy."), ("Online metronome: keep a steady beat", "Keep a steady beat")], slug)
    if rid == "ch":
        seo = patch(seo, [(" A MIDI keyboard can, in Chrome, Edge and Firefox. Safari does not offer MIDI to web pages.", '<span class="mu-midi"> A MIDI keyboard can.</span>')], slug)
    if rid == "tn":
        seo = re.sub(r"<h4>The microphone does not work.*?</p>", "", seo, flags=re.S)
        seo = patch(seo, [("The page looks at the last fraction", "The app looks at the last fraction"), ("Tune a guitar, bass, ukulele or violin online", "Tune a guitar, bass, ukulele or violin")], slug)
    seo = re.sub(r'<a href="/[^"]*">(.*?)</a>', r"\1", seo, flags=re.S).replace("this page", "this app").replace("This page", "This app")
    seo = seo.replace('class="tu-seo"', 'class="tu-seo mu-more"')
    t = re.sub(r'title="Copy[^"]*"', "", t)
    i = t.rindex("</section>") + len("</section>")
    sheet = '<div class="mu-sheet" id="%s-hsheet" role="dialog" aria-label="%s: help"><div class="mu-sh-in"><div class="mu-sh-top"><b>%s</b><button type="button" class="mu-b" data-close>Close</button></div>%s%s</div></div>' % (rid, title, title, h, seo)
    return t[:i] + sheet + t[i:]


def js():
    out = {}
    for slug, rid, _, _ in TOOLS:
        s = (SITE / slug / "js" / (slug + ".js")).read_text(encoding="utf-8")
        i = s.index("/* MESKitM: page helpers")
        j = s.index("window.MESKitM = K;\n})();", i) + len("window.MESKitM = K;\n})();")
        if slug == "chords":
            out["kit.js"] = patch(s[i:j], KIT, "kit.js")
        s = s[:i] + s[j:]
        out[slug + ".js"] = patch(s, {"chords": CHORDS, "metronome": METRO, "tuner": TUNER}[slug], slug + ".js")
    for f in ("app.js", "beat-plan.js"):
        out[f] = (APP / f).read_text(encoding="utf-8")
    for f in ("select-search.js", "mic-pick.js"):
        out[f] = (SITE / "main_js" / f).read_text(encoding="utf-8")
    return out


def parts():
    tabs = "".join('<button type="button" class="mu-tab" role="tab" id="tab-%s" data-tab="%s" aria-controls="%s"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">%s</svg><span>%s</span></button>' % (r, r, r, ICON[r], n) for _, r, n, _ in TOOLS)
    html = '<div id="mu-tabs-root"><div id="mu-panes">%s</div><nav id="mu-tabs" role="tablist" aria-label="MES Music">%s{{MENU}}</nav></div>' % ("\n".join(tool(s, r, t.replace("&", "&amp;")) for s, r, _, t in TOOLS), tabs)
    menu = "".join('<a href="https://mes.fm/%s" target="_blank" rel="noopener" data-web="%s">%s on mes.fm</a>' % (s, r, t.replace("&", "&amp;")) for s, r, _, t in TOOLS) + '<a href="https://mes.fm/all" target="_blank" rel="noopener">More MES apps</a>'
    return dict(css=css() + "\n" + (APP / "app.css").read_text(encoding="utf-8"), html=html, menu=menu, js=js(), order=["select-search.js", "mic-pick.js", "kit.js", "beat-plan.js", "app.js", "chords.js", "metronome.js", "tuner.js"])
