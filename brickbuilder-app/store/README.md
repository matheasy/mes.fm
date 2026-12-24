# MES Brick Builder app (fm.mes.brickbuilder): what is built and what is left

Built 2026-12-16 (Capacitor 8, shell copied from blocks-app) for /edits d113ab38cfda. Wraps mes.fm/brick-builder
(tool_apps_src/brick-builder/): build-www.py keeps the tool block + CSS + js, bundles three.js 0.170.0 (+ OrbitControls,
BufferGeometryUtils, STLExporter) into www/vendor/three and rewrites the import map, so it works offline; downloads (PNG, STL,
build file) go through the native AppSave plugin (Files / Downloads + Share); share links point at https://mes.fm/brick-builder;
the app opens in Fill window (full-screen phone layout: menus / parts in a bottom sheet you can hide, ⚙ More).
The LEGO trademark line of the web FAQ is removed from the app build and the listing (never use the name in store text).

Tested 2026-12-16: iOS simulator (iPhone 17: examples, touch placing with Place here / Turn, smash with slow motion + replay bar).

## Rebuild
python3 build_tool_apps.py --only=brick-builder,brick-crash-test --apply   # web page first
python3.14 build-www.py && npx cap sync
cd android && JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home ./gradlew bundleRelease
   # keystore ~/keystores/brickbuilder-release.jks alias brickbuilder, passwords in android/keystore.properties
   # (+ ~/keystores/brickbuilder-keystore.properties.bak); android/local.properties = sdk.dir (copy from blocks-app)
cd ios/App && xcodegen generate && xcodebuild archive -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
   -archivePath ../build/App.xcarchive CODE_SIGNING_ALLOWED=NO -skipMacroValidation
xcodebuild -exportArchive -archivePath ../build/App.xcarchive -exportOptionsPlist ../build/ExportOptions.plist -exportPath ../build/export -allowProvisioningUpdates
Bump versionCode / versionName (android/app/build.gradle) and MARKETING_VERSION / CURRENT_PROJECT_VERSION (ios/App/project.yml).

## Store state (2026-12-16)
- App Store Connect: "MES Brick Builder: 3D Bricks", id 6848490759, bundle fm.mes.brickbuilder. 1.0 build 2 submitted 2026-12-16:
  Waiting for Review, automatic release, free, 174 countries (China mainland left out), Education / Entertainment, Data Not Collected.
- Google Play: app id 4973883987546572722. Listing, app content (no ads, no data, 13+, rated Everyone / All ages), closed testing Alpha
  (mes-android-testers group, 178 countries) release 1.0 (code 1) sent for review 2026-12-17 (contact contact@mes.fm, site mes.fm/brick-builder, category Education). Join link https://play.google.com/apps/testing/fm.mes.brickbuilder
- 2026-12-17 Apple asked for information (Guideline 2.1); answered 2026-12-21 (review-reply.md). Waiting for Apple.
- Left after approval: links (mobile-apps.html card, android-testers.js, APP_STORE in build_tool_apps.py for "brick-builder" and
  "brick-crash-test", installs lib I.APPS + api copy, mes.fm/apps/latest.json key "brickbuilder").

## 1.0 build 3 (2026-12-23)
Apple rejected build 2 on 2026-12-22 ("The app crashed after the initial launch", no crash log). Found: 📷 PNG > Save to Photos closed the app
(no `NSPhotoLibraryAddUsageDescription`). That may or may not be what Apple saw: no other crash was found (build 2 and 3 started every time in
the iPhone 17 and iPad Air Simulators; Info.plist, project, SceneDelegate and frameworks are the same as in blocks-app, which passed).
Build 3 adds the text (web page current, the LEGO line is gone from the footer) and was resubmitted in submission bf370697: Waiting for Review, note in the review
notes. If it is rejected again, ask Apple for the crash log. Not tested: a real device, a start without network.
Signing: archive with CODE_SIGNING_ALLOWED=NO, -exportArchive with automatic signing (Xcode is signed in), then `xcrun altool --upload-app`.
