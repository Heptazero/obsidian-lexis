#!/bin/sh
set -eu
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CLIENT_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
cd "$CLIENT_DIR"
sh "$SCRIPT_DIR/build.sh"
BIN_DIR=$(swift build -c release --show-bin-path)
swiftc -parse-as-library -module-cache-path "$CLIENT_DIR/.build/clang-cache" \
  -I "$BIN_DIR/Modules" Sources/LexisDesktop/CardWebView.swift Sources/LexisDesktop/HighlightHoverView.swift Tests/HoverPreview.swift \
  "$BIN_DIR"/LexisCore.build/*.o "$BIN_DIR"/LexisSelection.build/*.o -o .build/hover-preview
.build/hover-preview "$CLIENT_DIR/.build/hover-previews"
