#!/usr/bin/env bash
# Materialize the approved, data-only runtime pack outside Git.
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
dest="${1:-dist}"
cache="${2:-.astro/stock-assets-v1-wads}"
packer="scripts/pack-stock-goldsrc-assets.mjs"
release='https://github.com/hlds-run/goldsrc-builds/releases/download/public'

if [[ ! -d "$dest" || -e "$dest/stock-assets/v1" ]]; then
  echo 'Expected an existing built site, without a previous stock-assets/v1 output.' >&2
  exit 1
fi

if ! node "$packer" --verify "$cache" --require-wads; then
  incoming="$(mktemp -d)"
  trap 'rm -rf -- "$incoming"' EXIT
  for component in cstrike valve; do
    read -r name bytes < <(node --input-type=module -e '
      import { STOCK_ARCHIVES } from "./scripts/pack-stock-goldsrc-assets.mjs";
      const file=STOCK_ARCHIVES[process.argv[1]];
      if (!file) process.exit(1);
      console.log(file.name,file.bytes)
    ' "$component")
    curl --fail --location --proto '=https' --proto-redir '=https' --connect-timeout 20 --max-time 300 \
      --retry 3 --retry-all-errors --max-filesize "$bytes" --output "$incoming/$name" "$release/$name"
    if [[ "$(wc -c < "$incoming/$name")" -ne "$bytes" ]]; then
      echo "Unexpected size for the pinned $component release archive." >&2
      exit 1
    fi
  done
  # The packer independently verifies SHA-256, accepts only whitelisted paths
  # and emits an immutable index plus small per-map texture subsets.
  node "$packer" --cstrike "$incoming/goldsrc-hlds-cstrike-linux-x86.tar.xz" \
    --valve "$incoming/goldsrc-hlds-valve-linux-x86.tar.xz" --out "$incoming/browser-pack"
  # Do not keep full game archives or executable files in the reusable cache.
  mkdir -p -- "$(dirname -- "$cache")"
  if [[ -e "$cache" ]]; then
    echo 'Existing stock cache is invalid; clear the cache before regenerating it.' >&2
    exit 1
  fi
  mv -- "$incoming/browser-pack" "$cache"
fi

node "$packer" --verify "$cache" --require-wads
site_bytes="$(du -sb -- "$dest" | cut -f1)"
asset_bytes="$(du -sb -- "$cache" | cut -f1)"
if (( site_bytes + asset_bytes >= 1000000000 )); then
  echo "GitHub Pages limit exceeded: site=$site_bytes stock=$asset_bytes bytes." >&2
  exit 1
fi
mkdir -p -- "$dest/stock-assets"
cp -a --reflink=auto -- "$cache" "$dest/stock-assets/v1"
