#!/bin/zsh
# Dependencies and output live outside Google Drive so they are never synced.
#   ./build.sh setup   install Electron    ./build.sh run   run from source
#   ./build.sh         build and install ~/Applications/Perch.app
#   ./build.sh test [screenshot folder] [--web]
#   ./build.sh intel        build Perch for older Intel Macs, without installing it
#   ./build.sh test-old     the tests on that version's Electron, built for Apple chips (translated Intel is too slow)
set -e
SRC="${0:A:h}"
WORK="$HOME/Library/Caches/perch-build"
mkdir -p "$WORK"
# The last Electron line that runs on macOS 12, where 2016 Macs stop.
OLD_ELECTRON=43.10.1
rsync -a --delete --exclude node_modules --exclude out --exclude package-lock.json --exclude /app/mute-others --exclude /app/memory-use "$SRC/app" "$SRC/dev" "$SRC/package.json" "$WORK/"
[[ -f "$SRC/package-lock.json" ]] && cp "$SRC/package-lock.json" "$WORK/"
cd "$WORK"
if [[ "$1" == setup ]] || ! cmp -s package-lock.json node_modules/.perch-lock; then
  npm install --no-fund --no-audit
  cp package-lock.json "$SRC/"
  cp package-lock.json node_modules/.perch-lock
fi
[[ "$1" == setup ]] && exit
if [[ ! -e app/mute-others || dev/mute-others.swift -nt app/mute-others ]] || [[ "$(lipo -archs app/mute-others)" != *x86_64* ]]; then
  for a in arm64 x86_64; do swiftc -O -target $a-apple-macos14.2 dev/mute-others.swift -o mute-$a; done
  lipo -create mute-arm64 mute-x86_64 -output app/mute-others
  rm mute-arm64 mute-x86_64
fi
[[ app/memory-use -nt dev/memory-use.c ]] || clang -O2 -arch arm64 -arch x86_64 -mmacosx-version-min=12.0 dev/memory-use.c -o app/memory-use
[[ "$1" == run ]] && exec npx electron .
if [[ "$1" == test-old ]]; then
  export ELECTRON_OVERRIDE_DIST_PATH="$WORK/electron-$OLD_ELECTRON"
  if [[ ! -e "$ELECTRON_OVERRIDE_DIST_PATH/version" ]]; then
    zip=$(node --input-type=module -e "import { downloadArtifact } from '@electron/get'; console.log(await downloadArtifact({ version: '$OLD_ELECTRON', artifactName: 'electron', platform: 'darwin', arch: 'arm64' }))")
    ditto -x -k "$zip" "$ELECTRON_OVERRIDE_DIST_PATH"
  fi
fi
if [[ "$1" == test* ]]; then # a failed test must never go on to install
  node dev/screens.mjs "${@:2:1}" || exit 1
  node dev/stay-test.mjs "${@:2:1}" || exit 1
  node dev/overlay-test.mjs "${@:2:1}" || exit 1
  exec node dev/test.mjs "${@:2}"
fi
ARCH=arm64 VERSION=()
[[ "$1" == intel ]] && ARCH=x64 VERSION=(--electron-version=$OLD_ELECTRON)
APP="out/Perch-darwin-$ARCH/Perch.app"
npx electron-packager . Perch --platform=darwin --arch=$ARCH $VERSION --out=out --overwrite \
  --app-bundle-id=ca.dezc.perch --icon=app/icon.icns --ignore='^/dev' --ignore='^/out' --ignore='^/electron-' --ignore='^/app/(mute-others|memory-use)$' --extra-resource=app/mute-others --extra-resource=app/memory-use \
  --extend-info=dev/info.plist
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"
if [[ "$1" == intel ]]; then echo "Built $WORK/$APP"; exit; fi
mkdir -p "$HOME/Applications"
rm -rf "$HOME/Applications/Perch.app"
ditto "$APP" "$HOME/Applications/Perch.app"
echo "Installed $HOME/Applications/Perch.app"
