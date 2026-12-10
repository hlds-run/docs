---
title: Diagnose edict exhaustion on a GoldSrc server
description: Use counts from a private test server to distinguish a heavy map, entities that accumulate, and short-lived allocation pressure after a ReHLDS no-free-edicts error.
---

Use this guide if your server console logged `ED_Alloc_internal: no free edicts`. An edict is a slot the engine uses to track an entity. This error says that the engine couldn't provide a slot for a new entity; the last plugin or subsystem in the log may simply be the one that asked for it. Preserve the logs before restarting. Do the comparisons below on a private copy of the server, not during a public match.

## 1. Capture the context before changing the setup

- Save the full error, map name, approximate time since map load, and player count. Record whether the map had just started or was already in rotation.
- Copy the engine build, game DLL version, output of `meta list` and `amxx plugins`, and the relevant startup options. Keep that baseline with the logs so you can change one thing at a time.
- Restore service with your last known-good map and configuration if needed. A restart can clear the symptom without showing what caused it.

~~~mermaid
flowchart TD
  accTitle: Choose a diagnostic comparison from the shape of the entity count
  A["Capture a map baseline and samples across normal rounds"] --> B{"What does the count do?"}
  B -->|High at startup| C["Compare with a known-good map using the same configuration"]
  B -->|Rises after each round| D["Inspect who owns entities that persist into the next round"]
  B -->|Returns to baseline| E["Check aggregate lifecycle data for short bursts"]
  C --> F["On staging, change one setting or plugin and compare again"]
  D --> F
  E --> F
~~~

## 2. Compare like-for-like snapshots

Record the count after the map and its plugins have finished initializing, then at the same point in several ordinary rounds. If you already collect class-level entity counts, keep the top classes beside the total. If you maintain a server-only diagnostic plugin, `engfunc(EngFunc_NumberOfEntities)` gives you the count and `global_get(glb_maxEntities)` gives you the configured capacity, both through Fakemeta. See [the trace behind the count](../goldsrc-trace-fakemeta-ham-calls/) and the [global_get reference](../../reference/amxx/fakemeta/global_get/). Log on demand or at a modest interval; don't print every allocation or sample on every frame.

| Observation | Next check |
| --- | --- |
| High on one map as soon as it loads | Compare with a known-good map on the same server build and plugin set. Check map-specific configs as well as entities built into the map. |
| The low point rises across otherwise similar rounds | Find which class is growing, then trace its owner and expected cleanup. A class name is a clue; more than one component can create the same class. |
| Counts return to baseline, but the error still occurred | Look at existing aggregate allocation and removal data around the original timestamp. Sparse sampling can miss brief changes. |

For example, in a **fictional** run with comparable player counts, low points of 580, 665, and 750 suggest investigating what remains between rounds. Three low points near 580, even with brief higher readings, call for examining what happened between samples rather than assuming a leak.

## 3. Read the count as a trend, not as slots left

In the [pinned ReHLDS implementation][count], the active count excludes the world at index zero and counts records not marked free. [The allocator][allocator] also skips the reserved player range when looking for reusable non-player slots, and a freed slot may not be immediately eligible for reuse. Capacity minus active count is therefore not a reliable count of immediately allocatable slots. `num_edicts` is the size of the slot range the engine has reached, not the number of live entities.

This describes the cited ReHLDS build. Verify the behavior for the exact engine you operate rather than assuming that every GoldSrc build has the same limit. On this ReHLDS revision, [map startup][startup] initializes the capacity from [the mod, launch options, and player slots][capacity]. Treat any capacity change as a separate staging test, not a way to confirm that cleanup works.

## 4. Verify the fix before returning to production

Keep the map, configuration and observed game phase comparable. Disable one suspect feature, or deploy just its cleanup fix, on the private copy and compare with the baseline. For entities your plugin owns, review creation and cleanup together: normal completion, round reset, disconnect when applicable, and map change. Don't delete entities by class name as a blanket fix; the map or another plugin may still own them.

A useful verification log shows the before and after counts at the same points across multiple rounds, normal gameplay still working, and no new allocation errors in that observation window. If the count keeps climbing or there are still failures, keep the known-good configuration in production and record the next suspect separately.

Background: [an AlliedModders community report of the error](https://forums.alliedmods.net/archive/index.php/t-350134.html). The source links below describe the engine behavior; the report is not evidence that your server has the same cause.

[count]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_cmds.cpp#L1574-L1584
[allocator]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/pr_edict.cpp#L44-L75
[startup]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/sv_main.cpp#L6377-L6385
[capacity]: https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/engine/common.cpp#L2490-L2506
