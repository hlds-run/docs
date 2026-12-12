---
title: A player can join before their preferences load
description: See how PlayerPreferences API separates joining, loading, and applying saved settings in an AMX Mod X plugin.
---

A player joins with spawn hints switched off. Your plugin reads their preference in `client_putinserver`, sees the default “on”, and starts showing hints. The database did not lose their setting. The plugin asked before it had been loaded.

[PlayerPreferences API][project] gives the consumer a better signal: `pp_player_loaded(id)`. Register your keys when the provider initializes, read a player's values when the load completes, and keep only the state your own feature needs.

~~~mermaid
sequenceDiagram
    accTitle: Read saved settings only after the load callback
    participant Core as Preferences core
    participant Store as Storage provider
    participant Plugin as Feature plugin
    Core->>Store: Load settings for the joining player
    Store-->>Core: Return stored values, if any
    Core->>Core: Mark the player loaded
    Core->>Plugin: pp_player_loaded
    Plugin->>Core: Read the preference
    Core-->>Plugin: Stored value or default
~~~

## A default is not a readiness signal

The [core][loaded] collects values in a per-player Trie and emits `pp_player_loaded` **after** it marks the session loaded. A player with no stored values still reaches the same boundary. The getter [looks for a stored value, then a registered default][defaults], then falls back to the argument passed by the caller if neither exists.

**Don't** read a default in `client_putinserver`, treat it as the player's saved choice, or start a fixed one-second timer that assumes storage will have answered. A remote load can finish earlier, later, or fail. If the feature must wait, show a not-ready state and let its normal callback apply the value.

## Keep the feature separate from storage

This example caches one boolean for a HUD or spawn handler. Leave the feature off until the load callback populates the value. `/hints` refuses to make changes before the player is ready. Load the PlayerPreferences core and one provider before this plugin; the include alone does not provide the natives.

~~~pawn title="player_prefs_hints.sma"
#include <amxmodx>
#include <player_prefs>

new const PREF_HINTS[] = "myplugin_spawn_hints";
new bool:g_ShowHints[MAX_PLAYERS + 1];

public stock const PluginName[] = "Preference lifecycle";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-player-preferences-load-boundary/";
public stock const PluginDescription[] = "Wait for stored player preferences before applying the hint setting.";

public plugin_init()
{
    register_clcmd("say /hints", "Cmd_ToggleHints");
}

public pp_initialized(const bool:success)
{
    if (success)
        pp_register_key(PREF_HINTS, "1");
}

public pp_player_loaded(const id)
{
    g_ShowHints[id] = pp_get_bool(id, PREF_HINTS, true);
}

public client_disconnected(id)
{
    g_ShowHints[id] = false;
}

public Cmd_ToggleHints(id)
{
    if (!pp_is_loaded(id))
    {
        client_print(id, print_chat, "Saved preferences are not available yet.");
        return PLUGIN_HANDLED;
    }

    new bool:enabled = !g_ShowHints[id];
    if (!pp_set_bool(id, PREF_HINTS, enabled, true))
        return PLUGIN_HANDLED;

    g_ShowHints[id] = enabled;
    client_print(id, print_chat, "Spawn hints: %s", enabled ? "on" : "off");
    return PLUGIN_HANDLED;
}
~~~

The spawn or HUD callback can now branch on `g_ShowHints[id]` without querying storage. The preference read and write are in two deliberate places, the load callback and the explicit command. Clear the cached boolean on disconnect so a reused slot does not inherit the previous player's state.

## The provider owns delayed results

The [MySQL provider][mysql] records both the slot and the AMXX user ID with its query. Before it applies a reply, it checks that the slot is still connected and belongs to that same session. A bare player index cannot tell you that: a different player can reuse it before a query returns. See [Keep player state with the right session](../../guides/amxx-player-session-state/) for the general pattern.

One more distinction: in this snapshot, [`pp_player_saved` fires after dispatching the save to the provider][save]. The MySQL provider can still be working on its threaded query. Treat the native's success as acceptance by the API, not proof that the database has committed the change.

The [upstream example by ufame][example] uses this separation to cache a per-player DHUD position. The [Next21Team fork][fork] matched the upstream source reviewed here. This page's example compiles against stock AMX Mod X 1.10.0.5490 with the matching include; it was not run against a live provider.

[project]: https://github.com/AmxxModularEcosystem/PlayerPreferences-API
[loaded]: https://github.com/AmxxModularEcosystem/PlayerPreferences-API/blob/a939abf368e43a4a3df2e2c6818dc2763ec97a1c/amxmodx/scripting/player_prefs_core.sma#L262-L298
[defaults]: https://github.com/AmxxModularEcosystem/PlayerPreferences-API/blob/a939abf368e43a4a3df2e2c6818dc2763ec97a1c/amxmodx/scripting/player_prefs_core.sma#L309-L325
[mysql]: https://github.com/AmxxModularEcosystem/PlayerPreferences-API/blob/a939abf368e43a4a3df2e2c6818dc2763ec97a1c/amxmodx/scripting/player_prefs_mysql.sma#L165-L190
[save]: https://github.com/AmxxModularEcosystem/PlayerPreferences-API/blob/a939abf368e43a4a3df2e2c6818dc2763ec97a1c/amxmodx/scripting/player_prefs_core.sma#L328-L343
[example]: https://github.com/AmxxModularEcosystem/PlayerPreferences-API/blob/a939abf368e43a4a3df2e2c6818dc2763ec97a1c/amxmodx/scripting/player_prefs_example.sma#L24-L51
[fork]: https://github.com/Next21Team/PlayerPreferences-API
