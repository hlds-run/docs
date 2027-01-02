---
title: Why a GoldSrc Studio animation frame is not a model frame number
description: Translate a Studio sequence's stored frames and FPS into entity animation phase, playback rate, and the pose estimated by the client.
---

A map prop has an opening animation with 25 stored frames. Setting its entity's `frame` to 12 looks like it should show the middle pose. In GoldSrc Studio animation it does not: it places the entity near the beginning. A plugin that confuses these units can also play an animation much faster than the model author intended.

## Three different quantities

The [Studio sequence descriptor][descriptor] stores a frame count, a nominal frame rate and flags such as looping. These describe the asset. The [entity state][state] carries a different set of values for playback:

| Field | Meaning |
| --- | --- |
| `sequence` | Index of the selected sequence in this model's sequence table. |
| `frame` | Normalized animation phase on the 256-unit cycle, not an index into the stored sequence. |
| `framerate` | Playback multiplier relative to the model's nominal rate: 1.0 is normal speed. |
| `animtime` | Time associated with the entity's animation state. |

These fields work together. The same sequence index can refer to a different animation on another model, and the same phase can resolve to a different stored frame index if the sequence has a different number of samples.

## Convert between them

For a sequence with **N > 1** stored frames and a positive nominal rate **F** frames per second, the [Valve SDK's server helper][rate] computes the phase rate as follows. There are N − 1 intervals between the samples, not N.

```text
phase units per second = 256 × F / (N − 1)
duration at normal speed = (N − 1) / F
stored-frame position = phase × (N − 1) / 256
```

Consider the hypothetical prop with 25 frames at 24 FPS. At normal speed, one complete sequence takes one second; halfway through, the phase is 128 and the corresponding stored-frame position is 12. The end of the sequence is the mathematical boundary at phase 256. It is not a value to store as the final frame of an ordinary one-shot animation.

![For a 25-frame sequence at 24 FPS, animation time 0, 0.25, 0.5, 0.75 and 1 second corresponds to normalized phase 0, 64, 128, 192 and the 256 boundary, and to stored-frame positions 0, 6, 12, 18 and 24.](../../../assets/goldsrc-studio-animation-time.svg)

**Wrong:** write phase 12 for stored frame 12, or set the entity's playback multiplier to the model's 24 FPS. Phase 12 actually corresponds to stored-frame position 1.125 in this model; the multiplier 24 means 24× normal playback speed.

**Right:** convert the intended stored-frame position into the normalized phase. Set the multiplier to 1.0 for normal playback or 0.5 for half-speed playback.

## Server time is not client draw time

The [SDK's CBaseAnimating advancement][advance] adds elapsed seconds × normalized phase rate × playback multiplier, and updates the animation timestamp. A looping sequence wraps at phase 256 and a forward non-looping sequence clamps to phase 255 when it finishes. [ResetSequenceInfo][reset] refreshes the cached sequence rate and flags, timestamps and multiplier; it does not assign a new sequence or zero the phase for the caller.

That matters when an entity switches from an idle sequence to a one-shot opening sequence. A custom plugin must decide whether to restart or preserve phase, and must respect the game class's own animation and event logic. Writing entity fields does not also run `ResetSequenceInfo`, dispatch an animation event, or change that class's collision or gameplay state. Do not copy this Studio timing scheme onto sprites or brush entities.

The [SDK client Studio renderer][estimate] converts the received normalized phase to a stored-frame position. If interpolation is enabled and its clock has reached the state timestamp, it adds elapsed time × multiplier × nominal model FPS, then wraps or clamps the position according to the sequence's flags. This is why the client can show intermediate poses even when entity packets arrive less often than the screen redraws. A replay or model preview should evaluate the recorded state at its chosen time rather than advance once for every draw. This explanation follows the pinned Half-Life SDK paths; a particular mod may override them, especially for players and viewmodels.

## What AMX Mod X returns

The Fakemeta native [lookup_sequence](../../reference/amxx/fakemeta/lookup_sequence/) locates a sequence by name on an entity's current Studio model and optionally returns a rate and looping flag. The [pinned native implementation][lookup] returns **normalized phase units per second**, not the raw model FPS. For the sample sequence above it returns 256. Do not copy that output into the entity's `framerate` field.

Check that the entity has a valid Studio model and that the lookup did not return −1; index zero is a valid match. The exact native revision divides by N − 1 without a single-frame guard, unlike the [SDK server helper][rate]. A one-frame sequence is a static pose: do not derive duration from that native's rate unless you have checked the model metadata and know the rate is finite and positive.

When reading or writing entity fields through [pev](../../reference/amxx/fakemeta/pev/) and [set_pev](../../reference/amxx/fakemeta/set_pev/), keep their purposes separate: `pev_frame` is phase, `pev_framerate` is the multiplier, and `pev_animtime` is the timestamp.

## Check the animation on a test asset

Use a non-player Studio prop with a known 25-frame, 24-FPS sequence. In a model viewer, compare the expected sample position with the entity's phase. On a private test server, use an entity whose own animation logic supports the intended playback rate.

| Playback | Elapsed time after starting at phase 0 | Predicted phase | Stored-frame position |
| --- | ---: | ---: | ---: |
| 1× | 0.25 s | 64 | 6 |
| 1× | 0.50 s | 128 | 12 |
| 0.5× | 0.50 s | 64 | 6 |
| 2× | 0.25 s | 128 | 12 |

These are arithmetic predictions for the sample asset, not captured server measurements. Test restarting a sequence, normal completion and loop wrap independently. If the pose disagrees, first inspect the actual sequence descriptor and timestamp instead of compensating with an arbitrary playback multiplier.

For a separate model-selection issue, see [Why bodygroups are not bit flags](../goldsrc-studio-bodygroups/).

[descriptor]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/engine/studio.h#L163-L177
[state]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/common/entity_state.h#L40-L66
[rate]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/dlls/animation.cpp#L226-L256
[advance]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/dlls/animating.cpp#L42-L72
[reset]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/dlls/animating.cpp#L110-L120
[estimate]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/cl_dll/StudioModelRenderer.cpp#L711-L766
[lookup]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/fakemeta/misc.cpp#L24-L69
