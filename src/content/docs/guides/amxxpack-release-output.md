---
title: Prepare a clean AMXXPack release directory
description: Pin the tool and SDK, select runtime artifacts, and verify a release tree before deploying an AMX Mod X plugin.
---

Use this recipe when you already have an AMXXPack project and want the release to contain **compiled plugins and chosen game-server assets**, not a copy of the development tree. Follow [the first AMXXPack project](../../tutorials/amxxpack-first-build/) to create a safe fixture, or adapt the paths to your project. This recipe targets [Hedgehog Fog's AMXXPack 1.5.3](https://registry.npmjs.org/amxxpack/1.5.3).

~~~mermaid
flowchart TD
    A["Clean checkout with lockfile and project config"] --> B["Install reviewed CLI and selected SDK"]
    B --> C["Build into a fresh staging directory"]
    C --> D["Check files and record toolchain identity"]
    D -->|Expected artifact set| E["Load on an isolated test server"]
    D -->|Unexpected file| F["Fix the configuration without deploying"]
~~~

## Select an output tree, not the live server

For the Hello AMXXPack fixture, add a harmless text asset:

~~~sh
mkdir -p assets/addons/amxmodx/configs
printf '%s\n' 'Hello AMXXPack release fixture' > assets/addons/amxmodx/configs/pack-note.txt
~~~

Save a separate project configuration, `.amxxpack.release.json`:

~~~json title=".amxxpack.release.json"
{
  "type": "amxmodx",
  "compiler": { "version": "1.10.0-git5490", "dev": true },
  "output": { "base": "./build-release" }
}
~~~

This minimal configuration assumes the tutorial's input paths and no third-party dependencies. When adapting it, retain your actual input, include, compiler, and dependency settings. The final staging folder, `dist-release`, is the root of the expected mod filesystem layout, not a directory to put *under* `addons/amxmodx/`.

## Build and inspect

In a fresh checkout with `package-lock.json` committed, restore the local CLI:

~~~sh
npm ci --ignore-scripts
npm exec -- amxxpack install --config .amxxpack.release.json --compiler
~~~

In the tutorial fixture there are no configured third-party packages. In an existing project, review the dependency archives first. If you also need those dependencies, install them with `--thirdparty` using the same config, or omit both selectors for a full install. These are [install selectors](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/cli/commands/project.command.ts#L51-L69), not deployment commands.

Run the remaining block as one command sequence. The guard deliberately refuses to reuse stale output.

~~~sh
test ! -e build-release && test ! -e dist-release &&
  npm exec -- amxxpack build --config .amxxpack.release.json --plugins --assets --no-cache &&
  test -s build-release/addons/amxmodx/plugins/hello_pack.amxx &&
  test -s build-release/addons/amxmodx/configs/pack-note.txt &&
  mkdir -p dist-release/addons/amxmodx/plugins dist-release/addons/amxmodx/configs &&
  cp build-release/addons/amxmodx/plugins/hello_pack.amxx dist-release/addons/amxmodx/plugins/ &&
  cp build-release/addons/amxmodx/configs/pack-note.txt dist-release/addons/amxmodx/configs/ &&
  test ! -e dist-release/addons/amxmodx/scripting &&
  find dist-release -type f | sort
~~~

Expect those two files for the fixture. The [build command](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/cli/controllers/project-builder.controller.ts#L46-L56) enables all output stages if no selector is set. `--plugins` still walks script inputs; [on successful compilation it can also copy the source](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/builder/services/builder.service.ts#L197-L204). In 1.5.3, `output.scripts: null` can leave the build with [no script targets to iterate](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/project-config/index.ts#L100-L121), even with `--plugins` set. A build can then report success without writing an `.amxx`. Keep the script and include configuration intact, verify the expected binary exists, and copy only an explicit allowlist into the release tree. Publish source and license notices separately when your project requires them.

## Make the next build explainable

- Record the source commit, Node version, npm lockfile, build host/platform, compiler archive identifier and verified digest, and the final artifact digest. If you use third-party archives, verify their bytes independently before using them. A URL alone is not a content lock.
- `"version": "1.10"` without `dev` resolves a series through a remote metadata file; it is not equivalent to `"1.10.0-git5490", "dev": true`. The latter [selects the exact filename](https://github.com/Hedgefog/node-amxxpack/blob/f066fc69b0feadadbf9ca4052a3a3b7b40c871af/src/downloader/compiler/index.ts#L91-L124), but does not independently verify the archive digest.
- `--no-cache` requests a build without AMXXPack's build cache; it doesn't erase the output folder, pin packages, or verify bytes. Never use `--ignore` to turn a failed release build into a deploy. Inspect the artifact set and then verify loading on a private server.

See [what the builder does and what stays on the server](../../concepts/amxxpack-build-and-runtime/) for the diagnosis when a package builds but a native fails to resolve.
