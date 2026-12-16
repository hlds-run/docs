---
title: "Build a compatibility matrix for a GoldSrc filter"
description: "Check camera, spectator, map, and gameplay integrations with a repeatable comparison."
---

Use a private server you control and ordinary game clients. Compatibility means more than the plugin loading. Test exact game, engine, AMX Mod X, and plugin revisions. Do not fill in unsupported combinations by inference.

| Scenario | What to compare with baseline |
| --- | --- |
| Alive, first-person view | Correct actors and sounds throughout a short repeatable route |
| Spectator following a player | Start following, switch target, return to free view |
| Plugin-controlled camera | Attach, change target, restore normal view, then disconnect |
| Respawn plugin | Die, respawn, reconnect, and change the map |
| Transparent brush or narrow aperture | Inspect the expected scene in both directions |
| Audio changes | Test ordinary footsteps and weapon feedback without stacking candidate changes |

For each row, give two ordinary clients explicit roles and record the map, starting state, plugins enabled, expected result, and actual result. Treat missing data as unknown. [chaves asked about a spectator-overlay conflict](https://forums.alliedmods.net/showthread.php?p=2363517#post2363517), but that question alone does not establish a conflict.

[ot_207’s camera note](https://forums.alliedmods.net/showthread.php?p=905038#post905038) gives a version-dependent cooperation mechanism after another plugin changes the view. The engine camera and a cooperating plugin's current view can have different update paths. For new integrations, call an optional adapter only when its API exists and also test the absent-adapter case. Restore normal view state or clear the observer association on disconnect. If a combined test fails, reproduce with each component alone before assigning ownership.

Back to the [Block Wallhack series](../../concepts/block-wallhack/).
