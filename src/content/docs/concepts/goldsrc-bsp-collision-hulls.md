---
title: Why a clear ray does not mean a player fits in GoldSrc
description: Read GoldSrc BSP collision hulls and diagnose narrow openings by comparing point, standing, and crouching traces at the same floor height.
---

A map editor or plugin can find a clear path through a low opening and still put a standing player inside the ceiling. The trace did not necessarily fail: it may have tested whether a **point** could pass, rather than whether a **player-sized volume** could pass. The distinction matters for spawn previews, teleport markers, and map tests.

**Credit:** [Kpoluk’s Clipnode Physics on KZ-Rush][kz] connects collision data to what players feel at edges and obstacles. This explanation applies that distinction to one doorway test for map and plugin developers.

## What the BSP stores for collision

A BSP brush model has a point hull and larger collision hulls. In the [pinned ReHLDS loader][loader], hull 0 is built from the BSP nodes and leaves. The larger hulls load collision data from the clipnode lump and use their own starting nodes for each brush model. A clipnode selects a plane and has two children. Traversal chooses which side of that plane the point lies on; a terminal child gives a contents value such as solid or empty.

For an axis-aligned wall, picture the solid boundary moved outward by the hull’s extent. Then the engine can trace the **center** against this displaced boundary instead of testing all corners of a box against the wall at each step. This is a useful mental model for this simple doorway, not a rule for reconstructing arbitrary BSP geometry from rendered faces. See [the trace recursion][trace] for how a segment is split at a plane and [the movement code][movement] for how it selects a hull for a BSP model.

## One doorway, three different answers

Take a flat floor and an opening with 48 units of vertical clearance. Assume plenty of width and no other obstacles. In this ReHLDS example the standing hull is 72 units high and the crouching hull is 36. If the feet are at floor height, the centers are therefore at +36 and +18.

![Side view of a 48-unit opening: a point at height 24 clears it, a standing player and their 72-unit collision box meet the ceiling, and a crouching player inside a 36-unit collision box fits](../../../assets/goldsrc-bsp-doorway-hulls.svg)

| Query | Test height | Expected result in this layout |
| --- | --- | --- |
| Point ray through the opening | +24 | Clear. It does not represent a player. |
| Standing hull through the opening | Center at +36 | Blocked by the ceiling. |
| Crouching hull through the opening | Center at +18 | Clear. The box fits at that floor height. |

The player models are schematic side views. The outlined boxes are the collision hulls, not the visible model or its hitboxes. These are predictions for the illustrated geometry, not captured game results. To reproduce them, build a wide, straight test doorway with a flat floor, then test while standing and crouching from the same approach. For the plugin side, use the [TraceHull clearance probe](../../guides/amxx-check-hull-clearance/) to compare candidate positions without moving a player.

**Wrong:** Use the crosshair ray as the final placement check, or compare standing and crouching hulls at the same center Z. The first has no volume; the second changes the height of the feet.

**Right:** Use the ray to pick a candidate, resolve the intended floor height, and run a hull trace with the matching center. Check the center across the whole route if the player needs to move there, rather than only testing the endpoint. Treat floor support and other placement rules separately.

When reading source, keep the index spaces apart. The [Pawn constants](../../reference/amxx/hlsdk_const/macros-the-hullnumber-paramater-of-engfunc-tracehull-engfunc-tracem-L233/) name API presets (`HULL_HUMAN` for standing, `HULL_HEAD` for crouching). They are not raw indices into `model->hulls`: the pinned player-movement code maps crouching to BSP hull 3. Don’t use hitboxes or visible polygons as a substitute for testing the intended collision hull.

[kz]: https://kz-rush.ru/en/page/clipnode-physics
[loader]: https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/engine/model.cpp#L1087-L1175
[trace]: https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/engine/world.cpp#L730-L825
[movement]: https://github.com/rehlds/ReHLDS/blob/8305936010ccd038af7665a17527df5c53965f58/rehlds/engine/pmovetst.cpp#L232-L259
