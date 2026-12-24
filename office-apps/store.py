#!/usr/bin/env python3
"""store.py -- the store texts of the four office apps in one place; writes <app>-app/store/listing.md + review-notes.md and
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
}


def main():
    out = {}
    for k, a in APPS.items():
        a["desc"] += END % a["web"]
        for f, n in (("name", 30), ("subtitle", 30), ("short", 80), ("keywords", 100), ("desc", 4000), ("news", 500)):
            assert len(a[f]) <= n, (k, f, len(a[f]))
        d = ROOT / (k + "-app") / "store"
        d.mkdir(exist_ok=True)
        (d / "listing.md").write_text("# %s: store listing (written by office-apps/store.py)\n\n**Name:** %s\n**Subtitle (iOS):** %s\n**Short description (Play):** %s\n**Keywords (iOS):** %s\n**Category:** %s (iOS), Productivity (Play)\n**Price:** free, no ads, no purchases\n"
                                      "**Support:** https://mes.fm/contact · **Marketing:** https://mes.fm/%s · **Privacy:** https://mes.fm/privacy-policy#%s-app\n\n## Description\n\n%s\n\n## What's new (1.0)\n%s\n\n## Privacy answers (both stores)\nNo data collected, no data shared. "
                                      "Play: no ads, 13+, all content questions No, no advertising id, no sign-in.\n" % (a["name"].split(":")[0], a["name"], a["subtitle"], a["short"], a["keywords"], " / ".join(a["cat"]), a["web"], k, a["desc"], a["news"]), encoding="utf-8")
        rn = "%s is a free app by Math Easy Solutions (mes.fm). No account, no ads, no purchases, no sign-in.\n\nHow to try it:\n%s\n\nEverything runs on the device and the app works offline. No file is uploaded. The links in the menu open mes.fm pages in the browser." % (a["name"].split(":")[0], a["review"])
        (d / "review-notes.md").write_text(rn + "\n", encoding="utf-8")
        out[k] = dict(a, review=rn)
    (ROOT / "office-apps" / "store-data.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("ok")


if __name__ == "__main__":
    main()
