#include <amxmodx>
#include <nvault>

public stock const PluginName[] = "Persistent map start count";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/reference/amxx/nvault/";
public stock const PluginDescription[] = "Keep a separate start counter for each map in nVault.";

public plugin_init()
{
    new vault = nvault_open("hlds_docs_map_start_count");
    if (vault == INVALID_HANDLE)
    {
        set_fail_state("Could not open map start counter vault");
        return;
    }

    new map[32], previous[16], updated[16], writtenAt;
    get_mapname(map, charsmax(map));

    new starts = 0;
    if (nvault_lookup(vault, map, previous, charsmax(previous), writtenAt))
    {
        starts = str_to_num(previous);
        server_print("%s was last updated at Unix time %d", map, writtenAt);
    }

    num_to_str(starts + 1, updated, charsmax(updated));
    nvault_set(vault, map, updated);
    nvault_close(vault);
    server_print("%s has started %s time(s)", map, updated);
}
