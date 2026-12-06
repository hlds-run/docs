#!/usr/bin/env bash
# Package the pinned Pawn formatter and linter as one browser WASI command.
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/public/playground-runtime/pawn-tools"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
read -r compiler_commit runtime_dir wasm_file < <(node --input-type=module -e '
  import { pathToFileURL } from "node:url";
  const manifest = await import(pathToFileURL(process.argv[1]));
  console.log(manifest.PAWN_TOOLCHAIN_REVISION, manifest.PAWN_TOOLS_RUNTIME_DIR, manifest.PAWN_TOOLS_WASM);
' "$out/manifest.mjs")
[[ "$compiler_commit" =~ ^[0-9a-f]{40}$ ]]
[[ "$runtime_dir" =~ ^pawn-tools-runtime-[0-9a-f]{7}-r[0-9]+$ ]]
[[ "$wasm_file" == pawn-tools-"${runtime_dir#pawn-tools-runtime-}".wasm ]]
runtime="$root/public/playground-runtime/$runtime_dir"
mkdir -p "$runtime"
# Publish the Worker and its version-sensitive module graph under one address.
# Shared SDK assets and the pinned WASI shim still resolve in adjacent folders.
for module in manifest.mjs protocol.mjs stock-context.mjs stock-resolver.mjs worker.mjs; do
  cp "$out/$module" "$runtime/$module"
done
git init -q "$work/compiler"
git -C "$work/compiler" fetch --no-tags --depth=1 https://github.com/wopox1337/go-amxx-compiler.git "$compiler_commit"
git -C "$work/compiler" -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
test "$(git -C "$work/compiler" rev-parse HEAD)" = "$compiler_commit"
mkdir -p "$work/compiler/cmd/playgroundpawntools"
cp "$root/scripts/playground-pawn-tools-wasi.go" "$work/compiler/cmd/playgroundpawntools/main.go"
(
  cd "$work/compiler"
  env GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 GOTOOLCHAIN=local     go build -mod=readonly -trimpath -buildvcs=false -ldflags='-s -w'     -o "$runtime/$wasm_file" ./cmd/playgroundpawntools
)
git -C "$work/compiler" archive --format=tar.gz --prefix=go-amxx-compiler/   -o "$out/go-amxx-compiler-source.tar.gz" "$compiler_commit"
cp "$root/scripts/playground-pawn-tools-wasi.go" "$out/playground-pawn-tools-wasi.go.txt"
cp "$work/compiler/LICENSE" "$out/LICENSE.compiler.txt"
cp "$work/compiler/NOTICE" "$out/NOTICE.compiler.txt"
