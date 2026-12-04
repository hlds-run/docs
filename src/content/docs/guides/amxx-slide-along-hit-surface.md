---
title: Slide a dragged object along a hit surface
description: Use the normal from a GoldSrc hull trace to keep a dragged prop moving along a wall instead of stopping it or letting it enter the wall.
---

A map editor asks a prop to move toward the cursor. The requested step points partly into a wall and partly along it. Stopping the whole step makes dragging feel sticky; accepting it lets the prop enter solid space. Keep the unblocked component and trace it again.

![Top view: a diagonal move has 80 units into the wall and 60 along it. The outward normal points away from the wall. The allowed move keeps only the 60 units along the wall.](../../../assets/goldsrc-slide-along-surface.svg)

## Trace first, then resolve what remains

1. Trace from the current origin to the requested origin with a hull suited to the object. If the path is clear, accept the requested position.
2. On an ordinary hit, use the trace end position as your new starting point. Read the contact normal with [`get_tr2`](../../reference/amxx/fakemeta/get_tr2/) and `TR_vecPlaneNormal`. If the result is start-solid or all-solid, don't use its normal as a reliable contact: reject the move or recover from a last known clear position.
3. Compute the **unspent displacement** from the contact point to the original target. Filter that remainder with the helper below. Trace the shortened step from the contact point, using the same collision policy, before accepting it.

See [how to choose a hull](../amxx-check-hull-clearance/). GoldSrc trace hulls are presets; a ray or the wrong preset doesn't guarantee that the corners of a large prop fit.

## Keep the tangent, not the whole input

The contact normal `n` points out of the solid. With a unit normal, `dot(remaining, n)` is the **signed** amount of movement along that normal. Negative means the remainder points into the solid. Subtract that component, and the rest lies in the contact plane. If the number is already positive, the prop is moving out; leave it alone.

**Don't** zero the entire displacement on contact, or set a hardcoded axis to zero. A hardcoded axis might work on one axis-aligned wall; a diagonal wall or ramp won't agree.

```pawn
#include <xs>

stock ClipInwardStep(const Float:remaining[3], const Float:unitNormal[3], Float:out[3])
{
    new Float:alongNormal = xs_vec_dot(remaining, unitNormal);

    if (alongNormal < 0.0) {
        xs_vec_sub_scaled(remaining, unitNormal, alongNormal, out);
        return;
    }

    xs_vec_copy(remaining, out);
}
```

With a remainder of `(80, 60, 0)` and a normal of `(-1, 0, 0)`, the dot product is `-80`. Multiplying it back by the normal gives `(80, 0, 0)`; subtract that and `(0, 60, 0)` remains. If the remainder is already `(-10, 60, 0)`, it passes through unchanged. Normalize the normal first when it comes from your own geometry rather than a valid engine collision plane; a zero vector isn't a contact normal.

## Where the shortcut stops

The helper assumes **one plane**. It doesn't resolve overlaps, integrate acceleration, or make the remaining path clear. If the second trace meets another plane, stop at that trace's valid contact (assuming it traveled some distance), or use a bounded multi-plane resolver. Don't repeatedly clip against alternating planes with no attempt limit and no test for progress.

[ReGameDLL_CS's `PM_ClipVelocity`][clip] uses the same component subtraction at an overbounce factor of 1, then zeros small components. [Its default movement solver][flymove] handles further contacts and can slide along the common edge of two planes. That solver and the shortcut above have different jobs; the helper intentionally preserves separating movement and doesn't reproduce player physics. [Kpoluk's KZ-Rush slide analysis][kz] does a good job tracing the same projection to a visible result on a ramp. What transfers to prop editors and sliding gadgets is the one-plane vector calculation, not the rest of the player movement rules.

[clip]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/pm_shared/pm_shared.cpp#L559-L604
[flymove]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/pm_shared/pm_shared.cpp#L875-L996
[kz]: https://kz-rush.ru/en/page/slide-physics
