#!/usr/bin/env python3
"""texts.py -- the store texts of MES Converter in one place (lengths are checked): writes converter-app/store/{store-data.json,listing.md} for the phones
and desktop-shell/apps/converter/store/listing.json for Mac and Windows. ASC / MS = the ids of the records."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASC, MS = "6851990039", ""
NAME, SUB = "MES Converter: Photo & Video", "Convert and shrink, no upload"
KEYS = "heic,jpg,png,webp,avif,mp4,mov,mkv,gif,mp3,m4a,wav,flac,pdf,zip,unzip,compress,resize,file,format"
SHORT = "Convert and shrink pictures, videos, sound and files. Nothing is uploaded."
MID = """PICTURES
• Opens HEIC, JPG, PNG, WebP, AVIF, GIF, BMP, TIFF, PSD, TGA, JPEG 2000, SVG and ICO.
• Makes JPG, PNG, WebP, AVIF, GIF, TIFF, BMP, ICO and PDF, one page each or all pictures in one PDF.
• Makes them smaller by quality, by size in pixels or to a limit such as 500 KB. Compare before and after with a slider.
• Place and camera details can be taken out of the picture.

VIDEOS
• Opens MP4, MOV, MKV, WebM, AVI, WMV, FLV, MPG, 3GP, TS and more.
• Makes MP4, MOV, MKV, WebM, GIF, or only the sound as MP3, M4A or WAV.
• Where only the container has to change, the picture is copied without loss, in seconds.
• Makes them smaller by quality, by height or to a limit such as 25 MB for a mail.

SOUND
• Opens MP3, M4A, WAV, FLAC, OGG, Opus, WMA, AIFF, AMR, AC3 and more.
• Makes MP3, M4A, WAV, FLAC and OGG.

PDFS, ARCHIVES AND OTHER FILES
• Makes scanned PDFs smaller in four steps.
• Unpacks ZIP, 7z, RAR, TAR and more, and puts any files into one ZIP.

MANY AT ONCE
• {many}
• Every file shows its size before and after.
• {save}

PRIVATE
Everything happens on your {dev}. Your files are never uploaded, and it works without the internet. No account, no ads, no watermark, no limit on the number of files.

Good to know: archives with a password can't be opened, and videos with copy protection can't be converted. {extra}

Made by Math Easy Solutions (mes.fm). This {thing} uses libraries from the FFmpeg project under the LGPLv2.1; all licences are in the {thing}."""
HEAD = "MES Converter turns files into the kind you need and makes big ones smaller. {choose} it sees what they are and shows what can be done with them.\n\n"
def phone(photos): return HEAD.format(choose="Choose any files, or share them from another app:") + MID.format(many="Choose a hundred files together: each kind gets its own settings, and one file can go its own way.", save="Save the results " + photos + " or as files, or share them all together.", dev="device", thing="app", extra="Long videos take a while: keep the app open until they are done.")
IOS, PLAY = phone("to Photos"), phone("to your gallery")
DESK = HEAD.format(choose="Drop any files or folders on the window:") + MID.format(many="Drop a hundred files together: each kind gets its own settings, and one file can go its own way.", save="Results go straight into the folder you choose. Your originals are never changed or written over.", dev="computer", thing="program", extra="Videos of many gigabytes are read from the disk piece by piece.")
REVIEW = """MES Converter is a free app by Math Easy Solutions (mes.fm). No account, no ads, no purchases, no sign-in.

How to try it:
1. Tap Choose files and pick some photos or videos (or share files to MES Converter from another app).
2. Tap Options to choose the new format, or "Make smaller". Tap Convert.
3. Each file shows its size before and after. Compare shows the picture before and after. Save puts the results into Photos or Files, Share opens the share sheet.

Everything is converted on the device; no file is sent anywhere. The camera and microphone are only used if you choose Take Photo or Video in the system's file menu.

Licences: the app contains open source libraries, among them parts of FFmpeg and LAME under the LGPL. All notices are in the app (menu > Licences); their sources and the source of the whole app are at https://github.com/matheasy/mes.fm."""
DREVIEW = """Free, by Math Easy Solutions (mes.fm). No account, no ads, no purchases, no sign-in.

How to try it:
1. File > Add Files, or drop pictures, videos, sound files, PDFs or a ZIP on the window.
2. Choose the new format on the right, or "Make smaller", and press Convert. The first time, the program asks for the folder for the results.
3. Each file shows its size before and after; Compare shows the picture before and after; Show opens the folder.

Everything is converted on the Mac; no file is sent anywhere and the program has no network permission. Links open mes.fm in the browser.

Licences: the program contains open source libraries, among them parts of FFmpeg and LAME under the LGPL. All notices: Help > Licences; their sources and the source of the whole program are at https://github.com/matheasy/mes.fm."""
NEWS = "First release: convert and shrink pictures, videos, sound, PDFs and archives, many at once, on your own device."
FEATURES = ["Pictures: HEIC, WebP, AVIF, TIFF, PSD to JPG, PNG, PDF", "Videos: MKV, AVI, WMV, MOV to MP4, WebM, GIF", "Sound: WMA, FLAC, M4A, WAV to MP3 and more", "Make files smaller, or down to a size you type", "Smaller PDFs, ZIP made and unpacked, 7z and RAR unpacked", "Many files at once, sizes before and after", "Compare pictures before and after", "Works offline, nothing is uploaded"]
MSK = ["file converter", "video converter", "heic to jpg", "compress video", "image converter", "mp3 converter", "unzip"]


def main():
    for t, n in ((NAME, 30), (SUB, 30), (KEYS, 100), (SHORT, 80), (IOS, 4000), (PLAY, 4000), (DESK, 4000), (REVIEW, 4000), (DREVIEW, 4000), (NEWS, 500)):
        assert len(t) <= n, (len(t), n, t[:60])
    here = Path(__file__).resolve().parent
    d = dict(id=ASC, web="all", name=NAME, subtitle=SUB, cat=["UTILITIES", "PHOTO_AND_VIDEO"], short=SHORT, keywords=KEYS, desc=IOS, play=PLAY, news=NEWS, review=REVIEW)
    (here / "store-data.json").write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (here / "listing.md").write_text(f"# {NAME}\n\nMade by texts.py.\n\n**Subtitle:** {SUB}\n**Play short:** {SHORT}\n**Keywords:** {KEYS}\n**Category:** Utilities, Photo & Video (App Store), Tools (Play)\n\n## Play\n\n{PLAY}\n\n## News\n\n{NEWS}\n\n## Review notes\n\n{REVIEW}\n", encoding="utf-8")
    (ROOT / "desktop-shell/apps/converter/store/listing.json").write_text(json.dumps(dict(asc=ASC, ms=MS, web="all", short="Convert and shrink pictures, videos, sound and files, many at once. Nothing is uploaded.", keywords=KEYS, ms_keywords=MSK, desc=DESK, features=FEATURES, review=DREVIEW), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


main()
