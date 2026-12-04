---
title: Observe your first Metamod map callback
description: Add a read-only ServerActivate post hook to the C++ stub and verify it after a map change on a private GoldSrc server.
sidebar:
  order: 8
---

Start with [Your first Metamod plugin](../metamod-first-plugin/). This lesson uses the same [Metamod 1.21.1-am stub](https://github.com/alliedmodders/metamod-hl1/tree/18a10db686702e8ae9e0fcb5b5febf8881dc9c2d/stub_plugin) and [pinned Half-Life SDK headers](https://github.com/alliedmodders/hlsdk/tree/a0edb7792a96998d349325bebab8ea41ec5cb239). By the end, one line in the **server console** will tell you when the hook runs. It is not a chat or HUD message. Use your isolated test server, not a public instance.

## Choose the point to observe

GoldSrc calls the game DLL's [server activation callback](../../reference/metamod/dllapi/FN_SERVERACTIVATE/). Metamod can dispatch plugin callbacks on either side of the game DLL call. Use **pre** to observe the incoming call before the game handles it and **post** to observe the later phase. Post does not guarantee the original ran: another plugin can make Metamod skip it. The message in this lesson deliberately reports only that **your hook** ran.

~~~mermaid
flowchart TD
  accTitle: The normal server activation path
  A["Pre hooks"] --> B["Game DLL: ServerActivate"]
  B --> C["Post hooks"]
  C --> D["Your plugin writes to the server console"]
~~~

## Expose a post hook

In the stub's `meta_api.cpp`, find `gMetaFunctionTable`. Set the entry commented `pfnGetEntityAPI2` to `NULL` and the next entry, `pfnGetEntityAPI2_Post`, to `GetEntityAPI2_Post`. Leave the other entries and `Meta_Attach` unchanged. The exported name alone does not register anything: Metamod uses the pointer in the table supplied by `Meta_Attach` to find the post hooks.

In `dllapi.cpp`, keep the upstream license header and replace the code below it with this file body:

~~~cpp title="dllapi.cpp"
#include <extdll.h>
#include <meta_api.h>

static void ObserveServerActivate(edict_t *, int, int)
{
    SERVER_PRINT("[STUB] ServerActivate post hook ran.\n");
    RETURN_META(MRES_IGNORED);
}

C_DLLEXPORT int GetEntityAPI2_Post(DLL_FUNCTIONS *table, int *version)
{
    if (!table || !version) {
        return FALSE;
    }

    if (*version != INTERFACE_VERSION) {
        *version = INTERFACE_VERSION;
        return FALSE;
    }

    DLL_FUNCTIONS hooks = {};
    hooks.pfnServerActivate = ObserveServerActivate;
    *table = hooks;
    return TRUE;
}
~~~

The zero-initialized `hooks` table leaves every other callback unregistered. [`GetEntityAPI2_Post`](../../reference/metamod/meta_api/GetEntityAPI2_Post/) checks the requested table version before copying it. The callback has a `void` return type, but the dispatcher still needs a Metamod result: [`RETURN_META`](../../reference/metamod/meta_api/RETURN_META/) sets that result before returning. `MRES_IGNORED` means this observer neither substitutes a result nor asks Metamod to skip the original call. A bare `return;` does not report that intent to the dispatcher.

## Build and check it in the private lab

From the Metamod checkout root:

~~~sh
make -C stub_plugin SDKTOP=/absolute/path/to/hlsdk ARCH=i386 OPT=opt
file stub_plugin/opt.linux/stub_mm.so
readelf --dyn-syms -W stub_plugin/opt.linux/stub_mm.so | grep -w GetEntityAPI2_Post
~~~

For this lab, expect an i386 ELF shared object and a defined global function named `GetEntityAPI2_Post`. Stop your private instance before replacing the stub in its `addons/metamod/dlls` directory. Start it, check `meta list`, and change maps from the **server console**. On a Half-Life lab that ships the `crossfire` map:

~~~text
meta list
changelevel crossfire
~~~

Use a different installed map if you are already on `crossfire`. Look for `[STUB] ServerActivate post hook ran.` when the new map activates. If the stub is running but you see no line, first confirm the map really changed and the server is using the rebuilt file; then recheck the two entries in `gMetaFunctionTable`. Do not add a per-frame log to check a map callback.

![Terminal output verifies the stub is i386, exports GetEntityAPI2_Post, rejects an incompatible version and prints once with MRES_IGNORED.](../../../assets/metamod-serveractivate-callback-probe.webp)

*The screenshot is from a real local i386 test that loads the compiled library and supplies a test engine print callback. It verifies the plugin table and the hook result, not GoldSrc map timing. The map-change check above still needs your private GoldSrc server.*

Next, read [when a GoldSrc post hook can run without the original call](../../guides/goldsrc-diagnose-superceded-post-hook/) for the dispatcher details behind this distinction.
