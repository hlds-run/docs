---
title: "Visibility filter regression matrix"
description: "Look up test cases, observations, and pass criteria for ordinary GoldSrc play with a candidate visibility filter."
---

Keep a separate result for each engine build, game, plugin revision, and map. A row is a test case, not a statement that historical Block Wallhack passed it.

| Case | Observe | Pass criterion |
| --- | --- | --- |
| Open space | Two clients see movement and held items. | No loss of ordinary visibility on either client. |
| Cover transition | Record the moment a model is expected to appear on both sides. | Repeated traversals stay within the project's visual delay budget. |
| Partially visible model | Trace what portion of the player and attached item is legitimately visible. | Neither client loses a legitimately visible object. |
| Door or moving geometry | Record start, movement, and reversal using the same fixed setup. | View transitions follow the map, not the previous cached state. |
| Transparent material | Test map geometry separately from opaque geometry with an agreed display expectation. | Ordinary views match the baseline before judging performance. |
| Spectator and HLTV | Inspect each distinct view mode and a captured demo. | The supported modes show the expected entities; unsupported modes stay explicitly marked untested. |
| Disconnect/reconnect | Reuse a client slot and check again after a map change. | No stale decision from the former player or map. |
| Sound-only event | Capture each receiver separately. | Legitimate playback matches the baseline; no duplicate or missing events. |
| Sustained load | Record frame latency and RTT separately, with the filter on and off. | The declared workload remains inside documented CPU and visual budgets. |

Statuses: **pass**, **fail**, **unsupported**, **not run**. File fixtures and regression logs under scenario names; do not aggregate a failure away with an average. Use the [paired latency guide](../../guides/block-wallhack-latency-test/) when a timing row changes.

**Historical motivation:** [Exolent on partial visibility](https://forums.alliedmods.net/showthread.php?p=905039#post905039), [joaquimandrade on geometry and equipment](https://forums.alliedmods.net/showthread.php?p=905157#post905157), [aim4lex’s field observation](https://forums.alliedmods.net/showthread.php?p=984868#post984868), and [ot_207’s change notes](https://forums.alliedmods.net/showthread.php?p=905038#post905038). Back to the [series](../../concepts/block-wallhack/).
