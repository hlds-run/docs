---
title: How Next21Team’s Checkpoints separates map editing from gameplay
description: Follow Psycrow’s AMX Mod X checkpoint editor from live trigger placement to a per-map file, and learn which invariants a reliable save should preserve.
---

A map editor has to distinguish three things: the triggers that exist in the running server, the route stored on disk, and the progress earned by each player. Changing one of them must not silently change the meaning of the others.

[Psycrow’s Checkpoints 0.85][project], published by [Next21Team][team], offers a compact example for Counter-Strike with ReAPI. The [README][readme] credits Psycrow and links the project's own demonstration. This explanation follows the pinned implementation, not a local game capture. The interesting part is its in-game editing boundary, rather than the lap state machine covered in [Kart Racing](../next21-kart-racing-checkpoint-state/).

## A route is an ordered configuration, not a BSP edit

On initialization the plugin [loads a file for the current map][load], at `next21_checkpoints/<mapname>.ini` under the AMX Mod X configuration directory. Each record contains a position and one angle. The parser creates checkpoints in the order it reads them, up to 32. The original BSP is unchanged.

[Creating a checkpoint][create] allocates an entity, gives it a dedicated classname, model and trigger bounds, then registers its touch callback. In this implementation the trigger is a cube with half-extents of 45 units. The array of entity indices is the runtime route. The [finish appearance][finish] is derived from the last array position, so removing the final checkpoint promotes the preceding one automatically.

That separation is useful: a mapper can adjust a route on a running test server without recompiling the map. The model and the trigger remain different concerns, even if they share the same position; the visible model need not occupy the entire touch volume.

## Editing pauses progress, not the entire server

The administrative menu can append a checkpoint at the aimed location, delete the last entry, remove the route or save it. The [editor][edit] adds a vertical offset and uses the editor's view yaw for the placement. It warns if its standing-player hull check detects an occupied destination.

After a successful addition or a removal, the editor sets a shared changed flag. The [touch handler][touch] returns immediately while that flag is set or the round is ending. The last successful progress index is normally used to reject repeated or backwards touches; after the save action, the editor resets those indices and the finish count.

~~~mermaid
flowchart TD
  accTitle: Checkpoint editing and the gameplay progress boundary
  A["Saved per-map route"] --> B["Runtime trigger list"]
  B --> C{"Admin changes route?"}
  C -->|"No"| D["Accept eligible player touches"]
  C -->|"Yes"| E["Changed route in memory"]
  E --> F["Ignore checkpoint touches"]
  E --> G["Save route"]
  G --> H["Reset player progress"]
  H --> D
  G --> A
~~~

This is a diagram of the source's intended edit-and-save flow. It is not a guarantee of transactional persistence. In particular, the touch guard is not a global pause: the separate [spawn and retry callbacks][spawn] also need attention if an editor is allowed to change the route mid-round.

There is a subtle reason to reset progress. Suppose the last checkpoint has index 2 and a player has reached it. Deleting it and adding a different checkpoint at index 2 means the old player's progress now refers to a different world location. A numeric index is only meaningful within the same route revision.

## A saved route must round-trip

The pinned [writer][save] reads each checkpoint's origin and angles, deletes the old file, and writes the records in order. The loader uses the stored angle as yaw when constructing a new entity. Two details are worth checking before reusing this design:

- Creation stores yaw in angle element 1; the writer serializes element 2 instead. Those are different components. A pose with yaw 90 and roll 0 would be written with 0 in the angle field.
- The writer returns 0 regardless of whether an individual write succeeded; the save handler interprets 0 as success, clears the changed flag and resets progress. It does not keep the previous file available during writing.

For your own editor, keep the good dirty-state boundary, but make the commit to disk a real decision. Build and validate the ordered pose records first. Write them to a temporary file next to the destination and check the operation results, then replace the saved file using a checked filesystem operation. If that fails, keep the previous file and leave the draft marked as changed. Only after a verified save should gameplay observe the new route revision and reset its progress. The AMX Mod X [file API](../../reference/amxx/file/) provides the file operations; replacement semantics depend on the target filesystem, so test the failure path on your server rather than assuming atomicity.

| Tempting shortcut | Better invariant |
| --- | --- |
| Store the runtime entity index in the file. | Store position and yaw; recreate the runtime entity on load. |
| Let players earn rewards while route indices are being reassigned. | Admit touches only for a committed route revision. Recheck pending recovery work against that revision too. |
| Clear the changed flag after the save function returns, regardless of result. | Keep the old file and draft until a checked write and replacement succeed. |
| Trust an enabled menu item as the only bounds check. | Recheck count and permission in the handler, because another editor may have changed the list. |

## Test the boundary on a private map

Use a test server with three checkpoints and back up its configuration before experimenting. These are source-derived checks and expected observations, not results from an in-game run.

| Action | What to verify |
| --- | --- |
| Save three distinct positions with different nonzero yaws, then reload the map. | Order and XYZ should match; compare the angles too. The pinned writer's yaw/roll mismatch can be detected this way. |
| Remove the final checkpoint. | The previous checkpoint becomes the finish and unsaved edits suppress new touch rewards. |
| Save an edited route while a player already has progress. | In the pinned plugin the accepted save action clears prior progress; the new route must not inherit the previous route's indices. |
| Test a failed write in an isolated configuration directory. | A hardened editor must preserve the previous file, report failure and remain changed. The pinned writer lacks this success boundary. |

For a safer recovery spot, use the [hull-clearance guide](../../guides/amxx-check-hull-clearance/) rather than assuming that a trigger center has room for a player. [Classic Blockmaker](../amxx-blockmaker-necro/) shows another way to keep editor geometry independent of the BSP.

[project]: https://github.com/Next21Team/Checkpoints/tree/33ea1128d0c28b577399074c70bef883eb5ed1b6
[team]: https://github.com/Next21Team
[readme]: https://github.com/Next21Team/Checkpoints/blob/33ea1128d0c28b577399074c70bef883eb5ed1b6/README.md
[load]: https://github.com/Next21Team/Checkpoints/blob/33ea1128d0c28b577399074c70bef883eb5ed1b6/addons/amxmodx/scripting/next21_checkpoints.sma#L104-L177
[create]: https://github.com/Next21Team/Checkpoints/blob/33ea1128d0c28b577399074c70bef883eb5ed1b6/addons/amxmodx/scripting/next21_checkpoints.sma#L179-L248
[finish]: https://github.com/Next21Team/Checkpoints/blob/33ea1128d0c28b577399074c70bef883eb5ed1b6/addons/amxmodx/scripting/next21_checkpoints.sma#L250-L266
[save]: https://github.com/Next21Team/Checkpoints/blob/33ea1128d0c28b577399074c70bef883eb5ed1b6/addons/amxmodx/scripting/next21_checkpoints.sma#L268-L296
[edit]: https://github.com/Next21Team/Checkpoints/blob/33ea1128d0c28b577399074c70bef883eb5ed1b6/addons/amxmodx/scripting/next21_checkpoints.sma#L324-L393
[spawn]: https://github.com/Next21Team/Checkpoints/blob/33ea1128d0c28b577399074c70bef883eb5ed1b6/addons/amxmodx/scripting/next21_checkpoints.sma#L425-L471
[touch]: https://github.com/Next21Team/Checkpoints/blob/33ea1128d0c28b577399074c70bef883eb5ed1b6/addons/amxmodx/scripting/next21_checkpoints.sma#L475-L552
