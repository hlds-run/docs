---
title: Inspect the metadata of a loaded AMX Mod X plugin
description: Report the filename, title, version, and status of the actual plugin loaded by the current server.
---

After a deployment, a manifest can tell you what should have been installed. It cannot tell you what the current server actually loaded. Start with `amxx plugins` for the broad view. Use AMX Mod X's plugin registry when a local health command needs to print the identity of the code that received it.

~~~mermaid
flowchart LR
    File["Installed .amxx"] --> Load["AMX Mod X loads a plugin entry"]
    Load --> Meta["Registry: filename, title, version, status"]
    Command["Command runs in that plugin"] --> Registry["get_plugin(-1, ...)"]
    Registry --> Meta
~~~

## Read the current plugin entry

Call [`get_plugin`](../../reference/amxx/amxmodx/get_plugin/) with a negative index to select the calling plugin. The first output is the binary filename; the second is the display title. They need not match. The [native implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L1536-L1574) selects the registry entry by the current AMX instance for a negative index. It returns an ID or `-1` on a miss, so do not treat zero as a failure.

~~~pawn playground title="plugin_identity.sma"
#include <amxmodx>

public stock const PluginName[] = "Plugin identity probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-inspect-loaded-plugin-metadata/";
public stock const PluginDescription[] = "Print the metadata of the running deployment.";

public plugin_init()
{
    register_srvcmd("plugin_identity", "CommandPluginIdentity");
}

public CommandPluginIdentity()
{
    new binary[64], title[64], version[32], author[64], status[32];
    new entry = get_plugin(-1, binary, charsmax(binary), title, charsmax(title),
        version, charsmax(version), author, charsmax(author), status, charsmax(status));

    if (entry == -1)
    {
        server_print("No plugin registry entry was returned.");
        return PLUGIN_HANDLED;
    }

    server_print("%s (%s %s by %s): %s", binary, title, version, author, status);
    return PLUGIN_HANDLED;
}
~~~

## Distinguish stale code from missing code

1. Compile as `plugin_identity.amxx`, install it on a test server, and run `plugin_identity`. Expect the filename and version `1.0`.
2. Build version `1.1`, copy it over, and restart or change map so AMX Mod X reads the binary again. Verify the new version is reported. If both builds have the same version, this probe cannot distinguish them. Release builds should carry distinct version identifiers.
3. If the command is missing, its plugin may never have reached `plugin_init`. Use the server's registry and logs to [diagnose why a plugin did not load](../amxx-plugin-wont-load/).

Do not save a plugin registry index across map loads or depend on it as a stable external ID. For artifact integrity, [check the deployed binary](../amxx-verify-plugin-artifact/) rather than treating self-reported version metadata as a checksum.
