#!/bin/sh
set -eu
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CLIENT_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
cd "$CLIENT_DIR"
sh "$SCRIPT_DIR/build.sh"
BIN_DIR=$(swift build -c release --show-bin-path)
swiftc -parse-as-library -module-cache-path "$CLIENT_DIR/.build/clang-cache" \
  -I "$BIN_DIR/Modules" Sources/LexisDesktop/HighlightAXTree.swift Tests/HighlightTreeChecks.swift \
  "$BIN_DIR"/LexisCore.build/*.o -o .build/highlight-tree-checks
.build/highlight-tree-checks
