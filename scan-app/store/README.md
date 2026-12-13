# MES Scanner app (fm.mes.scan): what is built and what is left

Built 2026-12-12 (Capacitor 8, shell copied from pdf-app) for /edits 92cfd6f5b597. Wraps mes.fm/scan (tool_apps_src/scan/, MESScan):
build-www.py keeps the tool block + CSS + js/scan.js inside a small app header / menu, bundles pdf-lib 1.17.1 (offline PDFs),
hides data-web buttons (Open in PDF Editor, Translate). OCR (Tesseract.js) still downloads on first use.
Camera = getUserMedia inside the WebView (Android CAMERA permission, iOS NSCameraUsageDescription); file input with capture as fallback.
Native AppSave plugin (from pdf-app): Save to Files / Downloads, Share, Print, Photos. Shared / "Open in" pictures (Android SEND/VIEW image/*,
iOS CFBundleDocumentTypes public.image) become pages via window.MESScanAdd.

Tested 2026-12-12: iOS 27.2 simulator (sample page, corner drag, looks, save sheet), Android emulator (launch, camera permission prompt).

## Rebuild
python3 build_tool_apps.py --only=scan --apply   # web page first
~/.cache/mes-ff-venv/bin/python build-www.py && npx cap sync
cd android && JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home ./gradlew bundleRelease
   # keystore ~/keystores/scan-release.jks alias scan, passwords in android/keystore.properties (+ ~/keystores/scan-keystore.properties.bak)
cd ios/App && xcodegen generate && xcodebuild archive -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
   -archivePath ../build/App.xcarchive CODE_SIGNING_ALLOWED=NO -skipMacroValidation
xcodebuild -exportArchive -archivePath ../build/App.xcarchive -exportOptionsPlist ../build/ExportOptions.plist -exportPath ../build/export -allowProvisioningUpdates
Bump versionCode / versionName (android/app/build.gradle) and MARKETING_VERSION / CURRENT_PROJECT_VERSION (ios/App/project.yml).

## Store state (2026-12-12)
- App Store Connect: "MES Scanner: Scan to PDF", id 6846637539, SKU mes-scan, bundle fm.mes.scan. 1.0 build 1 submitted 2026-12-12:
  Waiting for Review, automatic release, free, 174 countries (China mainland left out), Productivity / Business, Data Not Collected,
  age rating copied from MES PDF.
- Google Play: app id 4974981957192265405 (developer account Math Easy Solutions (mes.fm)). Listing, app content, closed testing Alpha
  (mes-android-testers group, 177 countries) release 1.0 (code 1) sent for review 2026-12-12. Join link https://play.google.com/apps/testing/fm.mes.scan
- mes.fm/apps/latest.json has key "scan" (android 1).
- Left after approval: links (mobile-apps.html card, android-testers.js, APP_STORE in build_tool_apps.py for "scan", installs lib I.APPS).
