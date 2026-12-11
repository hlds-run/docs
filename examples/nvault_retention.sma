#include <amxmodx>
#include <nvault>

public stock const PluginName[] = "nVault retention demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/reference/amxx/nvault/";
public stock const PluginDescription[] = "Compare expiring and permanent entries in a dedicated demo vault.";

const SecondsPerDay = 86400;

public plugin_init()
{
    register_srvcmd("nvault_retention_demo", "RunDemo");
}

public RunDemo()
{
    new vault = nvault_open("hlds_docs_retention_demo");
    if (vault == INVALID_HANDLE)
    {
        server_print("[nVault demo] Could not open the demo vault");
        return PLUGIN_HANDLED;
    }

    new now = get_systime();
    nvault_set(vault, "stale", "dust2");
    nvault_touch(vault, "stale", now - 2 * SecondsPerDay);
    nvault_set(vault, "recent", "inferno");
    nvault_pset(vault, "schema", "1");

    // Prune by timestamp only in this dedicated vault, not in production data.
    new removed = nvault_prune(vault, 0, now - SecondsPerDay);

    new value[32], timestamp;
    // Use lookup when you need to distinguish missing from an empty string.
    if (nvault_lookup(vault, "recent", value, charsmax(value), timestamp))
    {
        nvault_get(vault, "recent", value, charsmax(value));
        server_print("[nVault demo] recent=%s, pruned=%d", value, removed);
    }
    server_print("[nVault demo] permanent schema=%d", nvault_get(vault, "schema"));

    // Explicit deletion is still possible, including for a permanent entry.
    nvault_remove(vault, "recent");
    nvault_remove(vault, "schema");
    nvault_close(vault);
    return PLUGIN_HANDLED;
}
