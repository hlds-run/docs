---
title: "Block Wallhack: From the first post to version 8"
description: "Follow how ot_207 and AlliedModders contributors evolved a Pawn replication filter through regressions and dependency changes."
---

Block Wallhack applied a simple principle to GoldSrc: a client cannot render entity state it has not received. In August 2009, ot_207 published a Pawn implementation for Counter-Strike and Condition Zero. It filtered selected server updates; it did not inspect player files, identify a running cheat, or provide grounds for a ban.

## Read the thread in chronological order

The [opening post](https://forums.alliedmods.net/showthread.php?p=905038#post905038) dates to August 18, 2009. The surviving title says v8 because the opening message was edited as the project evolved. The thread creation date is not the publication date of the final archive. Use dated author announcements when available and record undated changelog entries as such.

[Exolent[jNr]](https://forums.alliedmods.net/showthread.php?p=905039#post905039) immediately identified a sampling failure: part of a model can be visible even when the selected sample points are hidden. [joaquimandrade](https://forums.alliedmods.net/showthread.php?p=905157#post905157) added the cost of those checks on busy servers and the difference between a player's bounds and their visible equipment. Within the first discussion the difficulty had shifted from getting a Pawn callback to run to preserving legitimate play under a finite frame budget.

| Evidence | What it establishes |
| --- | --- |
| August 18, 2009: opening post | Start of public discussion, not the date of the edited v8 text. |
| August 31, 2009: v2.0 announcement in the [thread archive](https://forums.alliedmods.net/archive/index.php/t-100886.html) | The author reported less work per check, broader entity coverage, a cvar cache credited to joaquimandrade, and an HLTV visibility fix. |
| September 5, 2009: v3.0 announcement in the archive | The author reported improvements to smoothing, and removal of the Engine module dependency at that stage. |
| November 2009: [Owyn](https://forums.alliedmods.net/showthread.php?p=984853#post984853) and [aim4lex](https://forums.alliedmods.net/showthread.php?p=984868#post984868) | The community was discussing v4.5, feature separation, and live testing across multiple map changes. |
| Edited release notes | Later subsystem separation, sound changes, and a notifier. Not a date for each change. |

## Read the performance claims in context

[h010c](https://forums.alliedmods.net/showthread.php?p=910341#post910341) saw latency increase on a 32-slot server with 24 participants and listed the other expensive mods in use. aim4lex later reported no obvious CPU change elsewhere, but noticed occasional delayed appearances. These are not competing measurements of one experiment: they involve different installations, versions, observations, and workloads. Treat the author's claimed improvement as a contemporary report, not a transferable percentage.

The reason to read this history now is to see how quickly a prototype accumulates contracts. Who is the receiver? Which subsystem owns each network effect? Does a map transition invalidate a cache? What does a spectator see? Every affirmative answer adds a distinct test. Continue with the [behavior changes](../block-wallhack-evolution/) and the [contribution ledger](../block-wallhack-contributors/).

The historical builds were not executed for this article. The historical notes establish what was announced, not what the current ReHLDS or AMX Mod X build supports.

Back to the [Block Wallhack series](../block-wallhack/).
