---
title: How newer AMX Mod X block editors differ from Blockmaker
description: Compare classic Blockmaker with FLWL’s HNS editor and the 2026 Bollnas changes by layout files, snapping, collision, and behavior.
---

Two AMX Mod X block editors can look familiar in game and still differ where it matters: what they save, how they fit blocks together, and what happens when a player lands on one. [Necro's Blockmaker v4.01](../amxx-blockmaker-necro/) is the historical baseline. The comparisons below are from pinned Counter-Strike 1.6 Pawn source, not SourceMod plugins and not installation recommendations.

## Compare the editing model, not the version number

| Project | Layout and type model | Placement and gameplay |
| --- | --- | --- |
| Necro's Blockmaker v4.01 | Per-map text rows with a stable type character and positional fields. | Six face probes snap blocks to neighbors; the built-in type controls the effect. |
| [FLWL's HNS Block Maker][flwl], April 2019 source | [Named builds][flwl-builds] allow multiple layouts for the same map. [Structured records][flwl-storage] preserve block properties and edit metadata. | A [configurable nudge step][flwl-nudge] gives deliberate movement increments separately from [neighbor snapping][flwl-snap]. |
| [Bollnas Course maker snapshot][bollnas], July 2026 changes in nohachi's repository | A [per-map `.BCM` file][bcm-path] holds [positions, angles, size, and up to four property fields][bcm-record]. The [type enum and parallel tables][bcm-types] are still compiled into the plugin. | [Face snapping][bcm-snap] is recognizable from the classic editor. A [pole rotation fix][pole-commit] updates collision bounds as well as the model angles. |

FLWL's “grid size” controls how far a nudge moves a selection. It doesn't mean that every point picked by aiming is automatically placed on a global grid. That's a different tool from a snap gap, which is the spacing left between adjacent faces. Having both controls helps when you need either exact manual spacing or a block aligned to an existing course.

~~~mermaid
flowchart TD
  accTitle: Rotating only the model leaves collision in the old orientation
  A["Rotate a narrow pole"] --> B["Model-only change"]
  B --> C["Visual pose changes; collision remains on old axis"]
  A --> D["Model plus bounds change"]
  D --> E["The long collision dimension follows the new axis"]
~~~

## Why the implementation matters

**A pole needs its collision to turn with the model.** Bollnas [cycles the pole through three axes][bcm-rotate] and moves the long dimension in its collision bounds to the corresponding axis. Rotating only the model can make a narrow pole look right while players still collide with its old shape. That's a gameplay fix, not simply a new model.

**Contact rules are part of the block's data.** The Bollnas [touch switch][bcm-touch] reads an entity's type and checks its fourth property before applying many effects. A value of zero permits contact without standing on the block; the default path checks whether the block is the player's ground entity. A new effect still belongs in the code and its type tables. More parameters don't imply a runtime registry for external block types.

**Autosave changes when a layout is written, not its format.** The July 2026 [autosave change][autosave-commit] adds a [toggle and repeating task][autosave] that use the same writer as manual saves. The [source interval][interval] is ten seconds. Back up the layout before evaluating an editor change: this writer opens the same destination for writing, not a new numbered revision. Likewise, FLWL and Necro both use a `.bm` suffix, but FLWL's named, structured records aren't evidence that a classic layout can be loaded unchanged.

The July 2026 date comes from specific Bollnas changes recorded in Git, not from a new tagged release or a claim that the project is currently maintained. The source identifies **Reverse** in the Bollnas plugin’s author field; **nohachi** published the inspected update. FLWL's source is useful for a different reason: its earlier named builds show that multiple layouts per map and precise editing already existed before that update.

## Keep the last good layout when a save fails

**Don't** open the only good layout with `"wt"` before you know the new layout can be written. Opening it for writing truncates the previous contents. An interrupted save can leave a file that exists and even starts with valid block rows, but ends halfway through the course.

**Do** write to a temporary file next to the destination. Check the writes, close the file, and validate the saved rows against the expected format and count before making the file visible to the loader. On a server that must support both Linux and Windows, publish to a **new, unused revision name** and keep the previous revision. Keep one writer per layout so two saves cannot choose the same revision. Have the loader select the newest valid revision and ignore temporary files. Test by interrupting a save after a few rows: the previous complete layout should still load.

The call is `rename_file(temporaryPath, revisionPath, 1)`: **existing file first, new path second**. Check its return value before reporting success. [AMX Mod X 1.10’s implementation][amxx-rename] calls `rename` on POSIX and [`MoveFileA`][windows-move] on Windows. The latter fails if the destination file already exists. Deleting the old layout just to make the rename work reintroduces the failure window that the temporary file was meant to avoid.

[flwl]: https://github.com/FLWL/amxmodx-scripts/tree/cbcea8d5539bb791e775341d482b4975ed9d26e3/hidenseek/blockmaker
[bollnas]: https://github.com/nohachi/bollnas-blockmaker-enchances/commit/935e3af0afd2d9c52f3cf310ed9e74b09ce1d22b
[pole-commit]: https://github.com/nohachi/bollnas-blockmaker-enchances/commit/40dc9d4fd6df99a50697693fcdfb1f30d5ea58bf
[autosave-commit]: https://github.com/nohachi/bollnas-blockmaker-enchances/commit/d6a491bebc8ee515bcaf10ddfdc0afbaf7db1c9e
[flwl-builds]: https://github.com/FLWL/amxmodx-scripts/blob/cbcea8d5539bb791e775341d482b4975ed9d26e3/hidenseek/blockmaker/blockmaker.sma#L6098-L6149
[flwl-storage]: https://github.com/FLWL/amxmodx-scripts/blob/cbcea8d5539bb791e775341d482b4975ed9d26e3/hidenseek/blockmaker/blockmaker.sma#L5687-L5739
[flwl-nudge]: https://github.com/FLWL/amxmodx-scripts/blob/cbcea8d5539bb791e775341d482b4975ed9d26e3/hidenseek/blockmaker/blockmaker.sma#L2791-L2834
[flwl-snap]: https://github.com/FLWL/amxmodx-scripts/blob/cbcea8d5539bb791e775341d482b4975ed9d26e3/hidenseek/blockmaker/blockmaker.sma#L4727-L4806
[bcm-path]: https://github.com/nohachi/bollnas-blockmaker-enchances/blob/935e3af0afd2d9c52f3cf310ed9e74b09ce1d22b/bollnas_blockmaker.sma#L740-L757
[bcm-record]: https://github.com/nohachi/bollnas-blockmaker-enchances/blob/935e3af0afd2d9c52f3cf310ed9e74b09ce1d22b/bollnas_blockmaker.sma#L5497-L5538
[bcm-types]: https://github.com/nohachi/bollnas-blockmaker-enchances/blob/935e3af0afd2d9c52f3cf310ed9e74b09ce1d22b/bollnas_blockmaker.sma#L248-L303
[bcm-snap]: https://github.com/nohachi/bollnas-blockmaker-enchances/blob/935e3af0afd2d9c52f3cf310ed9e74b09ce1d22b/bollnas_blockmaker.sma#L5268-L5348
[bcm-rotate]: https://github.com/nohachi/bollnas-blockmaker-enchances/blob/935e3af0afd2d9c52f3cf310ed9e74b09ce1d22b/bollnas_blockmaker.sma#L4152-L4227
[bcm-touch]: https://github.com/nohachi/bollnas-blockmaker-enchances/blob/935e3af0afd2d9c52f3cf310ed9e74b09ce1d22b/bollnas_blockmaker.sma#L1150-L1198
[interval]: https://github.com/nohachi/bollnas-blockmaker-enchances/blob/935e3af0afd2d9c52f3cf310ed9e74b09ce1d22b/bollnas_blockmaker.sma#L154-L161
[autosave]: https://github.com/nohachi/bollnas-blockmaker-enchances/blob/935e3af0afd2d9c52f3cf310ed9e74b09ce1d22b/bollnas_blockmaker.sma#L5419-L5469

[amxx-rename]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/file.cpp#L1009-L1037
[windows-move]: https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefilea
