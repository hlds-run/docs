#!/usr/bin/env bash
# Build exactly the published compatibility compiler and a browser WASI host.
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/public/playground-runtime/go-amxx-wasi-0.2.0"
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
compiler_commit=d6829db53a6895ef7cb03578f8dd2f18c39047b6
shim_commit=4a55f2a519d0ddfa7e4609c42e0c9769c37c9ae8

checkout_source() {
  local url="$1" commit="$2" dir="$3"
  git init -q "$dir"
  git -C "$dir" fetch --no-tags --depth=1 "$url" "$commit"
  git -C "$dir" -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
  test "$(git -C "$dir" rev-parse HEAD)" = "$commit"
}

checkout_source https://github.com/wopox1337/go-amxx-compiler.git "$compiler_commit" "$work/compiler"
checkout_source https://github.com/bjorn3/browser_wasi_shim.git "$shim_commit" "$work/shim"
mkdir -p "$out/shim"
(
  cd "$work/compiler"
  env GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 GOTOOLCHAIN=local \
    go build -mod=readonly -trimpath -buildvcs=false -ldflags='-s -w' -o "$out/amxxpc.wasm" ./cmd/amxxpc
)
# The WASI command depends only on the upstream tree and the Go standard library.
# Publish the exact compiler source and notices alongside the binary.
git -C "$work/compiler" archive --format=tar.gz --prefix=go-amxx-compiler-0.2.0/ \
  -o "$out/go-amxx-compiler-0.2.0-source.tar.gz" "$compiler_commit"
cp "$work/compiler/LICENSE" "$out/LICENSE.compiler.txt"
cp "$work/compiler/NOTICE" "$out/NOTICE.compiler.txt"
cp "$work/compiler/internal/deflate/LICENSE.zlib" "$out/LICENSE.zlib.txt"
# Match upstream's transpile-only build. Its v0.4.2 typings predate TS 5.9.
node "$root/node_modules/typescript/bin/tsc" --noCheck --target ES2022 --module ES2022 \
  --skipLibCheck --rootDir "$work/shim/src" --outDir "$out/shim" "$work/shim/src/"*.ts
cp "$work/shim/LICENSE-MIT" "$out/shim/LICENSE-MIT"
cp "$work/shim/LICENSE-APACHE" "$out/shim/LICENSE-APACHE"
