#!/usr/bin/env bash
# Build archived AMXX releases as wasm32 compiler modules. Does not build or run plugins.
# Usage: source /path/to/emsdk/emsdk_env.sh; scripts/build-playground-legacy-amxx.sh [AMXX git checkout]
set -euo pipefail
export LC_ALL=C
checkout=${1:+$(realpath "$1")}
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
emcc --version | head -1 | grep -Eq '(^| )4\.0\.10([ .(]|$)'
r182=3db718799fe42796475e90a7a95df6a3100c53d5
r183=8c0f97d6bbf7290641eb7c49c4f7f2c4cf322610
r190=b88b763a63bc7165f48e326c226eb05f9db0e54a
if [[ -z "$checkout" ]]; then
  checkout="$tmp/upstream"
  git init -q "$checkout"
  git -C "$checkout" fetch --no-tags --depth=1 https://github.com/alliedmodders/amxmodx.git "$r182" "$r183" "$r190"
fi

common=(-O2 -DNDEBUG -DLINUX -D__linux__ -D_GNU_SOURCE -DNO_MAIN -DPAWNC_DLL -DHAVE_STDINT_H -DHAVE_SAFESTR -DAMX_ANSIONLY -DEMSCRIPTEN)
core=(sc1.c sc2.c sc3.c sc4.c sc5.c sc6.c sc7.c scvars.c scmemfil.c scstate.c sclist.c sci18n.c libpawnc.c prefix.c memfile.c scexpand.c sp_symhash.c)
zlib=(adler32.c compress.c crc32.c deflate.c infback.c inffast.c inflate.c inftrees.c trees.c uncompr.c zutil.c)
build() {
  local revision=$1 release=$2 build_number=$3
  local stage="$tmp/$release" out="$PWD/public/playground-runtime/amxx-$release"
  local sdk="$stage/src" f tag= sha_length=8
  local -a paths=(compiler/amxxpc compiler/libpc300 plugins/include)
  if [[ "$release" = 1.8.2 ]]; then
    paths+=(amxmodx/COPYING)
  else
    paths+=(public/amxmodx_version.h public/licenses third_party/zlib)
  fi
  mkdir -p "$sdk" "$stage/include" "$out"
  git -C "$checkout" archive "$revision" "${paths[@]}" | tar -xf - -C "$sdk"
  # 1.8.2 shipped native zlib libraries; use the buildable zlib source pinned by 1.9.
  if [[ "$release" = 1.8.2 ]]; then
    git -C "$checkout" archive "$r190" third_party/zlib | tar -xf - -C "$sdk"
  fi
  if [[ "$release" = 1.8.3-dev+5201 ]]; then tag=dev; sha_length=7; fi
  export SOURCE_DATE_EPOCH
  SOURCE_DATE_EPOCH="$(git -C "$checkout" show -s --format=%ct "$revision")"
  cat > "$stage/include/amxmodx_version_auto.h" <<HEADER
#define AMXX_VERSION_STRING "$release (WASM port)"
#define AMXX_BUILD_UNIQUEID "$build_number:${revision:0:sha_length}"
HEADER

  # Use a static C entry point for wasm32; the original dynamic launcher (1.8.2)
  # or void Compile32 through an int function pointer (1.8.3/1.9) cannot be used.
  # Keep the version's own AMXX packaging code. A diagnostic error must not
  # publish a partial artifact even on older compilers.
  python3 - "$sdk" "$stage/launcher.cpp" "$release" <<'PY'
from pathlib import Path
import sys
sdk, outfile = map(Path, sys.argv[1:3])
oldest = sys.argv[3] == '1.8.2'
launcher = (sdk / 'compiler/amxxpc/amxxpc.cpp').read_text()
if oldest:
    launcher = launcher.replace('static PRINTF pc_printf = NULL;',
        'extern "C" int pc_printf(const char *message,...);\nextern "C" int pc_compile(int argc, char **argv);')
    start = launcher.index('#if defined(__linux__)\n\tHINSTANCE lib')
    end = launcher.index('\tpc_printf("Welcome', start)
    launcher = (launcher[:start] + launcher[end:]).replace('dlclose(lib);', '')
    launcher = launcher.replace('Welcome to the AMX Mod X %s Compiler.\\n", VERSION_STRING',
        'AMX Mod X Compiler %s\\n", "1.8.2 (WASM port)"')
    assert launcher.count('\tsc32(argc, argv);') == 1
    launcher = launcher.replace('\tsc32(argc, argv);', '\tif (pc_compile(argc, argv) >= 2) return EXIT_FAILURE;')
else:
    for old, new in [
        ('extern "C" void Compile32(int argc, char **argv);', 'extern "C" int pc_compile(int argc, char **argv);'),
        ('COMPILER sc32 = (COMPILER)Compile32;', 'COMPILER sc32 = pc_compile;'),
        ('\tsc32(argc, argv);', '\tif (sc32(argc, argv) >= 2) return EXIT_FAILURE;'),
    ]:
        assert launcher.count(old) == 1, old
        launcher = launcher.replace(old, new)
# Before AMXX fixed its portability guard, pow10 relied on a nonstandard libc symbol.
sc2 = sdk / 'compiler/libpc300/sc2.c'
source = sc2.read_text(encoding='latin-1')
if 'fmult=pow10(exp*sign)' in source:
    sc2.write_text(source.replace('static double pow10(', 'static double pawn_pow10(').replace('fmult=pow10(exp*sign)', 'fmult=pow(10.0, exp * sign)'), encoding='latin-1')
outfile.write_text(launcher)
PY
  local -a objects=()
  local -a port_flags=()
  if [[ "$release" = 1.8.2 ]]; then port_flags+=(-DSELFPATH=NULL); fi
  for f in "${core[@]}"; do
    # Only the old compiler needs the string expander; later builds use the symbol hash.
    if [[ "$f" = scexpand.c || "$f" = sp_symhash.c ]]; then
      [[ -f "$sdk/compiler/libpc300/$f" ]] || continue
    fi
    emcc "${common[@]}" "${port_flags[@]}" -Wno-int-conversion -Wno-incompatible-pointer-types -I "$sdk/compiler/libpc300" -c "$sdk/compiler/libpc300/$f" -o "$stage/pc-$f.o"
    objects+=("$stage/pc-$f.o")
  done
  for f in "${zlib[@]}"; do
    emcc -O2 -DNDEBUG -DHAVE_UNISTD_H -Wno-deprecated-non-prototype -c "$sdk/third_party/zlib/$f" -o "$stage/z-$f.o"
    objects+=("$stage/z-$f.o")
  done
  em++ "${common[@]}" -fexceptions -DAMXX_GENERATED_BUILD -I "$stage/include" -I "$sdk/public" -I "$sdk/compiler/amxxpc" -I "$sdk/third_party" \
    "$stage/launcher.cpp" "$sdk/compiler/amxxpc/amx.cpp" "$sdk/compiler/amxxpc/Binary.cpp" "${objects[@]}" \
    -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=web,worker,node -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 \
    -sDYNAMIC_EXECUTION=0 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sMAXIMUM_MEMORY=134217728 \
    -sSTACK_SIZE=2097152 '-sEXPORTED_RUNTIME_METHODS=["FS","callMain"]' -o "$out/compiler.mjs"

  python3 - "$sdk/plugins/include" "$out/includes.json.gz" "$release" "$tag" "$build_number" "${revision:0:sha_length}" <<'PY'
from pathlib import Path
import gzip, json, sys
root, output = map(Path, sys.argv[1:3])
release, tag, build, revision = sys.argv[3:]
def read_header(path):
    raw = path.read_bytes()
    if release == '1.8.2' and path.name == 'sockets.inc':
        # The only non-UTF-8 bytes are micro signs in the timeout comment.
        return raw.decode('latin-1')
    return raw.decode('utf-8-sig', errors='strict')
files = {p.name: read_header(p) for p in sorted(root.glob('*.inc'))}
if not {'amxmodx.inc', 'amxmisc.inc', 'fakemeta.inc'}.issubset(files):
    raise SystemExit('Incomplete SDK include pack')
if release != '1.8.2':
    minor, patch = (8, 3) if tag else (9, 0)
    # Reproduce the definitions in each corresponding official Linux archive.
    fields = {
        'TAG': f'"{tag}"', 'CSET': f'"{revision}"', 'MAJOR': '"1"',
        'MINOR': f'"{minor}"', 'RELEASE': f'"{patch}"', 'LOCAL_REV': f'"{build}"',
    }
    if not tag:
        fields.update(MAJOR_NUM='1', MINOR_NUM=str(minor), LOCAL_REV_NUM=build)
    lines = '\n'.join(f'#define AMXX_VERSION_{key} {value}' for key, value in fields.items())
    files['amxmodx_version.inc'] = f'''#if defined _amxmodx_version_included
  #endinput
#endif
#define _amxmodx_version_included
{lines}
#define AMXX_VERSION 1.{minor}{patch}
#define AMXX_VERSION_NUM 1{minor}{patch}
stock const AMXX_VERSION_STR[] = "{release}";
'''
output.write_bytes(gzip.compress(json.dumps(files, ensure_ascii=False, separators=(',', ':')).encode(), mtime=0))
PY

  if [[ "$release" = 1.8.2 ]]; then
    cp "$sdk/amxmodx/COPYING" "$out/GPLv2.txt"
  else
    cp "$sdk/public/licenses/"{GPLv2.txt,GPLv3.txt,LICENSE.txt,ACKNOWLEDGEMENTS.txt} "$out/"
  fi
  cat > "$out/SOURCE.txt" <<SOURCE
AMX Mod X $release
Corresponding compiler and include source: https://github.com/alliedmodders/amxmodx/tree/$revision
Browser port and build instructions: scripts/build-playground-legacy-amxx.sh
zlib source for the browser port: https://github.com/alliedmodders/amxmodx/tree/$([[ "$release" = 1.8.2 ]] && echo "$r190" || echo "$revision")/third_party/zlib
SOURCE
  awk '{ print } /^\*\// { exit }' "$sdk/third_party/zlib/zlib.h" > "$out/zlib-license.txt"
}

build "$r182" 1.8.2 0
build "$r183" 1.8.3-dev+5201 5201
build "$r190" 1.9.0.5303 5303
