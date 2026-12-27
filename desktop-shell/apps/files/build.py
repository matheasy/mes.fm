"""MES Files for Mac and Windows = mes.fm/files (see ../../build-www.py) working on the whole computer through ../../src/files.js."""
SLUG = "files"
START = '<div class="tu fx" id="fx">'
CUT = ['<div class="tu-seo">']
HTML = []
CSS = """
#fx{position:fixed;inset:0;margin:0;padding:0;max-width:none}#fx .fx-app,#fx .fx-app:not(.mes-pfill){height:100%;min-height:0;border:0;border-radius:0}
#fx .fx-fill,#fx .fx-b--side{display:none}
@media (max-width:760px){#fx .fx-b--side{display:inline-block}}
"""


def after(www):
    import shutil
    from pathlib import Path
    shutil.copy(Path(__file__).parents[3] / "tool_apps_src" / "files" / "lib.js", www / "js" / "lib.js")   # its rules also guard src/files.js
