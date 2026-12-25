#!/bin/sh
set -eu
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CLIENT_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
OUTPUT="${1:-$CLIENT_DIR/.build/application-previews}"
cd "$CLIENT_DIR"
sh "$SCRIPT_DIR/build.sh"
BIN_DIR=$(swift build -c release --show-bin-path)
swiftc -parse-as-library -module-cache-path "$CLIENT_DIR/.build/clang-cache" \
  -I "$BIN_DIR/Modules" Sources/LexisDesktop/SelectionApplicationsView.swift \
  Sources/LexisDesktop/SettingsControls.swift Sources/LexisDesktop/Preferences.swift Tests/ApplicationsPreview.swift \
  "$BIN_DIR"/LexisCore.build/*.o -o .build/application-preview
.build/application-preview "$OUTPUT"
printf '%s\n' "$OUTPUT"
