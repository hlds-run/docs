---
title: Cache inputs before a hot AMX Mod X hook
description: Keep per-command and per-entity hooks cheap by binding console variables and publishing validated snapshots outside the hot path.
---

Use this guide if a frequent callback reads settings from disk, queries a database, waits for HTTP, or rebuilds the same lookup on every call. The fix is usually not a faster file read. Instead, refresh when inputs change and let the hook read only the currently active value. For call frequencies and trade-offs, see [what blocks a GoldSrc server frame](../../concepts/goldsrc-server-frame-budget/).

## 1. Find the right owner for the value

| Input | When to refresh | What the hook reads |
| --- | --- | --- |
| A small scalar setting or feature switch | When the console variable changes. Prefer [`create_cvar`](../../reference/amxx/cvars/create_cvar/) with [`bind_pcvar_num`](../../reference/amxx/cvars/bind_pcvar_num/) for an integer or flag. | One Pawn variable, already updated by AMX Mod X. |
| A structured local rule table | On initial load, on a documented reload command, or when the map changes. Parse once into a separate table, validate it, and only then replace the live table. | A lookup keyed by the entity, player, or rule you actually need. |
| Data from a website or database | On a controlled refresh interval or explicit invalidation. Keep at most one request in flight per key and retry failures with backoff. | The latest accepted snapshot, with a policy for when it becomes too old. |

If the effect is identical for every player and only changes when an entity is created or reconfigured, update its state at that boundary. Don't register a per-client snapshot hook just to restate a constant. Read [when to bind a ConVar](../../concepts/amxx-cvar-reading-and-binding/) and [when config values are ready](../amxx-read-cvars-after-configs/) before making initialization decisions.

## 2. First bind a simple setting

This plugin shows the pattern without modifying the user's command. Toggle `example_watch_commands` on a test server. The bound value changes automatically; the callback does no file reads, network calls, or string formatting. Replace the illustrative counter with work that actually needs the current command. Without such work, remove the hook as well.

~~~pawn
#include <amxmodx>
#include <fakemeta>

public stock const PluginName[] = "Bound hook setting";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-cache-hot-hook-inputs/";
public stock const PluginDescription[] = "Read a bound setting inside a hot player hook.";

new g_watchCommands;
new g_observedCommands;

public plugin_init()
{
    bind_pcvar_num(create_cvar("example_watch_commands", "0"), g_watchCommands);
    register_forward(FM_CmdStart, "OnCommand");
}

public OnCommand(id, command, randomSeed)
{
    if (!g_watchCommands)
        return FMRES_IGNORED;

    g_observedCommands++;
    return FMRES_IGNORED;
}

public plugin_end()
{
    server_print("[Hook setting] Observed commands this map: %d", g_observedCommands);
}
~~~

The example uses [`register_forward`](../../reference/amxx/fakemeta/register_forward/) with [`FM_CmdStart`](../../reference/amxx/fakemeta_const/enum-L398/#fm_cmdstart). [`FMRES_IGNORED`](../../reference/amxx/fakemeta_const/macros-the-actual-return-value-of-the-function-use-these-instead-of-L29/#fmres_ignored) leaves the original command alone. [`server_print`](../../reference/amxx/amxmodx/server_print/) reports the counter once at map shutdown, not during the hook.

## 3. Publish a new snapshot only if it is valid

~~~mermaid
flowchart TD
  A["Reload requested or data expires"] --> B["Read bounded input outside the hot hook"]
  B --> C{"New data valid?"}
  C -->|Yes| D["Replace active snapshot"]
  C -->|No| E["Keep last known good data or use explicit fallback"]
  D --> F["Hot hook reads the active value"]
  E --> F
~~~

For files, cap size or record count and close handles on every exit path. See [close file handles](../amxx-close-file-handles/). A later task is still on the game thread, so if parsing the whole file produces a noticeable pause, limit work per callback or choose a smaller format. With asynchronous I/O, cap response size and avoid doing a full table scan in the completion callback; see [checking an HTTP response](../amxx-check-http-response/).

An old completion must not overwrite newer data. Use a refresh identity or generation number for the request, compare it to the currently expected request, and ignore stale results. Invalidate map-local or player-local data when the map or connection changes. Define which kinds of data may be stale temporarily: cosmetic text can often use the last valid result; permissions and other consequential state may need an explicit safe fallback.

## 4. Check the improvement

Compare the same workload before and after the change. Track hot-hook call count and time. Then break refresh deliberately: use a malformed file, temporarily stop the test endpoint, or change maps with a request pending. The hook should remain cheap, bad data should not replace the live snapshot, and refresh failures should not flood the console. Use the [frame stability guide](../goldsrc-measure-server-frame-stability/) to see whether the tail improved, not just average FPS.
