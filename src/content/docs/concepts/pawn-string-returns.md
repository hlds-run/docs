---
title: How Pawn returns strings from functions
description: See what stock AMX Mod X 1.10.0.5490 copies on an array return, which shapes work, and when to prefer a caller-owned buffer.
---

Yes, a Pawn helper can return a string. In this example, it returns an array with a known size. The compiler copies that array to temporary storage in the caller before destroying the helper’s local variables. It does **not** give the caller a pointer to a local variable.

## The example, with current plugin metadata

~~~pawn playground title="plugin.sma"
#include <amxmodx>

public stock const PluginName[] = "Hello Pawn";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "Playground";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/pawn-string-returns/";
public stock const PluginDescription[] = "Print a fixed-size string returned by a Pawn helper.";

public plugin_init()
{
    server_print("Hello from Pawn!" + "%s", getParam());
}

getParam() {
    new const param[] = "newparam"
    return param
}
~~~

The original formatting and return expression are unchanged; the example uses the current metadata declarations. It compiles with stock AMX Mod X 1.10.0.5490. The expected server console output is:

```text
Hello from Pawn!newparam
```

Here, `+` joins **two string literals** into the format string `"Hello from Pawn!%s"` at compile time. It does not join two runtime strings and does not add a space. At runtime, [`server_print`](../../reference/amxx/amxmodx/server_print/) formats the array produced by `getParam()` for `%s`. For a space after the exclamation mark, write `server_print("Hello from Pawn! %s", getParam());`.

## Where the characters go

```mermaid
sequenceDiagram
    accTitle: Returning an array copies it into the caller's temporary
    participant Caller
    participant Helper as getParam
    participant Print as server_print
    Caller->>Caller: Reserve nine result cells
    Caller->>Helper: Call with result destination
    Helper->>Helper: Create a local array
    Helper-->>Caller: Copy local cells into the result
    Caller->>Print: Pass the temporary as %s
    Print-->>Caller: Return
    Caller->>Caller: Reclaim the temporary
```

`new const param[] = "newparam"` infers nine cells: eight characters plus the terminating zero. `const` makes the array read-only; it is not what makes returning it safe.

Returning an array is a documented Pawn feature, not an AMX Mod X workaround. In CompuPhase’s [*Pawn Language Guide*, **Functions**, printed page **71** (PDF page **75**)](https://raw.githubusercontent.com/compuphase/pawn/66e67291326b193045e52e4d6bcb51663260d6c3/doc/pawn-lang.pdf#page=75), look near the top of the page, immediately before **Function arguments (call-by-value versus call-by-reference)**. Search the PDF for `If a function returns an array`:

> If a function returns an array, all return statements must specify an array with the same size and the same dimensions.

A Pawn string is stored in an array, which is why the named local string array in this example can be returned. The behavior verified below is for stock **AMX Mod X 1.10.0.5490**; check the compiler you actually ship with before assuming the same behavior in another branch or fork.

In the exact sample’s assembly listing, the compiler [reserves the result on the AMX heap and passes its address as a hidden argument](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc3.c#L1896-L1912). It emits `heap 24` at the call site and `movs 24` for the return copy: `24` is hexadecimal in this listing, so that is **36 bytes**, or nine 32-bit cells. The [return compiler code](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L5493-L5531) generates the copy, and [the AMX interpreter implements `MOVS` as a byte copy](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amx.cpp#L3401-L3415). After `server_print` returns, the caller releases the temporary. This is a fixed-size copy, not a string-length scan or ownership transfer.

## What the compiler needs to know

| Return expression | What to expect in stock 1.10.0.5490 |
| --- | --- |
| `return param;` where `param` has an inferred or explicit fixed size | Works. The compiler knows the size needed at the call site. |
| Two branches that return arrays of the same dimensions and lengths | Works when the other type/tag checks pass; the text inside may differ. |
| Two branches that return differently sized arrays | Rejected. Even text of similar length needs matching array sizes, not just matching tags. |
| `return "newparam";` | Rejected with error 039 on this build. Put the literal in a named array before returning it. |
| `return text;` where the function only receives `const text[]` | Do not use this as a dynamically sized result. In a tested case the compiler accepted it but emitted a zero-byte copy and no result allocation. |

These rules are about calls made directly by Pawn code with a matching compile-time signature. A `public` AMX Mod X callback is invoked by the host according to a separate API contract. Do not substitute an array return for an ordinary callback result such as `PLUGIN_CONTINUE`.

## When to let the caller supply a buffer

A fixed-size array result is convenient for a short private helper with a stable size. Prefer the explicit output-buffer pattern for a reusable API if the caller chooses the capacity, needs the result later, or wants a separate integer return value. The caller passes a writable array and its limit; the function can then report how much it wrote or use its scalar return for status.

~~~pawn playground title="string_returns.sma"
#include <amxmodx>

public stock const PluginName[] = "String returns";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "Example";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/pawn-string-returns/";
public stock const PluginDescription[] = "Compare an array return with an explicit caller-owned text buffer.";

public plugin_init()
{
    server_print("[array return] %s", GetFixedText());

    new text[24];
    new length = WriteDefaultText(text, charsmax(text));

    server_print("[output buffer] %s (%d characters)", text, length);
}

GetFixedText()
{
    new const text[] = "newparam";
    return text;
}

WriteDefaultText(output[], maxLength)
{
    return copy(output, maxLength, "newparam");
}
~~~

Expected server console output:

```text
[array return] newparam
[output buffer] newparam (8 characters)
```

With a 24-cell array, `charsmax(text)` passes 23 and leaves room for the zero terminator. [`copy`](../../reference/amxx/string/copy/) respects that limit and returns the number of characters actually copied, not the original length. Try changing the declaration to `new text[5];`: the fixed-array result stays `newparam`, while the output-buffer result becomes `newp (4 characters)`.

For other arrays and scalar arguments, see [when Pawn passes by reference and when it copies](../amxx-pawn-reference-vs-copy/).
