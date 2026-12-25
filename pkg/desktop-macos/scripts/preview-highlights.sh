#!/bin/sh
set -eu
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CLIENT_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
cd "$CLIENT_DIR"
sh "$SCRIPT_DIR/build.sh"
BIN_DIR=$(swift build -c release --show-bin-path)
swiftc -parse-as-library -module-cache-path "$CLIENT_DIR/.build/clang-cache" \
  -I "$BIN_DIR/Modules" Sources/LexisDesktop/HighlightOverlay.swift Tests/HighlightOverlayChecks.swift \
  "$BIN_DIR"/LexisCore.build/*.o -o .build/highlight-overlay-checks
.build/highlight-overlay-checks "$CLIENT_DIR/.build/highlight-overlay.png"
