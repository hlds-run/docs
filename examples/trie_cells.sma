#include <amxmodx>
#include <celltrie>

public plugin_init()
{
    new Trie:counts = TrieCreate();
    TrieSetCell(counts, "visits", 1);
    new visits;
    TrieGetCell(counts, "visits", visits);
    TrieDestroy(counts);
}
