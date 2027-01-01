#!/usr/bin/env python3
"""Give the tool pages (mes.fm/emoji, /latex, /timezone, /symbols, /speedreader, /timer, /youtube-thumbnail,
/stats and the four calculator apps rebuilt by build_tool_apps.py) the same floating header bar and A- / A+ / moon display controls as the hub pages and mes.fm/math.

Per page this script (idempotent; re-running refreshes the generated dark block):

  1. FLOATING BAR -- the slim fixed bar (small tool logo + title + nav links + pinned hamburger) that slides in
     once the real header scrolls away. CSS / markup / JS are reused from add_compact_nav_bar.py (imported), with
     the hub blue swapped for the tool's own shell colour (its `.info-bar,.color-box,.navbar,.footer` colour).
  2. CONTROLS -- `<script src="/main_js/display-controls.js" defer>` (A-/A+ text size, moon/sun dark mode, shared
     `articleFontScale` / `theme` localStorage keys with mes.fm/math) and `<div id="main-content" data-tool
     data-text-scale>`, which opts the tool area into text scaling and the tool-page dark treatment there.
  3. DARK MODE FOR THE WIDGET -- each tool has its own light widget CSS (white tiles, #f7f8fa inputs, dark-grey
     text ...), so a block of `body.dark-mode ...` overrides is *derived* from that page's own tool <style>
     between /* TOOL-DARK:START */ and /* TOOL-DARK:END */: every rule that sets a colour gets a mapped
     counterpart (neutrals are lightness-inverted, pastel tints darkened, saturated accents lightened just enough
     to read on dark, near-white text kept for text sitting on accent buttons). Edit the tool's CSS, re-run this.

**Dry-runs by default; `--apply` writes.**
"""
import colorsys
import os
import re
import sys
from pathlib import Path

import add_compact_nav_bar as cnb

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "mes.fm"
APPLY = "--apply" in sys.argv
# --only=photo,fonts (or --only photo,fonts): just those pages, by folder; the rest are left alone
ONLY = [o.strip().strip("/") for a in [x.split("=", 1)[1] for x in sys.argv if x.startswith("--only=")] + [sys.argv[i + 1] for i, x in enumerate(sys.argv[:-1]) if x == "--only"] for o in a.split(",") if o.strip()]

TOOLS = [  # (directory, compact-bar title[, home path of the site the page belongs to])
    ("emoji", "Emoji Copier"),
    ("latex", "LaTeX Render"),
    ("timezone", "Timezone Converter"),
    ("symbols", "Symbol Copier"),
    ("speedreader", "Speed Reader"),
    ("timer", "Timer"),
    ("clock", "Clock"),
    ("reminder", "Reminder"),
    ("jump-start", "Jump-Start"),
    ("plants", "Plant Care"),
    ("how-a-car-works", "How a Car Works"),
    ("workout-planner", "Workout Planner"),
    ("translate", "Translate"),   # also built by build_tool_apps.py (one source, two pages)
    ("image-to-text", "Translate", "/translate"),
    ("birthday", "Famous Birthdays"),   # also built by build_tool_apps.py
    ("famous-birthdays-january", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-february", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-march", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-april", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-may", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-june", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-july", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-august", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-september", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-october", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-november", "Famous Birthdays", "/birthday"),
    ("famous-birthdays-december", "Famous Birthdays", "/birthday"),
    ("zodiac", "Zodiac & Birth Chart"),
    ("enigma", "Enigma Machine"),   # also built by build_tool_apps.py
    ("countdown-timer", "Timer", "/timer"),   # Timer family page (brand option in build_tool_apps.py)
    ("stopwatch", "Timer", "/timer"),   # Timer family page (brand option in build_tool_apps.py)
    ("alarm-clock", "Timer", "/timer"),   # Timer family page (brand option in build_tool_apps.py)
    ("pomodoro-timer", "Timer", "/timer"),   # Timer family page (brand option in build_tool_apps.py)
    ("interval-timer", "Timer", "/timer"),   # Timer family page (brand option in build_tool_apps.py)
    ("new-year-countdown", "New Year Countdown"),
    ("new-years-resolutions", "New Year's Resolutions"),
    ("countdown-to-date", "Timer", "/timer"),   # Timer family page (brand option in build_tool_apps.py)   # also built by build_tool_apps.py (new 2026-10-06)
    ("youtube-thumbnail", "YouTube Thumbnail"),
    ("stats", "Stats"),
    ("earth-curvature-calculator", "Earth Curvature Calculator"),   # these four were rebuilt as tools-hub pages by build_tool_apps.py
    ("gematria", "Gematria Calculator"),
    ("impermanent-loss-calculator", "Impermanent Loss Calculator"),
    ("unit-conversion", "Unit Conversion Calculator"),
    ("calculator", "Calculator"),
    ("days-between-dates-calculator", "Days Between Dates Calculator"),
    ("ovulation-calculator", "Ovulation Calculator"),   # also built by build_tool_apps.py (one source, three pages)
    ("period-calculator", "Period Calculator"),
    ("due-date-calculator", "Pregnancy Due Date Calculator"),
    ("julia-set-explorer", "Julia Set Explorer"),
    ("time-dilation-explained", "Time Dilation Simulator", "/time-dilation"),   # tutorial: a sub-page of the Time Dilation brand (brand option in build_tool_apps.py)
    ("archive", "Archive"),
    ("tracking", "Tracking"),
    ("baby-growth-percentile-calculator", "Baby Growth Percentile Calculator"),
    ("baby-feeding-log", "Baby Feeding Log"),
    ("domain-lookup", "Domain Lookup"),
    ("site-traffic", "Site Traffic"),
    ("ping", "Ping Test"),
    ("feeds", "Feeds"),
    ("narration", "Narration"),
    ("audiobook", "Audiobook"),   # 2026-12-27
    ("watch", "Watch"),
    ("polls", "Polls"),
    ("paste", "MES Paste"),
    ("paste-view", "MES Paste", "/paste"),   # a shared paste (mes.fm/pb/<id>): ad-free, noindex
    ("email", "Mail"),
    ("ai", "MES AI"),
    ("ai-es", "MES AI", "/ai-es"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-pt", "MES AI", "/ai-pt"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-fr", "MES AI", "/ai-fr"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-de", "MES AI", "/ai-de"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-tr", "MES AI", "/ai-tr"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-ru", "MES AI", "/ai-ru"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-zh", "MES AI", "/ai-zh"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-hi", "MES AI", "/ai-hi"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-id", "MES AI", "/ai-id"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-vi", "MES AI", "/ai-vi"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-ar", "MES AI", "/ai-ar"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("ai-fa", "MES AI", "/ai-fa"),   # MES AI in another language (build_tool_apps.py AI_LANG_SLUGS)
    ("party", "Party"),
    ("stream-chat", "Stream Chat"),
    ("database", "Video Database"),
    ("telegram", "Telegram Archive"),
    ("x", "X Archive"),
    ("mic-test", "Mic Test"),
    ("youtube-audio", "YouTube Audio Analyzer"),
    ("transcript", "Transcript & Timestamps"),
    ("file-check", "File Safety Check"),
    ("password-check", "Password Breach Check"),
    ("password-strength", "Password Strength Checker"),
    ("keys", "MES Keys"),
    ("crypto-explorer", "Crypto Explorer"),
    ("hive-security", "Hive Security Check"),
    ("storage", "Storage Analyzer"),
    ("files", "Files"),
    ("browser-storage", "Storage Analyzer", "/storage"),   # 2026-11-07 sub-page (brand option)
    ("gallery", "Gallery"),
    ("signals", "Market Signals"),
    ("investment-tracker", "Investment Tracker"),   # 2026-11-23
    ("iran-war-tracker", "Iran War Tracker"),   # 2026-12-10
    ("world-war-odds", "World War Odds", "/signals"),   # 2026-12-11, Market Signals brand
    ("iran-war-tracker-fa", "ردیاب جنگ ایران"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-ar", "متتبع حرب إيران"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-es", "Seguimiento de la guerra de Irán"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-pt", "Monitor da guerra do Irã"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-tr", "İran Savaşı Takibi"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-ru", "Хроника войны с Ираном"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-zh", "伊朗战争追踪"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-hi", "ईरान युद्ध ट्रैकर"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-id", "Pelacak Perang Iran"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-vi", "Theo dõi chiến tranh Iran"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-de", "Iran-Kriegs-Tracker"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("iran-war-tracker-fr", "Suivi de la guerre en Iran"),   # Iran War Tracker in another language (build_tool_apps.py IW_LANG_SLUGS)
    ("signals-fa", "سیگنال‌های بازار"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-ar", "إشارات السوق"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-es", "Señales del mercado"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-pt", "Sinais do mercado"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-tr", "Piyasa Sinyalleri"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-ru", "Рыночные сигналы"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-zh", "市场信号"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-hi", "मार्केट सिग्नल्स"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-id", "Sinyal Pasar"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-vi", "Tín hiệu Thị trường"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-de", "Marktsignale"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("signals-fr", "Signaux de marché"),   # Market Signals in another language (build_tool_apps.py SIG_LANG_SLUGS)
    ("elections", "Elections"),
    ("debt-clock", "Debt Clock"),
    ("market-cap", "Market Cap"),   # 2026-12-09
    ("sp500", "S&amp;P 500"),   # 2026-12-26
    ("expense-splitter", "Expense Splitter"),   # 2026-11-19
    ("compound-interest-calculator", "Compound Interest Calculator"),   # 2026-10-23
    ("compound-interest-explained", "Compound Interest Calculator", "/compound-interest-calculator"),   # 2026-10-24 tutorial sub-page (brand option)
    ("loan-calculator", "Loan Calculator"),   # 2026-10-23
    ("time-calculator", "Time Calculator"),   # 2026-10-23
    ("shared-dna-calculator", "Shared DNA Calculator"),
    ("taxi-fare-calculator", "Taxi Fare Calculator"),
    ("fuel-cost-calculator", "Fuel Cost Calculator"),   # 2026-10-23
    ("tip-calculator", "Tip Calculator"),   # 2026-10-23
    ("age-calculator", "Age Calculator"),   # 2026-10-23
    ("poker", "Poker"),   # 2026-10-23
    ("backgammon", "Backgammon"),   # 2026-10-23
    ("math-duel", "Math Duel"),   # 2026-12-30
    ("tic-tac-toe", "Tic-Tac-Toe"),   # 2026-11-06
    ("minesweeper", "Minesweeper"),   # 2026-11-07
    ("solitaire", "Solitaire"),   # 2026-11-25
    ("spider-solitaire", "Spider Solitaire", "/solitaire"),   # 2026-11-27
    ("blocks", "Falling Blocks"),   # 2026-11-20
    ("hover-racer", "Hover Racer"),   # 2026-11-30
    ("droplet", "Droplet"),   # 2026-12-14
    ("landsnip", "Landsnip"),   # 2026-12-23
    ("avatar", "Avatar Maker"),   # 2026-12-23
    ("bubble-burst", "Bubble Burst"),   # 2026-12-21
    ("clicker", "Clicker"),   # 2026-12-30
    ("rock-rumble", "Rock Rumble"),   # 2026-12-30
    ("jet-ski-racing", "Jet Ski Racing"),   # 2026-12-30
    ("parking-game", "Parking Game"),   # 2026-12-31
    ("click-test", "Click Speed Test"),   # 2026-11-18
    ("connect-four", "Connect Four"),   # 2026-11-07
    ("free-kick", "Free Kicks & Penalties"),   # 2026-11-23
    ("basketball", "Basketball"),   # 2026-12-26
    ("golf", "Golf"),   # 2026-12-26
    ("bowling", "Bowling"),   # 2026-12-26
    ("curling", "Curling Simulator"),   # 2026-12-26
    ("chess", "Chess"),   # 2026-11-12
    ("billiards", "Billiards"),   # 2026-11-09
    ("8-ball", "8-Ball Pool", "/billiards"),
    ("9-ball", "9-Ball Pool", "/billiards"),
    ("snooker", "Snooker", "/billiards"),
    ("nba-picks", "NBA Picks"),   # 2026-10-26
    ("nfl-picks", "NFL Picks"),   # 2026-10-27
    ("mlb-picks", "MLB Picks"),   # 2026-10-27
    ("nhl-picks", "NHL Picks"),   # 2026-10-27
    ("la-liga-picks", "La Liga Picks"),   # 2026-10-27
    ("premier-league-picks", "Premier League Picks"),   # 2026-10-27
    ("march-madness", "March Madness"),   # 2026-10-27
    ("statistics-calculator", "Statistics Calculator"),   # 2026-10-23
    ("birthday-personality", "Birthday Personality"),   # 2026-10-23
    ("animal-personality", "Birthday Personality", "/birthday-personality"),   # 2026-12-07 sub-page
    ("seo", "SEO Checker"),   # 2026-10-23
    ("random-number-generator", "Random Number Generator"),   # 2026-10-23
    ("nhl-stats", "NHL Stats"),
    ("iq-test", "IQ Test"),
    ("falling-plank-simulator", "Falling Plank Simulator"),
    ("protractor", "Protractor"),
    ("eye-test", "Eye Test"),
    ("random-generators", "Random Generators"),
    ("dice-templates", "Dice Templates"),   # 2026-12-31
    ("dice-roller", "Dice Roller"),   # 2026-10-23
    ("exif-viewer", "EXIF Viewer"),
    ("gps-camera", "GPS Camera"),
    ("contraction-timer", "Contraction Timer"),
    ("bmr-calculator", "BMR Calculator"),
    ("midterm-grade-calculator", "Grade Calculator", "/gradecalculator"),   # also built by build_tool_apps.py
    ("cwa-calculator", "CWA / WAM Calculator"),   # also built by build_tool_apps.py
    ("primes", "Prime Numbers"),   # also built by build_tool_apps.py
    ("cryptography", "Cryptography Lab"),   # also built by build_tool_apps.py
    ("quantum-cryptography", "Cryptography Lab", "/cryptography"),
    ("quantum-safe-check", "Cryptography Lab", "/cryptography"),
    ("relative-speed-calculator", "Relative Speed and Strength Calculator"),   # also built by build_tool_apps.py
    ("relative-time-calculator", "Relative Time Calculator"),   # also built by build_tool_apps.py
    ("practice-tests", "MES Practice Tests"),   # MES Practice Tests hub + four FSA-style test pages (built by build_tool_apps.py)
    ("fsa-grade-4-numeracy", "MES Practice Tests", "/practice-tests"),
    ("fsa-grade-4-literacy", "MES Practice Tests", "/practice-tests"),
    ("fsa-grade-7-numeracy", "MES Practice Tests", "/practice-tests"),
    ("fsa-grade-7-literacy", "MES Practice Tests", "/practice-tests"),
    ("grade-3-math-practice-test", "MES Practice Tests", "/practice-tests"),
    ("grade-5-math-practice-test", "MES Practice Tests", "/practice-tests"),
    ("grade-6-math-practice-test", "MES Practice Tests", "/practice-tests"),
    ("grade-8-math-practice-test", "MES Practice Tests", "/practice-tests"),
    ("grade-10-numeracy-practice-test", "MES Practice Tests", "/practice-tests"),
    ("bmi-tracker", "BMI Calculator", "/bmicalculator"),   # 2026-12-29 the calculator's diary on its own page (brand option)
    ("bmi-calculator-kids", "BMI Calculator", "/bmicalculator"),   # 2026-10-27 kids & teens sub-page of the BMI brand (brand option)
    ("calculadora-gpa", "Calculadora de GPA"),   # GPA Calculator in another language (build_tool_apps.py GP_LANG_SLUGS)
    ("calculateur-gpa", "Calculateur de GPA"),   # GPA Calculator in another language (build_tool_apps.py GP_LANG_SLUGS)
    ("calculadora-gpa-pt", "Calculadora de GPA"),   # GPA Calculator in another language (build_tool_apps.py GP_LANG_SLUGS)
    ("gpa-jisuanqi", "GPA 计算器"),   # GPA Calculator in another language (build_tool_apps.py GP_LANG_SLUGS)
    ("gpa-calculator-hindi", "GPA कैलकुलेटर"),   # GPA Calculator in another language (build_tool_apps.py GP_LANG_SLUGS)
    ("calculadora-imc", "Calculadora IMC"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("calculadora-imc-pt", "Calculadora de IMC"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("kalkulator-bmi", "Kalkulator BMI"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("calcul-imc", "Calcul IMC"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("bmi-rechner", "BMI-Rechner"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("calcolo-bmi", "Calcolo BMI"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("vucut-kitle-indeksi", "VKİ Hesaplama"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("tinh-chi-so-bmi", "Tính chỉ số BMI"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("kalkulator-bmi-pl", "Kalkulator BMI"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("hasibat-kutlat-al-jism", "حاسبة كتلة الجسم"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("bmi-calculator-hindi", "बीएमआई कैलकुलेटर"),   # BMI Calculator in another language (build_tool_apps.py BMI_LANG_SLUGS)
    ("shear-stress-calculator", "Mechanics of Materials", "/materials"),   # MES Mechanics of Materials family page (brand option in build_tool_apps.py)
    ("bending-stress-calculator", "Mechanics of Materials", "/materials"),   # 2026-10-29: 5th page of the family (beams)
    ("luders-bands", "Mechanics of Materials", "/materials"),
    ("ductile-fracture-simulator", "Mechanics of Materials", "/materials"),   # 2026-11-18: voids & ductile fracture (own source, materials brand)   # 2026-11-10: Lüders band simulator (own source, materials brand)
    ("tensile-test-simulator", "Mechanics of Materials", "/materials"),   # MES Mechanics of Materials family page (brand option in build_tool_apps.py)
    ("youngs-modulus-calculator", "Mechanics of Materials", "/materials"),   # MES Mechanics of Materials family page (brand option in build_tool_apps.py)
    ("materials", "Mechanics of Materials"),   # also built by build_tool_apps.py
    ("matrix-calculator", "Matrix Calculator for Machine Learning"),   # also built by build_tool_apps.py
    ("trigonometry", "Trigonometry Calculator"),   # also built by build_tool_apps.py
    ("geometry", "Geometry & Angle Lab"),   # also built by build_tool_apps.py
    ("shapes-calculator", "Volume, Area & Surface Area Calculator"),   # also built by build_tool_apps.py
    ("pregnancy-calorie-calculator", "Pregnancy Calorie Calculator"),   # also built by build_tool_apps.py
    ("body-surface-area-calculator", "Body Surface Area Calculator"),   # also built by build_tool_apps.py
    ("one-rep-max-calculator", "One-Rep Max Calculator"),   # also built by build_tool_apps.py
    ("sleep-calculator", "Sleep Calculator"),   # also built by build_tool_apps.py
    ("calories-burned-calculator", "Calories Burned Calculator"),   # also built by build_tool_apps.py
    ("protein-intake-calculator", "Protein Intake Calculator"),   # also built by build_tool_apps.py
    ("pace-calculator", "Running Pace Calculator"),   # also built by build_tool_apps.py
    ("waist-to-hip-ratio-calculator", "Waist-to-Hip Ratio Calculator"),   # also built by build_tool_apps.py
    ("heart-rate-zone-calculator", "Heart Rate Zone Calculator"),   # also built by build_tool_apps.py
    ("tdee-calculator", "TDEE Calculator"),   # also built by build_tool_apps.py
    ("water-intake-calculator", "Water Intake Calculator"),   # also built by build_tool_apps.py
    ("ideal-weight-calculator", "Ideal Weight Calculator"),   # also built by build_tool_apps.py
    ("macro-calculator", "Macro Calculator"),   # also built by build_tool_apps.py
    ("body-fat-calculator", "Body Fat Calculator"),   # also built by build_tool_apps.py   # also built by build_tool_apps.py
    ("pregnancy-test-calculator", "When to Take a Pregnancy Test"),
    ("conception-date-calculator", "Conception Date Calculator"),
    ("weeks-pregnant-calculator", "How Many Weeks Pregnant Am I? Week-by-Week Calculator"),   # also built by build_tool_apps.py
    ("2d-graphing-calculator", "2D Graphing Calculator"),   # also built by build_tool_apps.py   # also built by build_tool_apps.py
    ("3d-graphing-calculator", "3D Graphing Calculator"),   # also built by build_tool_apps.py
    ("cas-calculator", "CAS Calculator"),   # the three CAS pages, built by build_tool_apps.py
    ("derivative-calculator", "Derivative Calculator"),
    ("integral-calculator", "Integral Calculator"),
    ("share", "Share Launcher"),   # also built by build_tool_apps.py
    ("search", "Site Search"),     # also built by build_tool_apps.py
    ("calendar", "Calendar"),      # also built by build_tool_apps.py
    ("search-engines", "Search Engines"),
    ("reverse-image-search", "Reverse Image Search"),   # also built by build_tool_apps.py   # also built by build_tool_apps.py (wide page)
    ("ai-detector", "AI Detector"),   # also built by build_tool_apps.py
    ("site-index", "Site Index"),
    ("ads", "MES Ads"),
    ("search-console", "MES Search Console"),
    ("installs", "MES App Installs"),
    ("dashboard", "MES Dashboard"),
    ("edits", "MES Edits"),
    ("qc", "MES Quality Control"),
    ("stream-prep", "MES Stream Prep"),
    ("polls-stats", "MES Polls Stats"),
    ("hf32-simulator", "MES HF32 Simulator"),
    ("comments", "MES Comments"),
    ("galleries", "MES Galleries"),
    ("galleries-studio", "MES Galleries"),
    ("fav", "MES Favourites"),
    ("ratings", "MES Ratings"),
    ("premium", "MES Premium"),
    ("things-i-use", "Things I Use"),
    ("kids", "MES Kids"),   # MES Kids hub + activities (ad-free; built by build_tool_apps.py)
    ("kids-flashcards", "MES Kids", "/kids"),
    ("kids-animal-sounds", "MES Kids", "/kids"),
    ("kids-abc", "MES Kids", "/kids"),
    ("kids-shapes", "MES Kids", "/kids"),
    ("kids-numbers", "MES Kids", "/kids"),
    ("kids-math", "MES Kids", "/kids"),
    ("kids-bible", "MES Kids", "/kids"),
    ("contact.html", "Contact MES"),   # built by build_tool_apps.py (out=contact.html)
    ("compress", "MES Compressor"),
    ("compress-video", "MES Video Compressor"),
    ("video", "MES Video Editor"),
    ("convert-video", "MES Video Converter"),
    ("docx", "MES Word Viewer"),
    ("notes", "MES Notes"),
    ("notes-record", "MES Notes Recordings", "/notes"),   # 2026-12-21 sub-page (brand option)
    ("text", "MES Text Viewer"),
    ("excel", "MES Spreadsheet Viewer"),
    ("fonts", "MES Font Preview and Finder"),
    ("font-finder", "MES Font Finder"),
    ("llm-simulator", "MES Toy Language Model Simulator"),
    ("letter-recognition", "MES Letter and Digit Recognition"),
    ("neural-network-playground", "MES Neural Network Playground"),
    ("browser", "Browser Extensions"),   # also built by build_tool_apps.py
    ("videospeed", "Video Speed Controller"),
    ("read-aloud", "Read Aloud"),
    ("dark-mode", "Dark Mode"),
    ("volume-booster", "Volume Booster"),   # download page of the MES volume booster extension
    ("brave-setup", "MES Setup for Brave"),
    ("text-size", "Text Size"),   # download page of the MES text size extension   # download page of the MES dark / light mode browser extension   # download page of the MES text-to-speech browser extension   # download page of the MES browser extension   # also built by build_tool_apps.py (ad-free)
    ("go", "Short Links"),   # also built by build_tool_apps.py (wide, ad-free)   # also built by build_tool_apps.py (wide page, ad-free)
    ("typing-test", "Typing Test"),   # also built by build_tool_apps.py
    ("typing-test-voice", "Typing Test", "/typing-test"),   # voice typing test: same brand, built by build_tool_apps.py
    ("typing-test-transcribe", "Typing Test", "/typing-test"),   # transcription test: a sub-page of the Typing Test brand (brand option in build_tool_apps.py)
    ("copy-text", "Copy Text"),    # also built by build_tool_apps.py
    ("crm", "CRM"),    # also built by build_tool_apps.py
    ("pronounce", "Pronounce"),
    ("define", "Dictionary"),
    ("bible", "Bible"),
    ("tetragrammaton", "MES Bible", "/bible"),   # article: a sub-page of the Bible brand
    ("sum-of-integers-calculator", "Sum of Integers Calculator"),   # also built by build_tool_apps.py
    ("infinite-series-calculator", "Infinite Series Calculator"),   # also built by build_tool_apps.py
    ("alternating-series-calculator", "Alternating Series Calculator"),   # also built by build_tool_apps.py
    ("reynolds-number-calculator", "Reynolds Number Calculator"),   # also built by build_tool_apps.py
    ("photoelectric-effect-simulator", "Photoelectric Effect"),   # also built by build_tool_apps.py (wide page, dark apparatus stage)
    ("atomic-clock-simulator", "Atomic Clock Simulator"),   # also built by build_tool_apps.py (wide page, dark stages)
    ("fountain-clock", "Caesium Fountain Clock"),   # the 3D fountain as its own page (shares the simulator's script)   # also built by build_tool_apps.py (wide page, dark stages)
    ("michelson-morley-experiment", "Michelson-Morley Simulator"),
    ("faster-than-light-shadow-simulator", "FTL Shadow Simulator"),   # also built by build_tool_apps.py (wide page, dark stages)   # also built by build_tool_apps.py (wide page, dark stages)
    ("pdf-tools", "PDF Tools", "/pdf"),
    ("merge-pdf", "Merge PDF", "/pdf"),   # PDF Tools family page (brand option in build_tool_apps.py)
    ("split-pdf", "Split PDF", "/pdf"),   # PDF Tools family page (brand option in build_tool_apps.py)
    ("organize-pdf", "Organize PDF", "/pdf"),   # PDF Tools family page (brand option in build_tool_apps.py)
    ("jpg-to-pdf", "JPG to PDF", "/pdf"),   # PDF Tools family page (brand option in build_tool_apps.py)
    ("pdf-to-jpg", "PDF to JPG", "/pdf"),   # PDF Tools family page (brand option in build_tool_apps.py)
    ("compress-pdf", "Compress PDF", "/pdf"),   # PDF Tools family page (brand option in build_tool_apps.py)
    ("pdf", "PDF Editor"),   # also built by build_tool_apps.py (wide page, always-dark workspace, pdf.js + pdf-lib)
    ("3d-studio", "MES 3D Studio"),
    ("911-3d", "MES 9/11 3D"),
    ("brick-builder", "MES Brick Builder"),
    ("brick-crash-test", "MES Brick Crash Test", "/brick-builder"),
    ("photo", "Photo Editor"),
    ("draw", "Draw"),   # 2026-11-10   # also built by build_tool_apps.py (wide page, always-dark editor workspace)
    ("audio", "Audio Editor"),   # also built by build_tool_apps.py (always-dark editor workspace, MESDenoise)
    ("audio-editor-hindi", "Audio Editor", "/audio-editor-hindi"),   # MES Audio Editor in another language (build_tool_apps.py AU_LANG_SLUGS)
    ("audio-editor-bangla", "Audio Editor", "/audio-editor-bangla"),   # MES Audio Editor in another language (build_tool_apps.py AU_LANG_SLUGS)
    ("audio-editor-tamil", "Audio Editor", "/audio-editor-tamil"),   # MES Audio Editor in another language (build_tool_apps.py AU_LANG_SLUGS)
    ("audio-editor-telugu", "Audio Editor", "/audio-editor-telugu"),   # MES Audio Editor in another language (build_tool_apps.py AU_LANG_SLUGS)
    ("audio-editor-marathi", "Audio Editor", "/audio-editor-marathi"),   # MES Audio Editor in another language (build_tool_apps.py AU_LANG_SLUGS)
    ("audio-editor-urdu", "Audio Editor", "/audio-editor-urdu"),   # MES Audio Editor in another language (build_tool_apps.py AU_LANG_SLUGS)
    ("editor-de-audio", "Audio Editor", "/editor-de-audio"),   # MES Audio Editor in another language (build_tool_apps.py AU_LANG_SLUGS)
    ("editor-de-audio-pt", "Audio Editor", "/editor-de-audio-pt"),   # MES Audio Editor in another language (build_tool_apps.py AU_LANG_SLUGS)
    ("editor-audio", "Audio Editor", "/editor-audio"),   # MES Audio Editor in another language (build_tool_apps.py AU_LANG_SLUGS)
    ("darkroom", "Darkroom"),
    ("image-converter", "Image Converter"),   # also built by build_tool_apps.py
    ("scan", "Scanner"),   # also built by build_tool_apps.py
    ("upscale", "Upscale"),   # also built by build_tool_apps.py
    ("watermark-remover", "Watermark Remover"),   # also built by build_tool_apps.py
    ("ascii", "ASCII Camera"),
    ("optical-illusions", "Optical Illusions"),
    ("app-screenshots", "App Store Screenshot Maker"),
    ("parallax", "3D Photo &amp; Parallax"),
    ("shaders", "Shader Gallery"),
    ("sfx", "Sound Effect Maker"),
    ("pet-lookalike", "Pet & Owner Lookalike"),
    ("spook-calculator", "Spook Calculator"),
    ("record", "Screen Recorder"),
    ("screenshot", "Screenshot"),
    ("3d-fluid-simulator", "3D Fluid Simulator"),   # also built by build_tool_apps.py (wide page, WebGL2 smoke)
    ("buddhabrot", "Buddhabrot Explorer"),
    ("time-dilation", "Time Dilation Simulator"),
    ("mandelbrot", "Mandelbrot Explorer"),   # also built by build_tool_apps.py (tools sidebar collection, worker-pool canvas)
    ("electromagnetic-fields-simulator", "Electromagnetic Fields"),
    ("magnetic-isopotentials", "Magnetic Isopotentials"),
    ("grounding-rod-simulator", "Ground Rod Simulator"),
    ("home-wiring", "Home Wiring Simulator"),
    ("double-pendulum", "Double Pendulum"),
    ("crash-physics", "Crash Physics"),
    ("bridge-builder", "Bridge Builder"),
    ("car-sandbox", "Car Sandbox"),   # 2026-11-12
    ("bike-ride", "Bike Ride"),   # 2026-12-28
    ("vancouver-train-ride", "Vancouver Train Ride"),   # 2026-12-28
    ("flight-simulator", "Flight Simulator"),   # 2026-12-11: Car Sandbox started in the plane
    ("gta", "MES GTA 6 Hub"),   # MES GTA 6 Hub + three pages (build_tool_apps.py, src tool_apps_src/gta)
    ("gta-stunt-jump-simulator", "MES GTA 6 Hub", "/gta"),
    ("gta-6-countdown", "MES GTA 6 Hub", "/gta"),
    ("gta-6-download-time", "MES GTA 6 Hub", "/gta"),
    ("gta-6-map", "MES GTA 6 Hub", "/gta"),
    ("gta-music", "MES GTA 6 Hub", "/gta"),
    ("neuron-simulator", "Neuron Simulator"),
    ("spin-simulator", "Spin Simulator"),
    ("multibody-simulator", "Multibody Simulator"),
    ("gyroscope-simulator", "Gyroscope Simulator"),
    ("solstice", "Solstice & Seasons"),
    ("spin-half", "Spin-½ Lab"),
    ("quaternions", "Quaternion Lab"),
    ("maxwell-vortices", "Maxwell's Vortices"),
    ("spin-wave-field", "Spin Wave Field"),
    ("gnm", "German New Medicine"),
    ("negative-index", "Light & Metamaterials Lab"),
    ("hologram", "Hologram Simulator"),
    ("quantum-computing", "Quantum Computer Simulator"),   # also built by build_tool_apps.py
    ("maps", "Maps"),
    ("flights", "Flight Tracker"),
    ("weather", "Weather"),
    ("heart-simulator", "Heart Simulator"),
    ("hand-anatomy", "How Your Hand Works"),
    ("quantum", "Quantum Lab"),   # MES Quantum Lab (one source, six pages; build_tool_apps.py _qm)
    ("quantum-tunneling", "Quantum Lab", "/quantum"),
    ("quantum-double-slit", "Quantum Lab", "/quantum"),
    ("quantum-entanglement", "Quantum Lab", "/quantum"),
    ("hydrogen-atom", "Quantum Lab", "/quantum"),
    ("quantum-calculator", "Quantum Lab", "/quantum"),
    ("hutchison-effect-simulator", "Hutchison Effect Simulator"),
    ("orbit-simulator", "Orbit Simulator"),
    ("space-shuttle-simulator", "Space Shuttle Simulator"),   # 2026-11-19
    ("redshift-simulator", "Redshift Simulator"),
    ("projectile-motion-simulator", "Projectile Motion Simulator"),
    ("circuit-simulator", "Circuit Simulator"),
    ("hookes-law-simulator", "Hooke's Law & Springs Simulator"),
    ("lens-mirror-simulator", "Lens & Mirror Simulator"),
    ("half-life-simulator", "Half-Life Simulator"),
    ("standing-wave-simulator", "Standing Wave Simulator"),
    ("chords", "Chords & Scales"),
    ("metronome", "Metronome"),
    ("tuner", "Tuner"),
    ("ideal-gas-simulator", "Ideal Gas Simulator"),
    ("school-physics", "School Physics"),
    ("metric-tensor", "Metric Tensor Explorer"),
    ("black-hole-simulator", "Black Hole Simulator"),   # also built by build_tool_apps.py (tools sidebar collection, dark stages, four tabs)
    ("light-in-a-medium", "Light in a Medium"),   # also built by build_tool_apps.py (tools sidebar collection, dark stage)
    ("fluid-simulator", "Fluid Simulator"),   # also built by build_tool_apps.py (wide page, dark simulation stage)
    ("solar-system-today", "Solar System Today"),   # also built by build_tool_apps.py (wide page, dark planetarium stage)
    ("youtubemoney", "YouTube Money Calculator"),   # also built by build_tool_apps.py (ad-free)
    ("gpacalculator", "GPA Calculator"),   # also built by build_tool_apps.py (GPA Calculator 2.0)
    ("bmicalculator", "BMI Calculator"),   # also built by build_tool_apps.py (BMI Calculator 2.0)
    ("gradecalculator", "Grade Calculator"),
    ("weighted-average-calculator.html", "Grade Calculator", "/gradecalculator"),   # Weighted Average 2.0: a page inside the Grade Calculator folder   # also built by build_tool_apps.py (Grade Calculator 2.0)
    ("vatcalculator", "VAT Calculator"),   # also built by build_tool_apps.py (VAT Calculator 2.0)
    ("how-much-do-youtubers-make", "YouTube Money", "/youtubemoney"),   # a sub-page of the YouTube Money site (brand option in build_tool_apps.py); wide, ad-free
    ("mortgagecalculator", "Mortgage Calculator"),   # also built by build_tool_apps.py (Mortgage Calculator 2.0)
]

START, END = "/* TOOL-DARK:START -- generated by add_tool_page_controls.py, do not edit */", "/* TOOL-DARK:END */"
DC_TAG = '<script src="/main_js/display-controls.js?v=1.7" defer></script>'


# ------------------------------------------------------------------ colour mapping
def parse_color(tok):
    tok = tok.strip().lower()
    if tok == "white":
        return (255, 255, 255, 1.0)
    if tok == "black":
        return (0, 0, 0, 1.0)
    if tok.startswith("#"):
        h = tok[1:]
        if len(h) in (3, 4):
            h = "".join(c * 2 for c in h)
        r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
        return (r, g, b, int(h[6:8], 16) / 255 if len(h) == 8 else 1.0)
    m = re.match(r"rgba?\(([^)]*)\)", tok)
    if m:
        p = [x.strip() for x in re.split(r"[,/\s]+", m.group(1).strip()) if x.strip()]
        r, g, b = (float(x) for x in p[:3])
        a = float(p[3].rstrip("%")) / (100 if p[3].endswith("%") else 1) if len(p) > 3 else 1.0
        return (r, g, b, a)
    return None


def fmt(r, g, b, a):
    r, g, b = (max(0, min(255, round(v))) for v in (r, g, b))
    return "#%02x%02x%02x" % (r, g, b) if a >= 0.999 else "rgba(%d,%d,%d,%.2f)" % (r, g, b, a)


def map_color(tok, kind):
    """kind: text | bg | border | var"""
    c = parse_color(tok)
    if c is None:
        return tok
    r, g, b, a = c
    h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    neutral = s < 0.30
    if kind == "text":
        if l > 0.9:
            return tok                       # near-white text sits on an accent/dark surface: keep
        if neutral:
            l2 = min(0.95, max(0.62, 1 - l))
        else:
            l2 = max(l, 0.68)                # saturated accent text: lighten enough to read on dark
        s2 = s if not neutral else s * 0.5
    elif kind == "bg":
        if l > 0.72:                         # white / pastel tint -> dark surface
            l2 = min(0.24, max(0.10, 1 - l + 0.06))
            s2 = s * 0.45
        elif neutral:
            l2 = min(0.32, 1 - l) if l < 0.6 else 0.16
            s2 = s
        else:
            return tok                       # saturated mid/dark background (accent buttons, badges): keep
    elif kind == "border":
        if neutral:
            l2 = min(0.42, max(0.20, 1 - l + 0.06)) if l > 0.5 else max(l, 0.3)
            s2 = s
        else:
            l2 = max(l, 0.5) if l < 0.5 else min(0.4, 1 - l + 0.1)
            s2 = s
    else:  # var: custom property used as accent both for text and fills
        if neutral:
            return tok
        l2, s2 = max(l, 0.52), s
    r2, g2, b2 = colorsys.hls_to_rgb(h, l2, s2)
    return fmt(r2 * 255, g2 * 255, b2 * 255, a)


COLOR_RE = re.compile(r"#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b")


def prop_kind(prop):
    p = prop.strip().lower()
    if p.startswith("--"):
        return "var"
    if p in ("color", "fill"):
        return "text"
    if p in ("background", "background-color", "background-image"):
        return "bg"
    if p in ("stroke",) or p.startswith("border") or p in ("outline", "outline-color"):
        return "border"
    return None


# ------------------------------------------------------------------ css parsing
def strip_comments(css):
    return re.sub(r"/\*.*?\*/", "", css, flags=re.S)


def blocks(css):
    """Yield (selector, body) for every top-level rule; descend into @media (skipping @media print)."""
    i, n = 0, len(css)
    while i < n:
        j = css.find("{", i)
        if j < 0:
            break
        sel = css[i:j].strip()
        depth, k = 1, j + 1
        while k < n and depth:
            depth += {"{": 1, "}": -1}.get(css[k], 0)
            k += 1
        body = css[j + 1:k - 1]
        if sel.startswith("@media"):
            if "print" not in sel:
                yield from blocks(body)
        elif not sel.startswith("@"):
            yield sel, body
        i = k


# the dark surface behind a picture (--xx-bg:#05070d) is already dark: "lighten the accent" turned it bright blue in dark mode (2026-12-24)
SURFACE_VAR = re.compile(r"^--[\w-]*(?:bg|stage|panel|deep|frame|barc|trayc)\d*$")


def is_dark_surface(prop, val):
    c = parse_color(val) if COLOR_RE.fullmatch(val.strip()) else None
    return bool(c and SURFACE_VAR.match(prop.strip()) and colorsys.rgb_to_hls(*(v / 255 for v in c[:3]))[1] < 0.3)


def derive_dark(tool_css):
    out, seen = [], set()
    for sel, body in blocks(strip_comments(tool_css)):
        decls = []
        for d in re.split(r";(?![^(]*\))", body):
            if ":" not in d:
                continue
            prop, val = d.split(":", 1)
            kind = prop_kind(prop)
            if not kind or "url(" in val or "var(" in val and kind != "var" and not COLOR_RE.search(val):
                continue
            if kind == "var" and is_dark_surface(prop, val):
                continue
            new = COLOR_RE.sub(lambda m: map_color(m.group(0), kind), val)
            if new != val:
                decls.append("%s:%s" % (prop.strip(), new.strip()))
        if not decls:
            continue
        parts = [s.strip() for s in re.split(r",(?![^(]*\))", sel) if s.strip()]
        parts = [s for s in parts if not re.match(r"^(a|body|html|\*)(?![\w-])", s) and not s.startswith(".hide")]
        if not parts:
            continue
        rule = "%s{%s}" % (",".join("body.dark-mode " + s for s in parts), ";".join(decls))
        if rule not in seen:
            seen.add(rule)
            out.append(rule)
    return out


GENERIC = (
    "body.dark-mode .page-content :where(div,span,p,li,ul,ol,h1,h2,h3,h4,h5,h6,td,th,label,summary,small,strong,b,em,i,code,pre,"
    "legend,figcaption,dl,dt,dd,blockquote,caption,cite,button,input,select,textarea){color:#d8d8d8}\n\t"
    "body.dark-mode .page-content :where(sub,sup){color:inherit}\n\t"   # the page reset paints sub/sup #333
    "body.dark-mode .page-content :where([aria-pressed=\"true\"],[aria-selected=\"true\"],.tu-btn--primary) :where(small,span,b,strong){color:inherit}\n\t"   # counts inside selected chips follow the chip's text
    "body.dark-mode .page-content code{background-color:#33363d;color:#f0a8bd}\n\t"   # bootstrap's pink-on-pink <code> chip
    "body.dark-mode .page-content .btn-default{background-color:#2e2e2e;background-image:none;color:#ddd;border-color:#555}"   # bootstrap default buttons (speedreader)
)


# ------------------------------------------------------------------ page patching
def accent_of(text):
    m = re.search(r"\.info-bar,\.color-box,\.navbar,\.footer\s*\{background-color:(#[0-9a-fA-F]{6});", text)
    return m.group(1) if m else None


def tool_style_span(text):
    """(start, end) of the tool-specific <style> body: the one after '</style>\\t<style>' and before fb:app_id."""
    m = re.search(r"</style>\s*<style>", text)
    if not m:
        return None
    s = m.end()
    e = text.index("</style>", s)
    return s, e


def compact_css(accent):
    css = cnb.CSS_TEMPLATE.replace("#277bb6", accent)
    r, g, b = (int(accent[i:i + 2], 16) for i in (1, 3, 5))
    css = css.replace("rgba(39,123,182,", "rgba(%d,%d,%d," % (r, g, b))
    return css.replace("this page has no #header-controls div, so there's\n   less to reserve room for.",
                       "display-controls.js pins the A-/A+/moon buttons into its right end.")


def patch(text, dirname, title, home=None):
    notes = []
    accent = accent_of(text)
    if not accent:
        return None, ["no shell accent colour found"]
    span = tool_style_span(text)
    if not span:
        return None, ["tool <style> not found"]
    # the header logo: fix_header_first_paint.py turned its lazy data-src into a plain src
    tag = re.search(r'<img[^>]*\bid="logo"[^>]*>', text)
    logo = re.search(r'\b(?:data-)?src="(/[^"]*/logo\.png[^"]*)"', tag.group(0) if tag else "")
    if not logo:
        logo = re.search(r'data-src="(/[^"]*/logo\.png[^"]*)"', text)
    logo = logo.group(1) if logo else "https://mes.fm/img/logo-mark.png"

    # -- 1. floating bar
    if 'id="compact-nav"' not in text:
        css = compact_css(accent)
        m = cnb.CSS_ANCHOR_RE.search(text)
        if not m:
            return None, ["compact-nav CSS anchor not found"]
        text = text[:m.start()] + css + text[m.start():]
        if text.count(cnb.HTML_ANCHOR) != 1 or text.count(cnb.JS_ANCHOR) != 1:
            return None, ["compact-nav HTML/JS anchor not found"]
        html = cnb.build_html(title, home or "/" + dirname).replace("https://mes.fm/img/logo-mark.png", logo)
        html = re.sub(r'    <li><a href="/" tabindex="-1"><b>MES.fm</b></a></li>',
                      '    <li><a href="/" tabindex="-1"><b>MES.fm</b></a></li>', html)
        text = text.replace(cnb.HTML_ANCHOR, html + cnb.HTML_ANCHOR, 1)
        text = text.replace(cnb.JS_ANCHOR, cnb.JS_ANCHOR + cnb.JS_BLOCK, 1)
        notes.append("floating bar")

    # -- 3. generated dark block (strip any previous copy first so the derivation sees only hand-written CSS). It goes back exactly where the
    #    old copy was, and on a fresh page it is added after the floating-bar CSS (step 1 runs first), so a second run never moves it:
    #    before 2026-11-05 a fresh page got [dark, bar] and the next run rewrote it as [bar, dark]
    dark_re = re.compile(r"\n\t" + re.escape(START) + r".*?" + re.escape(END) + r"\n", re.S)
    old_dark = dark_re.search(text)
    text = dark_re.sub("", text)
    s, e = tool_style_span(text)
    dark = derive_dark(text[s:e].replace(compact_css(accent), ""))
    block = "\n\t%s\n\t%s\n\t%s\n\t%s\n" % (START, GENERIC, "\n\t".join(dark), END)
    at = old_dark.start() if old_dark and s <= old_dark.start() <= e else e
    text = text[:at] + block + text[at:]
    notes.append("dark: %d rules" % len(dark))

    # -- 2. controls
    if DC_TAG not in text:
        if "display-controls.js" in text.split("</style>")[-1]:
            text = re.sub(r'<script src="/main_js/display-controls\.js[^"]*" defer></script>', DC_TAG, text, count=1)
        else:
            text = text.replace(cnb.JS_BLOCK, cnb.JS_BLOCK + DC_TAG, 1)
        notes.append("controls script")
    if 'id="main-content" data-tool' not in text:
        if text.count('<div id="main-content">') != 1:
            return None, ["#main-content not unique"]
        text = text.replace('<div id="main-content">', '<div id="main-content" data-tool data-text-scale>', 1)
        notes.append("data-tool")
    return text, notes


def only_match(path, only, site):
    """--only: True when the page is one of the named ones (folder slug = its index.html, or a path relative to mes.fm/)."""
    if not only:
        return True
    rel = os.path.relpath(str(path), str(site)).replace(os.sep, "/")
    return any(rel in (o, o + "/index.html", o + ".html") for o in only)


def main():
    changed = 0
    for entry in TOOLS:
        d, title = entry[0], entry[1]
        p = SITE / d if d.endswith(".html") else SITE / d / "index.html"   # "<folder>/<page>.html" = a page inside another site's folder
        if not only_match(p, ONLY, SITE):
            continue
        old = p.read_text(encoding="utf-8")
        new, notes = patch(old, d, title, entry[2] if len(entry) > 2 else None)
        if new is None:
            print("%-18s SKIPPED: %s" % (d, "; ".join(notes)))
            continue
        print("%-18s %s%s" % (d, "; ".join(notes), "" if new != old else "  (no change)"))
        if new != old:
            changed += 1
            if APPLY:
                p.write_text(new, encoding="utf-8")
    print("%d pages %s" % (changed, "written" if APPLY else "would change (dry run -- pass --apply)"))


if __name__ == "__main__":
    main()
