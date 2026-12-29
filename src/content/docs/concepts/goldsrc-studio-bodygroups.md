---
title: Why GoldSrc model bodygroups are not bit flags
description: Decode a Studio model's body value, change one bodygroup without resetting the others, and distinguish geometry choices from skin families.
---

A model may have a removable accessory, several versions of its head, and an alternative torso. When a plugin changes one of these, it should not accidentally reset all the others. Setting the entity's entire `body` field to the index of the selected option is a common source of that mistake.

A GoldSrc Studio model encodes the choices in a **mixed-radix integer**. Each digit has the number of possible submodels in its own group as its radix. Unlike a bitmask, the positions depend on the layout of the particular model.

## Where the layout comes from

The public [Valve Studio header][header] describes each body part with a name, `nummodels`, `base` and an offset into its model array. In the [StudioMDL compiler][compiler], the first group's base is 1; each subsequent base is the preceding base multiplied by the preceding group's number of options.

The compiler's `blank` option also counts as a submodel choice. It does not remove a position from the enumeration. A body part with just one model still has an index in the body-part table, but its only possible digit is 0.

A renderer can decode the chosen submodel using the stored base and count. Valve's [model viewer implementation][viewer] reads these fields rather than assuming that a particular bit corresponds to a particular accessory.

## Decode and update one group

Consider an illustrative model with three bodygroups. The names and choices below are a hypothetical test fixture, not an extracted stock model.

| Group index | Options | Base |
| --- | --- | --- |
| 0 · Torso | 2 | 1 |
| 1 · Head | 3 | 2 |
| 2 · Backpack | 2 | 6 |

The selected index for a group is the integer quotient of the complete body value divided by that group's base, reduced modulo its option count. To replace a digit, subtract its old contribution and add the new one. The other contributions remain unchanged.

![A body value of 9 consists of torso index 1 times base 1, head index 1 times base 2, and backpack index 1 times base 6. Changing only head to index 2 changes the total to 11, while torso and backpack stay at index 1.](../../../assets/goldsrc-studio-bodygroups.svg)

For this model there are 2 × 3 × 2 = 12 distinct combinations with canonical body values 0–11. The number 9 encodes torso 1, head 1 and backpack 1. Changing only the head from 1 to 2 yields 11; it does not change the other two options.

Valve's [server-side animation helpers][animation] implement precisely this decode-and-replace operation. The following notation describes the arithmetic for a valid group and a nonnegative canonical body value:

```text
old = (body / base) % option_count   // integer division
body = body - old * base + new * base
```

**Wrong:** assign `body = 2` because head option 2 was selected. In this example that actually decodes to torso 0, head 1, backpack 0.

**Right:** use the current entity body value, the current model's actual group index, base and option count; replace just the head's digit. Validate `0 <= group < group_count` and `0 <= option < option_count` before applying the change. Model data parsed from a file should also be checked for invalid offsets, nonpositive bases or counts, and overflow in the combination count.

## Use the model-aware native when available

For Counter-Strike servers with ReAPI, [GetBodygroup](../../reference/reapi/reapi_engine/GetBodygroup/) and [SetBodygroup](../../reference/reapi/reapi_engine/SetBodygroup/) expose the group operation directly. For the example above, after verifying the actual model and its layout, call `SetBodygroup(entity, 1, 2)` rather than assigning `pev_body` to 2. Read back the three groups to confirm the expected values.

The pinned [ReAPI native wrapper][reapi] checks the entity and its private data, then delegates the operation to the game-side helper; its success return is not proof that the supplied group and option indices belong to your intended model. Those are part of your plugin's contract. Validate them when loading the model or its configuration.

If the entity changes models, the field's old integer need not describe the same choices in the new model. A robust editor persists the model identifier and named or validated group selections, then constructs the packed value for that layout. For a fixed, known model a packed value is fine, but do not share it between unrelated models.

## Body, skin and collision are different

A bodygroup chooses submodel geometry. A skin family chooses a set of texture references for meshes. In the same Valve viewer, the [skin selection][skins] changes the offset into a texture-reference table; it is not another digit of the body value.

Neither of these fields is a replacement for setting collision bounds. If a bodygroup visually changes an object from a closed to an open shape, test the actual game collision separately. The [BSP collision hull explanation](../goldsrc-bsp-collision-hulls/) shows why a visual shape alone cannot establish that a space is passable.

## Verify the layout before using it on a server

Use a model viewer or your own test asset with the illustrated group counts. On a private server, apply the selections in the following order. These are arithmetic predictions for the hypothetical layout, not a captured in-game test.

| Action | Expected body | Expected selections |
| --- | ---: | --- |
| Start with all choices at 0 | 0 | 0, 0, 0 |
| Choose backpack 1 | 6 | 0, 0, 1 |
| Choose torso 1 and head 1 | 9 | 1, 1, 1 |
| Choose head 2 | 11 | 1, 2, 1 |
| Choose head 0 | 7 | 1, 0, 1 |

If a different group changes, inspect the model's actual body-part table instead of adding arbitrary offsets or bit masks. If only a texture changes, check the selected skin family and its texture references first.

[header]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/engine/studio.h#L256-L263
[compiler]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/studiomdl/studiomdl.c#L2215-L2278
[viewer]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/mdlviewer/studio_render.cpp#L531-L536
[animation]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/dlls/animation.cpp#L487-L528
[reapi]: https://github.com/rehlds/ReAPI/blob/1c448d06e8c1cebaea061d6b81b94e85f6262649/reapi/src/natives/natives_common.cpp#L327-L377
[skins]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/utils/mdlviewer/studio_render.cpp#L621-L638
