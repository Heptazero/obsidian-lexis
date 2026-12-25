#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CLIENT_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
DIST_DIR="$CLIENT_DIR/dist"
VERSION=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$CLIENT_DIR/Info.plist")
ARCH=$(uname -m)
export CLANG_MODULE_CACHE_PATH="$CLIENT_DIR/.build/clang-cache"

cd "$CLIENT_DIR"
# Bound compiler parallelism for smaller Macs. No package dependencies or Xcode project.
swift build --product LexisDesktop -c release -j 2 --disable-sandbox \
  --cache-path "$CLIENT_DIR/.build/cache" \
  --config-path "$CLIENT_DIR/.build/config" \
  --security-path "$CLIENT_DIR/.build/security"
BIN_DIR=$(swift build -c release --show-bin-path)
mkdir -p "$DIST_DIR"
STAGE=$(mktemp -d "$CLIENT_DIR/.build/lexis-package.XXXXXXXX")
trap 'rm -rf "$STAGE"' EXIT
APP="$STAGE/Lexis Desktop.app"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
mkdir "$STAGE/Lexis.iconset"
swift "$SCRIPT_DIR/MakeIcon.swift" "$CLIENT_DIR/../zotero-extension/icons/lexis.svg" "$STAGE/Lexis.iconset"
iconutil -c icns "$STAGE/Lexis.iconset" -o "$APP/Contents/Resources/Lexis.icns"
cp "$BIN_DIR/LexisDesktop" "$APP/Contents/MacOS/LexisDesktop"
cp "$CLIENT_DIR/Info.plist" "$APP/Contents/Info.plist"
# Browser CSS is the source of truth. Bundle it without maintaining a native copy.
cp "${LEXIS_CARD_CSS_SOURCE:-$CLIENT_DIR/../browser-extension/popover.css}" "$APP/Contents/Resources/lexis-card.css"
cp "${LEXIS_ALIAS_SEARCH_SOURCE:-$CLIENT_DIR/../browser-extension/alias-search.js}" "$APP/Contents/Resources/lexis-alias-search.js"
codesign --force --sign - --identifier com.heptazero.lexis-desktop "$APP"
codesign --verify --strict "$APP"
ZIP="$DIST_DIR/lexis-desktop-macos-$ARCH-$VERSION.zip"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$STAGE/package.zip"
unzip -tq "$STAGE/package.zip" >/dev/null
mv "$STAGE/package.zip" "$ZIP"
printf '%s\n' "$ZIP"
