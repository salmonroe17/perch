#!/bin/zsh
# Dependencies and output live outside Google Drive so they are never synced.
#   ./build.sh setup   install Electron    ./build.sh run   run from source
#   ./build.sh         build and install ~/Applications/Perch.app
#   ./build.sh test [screenshot folder] [--web]
set -e
SRC="${0:A:h}"
WORK="$HOME/Library/Caches/perch-build"
mkdir -p "$WORK"
rsync -a --delete --exclude node_modules --exclude out --exclude package-lock.json --exclude /app/mute-others "$SRC/app" "$SRC/dev" "$SRC/package.json" "$WORK/"
[[ -f "$SRC/package-lock.json" ]] && cp "$SRC/package-lock.json" "$WORK/"
cd "$WORK"
if [[ "$1" == setup ]] || ! cmp -s package-lock.json node_modules/.perch-lock; then
  npm install --no-fund --no-audit
  cp package-lock.json "$SRC/"
  cp package-lock.json node_modules/.perch-lock
fi
[[ "$1" == setup ]] && exit
if [[ ! -e app/mute-others || dev/mute-others.swift -nt app/mute-others ]]; then swiftc -O -target arm64-apple-macos14.2 dev/mute-others.swift -o app/mute-others; fi
[[ "$1" == run ]] && exec npx electron .
[[ "$1" == test ]] && node dev/screens.mjs "${@:2:1}" && exec node dev/test.mjs "${@:2}"
rm -rf out
npx electron-packager . Perch --platform=darwin --arch=arm64 --out=out --overwrite \
  --app-bundle-id=ca.dezc.perch --icon=app/icon.icns --ignore='^/dev' --ignore='^/out' --ignore='^/app/mute-others$' --extra-resource=app/mute-others \
  --extend-info=dev/info.plist
codesign --force --deep --sign - out/Perch-darwin-arm64/Perch.app
codesign --verify --deep --strict out/Perch-darwin-arm64/Perch.app
mkdir -p "$HOME/Applications"
rm -rf "$HOME/Applications/Perch.app"
ditto out/Perch-darwin-arm64/Perch.app "$HOME/Applications/Perch.app"
echo "Installed $HOME/Applications/Perch.app"
