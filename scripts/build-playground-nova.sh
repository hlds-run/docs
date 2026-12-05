#!/usr/bin/env bash
# Build the pinned, unreleased Nova compiler and upstream AMXX packager.
set -euo pipefail
export LC_ALL=C
cd "$(dirname "$0")/.."
revision=26a615bc52f668e37d82bc783652b9252dd3452f
upstream=https://github.com/hlds-run/amxx-nova-pc
out="$(pwd)/public/playground-runtime/nova"
emcc --version | sed -n '1p' | grep -Eq '(^| )4\.0\.10([ .(]|$)'
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
source_repo=${NOVA_SOURCE_REPO:-$upstream}
git init -q "$tmp/git"
git -C "$tmp/git" fetch -q --depth=1 "$source_repo" "$revision"
[[ "$(git -C "$tmp/git" rev-parse FETCH_HEAD)" == "$revision" ]]
export SOURCE_DATE_EPOCH
SOURCE_DATE_EPOCH="$(git -C "$tmp/git" show -s --format=%ct FETCH_HEAD)"
mkdir -p "$tmp/src" "$tmp/obj" "$tmp/build"
git -C "$tmp/git" archive FETCH_HEAD | tar -xf - -C "$tmp/src"
cd "$tmp/src"
# These iterators are used read-only. libc++ in SDK 4.0.10 lacks the C++23
# const-iterator members of std::span and the view in config.cpp.
python3 - <<'PY'
from pathlib import Path
for name, prefix in [('arguments.cpp', 'argv'), ('config.cpp', 'trimmed_view')]:
    path = Path('libs/interface/cmdline/src') / name
    text = path.read_text()
    for member in ['begin', 'end']:
        old = f'{prefix}.c{member}()'
        assert text.count(old) == 1, (name, old)
        text = text.replace(old, f'{prefix}.{member}()')
    path.write_text(text)
PY
version_file=apps/amxxpc/src/version.hpp.in
sed -e 's/@CURRENT_YEAR@/2025/g' -e 's/@CMAKE_PROJECT_VERSION_MAJOR@/0/g' \
  -e 's/@CMAKE_PROJECT_VERSION_MINOR@/6/g' -e 's/@CMAKE_PROJECT_VERSION_PATCH@/7/g' \
  "$version_file" > "$tmp/build/version.hpp"
legacy=libs/pawn/compiler/legacy/core/src
zlib=external/zlib/src
common=(-Oz -DNDEBUG -DPAWN_CELL_SIZE=32 -DHAVE_STDINT_H)
core=(libpawnc lstring memfile prefix sc1 sc2 sc3 sc4 sc5 sc6 sc7 sci18n sclist scmemfil scstate scvars)
zip=(adler32 compress crc32 deflate gzclose gzlib gzread gzwrite infback inffast inflate inftrees trees uncompr zutil)
core=("${core[@]/%/.c}")
zip=("${zip[@]/%/.c}")
(
  cd "$tmp/obj"
  # Force stddef.h for a legacy header that uses size_t without declaring it.
  # Do not enable native Linux binary relocation in a virtual filesystem.
  emcc "${common[@]}" -std=gnu11 -I"../src/$legacy" -include stddef.h -DLINUX -DNO_MAIN \
    -c "${core[@]/#/../src/$legacy/}"
  emcc -Oz -DNDEBUG -DHAVE_UNISTD_H -c "${zip[@]/#/../src/$zlib/}"
)
includes=()
while IFS= read -r dir; do includes+=("-I$dir"); done < <(find libs -type d -name include | sort)
mapfile -t sources < <(find libs apps/amxxpc -name '*.cpp' | sort)
em++ "${common[@]}" -std=c++23 -fexceptions \
  -I"$tmp/build" -I"$legacy" -I"$zlib" "${includes[@]}" "${sources[@]}" "$tmp/obj/"*.o \
  -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 \
  -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=134217728 -sDYNAMIC_EXECUTION=0 -sFORCE_FILESYSTEM=1 \
  -sSTACK_SIZE=2097152 '-sEXPORTED_RUNTIME_METHODS=["FS","callMain"]' -o "$tmp/build/compiler.mjs"
mkdir -p "$out"
install -m 0644 "$tmp/build/compiler.mjs" "$tmp/build/compiler.wasm" "$out/"
cp LICENSE "$out/LICENSE.txt"
sed -n '1,23p' "$zlib/zlib.h" > "$out/zlib-license.txt"
