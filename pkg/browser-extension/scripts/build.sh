#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
EXT_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
DIST_DIR="$EXT_DIR/dist"
VERSION=$(sed -n 's/.*"version": "\([^"]*\)".*/\1/p' "$EXT_DIR/manifest.json" | head -n 1)

# 三个目标共享同一份源码,只有 manifest 不同
SHARED_FILES="config.js i18n.js alias-search.js curve-controls.js pill-position.js term-matcher.js content-cache.js background.js content-dom.js content-source.js content-math.js math-source-page.js content-core.js content-scan.js content-popover.js content.js highlight.css content.css popover.css popup.html popup-pill-position.js popup-manual-term.js popup.js"

if [ "${1:-}" = "--firefox-release" ]; then
  exec node "$SCRIPT_DIR/firefox-release.mjs" prepare "${2:?Expected browser-vX.Y.Z}" $SHARED_FILES
fi

node "$SCRIPT_DIR/build-icons.mjs"

if [ "${1:-}" = "--update-unpacked" ]; then
  CHROME_DIR=${2:-}
  case "$CHROME_DIR" in
    /*) ;;
    *) echo "Pass the absolute path to an existing unpacked Lexis Web directory." >&2; exit 1 ;;
  esac
  node --input-type=module - "$EXT_DIR" "$CHROME_DIR" $SHARED_FILES <<'JS'
import { copyFileSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

const [source, destination, ...files] = process.argv.slice(2);
if (realpathSync(source) === realpathSync(destination) ||
    !lstatSync(destination).isDirectory()) {
  throw new Error("Choose a separate real directory for the unpacked extension.");
}
const manifestPath = join(destination, "manifest.json");
if (!lstatSync(manifestPath).isFile()) throw new Error("Expected a regular manifest file.");
const existing = JSON.parse(readFileSync(manifestPath, "utf8"));
if (existing.name !== "Lexis Web" || existing.manifest_version !== 3 ||
    existing.background?.service_worker !== "background.js") {
  throw new Error("The destination must already contain the Chrome build of Lexis Web.");
}
const manifest = JSON.parse(readFileSync(join(source, "manifest.json"), "utf8"));
const icons = [...new Set(Object.values(manifest.icons))];
if (!icons.every((file) => /^icons\/[\w.-]+\.png$/.test(file))) throw new Error("Invalid icon paths.");
files.push(...icons, "manifest.json");
if (!lstatSync(join(destination, "icons")).isDirectory()) throw new Error("Expected an icons directory.");
for (const file of files) {
  const target = lstatSync(join(destination, file), { throwIfNoEntry: false });
  if (!lstatSync(join(source, file)).isFile() || (target && !target.isFile())) {
    throw new Error(`Not a regular extension file: ${file}`);
  }
}
for (const file of files) copyFileSync(join(source, file), join(destination, file));
console.log(`Updated Lexis Web ${manifest.version}: ${destination}`);
JS
  exit 0
fi

mkdir -p "$DIST_DIR"

# Chrome(MV3 service worker)
OUTPUT="$DIST_DIR/lexis-web-$VERSION.zip"
rm -f "$OUTPUT"
cd "$EXT_DIR"
zip -qr "$OUTPUT" manifest.json $SHARED_FILES icons
echo "$OUTPUT"

# Firefox(MV3 事件页):version 从 manifest.json 注入,避免两处漂移
FIREFOX_DIR="$DIST_DIR/firefox"
OUTPUT="$DIST_DIR/lexis-web-firefox-$VERSION.zip"
rm -rf "$FIREFOX_DIR" "$OUTPUT"
mkdir -p "$FIREFOX_DIR/icons"
cp $SHARED_FILES "$FIREFOX_DIR/"
cp "$EXT_DIR/../zotero-extension/icons/lexis.svg" "$FIREFOX_DIR/icons/"
sed "s/\"version\": \"[^\"]*\"/\"version\": \"$VERSION\"/" \
  "$EXT_DIR/manifest.firefox.json" > "$FIREFOX_DIR/manifest.json"
cd "$FIREFOX_DIR"
zip -qr "$OUTPUT" .
echo "$OUTPUT"

# Safari(MV3 非持续事件页):从共享 manifest 生成,无需 Xcode 即可临时加载
SAFARI_DIR="$DIST_DIR/safari"
OUTPUT="$DIST_DIR/lexis-web-safari-$VERSION.zip"
rm -rf "$SAFARI_DIR" "$OUTPUT"
mkdir -p "$SAFARI_DIR"
cd "$EXT_DIR"
cp $SHARED_FILES "$SAFARI_DIR/"
cp -R icons "$SAFARI_DIR/"
cp INSTALL-SAFARI.md "$SAFARI_DIR/"
node "$SCRIPT_DIR/safari-manifest.mjs" "$EXT_DIR/manifest.json" > "$SAFARI_DIR/manifest.json"
cd "$SAFARI_DIR"
zip -qr "$OUTPUT" .
echo "$OUTPUT"
