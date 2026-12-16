---
title: "Block Wallhack v8 component index"
description: "Distinguish the three historical Block Wallhack v8 plugins, their responsibilities, and the evidence for reported dependencies."
---

This is a historical reference for the components discussed in the v8 thread, not a download or installation matrix.

| File named in the thread | Responsibility | Dependency evidence |
| --- | --- | --- |
| `trblock.amxx` | Transmission filtering: decide whether game entities belong in a receiving client's view of the world. | JusTGo identifies EngineX for TRW; utaker reports an unknown `trace_texture` native on one stack. Stock Engine is not evidence that the required provider was present. |
| `snblock.amxx` | Sound-related filtering. This is separate from omitting a model or its state. | JusTGo identifies Orpheu for SND; the discussion contains reports of signature resolution at startup, which is a separate phase from linking the plugin. |
| `bwversion.amxx` | Check whether a newer version is advertised. This is operational metadata, not filtering. | An optional component in the thread; the separate tutorial describes a version-checking example, not automated installation of a binary. |

Administrative detection, player bans, validating client files, and changing a client's renderer are not responsibilities established by this table. Technical details in a crash report also do not establish which dependencies were available in an unobserved installation. For phase-by-phase triage, see the [compatibility guide](../../guides/block-wallhack-compatibility/).

**Primary sources:** [ot_207’s package overview](https://forums.alliedmods.net/showthread.php?p=905038#post905038); [chaves asks about the package files](https://forums.alliedmods.net/showthread.php?p=2361892#post2361892); [JusTGo’s explanation](https://forums.alliedmods.net/showthread.php?p=2362107#post2362107); [utaker’s loading report](https://forums.alliedmods.net/showthread.php?p=2368514#post2368514); [ot_207’s version-checking tutorial](https://forums.alliedmods.net/showpost.php?p=1422213&postcount=1). Back to the [series](../../concepts/block-wallhack/).
