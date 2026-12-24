"""The inside of MES Calendar, shared by the phone app (build-www.py) and the desktop app (desktop-shell/apps/calendar/build.py): app.html + app.css + app.js + plan.js
around the month and year views of mes.fm/calendar (tool_apps_src/calendar/app.js), whose script is changed by (old, new) pairs that stop the build when the web text is gone."""
import re
from pathlib import Path

APP = Path(__file__).resolve().parent
SRC, SITE = APP.parent / "tool_apps_src", APP.parent / "mes.fm"
TABS = [("cal", "Calendar", '<path d="M4 6h16v14H4zM4 10h16M8 3.500v4M16 3.500v4"/><circle cx="12" cy="15" r="1.600" fill="currentColor"/>'),
        ("rem", "Reminders", '<path d="M6 16V10.500a6 6 0 0 1 12 0V16l1.500 2h-15zM10 20.500a2 2 0 0 0 4 0"/>'),
        ("dates", "Dates", '<path d="M4 7h16M16 3.500 19.500 7 16 10.500M20 17H4M8 13.500 4.500 17 8 20.500"/>')]
CAL = [
    ("    var GROUPS = [\n", '    var GROUPS = [\n        { id: "mine", label: "My reminders", color: "#b4235a", on: true, sec: "Yours" },\n'),
    ('var KORDER = { holiday: 0,', 'var KORDER = { mine: -1, holiday: 0,'),
    ('var raw = yearData(parse(k).y)[k] || [], merged = {}, out = [];', 'var raw = yearData(parse(k).y)[k] || [], merged = {}, out = state.groups.mine ? window.MESCalApp.day(k).slice() : [];'),
    ('if (k === tk) cls += " is-today"; if (evs.some(isHolidayEv))', 'if (k === tk) cls += " is-today"; if (evs[0] && evs[0].k === "mine") cls += " has-mine"; if (evs.some(isHolidayEv))'),
    ("""return '<li><i class="cl-dot g-' + e.gs[0] + '"></i><span><b>' + (e.icon ? e.icon + " " : "") + esc(e.t) + "</b>" """, """if (e.k === "mine") return "<li>" + MESCalApp.mine(e) + "</li>"; return '<li><i class="cl-dot g-' + e.gs[0] + '"></i><span><b>' + (e.icon ? e.icon + " " : "") + esc(e.t) + "</b>" """),
    ("""(regionTag(e) ? ' <span class="cl-tag">' + esc(regionTag(e)) + "</span>" : "") + "</span></li>"; }).join("") + "</ul>");
        else h""", """(regionTag(e) ? ' <span class="cl-tag">' + esc(regionTag(e)) + "</span>" : "") + "</span>" + (n >= 0 ? MESCalApp.bellFor(e, k) : "") + "</li>"; }).join("") + "</ul>");
        else h"""),
    ("Nothing on this day with the current filters.", "Nothing on this day."),
    ("""h.push('<div class="tu-chips"><button type="button" class="tu-chip" id="cl-d-from">""", """h.push('<div class="tu-chips">' + (n >= 0 ? '<button type="button" class="ca-b ca-p" data-new data-day="' + k + '">＋ Reminder</button>' : "") + '<button type="button" class="tu-chip" id="cl-d-from">"""),
    ("Use as “from” date", "Count from here"), ("Use as “to” date", "Count to here"), ("Copy link to this day", "Copy link"),
    ('setVal("cl-b1", state.sel); $("cl-between").open = true; renderBetween(); $("cl-between").scrollIntoView({ behavior: "smooth", block: "nearest" });', 'setVal("cl-b1", state.sel); renderBetween(); MESCalApp.show("dates");'),
    ('setVal("cl-b2", state.sel); $("cl-between").open = true; renderBetween(); $("cl-between").scrollIntoView({ behavior: "smooth", block: "nearest" });', 'setVal("cl-b2", state.sel); renderBetween(); MESCalApp.show("dates");'),
    ('if (t.id === "cl-a-go") { selectKey(t.dataset.k, true);', 'if (t.id === "cl-a-go") { MESCalApp.show("cal"); selectKey(t.dataset.k, true);'),
    ('var url = location.origin + location.pathname + "?y="', 'var url = "https://mes.fm/calendar?y="'),
    ('    function toast(msg) {', '    function toast(msg) { return MESCalApp.toast(msg);'),
    ('        try { history.replaceState(null, "", location.pathname + (isNow ? "" : "?" + p.toString())); } catch (e) {}\n', ''),
    ('new URLSearchParams(location.search), qy', 'new URLSearchParams(""), qy'),
    ('        document.title = (state.view === "year" ? y : MONTHS[m] + " " + y) + " Calendar – Moon Phases & Holidays | Math Easy Solutions";\n', ''),
    ("Hover a day for details, click it to open the month.", "Press a day to open its month."),
    ("Turn on a country below", "Choose a country under Show…"), ("No events with the current filters. Turn some on under “Show on the calendar”.", "Nothing to list. Choose more under Show…"),
    ('if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||', 'if (MESCalApp.busy() || (e.target.closest && e.target.closest("#ca-tabs")) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||'),
    ('        render(); renderBetween(); renderAdd();\n', '        window.MESCalView = { render: render, sel: function () { return state.sel; }, select: function (k) { selectKey(k, true); }, today: function () { $("cl-today").click(); }, view: function (v) { $("cl-v-" + v).click(); }, step: step };\n        renderBetween(); renderAdd(); MESCalApp.start();\n'),
]


def patch(s, pairs, what):
    for old, new in pairs:
        assert s.count(old) == 1, "%s changed (%d): %s" % (what, s.count(old), old[:140])
        s = s.replace(old, new)
    return s


def css():
    """what the calendar's page has for its tool, without the website's header and page rules"""
    head = (SITE / "calendar" / "index.html").read_text(encoding="utf-8").split("<body", 1)[0]
    out, depth, start = [], 0, 0
    text = re.sub(r"/\*.*?\*/", "", "\n".join(re.findall(r"<style[^>]*>(.*?)</style>", head, flags=re.S)[:2]), flags=re.S)
    for i, c in enumerate(text):
        depth += (c == "{") - (c == "}")
        if c == "}" and not depth:
            r = text[start:i + 1].strip()
            start = i + 1
            if not re.search(r"navbar|compact-nav|info-bar|is-stuck|\.footer|\.header|inner-container|tu-seo", r.split("{", 1)[0]):
                out.append(r)
    assert not depth
    return "\n".join(out)


def parts():
    read = lambda p: p.read_text(encoding="utf-8")
    tabs = "".join('<button type="button" role="tab" id="tab-%s" data-tab="%s" aria-controls="p-%s" aria-selected="false"><svg viewBox="0 0 24 24" aria-hidden="true">%s</svg><span>%s</span></button>' % (i, i, i, svg, n) for i, n, svg in TABS)
    cal = patch(read(SRC / "calendar/lib.js"), [], "") + "\n" + patch(read(SRC / "calendar/app.js"), CAL, "calendar/app.js")
    js = {"zone-fix.js": read(SITE / "main_js/zone-fix.js"), "select-search.js": read(SITE / "main_js/select-search.js"), "when-parse.js": patch(read(SITE / "main_js/when-parse.js"), [("if (cfg.mic !== false) mic(inp, { after: inp });", "")], "when-parse.js"),   # no speech recognition in the web views
         
          "clock.js": read(SRC / "clock/lib.js"), "reminder.js": read(SRC / "reminder/lib.js"), "plan.js": read(APP / "plan.js"), "app.js": read(APP / "app.js"), "calendar.js": cal}
    menu = '<a href="https://mes.fm/calendar" target="_blank" rel="noopener" data-web="cal">Calendar on mes.fm</a><a href="https://mes.fm/reminder" target="_blank" rel="noopener" data-web="rem">Reminders on mes.fm</a><a href="https://mes.fm/all" target="_blank" rel="noopener">More MES apps</a>'
    return dict(css=css() + "\n" + read(APP / "app.css"), html=read(APP / "app.html").replace("{{TABS}}", tabs), js=js, order=list(js), menu=menu)
