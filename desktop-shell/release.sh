#!/bin/zsh
# release.sh <app> [mac] [win] [mas]   (no part named = all three): builds out/<app>/dist/. Slow steps run side by side; logs in out/<app>/*.log
#   mac = two DMGs (Apple and Intel), signed, notarized, stapled    win = the installer + the Microsoft Store .msix    mas = the Mac App Store .pkg
set -e; cd "${0:A:h}"; export MES_APP=$1; shift; O=out/$MES_APP; K=~/.appstoreconnect/private_keys/AuthKey_PAZX29S7Z3.p8 I=48353edb-bcf4-474b-9942-58d13d645de4
export APPLE_API_KEY=$K APPLE_API_KEY_ID=PAZX29S7Z3 APPLE_API_ISSUER=$I ELECTRON_BUILDER_DISABLE_UPDATE_CHECK=1
[[ $# = 0 ]] && set -- mac win mas
python3 build-www.py $MES_APP
EB=(node_modules/.bin/electron-builder --config electron-builder.config.js --publish never)
mac() { $EB --mac --arm64 --x64; for d in $O/dist/*.dmg; do ( xcrun notarytool submit $d --key $K --key-id PAZX29S7Z3 --issuer $I --wait | tail -3; xcrun stapler staple $d ) & done; wait; }
win() { $EB --win --x64; python3.14 build-msix.py $MES_APP; }
mas() { $EB --mac mas --universal; }
typeset -A P; for t in $@; do ( set -e; $t ) > $O/$t.log 2>&1 & P[$t]=$!; [[ $t = mac ]] && sleep 1; done
bad=0; for t in ${(k)P}; do wait $P[$t] && echo "$t: done" || { echo "$t: FAILED (see desktop-shell/$O/$t.log)"; tail -5 $O/$t.log; bad=1; }; done; ls -la $O/dist | grep -E 'dmg$|exe$|msix$'; ls $O/dist/mas-universal/*.pkg 2>/dev/null; exit $bad
