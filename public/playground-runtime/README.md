# Pawn Playground compiler sources
The page loads these versioned WebAssembly assets only for a local compilation. Pawn source and includes are passed to a dedicated browser worker, not to an API. The compiled plugin is downloaded; it is not executed by the Playground.

## AMX Mod X 1.10.0.5490 (WebAssembly port)
- Corresponding upstream source: https://github.com/alliedmodders/amxmodx/tree/edfa842d75d261bce362d40642a8c9731f75529e
- Website build script and launcher adjustments: https://github.com/hlds-run/docs/blob/main/scripts/build-playground-amxx.sh
- Notices: [AMX Mod X license and exceptions](amxx-1.10.0.5490/LICENSE.txt), [GPLv3](amxx-1.10.0.5490/GPLv3.txt), [acknowledgements](amxx-1.10.0.5490/ACKNOWLEDGEMENTS.txt).
- Rebuild from a docs checkout with its AMXX submodule initialized and Emscripten SDK 4.0.10 active: bash scripts/build-playground-amxx.sh.

## Go AMXX Compiler 0.2.0 (WASI)

This version compiles **Pawn**, not Go. It is [Sergey's Go port](https://github.com/wopox1337/go-amxx-compiler/tree/d6829db53a6895ef7cb03578f8dd2f18c39047b6) of the AMXX 1.10.0 compiler, using the same pinned 1.10.0.5490 standard includes. It runs in a dedicated browser worker with an in-memory WASI filesystem.

See the [source and notice index](go-amxx-wasi-0.2.0/SOURCE.txt) and the [corresponding compiler source archive](go-amxx-wasi-0.2.0/go-amxx-compiler-0.2.0-source.tar.gz). To reproduce the published browser assets locally, run `npm ci` and `bash scripts/build-playground-go-wasi.sh` with Go 1.26.11.

## Archived AMX Mod X toolchains (WebAssembly ports)

| Compiler | Upstream source | Build status upstream |
| --- | --- | --- |
| 1.8.2 | [Release tag](https://github.com/alliedmodders/amxmodx/tree/3db718799fe42796475e90a7a95df6a3100c53d5) | [Stable release](https://wiki.alliedmods.net/AMX_Mod_X_1.8.2_Release_Notes) |
| 1.8.3-dev+5201 | [Pinned snapshot](https://github.com/alliedmodders/amxmodx/tree/8c0f97d6bbf7290641eb7c49c4f7f2c4cf322610) | [Development snapshot](https://www.amxmodx.org/snapshots.php), not a stable 1.8.3 release |
| 1.9.0.5303 | [Release tag](https://github.com/alliedmodders/amxmodx/tree/b88b763a63bc7165f48e326c226eb05f9db0e54a) | [Latest stable 1.9.x build](https://www.amxmodx.org/downloads-new.php?branch=stable) |

Each AMX Mod X compiler uses the headers from its own pinned upstream source, with the version header matching the published build where applicable. These are browser ports, not original native release binaries; successful compilation does not verify how a plugin behaves in the game. The 1.8.2 compiler accepts individual warning switches but does not support `-E`.

To rebuild, activate Emscripten SDK 4.0.10 and run `bash scripts/build-playground-legacy-amxx.sh`. You may optionally pass an existing AMX Mod X Git checkout containing the pinned commits; otherwise the script fetches them. For the port adaptations and corresponding source, see [the build script](https://github.com/hlds-run/docs/blob/main/scripts/build-playground-legacy-amxx.sh) and the `SOURCE.txt` and license notices beside each binary. The compiler source, includes, and binaries retain upstream licensing.

## Nova 0.6.7 preview (WebAssembly port)
- Exact source: https://github.com/hlds-run/amxx-nova-pc/tree/26a615bc52f668e37d82bc783652b9252dd3452f
- Build script: https://github.com/hlds-run/docs/blob/main/scripts/build-playground-nova.sh
- Notices: [Nova license](nova/LICENSE.txt), [zlib license](nova/zlib-license.txt), [port notes](nova/SOURCE.txt).
- This is a build of a pinned development revision, not an upstream release. Activate Emscripten SDK 4.0.10 and run bash scripts/build-playground-nova.sh to rebuild.

Nova uses the pinned AMX Mod X 1.10.0.5490 standard includes.
