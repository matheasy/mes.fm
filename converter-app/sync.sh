#!/bin/zsh
# The page into both phone projects. `npx cap sync` writes "platforms: [.iOS(.v26)]" into CapApp-SPM/Package.swift, which its own tools version 5.9 does not know.
set -e
cd "$(dirname "$0")"
python3.14 build-www.py
npx cap sync
sed -i '' -E 's/\.iOS\(\.v26\)/.iOS("26.0")/' ios/App/CapApp-SPM/Package.swift
(cd ios/App && xcodegen generate -q)
