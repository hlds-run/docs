---
title: "The people behind Block Wallhack"
description: "Attribute the original Pawn plugin, module work, review findings, deployment help, and field reports to their AlliedModders participants."
---

Block Wallhack was authored and released by ot_207 (credited as OT in contemporary code). It also depended on reusable module work, peer review, and players and operators reporting defects. These are different kinds of contribution.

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

This ledger covers the author's credit list and further contributions identified in the [evidence index](../../reference/block-wallhack-evidence/). It is not a claim that every person who ever posted in the thread wrote the plugin.

Back to the [Block Wallhack series](../block-wallhack/).
