#!/usr/bin/env bash
# Build the first-party AMXX compiler for the Playground, not the GoldSrc runtime.
set -euo pipefail
export LC_ALL=C
cd "$(dirname "$0")/.."
sdk=sdk/amxx/1.10.0.5490/upstream
revision=edfa842d75d261bce362d40642a8c9731f75529e
out="$(pwd)/public/playground-runtime/amxx-1.10.0.5490"
[[ "$(git -C "$sdk" rev-parse HEAD)" == "$revision" ]]
[[ -z "$(git -C "$sdk" diff --name-only HEAD -- compiler public third_party/zlib plugins/include)" ]]
emcc --version | head -1 | grep -Eq '(^| )4\.0\.10([ .(]|$)'
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out" "$tmp/include"
export SOURCE_DATE_EPOCH
SOURCE_DATE_EPOCH="$(git -C "$sdk" show -s --format=%ct HEAD)"
cat > "$tmp/include/amxmodx_version_auto.h" <<'HEADER'
#define AMXX_VERSION_STRING "1.10.0.5490 (WASM port)"
#define AMXX_BUILD_UNIQUEID "5490:edfa842"
HEADER
# The upstream browser branch calls void Compile32 through an int function
# pointer. On wasm32 the signature mismatch traps. Call the real pc_compile
# entry directly, and don't package an intermediate after a compilation error.
python3 - "$sdk/compiler/amxxpc/amxxpc.cpp" "$tmp/launcher.cpp" <<'PY'
from pathlib import Path
import sys
s = Path(sys.argv[1]).read_text()
for old, new in [
    ('extern "C" void Compile32(int argc, char **argv);',
     'extern "C" int pc_compile(int argc, char **argv);'),
    ('COMPILER sc32 = (COMPILER)Compile32;', 'COMPILER sc32 = pc_compile;'),
    ('\tsc32(argc, argv);', '\tif (sc32(argc, argv) >= 2) return EXIT_FAILURE;'),
]:
    if s.count(old) != 1:
        raise SystemExit('Pinned launcher changed: ' + old)
    s = s.replace(old, new)
Path(sys.argv[2]).write_text(s)
PY
common=(-O2 -DNDEBUG -DLINUX -D__linux__ -D_GNU_SOURCE -DNO_MAIN -DPAWNC_DLL -DHAVE_STDINT_H -DHAVE_SAFESTR -DAMX_ANSIONLY -DEMSCRIPTEN)
core=(sc1.c sc2.c sc3.c sc4.c sc5.c sc6.c sc7.c scvars.c scmemfil.c scstate.c sclist.c sci18n.c libpawnc.c prefix.c memfile.c sp_symhash.c)
zlib=(adler32.c compress.c crc32.c deflate.c infback.c inffast.c inflate.c inftrees.c trees.c uncompr.c zutil.c)
objects=()
for f in "${core[@]}"; do
  emcc "${common[@]}" -Wno-int-conversion -Wno-incompatible-pointer-types -I "$sdk/compiler/libpc300" -c "$sdk/compiler/libpc300/$f" -o "$tmp/pc-$f.o"
  objects+=("$tmp/pc-$f.o")
done
for f in "${zlib[@]}"; do
  emcc -O2 -DNDEBUG -DHAVE_UNISTD_H -c "$sdk/third_party/zlib/$f" -o "$tmp/z-$f.o"
  objects+=("$tmp/z-$f.o")
done
em++ "${common[@]}" -fexceptions -DAMXX_GENERATED_BUILD -I "$tmp/include" -I "$sdk/public" -I "$sdk/compiler/amxxpc" -I "$sdk/third_party" \
  "$tmp/launcher.cpp" "$sdk/compiler/amxxpc/amx.cpp" "$sdk/compiler/amxxpc/Binary.cpp" "${objects[@]}" \
  -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=web,worker,node -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 \
  -sDYNAMIC_EXECUTION=0 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sMAXIMUM_MEMORY=134217728 \
  -sSTACK_SIZE=2097152 '-sEXPORTED_RUNTIME_METHODS=["FS","callMain"]' -o "$out/compiler.mjs"
python3 - "$sdk/plugins/include" "$out/includes.json.gz" <<'PY'
from pathlib import Path
import gzip, json, sys
root = Path(sys.argv[1])
files = {p.name: p.read_bytes().decode('utf-8-sig',errors='strict') for p in sorted(root.glob('*.inc'))}
if not {'amxmodx.inc', 'amxmisc.inc', 'fakemeta.inc'}.issubset(files):
    raise SystemExit('Incomplete SDK include pack')
# Match this official distribution's generated header. Its macro values
# must not depend on the depth at which CI checks out the pinned submodule.
files['amxmodx_version.inc'] = '''
#if defined _amxmodx_version_included
  #endinput
#endif
#define _amxmodx_version_included

#define AMXX_VERSION_TAG            ""
#define AMXX_VERSION_CSET           "edfa842d"
#define AMXX_VERSION_MAJOR          "1"
#define AMXX_VERSION_MAJOR_NUM      1
#define AMXX_VERSION_MINOR          "10"
#define AMXX_VERSION_MINOR_NUM      10
#define AMXX_VERSION_RELEASE        "0"
#define AMXX_VERSION_LOCAL_REV_NUM  5490
#define AMXX_VERSION_LOCAL_REV      "5490"
#define AMXX_VERSION                1.100
#define AMXX_VERSION_NUM            200

stock const AMXX_VERSION_STR[] = "1.10.0.5490";
'''
Path(sys.argv[2]).write_bytes(gzip.compress(json.dumps(files, ensure_ascii=False, separators=(',', ':')).encode(), mtime=0))
PY
cp "$sdk/public/licenses/LICENSE.txt" "$sdk/public/licenses/GPLv2.txt" "$sdk/public/licenses/GPLv3.txt" "$sdk/public/licenses/ACKNOWLEDGEMENTS.txt" "$out/"
