#!/bin/sh
# Builds the physics for the browser: web/public/rigged.wasm
set -e
cd "$(dirname "$0")"
# Error messages name source files. The remapping keeps this computer's folders out of them.
RUSTFLAGS="-C target-feature=+simd128,+bulk-memory,+nontrapping-fptoint -C strip=symbols --remap-path-prefix=$HOME/.cargo=cargo --remap-path-prefix=$PWD=rigged" ./cargo.sh build -q --release -p rigged-wasm --target wasm32-unknown-unknown
wasm-opt -O3 --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int target/wasm32-unknown-unknown/release/rigged_wasm.wasm -o web/public/rigged.wasm
