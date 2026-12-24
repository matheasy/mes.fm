"""What the MES Draw apps share (desktop-shell/apps/draw/build.py and draw-app/build-www.py): the sentences of the page that speak about a browser.
where = "computer" or "device", save = the word on the buttons that make a file."""
FILES = [("main_js/ascii-art.js", "js/ascii-art.js"), ("main_js/openverse.js", "js/openverse.js")]
CUT = []


def html(where, save):
    return [
        (' data-mes-grip="mes-draw:h" data-mes-grip-min="320"', ""),
        ("<script>try{if(!localStorage.getItem('pageMode')){document.documentElement.classList.add('page-wide')}}catch(e){}</script>", "", "?"),
        (' id="dr-xdl">⬇ Download</button>', ' id="dr-xdl">%s</button>' % save),
        ('id="dr-asctxt">&#11015; Download .txt<', 'id="dr-asctxt">Save as .txt<'), ('id="dr-ascpng">&#11015; Download PNG<', 'id="dr-ascpng">Save as PNG<'),
        ('title="Download as PNG, JPEG or SVG, copy, or open in the Photo Editor (Ctrl+E)"', 'title="Save as PNG, JPEG or SVG, or copy the picture"'),
        ("A file you can open here again later, on any computer, with every part still editable", "A file you can open again later, on any computer or phone, with every part still editable"),
    ]


def js(where):
    return [
        ('"/main_js/ascii-art.js?v=1"', '"/js/ascii-art.js"'), ('"/main_js/openverse.js?v=1"', '"/js/openverse.js"'),
        ('"Saved in this browser · "', '"Kept on this %s · "' % where), ("Could not save in this browser (private window?). Use Export → Save as .mesdraw file.", "Could not keep the drawing: the storage is full. Save it as a file."),
        ("This browser would not copy, so it was downloaded as a .txt file", "It could not be copied, so save it as a .txt file"),
        ("That is too big for this browser: try a smaller size", "That is too big for this %s: try a smaller size" % where), ("This browser can't copy pictures: use Download", "The picture could not be copied: save it instead"),
        ("Could not copy: try Download", "Could not copy: save it instead"), ("' in this browser</div>", "' on this %s</div>" % where),
        ('toast("Downloaded " + fileBase() + "-ascii.txt");', ""), ('toast("Downloaded " + fileBase() + "-ascii.png");', ""), (' toast("Downloaded " + fileBase() + "." + ext);', ""),
        ('"application/json" }), fileBase() + ".mesdraw"); toast("Saved " + fileBase() + ".mesdraw");', '"application/json" }), fileBase() + ".mesdraw");'),
        ("Could not load the picture search. Check the connection.", "The search for free pictures needs the internet. Everything else works without it."),
        ('app: "draw", folder:', 'autoSwitch: false, app: "draw", folder:'),
    ]


OPENVERSE = [('"/api/image-fetch?url="', '"https://mes.fm/api/image-fetch?url="')]
