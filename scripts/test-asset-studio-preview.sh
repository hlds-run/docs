#!/usr/bin/env bash
# Exercise the compiled GoldSrc workbench, not a component stub.
set -euo pipefail

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
url='http://127.0.0.1:49162/docs/tools/goldsrc-asset-studio/'
log="$(mktemp)"
ASTRO_TELEMETRY_DISABLED=1 ./node_modules/.bin/astro preview --ignore-lock --host 127.0.0.1 --port 49162 >"$log" 2>&1 &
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
  echo "Asset Studio preview did not start at $url. Run npm run build first." >&2
  exit 1
fi

export MODEL_VIEWER_URL="$url"
if [[ "${MODEL_VIEWER_CHROMIUM:-}" == 1 ]]; then unset MODEL_VIEWER_CHROMIUM; fi
node scripts/model-viewer-smoke.mjs
node scripts/studio-wad-handoff-smoke.mjs
node scripts/studio-fullscreen-smoke.mjs
node scripts/studio-mobile-map-fullscreen-smoke.mjs
node scripts/studio-map-play-fullscreen-smoke.mjs
node scripts/studio-audio-smoke.mjs
node scripts/studio-audio-draft-smoke.mjs
node scripts/studio-weapon-hud-smoke.mjs
node scripts/studio-weapon-hud-folder-smoke.mjs
node scripts/studio-model-workbench-smoke.mjs
node scripts/studio-private-page-smoke.mjs
node scripts/studio-model-folder-drop-smoke.mjs
node scripts/studio-viewer-context-smoke.mjs
real_bsp="$root/sdk/regamedll/5.30.0.814/upstream/regamedll/extra/Test Maps/regamedll_test_map_v8.bsp"
if [[ -f "$real_bsp" ]]; then export HLDS_STUDIO_BSP_FIXTURE="${HLDS_STUDIO_BSP_FIXTURE:-$real_bsp}"; fi
real_fgd="$root/sdk/regamedll/5.30.0.814/upstream/regamedll/extra/Toolkit/GameDefinitionFile/regamedll-cs.fgd"
if [[ -f "$real_fgd" ]]; then export REGAMEDLL_FGD_LOCAL="${REGAMEDLL_FGD_LOCAL:-$real_fgd}"; fi
BSP_TEST_SHARED_PICKER=1 node scripts/bsp-viewport-smoke.mjs
node scripts/studio-bsp-bomb-zone-smoke.mjs
node scripts/studio-bomb-outline-distance-smoke.mjs
node scripts/studio-bsp-spawn-teams-smoke.mjs
node scripts/studio-water-wave-gl-smoke.mjs
if [[ -f "${STUDIO_STOCK_BSP_DIR:-/missing-stock-bsp}/de_nuke.bsp" ]]; then
  node scripts/studio-bsp-door-browser-smoke.mjs
fi
if [[ -f "${STUDIO_STOCK_BSP_DIR:-/missing-stock-bsp}/cs_assault.bsp" && -f "${STUDIO_STOCK_DOOR_WAV_DIR:-/missing-stock-audio}/doormove9.wav" ]]; then
  node scripts/studio-bsp-door-audio-browser-smoke.mjs
fi
node scripts/studio-workspace-dock-smoke.mjs
node scripts/studio-shell-redesign-smoke.mjs
node scripts/studio-modal-layout-smoke.mjs
node scripts/studio-bsp-outliner-scroll-smoke.mjs
node scripts/studio-bsp-edit-smoke.mjs
node scripts/studio-bsp-point-fields-smoke.mjs
node scripts/studio-bsp-point-batch-smoke.mjs
node scripts/studio-stock-maps-smoke.mjs
node scripts/studio-map-touch-and-capture-smoke.mjs
node scripts/studio-map-orbit-smoke.mjs
node scripts/studio-map-photo-smoke.mjs
node scripts/studio-map-walk-here-smoke.mjs
node scripts/studio-cs-local-runtime-smoke.mjs
node scripts/studio-loading-progress-smoke.mjs
node scripts/studio-map-landing-smoke.mjs
node scripts/studio-map-sky-smoke.mjs
node scripts/studio-map-workshop-ui-smoke.mjs
node scripts/studio-map-launcher-smoke.mjs
node scripts/studio-document-activation-smoke.mjs
node scripts/studio-bsp-workspace-journey-smoke.mjs
node scripts/studio-game-folder-smoke.mjs
node scripts/studio-map-workshop-brush-smoke.mjs
node scripts/studio-map-sky-depth-smoke.mjs
node scripts/studio-map-antialias-smoke.mjs
node scripts/studio-map-antialias-ui-smoke.mjs
node scripts/studio-map-archive-smoke.mjs
node scripts/studio-asset-resolver-smoke.mjs
node scripts/studio-demo-archive-smoke.mjs
node scripts/studio-bsp-static-actors-ui-smoke.mjs
node scripts/studio-water-render-smoke.mjs
node scripts/studio-skybox-smoke.mjs
node scripts/studio-overview-smoke.mjs
node scripts/studio-texture-editor-smoke.mjs

GOLDSRC_REAL_BSP="${HLDS_STUDIO_BSP_FIXTURE:-}" GOLDSRC_WORKSHOP_MODULE="$root/src/lib/goldsrc-assets/studio-bsp-workshop.mjs" \
  GOLDSRC_MOVEMENT_ENV_MODULE="$root/src/lib/goldsrc-assets/studio-bsp-movement-env.mjs" \
  node --test --test-concurrency=2 --test-timeout=25000 scripts/studio-camera.test.mjs scripts/studio-attachment.test.mjs scripts/studio-preview-export.test.mjs \
    scripts/studio-hitbox-draft.test.mjs scripts/studio-hitbox-drag.test.mjs scripts/studio-bsp-lighting-profile.test.mjs scripts/studio-bsp-brush-visibility.test.mjs scripts/studio-bsp-lightmap.test.mjs scripts/studio-bsp-workshop.test.mjs scripts/studio-bsp-entity.test.mjs scripts/studio-bsp-pvs.test.mjs scripts/studio-bsp-doors.test.mjs scripts/studio-bsp-door-sounds.test.mjs scripts/studio-viewer-context-gesture.test.mjs scripts/test-studio-bsp-walk.mjs \
    scripts/studio-fgd.test.mjs scripts/studio-bsp-point-markers.test.mjs scripts/studio-bsp-static-actors.test.mjs scripts/compare-goldsrc-captures.test.mjs \
    scripts/studio-stock-assets.test.mjs scripts/studio-replay-stock.test.mjs scripts/studio-map-archive-report.test.mjs scripts/pack-stock-goldsrc-assets.test.mjs \
    scripts/studio-bsp-movement-env.test.mjs scripts/studio-water-warp.test.mjs scripts/studio-map-preview-export.test.mjs scripts/test-studio-bsp-water-demo.mjs scripts/test-studio-bsp-water-kick.mjs \
    scripts/studio-skybox.test.mjs scripts/studio-sky-seams.test.mjs scripts/studio-overview.test.mjs scripts/studio-texture-draft.test.mjs
