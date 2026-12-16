---
title: "Block Wallhack version and dependency index"
description: "Look up observed Block Wallhack packaging and dependency changes without assuming modern compatibility."
---

Use this table to identify which document or package you are looking at. Treat the first forum post as a living release record: the thread opened on 18 August 2009, but the currently visible text was edited later. The version rows below refer to the author's description, not a reconstruction of files overwritten by subsequent uploads.

| Version | What the public record establishes |
| --- | --- |
| 1.0 | Initial Pawn implementation in the Counter-Strike and Condition Zero thread. |
| 2.0 | Dated announcement: cached cvar values, revised filtering work, and changed handling of HLTV visibility. |
| 2.4 | Change notes mention validating player indices and resetting state around reconnects. |
| 2.5 | Change notes remove the Ham Sandwich dependency at this point. |
| 3.0 | Dated announcement removes the Engine dependency at this point. This does not describe later packages. |
| 4.2–4.5 | Notes describe cached sets and a later material-policy change. Map-level correctness still needs testing. |
| 6.0 | Notes describe splitting parts and dropping Orpheu at that stage. |
| 7.0 | Notes describe renamed cvars and redesigned sound handling. Do not copy a pre-7 configuration into this line without comparing names. |
| 8.0 | First post describes separate transmission and sound components plus a notifier, and mentions Orpheu and EngineX for the relevant components. |

For a specific installation, record the archive digest; the version shown by AMXX; the native modules, signatures, and config shipped with that archive; and the server versions. These are separate fields. “AMXX 1.8.x” alone is not a compatibility record. The original source archive was not independently recovered for this series, so no row claims byte-level equivalence or live-server compatibility.

**Primary sources:** [ot_207’s release thread and changelog](https://forums.alliedmods.net/showthread.php?p=905038#post905038); [archived early announcements](https://forums.alliedmods.net/archive/index.php/t-100886.html); [JusTGo’s explanation of v8 components](https://forums.alliedmods.net/showthread.php?p=2362107#post2362107). Back to the [series](../../concepts/block-wallhack/).
