#!/usr/bin/env python3
"""native_types.py -- writes the file types each office app opens into its Info.plist (iOS) and AndroidManifest.xml, plus the camera /
microphone / Photos texts. Run after changing the tables here, then `xcodegen generate` and build. `python3 native_types.py`"""
import plistlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OX = "application/vnd.openxmlformats-officedocument."
A = {
    "notes": dict(name="MES Notes", files=True,
                  ios=[("Notes copy", "Owner", ["fm.mes.notes.mesnotes"]), ("PDF document", "Alternate", ["com.adobe.pdf"]), ("Picture", "Alternate", ["public.image"]),
                       ("Text", "Alternate", ["public.plain-text", "net.daringfireball.markdown", "public.html"]), ("Word document", "Alternate", ["org.openxmlformats.wordprocessingml.document"])],
                  mime=["application/pdf", "image/*", "text/plain", "text/markdown", "text/html", OX + "wordprocessingml.document"],
                  cam="MES Notes uses the camera only when you choose to take a photo or video for a page. It stays on this device.",
                  mic="iOS asks for this only if you record a video for a page. The video and its sound stay on this device.",
                  photos="MES Notes saves a picture into Photos when you tap Save."),
    "sheets": dict(name="MES Sheets",
                   ios=[("Spreadsheet", "Default", ["org.openxmlformats.spreadsheetml.sheet", "org.openxmlformats.spreadsheetml.sheet.macroenabled", "org.openxmlformats.spreadsheetml.template", "com.microsoft.excel.xls", "org.oasis-open.opendocument.spreadsheet"]),
                        ("Table as text", "Alternate", ["public.comma-separated-values-text", "public.tab-separated-values-text"])],
                   mime=[OX + "spreadsheetml.sheet", OX + "spreadsheetml.template", "application/vnd.ms-excel", "application/vnd.ms-excel.sheet.macroenabled.12", "application/vnd.ms-excel.sheet.macroEnabled.12",
                         "application/vnd.oasis.opendocument.spreadsheet", "text/csv", "text/comma-separated-values", "application/csv", "text/tab-separated-values"]),
    "docx": dict(name="MES Docx",
                 ios=[("Word document", "Default", ["org.openxmlformats.wordprocessingml.document", "org.openxmlformats.wordprocessingml.document.macroenabled", "org.openxmlformats.wordprocessingml.template"])],
                 mime=[OX + "wordprocessingml.document", OX + "wordprocessingml.template", "application/vnd.ms-word.document.macroenabled.12", "application/vnd.ms-word.document.macroEnabled.12"]),
    "text": dict(name="MES Text",
                 ios=[("Text file", "Alternate", ["public.text", "public.plain-text", "public.utf8-plain-text", "public.log", "public.comma-separated-values-text", "public.rtf", "net.daringfireball.markdown"]),
                      ("Code and data", "Alternate", ["public.source-code", "public.script", "public.json", "public.xml", "public.html", "public.yaml", "com.netscape.javascript-source", "public.css"])],
                 mime=["text/*", "application/json", "application/xml", "application/rtf", "application/javascript", "application/x-javascript", "application/x-sh", "application/x-yaml", "application/sql", "application/x-subrip"]),
}
PIC = dict(files=False, mime=["image/*"], mic="iOS asks for this only if you record a video in the file picker. %s does not use the sound.")
A["photo"] = dict(PIC, name="MES Photo Editor", own=("fm.mes.photo.mesproj", "MES Photo project", ["mesproj"]),
                  ios=[("MES Photo project", "Owner", ["fm.mes.photo.mesproj"]), ("Picture", "Alternate", ["public.image", "com.adobe.photoshop-image", "org.gimp.xcf"])], mime=["image/*", "application/x-photoshop", "application/photoshop", "application/octet-stream"],
                  cam="MES Photo Editor uses the camera only when you choose to take a photo. The picture stays on this device.", photos="MES Photo Editor saves your edited picture into Photos when you tap Save to Photos.")
A["draw"] = dict(PIC, mime=["image/*", "application/octet-stream", "application/json"], name="MES Draw", own=("fm.mes.draw.mesdraw", "MES Draw picture", ["mesdraw"]),
                 ios=[("MES Draw picture", "Owner", ["fm.mes.draw.mesdraw"]), ("Picture", "Alternate", ["public.image"])],
                 cam="MES Draw uses the camera only when you choose to take a photo to draw on. The picture stays on this device.", photos="MES Draw saves your drawing into Photos when you tap Save to Photos.")
CAM = "iOS asks for this only if you pick \u201cTake Photo\u201d in the file picker to add a picture. %s keeps it on this device."
MIC = "iOS asks for this only if you record a video in the file picker. %s does not use the sound."


def main():
    for key, a in A.items():
        p = ROOT / (key + "-app") / "ios/App/App/Info.plist"
        if not p.exists():
            continue
        d = plistlib.loads(p.read_bytes())
        d["CFBundleDocumentTypes"] = [dict(CFBundleTypeName=n, CFBundleTypeRole="Editor", LSHandlerRank=r, LSItemContentTypes=t) for n, r, t in a["ios"]]
        imp = lambda i, desc, conf, exts: dict(UTTypeIdentifier=i, UTTypeDescription=desc, UTTypeConformsTo=conf, UTTypeTagSpecification={"public.filename-extension": exts})
        d.pop("UTImportedTypeDeclarations", None); d.pop("UTExportedTypeDeclarations", None)
        if key in ("notes", "text"):
            d["UTImportedTypeDeclarations"] = [imp("net.daringfireball.markdown", "Markdown text", ["public.plain-text"], ["md", "markdown"])]
        if key == "notes":
            d["UTExportedTypeDeclarations"] = [imp("fm.mes.notes.mesnotes", "MES Notes copy", ["public.data", "public.content"], ["mesnotes"])]
        if a.get("own"):
            i, desc, exts = a["own"]
            d["UTExportedTypeDeclarations"] = [imp(i, desc, ["public.data", "public.content"], exts)]
        if key == "photo":
            d["UTImportedTypeDeclarations"] = [imp("org.gimp.xcf", "GIMP picture", ["public.image"], ["xcf"])]
        files = bool(a.get("files"))  # the daily copy shows up in the Files app
        d["UIFileSharingEnabled"] = files
        d["LSSupportsOpeningDocumentsInPlace"] = True   # or the Files app does not list the app under "Open With"
        d["NSCameraUsageDescription"] = a.get("cam", CAM % a["name"])
        d["NSMicrophoneUsageDescription"] = (a.get("mic") or MIC) % a["name"] if "%s" in (a.get("mic") or MIC) else a["mic"]
        d["NSPhotoLibraryAddUsageDescription"] = a.get("photos", a["name"] + " saves a picture into Photos when you tap Save.")
        p.write_bytes(plistlib.dumps(d, sort_keys=False))

        m = ROOT / (key + "-app") / "android/app/src/main/AndroidManifest.xml"
        s = m.read_text(encoding="utf-8")
        data = lambda ms, pad: "\n".join(pad + '<data android:mimeType="%s" />' % x for x in ms)
        P = " " * 16
        view = ('            <intent-filter>\n%s<action android:name="android.intent.action.VIEW" />\n%s<action android:name="android.intent.action.EDIT" />\n%s<category android:name="android.intent.category.DEFAULT" />\n'
                '%s<category android:name="android.intent.category.BROWSABLE" />\n%s<data android:scheme="content" />\n%s\n            </intent-filter>\n') % (P, P, P, P, P, data(a["mime"], P))
        send = ('            <intent-filter>\n%s<action android:name="android.intent.action.SEND" />\n%s<action android:name="android.intent.action.SEND_MULTIPLE" />\n%s<category android:name="android.intent.category.DEFAULT" />\n'
                '%s\n            </intent-filter>\n') % (P, P, P, data(a["mime"], P))
        s, n = re.subn(r"(LAUNCHER\" />\s*</intent-filter>\n).*?(        </activity>)", lambda k: k.group(1) + view + send + k.group(2), s, count=1, flags=re.S)
        assert n == 1, key
        m.write_text(s, encoding="utf-8")
        print(key, "ok")


if __name__ == "__main__":
    main()
