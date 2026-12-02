---
title: Guides
discussion: docs/guides
description: Choose an SDK for your GoldSrc server project.
---

- [Your first AMX Mod X plugin](./amxx-first-plugin/) compiles a Pawn chat command and checks it on a test server.
- [Keep AMX Mod X state tied to a player session](./amxx-player-session-state/) prevents stale state and delayed callbacks from affecting the next player in a reused slot.
- [Your first Metamod plugin](./metamod-first-plugin/) builds the native stub and adds an initialization callback.

Use the [API reference overview](../reference/) to choose an SDK version and inspect its declarations.

## Practical recipes

- [Read AMX Mod X cvars after configuration loads](./amxx-read-cvars-after-configs/) to initialize from the configured value.
- [Restrict an AMX Mod X console command to admins](./amxx-restrict-admin-commands/) and test effective access flags.
- [Find the entity under a player's crosshair](./amxx-find-entity-under-crosshair/) without treating a tunnel wall or a miss as a selectable entity.
- [Close and free a dynamic AMX Mod X menu](./amxx-menu-handle-lifetime/) on exit, timeout, replacement, or disconnect.
- [Check an HTTP health endpoint from an AMX Mod X plugin](./amxx-check-http-response/) and distinguish transport, HTTP, and payload failures.
