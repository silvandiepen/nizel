#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
blood --version | grep -E '^blood 0\.0\.25( |$)'
# Always patch a fresh extraction, even when reusing the verified archive.
mkdir -p .blood pkg
archive=.blood/upstream-v0.0.25.tgz
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if [[ ! -f "$archive" ]]; then
  curl -fsSL --retry 2 https://codeload.github.com/anomalyco/blood/tar.gz/refs/tags/v0.0.25 -o "$work/src.tgz"
  mv "$work/src.tgz" "$archive"
fi
echo "26bbe6ab2fc277aca02817b9020e592d89e1af0b32552dfbc6a0aa7e460205ca  $archive" | shasum -a 256 -c -
tar xzf "$archive" -C "$work" blood-0.0.25/pkg/{md,html,ansi}
upstream="$work/blood-0.0.25/pkg"
patch -d "$upstream" -p1 < md.patch
cp events.blood "$upstream/md/nizel_events.blood"
cp -R "$upstream"/{md,html,ansi} pkg/
node latin.mjs
blood check engine/
blood test engine/
if [[ "${1:-}" == --static-only ]]; then
  mkdir -p .blood/native
  blood build nizel.render --release --opt 3 --emit staticlib -o .blood/native/libnizel_blood.a --emit-header .blood/native/nizel_blood.h
  exit 0
fi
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
