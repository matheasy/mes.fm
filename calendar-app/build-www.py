#!/usr/bin/env python3
"""build-www.py -- assemble calendar-app/www/ (compose.py: the calendar of mes.fm/calendar + this app's reminders). Shared parts: ../office-apps/office_app.py.
Then `npx cap sync`. Never edit www/."""
import json
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path[:0] = [str(APP), str(APP.parent / "office-apps")]
import compose
import office_app as O

CFG = dict(key="calendar", web="calendar", id="fm.mes.calendar", name="MES Calendar", version="1.0", ios_id="6851872045", color="#2f5fd0", bar="#ffffff", bard="#1e2127",
           private="<b>Your reminders stay on this device.</b> No account, no ads, no tracking. Only a short link that you ask for is stored on mes.fm.")


def main():
    www = O.fresh(APP)
    p = compose.parts()
    CFG["menu"] = p["menu"] + '\n  <button type="button" class="r" onclick="MESCalApp.sheet(\'help\')">How it works</button>'
    html = p["html"].replace("{{MENU}}", '<button type="button" id="menu-btn" class="ca-last" aria-label="App menu" aria-expanded="false">%s<span>Menu</span></button>' % O.BURGER)
    for f, text in p["js"].items():
        (www / "js" / f).write_text(text, encoding="utf-8")
    shutil.copy(APP / "phone.js", www / "js" / "phone.js")
    before = 'window.MESAPP={name:"MES Calendar",folder:"MES Calendar",back:function(){return window.MESCalApp?MESCalApp.back():false;}};'
    page = O.page(CFG, p["css"], html, "body:not(.has-keys) #ca-keys{display:none}", before, ["native.js"] + p["order"][:-2] + ["phone.js"] + p["order"][-2:])
    for link in ('  <a href="https://mes.fm/calendar" target="_blank" rel="noopener">Open on mes.fm</a>\n', '  <a href="https://mes.fm/all" target="_blank" rel="noopener">More MES apps</a>\n'):
        assert page.count(link) == 1
        page = page.replace(link, "")
    O.finish(APP, CFG, page)
    ios, java = APP / "ios/App/App", APP / "android/app/src/main/java/fm/mes/calendar"
    for f in (APP / "native").iterdir():      # this app's own native files, over the shared ones
        shutil.copy(f, (ios if f.suffix == ".swift" else java) / f.name)


if __name__ == "__main__":
    main()
