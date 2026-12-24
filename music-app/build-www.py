#!/usr/bin/env python3
"""build-www.py -- assemble music-app/www/ from the built pages mes.fm/chords, /metronome and /tuner (compose.py). Shared parts: ../office-apps/office_app.py.
Then `npx cap sync`. Never edit www/."""
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
sys.path[:0] = [str(APP), str(APP.parent / "office-apps")]
import compose
import office_app as O

CFG = dict(key="music", web="chords", id="fm.mes.music", name="MES Music", version="1.0", ios_id="{{IOS_ID}}", color="#5b2fb5", bar="#ffffff", bard="#1b1f24",
           private="<b>Nothing is recorded or sent.</b> The tuner listens only after you press the button, and the sound is worked out on this device. No account, no ads, no tracking.")


def main():
    www = O.fresh(APP)
    p = compose.parts()
    CFG["menu"] = p["menu"]
    html = p["html"].replace("{{MENU}}", '<button type="button" id="menu-btn" class="mu-last" aria-label="App menu" aria-expanded="false">%s<span>Menu</span></button>' % O.BURGER)
    for f, text in p["js"].items():
        (www / "js" / f).write_text(O.words(text), encoding="utf-8")
    shutil.copy(APP / "phone.js", www / "js" / "phone.js")
    before = 'window.MESAPP={name:"MES Music",folder:"MES Music",back:function(){return window.MESTabs?MESTabs.back():false;}};'
    page = O.page(CFG, p["css"], O.words(html), "", before, ["native.js", "phone.js"] + p["order"])
    page = page.replace('  <a href="https://mes.fm/chords" target="_blank" rel="noopener">MES Music on the web</a>\n', "")
    O.finish(APP, CFG, page)
    # this app's own native files, over the shared ones of the document apps
    ios, java = APP / "ios/App/App", APP / "android/app/src/main/java/fm/mes/music"
    for f in (APP / "native").iterdir():
        shutil.copy(f, (ios if f.suffix == ".swift" else java) / f.name)


if __name__ == "__main__":
    main()
