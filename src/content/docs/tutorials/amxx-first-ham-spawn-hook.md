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

public plugin_init()
{
    register_plugin("Spawn observer", "1.0", "HLDS.run");

    if (!IsHamValid(Ham_Spawn))
    {
        set_fail_state("Ham_Spawn is not configured for this game");
        return;
    }

    RegisterHam(Ham_Spawn, "player", "OnPlayerSpawned", 1);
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

[`RegisterHam()`](../../reference/amxx/hamsandwich/RegisterHam/) hooks a method on a **class**, rather than a single player. Here `"player"` selects the player class; when the method runs, Ham passes the affected entity index as the first callback argument. For a connected player that index is the client slot. The connected check keeps this example focused on clients that can play; it does not prevent the original spawn.

[`Ham_Spawn`](../../reference/amxx/ham_const/Ham/#ham_spawn) identifies the virtual spawn method. [`IsHamValid()`](../../reference/amxx/hamsandwich/IsHamValid/) checks that this method is configured for the current game. The final `1` registers a post hook, so [`is_user_alive()`](../../reference/amxx/amxmodx/is_user_alive/) observes the state the Game DLL just produced. Use a pre hook to observe the old state, not to decide whether this spawn has already made the player alive.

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

Compare this with [Fakemeta's client-entry forward](../amxx-first-fakemeta-forward/) or [trace Fakemeta and Ham calls into the native code](../../guides/goldsrc-trace-fakemeta-ham-calls/).
