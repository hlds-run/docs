---
title: How Necro’s Blockmaker turns a map into a course editor
description: Follow a block from crosshair placement and face snapping to gameplay behavior and a saved per-map layout.
---

[Necro's Blockmaker][project] lets a Counter-Strike 1.6 server operator lay out a course while standing in it. The [original AlliedModders release][release] dates to July 2007; this walkthrough uses the [v4.01 source][source]. A block isn't just a model: it has placement, collision and behavior, and the plugin can restore it independently of the map's BSP. [The release notes][credit] credit FatalisDK's Bunnyhop Course Maker as inspiration.

## Aiming supplies the position; snapping supplies alignment

The [commands][commands] separate picking a tool from direct manipulation: `/bm` opens the menu, while holding the key bound to `+bmgrab` grabs a block and releasing it drops the block. When creating a block the [placement code][create] starts at the crosshair's hit position and adds a vertical offset. A block already being held follows a [point along the view direction][move] at the stored grab distance, plus a grab offset. That preserves the point where it was grabbed rather than jumping the block's center onto the ray. See [How grab plugins move entities](../amxx-grab-depth-and-movement/) for the general interaction model.

The [snap routine][snap-probe] makes six short traces from the proposed block's faces. If it finds a suitable neighboring block, it [aligns to that block's center on the other two axes][snap-align] and places the faces next to one another on the hit axis, allowing for the sizes of both blocks and an optional gap. This is **neighbor snapping**, not rounding every coordinate to a fixed grid. The distinction matters when extending an existing course: the neighbor's placement, not a global origin, determines the new alignment.

~~~mermaid
flowchart LR
  accTitle: Placement, neighbor snapping, behavior and persistence are separate steps
  A["Aim supplies desired point"] --> B["Apply grab depth and retained offset"]
  B --> C["Six face probes look for neighbors"]
  C --> D["Align adjacent faces and size"]
  D --> E["Block type controls contact behavior"]
  D --> F["Save type and pose in map layout"]
~~~

## A block is a game rule as well as a piece of geometry

The [type enum and menu names][types] form a built-in catalog. Runtime code reads a block's type from an entity field; the [Engine `pfn_touch` forward][touch-doc] is one input to the behavior. For example, the [touch handler][touch] schedules a bunnyhop platform to become non-solid after contact rather than deleting it. Other rules use a [downward check at the player's feet][feet]. A touch from the side and a player standing on top are different gameplay events even if they involve the same block.

Models can be customized in [the model configuration][models]. That's separate from registering a new game rule: defining a different model doesn't add a new behavior. A developer extending this version must account for the game logic, the menu entry and the identifier used when saving and loading.

## Saving the course, not changing the map

The [save path][save-path] is `<amxx basedir>/blockmaker/<map>.bm`. A typical [saved block row][save-row] contains a type character, position, angles and size. The [loader][load-row] maps those characters to block types and recreates entities; a row's character isn't the on-screen name or necessarily the enum's position. For instance, the stored code for No Fall Damage is `I`, even though the displayed type appears earlier in the menu. The same file can also store [linked teleporter endpoints][teleport]. No BSP recompilation is involved.

That separation is what made Blockmaker useful for iterative course design: edit and test where players will jump, then save the arrangement as data. It also makes the layout format a compatibility boundary. Two plugins can show similar menus and still interpret the same row differently. See [How newer AMX Mod X block editors differ](../amxx-modern-blockmaker-editors/) for concrete examples.

[project]: https://github.com/placey19/blockmaker/tree/690d15604237c17102a2e236fd492ee468153064
[touch-doc]: ../../reference/amxx/engine/pfn_touch/
[models]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/configs/blockmaker_models.ini
[source]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L1-L14
[commands]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L377-L388
[create]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L4615-L4630
[move]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L3933-L3958
[snap-probe]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L5474-L5543
[snap-align]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L5545-L5568
[types]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L276-L337
[touch]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L886-L932
[feet]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L1220-L1309
[save-path]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L429-L442
[save-row]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L5593-L5612
[load-row]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L5778-L5806
[teleport]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/scripting/blockmaker_v4.01.sma#L5615-L5634
[release]: https://forums.alliedmods.net/showthread.php?p=504608
[credit]: https://github.com/placey19/blockmaker/blob/690d15604237c17102a2e236fd492ee468153064/cstrike/addons/amxmodx/blockmaker_readme.txt#L1-L5
