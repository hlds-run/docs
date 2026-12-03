---
title: Custom steps in Pawn enums
description: Understand how AMX Mod X assigns enum values, including custom steps, explicit values, and sized fields.
---

A Pawn enum generates constants at compile time. In AMX Mod X, a clause such as `enum Name (+= 4)` changes how the compiler advances from one member to the next. It does not change a value at runtime and does not apply the step before the first member. Think of it as a cursor: it starts at zero, an explicit `= value` moves the cursor, and each member takes the current value before the cursor advances.

This is the grammar described by the [Pawn Language Guide](https://raw.githubusercontent.com/compuphase/pawn/66e67291326b193045e52e4d6bcb51663260d6c3/doc/pawn-lang.pdf#page=106) and implemented by the [AMX Mod X 1.10.0.5490 compiler](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L2695-L2787). It is not a SourcePawn reference.

## Which steps are valid?

| Header clause | Members | Result |
| --- | --- | --- |
| Omitted or `(+= 1)` | `First, Second, Third` | `0, 1, 2` |
| `(+= 4)` | `First = 10, Second, Third` | `10, 14, 18` |
| `(+= -3)` | `First = 10, Second, Third` | `10, 7, 4` |
| `(*= 3)` | `First = 2, Second, Third` | `2, 6, 18` |
| `(<<= 1)` | `None = 0, First = 1, Second, Third` | `0, 1, 2, 4` |

The parenthesized header accepts only `+=`, `*=`, and `<<=`, followed by a constant expression. The pinned compiler rejects `-=`, `/=`, `%=`, `>>=`, `>>>=`, `&=`, `|=`, and `^=` **in that position**. Descending arithmetic sequences use `(+= -N)`. To express division, right shift, or a bitwise combination, write ordinary constant expressions after a member's `=`, such as `Half = 16 / 2` or `Both = (1 << 2) | (1 << 3)`. The next implicit member starts from that assigned value, so a composite mask in the middle of a shifting enum changes the rest of the sequence.

Multiplication by a factor greater than one or a positive left shift does not make zero grow. [`SetTaskFlags`](../../reference/amxx/amxconst/SetTaskFlags/) in the AMX Mod X SDK deliberately declares [`SetTask_Once`](../../reference/amxx/amxconst/SetTaskFlags/#settask_once) as zero and then gives [`SetTask_RepeatTimes`](../../reference/amxx/amxconst/SetTaskFlags/#settask_repeattimes) the nonzero seed that starts its flag sequence. The pinned compiler treats the degenerate `(*= 1)` and `(<<= 0)` as the default increment, not a way to repeat a value.

## Why the enum name is not always a count

In a named enum, the name itself also has the **next value after the final member**. This equals the number of members only for a dense sequence starting at zero with unit steps and no resets or sized fields. In the layout below, `ProfileLayout` is 6 even though there are three fields: `ProfileScore` starts at 5 because `ProfileName` starts at 1 and occupies four cells.

~~~pawn
enum ProfileLayout
{
    ProfileId,
    ProfileName[4],
    ProfileScore
}
~~~

A sized field `[n]` replaces the normal increment for that member. In an additive enum it advances by `n`, not by the header step plus `n`. The pinned parser also accepts a sized field with growth steps: it multiplies by the field width as well as by the configured factor. That is usually undesirable for flags. Keep field layouts and independent flag masks separate, and use an explicit count when the values are not dense.

Use an additive stride for evenly spaced numeric IDs and a positive left shift when each member must occupy a different bit. See [Keep per-player AMX Mod X timers separate](../../guides/amxx-player-task-ids/) and [Declare and combine Pawn bit flags](../../guides/amxx-pawn-bit-flags/) for the two patterns.
