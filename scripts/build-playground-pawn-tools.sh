#!/usr/bin/env bash
# Package the pinned Pawn formatter and linter as one browser WASI command.
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/public/playground-runtime/pawn-tools"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
compiler_commit="$(node --input-type=module -e 'const {pathToFileURL} = await import("node:url"); console.log((await import(pathToFileURL(process.argv[1]))).PAWN_TOOLCHAIN_REVISION)' "$out/manifest.mjs")"
[[ "$compiler_commit" =~ ^[0-9a-f]{40}$ ]]
git init -q "$work/compiler"
git -C "$work/compiler" fetch --no-tags --depth=1 https://github.com/wopox1337/go-amxx-compiler.git "$compiler_commit"
git -C "$work/compiler" -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
test "$(git -C "$work/compiler" rev-parse HEAD)" = "$compiler_commit"
mkdir -p "$work/compiler/cmd/playgroundpawntools"
cp "$root/scripts/playground-pawn-tools-wasi.go" "$work/compiler/cmd/playgroundpawntools/main.go"
(
  cd "$work/compiler"
  env GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 GOTOOLCHAIN=local     go build -mod=readonly -trimpath -buildvcs=false -ldflags='-s -w'     -o "$out/pawn-tools-${compiler_commit:0:7}.wasm" ./cmd/playgroundpawntools
)
git -C "$work/compiler" archive --format=tar.gz --prefix=go-amxx-compiler/   -o "$out/go-amxx-compiler-source.tar.gz" "$compiler_commit"
cp "$root/scripts/playground-pawn-tools-wasi.go" "$out/playground-pawn-tools-wasi.go.txt"
cp "$work/compiler/LICENSE" "$out/LICENSE.compiler.txt"
cp "$work/compiler/NOTICE" "$out/NOTICE.compiler.txt"
