---
title: Declare and combine Pawn bit flags
description: Give each option its own bit, then add, test, or clear filters without changing the others.
---

Use a mask when several options can be enabled at once. A dense enum such as `0, 1, 2, 3` is not a mask: `3` already contains both the `1` and `2` bits. For mutually exclusive choices, a dense enum is fine. For independent choices, give each one a different single bit.

For arithmetic rewrites rather than API flags, see [when bit operations are worth it in Pawn](../../concepts/pawn-bit-operations-performance/).

## Declare a zero value and a nonzero seed

This untagged enum defines local plugin options. `Notice_None` is the empty mask; the next member must explicitly start at `1` because shifting zero still gives zero. The remaining members evaluate to `2` and `4`.

~~~pawn
enum (<<= 1)
{
    Notice_None = 0,
    Notice_Chat = 1,
    Notice_Hud,
    Notice_Sound
}
~~~

Keep aliases that combine several bits outside this sequence. An explicit assignment inside the enum changes the value the next shift uses. See [Custom steps in Pawn enums](../../concepts/pawn-enum-steps/) for what the compiler does with explicit values.

## Work with a mask

| Task | Expression | Meaning |
| --- | --- | --- |
| Add one or more options | `mask \|= selected` | Sets selected bits and leaves the rest alone. |
| Check for at least one selected option | `(mask & selected) != 0` | True when any selected bit is set. |
| Check for every selected option | `(mask & selected) == selected` | True when all selected bits are set. |
| Remove selected options | `mask &= ~selected` | Clears just the selected bits. |
| Check that nothing is enabled | `mask == Notice_None` | Compares against zero; intersecting with zero always produces zero. |

Use `|`, not `||`, to combine masks. Numeric addition is not a substitute for OR: adding the same flag twice can carry into another bit, whereas setting the same bit twice leaves it set.

## Example: compare alive-client counts with and without bots

AMX Mod X already uses this pattern for [`GetPlayersFlags`](../../reference/amxx/amxconst/GetPlayersFlags/). [`get_players_ex`](../../reference/amxx/amxmisc/get_players_ex/) takes that tag and writes its result into a [`MAX_PLAYERS`](../../reference/amxx/amxconst/MAX_PLAYERS/) array. Start with [`GetPlayers_ExcludeDead`](../../reference/amxx/amxconst/GetPlayersFlags/#getplayers_excludedead), [`GetPlayers_ExcludeBots`](../../reference/amxx/amxconst/GetPlayersFlags/#getplayers_excludebots), and [`GetPlayers_ExcludeHLTV`](../../reference/amxx/amxconst/GetPlayersFlags/#getplayers_excludehltv). Clearing only the bot-exclusion bit leaves the other filters in effect.

The test plugin calls [`register_srvcmd`](../../reference/amxx/amxmodx/register_srvcmd/) inside [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) to expose a server-console command. It reports both counts with [`server_print`](../../reference/amxx/amxmodx/server_print/).

~~~pawn title="docs_player_filters.sma"
#include <amxmodx>
#include <amxmisc>

public stock const PluginName[] = "Player filter example";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-pawn-bit-flags/";
public stock const PluginDescription[] = "Compare player filters with separate bits.";

public plugin_init()
{
    register_srvcmd("docs_player_filters", "count_alive_clients");
}

public count_alive_clients()
{
    new players[MAX_PLAYERS];
    new humans, all;
    new GetPlayersFlags:filters = GetPlayers_ExcludeDead
        | GetPlayers_ExcludeBots
        | GetPlayers_ExcludeHLTV;

    get_players_ex(players, humans, filters);

    filters &= ~GetPlayers_ExcludeBots;
    get_players_ex(players, all, filters);

    server_print("[filters] alive humans: %d; including bots: %d", humans, all);
}
~~~

Compile with AMX Mod X 1.10.0.5490 and [load the plugin on a test server](../../tutorials/amxx-first-plugin/). During an active round, run `docs_player_filters` at the server console. With one alive human and one alive bot, expect `1` and `2`. When the bot dies, expect both counts to be `1`: disabling the bot filter did not disable the dead-player filter.

The [pinned SDK declaration](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxconst.inc#L531-L543) shows how the library assigns one bit per filter. A valid bitmask is not a guarantee that every combination makes sense: selecting mutually exclusive filters can still yield no players.
