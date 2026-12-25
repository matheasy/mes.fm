#!/bin/zsh
# ios-release.sh : archive for iPhone and iPad and upload it to App Store Connect (raise CURRENT_PROJECT_VERSION in ios/App/project.yml and run ./sync.sh first; node ios-profile.mjs once a year)
set -e; cd "${0:A:h}/ios/App"; AUTH=(-authenticationKeyPath ~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 -authenticationKeyID PAZX29S7Z3 -authenticationKeyIssuerID 48353edb-bcf4-474b-9942-58d13d645de4)
mkdir -p ../build; rm -rf ../build/App.xcarchive ../build/export
xcodebuild archive -jobs 6 -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath ../build/App.xcarchive CODE_SIGNING_ALLOWED=NO -skipMacroValidation > ../build/archive.log 2>&1 || { grep -E "error:|FAILED" ../build/archive.log; exit 1; }
# The archive is unsigned, and the export keeps only the permissions it finds in a signature: sign for ourselves first, inside out, or the App Group (share extension) is lost.
A=../build/App.xcarchive/Products/Applications/App.app
for f in $A/Frameworks/*(N); do codesign -f -s - "$f"; done
codesign -f -s - --entitlements ShareExt/ShareExt.entitlements $A/PlugIns/ShareExt.appex; codesign -f -s - --entitlements App/App.entitlements $A
# ./ios-release.sh check : make the .ipa here and show its permissions instead of uploading
DEST=upload; [ "$1" = check ] && DEST=export
printf '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>destination</key><string>'$DEST'</string><key>method</key><string>app-store-connect</string><key>signingStyle</key><string>manual</string><key>signingCertificate</key><string>Apple Distribution</string><key>provisioningProfiles</key><dict><key>fm.mes.converter</key><string>fm.mes.converter App Store</string><key>fm.mes.converter.share</key><string>fm.mes.converter.share App Store</string></dict><key>teamID</key><string>BS5YQPDA5X</string><key>stripSwiftSymbols</key><true/><key>uploadSymbols</key><true/></dict></plist>' > ../build/ExportOptions.plist
xcodebuild -exportArchive -archivePath ../build/App.xcarchive -exportOptionsPlist ../build/ExportOptions.plist -exportPath ../build/export "${AUTH[@]}" 2>&1 | grep -vE "^$|IDEDistribution" | tail -8
if [ "$1" = check ]; then cd ../build/export; rm -rf x; unzip -q *.ipa -d x; for b in x/Payload/App.app x/Payload/App.app/PlugIns/ShareExt.appex; do echo $b; codesign -d --entitlements - --xml $b 2>/dev/null | plutil -p -; done; fi
