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

## Store state (2026-12-21): records made, nothing submitted yet
- Android key `~/keystores/gallery-release.jks` (alias gallery, passwords in android/keystore.properties + `~/keystores/gallery-keystore.properties.bak`).
- App Store Connect: "MES Gallery: Photos & Videos", id **6850480337**, SKU mes-gallery, bundle fm.mes.gallery. 1.0.0 with build 3 attached (1 has the month-count bug; 1 and 2 lack the camera / microphone texts, so Take Video in the file picker would crash), texts, 4 screenshots,
  free, 174 countries (no China mainland), age answers copied from MES Scanner except web access = yes (Watch tab), automatic release. Privacy answer "no data collected" saved, not published.
  Content rights (shows third-party content) and App Privacy (data not collected) confirmed by the owner 2026-12-21. Left: match the violence / language age answers to the Play ones (now all "none"), Add for Review.
- Google Play: app id **4973525480099801267**. Listing, declarations (incl. photo and video permissions), Alpha track (mes-android-testers, 173 countries), draft release 1 (1.0.0) with the signed bundle.
  IARC terms accepted 2026-12-21; the questionnaire is a draft: online content = yes, violence = yes, stopped at "gross or gory", because the Watch tab's "Latest from" row features MES Truth (9/11 footage). Left: the owner decides (declare it, or leave that row out of the phone apps), finish it, then Save the release and send for review in Publishing overview.
- Microsoft: "MES Gallery" reserved 2026-12-21, Store ID **9ND2P06VBHL9**, identity matches `gallery-desktop/build-msix.py`. Must be submitted within three months.
- Push mes.fm before submitting: the privacy policy section #gallery-app and the Watch lookups the apps call must be live.

## Left
1. The "Left" lines above.
2. Desktop: rebuild (the builds in `gallery-desktop/dist` are from before the month-count fix), run the Windows build once on a real PC, notarize the Mac app, GitHub release + links + a card in `build_desktop_apps.py`, upload the MSIX.
3. Optional: Mac App Store (provisioning profile first; `npm run dist:mas`).
4. After approval: links in mobile-apps.html, android-testers.js, APP_STORE in build_tool_apps.py, installs lib, apps/latest.json.

Listing text, review notes and declaration answers: `listing.md`.
