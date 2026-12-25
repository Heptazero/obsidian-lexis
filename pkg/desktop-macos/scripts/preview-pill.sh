#!/bin/sh
set -eu
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CLIENT_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
OUTPUT="${1:-$CLIENT_DIR/.build/pill-previews}"
cd "$CLIENT_DIR"
sh "$SCRIPT_DIR/build.sh"
BIN_DIR=$(swift build -c release --show-bin-path)
swiftc -parse-as-library -module-cache-path "$CLIENT_DIR/.build/clang-cache" \
  -I "$BIN_DIR/Modules" Sources/LexisDesktop/SelectionPillView.swift Tests/PillPreview.swift \
  "$BIN_DIR"/LexisCore.build/*.o "$BIN_DIR"/LexisSelection.build/*.o -o .build/pill-preview
.build/pill-preview "${LEXIS_ALIAS_SEARCH_SOURCE:-$CLIENT_DIR/../browser-extension/alias-search.js}" "$OUTPUT"
printf '%s\n' "$OUTPUT"
