---
title: How MapBalance changes map layouts between rounds
description: Read BlackSignature’s MapBalance source to see how sorted player-count ceilings, round boundaries, and reversible entity changes work together.
---

A map can feel too large for eight players and just right for twenty. You could check population whenever someone joins or leaves and immediately open or close routes. But then a route might disappear during the round, while someone is using it. [MapBalance][repo] treats population as input to a layout decision taken at the round boundary instead.

**Credit:** MapBalance’s [source header][credits] names **BlackSignature** as author; **Giferns** publishes the repository on GitHub. The design worth borrowing is that selecting a layout and applying it are separate operations. Each layout records the changes it owns, and changing layouts deliberately undoes the old one before applying the new one. The source also acknowledges, among others, wopox1337.

This reading covers [the pinned v1.0 source][repo] for Counter-Strike on GoldSrc. The header lists AMX Mod X 1.8.3 or newer and optional ReAPI. It is not a report of an in-game compatibility test.

## Read the number as an upper limit

The loader rejects a threshold below one or below the preceding threshold. The [round callback][round] then scans the sorted array and chooses the **first** mode whose ceiling is at least the effective player count. If no ceiling matches, it chooses the standard map. The count is normally players assigned to a playing team, not just living players or all connected slots; an administrative override can substitute another number. The [counting function][count] excludes HLTV and checks team membership, not whether the player is alive.

In the bundled [`de_dust2.ini`][dust], the two ceilings are 12 and 16. The resulting selection **before cooldown** is:

| Effective count | Requested layout |
| --- | --- |
| 8 or exactly 12 | First custom mode |
| 13 or exactly 16 | Second custom mode |
| 17 | Standard map |

If you accidentally read these thresholds as minimums, the map grows in the wrong order. This is a useful reason to put exact boundary values into docs and tests instead of only testing 8 and 20.

Repeated ceilings are legal, not duplicate entries to discard. The [parser links consecutive equal-ceiling modes][parse] into a cycle. When the already-active mode belongs to the selected group and the change is permitted, the round callback advances the cycle using the active mode's successor. One population band can therefore alternate layouts rather than always selecting its first row. That is a policy choice, separate from checking how many players are in the server.

## Commit at the lifecycle boundary

The plugin [registers a filtered `HLTV` event][register] for the CS new-round callback. At that event it reads the population, runs its extension forwards, applies the count override if present, and selects a requested mode. That is not the same as applying the layout. The [transition branches][round] still check cooldowns for standard-to-custom and custom-to-custom changes; when waiting, the plugin can keep the current layout and separately decide whether to announce it again.

```mermaid
flowchart TD
    A["New round: sample the playing teams"] --> B["Find the first ceiling that fits"]
    B --> C{"Does the chosen transition pass its cooldown?"}
    C -->|No| D["Keep the current layout"]
    C -->|Yes| E["Undo old changes and apply the chosen layout"]
    E --> F["Record the active layout"]
```

The diagram is simplified: an unchanged, non-cycled mode is not reapplied, and the extension forward can stop evaluation before selection. [Cooldown checks][cooldown] support elapsed game seconds or round counts. A successful check updates the corresponding cooldown marker; it is not just a read. Cooldown is also **not hysteresis**: it limits transition frequency, but does not define different up/down thresholds. If a custom plugin must ignore long-lived oscillation around one threshold, encode that policy separately.

Suppose the first round starts with 12 players, the second with 13 and the third with 12 again. A join-triggered implementation might move the map immediately during the first round. A round-boundary implementation only considers the request on the second round. If the cooldown holds, the original layout stays active; when the third round arrives, the input is sampled anew, so nothing forces a stale 13-player decision to run.

## Restore a baseline, don't accumulate mutations

The [initialization pass][spawns] matches configured spawns to map entities by team and original coordinates, then records the entity index and its original yaw. Unresolved spawn entries are logged and removed instead of being consumed by the application loop.

At transition time, [`func_SetMode`][apply] writes absolute configured spawn positions and yaw when enabling a mode, or the captured values when disabling it. It also distinguishes a solid blocker, a trigger, and a visible model; toggling one property is not enough for every entity. For a custom-to-custom switch the old layout is disabled before the new one is enabled. The final application updates the active-mode state and the mode-specific round time. This is ordered mutation, not a transaction with rollback on arbitrary failures.

An original, simplified example: a spawn begins at X = 100. Layout A puts it at X = 140. Layout B never mentions it.

| Implementation | `standard → A → B → standard` |
| --- | --- |
| Apply only the new layout | `100 → 140 → 140 → 140` |
| Undo the old layout, then apply the new one | `100 → 140 → 100 → 100` |

This doesn't require MapBalance's exact classes or configuration format. The same rule works for a co-op staging area, a custom practice route, or a plugin that toggles objective markers. Capture the baseline once, decide what each mode owns, and undo only those changes when leaving a mode. If two plugins write the same property, a saved baseline is not coordination: agree on ownership or delegate all writes to one plugin.

## What to verify on a private map

1. **Boundary and team counts.** Compare 12, 13, 16, and 17. Move someone from a playing team to spectator. A death alone should not remove a playing-team slot from the sample.
2. **Delayed transition.** Cross a boundary mid-round. Verify that layout changes wait for the next new-round callback. With a cooldown in force, cross back before the next permitted change and confirm the earlier candidate isn't applied later.
3. **Restoration.** Choose two layouts that touch different spawns. After A → B, inspect the coordinates and yaw of a spawn touched only by A. On return to standard, compare the affected entities and round time with the starting baseline. Test plugin unload separately: the source's [optional round-time restoration on cleanup][cleanup] is a different path from changing modes.
4. **Map revisions and hooks.** Test the configuration against the exact BSP used in production. A recompiled map may move a spawn enough to invalidate an exact-coordinate match. If another plugin also moves spawns or modifies round time, test their ordering instead of assuming they are independent.

[repo]: https://github.com/Giferns/MapBalance/tree/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b
[credits]: https://github.com/Giferns/MapBalance/blob/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b/addons/amxmodx/scripting/MapBalance.sma#L1-L14
[round]: https://github.com/Giferns/MapBalance/blob/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b/addons/amxmodx/scripting/MapBalance.sma#L1071-L1149
[dust]: https://github.com/Giferns/MapBalance/blob/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b/addons/amxmodx/configs/MapBalance/de_dust2.ini#L1-L2
[count]: https://github.com/Giferns/MapBalance/blob/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b/addons/amxmodx/scripting/MapBalance.sma#L1447-L1468
[parse]: https://github.com/Giferns/MapBalance/blob/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b/addons/amxmodx/scripting/MapBalance.sma#L793-L822
[register]: https://github.com/Giferns/MapBalance/blob/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b/addons/amxmodx/scripting/MapBalance.sma#L397-L403
[cooldown]: https://github.com/Giferns/MapBalance/blob/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b/addons/amxmodx/scripting/MapBalance.sma#L1153-L1179
[spawns]: https://github.com/Giferns/MapBalance/blob/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b/addons/amxmodx/scripting/MapBalance.sma#L879-L955
[apply]: https://github.com/Giferns/MapBalance/blob/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b/addons/amxmodx/scripting/MapBalance.sma#L1194-L1240
[cleanup]: https://github.com/Giferns/MapBalance/blob/ab8bf7ff7c5d96165b660beae7828407dd3a6a6b/addons/amxmodx/scripting/MapBalance.sma#L1632-L1645
