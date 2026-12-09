---
title: Observe a player spawning with HamSandwich
description: Register a read-only Ham_Spawn post hook on the player class and verify what the game reports after a normal spawn.
---

Use HamSandwich to observe one player virtual method in Counter-Strike 1.6. Your plugin will read and log the player's alive state after the game finishes a normal spawn. Use AMX Mod X 1.10.0.5490 with HamSandwich on a private server and a real client. If you haven't loaded a plugin yet, start with [Your first AMX Mod X plugin](../amxx-first-plugin/).

## 1. Hook the player class

Save the complete file as `spawn_observer.sma`.

~~~pawn playground title="spawn_observer.sma"
#include <amxmodx>
#include <hamsandwich>

public stock const PluginName[] = "Spawn observer";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-first-ham-spawn-hook/";
public stock const PluginDescription[] = "Observes successful player spawns without changing the spawn behavior.";

public plugin_init()
{
    if (!IsHamValid(Ham_Spawn))
    {
        set_fail_state("Ham_Spawn is not configured for this game");
        return;
    }

    RegisterHamPlayer(Ham_Spawn, "OnPlayerSpawned", .Post = 1);
}

public OnPlayerSpawned(id)
{
    if (!is_user_connected(id))
    {
        return HAM_IGNORED;
    }

    server_print("[spawn-observer] player=%d alive=%d", id, is_user_alive(id));
    return HAM_IGNORED;
}
~~~

Use [`RegisterHamPlayer()`](../../reference/amxx/hamsandwich/RegisterHamPlayer/) for methods on the player class. It registers a hook for the class, not for one client slot. Ham passes the affected entity index as the first callback argument; for a connected player, that is the client slot. The connected check only filters our logging and does not prevent the original spawn.

**Bot support is already on.** In [the stock AMX Mod X 1.10.0.5490 include](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/hamsandwich.inc#L37-L79), `RegisterHamPlayer(method, callback, Post)` calls `RegisterHam(method, "player", callback, Post, true)`. The `true` is the underlying [`RegisterHam()`](../../reference/amxx/hamsandwich/RegisterHam/) native's `specialbot` flag. It covers the special bot implementation that does not use the ordinary player class; it is **not** an extra argument to `RegisterHamPlayer()` and does not filter out bots. If your feature is humans-only, use [`is_user_bot()`](../../reference/amxx/amxmodx/is_user_bot/) inside the callback instead. If bots matter to your feature, test with the actual bot implementation your server uses.

[`Ham_Spawn`](../../reference/amxx/ham_const/Ham/#ham_spawn) identifies the virtual spawn method. [`IsHamValid()`](../../reference/amxx/hamsandwich/IsHamValid/) checks that this method is configured for the current game. `.Post = 1` registers a post hook, so [`is_user_alive()`](../../reference/amxx/amxmodx/is_user_alive/) observes the state the Game DLL just produced. Use a pre hook to observe the old state, not to decide whether this spawn has already made the player alive.

~~~mermaid
flowchart LR
    A["Game calls Spawn on a player"] --> B["Original method changes player state"]
    B --> C["Ham post receives the player entity index"]
    C --> D["Read alive state and log it"]
    D --> E["Return HAM_IGNORED"]
~~~

[`HAM_IGNORED`](../../reference/amxx/ham_const/macros-ham-return-types-L26/#ham_ignored) is the post hook's decision to leave the call alone. `Ham_Spawn` has no original return value. The `alive=1` you want to observe comes from a separate native. Replacing the return line with `return is_user_alive(id);` would feed a boolean into Ham's hook-status protocol instead of reporting the state.

## 2. Spawn as a player, not a spectator

1. Compile and install `spawn_observer.amxx`. Change maps and check `amxx plugins` for **Spawn observer** and `amxx modules` for HamSandwich.
2. Join a playing team and wait until you can move after a normal round spawn. The round may need a player on both teams; use a second client if necessary. Check the dedicated server console for a line like the one below. Your player index can differ.
3. Stay on the same connection and spawn normally again in another round. Expect another line for your slot. Don't use a spectator transition or bot-specific spawn behavior as the check.

Expected line for a normal live spawn on slot `1`:

~~~text
[spawn-observer] player=1 alive=1
~~~

This observes method calls, not rounds: a mod or another plugin may call the method in other situations, and such a call may report `alive=0`. Use a clean test server for the first exercise. If the plugin fails to load, check the module and gamedata for the selected game rather than replacing the method ID with a guessed offset. Remove the test plugin when you finish.

## 3. Choose registration by class name or by existing entity

| What you know at registration time | Use |
| --- | --- |
| The method belongs to the player class | [`RegisterHamPlayer()`](../../reference/amxx/hamsandwich/RegisterHamPlayer/). The wrapper enables special-bot support for you. |
| You know the native, non-player classname | [`RegisterHam()`](../../reference/amxx/hamsandwich/RegisterHam/). For example, register by `"func_button"` for a map button's class. |
| You already have a valid entity, and want to hook the method on its actual internal class | [`RegisterHamFromEntity()`](../../reference/amxx/hamsandwich/RegisterHamFromEntity/). Pass the entity index rather than guessing a classname from a relabeled entity. |

For a plugin-created button, register only after the entity exists and has its Game DLL private data. If a valid `button` is already available, the registration can be as short as:

~~~pawn
new HamHook:useHook = RegisterHamFromEntity(Ham_Use, button, "OnButtonUsed", .Post = 1);
~~~

This is a registration fragment, not a standalone plugin. The callback must match [`Ham_Use`](../../reference/amxx/ham_const/Ham/#ham_use). Register once per method and target internal class as part of your setup; do not install the same hook for every instance. **The entity supplies the virtual table; it is not an instance filter.** Other entities sharing that table can trigger the callback, too. If you only care about your own button, compare the affected entity index inside the callback, and clear or refresh that tracked index if the entity is removed or replaced.

Compare this with [Fakemeta's client-entry forward](../amxx-first-fakemeta-forward/) or [trace Fakemeta and Ham calls into the native code](../../guides/goldsrc-trace-fakemeta-ham-calls/).
