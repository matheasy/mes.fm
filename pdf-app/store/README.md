# MES PDF app (fm.mes.pdf): what is built and what is left

Built 2026-11-29 (Capacitor 8, shell copied from upscale-app). One app for mes.fm/pdf (editor, js/pdf.js) and the six PDF tools
(merge, split, organize, jpg-to-pdf, pdf-to-jpg, compress: js/merge-pdf.js). build-www.py writes one HTML page per tool plus a home
page with a tile each (back arrow, menu), and patches the scripts (asserted string replacements): pdf.js 3.11.174, pdf-lib 1.17.1 and
the Sign tool's six Google handwriting fonts are bundled (www/vendor), downloads go to the native save sheet, Print goes to the phone's
print dialog, "Drop" / "Click" / "in your browser" wording becomes phone wording, the Cloud button and link boxes are left out (hidden),
hand-offs between the PDF pages stay inside the app (MESLinkOpen.PAGE.pdf = edit.html). OCR (Tesseract.js) still downloads on first use.

Native plugin `AppSave` (saveBegin / saveChunk / saveEnd + takeOpened + "opened" event):
- save modes: "save" (images to Photos / Pictures/MES PDF), "files" (iOS Files picker), "download" (Android Download/MES PDF),
  "share" (share sheet), "print" (iOS UIPrintInteractionController, Android PrintManager with a PDF copy adapter).
- opening PDFs from other apps: Android VIEW / SEND / SEND_MULTIPLE intent filters for application/pdf (MainActivity -> addFromIntent,
  copied into cache/in); iOS CFBundleDocumentTypes com.adobe.pdf, LSSupportsOpeningDocumentsInPlace false (SceneDelegate -> OpenedFiles,
  copied into tmp/in). native.js reads the file through Capacitor.convertFileSrc and opens it in the editor.
- iOS needs native.js's fetch status-0 fix for the app's own files.

Tested 2026-11-29: Android emulator (VIEW intent opens the editor, Save to Downloads, print dialog, PDF pages to gallery) and the
iOS 27.2 simulator (Safari share sheet -> MES PDF, Open a PDF picker, signature, save sheet, print dialog). iPhone only.

## Rebuild
python3.14 build-www.py && npx cap sync
cd android && JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home ./gradlew bundleRelease
   # keystore ~/keystores/pdf-release.jks alias pdf, passwords in android/keystore.properties (+ ~/keystores/pdf-keystore.properties.bak)
cd ios/App && xcodegen generate && xcodebuild archive -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
   -archivePath ../build/App.xcarchive CODE_SIGNING_ALLOWED=NO -skipMacroValidation   # unsigned archive; the export signs for the store and uploads
xcodebuild -exportArchive -archivePath ../build/App.xcarchive -exportOptionsPlist ../build/ExportOptions.plist -exportPath ../build/export -allowProvisioningUpdates
Bump versionCode / versionName (android/app/build.gradle) and MARKETING_VERSION / CURRENT_PROJECT_VERSION (ios/App/project.yml).
Re-run build-www.py after changing the web editor or tools (build_tool_apps.py --only=pdf,merge-pdf,...).

## Store state (2026-11-29)
- App Store Connect: "MES PDF: Edit, Sign & Merge", id 6840862916, SKU mes-pdf, bundle fm.mes.pdf (registered on developer.apple.com).
  1.0 build 1 submitted 2026-11-29: Waiting for Review, automatic release, free, 174 countries (China mainland left out: new apps there
  need the Security Assessment / AIGC filings), Productivity / Business, Data Not Collected, age rating copied from MES Upscale.
- Google Play: app id 4975810894262636766. Listing, all app-content declarations, closed testing Alpha (mes-android-testers group,
  all countries) release 1.0 (code 1) sent for review 2026-11-29. Join link https://play.google.com/apps/testing/fm.mes.pdf
- mes.fm/apps/latest.json has key "pdf" (android 1).
- Left: push (privacy policy #pdf-app must be live for review); after approval add the links (mobile-apps.html card,
  android-testers.js, APP_STORE in build_tool_apps.py for the PDF pages, installs lib I.APPS).

## 1.2 (2026-12-23): zoom to 6400%, "Open on mes.fm" in the ... menu
- iPhone: build 5 uploaded to App Store Connect with `xcrun altool` (archive as above; export with destination "export", signingStyle automatic: the
  team store profile is Xcode managed, so manual signing refuses it). Android: code 4, `bundleRelease`.
- Tested in the Android emulator and the iPhone simulator: the button, the save sheet, and the website opening in the browser.
- After Play shows 1.2: mes.fm/apps/latest.json pdf -> android 4, name 1.2.

## 1.3 (2026-12-29): recently opened PDFs
- iPhone build 6 submitted (automatic release), Android code 5 sent to Play Alpha. After Play shows 1.3: mes.fm/apps/latest.json pdf -> android 5, name 1.3.
