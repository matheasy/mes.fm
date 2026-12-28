#!/bin/sh
# Build and upload Open Limits to App Store Connect (bump CURRENT_PROJECT_VERSION in project.yml first).
# The team has no registered devices, so Xcode can't sign the archive itself. Instead: archive unsigned, ad-hoc sign
# every bundle WITH its entitlements (an unsigned archive has none, and the export would drop Family Controls and the
# App Group), then let -exportArchive sign it for the App Store and upload.
set -e
cd "$(dirname "$0")"
xcodegen generate
rm -rf build/OpenLimits.xcarchive build/upload
mkdir -p build
xcodebuild archive -project OpenLimits.xcodeproj -scheme OpenLimits -configuration Release -destination 'generic/platform=iOS' \
  -archivePath build/OpenLimits.xcarchive CODE_SIGNING_ALLOWED=NO -quiet
A=build/OpenLimits.xcarchive/Products/Applications/OpenLimits.app
for x in "$A"/PlugIns/*.appex; do codesign -f -s - --entitlements Extension.entitlements "$x"; done
codesign -f -s - --entitlements App/OpenLimits.entitlements "$A"
# Signing: one App Store profile per bundle, made with the App Store Connect key (like app-bundles/ios-release.sh), so no Apple account has to be signed in to Xcode.
AUTH="-authenticationKeyPath $HOME/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 -authenticationKeyID PAZX29S7Z3 -authenticationKeyIssuerID 48353edb-bcf4-474b-9942-58d13d645de4"
PROF=""
for x in "$A" "$A"/PlugIns/*.appex; do
  [ -d "$x" ] || continue
  ID=$(plutil -extract CFBundleIdentifier raw "$x/Info.plist"); node ../../video-app/ios-profile.mjs "$ID"
  PROF="$PROF<key>$ID</key><string>$ID App Store</string>"
done
cat > build/ExportUpload.plist <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>destination</key><string>${DEST:-upload}</string>
<key>method</key><string>app-store-connect</string>
<key>signingStyle</key><string>manual</string>
<key>signingCertificate</key><string>Apple Distribution</string>
<key>provisioningProfiles</key><dict>$PROF</dict>
<key>teamID</key><string>BS5YQPDA5X</string>
<key>manageAppVersionAndBuildNumber</key><false/>
<key>uploadSymbols</key><true/>
</dict></plist>
P
xcodebuild -exportArchive -archivePath build/OpenLimits.xcarchive -exportPath build/upload -exportOptionsPlist build/ExportUpload.plist $AUTH
