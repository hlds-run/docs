---
title: Learn Pawn language basics with a console report
description: Use cells, bounded strings, a two-dimensional array, loops, and functions in one small AMX Mod X plugin.
---

Take a plugin you've already [compiled and loaded once](../amxx-first-plugin/) and build a report from fixed data. The example uses no game-specific module. Compile it with stock AMX Mod X **1.10.0.5490**, load it on your private server, and run `pawn_report` in the **server** console.

~~~pawn playground title="pawn_report.sma"
#include <amxmodx>

public stock const PluginName[] = "Pawn report";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-pawn-language-basics/";
public stock const PluginDescription[] = "Prints a score report using variables, arrays and control flow.";

#define PASS_SCORE 5

public plugin_init()
{
    register_srvcmd("pawn_report", "PrintReport");
}

public PrintReport()
{
    new const names[][] = { "Alice", "Bob" };
    new const scores[][] = { { 1, 4 }, { 0, 3 } };
    new passes;

    for (new row = 0; row < sizeof scores; row++)
    {
        new total;

        for (new column = 0; column < sizeof scores[]; column++)
        {
            total += scores[row][column];
        }

        new status[16];
        if (total >= PASS_SCORE)
        {
            copy(status, charsmax(status), "pass");
            passes++;
        }
        else
        {
            copy(status, charsmax(status), "retry");
        }

        server_print("%s: %d (%s)", names[row], total, status);
    }

    server_print("Passed: %d/%d", passes, sizeof scores);
    return PLUGIN_HANDLED;
}
~~~

Expected server console output:

~~~text
Alice: 5 (pass)
Bob: 3 (retry)
Passed: 1/2
~~~

## Read the data from the inside out

- **Variables and expressions.** Pawn stores ordinary values in cells. Here `passes` begins at zero for each invocation, while `total` begins at zero again for each row. Moving `total` outside the outer loop would carry Alice's score into Bob's result. `+=` updates a value; `>=` compares without changing it. For floating-point operations use the proper `Float:` tag and read [declarations and tags](../../concepts/amxx-pawn-declarations-and-tags/).
- **Arrays.** Indices start at zero. `sizeof scores` is the row count; `sizeof scores[]` is the width of one row. The legal last index is one less than the size. Adding a person means adding a name and a score row together, not raising the loop counter bound by hand. See [array initialization](../../concepts/amxx-pawn-array-initializers/) for filling a fixed array.
- **Strings.** `status` has 16 cells, but `charsmax(status)` leaves space for the terminating zero. `names[row]` is an entire string; `names[row][0]` is its first character. `%s` and `%d` must match what you pass. Try the [bounded-buffer exercise](../amxx-bounded-text-buffer/) to see a long input get truncated without writing past the buffer.
- **Functions.** `PrintReport` is public because the registered command calls it by name. A function called only from your code can be an ordinary helper; the compiler can check that direct call. `server_print` is a native supplied by AMX Mod X. `return PLUGIN_HANDLED` is a command status, not the number of people who passed.
- **Control flow.** The two `for` loops enumerate rows and columns; the `if/else` chooses exactly one label. A `while` checks before each iteration, a `do/while` executes at least once, and Pawn `switch` cases do not fall through. Use `==` for equality and `=` for assignment. Add parentheses when a mixed expression could be read two ways.
- **Directives.** `#include` makes declarations from an include visible to the compiler. `#define PASS_SCORE 5` replaces a token before ordinary code is compiled. It does not allocate storage or create a live server setting. See [compiler directives](../../concepts/amxx-pawn-compiler-directives/) for conditional builds and pragmas.

## Try two changes

1. Set the threshold to `3`. Both entries should pass, including Bob at the exact boundary.
2. Restore `5` and add a third name and score row. Predict the output, then run it. Do not increase either loop's bound to include the size itself.

To see which changes inside a helper reach its caller, read [values, references and copies in Pawn](../../concepts/amxx-pawn-reference-vs-copy/).

## Go deeper: the Pawn Language Guide

CompuPhase’s official [Pawn Language Guide](https://raw.githubusercontent.com/compuphase/pawn/66e67291326b193045e52e4d6bcb51663260d6c3/doc/pawn-lang.pdf#page=1) is a reference for the language itself, not the AMX Mod X API. Start with **Data and declarations** for cells, tags and arrays, then **Functions** for argument passing and return values. For example, [printed page 71 (PDF page 75)](https://raw.githubusercontent.com/compuphase/pawn/66e67291326b193045e52e4d6bcb51663260d6c3/doc/pawn-lang.pdf#page=75) explains the rules for returning arrays. For server callbacks and natives, use the AMX Mod X examples and API reference on this site.

Next, [accept one command argument](../amxx-command-arguments/) so the input no longer has to be fixed in the source.
