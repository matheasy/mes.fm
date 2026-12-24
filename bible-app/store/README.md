# MES Bible app (fm.mes.bible): what is built and what is left

Built 2026-12-15 (Capacitor 8, shell copied from blocks-app) for /edits e3c12bf9f1c8. Wraps mes.fm/bible (tool_apps_src/bible/, MESBible):
build-www.py keeps the tool block + CSS + js/bible.js inside a small app header / menu, and copies the whole mes.fm/bible/data folder
(six public-domain Bibles + OpenBible.info cross references, ~27 MB) so it works offline. native.js: share sheet (@capacitor/share) and
read aloud with the phone's own TTS (@capacitor-community/text-to-speech 8; Android's WebView has no speechSynthesis), used by bible.js
through window.MESAppShare / window.MESAppTTS. AI on this device is not offered in the app; "MES AI" opens mes.fm/ai in the browser.

Tested 2026-12-15: iOS 27.2 simulator (search, topic results, read, verse study), Android emulator (launch, Listen reads verse by verse).

## Rebuild
python3 build_tool_apps.py --only=bible --apply   # web page first
~/.cache/mes-ff-venv/bin/python build-www.py && npx cap sync
cd android && JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home ./gradlew bundleRelease
   # keystore ~/keystores/bible-release.jks alias bible, passwords in android/keystore.properties (+ ~/keystores/bible-keystore.properties.bak)
cd ios/App && xcodegen generate && xcodebuild archive -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
   -archivePath ../build/App.xcarchive CODE_SIGNING_ALLOWED=NO -skipMacroValidation
cd .. && xcodebuild -exportArchive -archivePath build/App.xcarchive -exportOptionsPlist build/ExportOptions.plist -exportPath build/export -allowProvisioningUpdates
Bump versionCode / versionName (android/app/build.gradle) and MARKETING_VERSION / CURRENT_PROJECT_VERSION (ios/App/project.yml).

## Store state (2026-12-15)
- App Store Connect: "MES Bible: Search & Study", id 6847975052, SKU mes-bible, bundle fm.mes.bible. 1.0 build 1 submitted 2026-12-15:
  Waiting for Review, automatic release, free, 174 countries (China mainland left out), Reference / Books, Data Not Collected,
  age rating copied from MES Scanner.
- Google Play: app id 4974008654172916946 (Math Easy Solutions (mes.fm)). Listing, app content (rated Everyone, target 13+, no data
  collected, no ads), closed testing Alpha (mes-android-testers group, 178 countries) release 1.0 (code 1) sent for review 2026-12-15.
  Join link https://play.google.com/apps/testing/fm.mes.bible
- mes.fm/apps/latest.json has key "bible" (android 1).
- Left after approval: links (mobile-apps.html card, android-testers.js, APP_STORE in build_tool_apps.py for "bible", installs lib I.APPS).
- Watch-out: Apple sometimes rejects plain Bible readers under 4.3 (spam / saturated category). If so, answer with what is unique here:
  verses by topic in plain words, six versions side by side, cross references with text, offline, no ads / accounts.

## 1.1 (2026-12-17, /edits 6d4df75eb730)
Names option (show the name of God as YHWH / Yahweh / Hebrew ... and Jesus as Yeshua ...). iOS 1.0 was live on the App Store by then
(id6847975052, links added to mobile-apps.html, android-testers.js, APP_STORE, installs). iOS 1.1 build 3 submitted (Waiting for Review,
automatic release, done with the ASC API: create version, whatsNew, attach build, reviewSubmissions). Android 1.1 code 3 sent for review in
closed testing Alpha (bundle over 10 MB: uploaded in two parts joined in the page). latest.json bible android -> 3 once Play approves it.

## 1.1.1 (2026-12-23, iPhone only)
Build 4, submitted, automatic release. Holding a finger on the logo > Save to Photos closed the app (no `NSPhotoLibraryAddUsageDescription`): text added.
Also: 1.1 went out with `data-v-ios="1.0"`, so it always showed "Update available". Raise VERSION in build-www.py and MARKETING_VERSION, THEN run build-www.py
before `cap sync`. Only the version strings of www changed here. Android stays at 1.1.
