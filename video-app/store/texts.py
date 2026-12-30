#!/usr/bin/env python3
"""texts.py -- the store texts of MES Video Editor in one place (lengths are checked): writes video-app/store/{store-data.json,listing.md} for the phones
and desktop-shell/apps/video/store/listing.json for Mac and Windows. ASC / MS = the ids of the records."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ASC, MS = "6851840033", "9P1B2JCLP11M"
NAME, SUB = "MES Video Editor: Cut & Join", "Titles, captions, music, MP4"
KEYS = "movie,maker,clip,trim,split,merge,text,subtitle,voice,over,timeline,layers,effects,export,4k,shorts"
SHORT = "Cut and join videos, add titles, music and your voice, export MP4. No watermark."
MID = """CUT AND ARRANGE
• Split, trim, delete a part and close the gap, change the speed.
• Several layers: put a video, picture or title on top of another.
• Undo everything. Your project is kept, even if the {thing} closes.

ADD
• Titles, countdowns and timers, shapes and arrows, animated backgrounds.
• Captions made from the speech in your video. This happens on your {dev}; the speech model is downloaded once (40 to 200 MB).
• Record your voice while the video plays.
• Transitions, animations, blur, zoom, colour, rain, snow, lightning and more effects.
• Background noise removal for the sound of a clip.

FREE THINGS TO USE
• Search free music, sound effects, pictures and old public footage, and get the credit lines you need for your description. This part uses the internet.

EXPORT
• MP4 (H.264 and AAC), from 480p to 4K, sideways, upright (9:16) or square.
• {save}
• No watermark and no limit on the length.

Opens {opens}

Private by design: your videos stay on your {dev}. Nothing is uploaded, and the editor works offline. No account, no ads, no tracking.

Made by Math Easy Solutions (mes.fm). The same editor works in a browser at mes.fm/video."""
PHONE = "MES Video Editor turns your clips into a finished video on your phone or tablet, on a real timeline with layers.\n\n" + MID.format(
    thing="app", dev="device", save="Save it {gal}, save it as a file, or share it to any app.", opens="videos (MP4, MOV, M4V, and also MKV, WebM and AVI, which are turned into MP4 first), sound files and pictures. Share a video to MES Video Editor from another app to start with it.")
DESK = "MES Video Editor is a free video editor for your computer, with a real timeline and layers.\n\n" + MID.format(
    thing="computer", dev="computer", save="The video is written straight to the file you choose, so long videos work too.", opens="videos (MP4, MOV, M4V, MKV, WebM, AVI, TS), sound files and pictures.") .replace("Opens videos", "• Projects are files: save, open with a double-click, continue later. Drop videos from any folder into the window.\n\nOpens videos")
IOS, PLAY = PHONE.format(gal="to Photos"), PHONE.format(gal="to your gallery")
REVIEW = """MES Video Editor is a free app by Math Easy Solutions (mes.fm). No account, no ads, no purchases, no sign-in.

How to try it:
1. Tap "Tap here to add videos, sound or pictures" and pick a video from Photos or Files. It is put on the timeline.
2. Move the red line, tap Split, tap a part and tap Delete or Ripple delete.
3. Titles > pick one, type a text. Narration > Record my voice uses the microphone (the only time it is asked for).
4. Export MP4 > Export. When it is done: Save to Photos, Save to Files or Share.

Everything is edited and exported on the device. The network is only used when the person searches free music, sounds, pictures and old footage (Openverse and the Internet Archive), and once to download the speech model for automatic captions. Exporting needs the video encoder of iOS 26, so the app asks for iOS 26."""
DREVIEW = """Free, by Math Easy Solutions (mes.fm). No account, no ads, no purchases, no sign-in.

How to try it:
1. File > Import Videos, Sound, Pictures (or drop a video on the window). It is put on the timeline.
2. Move the red line, Edit > Split at the Playhead, click a part, Edit > Delete and Close the Gap.
3. Insert > Title and type. Insert > Record Narration uses the microphone (the only time it is asked for).
4. File > Export MP4 writes the video to the file you choose. File > Save Project (Cmd+S) saves a .mesvideo project.

Nothing is uploaded. The network permission is only used when the person searches free music, sounds, pictures and old footage (Openverse and the Internet Archive), and once to download the speech model for automatic captions."""
NEWS = "Copy an animation from one clip and paste it on others, one or all of them at once. On a tablet, a tap on the tab beside the library or the properties hides them, so the picture gets the whole width."
FEATURES = ["Timeline with layers: cut, split, trim, join", "Titles, timers, shapes and animated backgrounds", "Captions made from speech on your computer", "Record your voice over the video", "Transitions, animations and visual effects", "Free music, sounds, pictures and old footage", "MP4 export up to 4K, no watermark", "Works offline, no account"]
MSK = ["video editor", "cut video", "join videos", "video maker", "subtitles", "voice over", "trim video"]


def main():
    for t, n in ((NAME, 30), (SUB, 30), (KEYS, 100), (SHORT, 80), (IOS, 4000), (PLAY, 4000), (DESK, 4000), (REVIEW, 4000), (DREVIEW, 4000), (NEWS, 500)):
        assert len(t) <= n, (len(t), n, t[:60])
    here = Path(__file__).resolve().parent
    d = dict(id=ASC, web="video", name=NAME, subtitle=SUB, cat=["PHOTO_AND_VIDEO", "PRODUCTIVITY"], short=SHORT, keywords=KEYS, desc=IOS, play=PLAY, news=NEWS, review=REVIEW)
    (here / "store-data.json").write_text(json.dumps(d, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (here / "listing.md").write_text(f"# {NAME}\n\nMade by texts.py.\n\n**Subtitle:** {SUB}\n**Play short:** {SHORT}\n**Keywords:** {KEYS}\n**Category:** Photo & Video (App Store), Video Players & Editors (Play)\n\n## Play\n\n{PLAY}\n\n## News\n\n{NEWS}\n\n## Review notes\n\n{REVIEW}\n", encoding="utf-8")
    (ROOT / "desktop-shell/apps/video/store/listing.json").write_text(json.dumps(dict(asc=ASC, ms=MS, web="video", short="Cut and join videos on a timeline, add titles, captions and music, export MP4. No watermark.", keywords=KEYS, ms_keywords=MSK, desc=DESK, features=FEATURES, review=DREVIEW), indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


main()
