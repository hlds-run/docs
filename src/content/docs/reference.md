---
title: API reference
description: Browse GoldSrc SDKs and their API references.
---

## AMX Mod X plugins · Pawn

### [AMX Mod X](./amxx/)

Use [plugin_init](./amxx/amxmodx/plugin_init/) to initialize a Pawn plugin. The [client_print example](./amxx/amxmodx/client_print/#example) registers a chat command and sends a private reply. To check whether a client has admin flags, see [is_user_admin](./amxx/amxmisc/is_user_admin/).

Every declaration links to its original include file and line in the pinned SDK revision.

Working with Fakemeta or Ham? Start with [your first GoldSrc calls from Pawn](../tutorials/amxx-first-engine-and-game-dll-calls/), or go straight to [parameters and return values](../guides/amxx-fakemeta-ham-returns/).

### [Pawn Lint rules](./pawn-lint/)

Find explanations, code examples, and suppression syntax for Pawn Playground lint diagnostics.

### [ReAPI](./reapi/)

ReAPI exposes Pawn natives, forwards, hooks, and constants for ReHLDS, ReGameDLL_CS, and optional modules.

### [Half-Life WeaponMod](./weaponmod/)

Browse the public Pawn API, compatibility aliases, and constants from tmp64’s pinned Half-Life Deathmatch fork.

### [AmxxEasyHttp](./amxxeasyhttp/)

AmxxEasyHttp exposes Pawn APIs for HTTP requests and JSON handling.

### [Half-Life Stocks (hlstocks.inc)](./hlstocks/)

Declaration catalog for the community Half-Life Deathmatch Pawn include. See [compatibility and upstream notes](./hlstocks-upstream/) before choosing a build.

### [AddToFullPack Manager](./addtofullpack-manager/)

Garey27’s Pawn API for per-viewer snapshot overrides and separate collision and trace rules. See [the FullPack guide](../guides/amxx-optimize-add-to-full-pack/#when-a-native-module-is-worth-testing) for when to evaluate it.

### [EnvironmentVariables](./environmentvariables/)

Third-party Pawn API to read or change the server process environment. See [how to read a launch setting](../guides/amxx-read-server-environment/) for a practical example.

## Native plugins and SDKs · C/C++

### [Metamod](./metamod/)

The AlliedModders plugin API covers [lifecycle entry points and hook results](./metamod/meta_api/), [game DLL callbacks](./metamod/dllapi/), [engine callbacks](./metamod/enginecallbacks/), [plugin metadata](./metamod/plinfo/) and [utility functions](./metamod/mutil/).

For a first native plugin, use the reference in call order: [engine table handoff](./metamod/h_export/GiveFnptrsToDll/), [query](./metamod/meta_api/Meta_Query/), [attach](./metamod/meta_api/Meta_Attach/), [DLL callback table](./metamod/dllapi/GetEntityAPI2/), and [detach](./metamod/meta_api/Meta_Detach/). Follow the [C++ setup tutorial](../tutorials/metamod-cpp-setup/) for a reproducible starting point.

### [Valve Half-Life SDK](./hlsdk/)

The Valve Half-Life SDK documents the server ABI shared by the engine and the Game DLL. Start with the [engine and Game DLL callback tables](./hlsdk/eiface/) or the [server entity and global types](./hlsdk/progdefs/).

### [ReHLDS](./rehlds/)

ReHLDS covers engine interfaces, hook chains, the engine function table, message management, and the flight recorder.

### [ReGameDLL_CS](./regamedll/)

ReGameDLL_CS covers the Counter-Strike game DLL interface, game and entity hook chains, game functions, and entity wrappers.

## Block Wallhack case study

[Overview and credits](../concepts/block-wallhack/).

- [Block Wallhack version and dependency index](./block-wallhack-versions/)
- [Block Wallhack v8 component index](./block-wallhack-components/)
- [Visibility filter regression matrix](./block-wallhack-test-matrix/)
- [Visibility filter state and diagnostic fields](./block-wallhack-diagnostics/)
- [Block Wallhack evidence and attribution index](./block-wallhack-evidence/)
