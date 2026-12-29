#!/bin/zsh
# build-all.sh : both phone builds, one after the other (Android: android/app/build/outputs/bundle/release/app-release.aab, iPhone: ios/build/export/*.ipa)
set -e; cd "${0:A:h}"; python3.14 build-www.py; npx cap sync | tail -2; (cd ios/App && xcodegen generate | tail -1)
(cd android && JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-21.0.11/Contents/Home ./gradlew -q bundleRelease assembleRelease); ls -la android/app/build/outputs/bundle/release/*.aab
./ios-release.sh check
