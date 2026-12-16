---
title: "Visibility filter state and diagnostic fields"
description: "Look up a compact, privacy-conscious schema for tracing GoldSrc visibility decisions in staging."
---

This is an editorial reference schema for a new staging probe. It does not describe a log format shipped by Block Wallhack. Keep these records local to the test server, use synthetic labels, and cap both the sample rate and the number of records.

| Field | Type or values | Meaning |
| --- | --- | --- |
| `run` | local label | Identifies one fixed engine, map, and configuration run. |
| `frame` | monotonic integer within a run | Groups work executed together. Not wall-clock time. |
| `viewer`, `entity` | synthetic slot or fixture labels | Ordered pair. Swapping the pair can change the result. Do not export Steam IDs. |
| `generation` | map/session generation | Separates recycled slots and states after a map change. |
| `channel` | `snapshot`, `sound`, `spectator` | The observation under study; missing data in one row does not imply anything about another channel. |
| `decision` | `baseline`, `visible`, `excluded`, `not-tested` | A probe result only; never evidence of cheating. |
| `work_us` | integer or omitted | Measured duration of the relevant stage, not total server frame time or network RTT. |
| `reason` | controlled label | Names the stage or abort reason. Never dump untrusted strings into hot-path logs. |

A record that lacks generation cannot establish who occupied a slot at the time. A record without a baseline cannot show what changed. A sampled duration should not be extrapolated to all server frames without declaring its sampling rule.

**Primary motivation:** [h010c’s workload report](https://forums.alliedmods.net/showthread.php?p=910341#post910341) and [imtiaz-123’s runtime report](https://forums.alliedmods.net/showthread.php?p=2399923#post2399923). For a real bug report, use the [incident checklist](../../guides/block-wallhack-incident-report/). Back to the [series](../../concepts/block-wallhack/).
