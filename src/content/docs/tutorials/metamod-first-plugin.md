---
title: Your first Metamod plugin
discussion: docs/guides/metamod-first-plugin
sidebar:
  order: 7
description: Build the Metamod stub plugin and add an exported initialization function.
---

Complete [Set up a lab for GoldSrc Metamod C++](../metamod-cpp-setup/) first. Use that private server and the two pinned source trees. Start from the [stub plugin at the pinned Metamod 1.21.1-am revision](https://github.com/alliedmodders/metamod-hl1/tree/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/stub_plugin). It includes the engine entry point and plugin lifecycle functions required by the loader. The build uses the [Half-Life SDK 2.3p3 headers](https://github.com/alliedmodders/hlsdk).

[Search for Meta_Query in Metamod](../../search/?q=Meta_Query&scope=sdk%2Fmetamod). Open the [function result](../../reference/metamod/meta_api/Meta_Query/) to see its signature. When learning a new SDK, the **Search in** selector keeps similarly named symbols from other SDKs out of the results.

## Read the entry points

In the stub's `meta_api.cpp`, [`Meta_Query`](../../reference/metamod/meta_api/Meta_Query/) supplies the plugin information and receives Metamod's utility callbacks. Keep the stub's [attach](../../reference/metamod/meta_api/Meta_Attach/) and [detach](../../reference/metamod/meta_api/Meta_Detach/) functions in place.

Add this optional export after the includes and file-level declarations in `meta_api.cpp`. It runs before the query and attach callbacks, so it must not rely on the utility table passed to [`Meta_Query`](../../reference/metamod/meta_api/Meta_Query/).

```cpp
#include <meta_api.h>

C_DLLEXPORT void Meta_Init(void)
{
    // Perform any early initialization required by this plugin here.
}
```

See [`Meta_Init`](../../reference/metamod/meta_api/Meta_Init/) for the pinned declaration and original source. The fragment adds an entry point to the existing stub.

## Build and load on Linux

Use a Linux C++ toolchain targeting the same architecture as the server. For a 32-bit GoldSrc server on x86-64 Linux, install multilib support and build from the Metamod checkout root:

```sh
make -C stub_plugin SDKTOP=/absolute/path/to/hlsdk ARCH=i386 OPT=opt
```

For this optimised Linux build the artifact is `stub_plugin/opt.linux/stub_mm.so`, relative to the Metamod checkout. Check it with `file stub_plugin/opt.linux/stub_mm.so`. For the i386 lab, expect `ELF 32-bit LSB shared object, Intel 80386` in the output. Copy the file to the test server mod's `addons/metamod/dlls` directory. Add this entry to `addons/metamod/plugins.ini`:

```text
linux addons/metamod/dlls/stub_mm.so
```

Restart the test server and check `meta list` for the stub. If it fails to load, follow [Diagnose a Metamod plugin that does not load](../../guides/metamod-plugin-wont-load/) to find the first failure. Browse the [Metamod 1.21.1-am reference](../../reference/metamod/) for the exact headers and versions used here.
