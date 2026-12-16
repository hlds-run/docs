---
title: "Roll out visibility settings one channel at a time"
description: "Change one part of a defensive GoldSrc visibility filter while keeping observable outcomes and a rollback path."
---

Use a staging server you administer and an already verified build. Before changing settings, back up the effective configuration and record it with the module versions. Prefer the configuration that shipped with the exact build over settings from a different release thread.

1. Start with the unmodified snapshot, sound, and spectator behavior as your baseline. Record the test roles, starting positions, and ordinary events for the next run.
2. Change only the transmission component's enabled state. Repeat the same map transition, private connection, and spectating exercise. Record any delay or missing image separately from network latency.
3. Return to baseline. Change only the sound component. Compare legitimate playback; the absence of a picture is not evidence about sound.
4. If both independent runs pass, test the combination and one full map reload. Keep the optional notifier out of all these runs. Its network status is not evidence that a gameplay filter works.
5. Roll back by restoring the known-good config if baseline behavior no longer returns, and stop if a module cannot start cleanly. Save exact versions and a concise trace for the maintainer.

| Rollout observation | Next decision |
| --- | --- |
| Baseline already fails | Fix or establish the baseline before attributing behavior to the plugin. |
| Each component works alone, combined test fails | Treat interaction as the problem; do not change another setting in the same run. |
| Live clients pass, spectators or demo fail | Record the view mode explicitly; do not call the configuration ready. |
| No change except higher tail latency | Compare paired runs and roll back if the budget is exceeded. |

[Owyn’s question about separate features](https://forums.alliedmods.net/showthread.php?p=984853#post984853) predates the later component split; [ot_207’s changelog](https://forums.alliedmods.net/showthread.php?p=905038#post905038) records the later versions. The rollout procedure here is a modern testing recommendation, not historical package documentation. Back to the [series](../../concepts/block-wallhack/).
