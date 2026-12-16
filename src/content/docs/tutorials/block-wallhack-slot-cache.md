---
title: "Block Wallhack: invalidate a cache when a player slot is reused"
description: "Build a small Pawn cache that distinguishes a slot from an individual player session."
---

A player index is an array position, not a session identity. A newcomer can occupy the same slot. Build a cache that misses after such a change instead of returning the old result.

## Build a generation check

The example uses slot 3 only; it deliberately does not hook real clients.

```pawn
#include <amxmodx>

const DEMO_SLOT = 3;

new g_Generation[33];
new g_CachedGeneration[33];
new bool:g_HasValue[33];

stock Store(slot)
{
    g_CachedGeneration[slot] = g_Generation[slot];
    g_HasValue[slot] = true;
}

stock bool:IsHit(slot)
{
    return g_HasValue[slot]
        && g_CachedGeneration[slot] == g_Generation[slot];
}

public plugin_init()
{
    Store(DEMO_SLOT);
    new first = IsHit(DEMO_SLOT);

    g_Generation[DEMO_SLOT]++;
    new reused = IsHit(DEMO_SLOT);

    Store(DEMO_SLOT);
    server_print("[cache] first=%d reused=%d refreshed=%d",
        first, reused, IsHit(DEMO_SLOT));
}
```

## Run the regression

1. Compile and load the example on a local AMXX test server.
2. Expect `first=1 reused=0 refreshed=1`.
3. Remove the generation comparison and repeat: `reused=1` demonstrates the mistake in the teaching model.
4. Restore the comparison. As an extension, test that a cached value for slot 4 survives when slot 3 is reused.

In a real plugin, forbid lookups for vacant slots and advance the generation at a defined session boundary. For a pairwise record such as “what A sees of B,” check both generations and the age of the sample. Reset map- or policy-dependent state separately: unchanged players do not imply unchanged rules.

## Historical attribution

[SchlumPF*, post #905149](https://forums.alliedmods.net/showthread.php?p=905149#post905149), proposed moving repeated player-flag reads out of the hot callback. [ot_207's changelog](https://forums.alliedmods.net/showthread.php?p=905038#post905038) separately records fixes involving indices and reconnections. The generation mechanism here is an original teaching model, not an attribution of a historical implementation.

Back to the [Block Wallhack series](../../concepts/block-wallhack/).
