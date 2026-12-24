# MES Storage app (fm.mes.storage): store state

App Store Connect 6846637645, Google Play app id 4975502807804569191 (developer account Math Easy Solutions (mes.fm)).

## Rebuild
python3 build_tool_apps.py --only=storage --apply   # web page first
npm ci --omit=dev; ~/.cache/mes-ff-venv/bin/python build-www.py && npx cap sync
cd android && JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home ./gradlew bundleRelease
   # android/keystore.properties = a copy of ~/keystores/storage-keystore.properties.bak (git-ignored)
iPhone without an Xcode sign-in: archive with CODE_SIGNING_ALLOWED=NO, then -exportArchive with signingStyle manual, signingCertificate "Apple Distribution" and the
   # profile "MES Storage App Store" (made with the App Store Connect API), then `xcrun altool --upload-app -t ios --apiKey PAZX29S7Z3 --apiIssuer ...`

## State (2026-12-22)
- Google Play: 1.1 (code 3) sent for review in closed testing Alpha on 2026-12-22 with a new full description (the old one said the app
  "never deletes" files). 1.0 (code 2) is live there until then. Pictures are still the 1.0 ones (the charts look the same).
- App Store: 1.0 is live; 1.1 (build 3) submitted 2026-12-22, automatic release, new review notes (the 1.0 ones said the app never deletes).
- When Play shows 1.1 live: mes.fm/apps/latest.json storage -> android 3, name 1.1.

- Next iPhone build (2026-12-23): Info.plist now has `NSPhotoLibraryAddUsageDescription`. No update was sent for it: 1.1 does not crash, because iOS uses
  the photo library text it already has (tested: hold a finger on the logo > Save to Photos asks, and does not close the app).
