---
title: What an AMX Mod X cvar pointer really is
description: See what get_cvar_pointer returns to Pawn, why it is not the cvar's value or a numbered ID, and how to cache and use it correctly.
---

On a Counter-Strike server with `mp_friendlyfire 0`, [`get_cvar_pointer("mp_friendlyfire")`](../../reference/amxx/cvars/get_cvar_pointer/) can return a nonzero cell, while [`get_pcvar_num(pcvar)`](../../reference/amxx/cvars/get_pcvar_num/) returns zero. There is no contradiction: **the first value identifies the setting; the second is the current setting**. A zero from the lookup means it did not find the ConVar; a zero from a successful read can be a perfectly valid value.

## An actual pointer, used as an opaque handle

In AMX Mod X 1.10.0.5490, the [native looks the name up][lookup] and puts the engine's `cvar_t *` in a Pawn cell. The [engine record][record] has fields such as the setting's name, string, flags, and numeric value. [`get_pcvar_num` casts the cell back to that pointer][read] and reads the numeric field as an integer. It does not search for the name again. `get_pcvar_float` reads the floating-point field; `get_pcvar_string` copies the text into a Pawn buffer.

~~~mermaid
flowchart LR
  accTitle: A cvar name resolves to a handle, and the handle can be used to read the current value
  N["Name: mp_friendlyfire"] -->|"get_cvar_pointer"| H["Handle: engine cvar pointer in a cell"]
  H -->|"get_pcvar_num"| V["Value: 0 or 1"]
~~~

**Opaque** describes how Pawn code should use it, not whether the native implementation uses an actual address. It isn't a Pawn array index, a Pawn variable address, or a counter that starts at zero. Pass the original cell to the ConVar natives that expect it. Don't compute the next handle, use it as an address to read arbitrary memory, or save it in a config or database. The native's null check doesn't make arbitrary nonzero cells valid.

Not all handles work this way. For example, [`ArrayCreate`](../../reference/amxx/cellarray/ArrayCreate/) gives Pawn a [slot number plus one][array], and the [handle table][table] subtracts one and checks the slot before use. Freed slots can be reused. A cvar pointer bypasses that kind of handle table, while a dynamic array handle uses it. In either case, obtain the handle from the API instead of guessing the next number. Ownership differs too: release a dynamic array you own with `ArrayDestroy`; don't try to free a ConVar reference.

## Cache the reference, not a stale value

**Before:** `get_cvar_num("mp_friendlyfire")` is fine for a one-off check in a known game. It does a lookup by name; in the [pinned implementation][by-name], a missing cvar also produces zero. Don't cache that result if you need changes to show up later, or pass it where a native expects a pointer.

**After:** resolve the name once after the game or module has registered it, check the result, and read the value when needed. For a setting your plugin defines, [`create_cvar`](../../reference/amxx/cvars/create_cvar/) already gives you the pointer. Reacquire references when the plugin initializes, and look up a setting from a late-loading dependency only after it becomes available.

~~~pawn title="pcvar_reference_demo.sma"
#include <amxmodx>

new g_friendlyFireCvar;

public stock const PluginName[] = "Cvar reference demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-cvar-pointer-handles/";
public stock const PluginDescription[] = "Resolve a ConVar handle and print the value read through it.";

public plugin_init() {
    g_friendlyFireCvar = get_cvar_pointer("mp_friendlyfire");
    register_srvcmd("docs_show_friendlyfire", "show_friendlyfire");
}

public show_friendlyfire() {
    if (g_friendlyFireCvar == 0) {
        server_print("mp_friendlyfire is unavailable");
        return PLUGIN_HANDLED;
    }

    server_print("mp_friendlyfire: %d", get_pcvar_num(g_friendlyFireCvar));
    return PLUGIN_HANDLED;
}
~~~

On a private Counter-Strike server, change `mp_friendlyfire` from 0 to 1 and run `docs_show_friendlyfire` after each change. The same saved reference should read the new value. The example uses a server-console command and doesn't change any setting itself.

For a setting read continuously, [`bind_pcvar_num(pcvar, variable)`](../../reference/amxx/cvars/bind_pcvar_num/) is another option: keep the cvar pointer as the first argument and pass a **global Pawn variable** by reference as the second. The [binding initializes that variable][bind] and updates it when the setting changes. Assigning to the bound variable does not change the setting. See [when to read or bind a ConVar](../amxx-cvar-reading-and-binding/) for the timing and trade-offs.

[lookup]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/cvars.cpp#L100-L109
[record]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/common/cvardef.h#L33-L40
[read]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/cvars.cpp#L297-L340
[array]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/datastructs.cpp#L14-L39
[table]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/natives_handles.h#L46-L74
[by-name]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/cvars.cpp#L188-L197
[bind]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CvarManager.cpp#L393-L440
