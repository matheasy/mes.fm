#!/usr/bin/env python3
"""Cross-link calculators and tools in the horizontal info bar.

People using a calculator may like the tools, and vice-versa, so:
  * calculator pages (the calculator mini-sites and the four rebuilt apps) get a "Tools" item -> /tools
  * tool pages (timer, speedreader, emoji, latex, timezone, symbols, youtube-thumbnail, stats, ...) get "Calculators" -> /calculators (and "Tools" if their bar lacked it)
  * the four calculator apps and the tool pages therefore read  Home | Calculators | Tools | ...  like the hub nav.
The item goes in front of the first Donate / Subscribe / Contact Us item (else in front of MES.fm), so the section links stay
first and the bold MES.fm stays last. main.js highlights the active tab by position (`:eq(N)`), so any page whose active
index is at or after the insertion point (contact / donate pages) gets an explicit `info_bar_tab` one higher.
Idempotent (skips pages that already have the link). **Dry-runs by default; `--apply` writes.**
"""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "mes.fm"
APPLY = "--apply" in sys.argv

CALC_DIRS = {"calculadora-gpa", "calculateur-gpa", "calculadora-gpa-pt", "gpa-jisuanqi", "gpa-calculator-hindi", "expense-splitter", "compound-interest-calculator", "compound-interest-explained", "loan-calculator", "time-calculator", "shared-dna-calculator", "taxi-fare-calculator", "fuel-cost-calculator", "tip-calculator", "age-calculator", "statistics-calculator", "sum-of-integers-calculator", "infinite-series-calculator", "alternating-series-calculator", "reynolds-number-calculator", "bmicalculator", "calculadora-imc", "calculadora-imc-pt", "kalkulator-bmi", "calcul-imc", "bmi-rechner", "calcolo-bmi", "vucut-kitle-indeksi", "tinh-chi-so-bmi", "kalkulator-bmi-pl", "hasibat-kutlat-al-jism", "bmi-calculator-hindi", "body-fat-calculator", "macro-calculator", "ideal-weight-calculator", "water-intake-calculator", "tdee-calculator", "heart-rate-zone-calculator", "waist-to-hip-ratio-calculator", "pace-calculator", "protein-intake-calculator", "calories-burned-calculator", "sleep-calculator", "one-rep-max-calculator", "body-surface-area-calculator", "pregnancy-calorie-calculator", "shapes-calculator", "geometry", "trigonometry", "matrix-calculator", "materials", "youngs-modulus-calculator", "tensile-test-simulator", "shear-stress-calculator", "bending-stress-calculator", "luders-bands", "ductile-fracture-simulator", "bmi-tracker", "bmi-calculator-kids", "practice-tests", "fsa-grade-4-numeracy", "fsa-grade-4-literacy", "fsa-grade-7-numeracy", "fsa-grade-7-literacy", "grade-3-math-practice-test", "grade-5-math-practice-test", "grade-6-math-practice-test", "grade-8-math-practice-test", "grade-10-numeracy-practice-test", "relative-speed-calculator", "relative-time-calculator", "primes", "cwa-calculator", "midterm-grade-calculator", "bmr-calculator", "gradecalculator", "percentagecalculator", "mortgagecalculator", "inflationcalculator", "vatcalculator",
             "pokemongocalculator", "gpacalculator", "youtubemoney", "how-much-do-youtubers-make", "earth-curvature-calculator", "gematria",
             "impermanent-loss-calculator", "unit-conversion", "calculator", "2d-graphing-calculator", "3d-graphing-calculator", "days-between-dates-calculator", "ovulation-calculator", "period-calculator", "due-date-calculator", "baby-growth-percentile-calculator", "baby-feeding-log", "contraction-timer", "pregnancy-test-calculator", "conception-date-calculator", "weeks-pregnant-calculator", "cas-calculator", "derivative-calculator", "integral-calculator"}
TOOL_DIRS = {"clicker", "dice-templates", "rock-rumble", "jet-ski-racing", "parking-game", "math-duel", "projectile-motion-simulator", "circuit-simulator", "hookes-law-simulator", "lens-mirror-simulator", "chords", "metronome", "tuner", "half-life-simulator", "standing-wave-simulator", "ideal-gas-simulator", "school-physics", "paste", "plants", "gps-camera", "scan", "solstice", "optical-illusions", "watermark-remover", "notes", "notes-record", "blocks", "hover-racer", "droplet", "bubble-burst", "avatar", "landsnip", "cryptography", "quantum-cryptography", "quantum-safe-check", "chess", "falling-plank-simulator", "protractor", "eye-test", "bridge-builder", "car-sandbox", "bike-ride", "vancouver-train-ride", "flight-simulator", "font-finder", "gallery", "kids", "kids-flashcards", "kids-animal-sounds", "kids-abc", "kids-shapes", "kids-numbers", "kids-math", "kids-bible", "file-check", "password-check", "password-strength", "crypto-explorer", "hive-security", "jump-start", "how-a-car-works", "storage", "files", "browser-storage", "video", "convert-video", "narration", "audiobook", "ping", "feeds", "polls", "email", "ai", "ai-es", "ai-pt", "ai-fr", "ai-de", "ai-tr", "ai-ru", "ai-zh", "ai-hi", "ai-id", "ai-vi", "ai-ar", "ai-fa", "party", "stream-chat", "mic-test", "youtube-audio", "transcript", "watch", "database", "telegram", "x", "elections", "docx", "text", "pronounce", "define", "bible", "tetragrammaton", "nba-picks", "nfl-picks", "mlb-picks", "nhl-picks", "la-liga-picks", "premier-league-picks", "march-madness", "ratings", "things-i-use", "magnetic-isopotentials", "signals", "signals-fa", "signals-ar", "signals-es", "signals-pt", "signals-tr", "signals-ru", "signals-zh", "signals-hi", "signals-id", "signals-vi", "signals-de", "signals-fr", "debt-clock", "world-war-odds", "iran-war-tracker", "iran-war-tracker-fa", "iran-war-tracker-ar", "iran-war-tracker-es", "iran-war-tracker-pt", "iran-war-tracker-tr", "iran-war-tracker-ru", "iran-war-tracker-zh", "iran-war-tracker-hi", "iran-war-tracker-id", "iran-war-tracker-vi", "iran-war-tracker-de", "iran-war-tracker-fr", "market-cap", "sp500", "flights", "weather", "investment-tracker", "poker", "backgammon", "tic-tac-toe", "minesweeper", "solitaire", "spider-solitaire", "click-test", "connect-four", "free-kick", "golf", "basketball", "bowling", "curling", "billiards", "8-ball", "9-ball", "snooker", "birthday-personality", "animal-personality", "seo", "random-number-generator", "nhl-stats", "iq-test", "random-generators", "dice-roller", "compress", "compress-video", "fonts", "llm-simulator", "letter-recognition", "neural-network-playground", "redshift-simulator", "fav", "pdf-tools", "grounding-rod-simulator", "home-wiring", "julia-set-explorer", "time-dilation-explained", "archive", "tracking", "domain-lookup", "site-traffic", "exif-viewer", "reverse-image-search", "ai-detector", "photo", "darkroom", "draw", "3d-studio", "911-3d", "brick-builder", "brick-crash-test", "audio", "audio-editor-hindi", "audio-editor-bangla", "audio-editor-tamil", "audio-editor-telugu", "audio-editor-marathi", "audio-editor-urdu", "editor-de-audio", "editor-de-audio-pt", "editor-audio", "pdf", "merge-pdf", "split-pdf", "organize-pdf", "jpg-to-pdf", "pdf-to-jpg", "compress-pdf", "image-converter", "upscale", "ascii", "app-screenshots", "parallax", "shaders", "sfx", "pet-lookalike", "spook-calculator", "record", "screenshot", "3d-fluid-simulator", "photoelectric-effect-simulator", "fluid-simulator", "light-in-a-medium", "black-hole-simulator", "mandelbrot", "buddhabrot", "time-dilation", "metric-tensor", "orbit-simulator", "space-shuttle-simulator", "double-pendulum", "crash-physics", "gta", "gta-stunt-jump-simulator", "gta-6-countdown", "gta-6-download-time", "gta-6-map", "gta-music", "neuron-simulator", "spin-simulator", "multibody-simulator", "gyroscope-simulator", "spin-half", "quaternions", "maxwell-vortices", "spin-wave-field", "gnm", "negative-index", "hologram", "quantum-computing", "maps", "heart-simulator", "hand-anatomy", "quantum", "quantum-tunneling", "quantum-double-slit", "quantum-entanglement", "hydrogen-atom", "quantum-calculator", "hutchison-effect-simulator", "electromagnetic-fields-simulator", "atomic-clock-simulator", "fountain-clock", "michelson-morley-experiment", "faster-than-light-shadow-simulator", "browser", "videospeed", "read-aloud", "dark-mode", "volume-booster", "text-size", "brave-setup", "go", "timer", "clock", "reminder", "workout-planner", "birthday", "zodiac", "enigma", "countdown-timer", "stopwatch", "alarm-clock", "pomodoro-timer", "interval-timer", "new-year-countdown", "new-years-resolutions", "countdown-to-date", "speedreader", "emoji", "latex", "timezone", "symbols", "youtube-thumbnail", "stats", "share", "search", "calendar", "copy-text", "crm", "translate", "image-to-text", "typing-test", "typing-test-transcribe", "typing-test-voice", "solar-system-today", "search-engines", "site-index", "keys", "excel"}
LINKS = {"tools": ("Tools", "https://mes.fm/tools", "/tools"), "calculators": ("Calculators", "https://mes.fm/calculators", "/calculators")}
ITEM = re.compile(r'<li class="info-bar__item([^"]*)"[^>]*>\s*<a[^>]*href=["\']([^"\']*)["\'][^>]*>([^<]*)</a>\s*</li>', re.S)
UTILITY_LABELS = {"donate", "subscribe", "contact us"}


def patch(text, want):
    label, href, short = LINKS[want]
    m = re.search(r'<ul id="info-bar" class="info-bar[^"]*">(.*?)</ul>', text, re.S)
    if not m:
        return text, "no info bar"
    ul = m.group(1)
    items = list(ITEM.finditer(ul))
    if not items:
        return text, "no items"
    for it in items:
        if re.sub(r"\s+", " ", it.group(3)).strip().lower() == label.lower() or it.group(2).rstrip("/").endswith(short):
            return text, "already"
    labels = [re.sub(r"\s+", " ", it.group(3)).strip().lower() for it in items]
    pos = next((i for i, (it, l) in enumerate(zip(items, labels)) if l in UTILITY_LABELS or "utility" in it.group(1)), None)
    if pos is None:
        pos = next((i for i, l in enumerate(labels) if l == "mes.fm"), len(items) - 1)
    if want == "calculators":   # read Home | Calculators | Tools like the hub nav
        tools_pos = next((i for i, l in enumerate(labels) if l == "tools"), None)
        if tools_pos is not None:
            pos = tools_pos
    li = "<li class=\"info-bar__item\"><a class=\"info-bar__item__text\" href='%s'>%s</a></li>" % (href, label)
    start = m.start(1) + items[pos].start()
    new = text[:start] + li + text[start:]
    # keep main.js's positional active-tab index pointing at the same item
    mv = re.search(r"var MES_Vars\s*=\s*\{[^}]*\}", new)
    if mv:
        body = mv.group(0)
        cur = re.search(r"current_tab:\s*(-?\d+)", body)
        ib = re.search(r"info_bar_tab:\s*(-?\d+)", body)
        idx = int(ib.group(1)) if ib else (int(cur.group(1)) if cur else None)
        if idx is not None and idx >= pos:
            if ib:
                nb = body.replace(ib.group(0), "info_bar_tab: %d" % (idx + 1))
            else:
                nb = body.rstrip("}").rstrip() + ", info_bar_tab: %d }" % (idx + 1)
            new = new.replace(body, nb, 1)
    return new, "added"


def main():
    files = subprocess.run(["git", "ls-files", "mes.fm/*.html"], cwd=ROOT, capture_output=True, text=True).stdout.split()
    counts = {}
    for rel in files:
        parts = rel.split("/")
        top = parts[1] if len(parts) > 2 else None
        if top in CALC_DIRS:
            wants = ["tools"]
        elif top in TOOL_DIRS:
            wants = ["tools", "calculators"]      # Tools first, so Calculators lands in front of it: Home | Calculators | Tools
        else:
            continue
        if "/_http" in rel:
            continue
        p = ROOT / rel
        t = p.read_text(encoding="utf-8", errors="surrogateescape")
        new, why = t, "already"
        for want in wants:
            new, w = patch(new, want)
            if w == "added":
                why = "added"
        counts[(top, why)] = counts.get((top, why), 0) + 1
        if why == "added" and APPLY:
            p.write_text(new, encoding="utf-8", errors="surrogateescape")
    # the four apps also want Calculators before Tools (they had Calculators only, see build_tool_apps.py)
    for (top, why), n in sorted(counts.items(), key=lambda x: (x[0][0], x[0][1])):
        print("%-30s %-10s %d" % (top, why, n))
    print("(dry run -- pass --apply)" if not APPLY else "applied")


if __name__ == "__main__":
    main()
