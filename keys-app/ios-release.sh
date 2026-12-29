#!/bin/zsh
# ios-release.sh [check] : archive for iPhone and iPad and upload it to App Store Connect (raise CURRENT_PROJECT_VERSION in ios/App/project.yml first, python3.14 build-www.py && npx cap sync ios;
#   once a year: node ../converter-app/ios-profile.mjs fm.mes.keys). check = only make the .ipa here and show what is in it.
set -e; cd "${0:A:h}/ios/App"; AUTH=(-authenticationKeyPath ~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 -authenticationKeyID PAZX29S7Z3 -authenticationKeyIssuerID 48353edb-bcf4-474b-9942-58d13d645de4)
mkdir -p ../build; DEST=upload; [ "$1" = check ] && DEST=export
if [ "$1" != send ]; then rm -rf ../build/App.xcarchive ../build/export
xcodebuild archive -jobs 6 -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath ../build/App.xcarchive CODE_SIGNING_ALLOWED=NO -skipMacroValidation > ../build/archive.log 2>&1 || { grep -E "error:|FAILED" ../build/archive.log; exit 1; }; fi
printf '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>destination</key><string>'$DEST'</string><key>method</key><string>app-store-connect</string><key>signingStyle</key><string>manual</string><key>signingCertificate</key><string>Apple Distribution</string><key>provisioningProfiles</key><dict><key>fm.mes.keys</key><string>fm.mes.keys App Store</string></dict><key>teamID</key><string>BS5YQPDA5X</string><key>stripSwiftSymbols</key><true/><key>uploadSymbols</key><true/></dict></plist>' > ../build/ExportOptions.plist
xcodebuild -exportArchive -archivePath ../build/App.xcarchive -exportOptionsPlist ../build/ExportOptions.plist -exportPath ../build/export "${AUTH[@]}" 2>&1 | grep -vE "^$|IDEDistribution" | tail -8
if [ "$1" = check ]; then cd ../build/export; rm -rf x; unzip -q *.ipa -d x; codesign -d --entitlements - --xml x/Payload/App.app 2>/dev/null | plutil -p -; plutil -p x/Payload/App.app/Info.plist | grep -E "Version|Encryption|UsageDesc"; fi
