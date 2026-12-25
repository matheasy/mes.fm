#!/bin/zsh
# tests/selftest.sh <folder with test files> : puts selftest.js and the files into both phone projects (git-ignored copies of www/). ./sync.sh takes them out again. Then make a DEBUG build.
set -e; cd "${0:A:h}/.."; M=${1:A}
for p in ios/App/App/public android/app/src/main/assets/public; do rm -rf $p/__test; mkdir $p/__test; cp -c $M/*.*(.) $p/__test/; for g in $p/__test/*.gz; do mv $g ${g}_; done; cp tests/selftest.js $p/__test/; cp tests/selftest.json $p/__test/list.json; grep -q __test $p/index.html || sed -i '' 's#</body>#<script src="/__test/selftest.js"></script></body>#' $p/index.html; done
