---
title: What AMXX Nova Pawn Compiler changes
description: See what Nova changes around the legacy Pawn compiler, why its development version is not a release, and how to compare it with stock amxxpc without replacing your toolchain.
---

[AMXX Nova Pawn Compiler][repo] is an experimental, standalone build of the AMX Mod X Pawn toolchain. It changes how the compiler is built, configured and packaged, and includes changes to the underlying compiler. It does not replace the AMX Mod X runtime on a GoldSrc server. Keep the **stock AMXX compiler** as your default; Nova is an interesting source-build experiment for developers who can test both toolchains side by side.

## Public source is not a published release

This article examines [commit `26a615b`][snapshot], whose CMake project version is [`0.6.7`][project-version]. The commit message explicitly describes it as a development-stage version. As checked on **December 4, 2026**, the canonical GitHub [Releases API][github-releases] and [Tags API][github-tags] both returned empty lists. The repository has an automated [Release Drafter workflow][draft-workflow], but it sets `publish: false`. There is public source; there is no public tagged release or official Nova download visible on that repository. That does not say whether anyone has shared builds elsewhere.

The repository belongs to the **hlds-run** organization. The first and inspected development commits are attributed by GitHub to [`hun1er`][initial-commit], with `the_hunter` in the Git author metadata. The upstream legacy source carries notices from ITB CompuPhase and the AMX Mod X Development Team. There is no top-level README in this snapshot; use the pinned code, commit history, and build configuration rather than a presumed announcement or blanket compatibility promise.

## A new application around a legacy compiler

| Layer | What the inspected code does |
| --- | --- |
| Command line and console | C++23 libraries parse options and compiler definitions, load configuration, and display usage and errors. |
| Source compiler | A C++ adapter calls the bundled legacy C core’s `pc_compile` for each input source. This is not a new parser or a new Pawn dialect built from scratch. |
| Packaging | The application passes the intermediate `.amx` image to the AMXX image builder. The builder writes a container header and entry, compresses the image with zlib, and the application removes the intermediate after it is packed. |
| Server | AMX Mod X still loads and executes the resulting `.amxx`. Plugin natives and modules must still exist in the target runtime. |

[Application pipeline][application] · [Legacy compiler adapter][adapter] · [AMXX image builder][amxx-builder] · [Zlib setup][main]

The inspected build defines **32-bit Pawn cells** and explicitly targets **32-bit x86 binaries on Linux**; the Visual Studio preset selects Win32. Cell width is the size of a value stored in the Pawn program, while the host executable architecture determines where the compiler itself runs. Do not infer native ARM64 or x64 tool support from the use of modern C++. Likewise, a container with a familiar extension is not proof that every compiled plugin behaves identically. See [the AMXX file format](../amxx-plugin-file-format/) and [the compilation pipeline](../amxx-compilation-pipeline/) for the bytecode/container distinction. [Build definitions][cell-width] · [Linux flags][linux-flags] · [Build presets][presets]

~~~mermaid
flowchart LR
  accTitle: Nova wraps the legacy compiler but keeps the server runtime
  A["Pawn source and includes"] --> B["Nova options and compiler adapter"]
  B --> C["Legacy Pawn core produces AMX"]
  C --> D["Nova packages compressed AMXX"]
  D --> E["Existing AMX Mod X server runtime"]
~~~

## What is worth comparing

- **Repeatable configuration.** Nova documents `-T` and reads settings from an explicit configuration file. Without one, the wrapper looks for `target/default.cfg` and then `pawn.cfg` beside the executable. It reads nonempty, non-comment lines as arguments. That is useful for keeping a repeatable profile, but hidden fallback files can invalidate a supposedly equivalent test. Record include order, definitions and flags rather than assuming compatibility with a stock response file. [Configuration loader][config]
- **Build definitions and diagnostics.** The C core changes how command-line definitions are handled: numeric expressions can become compile-time symbols while other replacements can become macros. Nova also advertises `-h` for included-file paths, useful for finding which copy of a header was used. These are source-build changes, not additional game-server natives. [Definition change][definitions] · [Nova help options][help]
- **Compiler fixes, not just packaging.** The history includes fixes for static function scope, local enums shadowing global symbols and local constants corrupting global symbols. That makes these cases worth testing in an existing codebase. It does not establish that Nova fixes every edge case or that official AMXX lacks equivalent fixes in every build. [Static scope][static-scope] · [Enum shadowing][enum-shadow] · [Local constants][local-const]
- **Multiple source names are not a module linker.** The adapter compiles each input separately with the normalized argument set. For an initial comparison use one source per invocation and a distinct output directory. In particular, do not give several inputs a shared explicit `-o` and assume it will create a different filename for each. [Adapter loop][adapter] · [Output path logic][application]

The checked-in [GoogleTest target][tests] covers command-line parsing and argument handling. It is not a server compatibility suite. We built the pinned compiler with GCC 14.2 and isolated Debian 32-bit development dependencies, and ran the resulting i386 binary under QEMU. Both Nova and stock AMXX 1.10.0.5490 compiled the example below. Each produced a structurally valid but different 32-bit-cell `.amxx` artifact; we verified the container headers and decompressed AMX images, not equivalent runtime behavior. The CLI suite passed 36 of 37 tests: the [mixed-options test][test-mixed] failed because the parser rejected `-D` in this Linux run. Neither output was loaded on a game server.

## Compare one plugin without switching compilers

Leave your normal `amxxpc`, editor configuration and production CI unchanged. If you have the required host toolchain, build Nova from the pinned revision **in a separate clone**: its [CMake configuration][git-hook] installs a pre-commit hook in that clone. The source requires CMake and a C++23 compiler/standard library; the pinned Linux build needs a working 32-bit development environment. The repository's [CMake presets][presets] illustrate intended host configurations, not a promise that every compiler and platform combination passes.

Save this as `nova_compare.sma`:

```pawn title="nova_compare.sma"
#include <amxmodx>

public stock const PluginName[] = "Nova comparison";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "Example";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-nova-pawn-compiler/";
public stock const PluginDescription[] = "Compile the same Pawn input with stock and Nova compilers.";

public plugin_init()
{
    server_print("[Nova comparison] hello");
}
```

1. **Keep the inputs identical.** Use the exact same `.sma` and AMXX SDK include directory for each run. Record the stock build number, Nova SHA, flags, and host. Remove incidental config from the isolated Nova test environment or capture it deliberately.
2. **Separate the outputs.** Compile into two clean working directories, using each compiler's absolute path. Use the same input/output basename in both comparisons. Confirm exit status and diagnostics separately, and check that each artifact is newly generated rather than left over from an earlier run.
3. **Check the output contract, then behavior.** Use the [artifact inspection guide](../../guides/amxx-verify-plugin-artifact/) to inspect the two files. Different bytes alone can result from packaging, debug data or generated code. In a disposable server of the intended AMXX version, load one result at a time; compare plugin status, native dependencies, logs and expected behavior. The minimal source above should print its marker on initialization.
4. **Try the cases that matter in your project.** After the minimal compile/load check, test include resolution, native use, debug information and any relevant enum or scope regression with a small reduced source. Retain the stock output for rollback. A successful smoke test is evidence for that fixture and target build, not a reason to migrate a production toolchain wholesale.

[repo]: https://github.com/hlds-run/amxx-nova-pc
[snapshot]: https://github.com/hlds-run/amxx-nova-pc/commit/26a615bc52f668e37d82bc783652b9252dd3452f
[project-version]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/CMakeLists.txt#L1-L12
[github-releases]: https://api.github.com/repos/hlds-run/amxx-nova-pc/releases
[github-tags]: https://api.github.com/repos/hlds-run/amxx-nova-pc/tags
[draft-workflow]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/.github/workflows/release-drafter.yml#L27-L35
[initial-commit]: https://github.com/hlds-run/amxx-nova-pc/commit/bf90e4330d7dc554940d8182ebe777196d327144
[application]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/apps/amxxpc/src/application.cpp#L42-L132
[adapter]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/libs/pawn/compiler/legacy/adapter/src/compiler.cpp#L147-L182
[amxx-builder]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/libs/pawn/image/amxx/src/builder.cpp#L102-L129
[main]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/apps/amxxpc/src/main.cpp#L31-L46
[cell-width]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/CMakeLists.txt#L163-L168
[linux-flags]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/cmake/CompileOptionsLinux.cmake#L52-L60
[presets]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/CMakePresets.json
[config]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/libs/interface/cmdline/src/config.cpp#L65-L189
[definitions]: https://github.com/hlds-run/amxx-nova-pc/commit/95eeecf395296b2c1db50f19780f69dc0024b4ee
[help]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/libs/pawn/compiler/legacy/adapter/src/compiler.cpp#L69-L105
[static-scope]: https://github.com/hlds-run/amxx-nova-pc/commit/9b34c240b33b42b496e32eb22882e473e21b1020
[enum-shadow]: https://github.com/hlds-run/amxx-nova-pc/commit/9027c4fbb9617d06e5068231fe4d82820e9c58df
[local-const]: https://github.com/hlds-run/amxx-nova-pc/commit/1b885a47ad5fc4994eed7d562c08d8df1083bf81
[tests]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/tests/CMakeLists.txt
[git-hook]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/cmake/SetupGitHooks.cmake#L37-L61

[test-mixed]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/tests/src/cli/parser.cpp#L231-L279
