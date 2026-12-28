#!/usr/bin/env bash
# Build a Rust-only XCFramework for use by the local NizelKit Swift package.
set -euo pipefail
cd "$(dirname "$0")"
[[ $# -eq 0 ]] || { echo "Apple distribution currently supports Rust only" >&2; exit 1; }
xcodebuild -version
bash apple-libs.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp"/{mac,device,sim,Headers}
cp -R swift/Sources/CNizel/{include,module.modulemap} "$tmp/Headers/"
lib() { printf '%s/target/%s/release/libnizel_native.a' "$PWD" "$1"; }
xcrun lipo -create "$(lib aarch64-apple-darwin)" "$(lib x86_64-apple-darwin)" -output "$tmp/mac/libCNizel.a"
xcrun lipo -create "$(lib aarch64-apple-ios-sim)" "$(lib x86_64-apple-ios)" -output "$tmp/sim/libCNizel.a"
cp "$(lib aarch64-apple-ios)" "$tmp/device/libCNizel.a"
xcodebuild -create-xcframework \
  -library "$tmp/mac/libCNizel.a" -headers "$tmp/Headers" \
  -library "$tmp/device/libCNizel.a" -headers "$tmp/Headers" \
  -library "$tmp/sim/libCNizel.a" -headers "$tmp/Headers" \
  -output "$tmp/CNizel.xcframework"
rm -rf swift/CNizel.xcframework
mv "$tmp/CNizel.xcframework" swift/
