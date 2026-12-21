# MES Gallery apps (fm.mes.gallery): what is built and what is left

Built 2026-12-21 (/edits 105c1e43c1c7). **One app, not two:** Gallery and Watch would both register for the same video files and only compete for them; in one app
the viewer opens at once and "Watch" hands the video (and the ones after it) to the player with resume and Up next. Pages: `build-www.py` (docstring);
shell in `app/`. Phones: this folder (Capacitor 8 + our plugin MesMedia). Mac / Windows: `../gallery-desktop` (Electron 45).

## Rebuild
Web change first: `python3 build_tool_apps.py --only=gallery,watch --apply`, then
- phones: `python3 build-www.py && npx cap sync` (npm install first in a fresh clone)
  - Android: `cd android && JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home ./gradlew bundleRelease`
  - iPhone: `cd ios/App && xcodegen generate`, then xcodebuild archive / -exportArchive as in pdf-app/store/README.md
- desktop: `cd ../gallery-desktop && npm install && npm test && npm start`; `npm run dist:mac` (signs, and notarizes with the APPLE_API_* variables, see
  screenshot-desktop), `npm run dist:win`, `python3.14 build-msix.py`.

## Tested 2026-12-21
- Mac app (packaged): double-click a HEIC opens it with the rest of its folder, library folder, search, AI search, Trash (dialog mocked), Watch, YouTube, first start.
- iOS 27.2 simulator: photo permission, library, search, HEIC, videos with seeking, Watch, AI search, "MES Gallery" button in Files, YouTube link -> mes.fm/watch.
- Android 17 emulator: the same, plus Android's own trash question and VIEW from another app.
- NOT tested: a real phone, a real Windows PC (the installer and MSIX were only built), "make default" on a Mac with this app (the system call itself was checked
  without changing anything), iCloud-only photos, libraries of tens of thousands, sharing, iPhone landscape, iPad (iPhone only, like the others).

## Left, all needing the owner's OK
1. Android signing key `~/keystores/gallery-release.jks` + `android/keystore.properties` (the bundle builds unsigned without it).
2. Google Play: app record, closed testing Alpha + mes-android-testers, release 1.0.0 (1). Needs the **photo and video permissions declaration**: core use = gallery app.
3. App Store: register fm.mes.gallery, app record, build, screenshots. Photo access text is in Info.plist. Data Not Collected.
4. Mac: notarize (needs an upload to Apple), then a GitHub release + `desktop.json`-style links + a card in `build_desktop_apps.py`.
5. Microsoft Store: reserve "MES Gallery", check the identity in `gallery-desktop/build-msix.py`, upload the MSIX.
6. Optional: Mac App Store (provisioning profile first; `npm run dist:mas`).
7. After approval: links in mobile-apps.html, android-testers.js, APP_STORE in build_tool_apps.py, installs lib, apps/latest.json.

## Listing text (draft)
Name: MES Gallery: Photos & Videos. Subtitle: Find any photo in plain words.
Open your photos and videos fast, and find them by typing what you remember: "last summer", "videos over 2 minutes", "Paris", "4+ stars", "screenshots from today".
Add your own tags. Turn on AI search to find pictures by what they show ("dog on a beach"): it runs on your device and nothing is uploaded. Big viewer with zoom,
slideshow, video speed 0.25x to 4x, frame steps and A-B loops. No ads, no account.
