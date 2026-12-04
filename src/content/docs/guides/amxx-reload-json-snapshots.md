---
title: Keep an AMX Mod X JSON section across configuration reloads
description: Validate and deep-copy a nested JSON section before swapping the active configuration. Keep a working snapshot when a reload fails.
---

A map plugin reads a JSON profile with nested settings. It wants to reload that profile without dropping the current one if the new file is malformed. The object returned by [`json_object_get_value`](../../reference/amxx/json/json_object_get_value/) is a view into the parsed tree, not an independently owned profile. Save the view in a global and the next cleanup may invalidate the data that the global points to.

This recipe targets the stock JSON module in AMX Mod X 1.10.0.5490. For the basic handle rules and other modules, see [Release resources from AMX Mod X modules](../amxx-module-resource-cleanup/).

## Build the replacement before changing the active profile

The order matters: parse the candidate, validate the part you will keep, copy it, then replace the old snapshot. Releasing the temporary view before the document makes the distinction explicit:

- **View:** free the handle; its value remains owned by the parsed document. Don't use it after replacing or freeing that value.
- **Deep copy:** owns a separate tree, including nested objects and arrays. Releasing the original document doesn't affect it.
- **Scalar:** if you only need one limit, store an integer instead. A deep copy is useful when callers need to traverse several nested values later.

The pinned module [creates a non-owning wrapper for the child](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/json/JsonMngr.cpp#L291-L303) and [creates an owning handle for the deep copy](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/json/JsonMngr.cpp#L219-L229). The two handles look alike in Pawn; ownership is a property of the call that produced them, not the `JSON:` tag.

~~~pawn title="json_snapshot_reload.sma"
#include <amxmodx>
#include <json>

public stock const PluginName[] = "JSON Snapshot Reload";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";

new JSON:g_Profile = Invalid_JSON;

public plugin_init()
{
    register_srvcmd("json_snapshot_demo", "RunSnapshotDemo");
}

public plugin_end()
{
    if (g_Profile != Invalid_JSON)
    {
        json_free(g_Profile);
    }
}

public RunSnapshotDemo()
{
    if (!ApplyProfile("{^"profile^":{^"limits^":{^"minPlayers^":3}}}"))
    {
        server_print("[snapshot] Fixture did not load");
        return PLUGIN_HANDLED;
    }

    if (!ApplyProfile("{^"profile^":{^"limits^":{^"minPlayers^":^"invalid^"}}}"))
    {
        server_print("[snapshot] Rejected replacement");
    }

    server_print("[snapshot] Active minPlayers = %d",
        json_object_get_number(g_Profile, "limits.minPlayers", true));

    return PLUGIN_HANDLED;
}

bool:ApplyProfile(const document[])
{
    new JSON:root = json_parse(document);
    if (root == Invalid_JSON)
    {
        return false;
    }

    new JSON:view = json_object_get_value(root, "profile");
    new JSON:nextProfile = Invalid_JSON;
    if (view != Invalid_JSON)
    {
        if (json_is_object(view)
            && json_object_has_value(view, "limits.minPlayers", JSONNumber, true))
        {
            new Float:value = json_object_get_real(view, "limits.minPlayers", true);
            if (value >= 1.0 && value <= 32.0 && float(floatround(value)) == value)
            {
                nextProfile = json_deep_copy(view);
            }
        }

        json_free(view);
    }

    json_free(root);
    if (nextProfile == Invalid_JSON)
    {
        return false;
    }

    if (g_Profile != Invalid_JSON)
    {
        json_free(g_Profile);
    }

    g_Profile = nextProfile;
    return true;
}
~~~

The last `true` in the getters enables dot-path lookup. The check rejects a string such as `"3"`, a fractional number, and an out-of-range value rather than silently accepting a fallback. Check against `Invalid_JSON`, not zero: the handle table may allocate zero for a real document.

## Verify the failure case as well as a valid replacement

![AMX Mod X compiler 1.10.0.5490 successfully builds json_snapshot_reload.sma.](../../../assets/json-snapshot-reload-compile.webp)

*Actual compiler output displayed in a log viewer. This verifies compilation, not a run in GoldSrc.*

On a private server, run `json_snapshot_demo` in the server console. The expected lines are `[snapshot] Rejected replacement` and `[snapshot] Active minPlayers = 3`. Then change the rejected fixture to a valid integer such as `8`; the rejection should disappear and the reported limit should become `8`. Also try malformed JSON and a missing `profile`. Neither should replace the last valid snapshot.

Don't cache borrowed views alongside `g_Profile`. Resolve a child when you need it and release the wrapper after reading it. If a timer needs the old profile even after a successful reload, pass the values it needs or give it its own deep copy and a defined cleanup path.
