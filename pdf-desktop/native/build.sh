#!/bin/zsh
# makes src/macos.node (Apple and Intel in one file). Only needed after a change in macos.m. The headers come with Node (brew).
set -e; cd "${0:A:h}"
H=$(node -p 'require("path").resolve(process.execPath, "../../include/node")')
clang -O2 -fobjc-arc -Wall -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 -bundle -undefined dynamic_lookup -framework Cocoa -framework UniformTypeIdentifiers -I"$H" macos.m -o ../src/macos.node
codesign -f -s - ../src/macos.node; file ../src/macos.node
