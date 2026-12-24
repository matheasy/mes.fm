# tuner
- **Tuner** (2026-12-23, /edits ab6fe52128be): `/tuner`. Shared parts: see `chords.md`. Tests `node tool_apps_src/tuner-tests.js` (about 5 s).
  - Pitch = autocorrelation of a Hann window divided by the window's own autocorrelation (Boersma), done with an FFT. Peaks are refined with sinc interpolation (parabolas were 6 cents off above 3 kHz) and sharpened on a later period, then a median of 7. Made tones land within 0.02 cents.
  - The microphone is asked for only after a press, with echo / noise / gain processing off; nothing is stored or sent. Each refusal has its own message (blocked, none found, used by another app).
  - "Try without a microphone" plays a made-up string that is out of tune, with a peg to turn: also the way to test without a microphone.
  - Checked with a stand-in microphone stream (-20 cents read as -20.03), NOT with a real instrument.
  - Debug: `MESTunerDebug` (`feed(hz, n)`, `frame(dt)`).
  - Icon and share picture are drawn stand-ins: on 2026-12-23 ChatGPT was out of images, Gemini gave errors, Grok hung. Prompts are at the end of `grok-prompts-placeholders.md`; import with `/usr/bin/python3 import_grok_art.py tuner --apply` and bump the card's `?v=`.
