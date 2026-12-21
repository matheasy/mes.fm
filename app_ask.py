#!/usr/bin/env python3
"""
app_ask.py -- shared by the apps' build-www.py: puts the pages' "Ask in words" box (mes.fm/main_js/mes-ask.js) into an app (2026-12-21).

On the website the calculator scripts load /main_js/mes-ask.js on demand and skip it inside a Capacitor app, because the file was not in
the app. enable(js) takes that check out and points the loader at the bundled copy; bundle(www) copies the file to www/js/mes-ask.js.
Everything is worked out on the phone (no server). The microphone button stays hidden in the apps (mes-ask.js checks window.Capacitor).
"""

import re
import shutil
from pathlib import Path

SRC = Path(__file__).resolve().parent / "mes.fm" / "main_js" / "mes-ask.js"
LOADER = re.compile(r'"/main_js/mes-ask\.js\?v=\d+"')
GATE = "if (!window.Capacitor) (function () {"


def enable(js: str, what: str = "script") -> str:
    n = len(LOADER.findall(js))
    if n != 1 or js.count(GATE) != 1:
        raise SystemExit("app_ask: the Ask in words loader changed in %s (loader x%d, gate x%d)" % (what, n, js.count(GATE)))
    return LOADER.sub('"js/mes-ask.js"', js.replace(GATE, "(function () {"))


def bundle(www: Path) -> None:
    shutil.copy(SRC, Path(www) / "js" / "mes-ask.js")
