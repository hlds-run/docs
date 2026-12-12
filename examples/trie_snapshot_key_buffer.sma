#include <amxmodx>
#include <celltrie>

public stock const PluginName[] = "Trie snapshot key buffers";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/reference/amxx/celltrie/";
public stock const PluginDescription[] = "Detect keys that do not fit a bounded destination buffer.";

public plugin_init()
{
    new Trie:rotation = TrieCreate();
    TrieSetCell(rotation, "de_dust2", 1);
    TrieSetCell(rotation, "de_inferno", 1);

    new Snapshot:keys = TrieSnapshotCreate(rotation);
    new count = TrieSnapshotLength(keys);
    new name[32];
    for (new index = 0; index < count; index++)
    {
        // The size includes the terminator. Refuse truncation before copying.
        if (TrieSnapshotKeyBufferSize(keys, index) > sizeof name)
        {
            server_print("Skipping map key at index %d: name too long", index);
            continue;
        }
        TrieSnapshotGetKey(keys, index, name, charsmax(name));
        server_print("Map key: %s", name);
    }

    TrieSnapshotDestroy(keys);
    TrieDestroy(rotation);
}
