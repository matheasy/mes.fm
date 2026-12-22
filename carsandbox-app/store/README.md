# MES Car Sandbox app (fm.mes.carsandbox): store state

App Store Connect 6841189194, Google Play app id 4975147019452170541 (developer account Math Easy Solutions (mes.fm)).

## Rebuild
python3 build_tool_apps.py --only=car-sandbox,flight-simulator --apply   # web pages first
npm ci --omit=dev; ~/.cache/mes-ff-venv/bin/python build-www.py && npx cap sync
cd android && JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home ./gradlew bundleRelease
   # android/keystore.properties = a copy of ~/keystores/carsandbox-keystore.properties.bak (git-ignored)
iPhone: the archive + export commands in pdf-app/store/README.md (Xcode > Settings > Accounts must be signed in)
Versions: VERSION in build-www.py, android/app/build.gradle, ios/App/project.yml AND ios/App/App.xcodeproj/project.pbxproj.

## State (2026-12-22)
- Google Play: 1.2 (code 5) sent for review in closed testing Alpha on 2026-12-22 (replaces code 4, sent an hour before). 1.1 (code 3) is live there.
- App Store: 1.1 is live; 1.2 (build 5) is NOT uploaded: Xcode's Apple account and App Store Connect both asked for a sign-in.
- When Play shows 1.2 live: mes.fm/apps/latest.json car -> android 5, name 1.2.
