---
title: "Block Wallhack: release history and contributors"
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

The reason to read this history now is to see how quickly a prototype accumulates contracts. Who is the receiver? Which subsystem owns each network effect? Does a map transition invalidate a cache? What does a spectator see? Every affirmative answer adds a distinct test.

The historical builds were not executed for this article. The historical notes establish what was announced, not what the current ReHLDS or AMX Mod X build supports.

## Credits recorded by the author

The table paraphrases the [author’s original credit list](https://forums.alliedmods.net/showthread.php?p=905038#post905038), also present in the [plain-text archive](https://forums.alliedmods.net/archive/index.php/t-100886.html). Handles are historical spellings, not guesses about identities.

| Name | Attributed work |
| --- | --- |
| ot_207 / OT | Original Pawn plugin and release iteration; also wrote a [separate sockets tutorial](https://forums.alliedmods.net/showpost.php?p=1422213&postcount=1) around version checking. |
| joropito | Built EngineX for Linux. |
| hlstriker | Found a way to identify semi-transparent textures. |
| h010c | Tested and benchmarked the plugin and supplied sound-related experiments and examples. |
| joaquimandrade | Highlighted weaknesses and supplied Orpheu. The v2.0 announcement separately credits a cvar-cache suggestion. |
| Connor | Provided Pawn stocks. See the [early reply by ConnorMcLeod](https://forums.alliedmods.net/showthread.php?p=905150#post905150). |
| Arkshine | Worked on weapon reference points, some signatures, and spawnStaticSound integration. |
| Mnx Community | Made a Linux test environment available. |
| turshija | Made suggestions and tried gameplay cases. |
| .Owyn. | Reported bugs; a later reply displays the handle Owyn. |
| ShlumPF* | Helped with initial-release improvements. The [quoted review](https://forums.alliedmods.net/showthread.php?p=905149#post905149) spells the handle SchlumPF*. |
| eD | Participated in testing. No more specific role is established by the credit. |
| Niculae | Participated in testing. No more specific role is established by the credit. |

## Contributions identifiable from individual posts

[Exolent[jNr]](https://forums.alliedmods.net/showthread.php?p=905039#post905039) pointed out that partial model visibility can fall between sparse samples. [SchlumPF*](https://forums.alliedmods.net/showthread.php?p=905149#post905149) proposed moving repeated player-state reads out of AddToFullPack and raised a performance hypothesis about temporary initialization. [ConnorMcLeod](https://forums.alliedmods.net/showthread.php?p=905150#post905150) suggested reusing a Ham visibility call; this proposal is not proof that all later versions used Ham. [joaquimandrade](https://forums.alliedmods.net/showthread.php?p=905364#post905364) distinguished rendered geometry and bones from the collision box.

[Jack86](https://forums.alliedmods.net/showthread.php?p=905901#post905901) and [h010c](https://forums.alliedmods.net/showthread.php?p=910341#post910341) recorded problems under real load, with other plugins present. [Pamaliska](https://forums.alliedmods.net/showthread.php?p=910510#post910510) reported a visible model disappearing too early. [pirvu](https://forums.alliedmods.net/showthread.php?p=910459#post910459), [turshija](https://forums.alliedmods.net/showthread.php?p=911644#post911644), [hlstriker](https://forums.alliedmods.net/showthread.php?p=911751#post911751), and [Trafalete](https://forums.alliedmods.net/showthread.php?p=912760#post912760) debated cheaper sampling and supplied counterexamples. [Alka](https://forums.alliedmods.net/showthread.php?p=919179#post919179) pointed to existing vector stocks rather than local copies. [Sumalenin](https://forums.alliedmods.net/showthread.php?p=919318#post919318) supplied a compiler failure report.

Later contributions were just as important. [Owyn](https://forums.alliedmods.net/showthread.php?p=984853#post984853) asked why unrelated features were not delivered separately; [aim4lex](https://forums.alliedmods.net/showthread.php?p=984868#post984868) reported a multi-map CSDM test; [chaves](https://forums.alliedmods.net/showthread.php?p=2361892#post2361892) and [JusTGo](https://forums.alliedmods.net/showthread.php?p=2362107#post2362107) clarified deployment; [utaker](https://forums.alliedmods.net/showthread.php?p=2368514#post2368514) documented a dependency error; [imtiaz-123](https://forums.alliedmods.net/showthread.php?p=2399923#post2399923) and [addons_zz](https://forums.alliedmods.net/showthread.php?p=2399933#post2399933) showed how to progress from a running status to a usable debug trace.

Back to the [case study](../block-wallhack/).
