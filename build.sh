#!/bin/sh
# Copies app/ to dist/ and names the build: the sha of the commit it was made from.
set -eu
cd "$(dirname "$0")"
if [ -n "$(git status --porcelain -- app build.sh)" ]; then
  echo "commit app/ first: the build is named after the commit" >&2
  exit 1
fi
sha=$(git rev-parse HEAD)
rm -rf dist
cp -R app dist
sed "s/__BUILD_SHA__/$sha/g" app/index.html > dist/index.html
echo "$sha"
