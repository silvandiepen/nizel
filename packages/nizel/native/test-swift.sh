#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ $(uname) == Darwin ]]; then
  bash apple.sh "$@"
  swift test --package-path swift
else
  cargo build --release --locked --target-dir target "$@"
  LD_LIBRARY_PATH="$PWD/target/release:${LD_LIBRARY_PATH:-}" swift test --package-path swift -Xlinker "-L$PWD/target/release"
fi
