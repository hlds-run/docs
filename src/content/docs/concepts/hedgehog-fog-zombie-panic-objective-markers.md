---
title: How Zombie Panic projects a waypoint onto the near side of a wall
description: See how Hedgehog Fog separates objective eligibility from per-viewer world-sprite projection, using a button anchor, five traces, and snapshot overrides.
---

The [Objective Marks plugin][marks] in **Hedgehog Fog’s CS Zombie Panic** does something the [custom crosshair](../hedgehog-fog-zombie-panic-sprite-crosshair/) does not: it creates a real world sprite with a target position. Its most interesting choice is to let clients see different projected positions for the same marker without moving the underlying entity. The objective plugin tells the kit *who* should see it; the kit decides *where* it belongs in each client's snapshot.

This is the verified objective marker candidate, not confirmation that every supply-box-looking icon in the mod uses it. At [the pinned CS Zombie Panic 1.5.3 revision][zp] the code marks human-only buttons in Objective mode, using [`objective_mark.spr`][asset], not an arbitrary crate, pickup or the crosshair. This analysis uses [Modding Kit 1.0.4][kit] and has not been tested in-game.

## Start with the objective, not the sprite

When Objective mode activates, the mod searches custom button entities and keeps those tagged human-only. It asks `Ham_BodyTarget` for the button’s world anchor rather than guessing that its entity origin is the desired display point. It gives the Kit a 24×24 nominal frame, a sprite scale of `24 / 128 = 0.1875`, stores the button as the marker's owner, and sets its render amount to 50. The [Kit creates a non-solid entity][entity]: the sprite indicates the button without becoming a physical obstacle.

The mod [checks eligibility][policy] on player spawn and in a repeating one-second pass: marks must be enabled, the viewer alive and on the Survivors team, and the linked button usable by that viewer. It asks the [same `IsUsable` method][button] that the button uses before performing its action. This neatly prevents two sets of rules from drifting: a locked master or a button in motion can affect both the action and its marker. It does not imply immediate eligibility updates on every button state change.

## Keep the anchor fixed and project a viewer-specific copy

For an eligible player the [Kit uses eye position and view cone][project]. It substitutes 90° for an unset FOV and optionally offsets the eye by velocity times its delay estimate. It points a plane toward the viewer, builds a rectangle from right and up vectors, and [casts five rays][rays] from the eye to its center and four corners. This catches an obstruction at a corner that a center-only test would miss.

The smallest trace fraction applies to all five points. If one corner hits at 0.40, a center originally 500 units down the view ray is projected to 200 units before the extra offset. In code each point becomes `eye + (point − eye) × fraction`. Using the same fraction keeps the frame together instead of flattening individual corners against different surfaces. The Kit scales the sprite by the ratio of its [projection-distance and original-distance factors][factor], clamps the scale, and moves the frame a little toward the viewer. Ignoring glass and monsters in these traces is a deliberate geometry policy, not a guarantee that every surface behaves like a wall.

~~~mermaid
flowchart TD
  accTitle: One stable objective has two viewer-specific sprite positions
  T["Same button anchor for everyone"] --> A["Viewer A: all five rays clear"]
  T --> B["Viewer B: one corner hits a wall"]
  A --> C["A's snapshot: sprite at the anchor"]
  B --> D["B's snapshot: project the whole frame closer and reduce sprite scale"]
~~~

The [visibility and snapshot hooks][snapshot] use cached data per marker and per recipient. CheckVisibility applies the policy and view-dependent hide flags. AddToFullPack writes the recipient's origin, angles and scale, and clears the packet’s AimEnt. Moving the shared entity with SetOrigin on each player's turn instead would let one viewer's near-wall location overwrite another's clear view. In this design the geometry update can run frequently but is guarded per viewer and marker; a 0.01-second update gate does not promise that the server transmits 100 snapshots per second. It is separate from the objective plugin’s slower eligibility pass.

## Edge cases worth testing before reuse

- Move around a doorframe until the center ray clears but a corner clips. Compare two clients at different angles. A valid marker can project to different positions for each.
- Toggle the objective’s availability and verify that living survivors and other viewers get different results. A visible sprite does not override the entity’s actual use rules or make it interactable through a wall.
- Exercise multiple markers during deactivation. The [pinned caller’s destroy loop][destroy] advances an index while DeleteMarker swap-removes from its list. By inspection this can skip entries; a reusable implementation should remove the last entry in a loop until empty, or iterate a stable copy. Also handle marker creation failure and the capacity limit before writing the new entity's fields. The walkthrough does not claim those failure paths were observed on a server.

[zp]: https://github.com/hedgefog/cs-zombie-panic/tree/342094e168dde530dff455cf6c46bd5322141fc8
[kit]: https://github.com/hedgefog/amxx-modding-kit/tree/60562248ba5e1c769b99a676fe593e323ef5938f
[marks]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/extra/objective_marks.sma#L35-L72
[asset]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/include/zombiepanic_const.inc#L441
[entity]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/waypoint-markers/api_waypoint_markers.sma#L182-L207
[policy]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/extra/objective_marks.sma#L74-L97
[button]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/entities/extensions/func_button.sma#L59-L82
[project]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/waypoint-markers/api_waypoint_markers.sma#L244-L322
[rays]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/waypoint-markers/api_waypoint_markers.sma#L326-L360
[factor]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/waypoint-markers/api_waypoint_markers.sma#L370-L375
[snapshot]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/waypoint-markers/api_waypoint_markers.sma#L142-L172
[destroy]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/extra/objective_marks.sma#L101-L149
