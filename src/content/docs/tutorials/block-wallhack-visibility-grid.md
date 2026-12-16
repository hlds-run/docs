---
title: "Block Wallhack: test partial visibility with a sample grid"
description: "Model several points on an object and test the difference between partial, full, and unknown visibility."
---

Your goal is to distinguish “at least one tested point is visible” from “the center is visible.” They agree in a clear scene and disagree when part of an object is behind cover.

## Create the fixtures

The three points represent one shoulder, the center, and the other shoulder. A one is a positive result for that probe. This exercise does not require game maps or real entities.

```pawn
#include <amxmodx>

stock bool:AnyVisible(const probes[], count)
{
    for (new probe = 0; probe < count; probe++)
    {
        if (probes[probe])
        {
            return true;
        }
    }

    return false;
}

public plugin_init()
{
    new const hidden[] = {0, 0, 0};
    new const partial[] = {1, 0, 0};
    new const clear[] = {1, 1, 1};

    server_print("[grid] hidden=%d partial=%d clear=%d",
        AnyVisible(hidden, sizeof hidden),
        AnyVisible(partial, sizeof partial),
        AnyVisible(clear, sizeof clear));
}
```

The expected output on a local test server is `hidden=0 partial=1 clear=1`. Change `partial` to `{0, 0, 1}`. The result must remain one. If you replace the loop with a center-only check, both partial cases return zero.

## Model missing evidence

Do not encode missing results as a series of negative results. Add a check before calling the aggregator: a run with no usable probes remains `Unknown`, whereas a completed run with only negative results can be reported as `Blocked` within the model. Compare a missing sample set with the `hidden` fixture to verify that distinction.

As a second experiment, order the probes center-first and count loop iterations. With no budget limit, the result must not change; only the number of probes before an early success can change. If you add a work budget, keep track of the probes that never ran.

## Historical attribution

[Exolent[jNr], post #905039](https://forums.alliedmods.net/showthread.php?p=905039#post905039), asked about partial visibility a discrete sample can miss. [joaquimandrade, post #905364](https://forums.alliedmods.net/showthread.php?p=905364#post905364), distinguished visible models from collision hulls. This lab checks aggregation, not whether a sample layout covers real map geometry.

Back to the [Block Wallhack series](../../concepts/block-wallhack/).
