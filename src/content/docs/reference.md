---
title: API reference
description: Scope and versioning of the GoldSrc SDK reference.
---

## [AMX Mod X 1.10.0.5490](./amxx/1.10.0.5490/)

The upstream project publishes this build as a prerelease.

Use [plugin_init](./amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/) to initialize a Pawn plugin. The [client_print example](./amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_print/#example) registers a chat command and sends a private reply. To check whether a client has admin flags, see [is_user_admin](./amxx/1.10.0.5490/plugins/include/amxmisc.inc/is_user_admin/).

Every declaration links to its original include file and line in the pinned SDK revision.

## [Metamod 1.21.1-am](./metamod/1.21.1-am/)

The AlliedModders SDK defines the optional [Meta_Init](./metamod/1.21.1-am/metamod/meta_api.h/Meta_Init/) entry point and the [Meta_Query](./metamod/1.21.1-am/metamod/meta_api.h/Meta_Query/) interface negotiation function.

## Native interfaces

- [ReHLDS 3.15.0.896](./rehlds/3.15.0.896/) covers engine interfaces, hook chains, the engine function table, message management, and the flight recorder.
- [ReGameDLL_CS 5.30.0.814](./regamedll/5.30.0.814/) covers the Counter-Strike game DLL interface, game and entity hook chains, game functions, and entity wrappers.

## Third-party AMX Mod X extensions

- [ReAPI 5.29.0.358](./reapi/5.29.0.358/) exposes Pawn natives, forwards, hooks, and constants for ReHLDS, ReGameDLL_CS, and optional modules.
- [AmxxEasyHttp 1.5.0](./amxxeasyhttp/1.5.0/) exposes Pawn APIs for HTTP requests and JSON handling.
