#include <amxmodx>
#include <celltrie>

public stock const PluginName[] = "Inspect a map profile";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/reference/amxx/celltrie/";
public stock const PluginDescription[] = "Store and inspect mixed map settings by key.";

public plugin_init()
{
    new Trie:profile = TrieCreate();
    new const bounds[] = { 4, 12 };

    TrieSetString(profile, "map", "de_dust2");
    TrieSetCell(profile, "minimum_players", 4);
    TrieSetArray(profile, "round_bounds", bounds, sizeof bounds);
    TrieSetString(profile, "legacy_alias", "Dust II");
    if (TrieKeyExists(profile, "legacy_alias"))
    {
        TrieDeleteKey(profile, "legacy_alias");
    }

    new map[32], limits[2], written;
    if (TrieGetString(profile, "map", map, charsmax(map))
        && TrieGetArray(profile, "round_bounds", limits, sizeof limits, written)
        && written == sizeof limits)
    {
        server_print("%s: %d to %d rounds", map, limits[0], limits[1]);
    }

    // Sort separately if order matters. Do not add or delete keys while iterating.
    new TrieIter:iter = TrieIterCreate(profile);
    server_print("Inspecting %d settings", TrieIterGetSize(iter));

    new key[32], value, text[32], pair[2], pairSize;
    for (; !TrieIterEnded(iter); TrieIterNext(iter))
    {
        TrieIterGetKey(iter, key, charsmax(key));
        if (TrieIterGetCell(iter, value))
        {
            server_print("%s: %d", key, value);
        }
        else if (TrieIterGetString(iter, text, charsmax(text)))
        {
            server_print("%s: %s", key, text);
        }
        else if (TrieIterGetArray(iter, pair, sizeof pair, pairSize) && pairSize == sizeof pair)
        {
            server_print("%s: [%d, %d]", key, pair[0], pair[1]);
        }
    }

    TrieIterDestroy(iter);
    TrieClear(profile);
    server_print("Settings after reset: %d", TrieGetSize(profile));
    TrieDestroy(profile);
}
