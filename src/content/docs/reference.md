---
title: API reference
description: Scope and versioning of the GoldSrc SDK reference.
---

## AMX Mod X plugins · Pawn

### [AMX Mod X 1.10.0.5490](./amxx/1.10.0.5490/)

The upstream project publishes this build as a prerelease.

Use [plugin_init](./amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/) to initialize a Pawn plugin. The [client_print example](./amxx/1.10.0.5490/plugins/include/amxmodx.inc/client_print/#example) registers a chat command and sends a private reply. To check whether a client has admin flags, see [is_user_admin](./amxx/1.10.0.5490/plugins/include/amxmisc.inc/is_user_admin/).

Every declaration links to its original include file and line in the pinned SDK revision.

### [ReAPI 5.29.0.358](./reapi/5.29.0.358/)

ReAPI exposes Pawn natives, forwards, hooks, and constants for ReHLDS, ReGameDLL_CS, and optional modules.

### [AmxxEasyHttp 1.5.0](./amxxeasyhttp/1.5.0/)

AmxxEasyHttp exposes Pawn APIs for HTTP requests and JSON handling.

## Native plugins and SDKs · C/C++

### [Metamod 1.21.1-am](./metamod/1.21.1-am/)

The AlliedModders plugin API covers [lifecycle entry points and hook results](./metamod/1.21.1-am/metamod/meta_api.h/), [game DLL callbacks](./metamod/1.21.1-am/metamod/dllapi.h/), [engine callbacks](./metamod/1.21.1-am/metamod/enginecallbacks.h/), [plugin metadata](./metamod/1.21.1-am/metamod/plinfo.h/) and [utility functions](./metamod/1.21.1-am/metamod/mutil.h/).

### [Valve Half-Life SDK 2024-10-02](./hlsdk/2024-10-02/)

The Valve Half-Life SDK documents the server ABI shared by the engine and the Game DLL. Start with the [engine and Game DLL callback tables](./hlsdk/2024-10-02/engine/eiface.h/) or the [server entity and global types](./hlsdk/2024-10-02/engine/progdefs.h/).

### [ReHLDS 3.15.0.896](./rehlds/3.15.0.896/)

ReHLDS covers engine interfaces, hook chains, the engine function table, message management, and the flight recorder.

### [ReGameDLL_CS 5.30.0.814](./regamedll/5.30.0.814/)

ReGameDLL_CS covers the Counter-Strike game DLL interface, game and entity hook chains, game functions, and entity wrappers.
