#!/usr/bin/env python3.14
"""
phone.py <key> [--new] -- the phone app <key>-app/ of a bundle (app-bundles/<key>/).

  --new   makes the project once, from text-app/ (the plainest of our Capacitor apps): names, ids, colours, no file types, icons and
          start pictures from app-bundles/<key>/icon.png. Then: cd <key>-app && npm ci && npx cap sync
  bundle.json "phone" (optional): "mic" / "cam" = the sentence iPhones show when a tool asks for the microphone / camera; "speak": true = voices for
          Android (native-extra/SpeechPlugin.java); "share": [mime types] = Android's share sheet and the menu of selected text;
          "types": [[name, [UTI]]] = files iPhones offer the app for
  always  writes <key>-app/www/ (bundle.py), the shared Swift / Java files (native/), the version of bundle.json and the update note

Not in Git: www/ (made from the pages in half a minute).
"""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path[:0] = [str(ROOT), str(HERE)]
OLD = ROOT / "text-app"
rgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def new(key, C, app):
    if app.exists():
        raise SystemExit("%s is there already" % app.name)
    files = subprocess.run(["git", "ls-files", "text-app"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
    pkg, name = C["id"], C["name"]
    old = json.loads((OLD / "capacitor.config.json").read_text())
    for f in files:
        r = f[len("text-app/"):]
        if re.match(r"(www|store|icons|assets)/|app\.js$|build-www\.py$", r) or re.search(r"/res/(mipmap|drawable)[^/]*/.*\.png$|Assets\.xcassets/.*\.png$|/(fm/mes/text)/", r):
            continue
        out = app / r
        out.parent.mkdir(parents=True, exist_ok=True)
        try:
            t = (ROOT / f).read_text(encoding="utf-8")
        except UnicodeDecodeError:
            shutil.copy(ROOT / f, out)
            continue
        t = t.replace(old["appId"], pkg).replace(old["appName"], name).replace("text-app", app.name)
        if r.endswith("AndroidManifest.xml"):   # opens no files
            t = re.sub(r"\n            <intent-filter>(?:(?!</intent-filter>).)*?action\.(?:VIEW|SEND)\b.*?</intent-filter>", "", t, flags=re.S)
            assert t.count("<intent-filter>") == 1
        if r.endswith("Info.plist"):
            t = re.sub(r"\t<key>CFBundleDocumentTypes</key>\n\t<array>.*?\n\t</array>\n", "", t, flags=re.S)
            t = re.sub(r"\t<key>LSSupportsOpeningDocumentsInPlace</key>\n\t<false/>\n", "", t)
            assert "CFBundleDocumentTypes" not in t and "NSPhotoLibraryAddUsageDescription" in t
        if r.endswith("project.yml"):
            t = re.sub(r'CURRENT_PROJECT_VERSION: "\d+"', 'CURRENT_PROJECT_VERSION: "1"', t)
        out.write_text(t, encoding="utf-8")
        shutil.copymode(ROOT / f, out)
    cfg = dict(appId=pkg, appName=name, webDir="www", ios=dict(contentInset="never", backgroundColor=C["bar"]), android=dict(backgroundColor=C["bar"]),
               plugins=dict(SystemBars=dict(insetsHandling="disable", style="DARK")))
    (app / "capacitor.config.json").write_text(json.dumps(cfg, indent=2) + "\n")
    ig = (app / ".gitignore").read_text()
    (app / ".gitignore").write_text("www/\n" + "".join(x for x in ig.splitlines(True) if not x.startswith("www/")))
    (app / "build-www.py").write_text('#!/usr/bin/env python3.14\n"""%s: www/ is made by app-bundles/phone.py (config: app-bundles/%s/). Then npx cap sync."""\nimport subprocess\nfrom pathlib import Path\n\n'
                                      'subprocess.run(["python3.14", str(Path(__file__).resolve().parent.parent / "app-bundles" / "phone.py"), "%s"], check=True)\n' % (name, key, key))


def art(key, C, app):
    """what @capacitor/assets makes all icons and start pictures from"""
    from PIL import Image
    a = app / "assets"
    a.mkdir(exist_ok=True)
    im = Image.open(HERE / key / "icon.png").convert("RGB").resize((1024, 1024), Image.LANCZOS)
    for n in ("icon-only", "icon"):
        im.save(a / (n + ".png"), optimize=True)
    ad, k = im, C.get("icon_scale", 1)   # Android cuts icons round: "icon_scale" 0.8 leaves room for the corners, the edge of the picture is drawn on outwards
    if k < 1:
        from PIL import ImageFilter
        w = round(1024 * k)
        m = (1024 - w) // 2
        small = im.resize((w, w), Image.LANCZOS)
        ad = small.transform((1024, 1024), Image.AFFINE, (1, 0, -m, 0, 1, -m))
        for box, size, at in (((0, 0, w, 1), (w, m), (m, 0)), ((0, w - 1, w, w), (w, 1024 - m - w), (m, m + w))):
            ad.paste(small.crop(box).resize(size), at)
        for x, wd, at in ((m, m, 0), (m + w - 1, 1024 - m - w, m + w)):
            ad.paste(ad.crop((x, 0, x + 1, 1024)).resize((wd, 1024)), (at, 0))
        soft = ad.filter(ImageFilter.GaussianBlur(24))
        soft.paste(small, (m, m))
        ad = soft
    ad.save(a / "icon-background.png", optimize=True)
    Image.new("RGBA", (1024, 1024), (0, 0, 0, 0)).save(a / "icon-foreground.png", optimize=True)
    from PIL import ImageDraw
    mask = Image.new("L", (600, 600), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, 599, 599), 134, fill=255)
    for n in ("splash", "splash-dark"):
        s = Image.new("RGB", (2732, 2732), rgb(C["bar"]))
        s.paste(im.resize((600, 600), Image.LANCZOS), (1066, 1066), mask)
        s.save(a / (n + ".png"), optimize=True)
    # Assets.xcassets (Contents.json is in Git): the pictures it names
    x = app / "ios" / "App" / "App" / "Assets.xcassets"
    for j in x.rglob("Contents.json"):
        for i in json.loads(j.read_text()).get("images", []):
            if i.get("filename"):
                (im if "AppIcon" in str(j) else Image.open(a / "splash.png")).save(j.parent / i["filename"])


def between(t, name, text, before):
    """a marked block of a manifest or plist that is written anew each time"""
    a, b = "<!-- %s (phone.py) -->" % name, "<!-- /%s -->\n" % name
    t = re.sub(r"[ \t]*" + re.escape(a) + ".*?" + re.escape(b), "", t, flags=re.S)
    if not text:
        return t
    i = t.index(before)
    i = t.rindex("\n", 0, i) + 1
    return t[:i] + a + "\n" + text + b + t[i:]


def features(C, app):
    """what the operating systems have to know about a bundle that listens, looks, speaks or takes things from other apps"""
    from xml.sax.saxutils import escape
    P = C.get("phone", {})
    m = app / "android/app/src/main/AndroidManifest.xml"
    t = m.read_text(encoding="utf-8")
    use = "".join('    <uses-permission android:name="android.permission.%s" />\n' % x for x in (["RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS"] if P.get("mic") else []) + (["CAMERA"] if P.get("cam") else []))
    use += "".join('    <uses-feature android:name="android.hardware.%s" android:required="false" />\n' % x for x in (["microphone"] if P.get("mic") else []) + (["camera", "camera.autofocus"] if P.get("cam") else []))
    if P.get("speak"):
        use += '    <queries><intent><action android:name="android.intent.action.TTS_SERVICE" /></intent></queries>\n'
    t = between(t, "permissions", use, "</manifest>")
    share = ""
    if P.get("share"):
        share = '            <intent-filter>\n                <action android:name="android.intent.action.SEND" />\n                <action android:name="android.intent.action.SEND_MULTIPLE" />\n                <category android:name="android.intent.category.DEFAULT" />\n' + "".join('                <data android:mimeType="%s" />\n' % x for x in P["share"]) + "            </intent-filter>\n"
        share += '            <intent-filter>\n                <action android:name="android.intent.action.PROCESS_TEXT" />\n                <category android:name="android.intent.category.DEFAULT" />\n                <data android:mimeType="text/plain" />\n            </intent-filter>\n'
    m.write_text(between(t, "share", share, "</activity>"), encoding="utf-8")
    f = app / "ios/App/App/Info.plist"
    t = between(f.read_text(encoding="utf-8"), "features", "", "")
    for k, w in (("mic", "NSMicrophoneUsageDescription"), ("cam", "NSCameraUsageDescription")):
        if P.get(k):   # the sentence of the bundle in place of the one that came with the project
            t = re.sub(r"\t<key>%s</key>\n\t<string>[^<]*</string>\n" % w, "", t)
    ios = ""
    for k, w in (("mic", "NSMicrophoneUsageDescription"), ("cam", "NSCameraUsageDescription")):
        if P.get(k):
            ios += "\t<key>%s</key>\n\t<string>%s</string>\n" % (w, escape(P[k]))
    if P.get("types"):
        ios += "\t<key>CFBundleDocumentTypes</key>\n\t<array>\n" + "".join("\t\t<dict>\n\t\t\t<key>CFBundleTypeName</key>\n\t\t\t<string>%s</string>\n\t\t\t<key>CFBundleTypeRole</key>\n\t\t\t<string>Viewer</string>\n\t\t\t<key>LSHandlerRank</key>\n\t\t\t<string>Alternate</string>\n\t\t\t<key>LSItemContentTypes</key>\n\t\t\t<array>%s</array>\n\t\t</dict>\n" % (escape(n), "".join("<string>%s</string>" % u for u in l)) for n, l in P["types"]) + "\t</array>\n\t<key>LSSupportsOpeningDocumentsInPlace</key>\n\t<false/>\n"
    f.write_text(between(t, "features", ios, "</dict>\n</plist>"), encoding="utf-8")


def native(C, app):
    ui = lambda h: "UIColor(red: %d / 255, green: %d / 255, blue: %d / 255, alpha: 1)" % rgb(h)
    plug = C.get("plugins", [])
    words = {"PKG": C["id"], "NAME": C["name"], "BAR_UI": ui(C["bar"]), "BARD_UI": ui(C["bard"]), "BAR": C["bar"][1:].upper(), "BARD": C["bard"][1:].upper(),
             "PLUGINS": "".join("        registerPlugin(%s.class);\n" % n for n in (["SpeechPlugin"] if C.get("phone", {}).get("speak") else []) + plug),
             "PLUGINS_SWIFT": "".join("\n        bridge?.registerPluginInstance(%s())" % n for n in plug)}
    fill = lambda t: re.sub(r"\{\{(\w+)\}\}", lambda m: words[m[1]], t)
    java = app / "android/app/src/main/java" / Path(*C["id"].split("."))
    java.mkdir(parents=True, exist_ok=True)
    for f in list((HERE / "native").iterdir()) + list((HERE / C["key"] / "native").glob("*.*")) + [ROOT / "office-apps/native" / n for n in ("AppSavePlugin.java", "AppSavePlugin.swift")] + ([HERE / "native-extra/SpeechPlugin.java"] if C.get("phone", {}).get("speak") else []):
        if f.suffix in (".swift", ".java"):
            out = (app / "ios/App/App" if f.suffix == ".swift" else java) / f.name
            t = fill(f.read_text(encoding="utf-8"))
            if not out.exists() or out.read_text(encoding="utf-8") != t:
                out.write_text(t, encoding="utf-8")
    v, build = C["version"], str(C.get("build", 1))
    y = app / "ios/App/project.yml"
    y.write_text(re.sub(r'(MARKETING_VERSION: )"[^"]*"', r'\g<1>"%s"' % v, re.sub(r'(CURRENT_PROJECT_VERSION: )"\d+"', r'\g<1>"%s"' % build, y.read_text())))
    d = app / "android/app/build.gradle"
    d.write_text(re.sub(r'versionName "[^"]*"', 'versionName "%s"' % v, re.sub(r"versionCode \d+", "versionCode %s" % build, d.read_text())))


if __name__ == "__main__":
    key = [a for a in sys.argv[1:] if a[0] != "-"][0]
    C = json.loads((HERE / key / "bundle.json").read_text(encoding="utf-8"))
    app = ROOT / (key + "-app")
    if "--new" in sys.argv:
        new(key, C, app)
    if "--new" in sys.argv or "--art" in sys.argv:
        art(key, C, app)
    native(C, app)
    features(C, app)
    (app / "ios/App/App/public").mkdir(exist_ok=True)   # filled by cap sync; the project needs it to be there
    subprocess.run(["xcodegen", "generate", "--quiet"], cwd=app / "ios/App", check=True)
    import bundle
    import app_update
    bundle.build(key, False, app / "www")
    app_update.inject(app, key, C.get("ios_id", ""), C["id"])
