#!/usr/bin/env python3
"""build-www.py -- video-app/www/ (iPhone, iPad, Android) from the built page mes.fm/video, with desktop-shell/build-www.py's builder.
Phone parts: phone/ (build.py = the changes, host.js = files and encoder, page.js = app behaviour, phone.css = layout), office-apps/native.js = save sheet,
open-with, Back. Re-run after `build_tool_apps.py --only=video --apply`, then `npx cap sync`. Never edit www/."""
import importlib.util
import shutil
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent
ROOT = APP.parent
sys.path.insert(0, str(ROOT))
import app_update  # noqa: E402

IOS_ID = "6851840033"     # the App Store record, see claude-notes/video-app.md


def load(name, p):
    s = importlib.util.spec_from_file_location(name, p)
    m = importlib.util.module_from_spec(s)
    s.loader.exec_module(m)
    return m


def main():
    B = load("shell_build", ROOT / "desktop-shell" / "build-www.py")
    js = (ROOT / "office-apps" / "native.js").read_text(encoding="utf-8")
    js = B.patch(js, [
        # a file from another app is read in pieces into the app's own storage: a long video never has to fit in memory
        ('fetch(C.convertFileSrc(x.path)).then(function (res) { return res.blob(); }).then(function (b) { return new File([b], x.name || "file", { type: mimeOf(x.name, b.type) }); })', "MESVideoHost.fromPath(x.path, x.name || \"file\", mimeOf(x.name, \"\"))"),
        ("pic = /^image\\/(png|jpe?g|gif|webp)/.test(", "pic = /^(image\\/(png|jpe?g|gif|webp)|video\\/)/.test("),
        ('if (android) document.querySelectorAll("input[type=file][accept]")', 'if (false) document.querySelectorAll("input[type=file][accept]")'),
        ("function paintLook() { var l = look(), d = l === \"dark\"", "function paintLook() { var l = \"dark\", d = l === \"dark\""),
        ("window.MESAppKeep = P ?", "window.MESAppSend = run; window.MESAppKeep = P ?"),
    ], "native.js")
    tmp = APP / "phone" / ".native.js"
    tmp.write_text(js, encoding="utf-8")
    www = APP / "www"
    B.build("video", src=APP / "phone", www=www, shell=tmp)
    tmp.unlink()
    (www / "js" / "desk.js").rename(www / "js" / "native.js")
    p = www / "index.html"
    s = p.read_text(encoding="utf-8").replace('<script src="/js/desk.js"></script>', '<script src="/js/native.js"></script>')
    s = s.replace("window.MESDeskApp=", "window.MESAPP=" + '{name:"MES Video Editor",folder:"MES Video Editor",open:function(l){return MESVideoApp.open(l)},back:function(){return MESVideoApp.back()}};window.MESDeskApp=')
    p.write_text(s, encoding="utf-8")
    shutil.copy(ROOT / "mes.fm" / "img" / "video-app-icon.png", www / "logo.png")
    app_update.inject(APP, "video", IOS_ID, "fm.mes.video")


if __name__ == "__main__":
    main()
