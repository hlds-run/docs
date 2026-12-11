---
title: Validate map choices before adding them to a vote
description: Reject malformed configuration entries, distinguish invalid maps from the current map, and keep only usable vote candidates.
---

A name in a rotation file is a proposal, not proof the server can load that map. Check it before adding a menu item. Keep the validation separate from anything that changes the active map.

~~~mermaid
flowchart LR
    Line["Parsed basename"] --> Shape{"Allowed characters?"}
    Shape -->|Yes| Engine{"Engine accepts it?"}
    Engine -->|Yes| Current{"Current map?"}
    Current -->|No| Vote["Add candidate"]
    Shape -->|No| Skip["Skip and explain"]
    Engine -->|No| Skip
    Current -->|Yes| Skip
~~~

## Apply the checks in order

1. Parse one map basename, such as `de_dust2`, from the configuration. Reject missing or truncated names. This recipe permits ASCII letters, digits, underscores, and hyphens; widen that policy deliberately if your map collection uses other characters.
2. Ask [`is_map_valid`](../../reference/amxx/amxmodx/is_map_valid/) about the basename. The native delegates to an [engine map-validity check](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L803-L807). This is not a test of custom resources, client downloads, or an end-to-end map start.
3. Compare it with [`get_mapname`](../../reference/amxx/amxmodx/get_mapname/) if your vote should leave out the current map. That is a vote policy, not an engine failure.
4. Insert the remaining name once. If no candidate remains, do not open a voting menu; report the configuration problem to the operator.

The check below never changes maps. It can be installed temporarily to see how your own server treats a name.

~~~pawn playground title="map_choice_probe.sma"
#include <amxmodx>

public stock const PluginName[] = "Map choice probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-validate-map-choices/";
public stock const PluginDescription[] = "Inspect whether a map can enter the vote.";

public plugin_init()
{
    register_srvcmd("map_choice_check", "CommandMapChoiceCheck");
}

public CommandMapChoiceCheck()
{
    new name[64], active[64];
    if (read_argc() != 2 || !read_argv(1, name, charsmax(name))
        || strlen(name) == charsmax(name) || !IsVoteBasename(name))
    {
        server_print("Usage: map_choice_check <map basename>");
        return PLUGIN_HANDLED;
    }

    get_mapname(active, charsmax(active));
    if (!is_map_valid(name))
    {
        server_print("Engine did not accept '%s'.", name);
    }
    else if (equali(name, active))
    {
        server_print("Valid, but already the active map.");
    }
    else
    {
        server_print("Eligible map candidate: %s", name);
    }

    return PLUGIN_HANDLED;
}

bool:IsVoteBasename(const name[])
{
    for (new i; name[i]; i++)
    {
        new ch = name[i];
        if (!('a' <= ch && ch <= 'z') && !('A' <= ch && ch <= 'Z')
            && !('0' <= ch && ch <= '9') && ch != '_' && ch != '-')
        {
            return false;
        }
    }
    return true;
}
~~~

## Verify before enabling a vote

Run the command with your current map, a second installed map, and a nonexistent but syntactically valid name. The three outcomes should be respectively `already the active map`, `Eligible map candidate`, and `Engine did not accept`. Also pass a name containing a slash: it should fail the plugin policy before reaching the engine. Try an actual transition on a test server if you changed custom maps or their resources.
