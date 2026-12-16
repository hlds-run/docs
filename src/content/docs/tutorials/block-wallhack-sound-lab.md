---
title: "Block Wallhack: test sound delivery separately from visibility"
description: "Check that muting the visual path does not accidentally suppress a legitimate game sound."
---

Sound and visuals are separate feedback channels. Choosing not to deliver a visual object does not automatically make a legitimate sound unnecessary. This exercise tests that independence without generating packets or changing another server.

## Define the expected outcomes

In this toy policy, `relevantSound` means the game rules consider a sound relevant to the recipient. Do not copy the visual decision into it.

| Visual object visible? | Sound relevant? | Expected |
| --- | --- | --- |
| Yes | Yes | Both |
| No | Yes | Sound only |
| Yes | No | Visual only |
| No | No | Neither |

```pawn
#include <amxmodx>

const DELIVERY_VISUAL = 1;
const DELIVERY_SOUND = 2;

stock BuildDelivery(bool:visible, bool:relevantSound)
{
    new result;

    if (visible)
    {
        result |= DELIVERY_VISUAL;
    }
    if (relevantSound)
    {
        result |= DELIVERY_SOUND;
    }

    return result;
}

public plugin_init()
{
    server_print("[sound-lab] both=%d sound=%d visual=%d none=%d",
        BuildDelivery(true, true), BuildDelivery(false, true),
        BuildDelivery(true, false), BuildDelivery(false, false));
}
```

On your isolated test server, expect `both=3 sound=2 visual=1 none=0`. Change the sound condition to `visible && relevantSound`. The sound-only test should fail; restore the original condition.

## Extend the test

Introduce one legitimate event source at a time, such as a scripted action or map ambience. Record how many events the test recipient should receive. If you get zero or two instead of one, identify where the event was filtered or duplicated. Include a spectator case if your mode allows spectators. This test says nothing about delay or server load; compare those with repeat runs under identical map and plugin settings.

In the [first post by ot_207](https://forums.alliedmods.net/showthread.php?p=905038#post905038), h010c is credited for testing and sound-related examples, and Arkshine for work including static sound. This lab's code is original. [h010c's report, post #910341](https://forums.alliedmods.net/showthread.php?p=910341#post910341), is useful for another reason: it states what else was running, so the results cannot be isolated to one filter.

Back to the [Block Wallhack series](../../concepts/block-wallhack/).
