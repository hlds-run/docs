---
title: Reload a dynamic list safely in an AMX Mod X plugin
description: Build a replacement Array of strings, keep the old list if validation fails, and release each handle at the end of its lifetime.
---

Use a normal Pawn array when the item count is known and fixed. Use an AMX Mod X dynamic `Array` when you need to keep a list across callbacks but the number of items can change. In this example, a server-console command replaces a list of notices; another command prints the current snapshot.

The important part is the order: **build and validate the replacement first, publish it second, and only then destroy the old list**. Clearing the live list before validation would leave a partial update if a later entry is invalid.

## Build the reloadable list

Save this as `reload_notices.sma`. Compile and load it on a private server using the [first plugin tutorial][first]. This example uses server-console commands so you can test both success and failure without separate file I/O or client permissions.

~~~pawn title="reload_notices.sma"
#include <amxmodx>

const NoticeCells = 65;
new Array:g_Notices = Invalid_Array;

public stock const PluginName[] = "Reloadable Notices";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-reload-dynamic-array/";
public stock const PluginDescription[] = "Swap a validated notice list and release the replaced array.";

public plugin_init()
{
    register_srvcmd("notice_reload", "ReloadNotices");
    register_srvcmd("notice_list", "ListNotices");
}

public ReloadNotices()
{
    new argc = read_argc();
    if (argc < 2)
    {
        server_print("Usage: notice_reload ^"First notice^" ^"Second notice^"");
        return PLUGIN_HANDLED;
    }

    new Array:next = ArrayCreate(NoticeCells);
    new text[NoticeCells + 4];
    for (new i = 1; i < argc; i++)
    {
        new length = read_argv(i, text, charsmax(text));
        if (length == 0 || length >= NoticeCells)
        {
            ArrayDestroy(next);
            server_print("Argument %d must be 1 to %d bytes; keeping old notices.", i, NoticeCells - 1);
            return PLUGIN_HANDLED;
        }

        ArrayPushString(next, text);
    }

    new Array:old = g_Notices;
    g_Notices = next;
    if (old != Invalid_Array)
        ArrayDestroy(old);

    server_print("Loaded %d notices.", ArraySize(g_Notices));
    return PLUGIN_HANDLED;
}

public ListNotices()
{
    if (g_Notices == Invalid_Array)
    {
        server_print("No notices loaded.");
        return PLUGIN_HANDLED;
    }

    new text[NoticeCells], count = ArraySize(g_Notices);
    for (new i = 0; i < count; i++)
    {
        ArrayGetString(g_Notices, i, text, charsmax(text));
        server_print("[%d] %s", i, text);
    }
    return PLUGIN_HANDLED;
}

public plugin_end()
{
    if (g_Notices != Invalid_Array)
        ArrayDestroy(g_Notices);
}
~~~

## Run a successful and a rejected reload

Paste these commands one at a time into the **server console**. The text in the last column is what to look for; the timestamps and prefixes may differ by host.

| Command | Expected result |
| --- | --- |
| `notice_list` | `No notices loaded.` |
| `notice_reload "Practice is open" "Next map soon"` | `Loaded 2 notices.` |
| `notice_list` | `[0] Practice is open`, followed by `[1] Next map soon`. |
| `notice_reload "Discard this candidate" ""` | If the engine passes the empty quoted argument, it is rejected and the old list remains. |
| `notice_reload "Discard this too" "12345678901234567890123456789012345678901234567890123456789012345"` | `Argument 2 must be 1 to 64 bytes; keeping old notices.` |
| `notice_list` | The same two original lines. Neither candidate was published. |
| `notice_reload "New list"`, then `notice_list` | `Loaded 1 notices.` and only `[0] New list`. |

## Keep capacity, count and ownership separate

- **Item size:** [`ArrayCreate`][create] takes the number of *cells per item*. It does not cap the number of entries. A normal unpacked Pawn string needs one cell per byte plus a terminator. The temporary input buffer has four extra cells so the read can still detect an input over the limit when a multibyte character at the end of the buffer has to be dropped. [`ArrayPushString`][push] copies the contents; reusing the input buffer on the next loop iteration does not change the stored entry.
- **Item count:** [`ArraySize`][size] is the number of items actually pushed, not reserved capacity. Iterate over `0 <= i < count`; [`ArrayGetString`][get] copies an entry out. Use an ordinary loop when inspection does not mutate the list. If you later add deletion, iterate backwards or adjust the index after a removal so shifted entries are not skipped.
- **Owner:** On rejection only the candidate is destroyed. On success `g_Notices` owns the replacement; the old handle can be destroyed immediately because readers do not retain it across callbacks. At teardown, destroy the final live handle. [`ArrayDestroy`][destroy] sets the variable passed by reference to zero; it cannot clear other variables that happen to hold the same handle. In a delayed callback, read the current list from its owner or copy the actual string you need, rather than retaining a handle to an old list.

The [AMX Mod X include at the tested revision][include] spells out the array lifetime contract. See [resource ownership][ownership] for the same issue with other native handles.

[first]: ../../tutorials/amxx-first-plugin/
[ownership]: ../../concepts/amxx-resource-ownership/
[create]: ../../reference/amxx/cellarray/ArrayCreate/
[push]: ../../reference/amxx/cellarray/ArrayPushString/
[size]: ../../reference/amxx/cellarray/ArraySize/
[get]: ../../reference/amxx/cellarray/ArrayGetString/
[destroy]: ../../reference/amxx/cellarray/ArrayDestroy/
[include]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/cellarray.inc
