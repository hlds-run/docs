#include <amxmodx>
#include <celltrie>

public stock const PluginName[] = "Map vote counts";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/reference/amxx/celltrie/";
public stock const PluginDescription[] = "Look up a map's vote count and enumerate known map keys.";

public plugin_init()
{
    new Trie:votes = TrieCreate();
    TrieSetCell(votes, "de_dust2", 3);
    TrieSetCell(votes, "de_inferno", 0);

    // Keep the snapshot alive while reading keys, then release both handles.
    new Snapshot:keys = TrieSnapshotCreate(votes);
    new count = TrieSnapshotLength(keys);
    new key[32], value;
    for (new index = 0; index < count; index++)
    {
        TrieSnapshotGetKey(keys, index, key, charsmax(key));
        // A stored zero is a value, not a missing entry.
        if (TrieGetCell(votes, key, value))
        {
            server_print("%s: %d vote(s)", key, value);
        }
    }

    TrieSnapshotDestroy(keys);
    TrieDestroy(votes);
}
