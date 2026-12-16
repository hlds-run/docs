---
title: "Triage a GoldSrc plugin incident by phase"
description: "Turn an unknown native, missing Orpheu symbol, or recurring Pawn exception into a reproducible report."
---

Start with the first error after server startup, not the most frequent line. Preserve the environment before swapping libraries or adding unrelated fixes.

| Phase | Evidence to collect | First check |
| --- | --- | --- |
| Linking | Plugin status, unknown native name, module list and versions | Does this exact module register the native? |
| Initialization | First startup stack and exact symbol or configuration error | Did the plugin resolve its runtime dependency? |
| Gameplay | First failed callback and one sanitized debug trace | Was that feature initialized and its resource handle valid? |
| Map transition | Before/after startup logs and first failing action | Is state rebuilt rather than reused? |

On an isolated copy, enable `debug` for the affected plugin entry in plugins.ini and reproduce once; take it back out when done. Record the engine, GameDLL, Metamod, AMX Mod X, exact modules, package version, OS, map, and whether baseline reproduced it. Sanitize private paths, identifiers, and secrets. Line numbers should match the source built into that binary.

What you observed, changed, and suspect are different. An invalid Trie handle is an observation; an initialization-order bug is a hypothesis until you can show which path creates, clears, or leaves the handle missing. If the affected plugin reports `running`, preserve that fact next to the stack.

[utaker’s original report](https://forums.alliedmods.net/showthread.php?p=2368514#post2368514) illustrates linking failure. The [later release discussion](https://forums.alliedmods.net/printthread.php?page=43&pp=40&s=4f1a6689b12c681b1a616669cbc18155&t=100886) shows feifei’s different Orpheu initialization error. In 2016, [imtiaz-123](https://forums.alliedmods.net/showthread.php?p=2399923#post2399923) supplied a running status plus repeated TrieKeyExists errors, and [addons_zz](https://forums.alliedmods.net/showthread.php?p=2399933#post2399933) asked for debug output. The exchange is evidence for a useful diagnostic sequence, not confirmation of the underlying cause.

Back to the [Block Wallhack series](../../concepts/block-wallhack/).
