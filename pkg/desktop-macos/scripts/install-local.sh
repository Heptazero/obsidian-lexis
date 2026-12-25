#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
CLIENT_DIR=$(CDPATH= cd -- "$SCRIPT_DIR/.." && pwd)
REFRESH_ONLY=0
if [ "${1:-}" = "--refresh-only" ]; then
  REFRESH_ONLY=1
  shift
fi
TARGET="${1:-/Applications/Lexis Desktop.app}"

case "$TARGET" in
  /*/Lexis\ Desktop.app) ;;
  *) printf '%s\n' '目标必须是绝对路径，且应用名为 Lexis Desktop.app。' >&2; exit 2 ;;
esac
if [ -L "$TARGET" ]; then
  printf '%s\n' '拒绝覆盖应用符号链接。' >&2; exit 2
fi

# ditto may preserve the outer bundle's old modification time. Refresh only
# this installed app, never the temporary staging bundle or the whole index.
refresh_index() {
  /usr/bin/touch -c "$TARGET" || return 1
  LSREGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
  if [ -x "$LSREGISTER" ]; then
    "$LSREGISTER" -f "$TARGET" || printf '%s\n' '应用注册刷新失败，继续刷新 Spotlight。' >&2
  fi
  /usr/bin/mdimport -i "$TARGET" || return 1
  printf '已请求刷新 Spotlight：%s\n' "$TARGET"
}

if [ -e "$TARGET" ] || [ "$REFRESH_ONLY" = 1 ]; then
  ID=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$TARGET/Contents/Info.plist")
  if [ "$ID" != 'com.heptazero.lexis-desktop' ]; then
    printf '%s\n' '目标不是 Lexis Desktop，未做更改。' >&2; exit 2
  fi
fi
if [ "$REFRESH_ONLY" = 1 ]; then
  codesign --verify --strict "$TARGET"
  refresh_index
  exit 0
fi

PROCESS_STATUS=0
pgrep -x LexisDesktop >/dev/null || PROCESS_STATUS=$?
case "$PROCESS_STATUS" in
  0) printf '%s\n' '请先在菜单栏退出 Lexis Desktop，再运行本地更新。不会强制关闭或覆盖运行中的程序。' >&2; exit 2 ;;
  1) ;;
  *) printf '%s\n' '无法确认 Lexis 是否退出，已停止安装，未覆盖应用。' >&2; exit 2 ;;
esac
sh "$SCRIPT_DIR/build.sh"
VERSION=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$CLIENT_DIR/Info.plist")
STAGE=$(mktemp -d "$CLIENT_DIR/.build/lexis-install.XXXXXXXX")
trap 'rm -rf "$STAGE"' EXIT
ditto -x -k "$CLIENT_DIR/dist/lexis-desktop-macos-$(uname -m)-$VERSION.zip" "$STAGE"
codesign --verify --strict "$STAGE/Lexis Desktop.app"
PROCESS_STATUS=0
pgrep -x LexisDesktop >/dev/null || PROCESS_STATUS=$?
[ "$PROCESS_STATUS" = 1 ] || { printf '%s\n' '无法确认 Lexis 已退出，未覆盖应用。' >&2; exit 2; }
ditto "$STAGE/Lexis Desktop.app" "$TARGET"
codesign --verify --strict "$TARGET"
refresh_index || printf '%s\n' '应用已安装，但索引刷新失败。可用 --refresh-only 重试。' >&2
printf '已更新：%s\n设置与钥匙串没有删除。临时签名变更后，系统可能要求重新授权辅助功能。\n' "$TARGET"
