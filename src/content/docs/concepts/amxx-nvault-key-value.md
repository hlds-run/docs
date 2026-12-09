---
title: How nVault stores AMX Mod X plugin data
description: Use local key-value storage for preferences and small records, understand nVault's journal, and choose a safe encoding for arrays.
---

Use nVault when your plugin usually asks one question: **“What did I save for this key?”** A player preference, progress counter, or local cooldown record is a good match. Choose SQLite via [SQLX](../../reference/amxx/sqlx/) when you want to filter or sort many records, build a leaderboard, or update several rows as a transaction. The key distinction is how you need to **read** the data, not how many fields it has.

| Data | Key | Value |
| --- | --- | --- |
| A player's preferred HUD mode | `prefs:<authenticated-player-id>` | `compact` |
| A per-player practice counter | `practice:<authenticated-player-id>` | `12` |
| Two settings saved as one record | `prefs:<authenticated-player-id>` | `v1 1 4`, meaning HUD on and sound level 4 |
| A checkpoint on each map | `checkpoint:<map>:<run-id>` | A small versioned record with documented fields |

A player slot can be reused and a display name can change. If a key represents an account, choose the [stable identity](../amxx-client-identity/) after authentication. Bots, pending IDs, and unauthenticated clients need explicit handling. Don't put passwords or other secrets in the key or value.

## What lives in memory and what lives on disk

For **AMX Mod X 1.10.0.5490**, [`nvault_open`](../../reference/amxx/nvault/nvault_open/) opens a named vault under `${amxx_datadir}/vault` and returns a handle, or `INVALID_HANDLE` on an open failure. A vault entry is a **string key, string value, and timestamp**. The module loads the `.vault` snapshot into an in-memory hash map, replays a leftover `.journal` if present, and starts a fresh journal when possible. While open, a lookup reads from memory; inserts, removals and pruning update memory and are logged to the journal if it is available. On a normal close the module attempts to rewrite the snapshot, then ends and removes the journal. [Open and close implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/nvault/NVault.cpp#L210-L294).

~~~mermaid
flowchart LR
    Snapshot["Saved .vault snapshot"] --> Open["Open vault"]
    OldJournal["Previous journal, if present"] --> Open
    Open --> Memory["In-memory key-value map"]
    Read["Lookup by key"] --> Memory
    Write["Set, remove or prune"] --> Memory
    Write --> Journal["Journal operations when available"]
    Memory --> Close["Normal close"]
    Close --> Snapshot
~~~

The journal helps recover operations that made it to the file. It is not a transaction log with a durable commit receipt. The pinned writer uses [buffered file writes](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/nvault/Binary.cpp#L17-L27), and the native's success after a set does not include confirmation that the journal write reached disk. The implementation can also keep a vault open when journal creation fails. Don't use it as the sole ledger for valuable or irreplaceable data. Keep backups from a stopped or cleanly closed writer, not a byte copy taken while the files are changing.

Give each vault a single owner: open once, call [`nvault_close`](../../reference/amxx/nvault/nvault_close/) at unload, and reset the handle to `INVALID_HANDLE`. In this build, [opening the same filename returns an existing handle](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/nvault/amxxapi.cpp#L43-L75); it is not an independent open with a separate lifetime. Another caller can invalidate it by closing it. Use a short, fixed vault name, not a path or text supplied by a player. Keep writes at meaningful save points, not on every game frame.

## Reads, timestamps and limits

| Call | What matters in plugin code |
| --- | --- |
| [`nvault_get`](../../reference/amxx/nvault/nvault_get/) | Reads the stored text. The integer and float forms convert it while reading; they do not prove that the key exists or that the original data had that type. A zero is not proof of a miss. |
| [`nvault_lookup`](../../reference/amxx/nvault/nvault_lookup/) | Returns whether the key exists and fills a value buffer and timestamp on success. Use it when “missing” must differ from an empty string, zero, or a malformed record. A true result does not guarantee the destination held the full value. |
| [`nvault_set`](../../reference/amxx/nvault/nvault_set/) and [`nvault_pset`](../../reference/amxx/nvault/nvault_pset/) | Both replace the value. `nvault_set` stamps the write with current Unix time. `nvault_pset` uses timestamp zero to protect the entry from pruning, not from explicit removal or a later overwrite. |
| [`nvault_prune`](../../reference/amxx/nvault/nvault_prune/) | Runs only when you call it. For `nvault_prune(vault, 0, cutoff)` with a positive cutoff, the pinned implementation removes only non-permanent entries strictly older than cutoff. Two zero bounds remove all non-permanent entries. |

The distinction is visible in the [native get and lookup implementations](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/nvault/amxxapi.cpp#L100-L193) and in [the prune and lookup logic](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/nvault/NVault.cpp#L309-L372). Looking up a value does not refresh its timestamp. [`nvault_touch`](../../reference/amxx/nvault/nvault_touch/) can create an empty entry on a miss. In this build a touch on an existing entry updates the in-memory stamp without appending a journal record for that change. If the timestamp is part of the application record, set the record explicitly instead of assuming reads or touches are durable.

Use short keys and bounded records. The [snapshot format](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/modules/nvault/NVault.cpp#L174-L191) uses an 8-bit key length and a 16-bit value length; those widths are not a promise that arbitrarily long strings are accepted safely. A key exceeding 255 bytes cannot be represented, and the engine's [native string bridge](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/string.cpp#L150-L183) may cap a value earlier. Choose your own smaller byte limits, reject oversized encodings before saving, and leave room for the string terminator when reading. An encoded value is text as far as the native is concerned: raw cells or data containing NUL are not a valid serialization.

## Save a two-field Pawn record

This private-server example owns a separate vault and registers two **server-console-only** commands. In Pawn the settings live in an enum-sized array. On disk they're the six-character string `v1 1 4`. No client data is stored, and the example doesn't access any other vault.

~~~pawn playground title="nvault_preferences_demo.sma"
#include <amxmodx>
#include <nvault>

enum DemoPreference
{
    PrefShowHud,
    PrefSoundLevel
}

new g_vault = INVALID_HANDLE;
new const g_demoKey[] = "prefs:demo";

public stock const PluginName[] = "nVault preferences demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-nvault-key-value/";
public stock const PluginDescription[] = "Save, load, and delete a local per-client preference in nVault.";

public plugin_init()
{

    g_vault = nvault_open("hldsrun_preferences_demo");
    if (g_vault == INVALID_HANDLE)
    {
        set_fail_state("Could not open the preferences demo vault");
        return;
    }

    register_srvcmd("hlds_nvault_demo_save", "save_demo_preferences");
    register_srvcmd("hlds_nvault_demo_show", "show_demo_preferences");
}

public save_demo_preferences()
{
    new preferences[DemoPreference] = { 1, 4 };
    new value[32];

    formatex(value, charsmax(value), "v1 %d %d",
        preferences[PrefShowHud], preferences[PrefSoundLevel]);

    nvault_set(g_vault, g_demoKey, value);
    server_print("[nvault-demo] Set record: %s", value);
}

public show_demo_preferences()
{
    new value[32], timestamp;
    if (!nvault_lookup(g_vault, g_demoKey, value, charsmax(value), timestamp))
    {
        server_print("[nvault-demo] No saved record");
        return;
    }

    new preferences[DemoPreference];
    if (!decode_preferences(value, preferences))
    {
        server_print("[nvault-demo] Unsupported or invalid record");
        return;
    }

    server_print("[nvault-demo] HUD=%d Sound=%d Saved=%d",
        preferences[PrefShowHud], preferences[PrefSoundLevel], timestamp);
}

stock bool:decode_preferences(const value[], preferences[DemoPreference])
{
    // v1 is exactly: version, HUD bit and one-digit sound level.
    if (strlen(value) != 6 || !equal(value, "v1 ", 3) || value[4] != ' ')
    {
        return false;
    }

    if ((value[3] != '0' && value[3] != '1')
        || value[5] < '0' || value[5] > '9')
    {
        return false;
    }

    preferences[PrefShowHud] = value[3] - '0';
    preferences[PrefSoundLevel] = value[5] - '0';
    return true;
}

public plugin_end()
{
    if (g_vault != INVALID_HANDLE)
    {
        nvault_close(g_vault);
        g_vault = INVALID_HANDLE;
    }
}
~~~

On a private server, follow the [first plugin setup](../../tutorials/amxx-first-plugin/). With a fresh demo vault, run `hlds_nvault_demo_show` to see the miss, then `hlds_nvault_demo_save` and `hlds_nvault_demo_show` to read `HUD=1 Sound=4` with a timestamp. Change the map cleanly and run `hlds_nvault_demo_show` again. The same values and timestamp should be present. The plugin does not overwrite unknown records when reading them.

## When an array helper is useful

[Bugsy's nVault Array](https://forums.alliedmods.net/archive/index.php/t-291662.html) provides Pawn stocks such as `nvault_set_array` and `nvault_get_array`. The stock encodes fixed-width cells into a NUL-free value for the regular nVault native, then decodes that value back into a caller-provided array. An enum-sized layout can represent a group of integers, booleans, Float cells, and fixed-size strings. The values have those meanings because **your code and layout agree**, not because nVault can inspect the array or query one of its fields.

[Bugsy's nVault Utility](https://forums.alliedmods.net/printthread.php?t=139584) is a different include. It iterates records in the snapshot file and offers array-specific readers for values written by nVault Array. Its file handle is **not** an `nvault_open` handle. Prefer it for inspection or migration on a cleanly closed backup. Its snapshot view does not include unmerged live state from the writer. Use a dedicated namespace for each encoding; the author warns about mixing text and encoded arrays when iterating. These are historical community sources, not built-in nVault APIs. Review the include and test round trips on your pinned runtime; don't replace the stock module with an old forum binary.

| Encoding | Good fit | What happens when the structure changes |
| --- | --- | --- |
| Versioned text | Small records you want to read and debug easily. Escape separators or use a defined encoding if you add free text. | Dispatch by version and validate fields before assigning them. Keep a decoder for older versions as long as old records exist. |
| Encoded fixed-size array | Many numeric cells, fixed-width strings, or an existing plugin that already uses the community stock. | Store a layout version; validate cell count before decoding. Inserted fields or changed string widths can shift every field after them. Use a tested old-layout decoder rather than reading directly into the new array. |
| SQLX with SQLite | Queries, indexes, ordered results or atomic updates affecting several records. | Manage schema migration in SQL with an explicit version and a rollback plan. |

For a migration, stop the old writer and keep a backup. Load each old record using its old decoder, write a new key or table only after validation, and compare reads against known fixtures before switching traffic. Keep the old copy until the new format is proven. If you need a query or a transactional update across records, see [guard threaded SQL writes](../../guides/amxx-guard-threaded-sql-snapshot-writes/).
