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
- App Store Connect: "MES Gallery: Photos & Videos", id **6850480337**, SKU mes-gallery, bundle fm.mes.gallery. 1.0.0 with build 4 attached (3 still has the "Latest from" row; 1 has the month-count bug; 1 and 2 lack the camera / microphone texts, so Take Video in the file picker would crash), texts, 4 screenshots,
  free, 174 countries (no China mainland), age answers copied from MES Scanner except web access = yes (Watch tab), automatic release.
  Content rights (shows third-party content) and App Privacy (data not collected) confirmed by the owner 2026-12-21. Left: Add for Review.
- Google Play: app id **4973525480099801267**. Listing, declarations (incl. photo and video permissions), Alpha track (mes-android-testers, 177 countries / regions + rest of world), release 2 (1.0.0) with the signed bundle.
  Content rating done (Everyone; the phone apps leave out the "Latest from" row so they feature no online content themselves: owner, 2026-12-21). Release 2 (1.0.0) saved. Left: Publishing overview > Submit 16 changes for review.
- Microsoft: "MES Gallery" reserved 2026-12-21, Store ID **9ND2P06VBHL9**, identity matches `gallery-desktop/build-msix.py`. Must be submitted within three months.
- Push mes.fm before submitting: the privacy policy section #gallery-app and the Watch lookups the apps call must be live.

## Left
1. The "Left" lines above.
2. Desktop: rebuild (the builds in `gallery-desktop/dist` are from before the month-count fix), run the Windows build once on a real PC, notarize the Mac app, GitHub release + links + a card in `build_desktop_apps.py`, upload the MSIX.
3. Optional: Mac App Store (provisioning profile first; `npm run dist:mas`).
4. After approval: links in mobile-apps.html, android-testers.js, APP_STORE in build_tool_apps.py, installs lib, apps/latest.json.

Listing text, review notes and declaration answers: `listing.md`.

## 1.0.1 (2026-12-26)
Mac window strip, current Watch page. iPhone build 5 submitted (`node submit_app_update.mjs gallery-app 6850480337 1.0.1`), Play Alpha release 3 (1.0.1) sent for review, GitHub release gallery-v1.0.1 (Mac notarized, Windows installer). Not sent to Microsoft (no new submissions before 2027-01-14). Android builds need ANDROID_HOME. After Play shows it: apps/latest.json gallery -> android 3, name 1.0.1. Tested: Android emulator (YouTube captions button), iPhone simulator (start, library).
## 1.0.2 (2026-12-27)
Watch page with the captions fix. iPhone build 6 submitted with `submit_app_update.mjs`, Play Alpha release 4 (1.0.2) sent for review. After Play shows it: apps/latest.json gallery -> android 4, name 1.0.2. Tested: Android emulator (YouTube upright and sideways, dark), iPhone simulator (start, Watch tab, YouTube link opens mes.fm/watch).
## 1.0.3 (2026-12-28)
Watch page: buttons fade after 3 s of playing, system bars hidden sideways, cut-out padding. Play Alpha release 5 (1.0.3) sent for review; iPhone build 7 submitted with `submit_app_update.mjs`. After Play shows it: apps/latest.json gallery -> android 5, name 1.0.3. Tested: Android emulator (YouTube sideways and upright); cut-out in Chrome with safe-area insets, not on an iPhone or simulator. The iPhone build also keeps the speed column clear of the cut-out (one CSS rule for iPhones only, not in the Android bundle).

## 1.0.4, computers 1.0.3 (2026-12-29)
Watch page with the Quality button (`claude-notes/watch.md`). 1.0.3 is live on the App Store and in Play's Alpha track. 1.0.4: iPhone build 8 submitted with `submit_app_update.mjs`, Play Alpha release 6 sent for review. After Play shows it: apps/latest.json gallery -> android 6, name 1.0.4. GitHub release gallery-v1.0.3 with download links and latest-desktop.json. Mac App Store 1.0.0 is still in review: 1.0.3 is uploaded, submit it afterwards. Nothing to Microsoft before 2027-01-14. Tested: Android emulator (YouTube upright, sideways, zoomed, Quality and Done), iPhone simulator (start, Watch tab), packaged Mac program (YouTube, Quality, Done). In a worktree with node_modules as a link use `npx cap copy`: `cap sync` rewrites capacitor.settings.gradle.
