---
title: "Block Wallhack on Pawn: an AlliedModders case study"
description: "Read twenty tutorials, guides, concepts, and references on ot_207’s GoldSrc visibility filter, with attribution to the people who reviewed, tested, and developed it."
---

Block Wallhack was an experiment with a useful idea: decide what a player needs to receive on the server, instead of asking the client not to draw it. On August 18, 2009, ot_207 opened a public AlliedModders thread for his Counter-Strike and Condition Zero plugin. The earliest replies already argued about geometry, per-frame cost, and what an ordinary player should continue to see. Later operators brought logs, timing observations, deployment failures, and perspectives the original author could not test alone.

This series is about **ot_207’s Block Wallhack**, the Pawn project; it is not documentation for the separately authored **WHBlocker**. Start with the [first exercise](../../tutorials/block-wallhack-lab/) if you want to write Pawn. For the people and decisions behind it, start with the [contribution ledger](../block-wallhack-contributors/) or the [original AlliedModders opening post](https://forums.alliedmods.net/showthread.php?p=905038#post905038).

The original record links evidence of different strengths: dated posts, an edited release description, suggestions, logs, and live-server anecdotes. The historical notes below identify their authors and mark what they do not establish. Unverified original archives are not redistributed or executed. The Pawn exercises here are original, isolated teaching models, not the historical plugin or instructions for bypassing a filter.

## Tutorials: learn with a small exercise

- [Block Wallhack: test the decision before touching the engine](../../tutorials/block-wallhack-lab/)
- [Block Wallhack: test partial visibility with a sample grid](../../tutorials/block-wallhack-visibility-grid/)
- [Block Wallhack: invalidate a cache when a player slot is reused](../../tutorials/block-wallhack-slot-cache/)
- [Block Wallhack: use logs to locate the failing stage](../../tutorials/block-wallhack-debug-trace/)
- [Block Wallhack: test sound delivery separately from visibility](../../tutorials/block-wallhack-sound-lab/)

## Guides: complete a real task

- [Stage a Block Wallhack deployment](../../guides/block-wallhack-staging/)
- [Roll out visibility settings one channel at a time](../../guides/block-wallhack-config-rollout/)
- [Build a compatibility matrix for a GoldSrc filter](../../guides/block-wallhack-compatibility/)
- [Measure the cost of a visibility filter](../../guides/block-wallhack-latency-test/)
- [Triage a GoldSrc plugin incident by phase](../../guides/block-wallhack-incident-report/)
- [Design a non-blocking plugin version notifier](../../guides/block-wallhack-version-notifier/)

## Concepts: understand the design

- [Block Wallhack: From the first post to version 8](../block-wallhack-history/)
- [The people behind Block Wallhack](../block-wallhack-contributors/)
- [Block Wallhack as a replication filter](../block-wallhack-architecture/)
- [What changed across Block Wallhack versions](../block-wallhack-evolution/)

## Reference: look up a fact

- [Block Wallhack version and dependency index](../../reference/block-wallhack-versions/)
- [Block Wallhack v8 component index](../../reference/block-wallhack-components/)
- [Visibility filter regression matrix](../../reference/block-wallhack-test-matrix/)
- [Visibility filter state and diagnostic fields](../../reference/block-wallhack-diagnostics/)
- [Block Wallhack evidence and attribution index](../../reference/block-wallhack-evidence/)
