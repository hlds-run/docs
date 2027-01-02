#!/usr/bin/env bash
# Build the versioned browser-local decoder. Go version is pinned in go.mod.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
go_bin="${GO_BIN:-go}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$root/tools/maparchive"
export GOOS=js GOARCH=wasm GOTOOLCHAIN=local
"$go_bin" build -mod=readonly -buildvcs=false -trimpath -ldflags='-s -w' -o "$work/map-archive.wasm" .
runtime="$root/public/map-archive-runtime/v2"
mkdir -p "$runtime"
node "$root/scripts/cap-map-archive-wasm.mjs" "$work/map-archive.wasm" "$work/map-archive-bounded.wasm" v2
gzip -n -9 -c "$work/map-archive-bounded.wasm" > "$runtime/map-archive.wasm.gz"
goroot="$("$go_bin" env GOROOT)"
cp "$goroot/lib/wasm/wasm_exec.js" "$runtime/wasm_exec.js"
{
  printf 'HLDS.run GoldSrc Asset Studio: browser-local archive decoder\n\n'
  printf 'Go %s (%s) and bundled dependencies\n\n' "$("$go_bin" env GOVERSION)" 'https://go.dev/'
  cat "$goroot/LICENSE"
  if [[ -f "$goroot/PATENTS" ]]; then printf '\n'; cat "$goroot/PATENTS"; fi
} > "$runtime/NOTICE.txt"
"$go_bin" list -mod=readonly -buildvcs=false -deps -f '{{with .Module}}{{if not .Main}}{{.Path}}|{{.Version}}|{{.Dir}}{{end}}{{end}}' . | sort -u > "$work/modules"
while IFS='|' read -r name version dir; do
  [[ -n "$name" ]] || continue
  printf '\n\n=== %s %s ===\n' "$name" "$version" >> "$runtime/NOTICE.txt"
  found=false
  for candidate in LICENSE LICENSE.txt LICENSE.md LICENSE-MIT LICENSE-APACHE COPYING NOTICE NOTICE.txt PATENTS; do
    if [[ -f "$dir/$candidate" ]]; then
      printf '\n--- %s ---\n' "$candidate" >> "$runtime/NOTICE.txt"
      cat "$dir/$candidate" >> "$runtime/NOTICE.txt"
      found=true
    fi
  done
  if ! "$found"; then printf 'Could not locate any license for %s\n' "$name" >&2; exit 1; fi
done < "$work/modules"
# Replay Lab releases pin v1 by content hash. Never regenerate that public
# path from current sources. Reproduce the exact previous implementation
# from its immutable Git commit (CI has checkout fetch-depth: 0).
legacy=dd89e54810f4400fbdb720e71b501ebaa1d7283e
mkdir -p "$work/legacy"
git -C "$root" cat-file -e "$legacy^{commit}" || { echo "Fetch the pinned v1 decoder commit $legacy before building." >&2; exit 1; }
git -C "$root" archive "$legacy" tools/maparchive scripts/build-map-archive.sh scripts/cap-map-archive-wasm.mjs | tar -x -C "$work/legacy"
GO_BIN="$go_bin" bash "$work/legacy/scripts/build-map-archive.sh"
legacy_runtime="$work/legacy/public/map-archive-runtime/v1"
(
  cd "$legacy_runtime"
  printf '%s\n'     '9337544ab15ab2334b68cd0e07dea7ad8dd79876a6b7399d8ab9d79d969f998b  map-archive.wasm.gz'     '0c949f4996f9a89698e4b5c586de32249c3b69b7baadb64d220073cc04acba14  wasm_exec.js' | sha256sum --check
)
mkdir -p "$root/public/map-archive-runtime/v1"
cp "$legacy_runtime/"* "$root/public/map-archive-runtime/v1/"
