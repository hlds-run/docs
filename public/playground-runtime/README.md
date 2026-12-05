# Pawn Playground compiler sources
The page loads these versioned WebAssembly assets only for a local compilation. Pawn source and includes are passed to a dedicated browser worker, not to an API. The compiled plugin is downloaded; it is not executed by the Playground.

## AMX Mod X 1.10.0.5490 (WebAssembly port)
- Corresponding upstream source: https://github.com/alliedmodders/amxmodx/tree/edfa842d75d261bce362d40642a8c9731f75529e
- Website build script and launcher adjustments: https://github.com/hlds-run/docs/blob/main/scripts/build-playground-amxx.sh
- Notices: [AMX Mod X license and exceptions](amxx-1.10.0.5490/LICENSE.txt), [GPLv3](amxx-1.10.0.5490/GPLv3.txt), [acknowledgements](amxx-1.10.0.5490/ACKNOWLEDGEMENTS.txt).
- Rebuild from a docs checkout with its AMXX submodule initialized and Emscripten SDK 4.0.10 active: bash scripts/build-playground-amxx.sh.

The pinned AMXX 1.10 include bundle is shared by the compiler choices. WebAssembly compiler binaries and the original source retain their upstream licensing.

## Nova 0.6.7 preview (WebAssembly port)
- Exact source: https://github.com/hlds-run/amxx-nova-pc/tree/26a615bc52f668e37d82bc783652b9252dd3452f
- Build script: https://github.com/hlds-run/docs/blob/main/scripts/build-playground-nova.sh
- Notices: [Nova license](nova/LICENSE.txt), [zlib license](nova/zlib-license.txt), [port notes](nova/SOURCE.txt).
- This is a build of a pinned development revision, not an upstream release. Activate Emscripten SDK 4.0.10 and run bash scripts/build-playground-nova.sh to rebuild.
