#!/bin/zsh
# test/sandbox.sh : the App Store build (release.sh mas first), signed again for this Mac only, in Apple's sandbox: a PDF opened from Finder is noted with
# macOS' permission (bookmark), and opens again from the recent list after a restart, also when it was moved; a PDF nobody opened stays closed. ~20 s.
cd "${0:A:h}/.."; T=$(mktemp -d /private/tmp/mespdf-box.XXXX); A="$T/MES PDF.app"; LS=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
cp -Rc "dist/mas-universal/MES PDF.app" $T/; codesign -d --entitlements - --xml "$A" 2>/dev/null > $T/e.plist
for k in application-identifier developer.team-identifier; do plutil -remove "com\.apple\.${k//./\\.}" $T/e.plist; done; rm "$A/Contents/embedded.provisionprofile"
plutil -insert "com\.apple\.security\.network\.server" -bool true $T/e.plist   # only for the remote control of the test
plutil -replace "com\.apple\.security\.application-groups" -json '["BS5YQPDA5X.fm.mes.pdfdesktop.boxtest"]' $T/e.plist
plutil -replace CFBundleIdentifier -string fm.mes.pdfdesktop.boxtest "$A/Contents/Info.plist"   # its own data, and never mistaken for the real program
codesign -f --deep -s - --entitlements build/entitlements.mas.inherit.plist "$A" 2>/dev/null; codesign -f -s - --entitlements $T/e.plist "$A" 2>/dev/null
node test/sandbox-test.js "$A" $T; r=$?; $LS -u "$A"; rm -rf $T; exit $r
