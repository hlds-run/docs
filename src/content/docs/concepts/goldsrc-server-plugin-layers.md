---
title: How GoldSrc, Metamod, and AMX Mod X fit together
description: Understand which layer owns the game, loads native extensions, or runs Pawn plugins.
---

A GoldSrc server can host several things all called *plugins*. Ask **what loads this file, and which interface does it expect?** The answer reveals where the code runs, what it can observe, and why an extension might work on one server but not another.

## Engine, game, and native hooks

GoldSrc supplies engine services; the Game DLL supplies the mod's gameplay. In the [Valve Half-Life SDK](../../reference/hlsdk/), the engine provides [enginefuncs_t](../../reference/hlsdk/eiface/#type-enginefuncs_t), and the game exposes [DLL_FUNCTIONS](../../reference/hlsdk/eiface/#type-dll_functions).

[Metamod](../../reference/metamod/) sits at that boundary, forwarding calls between the engine and Game DLL while letting native plugins observe or intercept them. It does not replace the mod. A native plugin can supply hooks through [GetEngineFunctions](../../reference/metamod/meta_api/GetEngineFunctions/). A closer engine connection comes with more responsibility for the native binary, runtime compatibility, and the hook contract.

~~~mermaid
flowchart TD
    accTitle: The GoldSrc server plugin layers
    A["GoldSrc engine"] --> B["Metamod"]
    B --> C["Game DLL"]
    B --> D["Native AMX Mod X core"]
    D --> E["Pawn VM and .amxx plugins"]
~~~

## Where Pawn fits

[AMX Mod X](../../reference/amxx/) is itself a native Metamod plugin. AMX Mod X, not Metamod, loads compiled Pawn `.amxx` files. Forwards are callbacks the runtime invokes; natives are operations it exposes. AMX Mod X modules can add more natives. A Pawn include exposes declarations to the compiler but does not install their runtime implementation.

That is why a script can compile and still fail to load when a necessary module is missing. Compare [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/) with [Your first Metamod plugin](../../tutorials/metamod-first-plugin/) to see what the boundary means in practice.

For the call-by-call path from a server frame into Pawn, and where Fakemeta and HamSandwich intercept it, read [Follow a GoldSrc server call into Pawn](../goldsrc-call-path-into-pawn/).
