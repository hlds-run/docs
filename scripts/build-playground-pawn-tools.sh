#!/usr/bin/env bash
# Build the pinned Playground toolchain into the Docs public directory.
set -euo pipefail
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
node "$root/scripts/sync-playground-runtime.mjs"
export PLAYGROUND_RUNTIME_ROOT="$root/public/playground-runtime"
export PLAYGROUND_NODE_MODULES="$root/node_modules"
exec bash "$root/vendor/pawn-playground/scripts/build-playground-pawn-tools.sh"
