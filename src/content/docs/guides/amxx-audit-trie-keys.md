---
title: Audit configured keys while updating a Pawn Trie
description: Use a key snapshot to remove retired rules safely without iterating a live AMX Mod X hash map.
---

A map-specific rule table can contain entries left over from an older configuration. If you need to remove entries while checking them, take a snapshot of the keys. Do not iterate the live hash map and assume its cursor will remain usable after a write.

~~~mermaid
flowchart LR
    Table["Live map: keys and values"] --> Snap["Snapshot: key strings only"]
    Snap --> Check["Check each original name"]
    Check -->|Retired| Remove["Remove from the live map"]
~~~

## Use a key snapshot

1. Call [`TrieSnapshotCreate`](../../reference/amxx/celltrie/TrieSnapshotCreate/) before removing anything.
2. Walk indices from zero through [`TrieSnapshotLength`](../../reference/amxx/celltrie/TrieSnapshotLength/) minus one. Call [`TrieSnapshotGetKey`](../../reference/amxx/celltrie/TrieSnapshotGetKey/) to copy a name.
3. Apply changes to the original Trie. Destroy the snapshot even if no keys need changing.

The snapshot does not contain values. If a changed value matters, look it up in the live Trie and handle a miss. New keys are not added to an existing snapshot, and the snapshot has no alphabetical ordering guarantee. The [pinned snapshot implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/trie_natives.cpp#L383-L479) copies key strings and allocates a separate handle.

~~~pawn playground title="audit_trie_keys.sma"
#include <amxmodx>
#include <celltrie>

public stock const PluginName[] = "Audit rule keys";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-audit-trie-keys/";
public stock const PluginDescription[] = "Remove retired keys from a configuration table.";

public plugin_init()
{
    register_srvcmd("rule_audit_demo", "CommandAuditDemo");
}

public CommandAuditDemo()
{
    new Trie:rules = TrieCreate();
    TrieSetCell(rules, "warmup_seconds", 45);
    TrieSetCell(rules, "old_bonus", 5);
    TrieSetCell(rules, "old_penalty", 2);

    new Snapshot:snapshot = TrieSnapshotCreate(rules);
    new count = TrieSnapshotLength(snapshot);
    new key[64], removed;

    for (new i; i < count; i++)
    {
        if (TrieSnapshotKeyBufferSize(snapshot, i) > sizeof key)
        {
            server_print("Skipping oversized key at snapshot index %d", i);
            continue;
        }

        TrieSnapshotGetKey(snapshot, i, key, charsmax(key));
        if (containi(key, "old_") == 0 && TrieDeleteKey(rules, key))
        {
            removed++;
        }
    }

    server_print("Removed %d; kept %d.", removed, TrieGetSize(rules));
    TrieSnapshotDestroy(snapshot);
    TrieDestroy(rules);
    return PLUGIN_HANDLED;
}
~~~

## Verify the result

Run `rule_audit_demo` in the server console. Expect `Removed 2; kept 1.` Add another `old_` key and verify the removal count increases by one. The order of removals is not part of the test.

The example skips an oversized key rather than letting a truncated name remove a different entry. In production, enforce one key length limit at insertion, or treat an oversized key as a configuration error. Use a snapshot for bounded administrative passes, not for something that runs every frame. For replacement of the entire configuration, see [Reload a dynamic array without losing the live configuration](../amxx-reload-dynamic-array/).
