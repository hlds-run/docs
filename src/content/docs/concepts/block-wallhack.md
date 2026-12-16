---
title: "Block Wallhack: what a server-side visibility filter protects"
description: "Read twenty tutorials, guides, concepts, and references on ot_207’s GoldSrc visibility filter, with attribution to the people who reviewed, tested, and developed it."
---

In 2009, ot_207 published a Pawn experiment for Counter-Strike and Condition Zero: decide which entity updates the server should send to each player. It is an optional GoldSrc case study, not a prerequisite for learning Pawn, and not the separately authored WHBlocker. Start here for the key idea, then pick the article that fits what you need.

## Decide if the technique fits your plugin

| Goal | Use this technique? |
| --- | --- |
| Limit entity state sent to one recipient | Yes. Apply the decision to that recipient's outgoing snapshot, not to the underlying entity. |
| Detect what a client is running or justify a ban | No. The filter changes what the server sends; it gathers no evidence about the client. |
| Keep a hidden entity's sound private | Not by itself. Audio delivery is a separate path and needs its own test. |

For a first acceptance test, connect two ordinary clients: one with a clear view of a moving entity and one behind a wall. The first client should still see it; the second is evaluated independently. Then swap the clients' positions and repeat after a map change. A disappearing entity for the first client is a regression, not evidence that the filter works better.

## Read next

1. [Why visibility belongs to the receiver](../block-wallhack-architecture/): understand server snapshots, audio, and the cost of filtering.
2. [Test a small Pawn visibility rule](../../guides/block-wallhack-lab/): compile an isolated example before touching a server hook.
3. [Check compatibility before enabling a legacy plugin](../../guides/block-wallhack-staging/): test a baseline, verify the dependencies, and roll back safely.
4. [How Block Wallhack evolved and who contributed](../block-wallhack-history/): read the release history and credits with links to the original discussion.

The [original AlliedModders thread](https://forums.alliedmods.net/showthread.php?p=905038#post905038) is the source for historical claims. The example is an independent teaching model; these docs do not distribute or run the historical binaries.
