---
title: Guides
discussion: docs/guides
description: Solve a specific GoldSrc plugin development problem.
---

These how-to guides solve specific problems in a plugin you are already building. To learn from scratch, begin with [Tutorials](../tutorials/). For the underlying models, see [Concepts](../concepts/).

## Practical recipes

- [Send a delayed AMX Mod X message to the right player](./amxx-player-session-state/) even if someone else takes the same slot.
- [Read AMX Mod X cvars after configuration loads](./amxx-read-cvars-after-configs/) to initialize from the configured value.
- [Restrict an AMX Mod X console command to admins](./amxx-restrict-admin-commands/) and test effective access flags.
- [Find the entity under a player's crosshair](./amxx-find-entity-under-crosshair/) without treating a tunnel wall or a miss as a selectable entity.
- [Close and free a dynamic AMX Mod X menu](./amxx-menu-handle-lifetime/) on exit, timeout, replacement, or disconnect.
- [Check an HTTP health endpoint from an AMX Mod X plugin](./amxx-check-http-response/) and distinguish transport, HTTP, and payload failures.

Look up exact declarations in the [API Reference](../reference/).
