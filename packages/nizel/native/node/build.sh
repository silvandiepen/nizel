#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
include=${NODE_INCLUDE:-$(node -p "require('path').resolve(process.execPath, '../../include/node')")}
[[ -f "$include/node_api.h" ]] || { echo "Set NODE_INCLUDE to the directory containing node_api.h" >&2; exit 1; }
args=(--locked --release --target-dir target)
if [[ ${1:-} == --blood ]]; then
  args+=(--features experimental-blood)
  export NIZEL_BLOOD_DIR=${NIZEL_BLOOD_DIR:-"$PWD/../../../apps/benchmarks/experiments/nizel-blood/.blood/native"}
fi
cargo build "${args[@]}"
case "$(uname)" in
  Darwin) flags=(-bundle -undefined dynamic_lookup -framework Security -framework CoreFoundation) ;;
  Linux) flags=(-shared -s -Wl,--exclude-libs,ALL -ldl -lpthread -lm) ;;
  *) echo "Supported hosts are Darwin and Linux" >&2; exit 1 ;;
esac
out="target/$(node -p 'process.platform + "-" + process.arch').node"
"${CC:-cc}" -std=c11 -O3 -Wall -Wextra -fPIC -DNAPI_VERSION=8 -I"$include" -Iswift/Sources/CNizel/include \
  node/addon.c target/release/libnizel_native.a "${flags[@]}" -o "$out.tmp"
mv "$out.tmp" "$out"
