#!/usr/bin/env bash
# Run the actual Chromium smoke against an existing production build.
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
url='http://127.0.0.1:49161/docs/tools/pawn-playground/'
log="$(mktemp)"
ASTRO_TELEMETRY_DISABLED=1 ./node_modules/.bin/astro preview --ignore-lock --host 127.0.0.1 --port 49161 >"$log" 2>&1 &
preview=$!
cleanup() {
  local result=$?
  kill "$preview" 2>/dev/null || true
  wait "$preview" 2>/dev/null || true
  if [[ "$result" != 0 ]]; then cat "$log" >&2; fi
  rm -f -- "$log"
}
trap cleanup EXIT

ready=false
for _ in {1..40}; do
  kill -0 "$preview" 2>/dev/null || break
  if curl --silent --fail --max-time 1 "$url" >/dev/null; then ready=true; break; fi
  sleep .25
done
if [[ "$ready" != true ]]; then
  echo "Playground preview did not start at $url. Run npm run build first." >&2
  exit 1
fi

if [[ -n "${PLAYGROUND_CHROMIUM:-}" && "$PLAYGROUND_CHROMIUM" != 1 ]]; then
  export CHROMIUM_EXECUTABLE="$PLAYGROUND_CHROMIUM"
fi
node scripts/playground-pawn-tools-ui-smoke.mjs "$url"
node scripts/playground-include-packages-smoke.mjs "$url"
node scripts/playground-explorer-selection-smoke.mjs "$url"
WORKBENCH_BROWSER_URL='http://127.0.0.1:49161/docs/' node --test scripts/workbench-browser.test.mjs
node scripts/pawn-dictionary-workbench-smoke.mjs 'http://127.0.0.1:49161/docs/tools/pawn-dictionary/'
