---
title: Prefill Pawn arrays with an ellipsis
description: "Use {true, ...} to repeat a default and {2, 4, ...} to continue a sequence. Know when to reset values at runtime instead."
---

In Pawn, `...` in an array initializer means **keep filling cells until the declared size is reached**. It is not a placeholder for code you still need to write. The surprise is that a single value repeats, but two values establish a step.

## One value repeats; two values establish the step

~~~pawn
new bool:enabled[4] = {true, ...};        // true, true, true, true
new roundLabels[5] = {1, 2, ...};         // 1, 2, 3, 4, 5
new evenSlots[5] = {2, 4, ...};           // 2, 4, 6, 8, 10
new retrySeconds[6] = {1, 2, 10, 15, ...}; // 1, 2, 10, 15, 20, 25
~~~

With two or more values, the compiler uses **last minus previous** as the step. It keeps the explicit prefix intact: in `retrySeconds`, the last two explicit values are 10 and 15, so the step is 5, not 1. A descending pair gives a negative step. The list needs a declared size: `new slots[] = {2, 4, ...};` produces error 041 because there is no end to the sequence.

Without the dots, `new bool:enabled[4] = {true};` sets **only index 0** to true. The remaining three cells start at zero. And `evenSlots[0]` is 2: the values you generate do not change Pawn's zero-based indexing.

## Use it for defaults, not to reset live state

**Do:** use `new slotOwner[4] = {-1, ...};` when `-1` means unassigned and zero is a valid ID in your own table. Use a sequence for labels or preset values when the step is obvious. List unrelated values explicitly: the compiler will not infer a pattern such as doubling.

**Don't:** remove per-player cleanup just because the array starts in the right state. The [Use-button guide](../../guides/amxx-detect-button-press/) starts every player slot with `g_useWasDown` set to true, so a held key doesn't count as a fresh press. A new player can later inherit a slot whose state has changed. The join callback still sets that player's cell to true. To refill a live one-dimensional array with the same value at runtime, use [`arrayset`](../../reference/amxx/amxmodx/arrayset/); reset just one cell when only that slot has changed.

The examples were checked with AMX Mod X 1.10.0.5490. See the [compiler's initializer logic](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L2549-L2559) for how it computes the step.
