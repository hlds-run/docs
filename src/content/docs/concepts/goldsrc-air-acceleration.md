---
title: Why a sideways air strafe can add speed in GoldSrc
description: Use one air-movement step to understand the difference between total speed, speed projected along input, and the 30-unit directional limit.
---

You are moving east at 240 units per second in the air. Your next movement command asks to go north. GoldSrc can add some northward velocity without taking anything away from the eastward component. The player ends up moving diagonally, and their horizontal speed increases. A limit of 30 in the air-acceleration routine doesn't contradict that result: it is used for one projection, not for the length of the velocity vector.

**Credit:** [Kpoluk's Strafe Physics on KZ-Rush][kz] is an especially good bridge from what Kreedz players feel to what the engine calculates. Instead of asking readers to memorize key combinations, it follows a movement command through the Half-Life source and explains why the angle between input and velocity matters. Here we use different numbers and apply the same distinction to a plugin diagnostic.

## Three values that answer different questions

- **Horizontal speed** is the length of the XY velocity. Use it for a speedometer.
- **Wish speed** is the magnitude of the movement requested by this command, after the movement code applies its maximum. It is not necessarily the speed the player already has.
- **Projected speed** is the signed dot product of current velocity and the normalized wish direction. It tells you how fast the player is already moving along what they are asking for. It can be negative even though total speed cannot.

In [ReGameDLL_CS's air-move code][air-move], the forward and right view vectors are flattened to XY and normalized. The code combines them with the command's forward and side movement amounts, derives the unit wish direction, and limits wish speed before passing it on. The vertical velocity from the jump does not contribute to the projection because the wish direction has no Z component.

## Follow one command

Take horizontal velocity **(240, 0)** and wish direction **(0, 1)**. Use a wish speed of **200 units/s**, an air-acceleration setting of **10**, a movement step of **0.01 s**, and a friction multiplier of **1**. These are illustrative inputs, not recommended server settings.

```mermaid
flowchart TD
    V["Current XY velocity: (240, 0)"]
    W["Wish direction: north (0, 1); wish speed: 200"]
    P["Project velocity onto wish direction: 0"]
    R["Room along input: min(200, 30) minus 0 = 30"]
    B["Step budget: 10 × 200 × 0.01 × 1 = 20"]
    D["Use the smaller amount: 20 north"]
    N["New XY velocity: (240, 20); speed ≈ 240.83"]
    V --> P
    W --> P
    W --> B
    P --> R
    R --> D
    B --> D
    D --> N
```

The [pinned ReGameDLL_CS routine][regame] stops when the projection already meets the directional limit. Otherwise it adds the smaller of the remaining room and the step budget. One easy detail to miss: **the 30 cap applies to the target used to compute room, not to the wish speed used in the step budget**. The [pinned Valve Half-Life SDK routine][valve] uses the same distinction.

With the same inputs but wishing **east**, the projection is already 240. There is no room, so the step leaves the velocity alone. Wishing **west** gives a projection of −240. There is room, but the added westward component reduces eastward speed from 240 to 220. In other words, the fact that the routine applied acceleration says nothing by itself about whether the player's total speed increased.

## Wrong: measure one quantity and label it as another

```text
airSpeed = min(30, lengthXY(velocity))  // Wrong: this is neither the speed nor the signed projection.
```

**Instead:** report actual horizontal speed and progress along input separately. If your diagnostic already receives the resolved, normalized wish direction at the movement stage you are comparing, log:

```text
horizontalSpeed = lengthXY(velocity)
speedAlongInput = dotXY(velocity, wishDirection)
```

Do not substitute the view-forward vector for wish direction: holding only a side-move input is enough to make them different. If there is no nonzero movement input, report **no wish direction** rather than interpreting a zero projection as a sideways strafe. For before/after diagnostics, keep the same wish direction for both samples and label where you sampled them. Taking the second sample after collision or base velocity has been applied measures more than air acceleration. [See the order in the air-move source][air-move].

This walkthrough checks the math against pinned source and deterministic examples. It does not claim that every GoldSrc mod uses this routine unchanged, or that a full server frame corresponds to one movement command. For the vector basics and the coordinate conventions behind the calculation, see [vectors, angles and radians](../goldsrc-vectors-and-angle-units/).

[kz]: https://kz-rush.ru/en/page/strafe-physics
[regame]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/pm_shared/pm_shared.cpp#L1334-L1374
[air-move]: https://github.com/rehlds/ReGameDLL_CS/blob/781a68ae1c6fb652cf4fbc894970b4fb4dde19f9/regamedll/pm_shared/pm_shared.cpp#L1490-L1536
[valve]: https://github.com/ValveSoftware/halflife/blob/0fc8913c542d6ba129ca8bede1505e7d2e8b4b4b/pm_shared/pm_shared.c#L1279-L1318
