#!/bin/sh
# Runs cargo with the rustup toolchain, which can also build WebAssembly.
PATH="$(brew --prefix rustup)/bin:$PATH" exec cargo "$@"
