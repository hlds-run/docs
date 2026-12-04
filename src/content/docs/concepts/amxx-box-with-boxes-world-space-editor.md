---
title: How Box With Boxes makes an in-world editor in GoldSrc
description: See how Mistrick's work-in-progress plugin separates draggable handles, a rendered outline, and a typed gameplay trigger.
---

[Mistrick's Box With Boxes][project] is a work-in-progress AMX Mod X project that lets an administrator edit map volumes from inside the game. It isn't a screen-space overlay or a map compiler. The interesting part is how it uses the space where you play as the space where you edit. This walkthrough describes [the pinned 0.2.2 source][version], not an in-game compatibility test. All four upstream Pawn scripts compiled without warnings in AMX Mod X 1.10.0.5490; the editor itself was not tested in a live game.

## One zone, three representations

| Representation | What it does |
| --- | --- |
| [Trigger volume][trigger] | An invisible entity set to [`SOLID_TRIGGER`][solid-trigger]. It stores the box's dimensions and type, and receives touch events; it is not itself a solid wall. |
| [Wireframe][wireframe] | The editor draws the twelve edges and a diagonal with temporary beams. A [type lookup][color] sets the color, so adjacent volumes can be distinguished without guessing which rule they represent. |
| [Corner and center handles][handles] | Small sprite entities are trace targets. The selected box also has a [center handle][center]. A corner is for resizing an axis-aligned box; the center handle is for moving it without resizing it. |

The editor uses an [administrator menu][menu] for commands such as creating, selecting, changing the type of, or deleting a volume. It uses aiming and attack input for placement. A [post-`FM_TraceLine`][fm-traceline] [callback][pick] inspects which entity was hit, highlights edit handles, and picks one up when attack is pressed. Once a handle is held, [`FM_PlayerPreThink`][fm-prethink] [also checks][prethink] for continued input or release. The [movement code][move] starts from the player's eye position and tracks a distance along their view direction; Use and Reload change that distance. A [separate trace][wall] limits the desired handle position against the world. That is a placement aid, not a check that the entire resized volume is clear of walls.

![Conceptual top view of editor handles: a corner can move while its opposite stays fixed; moving the center translates the whole box.](../../../assets/box-with-boxes-editor-handles.svg)

The eight corners encode which end of each axis they occupy. Flipping the three corner bits selects the opposite corner (for example, `001` becomes `110`). For a resize the [update code][resize] sorts the two points independently on each axis, computes their midpoint, and converts the bounds to offsets from that midpoint before passing them to [`entity_set_origin`][set-origin] and [`entity_set_size`][set-size]. Dragging the center instead [moves the origin and relocates the handles][translate]. At grab time the editor [records the old bounds][undo-push], so undo restores a drag as one action rather than stepping through every update.

## What survives edit mode, and what is unfinished?

The [touch logic][touch] records new contacts and checks for departures separately from the outline. Add-ons can use [the public API][api] to attach behavior to the same geometry; the [blocking-zone example][blocking] applies its own team policy rather than making every volume physically solid. An optional [storage plugin][storage-load] reads a per-map INI and [rewrites it at plugin shutdown][storage-save]. The file describes the volume, not the editor's sprite entities or undo history.

This pin has prototype limits. Starting or stopping edit mode [creates or removes handles for all boxes][edit-mode], and undo reads a [single shared history][undo-pop]. The [outline sender][beam-message] uses [`MSG_PVS`][pvs] from each beam's start point, rather than sending only to the editor. That scopes traffic by visibility but doesn't make the tools private or multiplayer-safe. Also, the [type menu][type-menu] changes the type string but not the stored index that touch callbacks read, and a type-change forward is still a TODO. A new editor can keep the geometry/behavior split while making editor ownership explicit and updating all representations of a type together.

[project]: https://github.com/Mistrick/BoxWithBoxes/tree/bd255868c4149c40b0e997e31a28cef9fdcd4bcb
[version]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L1-L21
[trigger]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L535-L569
[wireframe]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L711-L734
[color]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L751-L773
[handles]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L572-L621
[menu]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L253-L289
[wall]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L847-L877
[move]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L879-L944
[resize]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L945-L991
[translate]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L994-L1009
[undo-push]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L1047-L1075
[touch]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L1127-L1172
[edit-mode]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L492-L521
[undo-pop]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L1086-L1123
[type-menu]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L467-L489
[api]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/include/box_with_boxes.inc#L15-L63
[blocking]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_blocking_zones.sma#L20-L47
[storage-load]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_storage.sma#L32-L52
[storage-save]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_storage.sma#L117-L171
[beam-message]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/include/box_with_boxes_stocks.inc#L43-L68
[solid-trigger]: ../../reference/amxx/hlsdk_const/macros-pev-entity-pev-solid-values-L109/#solid_trigger
[fm-traceline]: ../../reference/amxx/fakemeta_const/enum-L398/#fm_traceline
[fm-prethink]: ../../reference/amxx/fakemeta_const/enum-L398/#fm_playerprethink
[set-origin]: ../../reference/amxx/engine/entity_set_origin/
[set-size]: ../../reference/amxx/engine/entity_set_size/
[pvs]: ../../reference/amxx/message_const/macros-destination-types-for-message-begin-L22/#msg_pvs
[center]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L645-L667
[pick]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L797-L835
[prethink]: https://github.com/Mistrick/BoxWithBoxes/blob/bd255868c4149c40b0e997e31a28cef9fdcd4bcb/addons/amxmodx/scripting/box_with_boxes.sma#L777-L796
