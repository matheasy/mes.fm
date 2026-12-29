#!/bin/zsh
# release.sh [mac] [win] [mas]   (none named = all three), after `npm run www` and the tests. Side by side; logs in dist/*.log
#   mac = two DMGs (Apple and Intel), signed, notarized, stapled    win = the installer + the Microsoft Store .msix    mas = the Mac App Store .pkg
set -e; cd "${0:A:h}"; K=~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 I=48353edb-bcf4-474b-9942-58d13d645de4 V=$(node -p 'require("./package.json").version')
export APPLE_API_KEY=$K APPLE_API_KEY_ID=PAZX29S7Z3 APPLE_API_ISSUER=$I ELECTRON_BUILDER_DISABLE_UPDATE_CHECK=1
[[ $# = 0 ]] && set -- mac win mas; mkdir -p dist
EB=(node_modules/.bin/electron-builder --publish never)
mac() { $EB --mac dmg --arm64 --x64; for d in dist/*-$V-*.dmg; do ( xcrun notarytool submit $d --key $K --key-id PAZX29S7Z3 --issuer $I --wait | tail -3; xcrun stapler staple $d ) & done; wait; }
win() { $EB --win --x64; [[ $(stat -f %z dist/*Setup-$V.exe) -gt 60000000 ]] || { echo 'the installer is too small'; return 1; }; python3.14 build-msix.py; }
mas() { $EB --mac mas --universal; }
names=() pids=()
for t in $@; do ( set -e; $t ) > dist/$t.log 2>&1 & pids+=(${!}) names+=($t); [[ $t = mac ]] && sleep 1; done
bad=0
for i in {1..$#pids}; do if wait $pids[$i]; then echo "$names[$i]: done"; else echo "$names[$i]: FAILED"; tail -8 dist/$names[$i].log; bad=1; fi; done
ls -la dist | grep -E "$V.*(dmg|exe|msix)\$" || true; ls dist/mas-universal/*.pkg 2>/dev/null || true; exit $bad
