#!/usr/bin/env bash
set -euo pipefail
: "${HC_APPLE_TEAM_ID:?Set your Apple Developer team ID}"
if [[ "$(uname -s)" != Darwin ]]; then
  echo "This archive requires macOS and Xcode." >&2
  exit 1
fi
project_dir="$(cd "$(dirname "$0")/.." && pwd)"
archive="${1:?Pass a new absolute output path ending in .xcarchive}"
[[ "$archive" = /* && "$archive" = *.xcarchive && ! -e "$archive" ]] || { echo "Choose a new absolute .xcarchive path." >&2; exit 1; }
xcodebuild -project "$project_dir/ios/App/App.xcodeproj" -scheme App \
  -configuration Release -destination "generic/platform=iOS" \
  -archivePath "$archive" -allowProvisioningUpdates \
  DEVELOPMENT_TEAM="$HC_APPLE_TEAM_ID" CODE_SIGN_STYLE=Automatic archive
