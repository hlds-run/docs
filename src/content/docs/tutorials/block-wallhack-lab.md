---
title: "Block Wallhack: test the decision before touching the engine"
description: "Build and check a three-state visibility policy in Pawn without installing the historical plugin."
---

A server-side filter decides what to send to a particular recipient. Start with a policy you can test in three rows, before connecting it to engine callbacks. In this ten-minute exercise you will build an example that never reads or modifies game entities.

## Build the model

Open [Pawn Playground](../../tools/pawn-playground/) or create `visibility_lab.sma` in an AMXX project. The example uses explicit facts supplied by the test, not engine traces.

```pawn
#include <amxmodx>

enum Visibility
{
    Visibility_Unknown,
    Visibility_Clear,
    Visibility_Blocked
};

stock bool:ShouldSend(Visibility:sample)
{
    return sample != Visibility_Blocked;
}

public plugin_init()
{
    server_print("[lab] unknown=%d clear=%d blocked=%d",
        ShouldSend(Visibility_Unknown),
        ShouldSend(Visibility_Clear),
        ShouldSend(Visibility_Blocked));
}
```

Compile the example. If you have an isolated AMXX server, load only this teaching plugin there and look for `[lab] unknown=1 clear=1 blocked=0` in its server console. The Playground compiler does not execute `plugin_init`.

## Verify the policy

1. Temporarily replace the condition with `sample == Visibility_Clear`.
2. Rebuild and compare the output: `Unknown` is no longer sent. It did not become a confirmed obstruction.
3. Restore the original rule. Consider a fourth check: the source reports `Unknown`, then confirms `Clear`. Both decisions allow delivery here, but only the second is confirmed.

Uncertainty needs an explicit rule. This exercise chooses to preserve the player's view when evidence is unavailable. That is not a claim about the original Block Wallhack, nor a universal anti-cheat default. Measure late or missing visibility separately from unnecessary delivery.

[ot_207's original Block Wallhack post](https://forums.alliedmods.net/showthread.php?p=905038#post905038) motivates the exercise; the code here is new. Next, [test partial visibility instead of testing only the center](../block-wallhack-visibility-grid/).

Back to the [Block Wallhack series](../../concepts/block-wallhack/).
