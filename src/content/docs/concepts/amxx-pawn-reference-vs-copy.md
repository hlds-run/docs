---
title: When Pawn passes a value, a reference, or a copy
description: See which Pawn arguments let a helper change your data, and how to keep an independent array snapshot.
---

An admin opens a score menu to preview a bonus. You want to show the proposed score without changing the real one. Later, when the admin confirms, you want to update the live table and keep a snapshot for comparison. These are three different operations: calculate with a value, write through a reference, and create an independent copy.

The examples here target AMX Mod X **1.10.0.5490**. Start with [Pawn language basics](../../tutorials/amxx-pawn-language-basics/) if arrays or functions are new to you.

## Know which storage the helper sees

| Declaration | What gets passed | Can a write through this parameter change the caller's data? |
| --- | --- | --- |
| `PreviewScore(score, bonus)` | A copy of each ordinary scalar cell | No. Assigning to `score` inside the helper changes its local parameter only. |
| `TryReadScore(const scores[], count, index, &outScore)` | An array address, ordinary cells for `count` and `index`, and the address of a writable cell for `outScore` | It can write the result through `outScore`. Pawn rejects writes through the `const scores[]` parameter, but the array is not cloned. |
| `AddBonus(scores[], count, index, bonus)` | An array address and copies of the other cells | Yes. A write to `scores[index]` changes the caller's array. |

~~~mermaid
flowchart TD
    accTitle: Scalar values, writable references and array copies in Pawn
    V["Caller scalar cell"] -->|Copy its value| P["Local scalar parameter"]
    R["Write through an ampersand parameter"] -->|Same cell| C["Caller output cell"]
    A["Caller array"] -->|Pass its address| H["Helper sees the same cells"]
    A -->|Assign to a separate fixed array| S["Independent snapshot"]
~~~

Put `&` on the **scalar parameter declaration**, not at the call site. Pass a writable variable, not `0` or `score + 1`. For an array, use `scores[]` without `&`; the compiler already passes its address. Use `const scores[]` for readers to make the non-writing contract explicit. `const` does not freeze the original for other code that can write to it. An unsized `[]` does not supply a length to the helper: pass `sizeof scores` where the array is declared and use that count to check the index.

The [Pawn language overview][pawn-language] distinguishes scalar value and reference arguments. In the [pinned compiler][stock-arguments], scalar arguments load a value, `&` arguments pass an address, and [array arguments][stock-array-arguments] pass the existing address. Pawn does not expose a general pointer you can increment or use interchangeably with an integer.

## Follow one score change

Save as `score_reference_demo.sma`. Compile and load it on your private server as in [Your first AMX Mod X plugin](../../tutorials/amxx-first-plugin/). Results appear in the server console when the plugin initializes.

~~~pawn playground title="score_reference_demo.sma"
#include <amxmodx>

public stock const PluginName[] = "Score reference demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-pawn-reference-vs-copy/";
public stock const PluginDescription[] = "Compare scalar copies, out parameters, and an independent score snapshot.";

public plugin_init()
{
    new live[3] = {10, 20, 30};
    new score = live[0];
    new preview = PreviewScore(score, 5);
    server_print("[value] score=%d preview=%d", score, preview);

    new snapshot[3];
    snapshot = live;
    AddBonus(live, sizeof live, 0, 5);

    new current;
    if (TryReadScore(live, sizeof live, 0, current))
    {
        server_print("[array] live=%d; snapshot=%d,%d,%d",
            current, snapshot[0], snapshot[1], snapshot[2]);
    }

    new bool:found = TryReadScore(live, sizeof live, sizeof live, current);
    server_print("[out] found=%d; previous result=%d", found, current);
}

PreviewScore(score, bonus)
{
    score += bonus;
    return score;
}

AddBonus(scores[], count, index, bonus)
{
    if (index >= 0 && index < count)
    {
        scores[index] += bonus;
    }
}

bool:TryReadScore(const scores[], count, index, &outScore)
{
    if (index < 0 || index >= count)
    {
        return false;
    }

    outScore = scores[index];
    return true;
}
~~~

Expected server console output:

~~~text
[value] score=10 preview=15
[array] live=15; snapshot=10,20,30
[out] found=0; previous result=15
~~~

`TryReadScore` returns a status and writes the result to the caller's cell only on success. Its second call deliberately uses `sizeof live` as an index, one past the last legal element. It returns `false` without overwriting `current`. Callers should not treat an unchanged output as a new result.

## Copy cells or copy text?

- **Numeric data or an array snapshot:** `snapshot = live` in the example copies all three cells into separate storage before the mutation. The [pinned compiler emits a memory copy][stock-copy], not an alias. For buffers of different lengths, decide how many cells to copy and ensure both arrays hold that many. Do not expect a partial copy to reset the rest of the destination.
- **An ordinary unpacked string:** use [`copy(label, charsmax(label), source)`][string-copy] when the goal is bounded text rather than a copy of every cell. The [native][string-runtime] stops at the source's terminating zero or the supplied limit and appends a zero. The destination must have room for it. It can truncate text and does not clear unrelated cells past the terminator. See [Fit text into a Pawn buffer](../../tutorials/amxx-bounded-text-buffer/) to practice this distinction.

The choice is about ownership: pass a value for a calculation, mark shared inputs `const` when they should only be read, use `&` or a writable array when the caller expects an update, and make an explicit copy when old and new states must remain independent.

[pawn-language]: https://www.compuphase.com/pawn/pawnfeatures.htm
[stock-arguments]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc3.c#L2040-L2087
[stock-array-arguments]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc3.c#L2120-L2158
[stock-copy]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc3.c#L931-L974
[string-copy]: ../../reference/amxx/string/copy/
[string-runtime]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/string.cpp#L583-L597

Next: [see how Pawn returns a string](../pawn-string-returns/) and compare an array result with an explicit caller-owned buffer.
