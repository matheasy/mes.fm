#!/usr/bin/env python3
"""
build_desktop_apps.py -- writes mes.fm/desktop-apps.html (MES Desktop Apps: Mac and Windows apps), the desktop twin of
/mobile-apps and /browser (2026-12-15). The page shell is a copy of mobile-apps.html with its app cards swapped for the
cards made from APPS below, so the header, menus, footer and Comments stay the site's own.

Downloads are short links on mes.fm (`/download/<app>-mac` ...) set in mes.fm/vercel.json, which point at the files of a
GitHub release (github.com/matheasy/mes.fm/releases): the builds are ~120 MB each, too big for git / Vercel. A new
version = new release + change the three destinations in vercel.json (+ `version` here and in <page>/desktop.json).

To add a desktop app: add an APPS entry, run `python3 build_desktop_apps.py --apply`, then `build_all_apps.py --apply`
(the /all page lists desktop apps), `build_sitemap.py`, `build_search_index.py`.
Idempotent; dry-runs by default, --apply writes.
"""
import html
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "mes.fm"
APPLY = "--apply" in sys.argv

APPS = [
    dict(id="converter", name="MES Converter", color="#0b6e66", icon="/img/converter-app-icon.png", web="/image-converter", version="1.0.1", new=True,
         desc="Convert and shrink pictures, videos, sound, PDFs and archives in one program: drop a hundred files or a whole folder on it, choose what they shall become, and the results go into your folder. HEIC to JPG, MKV and WMV to MP4, WMA to MP3, 7z and RAR unpacked, sizes before and after. Works offline, nothing is uploaded.",
         mac="/download/converter-mac", macIntel="/download/converter-mac-intel", win="/download/converter-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/converter-v1.0.1", cat="tools"),
    dict(id="tools", name="MES Tools", color="#c2410c", icon="/img/tools-app-icon.png", web="/tools", version="1.0.2", new=True,
         desc="32 everyday tools in one program: dictionary, translate, text out of pictures, symbols and emoji, LaTeX, fonts, photo data, 3D photos, file and link checks, who owns a website, ping, clocks and time zones, plant care, practice tests and more. Drop a picture or paste a text and it asks what you want to do with it.",
         mac="/download/tools-mac", macIntel="/download/tools-mac-intel", win="/download/tools-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/tools-v1.0.2", cat="tools"),
    dict(id="recorder", name="MES Screen Recorder", color="#7c3aed", icon="/img/recorder-app-icon.png", web="/record", version="1.0.2", new=True,
         desc="Record a screen or one window with your voice, the sound of the computer and your camera in a corner. Pause, countdown, and shortcuts that work while another program is in front. Videos are written straight into your folder, however long they are. No watermark, no time limit, works offline.",
         mac="/download/recorder-mac", macIntel="/download/recorder-mac-intel", win="/download/recorder-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/recorder-v1.0.2", cat="tools"),
    dict(id="keys", name="MES Keys", color="#0b5b2f", icon="/img/keys-app-icon.png", web="/keys", version="1.0.0", new=True,
         desc="An encrypted vault for key files, private keys, recovery phrases and passwords. It finds the keys inside a PDF, a photo or a QR code, locks everything with your password (Touch ID too on a Mac), and makes locked copies for a USB stick or paper. Works without internet, no account, no ads.",
         mac="/download/keys-mac", macIntel="/download/keys-mac-intel", win="/download/keys-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/keys-v1.0.0", cat="tools"),
    dict(id="typing", name="MES Typing Test", color="#0369a1", icon="/img/typing-app-icon.png", web="/typing-test", version="1.0.1", new=True,
         desc="How fast and how exactly do you type? Tests from 15 seconds to 2 minutes or with your own text, a listen-and-type test with a voice at 80 to 180 words per minute, and a progress page: speed over time, personal bests, days in a row, and the keys that slow you down. Works offline.",
         mac="/download/typing-mac", macIntel="/download/typing-mac-intel", win="/download/typing-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/typing-v1.0.1", cat="tools"),
    dict(id="games", name="MES Games", color="#7a3ff2", icon="/img/games-app-icon.png", web="/games", version="1.0.3", new=True,
         desc="15 games in one app: chess, backgammon, four in a row, tic-tac-toe, solitaire, spider, poker with play money, billiards, snooker, minesweeper and more, with a flight simulator and a hover racer. Play against the computer or a friend beside you. Keyboard and mouse, full screen, saved games and scores. Works offline.",
         mac="/download/games-mac", macIntel="/download/games-mac-intel", win="/download/games-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/games-v1.0.3", cat="play"),
    dict(id="math", name="MES Math", color="#4347c4", icon="/img/math-app-icon.png", web="/calculator", version="1.0.1", new=True,
         desc="Calculator, computer algebra, 2D and 3D graphs, derivatives, integrals and matrices in one program, and they work together: send what you typed to a graph, open two tools side by side, one history for all. Steps for equations, derivatives and integrals. Works offline.",
         mac="/download/math-mac", macIntel="/download/math-mac-intel", win="/download/math-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/math-v1.0.1", cat="tools"),
    dict(id="calculators", name="MES Calculators", color="#0f766e", icon="/img/calculators-app-icon.png", web="/calculators", version="1.0.1", new=True,
         desc="68 calculators in one program: everyday math with steps, percentages, tips and loans, grades and GPA, BMI and body fat, due dates, derivatives and integrals, statistics, physics and chemistry. Search (type 15% of 80 and see the answer), favourites, history. Works offline.",
         mac="/download/calculators-mac", macIntel="/download/calculators-mac-intel", win="/download/calculators-windows", msstore="https://apps.microsoft.com/detail/9P6Q86C5NNB1",
         release="https://github.com/matheasy/mes.fm/releases/tag/calculators-v1.0.1", cat="tools"),
    dict(id="simulators", name="MES Simulators", color="#2456c9", icon="/img/simulators-app-icon.png", web="/all#sim-21", version="1.0.2", new=True,
         desc="55 science simulators in one program: planets and orbits, black holes, light and waves, circuits, quantum physics, pendulums, bridges, fractals, the heart and more. Search, favourites, and the picture can fill the window or the whole screen. Works offline.",
         mac="/download/simulators-mac", macIntel="/download/simulators-mac-intel", win="/download/simulators-windows", msstore="https://apps.microsoft.com/detail/9N4PSCWHKP54",
         release="https://github.com/matheasy/mes.fm/releases/tag/simulators-v1.0.2", cat="tools"),
    dict(id="photo", name="MES Photo Editor", color="#6d3be0", icon="/photo/img/logo.png", web="/photo", version="1.0.1", new=True,
         desc="Edit photos with layers, text, shapes, filters, masks and curves, and remove the background with one click on your own computer. Opens pictures, Photoshop .psd and GIMP .xcf files with a double-click, several at once in tabs, and saves into the same file. Works offline.",
         mac="/download/photo-mac", macIntel="/download/photo-mac-intel", win="/download/photo-windows", msstore="https://apps.microsoft.com/detail/9NFQM7LFHHGQ",
         release="https://github.com/matheasy/mes.fm/releases/tag/photo-v1.0.1", cat="photo"),
    dict(id="upscale", name="MES Upscale", color="#6d28d9", icon="/upscale/img/logo.png", web="/upscale", version="1.0.1", new=True,
         desc="Make pictures bigger and sharper with AI on your own graphics card: a whole folder at once, 2x to 8x or an exact width, up to 1,000 megapixels for posters. Photos, drawings and pixel art, with a before / after view. Every finished picture can save itself into a folder. Works offline.",
         mac="/download/upscale-mac", macIntel="/download/upscale-mac-intel", win="/download/upscale-windows", msstore="https://apps.microsoft.com/detail/9NMKRJQRDSMS",
         release="https://github.com/matheasy/mes.fm/releases/tag/upscale-v1.0.1", cat="photo"),
    dict(id="draw", name="MES Draw", color="#e8590c", icon="/draw/img/logo.png", web="/draw", version="1.0.3", new=True,
         desc="Draw with a mouse, a pen or a tablet that feels pressure. Shapes, text, templates and colouring pages, and every part can be moved or recoloured later. Drawings open with a double-click, each in its own window, and export as PNG, JPEG, SVG or PDF. Works offline.",
         mac="/download/draw-mac", macIntel="/download/draw-mac-intel", win="/download/draw-windows", msstore="https://apps.microsoft.com/detail/9MTT380X6ZM5",
         release="https://github.com/matheasy/mes.fm/releases/tag/draw-v1.0.3", cat="photo"),
    dict(id="notes", name="MES Notes", color="#7c3aed", icon="/notes/img/logo.png", web="/notes", version="1.0.10", new=True,
         desc="A notebook for typing, writing by hand and drawing on the same page. Add pictures, PDF pages and equations, and record a lesson as a video while you write and talk. Everything is saved as you go, and you can keep your notes in a file of your own.",
         mac="/download/notes-mac", macIntel="/download/notes-mac-intel", win="/download/notes-windows", msstore="https://apps.microsoft.com/detail/9MT4VHR0RNBR",
         release="https://github.com/matheasy/mes.fm/releases/tag/notes-v1.0.10", cat="docs"),
    dict(id="sheets", name="MES Sheets", color="#15803d", icon="/excel/img/logo.png", web="/excel", version="1.0.8", new=True,
         desc="Open spreadsheets (.xlsx, .xls, .ods, .csv) with a double-click. Edit cells, formulas, colours and borders, sort and filter, and Save writes into the same file. Several files open as tabs. Works offline.",
         mac="/download/sheets-mac", macIntel="/download/sheets-mac-intel", win="/download/sheets-windows", msstore="https://apps.microsoft.com/detail/9N4P1NSH9TQ2",
         release="https://github.com/matheasy/mes.fm/releases/tag/sheets-v1.0.8", cat="docs"),
    dict(id="text", name="MES Text", color="#0f766e", icon="/text/img/logo.png", web="/text", version="1.0.2", new=True,
         desc="Open text, Markdown and code files with a double-click. Read them nicely laid out or as code with line numbers, edit, and Save writes into the same file. CSV files show as a table. Works offline.",
         mac="/download/text-mac", macIntel="/download/text-mac-intel", win="/download/text-windows", msstore="https://apps.microsoft.com/detail/9PL44R8DKSR8",
         release="https://github.com/matheasy/mes.fm/releases/tag/text-v1.0.2", cat="docs"),
    dict(id="ai", name="MES AI", color="#4f46e5", icon="/ai/img/logo.png", web="/ai", version="1.0.1", new=True,
         desc="An AI that runs on your own computer: chat, get help with writing, maths and code, and ask about your PDF, Word and text files. One download of a model (1 to 5 GB), then it works without the internet and your questions and files stay on the computer. A few online messages a day are there if you want them. Needs a Mac with an Apple chip or a recent graphics card.",
         mac="/download/ai-mac", macIntel="/download/ai-mac-intel", win="/download/ai-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/ai-v1.0.1", cat="tools"),
    dict(id="files", name="MES Files", color="#1f5fbf", icon="/files/img/logo.png", web="/files", version="1.0.0", new=True,
         desc="A file manager for people who miss things in Finder and File Explorer: two folders side by side, tabs, folder sizes in the list, previews, search by size and kind, and new names for many files at once with a preview. Nothing is written over without asking, deleting means the Trash or Recycle Bin, and moves can be undone.",
         mac="/download/files-mac", macIntel="/download/files-mac-intel", win="/download/files-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/files-v1.0.0", cat="tools"),
    dict(id="storage", name="MES Storage", color="#0d7a5f", icon="/storage/img/logo.png", web="/storage", version="1.0.1", new=True,
         desc="See what fills your disk: whole disks and folders as a wheel or a map, largest files, old files, empty folders and exact copies. Open a file, show it in its folder, or move it to the bin after you say yes. System folders are protected, and names and sizes never leave the computer.",
         mac="/download/storage-mac", macIntel="/download/storage-mac-intel", win="/download/storage-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/storage-v1.0.1", cat="tools"),
    dict(id="docx", name="MES Docx", color="#2b579a", icon="/docx/img/logo.png", web="/docx", version="1.0.2", new=True,
         desc="Read and edit .docx documents: double-click to open, change the words, lists, tables and pictures, then save, print, or turn them into a PDF, web page or text. Several documents open as tabs. Works offline.",
         mac="/download/docx-mac", macIntel="/download/docx-mac-intel", win="/download/docx-windows", msstore="https://apps.microsoft.com/detail/9NJCJTHQPDB7",
         release="https://github.com/matheasy/mes.fm/releases/tag/docx-v1.0.2", cat="docs"),
    dict(id="video", name="MES Video Editor", color="#e11d48", icon="/video/img/logo.png", web="/video", version="1.2.0", new=True,
         desc="Cut and join videos on a timeline with layers. Add titles, captions, music, your voice, transitions and effects, and export an MP4 up to 4K without a watermark, straight into a file. Projects open with a double-click, and your videos stay on your computer. Works offline.",
         mac="/download/video-mac", macIntel="/download/video-mac-intel", win="/download/video-windows", msstore="https://apps.microsoft.com/detail/9P1B2JCLP11M",
         release="https://github.com/matheasy/mes.fm/releases/tag/video-v1.2.0", cat="photo"),
    dict(id="audio", name="MES Audio", color="#0369a1", icon="/audio/img/logo.png", web="/audio", version="1.1.0", new=True,
         desc="Record, cut and clean up sound. Remove background noise with AI on your own computer, work with several tracks, set the loudness, and save as MP3, WAV or M4A. Opens recordings, music and the sound of videos with a double-click. Works offline.",
         mac="/download/audio-mac", macIntel="/download/audio-mac-intel", win="/download/audio-windows", msstore="https://apps.microsoft.com/detail/9P0S4RVFPBG9",
         release="https://github.com/matheasy/mes.fm/releases/tag/audio-v1.1.0", cat="photo"),
    dict(id="loudness", name="MES Loudness", color="#c2410c", icon="/youtube-audio/img/logo.png", web="/youtube-audio", version="1.0.1", new=True,
         desc="Measure how loud songs, podcasts and videos really are (LUFS, true peak), whole folders at once, and make copies at the right loudness for YouTube, podcasts or TV. Waveform, spectrogram, an album mode and a live meter for your microphone.",
         mac="/download/loudness-mac", macIntel="/download/loudness-mac-intel", win="/download/loudness-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/loudness-v1.0.1", cat="photo"),
    dict(id="music", name="MES Music", color="#6d3fc0", icon="/img/music-app-icon.png", web="/chords", version="1.0.2", new=True,
         desc="Three music tools in one window: chords and scales on piano and guitar with a circle of fifths, a steady metronome that goes on while you work in another program, and a tuner for guitar, bass, ukulele, violin and more. Works offline, nothing is recorded.",
         mac="/download/music-mac", macIntel="/download/music-mac-intel", win="/download/music-windows", msstore="https://apps.microsoft.com/detail/9N8RS3X8FNC6",
         release="https://github.com/matheasy/mes.fm/releases/tag/music-v1.0.2", cat="photo"),
    dict(id="weather", name="MES Weather", color="#0b63a5", icon="/img/weather-app-icon.png", web="/weather", version="1.0.2", new=True,
         desc="The forecast in plain words: when the rain starts and stops, how cold it gets, what to take. The temperature stands in the Mac menu bar or on the Windows tray icon, with your saved places in its menu. A chart to slide along, ten days, warnings for Canada, the United States and Norway, and the last forecast stays readable offline. No account. Not an official warning service.",
         mac="/download/weather-mac", macIntel="/download/weather-mac-intel", win="/download/weather-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/weather-v1.0.2", cat="tools"),
    dict(id="sky", name="MES Sky", color="#2f55b8", icon="/img/sky-app-icon.png", web="/moon", version="1.0.2", new=True,
         desc="Tonight's sky for your town: planets, stars and constellations minute by minute, when and where to look, the Moon, eclipses and meteor showers. Set the place and date once and six tools use it: Moon and Sun, the solar system on any date, seasons, a birth chart, live flights and world maps. The sky works offline. No account.",
         mac="/download/sky-mac", macIntel="/download/sky-mac-intel", win="/download/sky-windows",
         release="https://github.com/matheasy/mes.fm/releases/tag/sky-v1.0.2", cat="tools"),
    dict(id="calendar", name="MES Calendar", color="#2f5fd0", icon="/img/calendar-app-icon.png", web="/calendar", version="1.0.1", new=True,
         desc="A month and year calendar with holidays, moon phases and eclipses, and reminders that arrive with the window closed: the program stays in the Mac menu bar or the Windows tray, with your next reminders in its menu. Type the time in words, repeat, choose how long before. Works offline, no account.",
         mac="/download/calendar-mac", macIntel="/download/calendar-mac-intel", win="/download/calendar-windows", msstore="https://apps.microsoft.com/detail/9N73H17890HV",
         release="https://github.com/matheasy/mes.fm/releases/tag/calendar-v1.0.1", cat="tools"),
    dict(id="timer", name="MES Timer", color="#a86706", icon="/img/timer-app-icon.png", web="/timer", version="1.1.0", new=True,
         desc="Countdowns, stopwatches, alarms, Pomodoro, interval training and countdowns to a date. The time left shows in the Mac menu bar or the Windows tray, a small window can stay on top of your work, and everything still rings with the window closed. Works offline.",
         mac="/download/timer-mac", macIntel="/download/timer-mac-intel", win="/download/timer-windows", msstore="https://apps.microsoft.com/detail/9MV1J5Q5KZTZ",
         release="https://github.com/matheasy/mes.fm/releases/tag/timer-v1.1.0", cat="tools"),
    dict(id="screenshot", name="MES Screenshot", color="#2563eb", icon="/screenshot/img/logo.png", web="/screenshot", version="1.1.1", new=True,
         desc="Take a screenshot of any part of the screen with one shortcut (Cmd+Shift+S on a Mac, Ctrl+Alt+A on Windows), then mark it up: arrows, boxes, text, numbered steps, blur. Every screenshot opens in its own tab, and you can copy it, save it into a folder by itself, or pin it on top of every window.",
         mac="/download/screenshot-mac", macIntel="/download/screenshot-mac-intel", win="/download/screenshot-windows", msstore="https://apps.microsoft.com/detail/9MX7005GD2K9",
         release="https://github.com/matheasy/mes.fm/releases/tag/screenshot-v1.1.1", cat="photo tools"),
    dict(id="pdf", name="MES PDF", color="#d9363e", icon="/pdf/img/logo.png", web="/pdf", version="1.2.0", new=True,
         desc="Open PDFs with a double-click and sign, fill in, highlight, comment, edit text, redact, or reorder pages. Every PDF opens in its own tab, and Save writes into the same file. Merge, split, compress and convert too. Works offline.",
         mac="/download/pdf-mac", macIntel="/download/pdf-mac-intel", win="/download/pdf-windows", msstore="https://apps.microsoft.com/detail/9NVN1FD0MVVB",
         release="https://github.com/matheasy/mes.fm/releases/tag/pdf-v1.2.0", cat="docs"),
    dict(id="gallery", name="MES Gallery", color="#7c3aed", icon="/gallery/img/logo.png", web="/gallery", version="1.0.3", new=True,
         desc="Look through the photos and videos in your folders: a fast grid, a full-window viewer, stars and tags, and search in plain words (a place, a date, what is in the picture). MES Watch is built in for your videos and playlists. Your files stay on your computer.",
         mac="/download/gallery-mac", macIntel="/download/gallery-mac-intel", win="/download/gallery-windows", msstore="https://apps.microsoft.com/detail/9ND2P06VBHL9",
         release="https://github.com/matheasy/mes.fm/releases/tag/gallery-v1.0.3", cat="photo"),
]

TITLE = "Desktop Apps"
DOC_TITLE = "Desktop Apps for Mac and Windows | Math Easy Solutions"
DESC = "Free desktop apps from Math Easy Solutions for Mac and Windows, such as MES PDF (open, sign and edit PDFs), MES Docx, MES Sheets, MES Text and MES Notes (open, edit and save your files), MES Screenshot and MES Gallery."
INTRO = ('Free apps for your Mac or Windows computer. They do what a web page can\'t, such as keyboard shortcuts that work in every app. '
         'No account, no ads, nothing uploaded. Looking for phone apps? See <a href="/mobile-apps">Mobile Apps</a>.')

HELP = """
		<details class="dk-help" id="install-mac">
			<summary>How to install on a Mac</summary>
			<ol>
				<li><b>Which Mac do I have?</b> Click the Apple menu  › <b>About This Mac</b>. If it says <b>Chip: Apple M1</b> (M2, M3, M4...) pick <b>Mac (Apple chip)</b>; if it says <b>Processor: Intel</b> pick <b>Mac (Intel)</b>.</li>
				<li>Open the downloaded <b>.dmg</b> file and drag the app onto the <b>Applications</b> folder.</li>
				<li>Open it from Applications and press <b>Open</b> when macOS asks. (If macOS ever blocks it: System Settings › Privacy &amp; Security › <b>Open Anyway</b>.)</li>
				<li><b>MES Screenshot only:</b> on the first screenshot, macOS asks to allow <b>Screen &amp; System Audio Recording</b> for MES Screenshot: turn it on, then open the app again.</li>
			</ol>
		</details>
		<details class="dk-help" id="install-windows">
			<summary>How to install on Windows</summary>
			<ol>
				<li>Easiest: get it from the <b>Microsoft Store</b> (button above). It installs and updates by itself, with no warning box.</li>
				<li>Or run the downloaded <b>Setup .exe</b>.</li>
				<li>If a blue box says <b>Windows protected your PC</b>, click <b>More info</b>, then <b>Run anyway</b>. (It appears for new apps without a paid publisher certificate.)</li>
				<li>Pick where to install it and finish. MES Screenshot then waits in the tray (bottom right, next to the clock): press <b>Ctrl+Alt+A</b> anywhere to take a screenshot.</li>
			</ol>
		</details>
		<details class="dk-help" id="pdf-default">
			<summary>How to open every PDF with MES PDF</summary>
			<ol>
				<li><b>Mac, the short way</b> (version 1.2 or newer): in the program, choose <b>MES PDF &rsaquo; Make MES PDF the Default</b> in the menu at the top of the screen, and confirm the question macOS asks.</li>
				<li><b>Mac, by hand:</b> in Finder, click any PDF once and press <b>Cmd+I</b>. Under <b>Open with</b> choose <b>MES PDF</b>, press <b>Change All&hellip;</b>, then <b>Continue</b>.</li>
				<li><b>Windows:</b> right-click any PDF &rsaquo; <b>Open with</b> &rsaquo; <b>Choose another app</b> &rsaquo; <b>MES PDF</b> &rsaquo; <b>Always</b>. Or: Settings &rsaquo; Apps &rsaquo; Default apps &rsaquo; <b>MES PDF</b> &rsaquo; <b>.pdf</b>.</li>
				<li>The box <b>Always Open With</b> in Finder's <b>Open With &rsaquo; Other&hellip;</b> changes only that one PDF, not the others.</li>
				<li>To go back, do the same and choose Preview (Mac) or Microsoft Edge (Windows).</li>
			</ol>
		</details>
		<details class="dk-help" id="faq">
			<summary>Questions</summary>
			<dl>
				<dt>Is it free?</dt><dd>Yes. No account, no ads, and your files never leave your computer.</dd>
				<dt>Is it in the app stores?</dt><dd>Most of them are in the Microsoft Store: those have a Microsoft Store button here. The Mac App Store versions are waiting for review. The downloads here are the same apps, kept on GitHub, where MES keeps its code.</dd>
				<dt>Can I use it without installing anything?</dt><dd>Yes: <a href="/screenshot">mes.fm/screenshot</a>, <a href="/pdf">mes.fm/pdf</a>, <a href="/gallery">mes.fm/gallery</a>, <a href="/docx">mes.fm/docx</a>, <a href="/excel">mes.fm/excel</a>, <a href="/text">mes.fm/text</a> and <a href="/notes">mes.fm/notes</a> run in your browser. The desktop apps add what a web page cannot do, such as shortcuts that work everywhere and opening files with a double-click.</dd>
			</dl>
		</details>"""

CSS = """
		<style>
			#main-content .dk-card { display:flex; flex-wrap:wrap; align-items:flex-start; gap:1em 1.2em; border:0.125em solid var(--dk,#1479c7); border-radius:0.5em; padding:1em; margin:0 0 1.2em; scroll-margin-top:4.5em; }
			#main-content .dk-card > img { width:6em; height:6em; border-radius:22%; flex:0 0 auto; }
			#main-content .dk-card h2 { margin:0 0 0.2em; font-size:1.3em; }
			#main-content .dk-card p { margin:0 0 0.8em; line-height:1.4; }
			#main-content .dk-new { font-size:0.6em; font-weight:700; vertical-align:middle; padding:0.15em 0.5em; border-radius:999px; background:#1f9d55; color:#fff; }
			#main-content .dk-dl { display:flex; flex-wrap:wrap; gap:0.5em; margin:0 0 0.6em; }
			#main-content .dk-btn { display:inline-flex; align-items:center; gap:0.4em; text-decoration:none; padding:0.7em 1.2em; font-weight:700; color:#fff; background:#1479c7; border:0.125em solid #1479c7; border-radius:0.4em; }
			#main-content .dk-btn:hover { background:#0f5ea3; border-color:#0f5ea3; }
			#main-content .dk-btn.is-you { box-shadow:0 0 0 3px #f5b301; }
			#main-content .dk-btn small { font-weight:400; opacity:0.9; color:inherit; }
			#main-content .dk-btn span { color:inherit; }
			#main-content .dk-btn--ghost { background:transparent; color:#1479c7; }
			#main-content .dk-btn--ghost:hover { background:#e8f2fb; color:#0f5ea3; }
			#main-content .dk-fit { font-style:normal; font-size:0.78em; font-weight:700; padding:0.1em 0.55em; border-radius:999px; background:#f5b301; color:#1a1a1a !important; }
			#main-content .dk-you { margin:0 0 1em; padding:0.6em 0.9em; border-radius:0.5em; background:#fff6dd; border:1px solid #f5b301; color:#3a2c00; line-height:1.4; }
			#main-content .dk-you b { color:inherit; }
			body.dark-mode #main-content .dk-you { background:#33290f; border-color:#b98a10; color:#ffe9b0; }
			#main-content .dk-meta { font-size:0.85em; color:#555; margin:0; }
			#main-content .dk-help { margin:0 0 0.8em; border:0.0625em solid #c9d6e3; border-radius:0.4em; padding:0 0.9em; }
			#main-content .dk-help summary { cursor:pointer; padding:0.65em 0; font-weight:700; color:#0f4f85; }
			#main-content .dk-help li, #main-content .dk-help dd { line-height:1.45; margin-bottom:0.45em; }
			#main-content .dk-help dt { font-weight:700; margin-top:0.5em; }
			body.dark-mode #main-content .dk-btn { background:#5aa9e6; border-color:#5aa9e6; color:#0f1113 !important; }
			body.dark-mode #main-content .dk-btn small, body.dark-mode #main-content .dk-btn span { color:#0f1113 !important; }
			body.dark-mode #main-content .dk-btn--ghost { background:transparent; color:#9fd0f5 !important; }
			body.dark-mode #main-content .dk-btn--ghost span, body.dark-mode #main-content .dk-btn--ghost small { color:#9fd0f5 !important; }
			body.dark-mode #main-content .dk-meta { color:#b8c2cc; }
			body.dark-mode #main-content .dk-help { border-color:#3a4656; }
			body.dark-mode #main-content .dk-help summary { color:#9fd0f5; }
			body.dark-mode #main-content .dk-help, body.dark-mode #main-content .dk-help li, body.dark-mode #main-content .dk-help dd, body.dark-mode #main-content .dk-help dt, body.dark-mode #main-content .dk-help b { color:#e6edf3; }
		</style>
		<script>
		/* mark the download that fits this computer: Windows, Apple-chip Mac or Intel Mac (main_js/mac-chip.js: browser CPU type, else the graphics name; Safari hides both) */
		(function(){function go(){MESMacChip.detect().then(function(r){var y=document.getElementById("dk-you"),chk=' Not sure? Apple menu \u203a <b>About This Mac</b>: "Chip: Apple M..." = Apple chip, "Processor: Intel" = Intel.';if(y&&r.os){y.hidden=false;y.innerHTML=r.os==="win"?"\u2714 You are on <b>Windows</b>: the marked buttons fit your computer.":r.chip==="arm"?"\u2714 This Mac has an <b>Apple chip</b> (M1 or newer): pick the marked button.":r.chip==="intel"?"\u2714 This Mac has an <b>Intel</b> processor: pick the marked button.":"You are on a <b>Mac</b>, but this browser does not say which chip it has."+chk;}var sel=r.os==="win"?'[data-os="win"]':r.os==="mac"&&r.chip?(r.chip==="arm"?'[data-os="mac"]':'[data-os="macIntel"]'):"";if(!sel)return;Array.prototype.forEach.call(document.querySelectorAll(".dk-btn"+sel),function(b){b.classList.add("is-you");b.title="This one fits your computer";if(!b.querySelector(".dk-fit")){var t=document.createElement("em");t.className="dk-fit";t.textContent=r.os==="win"?"your PC":"your Mac";b.appendChild(t);}});});}
		var s=document.createElement("script");s.src="/main_js/mac-chip.js?v=1";s.onload=go;document.head.appendChild(s);})();
		</script>"""


# an app whose links are still empty shows SOON instead
META = 'Version %s · free · <a href="%s" target="_blank" rel="noopener">all files</a> · <a href="#install-mac">install help</a>'
SOON = 'Free. Downloads are being prepared. Until then you can <a href="%s#default-app">open PDFs with it from your browser</a>.'


def slug_anchor(a):
    """the download card of a tool page links to /desktop-apps#<page>: an anchor where the page is not called like the app (/youtube-audio = MES Loudness)"""
    w = a.get("web", "").strip("/")
    return '\t\t\t<span id="%s"></span>\n' % w if re.fullmatch(r"[a-z0-9-]+", w) and w != a["id"] else ""


def card(a):
    e = html.escape
    new = ' <span class="dk-new">New</span>' if a.get("new") else ""
    btn = lambda os, href, label, sub: '<a class="dk-btn" data-os="%s" data-cv-get="%s" href="%s" rel="nofollow"><span>⬇ %s</span><small>%s</small></a>' % (os, label + (" (" + sub + ")" if label == "Mac" else ""), e(href), label, sub)
    on = ("mac " if a.get("mac") else "") + ("win" if a.get("win") or a.get("msstore") else "")
    return ('\t\t<div class="app-card dk-card" id="%s" data-cv-cat="%s" data-cv-on="%s" style="--dk:%s">\n'
            '%s\t\t\t<img src="%s" alt="%s icon" width="96" height="96" loading="lazy">\n'
            '\t\t\t<div style="flex:1 1 16em;min-width:0;">\n'
            '\t\t\t\t<h2>%s%s</h2>\n\t\t\t\t<p>%s</p>\n'
            '\t\t\t\t<div class="dk-dl">%s%s%s%s<a class="dk-btn dk-btn--ghost" href="%s"><span>Use it in the browser</span></a></div>\n'
            '\t\t\t\t<p class="dk-meta">%s</p>\n'
            '\t\t\t</div>\n\t\t</div>\n') % (
        e(a["id"]), e(a.get("cat", "")), on, e(a["color"]), slug_anchor(a), e(a["icon"]), e(a["name"]), e(a["name"]), new, e(a["desc"]),
        btn("mac", a["mac"], "Mac", "Apple chip") if a.get("mac") else "",
        btn("macIntel", a["macIntel"], "Mac", "Intel") if a.get("macIntel") else "",
        ('<a class="dk-btn" data-os="win" data-cv-get="Microsoft Store" href="%s" target="_blank" rel="noopener"><span>Microsoft Store</span><small>Windows 10 / 11</small></a>' % e(a["msstore"])) if a.get("msstore") else "",
        btn("win", a["win"], "Windows", "10 / 11") if a.get("win") else "",
        e(a["web"]), META % (e(a["version"]), e(a["release"])) if a.get("release") else SOON % e(a["web"]))


def build():
    src = (SITE / "mobile-apps.html").read_text(encoding="utf-8")
    s = src
    s = s.replace('href="https://mes.fm/mobile-apps"', 'href="https://mes.fm/desktop-apps"')
    s = s.replace("<title>Mobile Apps | Math Easy Solutions</title>", "<title>%s</title>" % DOC_TITLE)
    s = re.sub(r'(<meta property="og:url" content=")https://mes.fm/mobile-apps', r"\1https://mes.fm/desktop-apps", s)
    s = re.sub(r'(og:title" content=")Mobile Apps', r"\1" + TITLE, s)
    s = re.sub(r'(twitter:title" content=")Mobile Apps', r"\1" + TITLE, s)
    s = re.sub(r'(twitter:image:alt" content=")Mobile Apps', r"\1" + TITLE, s)
    s = re.sub(r'(<meta (?:property="og:description"|name="description"|name="twitter:description") content=")[^"]*', lambda m: m.group(1) + DESC, s)
    s = re.sub(r'<h1 class="page-title">Mobile Apps</h1>\s*<p class="page-description">.*?</p>',
               '<h1 class="page-title">%s</h1>                                        <p class="page-description">%s</p>' % (TITLE, INTRO), s, count=1, flags=re.S)
    s = s.replace('data-cur="apps" aria-label="MES apps"', 'data-cur="desktop" aria-label="MES apps"', 1)
    start = s.index('\t\t<div id="ma-apps"')
    end = s.index('<script src="/main_js/android-testers.js" defer></script>', start) + len('<script src="/main_js/android-testers.js" defer></script>')
    body = ('\t\t<p class="dk-you" id="dk-you" hidden></p>\n\t\t<div id="dk-apps" data-card-views="desktop-apps" data-cv-item=".app-card" data-cv-title="h2" data-cv-desc="p" data-cv-find="Find an app" data-cv-cats="photo:Photos, video &amp; sound|docs:Documents|tools:Tools|play:Games">\n' + "".join(card(a) for a in APPS) + "\t\t</div>\n" + HELP + CSS + '<script src="/main_js/card-views.js?v=9" defer></script>')
    s = s[:start] + body + s[end:]
    s = s.replace("info_bar_tab:3", "info_bar_tab:99", 1)
    s = s.replace('compact-nav-title" href="/mobile-apps" tabindex="-1">Mobile Apps</a>', 'compact-nav-title" href="/desktop-apps" tabindex="-1">Desktop Apps</a>', 1)
    assert "android-testers" not in s.split("<!-- (Responsive) Rectangle Ad -->")[0].split('id="dk-apps"')[1], "tester note left in"
    return s


def main():
    new = build()
    p = SITE / "desktop-apps.html"
    old = p.read_text(encoding="utf-8") if p.exists() else ""
    print("desktop-apps.html: %d apps, %s" % (len(APPS), "unchanged" if old == new else "CHANGED"))
    if old != new and APPLY:
        p.write_text(new, encoding="utf-8")
    if old != new and not APPLY:
        print("(dry run -- pass --apply)")


if __name__ == "__main__":
    main()
