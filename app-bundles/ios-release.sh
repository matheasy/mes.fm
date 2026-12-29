#!/bin/zsh
# app-bundles/ios-release.sh <key> [--check] : archives <key>-app for iPhone and iPad and uploads it to App Store Connect (--check stops before the upload).
# Works for every Capacitor app without extra targets (dyeburst, landsnip ...), not only for the bundles: then raise the numbers in the Xcode project and in build.gradle, run its build-www.py and npx cap sync.
# Bundles, before it: raise "build" in <key>/bundle.json, python3.14 app-bundles/phone.py <key>, npx cap sync. The profile "<bundle id> App Store" is made on the way (node video-app/ios-profile.mjs <bundle id>).
set -e; cd "${0:A:h}/.."; K=$1; ID=$(python3 -c "import json;print(json.load(open('$K-app/capacitor.config.json'))['appId'])"); node video-app/ios-profile.mjs $ID
cd $K-app/ios/App; AUTH=(-authenticationKeyPath ~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 -authenticationKeyID PAZX29S7Z3 -authenticationKeyIssuerID 48353edb-bcf4-474b-9942-58d13d645de4)
mkdir -p ../build; rm -rf ../build/App.xcarchive ../build/export
xcodebuild archive -jobs 6 -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath ../build/App.xcarchive CODE_SIGNING_ALLOWED=NO -skipMacroValidation > ../build/archive.log 2>&1 || { grep -E "error:|FAILED" ../build/archive.log; exit 1; }
[[ -f ../build/App.xcarchive/Products/Applications/App.app/capacitor.config.json ]] || { echo 'STOP: capacitor.config.json is not in the app (it would run without its settings). npx cap sync, then phone.py <key> again, then this.'; exit 1; }   # a fresh checkout: phone.py ran before the first cap sync
# the page's update notice must carry this app's own version, else the app offers itself as an update (Free Kicks 1.1, Draw 1.0.1). Raise the numbers before build-www.py, then npx cap sync
A=../build/App.xcarchive/Products/Applications/App.app; V=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' $A/Info.plist); W=$(grep -oh 'data-v-ios="[^"]*"' $A/public/*.html | sort -u | tr '\n' ' ')
[[ -z $W || $W = "data-v-ios=\"$V\" " ]] || { echo "STOP: the app is $V but its page says $W. Run build-www.py and npx cap sync again, then this."; exit 1; }
[[ $2 = --check ]] && { echo archived; exit 0; }
printf '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>destination</key><string>upload</string><key>method</key><string>app-store-connect</string><key>signingStyle</key><string>manual</string><key>signingCertificate</key><string>Apple Distribution</string><key>provisioningProfiles</key><dict><key>%s</key><string>%s App Store</string></dict><key>teamID</key><string>BS5YQPDA5X</string><key>manageAppVersionAndBuildNumber</key><false/><key>stripSwiftSymbols</key><true/><key>uploadSymbols</key><true/></dict></plist>' $ID $ID > ../build/ExportOptions.plist
xcodebuild -exportArchive -archivePath ../build/App.xcarchive -exportOptionsPlist ../build/ExportOptions.plist -exportPath ../build/export "${AUTH[@]}" 2>&1 | grep -vE "^$|IDEDistribution" | tail -8
