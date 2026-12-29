#!/bin/zsh
# makes src/pen.node (Apple and Intel in one file). Only needed after a change in pen.m. The headers come with Node (brew).
set -e; cd "${0:A:h}"
H=$(node -p 'require("path").resolve(process.execPath, "../../include/node")')
clang -O2 -fobjc-arc -arch arm64 -arch x86_64 -mmacosx-version-min=12.0 -bundle -undefined dynamic_lookup -framework Cocoa -framework Carbon -I"$H" pen.m -o ../src/pen.node
codesign -f -s - ../src/pen.node; file ../src/pen.node
