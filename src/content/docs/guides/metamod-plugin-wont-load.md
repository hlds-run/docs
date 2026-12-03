---
title: Diagnose a Metamod plugin that does not load
description: Check GoldSrc Metamod, Linux shared-library dependencies, and plugin entry points in order.
---

Use this guide if a C++ plugin for **GoldSrc Metamod 1.21.1-am on Linux** builds but will not start. If you have not built a plugin yet, start with [Your first Metamod plugin](../../tutorials/metamod-first-plugin/). These steps do not target Metamod:Source.

## Capture the first failure

Keep the test server's startup console output. In the **server console**, run:

~~~text
meta version
meta list
~~~

If `meta version` is unknown, diagnose Metamod's installation and the active game directory before touching the plugin. If Metamod responds but the plugin has no row, identify which plugins file it reads. Its [operator documentation](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/doc/html/metamod.html#L117-L152) describes the default `addons/metamod/plugins.ini` and overrides. If the plugin has a row but is not running, read the first error naming that plugin. A status such as `badf` is a clue, not a diagnosis.

~~~mermaid
flowchart TD
  accTitle: Find where a Metamod load failed
  A["Run meta version in the server console"] --> B{"Metamod responds?"}
  B -->|No| C["Check active mod and Metamod installation"]
  B -->|Yes| D{"Plugin in meta list?"}
  D -->|No| E["Check active plugin list and Linux entry"]
  D -->|Yes| F{"First plugin error?"}
  F -->|Cannot open library| G["Check path, ELF architecture, dependencies"]
  F -->|Missing entry point| H["Check exported symbols"]
  F -->|Callback rejects load| I["Check interface version and allowed load time"]
  F -->|Running| J["Trigger the expected behavior"]
~~~

## Check the path and Linux binary

From the active mod directory, make sure the entry and file agree, including case. The sample entry for the stub is `linux addons/metamod/dlls/stub_mm.so`. In your Linux shell:

~~~sh
plugin=addons/metamod/dlls/stub_mm.so
ls -l -- "$plugin"
file -- "$plugin"
readelf -h "$plugin"
readelf -d "$plugin" | grep NEEDED
~~~

- **No file or permission denied:** check the deployed path and the server account's access. If the plugin exists but the error names a different library, inspect that dependency.
- **Wrong ELF class or machine:** compare `Class` and `Machine` with the real executable, not the launcher script or the host OS. A 32-bit process cannot load a 64-bit library. Rebuild for the actual target.
- **Missing dependency or version:** `NEEDED` lists direct dependencies, but cannot prove they are available to the server's loader. Its message distinguishes missing libraries, unresolved symbols, and incompatible versions. Use a compatible build or a supported dependency; do not overwrite server runtime libraries with random copies.

## Check the exported C++ entry points

~~~sh
readelf --dyn-syms --wide "$plugin" |
  awk '$7 != "UND" && $8 ~ /^(GiveFnptrsToDll|Meta_Query|Meta_Attach|Meta_Detach)$/ {print $8}'
~~~

Expect the four names with exact spelling for the stock stub. If a name is missing, verify that its source file was linked and that the definition uses the SDK's C linkage and visibility. A C++-mangled name is not the literal symbol the loader searches for.

The [pinned loader implementation](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/mplugin.cpp#L634-L724) checks for [`Meta_Query`](../../reference/metamod/meta_api/Meta_Query/) before initialization calls. Optional [`Meta_Init`](../../reference/metamod/meta_api/Meta_Init/) runs before [`GiveFnptrsToDll`](../../reference/metamod/h_export/GiveFnptrsToDll/). A missing optional export is not a failure. The [attach](../../reference/metamod/meta_api/Meta_Attach/) and [detach](../../reference/metamod/meta_api/Meta_Detach/) entry points have different jobs.

## If query or attach rejects the load

Follow the callback's return path. Check which interface version it declares and what load time its plugin metadata permits. The [pinned load-time check](https://github.com/alliedmodders/metamod-hl1/blob/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/metamod/mplugin.cpp#L580-L600) distinguishes an operation that needs a map change from one that must happen at startup. Restart the test server if the plugin is startup-only. Do not remove interface checks to make the row appear.

:::tip[Compare with the unchanged stub]
Build the pinned stub with the same toolchain and deploy it using the same workflow. If it also fails, inspect the shared build or server setup first. If it loads, compare your link settings, exported names and initialization paths with the stub.
:::

A successful check means the row is running, the startup log has no load error for that plugin, and its behavior matches what you expect when triggered.
