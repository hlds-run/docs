#!/usr/bin/env bash
# Integration test for an isolated CI install, never a production server.
set -euo pipefail

if [[ $# != 1 || ! -d $1 || -n $(ls -A -- "$1") ]]; then
  echo 'Pass a new, empty, writable work directory.' >&2
  exit 2
fi
root=$(realpath -- "$1")
repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
export HOME="$root/home"
mkdir -p "$HOME" "$root/steamcmd" "$root/server" "$root/downloads"
cd "$root/downloads"

fetch() {
  local name=$1 hash=$2 url=$3
  curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error \
       --retry 2 --connect-timeout 20 --max-time 100 "$url" -o "$name"
  printf '%s  %s\n' "$hash" "$name" | sha256sum --check
}

fetch steamcmd.tgz cebf0046bfd08cf45da6bc094ae47aa39ebf4155e5ede41373b579b8f1071e7c \
  https://steamcdn-a.akamaihd.net/client/installer/steamcmd_linux.tar.gz
fetch rehlds.zip 997baeb7ef3842dab3e034d82dc651ebfe560c23b158adce660a6b97976b4e2b \
  https://github.com/rehlds/ReHLDS/releases/download/3.15.0.896/rehlds-bin-3.15.0.896.zip
fetch metamod.zip ede7f59c4e0220afe8c02aa348a130cce527f87d36ffdb674e37a501ce57be94 \
  https://github.com/rehlds/Metamod-R/releases/download/1.3.0.149/metamod-bin-1.3.0.149.zip
fetch amxx.tgz ca8aae6fa1c5fdd9951eb4aaececb4d3f48a72543a15d223176e6a0187079de0 \
  https://www.amxmodx.org/amxxdrop/1.10/amxmodx-1.10.0-git5490-base-linux.tar.gz

tar -xzf steamcmd.tgz -C "$root/steamcmd"
steamcmd="$root/steamcmd/steamcmd.sh"
server="$root/server"
echo 'Installing Valve app 90, steam_legacy, cstrike'
# App 90 can require more than one update pass to lay down the requested mod.
for attempt in 1 2 3; do
  timeout --kill-after=10s 145 "$steamcmd" +force_install_dir "$server" \
    +login anonymous +app_set_config 90 mod cstrike \
    +app_update 90 -beta steam_legacy validate +quit \
    2>&1 | tee -a "$root/steamcmd.log" || true
  if [[ -s $server/cstrike/maps/de_dust2.bsp && -s $server/cstrike/dlls/cs.so && -s $server/cstrike/liblist.gam ]]; then
    break
  fi
done
if [[ ! -s $server/cstrike/maps/de_dust2.bsp || ! -s $server/cstrike/dlls/cs.so || ! -s $server/cstrike/liblist.gam ]]; then
  echo 'SteamCMD did not install the CS 1.6 legacy map, game DLL, and liblist.gam.' >&2
  exit 1
fi
find "$server" -maxdepth 3 -name appmanifest_90.acf -exec grep -iE '"(appid|buildid|InstalledDepots)"' {} \; >"$root/valve-build.txt"
unzip -q rehlds.zip 'bin/linux32/*' -d "$root/downloads/engine"
cp -a "$root/downloads/engine/bin/linux32/." "$server/"
chmod 0755 "$server/hlds_linux"
unzip -q metamod.zip addons/metamod/metamod_i386.so -d "$server/cstrike"
tar -xzf amxx.tgz -C "$server/cstrike"

mod="$server/cstrike"
test -s "$mod/maps/de_inferno.bsp" # map used by the rotation fixture
printf 'linux addons/amxmodx/dlls/amxmodx_mm_i386.so\n' >"$mod/addons/metamod/plugins.ini"
printf 'gamedll dlls/cs.so\n' >"$mod/addons/metamod/config.ini"
# Force a known stock rules DLL below Metamod and load only the controls.
sed -i -E 's#^([[:space:]]*gamedll_linux[[:space:]]+).*#\1"addons/metamod/metamod_i386.so"#' "$mod/liblist.gam"
grep -Eq '^[[:space:]]*gamedll_linux[[:space:]]+"addons/metamod/metamod_i386.so"' "$mod/liblist.gam"

plugins="$mod/addons/amxmodx/plugins"
config="$mod/addons/amxmodx/configs"
printf 'go_welcome.amxx\npawn_control.amxx\ngo_lifecycle.amxx\ngo_assets.amxx\npawn_assets_after.amxx\ngo_state.amxx\ngo_order.amxx\ngo_division.amxx\ngo_departure.amxx\ngo_array.amxx\ngo_getters.amxx\ngo_sessions.amxx\ngo_scan.amxx\ngo_convar.amxx\ngo_dynamic_shift.amxx\ngo_tasks.amxx\ngo_scratch.amxx\ngo_fixed_sizes.amxx\ngo_array_range.amxx\ngo_array_literals.amxx\ngo_array_values.amxx\ngo_standard_for.amxx\ngo_iota.amxx\ngo_parallel.amxx\ngo_inferred.amxx\ngo_short.amxx\ngo_repeat.amxx\ngo_runtime_text.amxx\ngo_string_locals.amxx\ngo_string_compare.amxx\ngo_string_concat.amxx\ngo_string_index.amxx\ngo_string_helpers.amxx\ngo_generated_api.amxx\ngo_generated_strings.amxx\ngo_string_slices.amxx\ngo_generated_player.amxx\ngo_generated_mixed.amxx\ngo_generated_text.amxx\ngo_string_forwards.amxx\ngo_capability_lookups.amxx\ngo_float_cells.amxx\ngo_network_stats.amxx\ngo_rotation_next.amxx\ngo_rotation_wrap.amxx\ngo_rotation_absent.amxx\ngo_rotation_none.amxx\ngo_formatted_text.amxx\ngo_player_roster.amxx\ngo_float_math.amxx\ngo_enum_selectors.amxx\ngo_cvar_handles.amxx\ngo_cvar_values.amxx\ngo_cvar_bounds.amxx\ngo_text_inspection.amxx\ngo_numeric_prefix.amxx\ngo_extended_float.amxx\ngo_inverse_trig.amxx\ngo_config_lifecycle.amxx\ngo_vector_lengths.amxx\ngo_vector_basis.amxx\ngo_player_origin.amxx\ngo_byte_classification.amxx\n' > "$config/plugins.ini"
# Only the loopback server and two in-engine fake clients; no external game clients.
mkdir -p "$HOME/.steam/sdk32"
# Use the updated 32-bit SteamCMD runtime as one set; do not mix it
# with the legacy steamclient.so that may be shipped in app 90.
steam32="$root/steamcmd/linux32"
test -s "$steam32/steamclient.so"
ln -sf "$steam32/steamclient.so" "$HOME/.steam/sdk32/steamclient.so"
for so in steamclient.so libtier0_s.so libvstdlib_s.so; do
  if [[ -s $steam32/$so ]]; then install -m 0644 "$steam32/$so" "$server/$so"; fi
done

cd "$repo"
node --input-type=module - "$plugins/go_welcome.amxx" <<'JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx, welcomeGo } from './src/lib/go-amxx-compiler.mjs';
const go = welcomeGo.replace('func PluginInit() {', 'func PluginInit() {\n    ServerPrint("GO-HLDS-SMOKE init: %s %d%%", "format", -8 / 3 * 12 + -7 % 3)\n    var count int\n    ServerPrint("GO-HLDS-LOCALS before: %d", count)\n    count = 4\n    snapshot := count\n    count = 8\n    ServerPrint("GO-HLDS-LOCALS after: %d %d", snapshot, count)\n    computed := snapshot * count - 2\n    ServerPrint("GO-HLDS-ARITH runtime: %d %d %d", computed, 5 - snapshot * 3, -count + 1)\n    if count < snapshot { ServerPrint("GO-HLDS-BRANCH unexpected") } else if count > snapshot { ServerPrint("GO-HLDS-BRANCH result: greater") } else { ServerPrint("GO-HLDS-BRANCH unexpected") }\n    if (snapshot - count) < 0 { ServerPrint("GO-HLDS-BRANCH result: negative") } else { ServerPrint("GO-HLDS-BRANCH unexpected") }\n    if (count > snapshot && !(snapshot == 0)) || false { ServerPrint("GO-HLDS-BRANCH result: compound") } else { ServerPrint("GO-HLDS-BRANCH unexpected") }\n    var paused bool\n    ready := !paused && count > snapshot\n    if ready { ServerPrint("GO-HLDS-BRANCH result: ready") }\n    paused = true\n    ready = !paused && count > snapshot\n    if !ready { ServerPrint("GO-HLDS-BRANCH result: paused") }\n    if free := count - snapshot; free > 0 { ServerPrint("GO-HLDS-BRANCH result: initialized %d", free) } else { ServerPrint("GO-HLDS-BRANCH unexpected") }\n    sum := 0\n    for i := range 6 { if i == 1 { continue }; if i == 4 { break }; sum = sum + i; i = 9 }\n    for range -1 { ServerPrint("GO-HLDS-BRANCH unexpected") }\n    ServerPrint("GO-HLDS-BRANCH result: range %d", sum)\n    updates := 3\n    updates += snapshot\n    updates *= 2\n    updates -= 1 + 2\n    updates++\n    updates--\n    if updates += 1; updates > 0 { ServerPrint("GO-HLDS-BRANCH result: updates %d", updates) }\n    if !(count < snapshot) == (updates > 0 && !ready) && ready != true && !ready == true && !true == false { ServerPrint("GO-HLDS-BRANCH result: flag equality") } else { ServerPrint("GO-HLDS-BRANCH unexpected") }\n    mask := snapshot | count | 1\n    mask &^= snapshot\n    mask ^= 3\n    ServerPrint("GO-HLDS-BRANCH result: mask %d %d %d %d", mask, ^mask, mask & 6, 1 | 2 & 4)\n    shifted := snapshot\n    shifted <<= 3\n    shifted >>= 1\n    negative := -snapshot\n    ServerPrint("GO-HLDS-BRANCH result: shifts %d %d %d %d %d", shifted, negative >> 1, snapshot << 32, negative >> 99, snapshot >> 99)\n    mode := 0\n    for step := range 4 {\n        switch step {\n        default: mode += 10\n        case 0, 1: mode++; break\n        case 2: continue\n        }\n        mode += 2\n    }\n    policyMode := 0\n    switch copied := mode; {\n    default: policyMode = -1\n    case ready: policyMode = -2\n    case !paused, copied == 18 && !ready: policyMode = 7\n    case true: policyMode = -3\n    }\n    initCount := 0\n    switch initCount++; initCount {\n    case 1: initCount += 8\n    default: initCount = -1\n    }\n    const policy bool = true && (3 < 8) && !false\n    if policy && !admits(snapshot, count, paused && !ready) && admits(snapshot, count, ready || snapshot < 0) && !admits(count, snapshot, false) { ServerPrint("GO-HLDS-BRANCH result: helper flags + policy; switch %d %d %d", mode, policyMode, initCount) }\n    ServerPrint("GO-HLDS-HELPER return: %d %d", available(32, 4), available(4, 6))');
if (go === welcomeGo) throw new Error('Go fixture has no expected init function');
const join = 'func ClientPutInServer(player int) {';
const goJoin = go.replace(join, join + '\n    ServerPrint("GO-HLDS-JOIN slot: %d", player)');
if (goJoin === go) throw new Error('Go fixture has no expected join function');
await writeFile(process.argv[2], (await compileGoToAmxx(goJoin + '\nfunc available(total, reserved int) int { remaining := total - reserved; if remaining < 0 { return 0 }; return remaining }\nfunc admits(queued, limit int, paused bool) bool { return !paused && queued < limit }\n')).file);
JS

# Give the isolated engine distinct, local fixtures, never downloaded by players.
mkdir -p "$mod/sound"
test -s "$mod/models/player/leet/leet.mdl"
cp "$mod/models/player/leet/leet.mdl" "$mod/models/go_lab_fixture.mdl"
node --input-type=module - "$plugins/go_assets.amxx" "$mod/sound/go_lab_fixture.wav" <<'PRECACHE_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const wav = Buffer.alloc(44 + 220);
wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4);
wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(11025, 24); wav.writeUInt32LE(11025, 28);
wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34);
wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
wav.fill(128, 44);
await writeFile(process.argv[3], wav);
const { source } = goAmxxExamples.find(({ id }) => id === 'map-assets');
const fixture = source.replace('models/player/leet/leet.mdl', 'models/go_lab_fixture.mdl')
  .replace('player/pl_step1.wav', 'go_lab_fixture.wav')
  .replace('Model and sound precached', 'GO-HLDS-ASSETS: init');
await writeFile(process.argv[2], (await compileGoToAmxx(fixture)).file);
PRECACHE_JS
for suffix in before after; do
  cp "$mod/models/go_lab_fixture.mdl" "$mod/models/go_lab_${suffix}.mdl"
  cp "$mod/sound/go_lab_fixture.wav" "$mod/sound/go_lab_${suffix}.wav"
done

node --input-type=module - "$plugins/go_lifecycle.amxx" <<'LIFECYCLE_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const example = goAmxxExamples.find(({ id }) => id === 'map-lifecycle');
await writeFile(process.argv[2], (await compileGoToAmxx(example.source.replaceAll('AMXX lifecycle: ', 'GO-HLDS-LIFECYCLE: '))).file);
LIFECYCLE_JS

node --input-type=module - "$plugins/go_state.amxx" <<'STATE_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'map-state');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX state: ', 'GO-HLDS-STATE: '))).file);
STATE_JS

node --input-type=module - "$plugins/go_order.amxx" <<'ORDER_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'helper-evaluation-order');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX order: ', 'GO-HLDS-ORDER: '))).file);
ORDER_JS

node --input-type=module - "$plugins/go_division.amxx" <<'DIVISION_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'signed-runtime-division');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX divide: ', 'GO-HLDS-DIVIDE: '))).file);
DIVISION_JS

node --input-type=module - "$plugins/go_departure.amxx" <<'DEPARTURE_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'player-departure');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX departure: ', 'GO-HLDS-DEPARTURE: '))).file);
DEPARTURE_JS

node --input-type=module - "$plugins/go_array.amxx" <<'ARRAY_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'per-slot-array');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX array: ', 'GO-HLDS-ARRAY: '))).file);
ARRAY_JS

node --input-type=module - "$plugins/go_getters.amxx" <<'GETTERS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'player-native-getters');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX getters: ', 'GO-HLDS-GETTERS: '))).file);
GETTERS_JS

node --input-type=module - "$plugins/go_sessions.amxx" <<'SESSIONS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'per-slot-bool');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX sessions: ', 'GO-HLDS-SESSIONS: '))).file);
SESSIONS_JS

node --input-type=module - "$plugins/go_scan.amxx" <<'SCAN_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'scan-live-slots');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX scan: ', 'GO-HLDS-SCAN: '))).file);
SCAN_JS

node --input-type=module - "$plugins/go_convar.amxx" <<'CONVAR_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'integer-convar');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX convar: ', 'GO-HLDS-CONVAR: '))).file);
CONVAR_JS

node --input-type=module - "$plugins/go_dynamic_shift.amxx" <<'DYNAMIC_SHIFT_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'variable-bit-shifts');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX shift: ', 'GO-HLDS-DYNAMIC-SHIFT: '))).file);
DYNAMIC_SHIFT_JS

node --input-type=module - "$plugins/go_tasks.amxx" <<'TASK_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'one-shot-task');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX task: ', 'GO-HLDS-TASK: '))).file);
TASK_JS

node --input-type=module - "$plugins/go_scratch.amxx" <<'SCRATCH_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'local-scratch-array');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX scratch: ', 'GO-HLDS-SCRATCH: '))).file);
SCRATCH_JS

node --input-type=module - "$plugins/go_fixed_sizes.amxx" <<'SIZES_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'fixed-array-sizes');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX sizes: ', 'GO-HLDS-SIZES: '))).file);
SIZES_JS

node --input-type=module - "$plugins/go_array_range.amxx" <<'ARRAY_RANGE_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'fixed-array-range');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX array range: ', 'GO-HLDS-ARRAY-RANGE: '))).file);
ARRAY_RANGE_JS

node --input-type=module - "$plugins/go_array_literals.amxx" <<'ARRAY_LITERAL_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'fixed-array-literals');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX literals: ', 'GO-HLDS-LITERALS: '))).file);
ARRAY_LITERAL_JS

node --input-type=module - "$plugins/go_array_values.amxx" <<'ARRAY_VALUE_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'fixed-array-values');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX array values: ', 'GO-HLDS-ARRAY-VALUES: '))).file);
ARRAY_VALUE_JS

node --input-type=module - "$plugins/go_standard_for.amxx" <<'STANDARD_FOR_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'standard-for-loops');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX for: ', 'GO-HLDS-FOR: '))).file);
STANDARD_FOR_JS

node --input-type=module - "$plugins/go_iota.amxx" <<'IOTA_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'iota-constant-groups');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX iota: ', 'GO-HLDS-IOTA: '))).file);
IOTA_JS

node --input-type=module - "$plugins/go_parallel.amxx" <<'PARALLEL_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'parallel-scalar-assignment');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX parallel: ', 'GO-HLDS-PARALLEL: '))).file);
PARALLEL_JS

node --input-type=module - "$plugins/go_inferred.amxx" <<'INFERRED_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'inferred-fixed-array-lengths');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX inferred: ', 'GO-HLDS-INFERRED: '))).file);
INFERRED_JS

node --input-type=module - "$plugins/go_short.amxx" <<'SHORT_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'multi-name-short-declaration');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX short: ', 'GO-HLDS-SHORT: '))).file);
SHORT_JS

node --input-type=module - "$plugins/go_repeat.amxx" <<'REPEAT_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'fixed-repeat-task');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX repeat: ', 'GO-HLDS-REPEAT: '))).file);
REPEAT_JS

node --input-type=module - "$plugins/go_runtime_text.amxx" <<'RUNTIME_TEXT_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'runtime-text-getters');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX live text: ', 'GO-HLDS-TEXT: '))).file);
RUNTIME_TEXT_JS

node --input-type=module - "$plugins/go_string_locals.amxx" <<'STRING_LOCAL_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'local-runtime-strings');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX string: ', 'GO-HLDS-STRING: '))).file);
STRING_LOCAL_JS

node --input-type=module - "$plugins/go_string_compare.amxx" <<'STRING_COMPARE_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'compare-local-strings');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX compare text: ', 'GO-HLDS-COMPARE-TEXT: '))).file);
STRING_COMPARE_JS

node --input-type=module - "$plugins/go_string_concat.amxx" <<'STRING_CONCAT_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'concat-runtime-strings');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX concat text: ', 'GO-HLDS-CONCAT-TEXT: '))).file);
STRING_CONCAT_JS
node --input-type=module - "$plugins/go_string_index.amxx" <<'STRING_INDEX_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'index-runtime-string-bytes');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX string bytes: ', 'GO-HLDS-STRING-BYTES: '))).file);
STRING_INDEX_JS
node --input-type=module - "$plugins/go_string_helpers.amxx" <<'STRING_HELPERS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'string-helper-values');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX string helpers: ', 'GO-HLDS-STRING-HELPERS: '))).file);
STRING_HELPERS_JS
node --input-type=module - "$plugins/go_string_slices.amxx" <<'STRING_SLICES_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'slice-runtime-strings');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX string slices: ', 'GO-HLDS-STRING-SLICES: '))).file);
STRING_SLICES_JS
node --input-type=module - "$plugins/go_generated_api.amxx" <<'GENERATED_API_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-server-scalars');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX generated: ', 'GO-HLDS-GENERATED: '))).file);
GENERATED_API_JS
node --input-type=module - "$plugins/go_generated_strings.amxx" <<'GENERATED_STRINGS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-string-input');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX string API: ', 'GO-HLDS-GENERATED-STRINGS: '))).file);
GENERATED_STRINGS_JS
node --input-type=module - "$plugins/go_generated_mixed.amxx" <<'GENERATED_MIXED_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-mixed-input');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX string matching: ', 'GO-HLDS-GENERATED-MIXED: '))).file);
GENERATED_MIXED_JS
node --input-type=module - "$plugins/go_generated_text.amxx" <<'GENERATED_TEXT_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-mixed-output');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX text lookup: ', 'GO-HLDS-GENERATED-TEXT: '))).file);
GENERATED_TEXT_JS
node --input-type=module - "$plugins/go_string_forwards.amxx" <<'STRING_FORWARDS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-string-forwards');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX callback text: ', 'GO-HLDS-STRING-FORWARDS: '))).file);
STRING_FORWARDS_JS

node --input-type=module - "$plugins/go_capability_lookups.amxx" <<'CAPABILITY_LOOKUPS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-capability-lookups');
const fixture = source.replace('"admin.amxx"', '"pawn_control.amxx"')
  .replace('AMXX lookups: ', 'GO-HLDS-CAPABILITY: ')
  .replace('AMXX reverse zero: ', 'GO-HLDS-CAPABILITY-ZERO: ')
  .replace('AMXX missing dependencies: ', 'GO-HLDS-CAPABILITY-MISSING: ');
await writeFile(process.argv[2], (await compileGoToAmxx(fixture)).file);
CAPABILITY_LOOKUPS_JS

node --input-type=module - "$plugins/go_cvar_values.amxx" <<'CVAR_VALUES_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-cvar-value-roundtrip');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX tuning ', 'GO-HLDS-CVAR-VALUE: '))).file);
CVAR_VALUES_JS

node --input-type=module - "$plugins/go_cvar_bounds.amxx" <<'CVAR_BOUNDS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-cvar-bounds');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX ', 'GO-HLDS-CVAR-BOUNDS: '))).file);
CVAR_BOUNDS_JS

node --input-type=module - "$plugins/go_text_inspection.amxx" <<'TEXT_INSPECTION_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-text-inspection');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX ', 'GO-HLDS-TEXT-INSPECT: '))).file);
TEXT_INSPECTION_JS

node --input-type=module - "$plugins/go_numeric_prefix.amxx" <<'NUMERIC_PREFIX_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-numeric-prefix');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX prefix: ', 'GO-HLDS-NUMERIC-PREFIX: '))).file);
NUMERIC_PREFIX_JS

node --input-type=module - "$plugins/go_extended_float.amxx" <<'EXTENDED_FLOAT_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-extended-float');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX extended math: ', 'GO-HLDS-EXTENDED-FLOAT: '))).file);
EXTENDED_FLOAT_JS

node --input-type=module - "$plugins/go_inverse_trig.amxx" <<'INVERSE_TRIG_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-inverse-trig');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX inverse angles: ', 'GO-HLDS-INVERSE-TRIG: '))).file);
INVERSE_TRIG_JS

node --input-type=module - "$plugins/go_config_lifecycle.amxx" <<'CONFIG_LIFECYCLE_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-config-lifecycle');
const fixture = source.replaceAll('AMXX config phase: ', 'GO-HLDS-CONFIG: ').replace('Server gravity after configs: ', 'GO-HLDS-CONFIG: gravity ');
await writeFile(process.argv[2], (await compileGoToAmxx(fixture)).file);
CONFIG_LIFECYCLE_JS

node --input-type=module - "$plugins/go_vector_lengths.amxx" <<'VECTOR_LENGTHS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-vector-lengths');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX vector lengths: ', 'GO-HLDS-VECTOR-LENGTHS: '))).file);
VECTOR_LENGTHS_JS

node --input-type=module - "$plugins/go_vector_basis.amxx" <<'VECTOR_BASIS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-vector-basis');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX vector basis: ', 'GO-HLDS-VECTOR-BASIS: '))).file);
VECTOR_BASIS_JS

node --input-type=module - "$plugins/go_cvar_handles.amxx" <<'CVAR_HANDLES_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-cvar-handles');
const fixture = source.replace('"sv_gravity"', '"go_lab_budget"')
  .replaceAll('AMXX gravity: ', 'GO-HLDS-CVAR-HANDLE: ')
  .replace('AMXX unknown ConVar: ', 'GO-HLDS-CVAR-UNKNOWN: ');
await writeFile(process.argv[2], (await compileGoToAmxx(fixture)).file);
CVAR_HANDLES_JS

node --input-type=module - "$plugins/go_enum_selectors.amxx" <<'ENUM_SELECTORS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-float32-selectors');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX modes: ', 'GO-HLDS-FLOAT-MODES: '))).file);
ENUM_SELECTORS_JS

node --input-type=module - "$plugins/go_float_math.amxx" <<'FLOAT_MATH_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-float32-math');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX offset: ', 'GO-HLDS-FLOAT-MATH: '))).file);
FLOAT_MATH_JS

node --input-type=module - "$plugins/go_byte_classification.amxx" <<'BYTE_CLASSIFICATION_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-byte-classification');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX byte classes: ', 'GO-HLDS-BYTE-CLASSES: '))).file);
BYTE_CLASSIFICATION_JS

node --input-type=module - "$plugins/go_player_origin.amxx" <<'PLAYER_ORIGIN_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-player-origin');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX origin: ', 'GO-HLDS-ORIGIN: '))).file);
PLAYER_ORIGIN_JS

node --input-type=module - "$plugins/go_player_roster.amxx" <<'PLAYER_ROSTER_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-player-roster');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX roster: ', 'GO-HLDS-ROSTER: '))).file);
PLAYER_ROSTER_JS

node --input-type=module - "$plugins/go_formatted_text.amxx" <<'FORMATTED_TEXT_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-flag-and-version-text');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replace('AMXX formatted text: ', 'GO-HLDS-FORMATTED-TEXT: '))).file);
FORMATTED_TEXT_JS

node --input-type=module - "$plugins" <<'ROTATION_JS'
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'map-rotation-preview');
for (const scenario of ['next', 'wrap', 'absent', 'none']) {
  const fixture = source.replaceAll('go_lab_rotation_', 'go_lab_' + scenario + '_')
    .replaceAll('Rotation: ', 'GO-HLDS-ROTATION-' + scenario + ': ');
  await writeFile(join(process.argv[2], 'go_rotation_' + scenario + '.amxx'), (await compileGoToAmxx(fixture)).file);
}
ROTATION_JS

node --input-type=module - "$plugins/go_network_stats.amxx" <<'NETWORK_STATS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-player-network-stats');
const fixture = source.replace('func PluginInit() {}', `func PluginInit() {
    ping := -7
    loss := -9
    if !GetUserPing(0, &ping, &loss) {
        ServerPrint("GO-HLDS-NETWORK-MISSING: 0 %d %d", ping, loss)
    }
}`)
  .replace('var ping int', 'var ping int = -7').replace('var loss int', 'var loss int = -9')
  .replace('Network stats: slot %d, ping %d ms, loss %d%%', 'GO-HLDS-NETWORK-FOUND: %d %d %d');
await writeFile(process.argv[2], (await compileGoToAmxx(fixture)).file);
NETWORK_STATS_JS

node --input-type=module - "$plugins/go_float_cells.amxx" <<'FLOAT_CELLS_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-float32-cells');
const fixture = source.replace('"mp_roundtime"', '"go_lab_float_cell_test"')
  .replace('AMXX float cells: ', 'GO-HLDS-FLOAT-CELLS: ');
await writeFile(process.argv[2], (await compileGoToAmxx(fixture)).file);
FLOAT_CELLS_JS

node --input-type=module - "$plugins/go_generated_player.amxx" <<'GENERATED_PLAYER_JS'
import { writeFile } from 'node:fs/promises';
import { compileGoToAmxx } from './src/lib/go-amxx-compiler.mjs';
import { goAmxxExamples } from './src/lib/go-amxx-examples.mjs';
const { source } = goAmxxExamples.find(({ id }) => id === 'generated-player-scalars');
await writeFile(process.argv[2], (await compileGoToAmxx(source.replaceAll('AMXX player state: ', 'GO-HLDS-PLAYER-SCALARS: '))).file);
GENERATED_PLAYER_JS

cat > "$root/pawn_control.sma" <<'PAWN'
#include <amxmodx>
#include <amxmisc>
#include <fakemeta>

new g_joins = 10;
new bool:g_ready;
new g_visits[33];
new bool:g_active[33];
new g_scans;

new g_orderCount;

stock orderStep() {
    return ++g_orderCount;
}

stock checkEvaluationOrder() {
    // Explicit sequencing; do not assume Pawn evaluates arguments like Go.
    new before = g_orderCount;
    new first = orderStep(), second = orderStep();
    server_print("PAWN-HLDS-ORDER: %d %d %d", before, first * 10 + second, g_orderCount);
    new left = orderStep(), right = orderStep();
    if (left < right) server_print("PAWN-HLDS-ORDER: comparison");
    server_print("PAWN-HLDS-ORDER: final %d", g_orderCount);
}

stock check_scratch() {
    for (new sample = 0; sample < 3; sample++) {
        new counters[3] = {0, ...};
        new bool:valid[3] = {false, ...};
        if (!valid[0]) server_print("PAWN-HLDS-SCRATCH: before %d %d", sample, counters[0]);
        counters[0] = 9;
        counters[sample] = sample + 10;
        valid[0] = true;
        if (valid[0]) server_print("PAWN-HLDS-SCRATCH: after %d %d", sample, counters[sample]);
    }
}
stock check_sizes() {
    new label[] = {72, 76, 32, 207, 128, 0}; // UTF-8 bytes for "HL π".
    new bool:seen[3];
    new counts[sizeof seen];
    for (new id; id < sizeof counts; id++) {
        counts[id] = id + 1;
        seen[id] = counts[id] == sizeof seen;
        if (seen[id]) server_print("PAWN-HLDS-SIZES: %d %d %d %d", id, counts[id], sizeof seen, strlen(label));
    }
}

stock check_array_range() {
    new weights[3] = {4, 6, 9};
    new snapshot[3];
    for (new id; id < sizeof weights; id++) snapshot[id] = weights[id];
    for (new id; id < sizeof weights; id++) {
        weights[2] = 99;
        if (id == 1) continue;
        server_print("PAWN-HLDS-ARRAY-RANGE: %d %d %d", id, snapshot[id], weights[id]);
    }
}

stock check_array_literals() {
    new prices[4] = {0, 5, 9, 0};
    new offsets[4];
    new counter;
    offsets[2] = ++counter * 10;
    offsets[0] = ++counter * 10;
    new bool:enabled[2] = {false, true};
    if (enabled[1] && !enabled[0]) server_print("PAWN-HLDS-LITERALS: %d %d %d %d %d", prices[1], prices[2], offsets[0], offsets[2], offsets[3]);
}

stock bool:array_equal(const left[3], const right[3]) {
    for (new id; id < 3; id++) if (left[id] != right[id]) return false;
    return true;
}

stock check_array_values() {
    new defaults[3] = {4, 6, 9};
    new live[3], snapshot[3];
    for (new id; id < 3; id++) {
        live[id] = defaults[id];
        snapshot[id] = live[id];
    }
    if (array_equal(live, snapshot)) server_print("PAWN-HLDS-ARRAY-VALUES: same");
    live[2] = 99;
    if (!array_equal(live, snapshot)) server_print("PAWN-HLDS-ARRAY-VALUES: %d %d", live[2], snapshot[2]);
    for (new id; id < 3; id++) live[id] = snapshot[id];
    if (array_equal(defaults, live)) server_print("PAWN-HLDS-ARRAY-VALUES: restored");
}

stock check_standard_for() {
    new sum;
    for (new id = 1; id <= 5; id++) {
        if (id == 2) continue;
        if (id == 5) break;
        sum += id;
    }
    new remaining = 3;
    while (remaining > 0) remaining--;
    new rounds;
    while (rounds < 64) rounds++;
    server_print("PAWN-HLDS-FOR: %d %d %d", sum, remaining, rounds);
}

stock check_iota() {
    enum {
        taskWelcome = 100,
        taskReserved,
        taskStatus = taskReserved + 1
    }
    const enabled = 1 << 0;
    const staged = 1 << 1;
    const quiet = 1 << 2;
    server_print("PAWN-HLDS-IOTA: %d %d %d %d %d", taskWelcome, taskStatus, enabled, staged, quiet);
}

stock check_parallel() {
    new activePriority = 4, nextPriority = 9;
    new bool:enabled = true;
    new oldActive = activePriority;
    activePriority = nextPriority;
    nextPriority = oldActive;
    enabled = !enabled;
    if (!enabled) server_print("PAWN-HLDS-PARALLEL: %d %d", activePriority, nextPriority);
    server_print("PAWN-HLDS-PARALLEL: %d", 13);
}

stock check_inferred() {
    new queue[] = {3, 5, 0, 0, 9};
    new bool:enabled[] = {false, false, true, false};
    if (enabled[2] && !enabled[3]) {
        server_print("PAWN-HLDS-INFERRED: %d %d %d %d", sizeof queue, sizeof enabled, queue[1], queue[3]);
    }
}

stock check_short() {
    new budget = 12, queued = 3;
    new original = budget;
    budget -= queued;
    if (queued > 0) {
        new innerBudget = budget - 1, delta = original - budget;
        server_print("PAWN-HLDS-SHORT: %d %d", innerBudget, delta);
    }
    server_print("PAWN-HLDS-SHORT: %d %d", budget, original);
}

public check_fixed_repeat(taskId) {
    static pulses;
    pulses++;
    server_print("PAWN-HLDS-REPEAT: %d %d", taskId, pulses);
}

stock check_local_strings() {
    new status[64], snapshot[64];
    server_print("PAWN-HLDS-STRING: empty %d", strlen(status));
    get_mapname(status, charsmax(status));
    copy(snapshot, charsmax(snapshot), status);
    copy(status, charsmax(status), "π!");
    server_print("PAWN-HLDS-STRING: previous %s %d; current %s %d", snapshot, strlen(snapshot), status, strlen(status));
}

stock check_compare_strings() {
    new label[] = "Queue", snapshot[] = "Queue", marker[] = "π";
    if (strcmp(snapshot, "Queue") == 0 && strcmp(label, "queue") != 0) {
        server_print("PAWN-HLDS-COMPARE-TEXT: exact");
    }
    if (strcmp(label, "Queued") < 0 && strcmp(marker, "z") > 0) {
        server_print("PAWN-HLDS-COMPARE-TEXT: ordered");
    }
}

stock check_concat_strings() {
    new label[64] = "π", path[64] = "π42", saved[64];
    add(path, charsmax(path), "/");
    add(path, charsmax(path), label);
    copy(saved, charsmax(saved), label);
    add(label, charsmax(label), saved);
    add(label, charsmax(label), "!");
    server_print("PAWN-HLDS-CONCAT-TEXT: %s %d", path, strlen(path));
    server_print("PAWN-HLDS-CONCAT-TEXT: %s %d", label, strlen(label));
}

stock make_badge(const input[], bool:loud, output[], limit) {
    copy(output, limit, input);
    if (loud) add(output, limit, "!");
}

stock check_string_helpers() {
    new label[64] = "π";
    new first[64], second[64], scratch[64];
    make_badge(label, true, first, charsmax(first));
    make_badge("lobby", false, second, charsmax(second));
    server_print("PAWN-HLDS-STRING-HELPERS: %s %s %s %d", first, second, label, strlen(label));
    make_badge(label, true, scratch, charsmax(scratch));
    copy(label, charsmax(label), scratch);
    make_badge("go", true, scratch, charsmax(scratch));
    make_badge(scratch, true, first, charsmax(first));
    server_print("PAWN-HLDS-STRING-HELPERS: %s %s", first, label);
}

stock check_string_slices() {
    new label[64] = "π:ready", prefix[64], rawByte[2], empty[1], tail[64];
    copy(prefix, 2, label);
    rawByte[0] = label[1];
    copy(tail, charsmax(tail), label[3]);
    copy(label, charsmax(label), tail);
    server_print("PAWN-HLDS-STRING-SLICES: %s %s %d", prefix, label, strlen(empty));
    server_print("PAWN-HLDS-STRING-SLICES: %d %d", rawByte[0], strlen(rawByte));
}

public plugin_init() {
    create_cvar("go_lab_demo_tuning_pawn", "7");
    create_cvar("go_lab_demo_bounds_pawn", "7");

    set_localinfo("go_lab_next_1", "de_dust2");
    set_localinfo("go_lab_next_2", "go_lab_does_not_exist");
    set_localinfo("go_lab_next_3", "de_inferno");
    set_localinfo("go_lab_wrap_1", "de_inferno");
    set_localinfo("go_lab_wrap_2", "de_dust2");
    set_localinfo("go_lab_wrap_3", "DE_DUST2");
    set_localinfo("go_lab_absent_1", "go_lab_does_not_exist");
    set_localinfo("go_lab_absent_2", "de_inferno");
    set_localinfo("go_lab_none_1", "de_dust2");
    set_localinfo("go_lab_none_2", "DE_DUST2");
    set_localinfo("go_lab_none_3", "go_lab_does_not_exist");
    create_cvar("go_lab_float_cell_test", "-2.75");
    check_concat_strings();
    check_string_slices();
    check_string_helpers();
    if (is_dedicated_server() && is_linux_server()) {
        server_print("PAWN-HLDS-GENERATED: init %d", clamp(40, 1, 16));
    } else {
        server_print("PAWN-HLDS-GENERATED: init %d", clamp(-4, 1, 16));
    }
    new text[] = "π!", byteIndex = strlen(text) - 2;
    server_print("PAWN-HLDS-STRING-BYTES: %d %d %d", text[0], text[byteIndex], text[2]);
    check_compare_strings();
    check_local_strings();
    new map[64];
    get_mapname(map, charsmax(map));
    server_print("PAWN-HLDS-TEXT: map %s", map);
    if (is_map_valid(map) && cvar_exists("mp_timelimit") && !is_map_valid("go_lab_never_a_map_25")) {
        server_print("PAWN-HLDS-GENERATED-STRINGS: %d", read_flags("ac"));
    } else {
        server_print("PAWN-HLDS-GENERATED-STRINGS: failed check");
    }
    new label[] = "de_Dust2";
    if (equal(label, "de_Dust2", 0) && equali(label, "DE_DUST", 7) && !equali(label, "DE_DUST", 0)) {
        server_print("PAWN-HLDS-GENERATED-MIXED: %d %d", contain(label, "dust"), containi(label, "dust"));
    } else {
        server_print("PAWN-HLDS-GENERATED-MIXED: failed check");
    }
    new mod[64], gravity[64], missing[64];
    get_modname(mod, charsmax(mod));
    new gravityLength = get_cvar_string("sv_gravity", gravity, charsmax(gravity));
    new written = get_localinfo("go_lab_missing_probe_39", missing, charsmax(missing));
    server_print("PAWN-HLDS-GENERATED-TEXT: server %s %s %d %d", mod, gravity, gravityLength, written);
    set_task_ex(0.25, "check_fixed_repeat", 201, _, _, SetTask_RepeatTimes, 3);
    check_short();
    check_inferred();
    check_parallel();
    check_iota();
    check_standard_for();
    check_array_values();
    check_array_literals();
    check_scratch();
    check_array_range();
    check_sizes();
    set_task(0.2, "check_one_shot", 101);
    set_task(0.35, "check_one_shot", 102);
    set_task(0.5, "check_one_shot", 103);
    create_cvar("go_lab_budget_control", "7");
    server_print("PAWN-HLDS-GETTERS: initial %d", get_playersnum(0));
    checkEvaluationOrder();
    server_print("PAWN-HLDS-LIFECYCLE: init");
    if (!g_ready) server_print("PAWN-HLDS-STATE: initial %d", g_joins);
    server_print("PAWN-HLDS-SMOKE init: %s %d%%", "format", -25);
    new count;
    server_print("PAWN-HLDS-LOCALS before: %d", count);
    count = 4;
    new snapshot = count;
    count = 8;
    server_print("PAWN-HLDS-LOCALS after: %d %d", snapshot, count);
    new computed = snapshot * count - 2;
    server_print("PAWN-HLDS-ARITH runtime: %d %d %d", computed, 5 - snapshot * 3, -count + 1);
    if (count < snapshot) {
        server_print("PAWN-HLDS-BRANCH unexpected");
    } else if (count > snapshot) {
        server_print("PAWN-HLDS-BRANCH result: greater");
    } else {
        server_print("PAWN-HLDS-BRANCH unexpected");
    }
    if (snapshot - count < 0) {
        server_print("PAWN-HLDS-BRANCH result: negative");
    } else {
        server_print("PAWN-HLDS-BRANCH unexpected");
    }
    if ((count > snapshot && !(snapshot == 0)) || false) {
        server_print("PAWN-HLDS-BRANCH result: compound");
    } else {
        server_print("PAWN-HLDS-BRANCH unexpected");
    }
    new bool:paused;
    new bool:ready = !paused && count > snapshot;
    if (ready) {
        server_print("PAWN-HLDS-BRANCH result: ready");
    }
    paused = true;
    ready = !paused && count > snapshot;
    if (!ready) {
        server_print("PAWN-HLDS-BRANCH result: paused");
    }
    {
        new free = count - snapshot;
        if (free > 0) {
            server_print("PAWN-HLDS-BRANCH result: initialized %d", free);
        } else {
            server_print("PAWN-HLDS-BRANCH unexpected");
        }
    }
    new sum;
    for (new i = 0; i < 6; i++) {
        if (i == 1) {
            continue;
        }
        if (i == 4) {
            break;
        }
        sum += i;
    }
    server_print("PAWN-HLDS-BRANCH result: range %d", sum);
    new updates = 3;
    updates += snapshot;
    updates *= 2;
    updates -= 1 + 2;
    updates++;
    updates--;
    updates += 1;
    if (updates > 0) {
        server_print("PAWN-HLDS-BRANCH result: updates %d", updates);
    }
    if ((!(count < snapshot) == (updates > 0 && !ready)) && ready != true && !ready == true && !true == false) {
        server_print("PAWN-HLDS-BRANCH result: flag equality");
    } else {
        server_print("PAWN-HLDS-BRANCH unexpected");
    }
    new mask = snapshot | count | 1;
    mask &= ~snapshot;
    mask ^= 3;
    server_print("PAWN-HLDS-BRANCH result: mask %d %d %d %d", mask, ~mask, mask & 6, 1 | (2 & 4));
    new shifted = snapshot;
    shifted <<= 3;
    shifted >>= 1;
    new negative = -snapshot;
    // Pawn shift counts >=32 are not portable. Express the expected Go
    // results for those cases directly instead of reusing its shift opcode.
    server_print("PAWN-HLDS-BRANCH result: shifts %d %d %d %d %d", shifted, negative >> 1, 0, -1, 0);
    new mode = 0;
    for (new step = 0; step < 4; step++) {
        if (step < 2) {
            mode++;
        } else if (step == 2) {
            continue;
        } else {
            mode += 10;
        }
        mode += 2;
    }
    new policyMode;
    if (ready) {
        policyMode = -2;
    } else if (!paused || (mode == 18 && !ready)) {
        policyMode = 7;
    } else {
        policyMode = -3;
    }
    new initCount = 0;
    initCount++;
    if (initCount == 1) {
        initCount += 8;
    } else {
        initCount = -1;
    }
    const bool:policy = true && (3 < 8) && !false;
    if (policy && !admits(snapshot, count, paused && !ready) && admits(snapshot, count, ready || snapshot < 0) && !admits(count, snapshot, false)) {
        server_print("PAWN-HLDS-BRANCH result: helper flags + policy; switch %d %d %d", mode, policyMode, initCount);
    }
    server_print("PAWN-HLDS-HELPER return: %d %d", available(32, 4), available(4, 6));
    register_plugin("Pawn Control", "1.0", "HLDS.run");
    set_task(2.0, "spawn_smoke_clients");
}
stock available(total, reserved) {
    new remaining = total - reserved;
    if (remaining < 0) {
        return 0;
    }
    return remaining;
}
public spawn_smoke_clients() {
    // Use the documented engine bot API, not an external network client.
    new first = engfunc(EngFunc_CreateFakeClient, "SmokeFakeA");
    new second = engfunc(EngFunc_CreateFakeClient, "SmokeFakeB");
    if (first < 1 || second < 1 || first == second ||
        !is_user_connected(first) || !is_user_connected(second) ||
        !is_user_bot(first) || !is_user_bot(second)) {
        server_print("HLDS-FAKE-SLOTS unavailable");
        return;
    }
    server_print("HLDS-FAKE-SLOTS: %d %d", first, second);
}
public plugin_precache() {
    new model = precache_model("models/go_lab_before.mdl");
    new sound = precache_sound("go_lab_before.wav");
    server_print("PAWN-HLDS-ASSETS: before %d %d", model, sound);
    server_print("PAWN-HLDS-LIFECYCLE: precache");
}
public check_one_shot(id) {
    server_print("PAWN-HLDS-TASK: fired %d", id);
}
stock previewRotation(const scenario[]) {
    new map[64], options[3][64], key[32], matched = -1;
    new bool:eligible[3];
    get_mapname(map, charsmax(map));
    for (new i = 0; i < sizeof options; i++) {
        formatex(key, charsmax(key), "go_lab_%s_%d", scenario, i + 1);
        new n = get_localinfo(key, options[i], charsmax(options[]));
        if (equali(map, options[i])) {
            if (matched < 0) matched = i;
        } else {
            eligible[i] = n > 0 && n < charsmax(options[]) && is_map_valid(options[i]) != 0;
        }
    }
    for (new j = 1; j <= sizeof options; j++) {
        new i = (matched + j) % sizeof options;
        if (eligible[i]) {
            server_print("PAWN-HLDS-ROTATION-%s: %s would go to %s", scenario, map, options[i]);
            return;
        }
    }
    server_print("PAWN-HLDS-ROTATION-%s: %s has no valid alternative", scenario, map);
}

public OnAutoConfigsBuffered() {
    server_print("PAWN-HLDS-CONFIG: commands buffered");
}

public OnConfigsExecuted() {
    server_print("PAWN-HLDS-CONFIG: settings ready");
    server_print("PAWN-HLDS-CONFIG: gravity %f", get_cvar_float("sv_gravity"));
}

public plugin_cfg() {
    server_print("PAWN-HLDS-CONFIG: plugin cfg");
    new count = 100;
    server_print("PAWN-HLDS-INVERSE-TRIG: %f %f %f %f", floatatan(1.0, degrees), floatacos(0.5, degrees),
        floatasin(-0.5, grades), floatatan2(1.0, -1.0, degrees));

    new Float:direction[3] = {0.0, 1.0, 0.0};
    new Float:basisAngles[3], Float:basisOutput[3];
    vector_to_angle(direction, basisAngles);
    angle_vector(basisAngles, ANGLEVECTOR_FORWARD, basisOutput);
    new Float:forwardY = basisOutput[1];
    angle_vector(basisAngles, ANGLEVECTOR_RIGHT, basisOutput);
    new Float:rightX = basisOutput[0];
    angle_vector(basisAngles, ANGLEVECTOR_UP, basisOutput);
    server_print("PAWN-HLDS-VECTOR-BASIS: %f %f %f %f", basisAngles[1], forwardY, rightX, basisOutput[2]);

    new Float:ax[3] = {3.0, 0.0, 0.0};
    new Float:by[3] = {0.0, 4.0, 0.0};
    new Float:assembled[3];
    assembled[0] = ax[0];
    assembled[1] = by[1];
    server_print("PAWN-HLDS-VECTOR-LENGTHS: %f %f %f %f", vector_length(assembled),
        vector_distance(ax, by), get_distance_f(assembled, assembled), assembled[1]);

    new Float:amount = float(count);
    server_print("PAWN-HLDS-EXTENDED-FLOAT: %f %f %f %f %f", amount, floatlog(amount, 10.0),
        floatsinh(0.5, radian), floatcosh(0.5, radian), floattanh(90.0, degrees));

    new consumed = -1;
    new slot = strtol(" 0x10tail", consumed, 0);
    server_print("PAWN-HLDS-NUMERIC-PREFIX: integer %d at %d", slot, consumed);
    new Float:parsed = strtof("-2.5ms", consumed);
    server_print("PAWN-HLDS-NUMERIC-PREFIX: float %f at %d", parsed, consumed);
    new parsedZero = strtol("0", consumed, 10);
    server_print("PAWN-HLDS-NUMERIC-PREFIX: zero %d at %d", parsedZero, consumed);
    new unparsed = strtol("oops", consumed, 10);
    server_print("PAWN-HLDS-NUMERIC-PREFIX: invalid %d at %d", unparsed, consumed);

    new inspectionText[] = {207, 128, ':', 'r', 'e', 'a', 'd', 'y', 0};
    new byteMask = isdigit('7') && isalpha('A') && is_char_lower('z') && isspace(' ') && is_char_upper('A') && isalnum('z');
    if (isalpha(0xCF)) byteMask = -1;
    server_print("PAWN-HLDS-BYTE-CLASSES: %d %d", byteMask, is_char_mb(0xCF));
    server_print("PAWN-HLDS-TEXT-INSPECT: text: %d %d %d %d", strlen(inspectionText), get_char_bytes(inspectionText),
        strfind(inspectionText, "ready", false, 0), strfind(inspectionText, "ready", false, 4));
    new order = strcmp("alpha", "beta", false) < 0 ? -1 : 0;
    server_print("PAWN-HLDS-TEXT-INSPECT: parses: %d %d %d %f", order,
        strncmp("ReadyNow", "ready", 5, true), str_to_num("-12"), str_to_float("-2.5"));

    new bounds = get_cvar_pointer("go_lab_demo_bounds_pawn");
    new Float:limit;
    set_pcvar_bounds(bounds, CvarBound_Upper, true, 12.5);
    set_pcvar_bounds(bounds, CvarBound_Lower, true, 2.5);
    if (get_pcvar_bounds(bounds, CvarBound_Lower, limit)) {
        server_print("PAWN-HLDS-CVAR-BOUNDS: lower bound: %f", limit);
    }
    set_pcvar_bounds(bounds, CvarBound_Lower, false, 0.0);
    if (!get_pcvar_bounds(bounds, CvarBound_Lower, limit)) {
        server_print("PAWN-HLDS-CVAR-BOUNDS: lower bound: absent");
    }
    if (get_pcvar_bounds(bounds, CvarBound_Upper, limit)) {
        server_print("PAWN-HLDS-CVAR-BOUNDS: upper bound: %f", limit);
    }

    new tuning = get_cvar_pointer("go_lab_demo_tuning_pawn");
    new tuningText[64];
    if (tuning) {
        if (set_pcvar_num(tuning, -8)) {
            server_print("PAWN-HLDS-CVAR-VALUE: int: %d", get_pcvar_num(tuning));
        }
        if (set_pcvar_bool(tuning, true)) {
            get_pcvar_string(tuning, tuningText, charsmax(tuningText));
            server_print("PAWN-HLDS-CVAR-VALUE: bool string: %s", tuningText);
        }
        if (set_pcvar_float(tuning, 2.5)) {
            server_print("PAWN-HLDS-CVAR-VALUE: float: %f", get_pcvar_float(tuning));
        }
        if (set_pcvar_string(tuning, "demo-mode")) {
            get_pcvar_string(tuning, tuningText, charsmax(tuningText));
            server_print("PAWN-HLDS-CVAR-VALUE: text: %s", tuningText);
        }
    }

    new cv = get_cvar_pointer("go_lab_budget");
    if (cv) {
        server_print("PAWN-HLDS-CVAR-HANDLE: %d %f %d %d", get_pcvar_num(cv), get_pcvar_float(cv), get_pcvar_bool(cv), get_pcvar_flags(cv));
    }
    if (!get_cvar_pointer("go_lab_never_registered_4f19")) {
        server_print("PAWN-HLDS-CVAR-UNKNOWN: not found");
    }

    new Float:vertical = floatsin(90.0, degrees);
    new Float:horizontal = floatcos(200.0, grades);
    new Float:slope = floattan(45.0, degrees);
    new floorValue = floatround(-1.25, floatround_floor);
    new truncated = floatround(-1.25, floatround_tozero);
    server_print("PAWN-HLDS-FLOAT-MODES: %f %f %f %d %d", vertical, horizontal, slope, floorValue, truncated);

    new Float:offsetX = -3.0, Float:offsetY = 4.0;
    new Float:xSquared = floatmul(offsetX, offsetX), Float:ySquared = floatpower(offsetY, 2.0);
    new Float:distance = floatsqroot(floatadd(xSquared, ySquared));
    new Float:halfOffset = floatdiv(distance, 2.0), Float:magnitude = floatabs(offsetX), Float:fraction = floatfract(-2.25);
    new comparison = floatcmp(halfOffset, magnitude);
    server_print("PAWN-HLDS-FLOAT-MATH: %f %f %f %f %d", distance, halfOffset, magnitude, fraction, comparison);

    new flagLetters[64], highBits[64], numText[64], version[64];
    get_flags(read_flags("zca"), flagLetters, charsmax(flagLetters));
    get_flags(1 << 29, highBits, charsmax(highBits));
    num_to_str(-2147483648, numText, charsmax(numText));
    get_amxx_verstring(version, charsmax(version));
    server_print("PAWN-HLDS-FORMATTED-TEXT: %s %d %s %s", flagLetters, strlen(highBits), numText, version);
    previewRotation("next");
    previewRotation("wrap");
    previewRotation("absent");
    previewRotation("none");
    new ping = -7, loss = -9;
    new ok = get_user_ping(0, ping, loss);
    server_print("PAWN-HLDS-NETWORK-MISSING: %d %d %d", ok, ping, loss);
    new Float:left = floatstr("-1.25"), Float:right = floatstr("2.5"), Float:zero;
    new Float:initial = left;
    left = floatadd(left, right);
    server_print("PAWN-HLDS-FLOAT-CELLS: %f %f %f %f %f", initial, left, floatsub(initial, right), zero, get_cvar_float("go_lab_float_cell_test"));
    new msgid = get_user_msgid("TextMsg"), missingId = get_user_msgid("GoLabMissing");
    new messageName[64], invalidName[64], zeroName[64];
    get_user_msgname(msgid, messageName, charsmax(messageName));
    get_user_msgname(-1, invalidName, charsmax(invalidName));
    get_user_msgname(0, zeroName, charsmax(zeroName));
    server_print("PAWN-HLDS-CAPABILITY: %d %s %d %d %d %d", msgid, messageName,
        missingId, strlen(invalidName), is_module_loaded("fakemeta"), is_plugin_loaded("pawn_control.amxx", true));
    server_print("PAWN-HLDS-CAPABILITY-ZERO: %s", zeroName);
    server_print("PAWN-HLDS-CAPABILITY-MISSING: %d %d",
        is_module_loaded("missing_go_lab"), is_plugin_loaded("missing_go_lab", false));
    server_print("PAWN-HLDS-GENERATED: cfg %d", clamp(-4, 1, 16));
    remove_task(102);
    server_print("PAWN-HLDS-CONVAR: cfg %d", get_cvar_num("go_lab_budget_control"));
    server_print("PAWN-HLDS-LIFECYCLE: cfg");
    g_ready = true;
}
public plugin_end() {
    server_print("PAWN-HLDS-LIFECYCLE: end");
    server_print("PAWN-HLDS-STATE: final %d", g_joins);
}
public client_putinserver(id) {
    new position[3];
    if (get_user_origin(id, position, Origin_Client)) {
        server_print("PAWN-HLDS-ORIGIN: %d %d %d %d", id, position[0], position[1], position[2]);
    }
    new roster[MAX_PLAYERS], rosterCount;
    roster[MAX_PLAYERS - 1] = -9;
    new rosterStatus = get_players(roster, rosterCount, "", "");
    server_print("PAWN-HLDS-ROSTER: %d %d %d %d %d", id, rosterStatus, rosterCount, roster[0], roster[MAX_PLAYERS - 1]);

    new ping = -7, loss = -9;
    if (get_user_ping(id, ping, loss)) {
        server_print("PAWN-HLDS-NETWORK-FOUND: %d %d %d", id, ping, loss);
    }
    new flags = is_user_bot(id) | (is_user_hltv(id) << 1) | (is_user_alive(id) << 2)
        | (is_user_connecting(id) << 3) | (is_user_authorized(id) << 4);
    server_print("PAWN-HLDS-PLAYER-SCALARS: %d %d %d %d %d %d %d",
        id, get_user_userid(id), get_user_health(id), get_user_armor(id),
        get_user_frags(id), get_user_deaths(id), flags);
    new infoName[64];
    get_user_info(id, "name", infoName, charsmax(infoName));
    server_print("PAWN-HLDS-GENERATED-TEXT: player %d %s", id, infoName);
    new name[64], map[64];
    get_user_name(id, name, charsmax(name));
    get_mapname(map, charsmax(map));
    server_print("PAWN-HLDS-TEXT: %d %s %s", id, name, map);
    set_cvar_num("go_lab_budget", 10 + id);
    set_cvar_num("go_lab_budget_control", 10 + id);
    server_print("PAWN-HLDS-CONVAR: join %d %d", id, get_cvar_num("go_lab_budget_control"));
    new connected;
    new capacity = get_maxplayers();
    g_scans++;
    for (new slot = 1; slot <= capacity; slot++) {
        if (is_user_connected(slot)) connected++;
    }
    server_print("PAWN-HLDS-SCAN: %d %d %d", id, connected, g_scans);
    if (!g_active[id] && is_user_connected(id)) {
        g_active[id] = true;
        server_print("PAWN-HLDS-SESSIONS: active %d", id);
    }
    if (is_user_connected(id) && !is_user_connected(0)) server_print("PAWN-HLDS-GETTERS: join %d %d", id, get_playersnum(0));
    g_visits[id]++;
    server_print("PAWN-HLDS-ARRAY: joined %d %d", id, g_visits[id]);
    server_print("PAWN-HLDS-JOIN slot: %d", id);
    if (g_ready) {
        g_joins++;
        server_print("PAWN-HLDS-STATE: joins %d", g_joins);
    }
    client_print(id, print_chat, "Welcome to the server!");
}
public client_disconnected(id, bool:drop, message[], maxlen) {
    if (g_active[id]) {
        g_active[id] = false;
        if (!g_active[id]) server_print("PAWN-HLDS-SESSIONS: cleared %d", id);
    }
    g_visits[id] = 0;
    server_print("PAWN-HLDS-ARRAY: cleared %d %d", id, g_visits[id]);
    server_print("PAWN-HLDS-DEPARTURE: slot %d", id);
}
public client_authorized(id, const authid[]) {
    if (equal(authid, "BOT")) {
        server_print("PAWN-HLDS-STRING-FORWARDS: bot %d %d", id, strlen(authid));
    } else {
        server_print("PAWN-HLDS-STRING-FORWARDS: authorized %d %d", id, strlen(authid));
    }
}
public client_remove(id, bool:drop, const message[]) {
    if (drop) {
        server_print("PAWN-HLDS-STRING-FORWARDS: dropped %d %d", id, strlen(message));
    } else {
        server_print("PAWN-HLDS-STRING-FORWARDS: removed %d %d", id, strlen(message));
    }
}
stock bool:admits(queued, limit, bool:paused) {
    return !paused && queued < limit;
}

PAWN
# AMXX calls through Metamod's engine table; Fakemeta forwards need not see
# native-to-engine calls. Bracket the Go plugin with unique Pawn cache entries,
# then query the Go names after the second marker. A duplicate keeps its index.
cat > "$root/pawn_assets_after.sma" <<'PAWN_ASSETS'
#include <amxmodx>

public plugin_precache() {
    new modelAfter = precache_model("models/go_lab_after.mdl");
    new soundAfter = precache_sound("go_lab_after.wav");
    new goModel = precache_model("models/go_lab_fixture.mdl");
    new goSound = precache_sound("go_lab_fixture.wav");
    server_print("PAWN-HLDS-ASSETS: after %d %d %d %d", modelAfter, soundAfter, goModel, goSound);
}
PAWN_ASSETS
cd "$mod/addons/amxmodx/scripting"
LD_LIBRARY_PATH="$PWD:$server" ./amxxpc "$root/pawn_control.sma" -i"$PWD/include" -d0 -o"$plugins/pawn_control"
LD_LIBRARY_PATH="$PWD:$server" ./amxxpc "$root/pawn_assets_after.sma" -i"$PWD/include" -d0 -o"$plugins/pawn_assets_after"

cd "$server"
export LD_LIBRARY_PATH="$server:$steam32"
export LC_ALL=C
{
  sleep 12
  for probe in 1 2 3 4 5; do
    printf 'version\nmeta list\namxx plugins\n' || break
    if [[ $probe == 2 ]]; then
      printf 'changelevel de_dust2\n' || break
    fi
    sleep 4
  done
  printf 'quit\n' || true
} | timeout --kill-after=8s 55 script -qefc \
    './hlds_linux -game cstrike -console -nomaster -insecure +ip 127.0.0.1 -port 27035 -sport 27036 +sv_lan 1 +maxplayers 4 +map de_dust2' /dev/null \
    > "$root/hlds.log" 2>&1 || true
tail -200 "$root/hlds.log"

# Fail on missing evidence rather than treating a zero process exit as a pass.
for tag in GO-HLDS-SMOKE PAWN-HLDS-SMOKE; do
  grep -F "$tag init: format -25%" "$root/hlds.log"
  test "$(grep -Fc "$tag init: format -25%" "$root/hlds.log")" -ge 2
done
for tag in GO-HLDS-LOCALS PAWN-HLDS-LOCALS; do
  for line in "before: 0" "after: 4 8"; do
    grep -F "$tag $line" "$root/hlds.log"
    test "$(grep -Fc "$tag $line" "$root/hlds.log")" -ge 2
  done
done
for tag in GO-HLDS-ARITH PAWN-HLDS-ARITH; do
  grep -F "$tag runtime: 30 -7 -7" "$root/hlds.log"
  test "$(grep -Fc "$tag runtime: 30 -7 -7" "$root/hlds.log")" -ge 2
done
for tag in GO-HLDS-BRANCH PAWN-HLDS-BRANCH; do
  for line in "result: greater" "result: negative" "result: compound" "result: ready" "result: paused" "result: initialized 4" "result: range 5" "result: updates 12" "result: flag equality" "result: mask 10 -11 2 1" "result: shifts 16 -2 0 -1 0" "result: helper flags + policy; switch 18 7 9"; do
    grep -F "$tag $line" "$root/hlds.log"
    test "$(grep -Fc "$tag $line" "$root/hlds.log")" -ge 2
  done
  if grep -F "$tag unexpected" "$root/hlds.log"; then exit 1; fi
done
# Require both generated and control callbacks for each of the two allocated
# fake player slots on each map. This does not assert chat delivery.
node --input-type=module - "$root/hlds.log" <<'JS'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = (await readFile(process.argv[2], 'utf8')).split(/\r?\n/);
let go = [];
let pawn = [];
let maps = 0;
for (const line of rows) {
  const match = line.match(/^(GO|PAWN)-HLDS-JOIN slot: (\d+)\s*$/);
  if (match) (match[1] === 'GO' ? go : pawn).push(Number(match[2]));
  const slots = line.match(/^HLDS-FAKE-SLOTS: (\d+) (\d+)\s*$/);
  if (!slots) continue;
  const expected = slots.slice(1).map(Number);
  assert.notEqual(expected[0], expected[1]);
  assert.deepEqual(go, expected, 'Go receives both actual fake client slots in creation order');
  assert.deepEqual(pawn, expected, 'Pawn control receives the same slots');
  maps++;
  go = [];
  pawn = [];
}
assert.equal(maps, 2, 'two fake client joins on each map');
assert.deepEqual([go, pawn], [[], []], 'no unmatched join callbacks at the end of the run');
console.log('PASS: AMXX dispatched both callbacks with both real fake-client slot IDs on each map; network chat delivery not tested.');
JS
for tag in GO-HLDS-HELPER PAWN-HLDS-HELPER; do
  grep -F "$tag return: 28 0" "$root/hlds.log"
  test "$(grep -Fc "$tag return: 28 0" "$root/hlds.log")" -ge 2
done
node --input-type=module - "$root/hlds.log" <<'LIFECYCLE_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const phases = tag => [...rows.matchAll(new RegExp(`^${tag}-HLDS-LIFECYCLE: (precache|init|cfg|end)\\s*$`, 'gm'))].map(m => m[1]);
const go = phases('GO');
const control = phases('PAWN');
const beforeQuit = ['precache', 'init', 'cfg', 'end', 'precache', 'init', 'cfg'];
assert.deepEqual(go, control, 'generated and Pawn lifecycle are identical');
assert.deepEqual(go.slice(0, 7), beforeQuit, 'map transition ends the first map before precaching again');
assert.ok(go.length === 7 || go.length === 8 && go[7] === 'end', 'only an optional final quit event can follow');
console.log('PASS: Go and Pawn lifecycle match across two maps: ' + go.join(' '));
LIFECYCLE_CHECK
test "$(grep -Fc 'GO-HLDS-ASSETS: init' "$root/hlds.log")" -eq 2
node --input-type=module - "$root/hlds.log" <<'ASSETS_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const log = await readFile(process.argv[2], 'utf8');
const before = [...log.matchAll(/^PAWN-HLDS-ASSETS: before (\d+) (\d+)\r?$/gm)];
const after = [...log.matchAll(/^PAWN-HLDS-ASSETS: after (\d+) (\d+) (\d+) (\d+)\r?$/gm)];
assert.equal(before.length, 2, 'two first-cache markers');
assert.equal(after.length, 2, 'two second-cache markers');
for (let map = 0; map < 2; map++) {
  const [, model, sound] = before[map].map(Number);
  assert.ok(model > 0 && sound > 0, 'real engine resource indices');
  assert.ok(before[map].index < after[map].index, 'markers bracket Go precache');
  assert.deepEqual(after[map].slice(1).map(Number), [model + 2, sound + 2, model + 1, sound + 1],
    'Go inserted both resources before Pawn queried their existing indices');
}
console.log('PASS: both Go precache natives reached the engine on both maps.');
ASSETS_CHECK
node --input-type=module - "$root/hlds.log" <<'STATE_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => [...rows.matchAll(new RegExp(`^${tag}-HLDS-STATE: ((?:initial|joins|final) [0-9]+)\\s*$`, 'gm'))].map(m => m[1]);
const go = steps('GO');
assert.deepEqual(go, steps('PAWN'), 'Go and Pawn keep the same plugin state');
assert.deepEqual(go, ['initial 10', 'joins 11', 'joins 12', 'final 12', 'initial 10', 'joins 11', 'joins 12', 'final 12']);
console.log('PASS: Go package state follows callbacks and resets on the next map.');
STATE_CHECK
node --input-type=module - "$root/hlds.log" <<'ORDER_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-ORDER: ')).map(line => line.split(': ')[1]);
const map = ['0 12 2', 'comparison', 'final 4'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go evaluates helper calls in lexical order across two maps.');
ORDER_CHECK
node --input-type=module - "$root/hlds.log" <<'DIVISION_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = [...rows.matchAll(/^GO-HLDS-DIVIDE: (-?\d+ -?\d+)\r?$/gm)].map(m => m[1]);
const map = ['-2 -1', '-2 1', '2 -1', '-2147483648 0', '-715827882 -2', '0 2147483647'];
assert.deepEqual(steps, [...map, ...map]);
console.log('PASS: ReHLDS matches signed Go quotient and remainder on both maps.');
DIVISION_CHECK
node --input-type=module - "$root/hlds.log" <<'DEPARTURE_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const groups = [...rows.matchAll(/^HLDS-FAKE-SLOTS: (\d+) (\d+)\r?$/gm)];
assert.equal(groups.length, 2, 'two cohorts of fake clients joined');
const lifecycle = [...rows.matchAll(/^GO-HLDS-LIFECYCLE: precache\r?$/gm)];
assert.equal(lifecycle.length, 2, 'two maps began');
for (const [map, group] of groups.entries()) {
  const end = lifecycle[map + 1]?.index ?? rows.length;
  const span = rows.slice(group.index, end);
  const departing = tag => [...span.matchAll(new RegExp(`^${tag}-HLDS-DEPARTURE: slot (\\d+)\\r?$`, 'gm'))].map(m => Number(m[1]));
  const go = departing('GO');
  assert.deepEqual(go, departing('PAWN'), 'Go and Pawn receive the same departure order');
  assert.deepEqual(go.toSorted((a, b) => a - b), group.slice(1).map(Number).sort((a, b) => a - b), 'both engine-created slots depart exactly once');
}
console.log('PASS: Go and Pawn receive the same client_disconnected slots on map change and shutdown.');
DEPARTURE_CHECK
node --input-type=module - "$root/hlds.log" <<'ARRAY_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-ARRAY: ')).map(line => line.split(': ')[1]);
const go = steps('GO');
assert.deepEqual(go, steps('PAWN'));
assert.equal(go.filter(line => /^joined [12] 1$/.test(line)).length, 4);
assert.equal(go.filter(line => /^cleared [12] 0$/.test(line)).length, 4);
assert.equal(go.length, 8);
console.log('PASS: Go and Pawn use and clear independent per-slot array entries.');
ARRAY_CHECK
node --input-type=module - "$root/hlds.log" <<'GETTERS_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-GETTERS: ')).map(line => line.split(': ')[1]);
const map = ['initial 0', 'join 1 1', 'join 2 2'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: AMXX native results and slot checks match Pawn on both maps.');
GETTERS_CHECK
node --input-type=module - "$root/hlds.log" <<'SESSIONS_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-SESSIONS: ')).map(line => line.split(': ')[1]);
const go = steps('GO');
assert.deepEqual(go, steps('PAWN'));
assert.equal(go.length, 8);
assert.equal(go.filter(line => /^active [12]$/.test(line)).length, 4);
assert.equal(go.filter(line => /^cleared [12]$/.test(line)).length, 4);
console.log('PASS: Go and Pawn keep matching boolean session state per slot.');
SESSIONS_CHECK
node --input-type=module - "$root/hlds.log" <<'SCAN_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => new RegExp(`^${tag}-HLDS-SCAN: \\d`).test(line)).map(line => line.split(': ')[1]);
const map = ['1 1 1', '2 2 2'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go evaluates the runtime range bound once and scans the same player slots as Pawn.');
SCAN_CHECK
node --input-type=module - "$root/hlds.log" <<'CONVAR_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-CONVAR: ')).map(line => line.split(': ')[1]);
const go = steps('GO');
assert.deepEqual(go, ['cfg 7', 'join 1 11', 'join 2 12', 'cfg 12', 'join 1 11', 'join 2 12']);
assert.deepEqual(go, steps('PAWN'));
console.log('PASS: Go and Pawn read the same live ConVar values and retain them across map changes.');
CONVAR_CHECK
node --input-type=module - "$root/hlds.log" <<'DYNAMIC_SHIFT_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = rows.split(/\r?\n/).filter(line => line.startsWith('GO-HLDS-DYNAMIC-SHIFT: ')).map(line => line.split(': ')[1]);
const map = ['40 -1', '0 -1', '7 0'];
assert.deepEqual(steps, [...map, ...map]);
console.log('PASS: ReHLDS matches Go variable shift counts at and beyond the cell width.');
DYNAMIC_SHIFT_CHECK
node --input-type=module - "$root/hlds.log" <<'TASK_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-TASK: ')).map(line => line.split(': ')[1]);
const map = ['fired 101', 'fired 103'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: AMXX schedules and cancels the same one-shot tasks for Go and Pawn on both maps.');
TASK_CHECK
node --input-type=module - "$root/hlds.log" <<'SCRATCH_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-SCRATCH: ')).map(line => line.split(': ')[1]);
const map = ['before 0 0', 'after 0 10', 'before 1 0', 'after 1 11', 'before 2 0', 'after 2 12'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go and Pawn zero stack-local arrays on every loop iteration across both maps.');
SCRATCH_CHECK
node --input-type=module - "$root/hlds.log" <<'SIZES_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-SIZES: ')).map(line => line.split(': ')[1]);
assert.deepEqual(steps('GO'), ['2 3 3 5', '2 3 3 5']);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go fixed array sizes and UTF-8 byte lengths match Pawn on both maps.');
SIZES_CHECK
node --input-type=module - "$root/hlds.log" <<'ARRAY_RANGE_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-ARRAY-RANGE: ')).map(line => line.split(': ')[1]);
assert.deepEqual(steps('GO'), ['0 4 4', '2 9 99', '0 4 4', '2 9 99']);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go two-value array range snapshots the original values on both maps.');
ARRAY_RANGE_CHECK
node --input-type=module - "$root/hlds.log" <<'ARRAY_LITERAL_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-LITERALS: ')).map(line => line.split(': ')[1]);
assert.deepEqual(steps('GO'), ['5 9 20 10 0', '5 9 20 10 0']);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go keyed array literals preserve holes and evaluate values in source order on both maps.');
ARRAY_LITERAL_CHECK
node --input-type=module - "$root/hlds.log" <<'ARRAY_VALUE_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-ARRAY-VALUES: ')).map(line => line.split(': ')[1]);
const map = ['same', '99 9', 'restored'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go fixed array assignments and equality match Pawn on both maps.');
ARRAY_VALUE_CHECK
node --input-type=module - "$root/hlds.log" <<'STANDARD_FOR_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-FOR: ')).map(line => line.split(': ')[1]);
assert.deepEqual(steps('GO'), ['8 0 64', '8 0 64']);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go for loops run their post statement on continue and finish 64 iterations on both maps.');
STANDARD_FOR_CHECK
node --input-type=module - "$root/hlds.log" <<'IOTA_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-IOTA: ')).map(line => line.split(': ')[1]);
assert.deepEqual(steps('GO'), ['100 102 1 2 4', '100 102 1 2 4']);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go iota task IDs and flags match Pawn on both maps.');
IOTA_CHECK
node --input-type=module - "$root/hlds.log" <<'PARALLEL_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-PARALLEL: ')).map(line => line.split(': ')[1]);
assert.deepEqual(steps('GO'), ['9 4', '13', '9 4', '13']);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go parallel scalar assignments match Pawn on both maps.');
PARALLEL_CHECK
node --input-type=module - "$root/hlds.log" <<'INFERRED_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-INFERRED: ')).map(line => line.split(': ')[1]);
assert.deepEqual(steps('GO'), ['5 4 5 0', '5 4 5 0']);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go inferred array sizes, keyed holes and values match Pawn on both maps.');
INFERRED_CHECK
node --input-type=module - "$root/hlds.log" <<'SHORT_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-SHORT: ')).map(line => line.split(': ')[1]);
assert.deepEqual(steps('GO'), ['8 3', '9 12', '8 3', '9 12']);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go multi-name short declarations match Pawn on both maps.');
SHORT_CHECK
node --input-type=module - "$root/hlds.log" <<'REPEAT_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-REPEAT: ')).map(line => line.split(': ')[1]);
const map = ['201 1', '201 2', '201 3'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: AMXX executes finite Go and Pawn timers exactly three times on both maps.');
REPEAT_CHECK
node --input-type=module - "$root/hlds.log" <<'RUNTIME_TEXT_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-TEXT: ')).map(line => line.split(': ')[1]);
const map = ['map de_dust2', '1 SmokeFakeA de_dust2', '2 SmokeFakeB de_dust2'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go and Pawn read identical map and fake-client names before and after reload.');
RUNTIME_TEXT_CHECK
node --input-type=module - "$root/hlds.log" <<'STRING_LOCAL_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-STRING: ')).map(line => line.split(': ')[1]);
const map = ['empty 0', 'previous de_dust2 8; current π! 3'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go and Pawn copy runtime text and keep UTF-8 byte lengths before and after reload.');
STRING_LOCAL_CHECK
node --input-type=module - "$root/hlds.log" <<'STRING_COMPARE_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-COMPARE-TEXT: ')).map(line => line.split(': ')[1]);
const map = ['exact', 'ordered'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go and Pawn compare local strings bytewise before and after reload.');
STRING_COMPARE_CHECK
node --input-type=module - "$root/hlds.log" <<'STRING_CONCAT_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-CONCAT-TEXT: ')).map(line => line.split(': ')[1]);
const map = ['π42/π 7', 'ππ! 5'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go and Pawn concatenate UTF-8 strings before and after reload.');
STRING_CONCAT_CHECK
node --input-type=module - "$root/hlds.log" <<'STRING_INDEX_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-STRING-BYTES: ')).map(line => line.split(': ')[1]);
const map = ['207 128 33'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go and Pawn read UTF-8 bytes by index before and after reload.');
STRING_INDEX_CHECK
node --input-type=module - "$root/hlds.log" <<'STRING_HELPERS_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-STRING-HELPERS: ')).map(line => line.split(': ')[1]);
const map = ['π! lobby π 2', 'go!! π!'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go and Pawn preserve helper string argument and result lifetimes before and after reload.');
STRING_HELPERS_CHECK
node --input-type=module - "$root/hlds.log" <<'GENERATED_API_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-GENERATED: ')).map(line => line.split(': ')[1]);
const map = ['init 16', 'cfg 1'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go and Pawn use the same native argument order, server flags and forward dispatch before and after reload.');
const stringSteps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-GENERATED-STRINGS: ')).map(line => line.split(': ')[1]);
assert.deepEqual(stringSteps('GO'), ['5', '5']);
assert.deepEqual(stringSteps('GO'), stringSteps('PAWN'));
console.log('PASS: Go and Pawn pass the same unpacked string inputs to map, ConVar and flag natives before and after reload.');
const mixedSteps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-GENERATED-MIXED: ')).map(line => line.split(': ')[1]);
assert.deepEqual(mixedSteps('GO'), ['-1 3', '-1 3']);
assert.deepEqual(mixedSteps('GO'), mixedSteps('PAWN'));
console.log('PASS: Go and Pawn match strings using two read-only string arguments and an explicit prefix length before and after reload.');
const textSteps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-GENERATED-TEXT: ')).map(line => line.split(': ')[1]);
const textResults = textSteps('GO');
assert.deepEqual(textResults, textSteps('PAWN'));
assert.equal(textResults.length, 6);
const configurations = textResults.filter(line => line.startsWith('server '));
assert.equal(configurations.length, 2);
for (const line of configurations) {
  const match = /^server cstrike ([0-9]+(?:\.[0-9]+)?) ([0-9]+) 0$/.exec(line);
  assert.ok(match, line);
  assert.equal(Number(match[2]), match[1].length);
}
assert.deepEqual(textResults.filter(line => line.startsWith('player ')).map(line => line.split(' ')[1]), ['1', '2', '1', '2']);
console.log('PASS: Go and Pawn read identical mod, cvar and info text; self-assignment preserves input keys through map reload.');
const forwardSteps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-STRING-FORWARDS: ')).map(line => line.split(': ')[1]);
const forwardText = forwardSteps('GO');
assert.deepEqual(forwardText, forwardSteps('PAWN'));
assert.deepEqual(forwardText.filter(line => line.startsWith('bot ') || line.startsWith('authorized '))
  .map(line => line.split(' ')[1]), ['1', '2', '1', '2']);
assert.ok(forwardText.some(line => /^(?:bot|authorized) [12] [1-9][0-9]*$/.test(line)), 'observed nonempty borrowed authorization text');
assert.ok(forwardText.some(line => /^(?:removed|dropped) [12] [0-9]+$/.test(line)), 'observed a real removal forward');
console.log('PASS: Go and Pawn receive identical borrowed authorization and removal payloads, with scalar slot and drop arguments.');
const capabilities = (tag, section) => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-CAPABILITY' + section + ': ')).map(line => line.split(': ')[1]);
const found = capabilities('GO', '');
assert.deepEqual(found, capabilities('PAWN', ''));
assert.equal(found.length, 2);
for (const line of found) assert.match(line, /^[1-9][0-9]* TextMsg 0 0 [0-9]+ [0-9]+$/);
assert.deepEqual(capabilities('GO', '-ZERO'), ['svc_bad', 'svc_bad']);
assert.deepEqual(capabilities('GO', '-ZERO'), capabilities('PAWN', '-ZERO'));
const missingLookups = capabilities('GO', '-MISSING');
assert.deepEqual(missingLookups, ['-1 -1', '-1 -1']);
assert.deepEqual(missingLookups, capabilities('PAWN', '-MISSING'));
console.log('PASS: Go and Pawn match message registry, module and plugin lookups including their different not-found results.');
const floatCells = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-FLOAT-CELLS: ')).map(line => line.split(': ')[1]);
const pawnFloatCells = floatCells('PAWN');
const goFloatCells = floatCells('GO');
assert.deepEqual(goFloatCells, pawnFloatCells);
assert.equal(goFloatCells.length, 2);
// Pin the x86 AMXX console representation, not an ideal decimal conversion.
// AddFloat in amxmodx/format.cpp truncates each fractional digit after repeated
// multiplication by 0.1. Exact quarters can therefore end in 999999.
assert.deepEqual(goFloatCells, Array(2).fill('-1.249999 1.249999 -3.749999 0.000000 -2.749999'));
console.log('PASS: Go and Pawn preserve typed Float cells across native calls, locals and console formatting.');
const network = (tag, mode) => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-NETWORK-' + mode + ': ')).map(line => line.split(': ')[1]);
assert.deepEqual(network('GO', 'MISSING'), ['0 -7 -9', '0 -7 -9']);
assert.deepEqual(network('GO', 'MISSING'), network('PAWN', 'MISSING'));
const networkFound = network('GO', 'FOUND');
assert.deepEqual(networkFound, network('PAWN', 'FOUND'));
assert.deepEqual(networkFound.map(row => row.split(' ')[0]), ['1', '2', '1', '2']);
for (const row of networkFound) assert.match(row, /^[12] [0-9]+ [0-9]+$/);
console.log('PASS: Go and Pawn pass local int output addresses and preserve them when the native returns false.');
const rotation = (tag, mode) => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-ROTATION-' + mode + ': ')).map(line => line.split(': ')[1]);
for (const mode of ['next', 'wrap', 'absent', 'none']) {
  const expected = mode === 'none' ? 'de_dust2 has no valid alternative' : 'de_dust2 would go to de_inferno';
  assert.deepEqual(rotation('GO', mode), [expected, expected]);
  assert.deepEqual(rotation('GO', mode), rotation('PAWN', mode));
}
console.log('PASS: Go and Pawn preview map rotation, including wrap, absent current and no eligible map.');
const formattedText = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-FORMATTED-TEXT: ')).map(line => line.split(': ')[1]);
const goText = formattedText('GO');
assert.equal(goText.length, 2);
assert.deepEqual(goText, formattedText('PAWN'));
for (const value of goText) assert.match(value, /^acz 0 -2147483648 1\.10\.0(?:[.-][^ ]+)?$/);
console.log('PASS: Go and Pawn agree on canonical flag letters, signed decimal and AMXX version strings.');
const roster = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-ROSTER: ')).map(line => line.split(': ')[1]);
assert.deepEqual(roster('GO'), ['1 1 1 1 -9', '2 1 2 1 -9', '1 1 1 1 -9', '2 1 2 1 -9']);
assert.deepEqual(roster('GO'), roster('PAWN'));
console.log('PASS: Go and Pawn populate the same fixed player roster and preserve the untouched tail.');
const playerOrigins = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-ORIGIN: ')).map(line => line.split(': ')[1]);
assert.deepEqual(playerOrigins('GO').map(line => line.split(' ')[0]), ['1', '2', '1', '2']);
assert(playerOrigins('GO').every(line => /^\d+ -?\d+ -?\d+ -?\d+$/.test(line)), 'three integer coordinates');
assert.deepEqual(playerOrigins('GO'), playerOrigins('PAWN'));
console.log('PASS: Go and Pawn read identical integer origins for each player slot.');
const byteClasses = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-BYTE-CLASSES: ')).map(line => line.split(': ')[1]);
assert.deepEqual(byteClasses('GO'), ['1 2', '1 2']);
assert.deepEqual(byteClasses('GO'), byteClasses('PAWN'));
console.log('PASS: Go and Pawn agree on ASCII classes and UTF-8 byte width.');
const offset = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-FLOAT-MATH: ')).map(line => line.split(': ')[1]);
assert.deepEqual(offset('GO'), offset('PAWN'));
assert.equal(offset('GO').length, 2);
for (const line of offset('GO')) {
  const values = line.split(' ').map(Number);
  assert.equal(values.length, 5);
  for (const [i, expected] of [5, 2.5, 3, 0.75].entries()) assert.ok(Math.abs(values[i] - expected) < 0.000002, line);
  assert.equal(values[4], -1);
}
console.log('PASS: Go and Pawn agree on native float math and comparison.');
const modes = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-FLOAT-MODES: ')).map(line => line.split(': ')[1]);
assert.deepEqual(modes('GO'), modes('PAWN'));
assert.equal(modes('GO').length, 2);
for (const line of modes('GO')) {
  const values = line.split(' ').map(Number);
  assert.equal(values.length, 5);
  for (const [i, expected] of [1, -1, 1].entries()) assert.ok(Math.abs(values[i] - expected) < 0.000002, line);
  assert.deepEqual(values.slice(3), [-2, -1]);
}
console.log('PASS: Go and Pawn agree on compile-time angle and rounding selectors.');
const handleProbe = (tag, mode) => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-CVAR-' + mode + ': ')).map(line => line.split(': ')[1]);
const valuesByHandle = handleProbe('GO', 'HANDLE');
assert.deepEqual(valuesByHandle, handleProbe('PAWN', 'HANDLE'));
assert.equal(valuesByHandle.length, 2);
for (const [index, expect] of [7, 12].entries()) {
  const values = valuesByHandle[index].split(' ').map(Number);
  assert.equal(values[0], expect);
  assert.ok(Math.abs(values[1] - expect) < 0.000002);
  assert.equal(values[2], 1);
  assert.ok(Number.isInteger(values[3]));
}
assert.deepEqual(handleProbe('GO', 'UNKNOWN'), ['not found', 'not found']);
assert.deepEqual(handleProbe('GO', 'UNKNOWN'), handleProbe('PAWN', 'UNKNOWN'));
console.log('PASS: Go and Pawn read live ConVar values through handles and handle absent names.');
const cvarRoundtrip = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-CVAR-VALUE: ')).map(line => line.split(': ').slice(1).join(': '));
const goRoundtrip = cvarRoundtrip('GO');
assert.deepEqual(goRoundtrip, cvarRoundtrip('PAWN'));
assert.equal(goRoundtrip.length, 8);
for (let i = 0; i < goRoundtrip.length; i += 4) {
  assert.deepEqual(goRoundtrip.slice(i, i + 2), ['int: -8', 'bool string: 1']);
  assert.match(goRoundtrip[i + 2], /^float: /);
  assert.ok(Math.abs(Number(goRoundtrip[i + 2].slice(7)) - 2.5) < 0.000002);
  assert.equal(goRoundtrip[i + 3], 'text: demo-mode');
}
console.log('PASS: Go and Pawn round-trip integer, bool, float and string ConVar values.');

const cvarBounds = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-CVAR-BOUNDS: ')).map(line => line.split(': ').slice(1).join(': '));
const goBounds = cvarBounds('GO');
assert.deepEqual(goBounds, cvarBounds('PAWN'));
assert.equal(goBounds.length, 6);
for (let i = 0; i < goBounds.length; i += 3) {
  assert.match(goBounds[i], /^lower bound: /);
  assert.ok(Math.abs(Number(goBounds[i].slice(13)) - 2.5) < 0.000002);
  assert.equal(goBounds[i + 1], 'lower bound: absent');
  assert.match(goBounds[i + 2], /^upper bound: /);
  assert.ok(Math.abs(Number(goBounds[i + 2].slice(13)) - 12.5) < 0.000002);
}
console.log('PASS: Go and Pawn agree on owned ConVar bounds and bound removal.');

{
  const textInspection = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-TEXT-INSPECT: ')).map(line => line.split(': ').slice(1).join(': '));
  const goText = textInspection('GO');
  assert.deepEqual(goText, textInspection('PAWN'));
  assert.equal(goText.length, 4);
  for (let i = 0; i < goText.length; i += 2) {
    assert.equal(goText[i], 'text: 8 2 3 -1');
    const match = goText[i + 1].match(/^parses: -1 0 -12 (.+)$/);
    assert.ok(match, goText[i + 1]);
    assert.ok(Math.abs(Number(match[1]) + 2.5) < 0.000002);
  }
  console.log('PASS: Go and Pawn agree on UTF-8 byte widths, text search, comparisons and numeric parsing.');
}

const numericPrefix = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-NUMERIC-PREFIX: ')).map(line => line.split(': ')[1]);
const goNumbers = numericPrefix('GO');
assert.deepEqual(goNumbers, numericPrefix('PAWN'));
assert.equal(goNumbers.length, 8);
for (let i = 0; i < goNumbers.length; i += 4) {
  assert.equal(goNumbers[i], 'integer 16 at 5');
  const match = goNumbers[i + 1].match(/^float (.+) at 4$/);
  assert.ok(match, goNumbers[i + 1]);
  assert.ok(Math.abs(Number(match[1]) + 2.5) < 0.000002);
  assert.deepEqual(goNumbers.slice(i + 2, i + 4), ['zero 0 at 1', 'invalid 0 at 0']);
}
console.log('PASS: Go and Pawn agree on numeric prefixes and consumed byte offsets.');

const extendedFloat = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-EXTENDED-FLOAT: ')).map(line => line.split(': ')[1]);
const goExtendedFloat = extendedFloat('GO');
assert.deepEqual(goExtendedFloat, extendedFloat('PAWN'));
assert.equal(goExtendedFloat.length, 2);
for (const line of goExtendedFloat) {
  const values = line.split(' ').map(Number);
  assert.equal(values.length, 5);
  for (const [i, expected] of [100, 2, Math.sinh(0.5), Math.cosh(0.5), Math.tanh(Math.PI / 2)].entries()) {
    assert.ok(Math.abs(values[i] - expected) < 0.000002, line);
  }
}
console.log('PASS: Go and Pawn agree on integer conversion, logarithms and hyperbolic functions.');

const inverseTrig = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-INVERSE-TRIG: ')).map(line => line.split(': ')[1]);
const goInverseTrig = inverseTrig('GO');
assert.deepEqual(goInverseTrig, inverseTrig('PAWN'));
assert.equal(goInverseTrig.length, 2);
for (const line of goInverseTrig) {
  const values = line.split(' ').map(Number);
  assert.equal(values.length, 4);
  for (const [i, expected] of [45, 60, -100/3, 135].entries()) {
    assert.ok(Math.abs(values[i] - expected) < 0.00005, line);
  }
}
console.log('PASS: Go and Pawn agree on inverse trigonometry, output units and atan2 quadrants.');

const configLifecycle = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-CONFIG: ')).map(line => line.split(': ')[1]);
const goConfigLifecycle = configLifecycle('GO');
assert.deepEqual(goConfigLifecycle, configLifecycle('PAWN'));
assert.equal(goConfigLifecycle.length, 8);
for (let i = 0; i < goConfigLifecycle.length; i += 4) {
  assert.deepEqual(goConfigLifecycle.slice(i, i + 3), ['plugin cfg', 'commands buffered', 'settings ready']);
  const gravity = goConfigLifecycle[i + 3].match(/^gravity (.+)$/);
  assert.ok(gravity && Number(gravity[1]) > 0, goConfigLifecycle[i + 3]);
}
console.log('PASS: Go and Pawn observe the same config buffering and execution phases on each map.');

const vectorLengths = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-VECTOR-LENGTHS: ')).map(line => line.split(': ')[1]);
const goVectorLengths = vectorLengths('GO');
assert.deepEqual(goVectorLengths, vectorLengths('PAWN'));
assert.equal(goVectorLengths.length, 2);
for (const line of goVectorLengths) {
  const values = line.split(' ').map(Number);
  assert.equal(values.length, 4);
  for (const [i, expected] of [5, 5, 0, 4].entries()) assert.ok(Math.abs(values[i] - expected) < 0.000002, line);
}
console.log('PASS: Go and Pawn pass the same three-cell float vectors to distance natives.');

const vectorBasis = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-VECTOR-BASIS: ')).map(line => line.split(': ')[1]);
const goVectorBasis = vectorBasis('GO');
assert.deepEqual(goVectorBasis, vectorBasis('PAWN'));
assert.equal(goVectorBasis.length, 2);
for (const line of goVectorBasis) {
  const values = line.split(' ').map(Number);
  assert.equal(values.length, 4);
  for (const [i, expected] of [90, 1, 1, 1].entries()) assert.ok(Math.abs(values[i] - expected) < 0.000002, line);
}
console.log('PASS: Go and Pawn agree on angle conversion and all three output vector modes.');








GENERATED_API_CHECK
node --input-type=module - "$root/hlds.log" <<'STRING_SLICES_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-STRING-SLICES: ')).map(line => line.split(': ')[1]);
const map = ['π ready 0', '128 1'];
assert.deepEqual(steps('GO'), [...map, ...map]);
assert.deepEqual(steps('GO'), steps('PAWN'));
console.log('PASS: Go and Pawn slice strings at byte offsets without mutating earlier results before and after reload.');
STRING_SLICES_CHECK
node --input-type=module - "$root/hlds.log" <<'GENERATED_PLAYER_CHECK'
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const rows = await readFile(process.argv[2], 'utf8');
const steps = tag => rows.split(/\r?\n/).filter(line => line.startsWith(tag + '-HLDS-PLAYER-SCALARS: ')).map(line => line.split(': ')[1]);
const go = steps('GO');
assert.deepEqual(go.map(line => line.split(' ')[0]), ['1', '2', '1', '2']);
assert.ok(go.every(line => /^-?\d+(?: -?\d+){6}$/.test(line)));
assert.deepEqual(go, steps('PAWN'));
console.log('PASS: all ten generated player getters match Pawn on two fake client slots before and after reload.');
GENERATED_PLAYER_CHECK
# This AMXX console table prints at most 11 filename characters.
grep -E 'Go Welcome[[:space:]].*[[:space:]]go_welcome\.[[:space:]]+running([[:space:]]|$)' "$root/hlds.log"
grep -E 'Pawn Control[[:space:]].*[[:space:]]pawn_contro[[:space:]]+running([[:space:]]|$)' "$root/hlds.log"
if grep -Fi 'FATAL ERROR (shutting down)' "$root/hlds.log"; then exit 1; fi
echo 'PASS: both plugins initialized before and after a map change and printed their exact formatted messages, and were reported running by AMX Mod X. No external game clients were connected.'
