#!/bin/zsh
# weather-app/ios-release.sh [--check] : archives MES Weather (iPhone, iPad, with its widget) and uploads it to App Store Connect (--check stops after looking at the signed app).
# Before it: python3.14 build-www.py (no --test), npx cap sync ios, a higher CURRENT_PROJECT_VERSION in ios/App/project.yml + xcodegen generate.
# The archive is made unsigned, which drops the entitlements: they are put into both programs first, so that the export keeps the shared keychain group (tests: the last lines).
set -e; cd "${0:A:h}"; grep -q sample.json www/index.html www/js/*.js 2>/dev/null && { echo "www/ is a --test build"; exit 1; }
for i in fm.mes.weather fm.mes.weather.widget; do node ../video-app/ios-profile.mjs $i; done
cd ios/App; B=../build; K=~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8; AUTH=(-authenticationKeyPath $K -authenticationKeyID PAZX29S7Z3 -authenticationKeyIssuerID 48353edb-bcf4-474b-9942-58d13d645de4); T=BS5YQPDA5X
mkdir -p $B; rm -rf $B/App.xcarchive $B/export
xcodebuild archive -project App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath $B/App.xcarchive CODE_SIGNING_ALLOWED=NO -skipMacroValidation > $B/archive.log 2>&1 || { grep -E "error:|FAILED" $B/archive.log; exit 1; }
A=$B/App.xcarchive/Products/Applications/App.app
ent() { printf '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>application-identifier</key><string>%s.%s</string><key>com.apple.developer.team-identifier</key><string>%s</string><key>get-task-allow</key><false/><key>keychain-access-groups</key><array><string>%s.fm.mes.weather.shared</string></array></dict></plist>' $T $1 $T $T > $B/$1.plist; }
ent fm.mes.weather; ent fm.mes.weather.widget
codesign -f -s "Apple Distribution" --entitlements $B/fm.mes.weather.widget.plist $A/PlugIns/*.appex
codesign -f -s "Apple Distribution" --entitlements $B/fm.mes.weather.plist $A
printf '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>destination</key><string>%s</string><key>method</key><string>app-store-connect</string><key>signingStyle</key><string>manual</string><key>signingCertificate</key><string>Apple Distribution</string><key>provisioningProfiles</key><dict><key>fm.mes.weather</key><string>fm.mes.weather App Store</string><key>fm.mes.weather.widget</key><string>fm.mes.weather.widget App Store</string></dict><key>teamID</key><string>%s</string><key>manageAppVersionAndBuildNumber</key><false/><key>stripSwiftSymbols</key><true/><key>uploadSymbols</key><true/></dict></plist>' export $T > $B/ExportOptions.plist
xcodebuild -exportArchive -archivePath $B/App.xcarchive -exportOptionsPlist $B/ExportOptions.plist -exportPath $B/export "${AUTH[@]}" 2>&1 | grep -vE "^$|IDEDistribution" | tail -4
rm -rf $B/look; mkdir $B/look; unzip -q $B/export/*.ipa -d $B/look; for x in $B/look/Payload/App.app $B/look/Payload/App.app/PlugIns/*.appex; do echo $x; codesign -d --entitlements - --xml $x 2>/dev/null | plutil -p - | grep -A2 -E "keychain|identifier"; done; rm -rf $B/look
[[ $1 = --check ]] && exit 0
xcrun altool --upload-app -t ios -f $B/export/*.ipa --apiKey PAZX29S7Z3 --apiIssuer 48353edb-bcf4-474b-9942-58d13d645de4 2>&1 | tail -4
