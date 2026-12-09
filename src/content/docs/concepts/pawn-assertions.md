---
title: Use Pawn assertions to catch broken assumptions
description: Separate input validation from invariants, and check when stock AMX Mod X compiles assert and #assert.
---

A match plugin can receive round number `0` from a command or a configuration file. Rejecting that input is normal. Once the number has been checked and converted to an array index, passing a negative index to a private score-writing helper is a bug. **An assertion documents the condition that your code should already have made true.**

These examples and compiler modes refer to stock AMX Mod X **1.10.0.5490**.

## Decide what kind of check you need

| Situation | Use |
| --- | --- |
| A bad command argument, a stale player slot, or a failed file open can occur during normal use | Ordinary `if` and a deliberate response: reject, return, or log and recover. The check must work in every build. |
| A private helper got an impossible value after the caller was supposed to validate or normalize it | Runtime `assert condition;` with a side-effect-free expression. On a checked build, a false condition stops the current Pawn execution with an assertion error. |
| Two constants or selected build options are inconsistent | `#assert constant_expression` checks during preprocessing in checked builds. Use a conditional `#error` if the build must reject the configuration even with `-d0`. |

~~~mermaid
flowchart TD
    accTitle: Choose a Pawn check by when and why a condition can fail
    Check{"What can fail?"} --> Input["Expected runtime input: guard with if"]
    Check --> Bug["Broken internal assumption: assert"]
    Check --> Build["Incompatible build constants: conditional #error"]
~~~

The [pinned compiler][stock-assert] emits a branch around an assertion failure. On a false condition, the [VM halt path][vm-halt] returns the assertion error; this is not a request to stop the server. An assertion reports a bug. It does not roll back earlier writes or perform cleanup for you.

## In a score table, validate at the boundary

The public-facing routine accepts rounds numbered from `1`. It rejects `0` and numbers beyond the configured limit before translating the round to a zero-based array index. The private routine asserts the index contract right before writing. Run this complete `round_assert_demo.sma` on a private test server, or compile it first with `-d2` to inspect the checked build.

~~~pawn playground title="round_assert_demo.sma"
#include <amxmodx>

#define SCORE_CAPACITY 4
#define ROUND_LIMIT 3
#assert ROUND_LIMIT > 0 && ROUND_LIMIT <= SCORE_CAPACITY

public stock const PluginName[] = "Round assertion demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/pawn-assertions/";
public stock const PluginDescription[] = "Reject an invalid round and check the internal score index.";

new g_scores[SCORE_CAPACITY];

public plugin_init()
{
    new bool:first = TryRecordRoundScore(1, 7);
    new bool:invalid = TryRecordRoundScore(0, 9);
    server_print("[assert-demo] first=%d invalid=%d score=%d",
        first, invalid, g_scores[0]);
}

bool:TryRecordRoundScore(round, score)
{
    if (round < 1 || round > ROUND_LIMIT || score < 0)
    {
        return false;
    }

    RecordRoundAtIndex(round - 1, score);
    return true;
}

RecordRoundAtIndex(index, score)
{
    assert index >= 0 && index < ROUND_LIMIT;
    g_scores[index] = score;
}
~~~

Expected normal output in every mode:

~~~text
[assert-demo] first=1 invalid=0 score=7
~~~

To see a bug without attempting an out-of-bounds write, temporarily change the private assertion to `assert index != 0;` in a test copy. The example's valid write still addresses cell `0`. With `-d2` it fails at the assertion; with `-d0` the assertion is absent and the example prints the normal line. Revert that edit afterward. For source line numbers on a private server, follow the [Pawn debugger workflow](../../guides/amxx-debugger-guide/), including the plugin's `debug` entry option.

## Debug levels change what gets compiled

| Explicit flag | Runtime `assert` and array bounds checks | Preprocessor `#assert` | Symbolic debug data |
| --- | --- | --- | --- |
| `-d0` | Omitted | Skipped | No |
| `-d1` | Included | Evaluated | No |
| `-d2` | Included | Evaluated | Yes |
| `-d3` | Included, with the compiler's peephole optimization off | Evaluated | Yes |

Choose the flag explicitly in your [build command](../../guides/amxx-use-compiler-options/). The [stock CLI help][stock-help] labels `-d1` the default, but in this pinned build the fixture compiled without `-d` produced the same bytecode and debug data as explicitly using `-d2`. The [compiler initialization][stock-default] and [option parser][stock-modes] explain that result. Do not infer the effective setting from the help label or the name of a build preset.

**Do not put work inside `assert`.** For example, `assert ++count == 1;` increases `count` in checked builds and leaves it alone with `-d0`. Write `++count;` first, then `assert count == 1;`. The same applies to a call that removes a task, allocates a handle, or updates a score. A compiler can still parse and type-check the expression at `-d0`; it discards the generated code, so the expression does not run.

## Make required build checks unconditional

The round example's `#assert` verifies a constant relationship in checked builds. The [pinned preprocessor][stock-preprocessor] skips that directive under `-d0`. If a bad relationship must block every build, replace it with a conditional error:

~~~pawn
#if ROUND_LIMIT < 1 || ROUND_LIMIT > SCORE_CAPACITY
    #error ROUND_LIMIT must fit the score table
#endif
~~~

That branch uses the [ordinary preprocessor error directive][stock-error], which does not depend on debug mode. For a real checked-build example, the stock [legacy DBI header][dbi-example] uses `#assert` to diagnose an include order it does not support. That is a compiler-time check, not a runtime assertion or a recommendation to use DBI.

The mode table was checked with the stock compiler's emitted instructions and a standalone AMX interpreter built from the same pinned source. It does not rely on the compiler wrapper's exit status or on the presence of a file named `.amxx`: after a fatal diagnostic, this wrapper could still return zero and leave an invalid artifact.

[stock-assert]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L5314-L5335
[vm-halt]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/amxxpc/amx.cpp#L3396-L3415
[stock-help]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/amxxpc/amxxpc.cpp#L351-L354
[stock-default]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L968-L976
[stock-modes]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L1112-L1128
[stock-preprocessor]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc2.c#L989-L998
[stock-error]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc2.c#L1375-L1381
[dbi-example]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/dbi.inc#L28-L37
