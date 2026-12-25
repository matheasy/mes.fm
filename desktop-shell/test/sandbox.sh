#!/bin/zsh
# test/sandbox.sh <app> [part of its test] : the App Store build (release.sh <app> mas first), signed again for this Mac only, runs its test inside Apple's sandbox;
# also: it must start again after a crash. (The store build itself can only be started when the App Store installed it.)
cd "${0:A:h}/.."; a=$1; N=$(node -p "require('./apps/$a/app.json').name"); I=$(node -p "require('./apps/$a/app.json').appId"); T=$(mktemp -d); A="$T/$N.app"; C=~/Library/Containers/$I/Data
cp -Rc "out/$a/dist/mas-universal/$N.app" $T/; codesign -d --entitlements - --xml "$A" 2>/dev/null > $T/e.plist
plutil -remove "com\.apple\.application-identifier" $T/e.plist; plutil -remove "com\.apple\.developer\.team-identifier" $T/e.plist; rm "$A/Contents/embedded.provisionprofile"
plutil -insert "com\.apple\.security\.network\.server" -bool true $T/e.plist   # only for the remote control of the test
printf '<?xml version="1.0"?><plist version="1.0"><dict><key>com.apple.security.app-sandbox</key><true/><key>com.apple.security.inherit</key><true/></dict></plist>' > $T/i.plist
codesign -f --deep -s - --entitlements $T/i.plist "$A" 2>/dev/null; codesign -f -s - --entitlements $T/e.plist "$A" 2>/dev/null
B="$A/Contents/MacOS/$N"; run() { MES_DESK_HIDDEN=1 "$B" > $T/$1.log 2>&1 & P=$!; sleep 4; kill -0 $P 2>/dev/null && r=yes || r=no; kill -9 $P 2>/dev/null; sleep 1; echo $r }
echo "starts: $(run 1), after a crash: $(run 2), and again: $(run 3)"; rm -rf $C/tmp/S; mkdir -p $C/tmp
TMPDIR=$C/tmp/ MES_BOX=1 MES_OPEN="$A" MES_BIN="$B" node apps/$a/test.js $2 | grep -v "^ok"; rm -rf $T $C/tmp/mesdesk-*(N)
