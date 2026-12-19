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
runtime="$root/public/map-archive-runtime/v1"
mkdir -p "$runtime"
node "$root/scripts/cap-map-archive-wasm.mjs" "$work/map-archive.wasm" "$work/map-archive-bounded.wasm"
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
