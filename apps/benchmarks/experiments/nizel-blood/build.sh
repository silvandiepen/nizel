#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
blood --version | grep -E '^blood 0\.0\.25( |$)'
# Use exactly the three upstream packages that the pinned renderer imports.
if [[ ! -f pkg/.v0.0.25 ]]; then
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  curl -fsSL --retry 2 https://codeload.github.com/anomalyco/blood/tar.gz/refs/tags/v0.0.25 -o "$work/src.tgz"
  echo "26bbe6ab2fc277aca02817b9020e592d89e1af0b32552dfbc6a0aa7e460205ca  $work/src.tgz" | shasum -a 256 -c -
  tar xzf "$work/src.tgz" -C "$work" blood-0.0.25/pkg/{md,html,ansi}
  mkdir -p pkg
  cp -R "$work"/blood-0.0.25/pkg/{md,html,ansi} pkg/
  touch pkg/.v0.0.25
fi
node latin.mjs
blood check engine/
blood test engine/
blood build nizel_cli.main --release --opt 3 -o nizel-blood
flags=(nizel.render --release --opt 3 --cdylib)
blood build "${flags[@]}" --target wasm32-unknown-unknown -o raw.wasm
node ../../../../node_modules/binaryen/bin/wasm-opt raw.wasm -O3 --all-features --strip-debug -o nizel.wasm
if [[ "${1:-}" == --native ]]; then
  blood build "${flags[@]}" -o libblood_nizel.so --emit-header nizel.h
  rust=../../../../packages/nizel/engine
  cargo build --release --manifest-path "$rust/Cargo.toml"
  cc -Wall -Wextra -O3 native.c -L. -lblood_nizel -L"$rust/target/release" -lnizel_engine \
    -Wl,-rpath,'$ORIGIN:$ORIGIN/../../../../packages/nizel/engine/target/release' -o native
fi
