---
title: "What changed across Block Wallhack versions"
description: "Read the historical changelog as an account of behavior, regressions, and changing dependencies."
---

The [Block Wallhack changelog](https://forums.alliedmods.net/showthread.php?p=905038#post905038) records reversals as well as additions. A dependency can disappear from one version and return in another. An optimization can improve one workload and expose a visual regression on another. Reading release notes as a list of contracts makes them useful to a modern maintainer.

| Versions | Historical record | Regression worth keeping |
| --- | --- | --- |
| 1.0–1.5 | Initial release, reduced work, added equipment reference points. | A partially visible object should not disappear because one sample is occluded. |
| 2.0–2.5 | Cvar cache, HLTV visibility work, reconnect and index fixes, and removal of Ham Sandwich in v2.5. | The new occupant of a reused slot must not inherit the previous decision. Capture spectator views separately. |
| 3.0 | [Dated announcement](https://forums.alliedmods.net/archive/index.php/t-100886.html) describes revised smoothing and removal of the Engine dependency at that stage. | Run two versions against the same observer route; compare the first visible frame, not one screenshot. |
| 4.2–4.5 | Remembered state and material policy changed. | Test standing, crouching, a change of viewing origin, and clear versus opaque materials. |
| 6.0–6.3 | Separate components and removal of Orpheu for v6.0; later entries described additional sound handling. | Test each component independently before testing the combination. |
| 7.0 | Configuration names and sound transport changed. | Verify that settings took effect rather than merely copying a previous version's configuration. |
| 8.0 | Notes record CPU and crash fixes, entity and reload sound changes, and a notifier. | Treat networking for update checks as optional, and read the actual build's declared requirements. |

Do not turn this history into a flat list of mandatory modules. The documented removal of Ham Sandwich at v2.5, Engine at v3.0, and Orpheu at v6.0 describes specific releases. The v8-era first post lists EngineX and Orpheu at a different point in time. Record *build and version → dependency → platform → evidence*. If the original build is missing, mark the dependency as author-reported rather than confirming modern compatibility.

[Pamaliska](https://forums.alliedmods.net/showthread.php?p=910510#post910510) reported an early disappearance; [aim4lex](https://forums.alliedmods.net/showthread.php?p=984868#post984868) noted a late appearance later. Those are opposite timing failures and call for different assertions. [h010c](https://forums.alliedmods.net/showthread.php?p=910341#post910341) reported latency under a heavy workload, a separate performance concern. None of these reports establishes a universal frame-time budget or proves that a present-day engine reproduces the issue.

Use the [regression matrix](../../reference/block-wallhack-test-matrix/) to translate those reports into repeatable observations, and the [version index](../../reference/block-wallhack-versions/) to record what is known about a particular package.

Back to the [Block Wallhack series](../block-wallhack/).
