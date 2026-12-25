# typing-app

- **MES Typing Test** (2026-12-24, `fm.mes.typing`; iPhone, iPad, Android, Mac, Windows): the pages `typing-test`, `typing-test-transcribe` and `typing-test-voice` as one app with tabs Type, Listen, Speak and Progress. Made by the bundle generator (`app-bundles.md`) from `app-bundles/typing/`; phone project `typing-app/`, computer program `desktop-shell/apps/typing/`.

## Decisions

- **Progress instead of a list:** `last` in bundle.json gives an app its own last page (`home.html`, `home.css`, `home-extra.js`, sums in `progress-lib.js`). It reads what the pages already store (`mes-typingtest:v1`, `mes-transcribe:v1`, `mes-voicetest:hist`). A personal best needs 70 % accuracy (`fair()`), or hammering the keys would be a record.
- **No leaderboard in the app**, so "no data collected" stays true. Challenge links open mes.fm.
- **Speak per device** (tried, not assumed): Android's web view has neither speechSynthesis nor SpeechRecognition; the iPhone's has only speechSynthesis; Electron has a SpeechRecognition that never answers. So phones use the own plugin `MesSpeech` (`native/MesSpeechPlugin.swift` / `.java`, bridge in `tool-extra-1-speech.js`) and the Mac / Windows program leaves Speak out (`phones` in bundle.json; its texts say where Speak is).
- **Android recognition lost words** between sessions (21 of 48 in the first version). Now the app records itself (AudioRecord) and hands the sound to the recogniser (`EXTRA_AUDIO_SOURCE`, `EXTRA_SEGMENTED_SESSION`, Android 13+) and buffers it while a new session starts: 53 of 53 words, also through pauses of 3.5 s. Older Android: the service's own microphone.
- **iPhone:** on-device recognition where the language has it, else Apple's service. The simulator has no working recogniser (kLSRErrorDomain 300), so this part needs a real iPhone. A debug build on the simulator reads `/tmp/mes-typing-test.wav` instead of the microphone.
- **Digits:** recognisers write 12 for "twelve" and 7:00 for "seven"; `spell()` turns them into words before counting. The website still counts them as wrong.
- **On-screen keyboard:** `--see` (from visualViewport) keeps the text above it; buttons use `mousedown` + preventDefault so that the keyboard stays and the tap hits (Done and Replay moved away under the finger before).
- **Light mode fix on the website too:** the site paints every span #333, so words still to type looked typed. `.tt-words .tt-l` rules are more specific now.
- `few` in the program's app.json: short menu without the list, favourites and history.

## Tests

- `node app-bundles/typing/test-typing.mjs` (sums, speech joiner), `node app-bundles/check.mjs typing [--tablet|--desktop]`, `node app-bundles/check-android.mjs typing` (the installed app), `node desktop-shell/apps/typing/test.js` (28: types a whole test, hears a phrase).
- The pages: `node tool_apps_src/typing-test-tests.js`, `node tool_apps_src/typing-transcribe-tests.js`.
- Store pictures: `node app-bundles/shots.mjs typing`, in `desktop-shell/`: `node shots.js typing`. `sample.js` = invented results for the Progress picture.

## State (2026-12-25)

- GitHub release `typing-v1.0.0` is out (Mac Apple chip, Mac Intel, Windows). The built Mac program and the App Store build in the sandbox passed all 28 tests.
- App Store record 6851991569 (iPhone, iPad and Mac): texts, pictures, price, countries and the valid builds (iOS 1, Mac 1.0.0) are there. The owner confirmed the declarations on 2026-12-25 (both apps);
  age rating (4+) and content rights are set. **Not submitted:** App Privacy ("Data Not Collected") is published; first Speak has to be tried on a real iPhone, because speech
  recognition doesn't run in the simulator. TestFlight: internal group "Owner" (only the owner) made on 2026-12-25 through the API; it gets every build by itself. Then `node app-bundles/asc-phone.mjs typing --submit`, and `node asc-submit.mjs typing --apply` in `desktop-shell/`.
  `asc-submit.mjs --apply` submits by itself as soon as a build is valid: don't run it before the yes.
- Google Play: not created (weekly limit); the signed bundle and the answers are with the coordinator. Microsoft: texts and pictures ready, nothing before 2027-01-14.
- After approval: `android-testers.js`, `androidMenu` in site-search.js (`"6851991569": "typing"`), `apps/latest.json`, store links on the cards.
- Open check: the signed release APK was not opened on an emulator yet (the debug build before it was). Do it before the Play upload.
