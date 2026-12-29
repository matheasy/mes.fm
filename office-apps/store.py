#!/usr/bin/env python3
"""store.py -- the store texts of the office and picture apps in one place; writes <app>-app/store/listing.md + review-notes.md and
store-data.json (read by the App Store / Google Play filling scripts). Lengths are checked here."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
END = "\n\nPrivate by design: everything happens on your device. Your files are never uploaded. Works offline. No account, no ads, no tracking.\n\nMade by Math Easy Solutions (mes.fm). The same tool works in any browser at mes.fm/%s."
APPS = {
    "notes": dict(
        id="6851542052", web="notes", name="MES Notes: Write & Draw", subtitle="Handwriting, PDFs and pictures", cat=("PRODUCTIVITY", "EDUCATION"),
        short="Write, draw and type notes. Mark up PDFs and pictures. Free and offline.",
        keywords="notebook,handwriting,pencil,stylus,sketch,annotate,pdf,journal,study,math,equation,sections,memo",
        desc="""MES Notes is a free notebook for writing by hand, typing and drawing on the same page.

Write anywhere
• Write with your finger or a stylus. On iPad, Apple Pencil works too, and its double tap switches to the eraser and back.
• Five pens you can set up yourself: any colour, any size, pen or highlighter.
• Tap anywhere on the page and type. Move and resize every box.
• Lasso ink to move, copy or delete it. Undo everything.

Put anything on the page
• Pictures and videos, from your photos or files.
• PDF pages: add a PDF and write on it.
• Equations written in LaTeX, web videos and links.
• Copy the text out of a picture.

Keep it tidy
• Notebooks, sections and pages, with search over all of them.
• Plain, lined or squared paper, light or dark.
• Earlier versions of a page and a trash that keeps deleted pages for 30 days.

Bring in and take out
• Share text, pictures, PDFs and Word documents to MES Notes from other apps.
• Print a page, or save it as a PDF or web page.
• Save a copy of all your notes in one file, and open it on another device.
• A copy of all notes is written to your files once a day by itself (you can turn it off).""",
        news="First release: write, draw and type on the same page, mark up PDFs and pictures, print and export.",
        review="""1. The app opens on a welcome page. Tap a pen colour in the toolbar and write with a finger (or Apple Pencil on iPad).
2. Tap "T", then tap an empty spot on the page and type.
3. Scroll the toolbar to the right for + Insert (picture, video, PDF, equation) and the folder button (print, export, import).
4. "Lists" at the left edge shows notebooks, sections and pages.
5. The menu button (top left) saves or opens a copy of all notes. With "Automatic copy, once a day" on, one file per weekday is kept in Files > On My iPhone > MES Notes.
The camera and microphone are used only if the reviewer picks "Take Photo or Video" in the iOS picker while adding a picture or video.
The network is used only when the user adds a web link, a web video or a web picture to a page."""),
    "sheets": dict(
        id="6851542807", web="excel", name="MES Sheets: Spreadsheets", subtitle="Open, edit and save .xlsx", cat=("PRODUCTIVITY", "BUSINESS"),
        short="Open, edit and save spreadsheets: .xlsx, .xls, .ods, .csv. Free, offline.",
        keywords="xlsx,xls,csv,ods,tsv,workbook,table,formula,budget,cells,chart,viewer,editor,reader,office,sum",
        desc="""MES Sheets is a free spreadsheet app. Open a file from Mail, Files or any other app, change it and save it, without an account.

Open and save
• Opens .xlsx, .xlsm, .xls, .ods, .csv and .tsv files.
• Saves as .xlsx, .ods, .csv or .tsv.
• Opens .xlsx files that have a password, and can add a password.
• Several files at once, each in its own tab.

Edit
• Formulas, with a list to pick from while you type.
• Fonts, colours, borders, number formats, merged cells and wrapped text.
• Insert, delete, move, hide and resize rows and columns.
• Sort, filter, find, and keep the top rows in view.
• Charts and pictures in the sheet are shown.
• Undo, and earlier versions of the files you worked on.

Made for the phone
• Big enough buttons, a grid that fills the screen, sideways and tablet layouts.
• Light and dark.
• Print a sheet or save it as a PDF.""",
        news="First release: open, edit, save and print spreadsheets on your phone, offline.",
        review="""1. Tap "New blank sheet", or "Open a spreadsheet" and pick an .xlsx, .xls, .ods or .csv file from Files. (Or open one in Files or Mail, tap Share and pick MES Sheets.)
2. Tap a cell, tap it again to type. Formulas start with =, for example =SUM(B1:B3).
3. "Save" (top right) offers the file types; then choose Save to Files or Share.
The password feature uses only the encryption built into iOS (WebCrypto)."""),
    "docx": dict(
        id="6851543192", web="docx", name="MES Docx: Read & Edit Files", subtitle="Open, edit and print .docx", cat=("PRODUCTIVITY", "BUSINESS"),
        short="Read, edit, print and convert .docx documents. Free, offline, no account.",
        keywords="document,docx,reader,viewer,editor,letter,resume,office,open,print,pdf,write,text,aloud,convert",
        desc="""MES Docx is a free app to read and edit .docx documents. Open one from Mail, Files or any other app, without an account.

Read
• Phone view: the text fits your screen, so no more sliding left and right. Page view: the page as it prints.
• Headings list, search, zoom and dark paper.
• Read aloud: listen to the document, with each word highlighted.
• Comments, footnotes, tables, pictures and equations are shown.

Edit
• Change the words, add headings, lists, tables, links and pictures.
• Bold, italic, underline, colours, alignment.
• Start a new document from scratch.
• Your original file is never changed: your version is saved as a new file.

Save and share
• Save as .docx, web page, Markdown or plain text.
• Print, or save as a PDF.
• Several documents at once, each in its own tab.

Editing keeps the words, lists, tables and pictures. Complicated page design (columns, text boxes, special fonts) is simplified in the edited copy.""",
        news="First release: read, edit, print and convert .docx documents on your phone, offline.",
        review="""1. Tap "New blank document", or "Open a .docx" and pick one from Files. (Or open one in Files or Mail, tap Share and pick MES Docx.)
2. "View" shows the document; the "Phone view" / "Page view" button switches between text that fits the screen and the printed page.
3. "Edit" lets you change the text. "Save" (top right) offers .docx, PDF, web page, Markdown and plain text; then choose Save to Files or Share.
4. "Read aloud" uses the voices built into iOS."""),
    "text": dict(
        id="6851542766", web="text", name="MES Text: Read & Edit Files", subtitle="Markdown, code, logs and more", cat=("PRODUCTIVITY", "DEVELOPER_TOOLS"),
        short="Open and edit .txt, Markdown, RTF, JSON, logs and code. Free, offline.",
        keywords="txt,markdown,md,rtf,json,code,log,viewer,editor,reader,notepad,plain,csv,html,syntax,open,xml",
        desc="""MES Text is a free app to open, read and edit text files of every kind, without an account.

Read
• Reading view: Markdown, RTF and web pages laid out nicely, with headings, tables and pictures.
• Code view: the raw text with line numbers and colours for many languages.
• Find words, jump to a line, change the text size.
• Read aloud, with each word highlighted.

Write
• Start a new file or edit one you opened. What you type is kept, even if the app closes.
• Save as the same kind of file, or share it.

Opens
• .txt, .md, .rtf, .log, .csv, .json, .xml, .yaml, .html and most code files (.js, .py, .css, .java, .c, .swift and more).
• From Files, Mail or any app, with Share or Open with.

Recent files are listed on the first screen. Print a file or save it as a PDF.""",
        news="First release: open, read and edit text files, Markdown and code on your phone, offline.",
        review="""1. Tap "New file" and type, or "Open a file" and pick a .txt, .md, .rtf, .json or code file from Files. (Or open one in Files or Mail, tap Share and pick MES Text.)
2. "Reading" shows the laid-out text, "Code" the raw text with line numbers. "Edit" changes it.
3. "... More" has Save, Share, Print and settings.
4. "Read aloud" uses the voices built into iOS."""),
    "photo": dict(
        id="6851834817", web="photo", name="MES Photo Editor: Layers", subtitle="Layers, text, filters, cut-out", cat=("PHOTO_AND_VIDEO", "GRAPHICS_AND_DESIGN"),
        short="Edit photos with layers, text, filters and background removal. Free, no ads.",
        keywords="picture,image,crop,blur,remove,background,collage,draw,retouch,effects,psd,sticker,resize,adjust",
        desc="""MES Photo Editor is a real photo editor with layers, on your phone and tablet. Free, without an account.

Edit
• Crop, turn, resize and straighten.
• Light, contrast, colour, levels and curves.
• Blur, sharpen, pixelate, vignette and more filters.
• Hide a face or a number plate with blur, blocks or a plain colour.

Layers
• Combine several photos, move and resize every part.
• Blend modes, opacity, groups and masks.
• Text with outlines and shadows, shapes, arrows and labels.
• Undo every step.

Cut out
• Remove the background with one tap. It runs on your device.
• Select by colour, by hand or with the lasso.
• Draw and erase with a finger or a pen that feels pressure.

Open and save
• Opens photos, Photoshop .psd files, GIMP .xcf files and its own projects.
• Saves as PNG, JPEG or WebP, to your photos or your files, or shares it with another app.
• Projects keep every layer, so you can go on later.
• Very large photos are opened at a size the device can handle, and the app tells you so. The original is never changed.

The sharpest cut-out and the object eraser fetch a larger model from the internet the first time you use them. After that they work offline too.""",
        news="First release: layers, text, filters, background removal and pen support.",
        review="""1. Tap "Open a photo" and pick a picture from the photo library.
2. Tap Text, then tap the picture and type. Tap Done.
3. Tap Filters > Gaussian Blur > Apply. The arrows at the top undo and redo.
4. Tap the layers button (top right) to see the picture and the text as two layers.
5. Tap Save > Picture > Save / Share, then "Save to Photos".
The camera is used only after a tap on "Take a photo"; the photo library is written to only after "Save to Photos".
Background removal runs on the device. Two larger models are downloaded once from huggingface.co when first used; no picture is sent anywhere."""),
    "draw": dict(
        id="6851835165", web="draw", name="MES Draw: Sketch & Paint", subtitle="Pen, shapes, text, templates", cat=("GRAPHICS_AND_DESIGN", "ENTERTAINMENT"),
        short="Draw, sketch and color with a finger or a pen. Free, no ads, works offline.",
        keywords="drawing,doodle,pencil,stylus,brush,coloring,canvas,diagram,whiteboard,art,kids,svg,photo,emoji",
        desc="""MES Draw is a simple drawing app. Open it and draw: the page fills your screen.

Draw
• Draw with a finger, Apple Pencil or another pen. A pen feels pressure, and your resting hand does not leave marks.
• Brushes, eraser, fill and a colour picker.
• Lines, arrows, boxes, circles and a list of shapes.
• Symmetry for patterns, and smoothing for steady lines.
• Undo every step.

Every part stays a part
• Tap a line, a shape or a text to move, resize, turn or recolour it.
• Text in many fonts, emoji and symbols.
• Copy, group and put things in front or behind.

Start from something
• Plain, squared, lined and dotted paper, music staff and more.
• Colouring pages and templates.
• Draw on a photo.

Save
• As a picture (PNG, JPEG or SVG), to your photos or files, or share it.
• As a drawing file that you can open and change later.
• Your drawings are kept in the app by themselves.

The search for free pictures is the only part that uses the internet.""",
        news="First release: draw with a finger or a pen, shapes, text, templates and colouring pages.",
        review="""1. The app opens on an empty page. Draw with a finger (or Apple Pencil on iPad).
2. Tap Shapes, pick one and drag on the page. Tap Select, then the shape, to move or resize it.
3. The dots at the top right open: new drawing, my drawings, draw on a photo, page size.
4. Tap Save > Picture > Save / Share, then "Save to Photos".
The camera is used only after Add > Camera; the photo library is written to only after "Save to Photos".
The internet is used only in Add > Free pictures (a search of openly licensed pictures)."""),
    "keys": dict(
        id="6853799125", web="keys", name="MES Keys: Encrypted Vault", subtitle="Lock up keys and passwords", cat=("UTILITIES", "PRODUCTIVITY"), end="",
        crypto="MES Keys is a vault the user locks with a password. It encrypts the user's own files, keys and passwords on the device with published standard algorithms: AES-256-GCM (from the web engine of the operating system) and the password function Argon2id (open source library). It has no proprietary cryptography and no encrypted communication between users. The source code is public.",
        short="An encrypted vault for key files, recovery phrases and passwords. Offline, free.",
        keywords='vault,private,seed,recovery,phrase,password,encrypt,crypto,wallet,backup,secure,offline,qr,safe',
        desc="""MES Keys is a locked vault for the things you must never lose and never show: key files, private keys, recovery phrases and passwords.

PUT ANYTHING IN
• Type or paste a key, a recovery phrase or a password.
• Add a whole file or PDF. MES Keys finds the keys inside a PDF and offers to store each one by itself.
• Take a photo of a printed key, or scan a QR code. The text is read on your device.

LOCKED PROPERLY
• AES-256 encryption, with a password function (Argon2id) made to slow down guessing.
• Several passwords for one vault: one for you, one for emergencies.
• An extra password on any single item.
• Locks itself after a while. A copied secret leaves the clipboard again.

BACKUPS THAT LAST
• One locked file you can keep on a USB stick, together with a small reader that opens it in any browser without internet.
• Print it as QR codes that only open with the password.
• Check a backup, so you know it works before you need it.

NOTHING TO SIGN UP FOR
• No account, no ads, no tracking. The vault never leaves your device unless you copy it somewhere yourself.

Good to know: nobody can open a vault without its password, and that includes us. There is no reset. Keep a backup and keep the password somewhere safe. The program has not been checked by an outside security company; its source code is public.

Made by Math Easy Solutions (mes.fm). The same vault opens at mes.fm/keys.""",
        news="First release: an encrypted vault with several passwords, fingerprint unlock, photo and QR reading, and locked backups.",
        review="""SCREEN RECORDING: attached, made in the iOS Simulator, not on a physical device. All keys in it are made up.
PURPOSE AND AUDIENCE: a vault for people who have to keep private keys, recovery phrases, key files or passwords and want them encrypted, offline, on the device and on a USB stick or paper.
HOW TO TRY IT
1. Tap "Make a new vault", choose a password (for example dust-lid-spray-grant-tux-wasp-net), tick the box that says you wrote it down, and create it. Or tap "Just look around" for a pretend vault with made-up keys.
2. Tap "Type or paste", write any words and save. Tap the item to see it, copy it or show it as a QR code.
3. "Photo or QR code" asks for the camera and reads a code or printed text on the device.
4. Passwords > "Unlock with Face ID" turns on Face ID. "Lock now" locks the vault; Face ID or the password opens it.
5. Backups makes a locked copy as a file or on paper.
A forgotten password can't be reset, by design. OUTSIDE SERVICES: none. No server, no sign-in, no AI, no payments, no analytics. The only connections ask whether there is a newer version (itunes.apple.com and one public file on mes.fm); nothing about the person or the vault is sent.
REGIONS: the same everywhere, in English. Not offered in France for now, because France asks for a form of its own for encryption.
REGULATED INDUSTRY: none. The app stores secrets; it is not a wallet, holds no money and makes no transactions. MATERIAL: our own. Open-source libraries: hash-wasm (password function), PDF.js, Tesseract, jsQR, qrcode-generator.
ENCRYPTION: yes, standard algorithms only (AES-256-GCM, Argon2id), nothing proprietary; answered so in the export questions.
IN-APP PURCHASE: none. No ads."""),
}


def main():
    out = {}
    for k, a in APPS.items():
        a["desc"] += a.pop("end", END % a["web"])
        for f, n in (("name", 30), ("subtitle", 30), ("short", 80), ("keywords", 100), ("desc", 4000), ("news", 500)):
            assert len(a[f]) <= n, (k, f, len(a[f]))
        d = ROOT / (k + "-app") / "store"
        d.mkdir(exist_ok=True)
        (d / "listing.md").write_text("# %s: store listing (written by office-apps/store.py)\n\n**Name:** %s\n**Subtitle (iOS):** %s\n**Short description (Play):** %s\n**Keywords (iOS):** %s\n**Category:** %s (iOS), %s (Play)\n**Price:** free, no ads, no purchases\n"
                                      "**Support:** https://mes.fm/contact · **Marketing:** https://mes.fm/%s · **Privacy:** https://mes.fm/privacy-policy#%s-app\n\n## Description\n\n%s\n\n## What's new (1.0)\n%s\n\n## Privacy answers (both stores)\nNo data collected, no data shared. "
                                      "Play: no ads, 13+, all content questions No, no advertising id, no sign-in.\n" % (a["name"].split(":")[0], a["name"], a["subtitle"], a["short"], a["keywords"], " / ".join(a["cat"]), {"photo": "Photography", "draw": "Art & Design"}.get(k, "Productivity"), a["web"], k, a["desc"], a["news"]), encoding="utf-8")
        rn = "%s is a free app by Math Easy Solutions (mes.fm). No account, no ads, no purchases, no sign-in.\n\nHow to try it:\n%s\n\nEverything runs on the device and the app works offline. No file is uploaded. The links in the menu open mes.fm pages in the browser." % (a["name"].split(":")[0], a["review"])
        (d / "review-notes.md").write_text(rn + "\n", encoding="utf-8")
        out[k] = dict(a, review=rn)
    (ROOT / "office-apps" / "store-data.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("ok")


if __name__ == "__main__":
    main()
