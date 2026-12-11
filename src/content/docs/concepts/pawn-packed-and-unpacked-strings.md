---
title: Packed and unpacked strings in Pawn
description: See how Pawn stores both string layouts, when packing saves cells, and why most AMX Mod X string natives need unpacked text.
---

Use ordinary unpacked strings for AMX Mod X plugin text. Packed strings are useful for compact data you keep and read yourself. Both layouts can hold the same ASCII word, but the compiler does not translate between them when you pass an array to a function.

## The same text uses a different number of cells

On AMX Mod X 1.10.0.5490, a cell is 32 bits and a packed character occupies 8 bits. An unpacked string stores one character per cell and ends with a zero cell. A packed string stores up to four bytes per cell, from the most significant byte down, and ends with a zero byte. When the text ends exactly at a cell boundary, the terminator needs an additional cell.

~~~mermaid
flowchart TB
    Text["ASCII text: BLUE"] --> Unpacked["Unpacked: five cells"]
    Unpacked --> U["42 | 4C | 55 | 45 | 00"]
    Text --> Packed["Packed: two cells"]
    Packed --> P["424C5545 | 00000000"]
~~~

Under the compiler's default literal syntax, `"BLUE"` is unpacked and `!"BLUE"` is packed. `text[i]` reads a whole cell; `text{i}` reads the byte at packed character offset `i`. For an array sized by the literal, `sizeof` reports the number of **cells**, not the string's byte length. An ASCII identifier with 15 characters plus a terminator takes 16 unpacked cells (64 bytes) or four packed cells (16 bytes), before any padding from a larger declared array.

See CompuPhase's [*Pawn Language Guide*, **Constants → String constants** (PDF page 104)](https://raw.githubusercontent.com/compuphase/pawn/66e67291326b193045e52e4d6bcb51663260d6c3/doc/pawn-lang.pdf#page=104) and [**Packed and unpacked strings** (PDF pages 141–142)](https://raw.githubusercontent.com/compuphase/pawn/66e67291326b193045e52e4d6bcb51663260d6c3/doc/pawn-lang.pdf#page=141). The AMXX compiler's [literal encoder](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc2.c#L1824-L1870) shows the two layouts. Follow the syntax of the compiler you actually use; documentation for another Pawn generation may use different literal syntax.

## Why a packed literal is not a drop-in optimization

The VM's C API has functions such as [`amx_GetString`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L3848-L3892) that distinguish the two layouts. That is not a promise about the Pawn natives exported by AMX Mod X. In this build, [`strlen`](../../reference/amxx/string/strlen/) goes through [a helper that reads one whole cell per byte](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/string.cpp#L153-L184), [`copy`](../../reference/amxx/string/copy/) [copies whole cells unchanged](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/string.cpp#L583-L598), and [ordinary `%s` formatting passes a cell string to the normal formatter](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L675-L679). None is a packed-to-unpacked conversion. A successful compile does not prove a packed string works with that API.

| Situation | Use | Why |
| --- | --- | --- |
| Chat, HUD, menu labels, localization or normal formatting | Unpacked | Fits the ordinary AMXX text APIs without adapters. |
| File paths or values read from AMXX configuration natives | Unpacked | Buffer limits and string helpers are designed for the API's normal text representation. |
| A large internal table of fixed ASCII labels, decoded only when shown | Packed can help | Packing can reduce static data or resident storage when the table uses smaller rows and you keep only a scratch output buffer. |
| Text repeatedly decoded in a hot hook | Start unpacked | Repeated conversions can cost more than the saved cells are worth. Measure before packing. |
| A custom module explicitly documents packed inputs | Follow its contract | The VM can support packing without every native doing so. |

Like [a bit mask](../pawn-bit-operations-performance/), a packed string changes how you represent data, not what the data means. Packing is a memory representation, not a compression or Unicode feature. Do not equate four bytes with four displayed characters. The example uses an ASCII label so its byte count and character count match.

## Keep the conversion at the boundary

The following example stores a compact label internally, then expands only the chosen label into a separate buffer before passing it to AMXX. The helper is deliberately for an existing, known packed array. It does not detect layouts or reinterpret an unpacked array.

~~~pawn playground title="packed_labels.sma"
#include <amxmodx>

new const PackedTeam[] = !"BLUE";
new const UnpackedTeam[] = "BLUE";
const BYTES_PER_CELL = cellbits / charbits;

public stock const PluginName[] = "Packed label probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/pawn-packed-and-unpacked-strings/";
public stock const PluginDescription[] = "Read a packed label and decode it for an AMXX native.";

public plugin_init()
{
    new label[5];
    if (UnpackAscii(PackedTeam, sizeof PackedTeam, label, charsmax(label)))
    {
        server_print("Packed: %d cells; unpacked: %d cells.",
            sizeof PackedTeam, sizeof UnpackedTeam);
        server_print("First packed byte: %c; decoded label: %s; unpacked label: %s.",
            PackedTeam{0}, label, UnpackedTeam);
    }

    new tooSmall[4];
    if (!UnpackAscii(PackedTeam, sizeof PackedTeam, tooSmall, charsmax(tooSmall)))
    {
        server_print("Four output cells are not enough for BLUE and its terminator.");
    }
}

bool:UnpackAscii(const packed[], inputCells, output[], outputMax)
{
    new count = inputCells * BYTES_PER_CELL;
    for (new i; i < count; i++)
    {
        new ch = packed{i};
        if (!ch)
        {
            output[i] = 0;
            return true;
        }

        if (i == outputMax || ch > 127)
        {
            output[0] = 0;
            return false;
        }
        output[i] = ch;
    }

    output[0] = 0;
    return false;
}
~~~

Pass the actual source capacity in cells and the output capacity excluding the terminator. The helper requires separate, valid arrays. It refuses to pass an incomplete label to the caller if the source lacks a terminator within its capacity, the output is too small, or a byte is outside ASCII.

On load, expect `Packed: 2 cells; unpacked: 5 cells.`, `First packed byte: B; decoded label: BLUE; unpacked label: BLUE.`, and the message about the small output buffer. Note the extra cell on each side for the terminator in this example. For a normal player-facing message, skip the adapter entirely: use an unpacked literal and [size its buffer in the ordinary way](../../tutorials/amxx-bounded-text-buffer/).
