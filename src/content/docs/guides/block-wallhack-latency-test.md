---
title: "Measure the cost of a visibility filter"
description: "Use paired GoldSrc runs to separate server frame cost, network latency, and late entity appearance."
---

A player appearing late, an increase in network ping, and a slow server frame are different observations. Measure them independently instead of treating all three as lag.

1. Fix the map, game mode, server rates, client count, hardware, and other plugins. Record the tested component version and the engine and AMX Mod X builds.
2. Record a warmed-up baseline with the filter inactive. Save frame-time p50, p95, and p99 with the sample count and duration. Report client FPS and network RTT separately if measured.
3. Enable one component, repeat the workload, and return to baseline. If the second baseline differs substantially, repeat instead of attributing drift to the feature.
4. Use synchronized captures or timestamps to time an ordinary visibility transition. Repeat a fixed route in both directions. Count late or incorrect transitions rather than averaging them away.

| Run | Record |
| --- | --- |
| A1 | Baseline samples after warm-up |
| B | Identical workload, exactly one feature changed |
| A2 | Baseline again, for environmental drift |

Mark bot-only measurements. Bots may be useful for load, but do not replace real clients for measuring visual transitions or player-reported latency.

[Jack86](https://forums.alliedmods.net/showthread.php?p=905901#post905901) reported lag on a nearly full 26-slot server while about 50 plugins were enabled. [joaquimandrade](https://forums.alliedmods.net/showthread.php?p=905860#post905860) raised full-server cost as a hypothesis. [aim4lex](https://forums.alliedmods.net/showthread.php?p=984868#post984868) reported occasional late appearances but no obvious CPU change elsewhere. All can be true without establishing a universal performance overhead. Publish the exact workload, not just the better percentile.

Back to the [Block Wallhack series](../../concepts/block-wallhack/).
