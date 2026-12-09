---
title: Observe a CS 1.6 round-start log event
description: Filter an AMX Mod X log event, read its token, and verify one round start without changing the game.
---

On a private **Counter-Strike 1.6** server running AMX Mod X **1.10.0.5490**, observe an ordinary round start without changing player state. This uses the Game DLL's log event, not a network message or a universal spawn hook.

~~~pawn playground title="round_log.sma"
#include <amxmodx>

public stock const PluginName[] = "Round log observer";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-first-round-log-event/";
public stock const PluginDescription[] = "Observes Counter-Strike round-start log events.";

public plugin_init()
{
    register_logevent("OnRoundStartLog", 2, "0=World triggered", "1=Round_Start");
}

public OnRoundStartLog()
{
    new token[32];
    read_logargv(1, token, charsmax(token));
    server_print("[round-log] %s", token);
}
~~~

[`register_logevent`](../../reference/amxx/amxmodx/register_logevent/) filters parsed log arguments. The count `2` and both `index=value` filters refer to the log event format, not parameters passed to your public function. [`read_logargv`](../../reference/amxx/amxmodx/read_logargv/) reads argument 1 in the callback. That value is `Round_Start`; it is not a player slot.

1. Compile and install `round_log.amxx`; change maps and confirm it is running in `amxx plugins`.
2. Turn on server logging for the test (`log on`). Use clients on both teams and wait for an ordinary round start. If freeze time is enabled, wait for that period to finish.
3. Look for `[round-log] Round_Start` in the dedicated server console. Join another round and look for another line. A join or individual player spawn on its own is not the event this filter is meant to select.
4. Leave logging enabled if you are following the next exercise. Restore the original setting when you finish testing.

If nothing appears, first check whether your Game DLL logs the expected world event. Don't replace the filter with a player spawn guess. To track individual spawns instead, use the [HamSandwich spawn lesson](../amxx-first-ham-spawn-hook/); to observe messages sent to clients, use [events and message hooks](../../concepts/amxx-events-and-message-hooks/).

## Count events in memory

Keep the observer installed for one more check. In the example above, add `new g_rounds;` after the include, add `register_srvcmd("course_rounds", "ShowRounds");` inside `plugin_init`, and add `g_rounds++;` at the beginning of `OnRoundStartLog`. Add this callback after the existing ones:

~~~pawn
public ShowRounds()
{
    server_print("[course] Rounds observed: %d", g_rounds);
    return PLUGIN_HANDLED;
}
~~~

Recompile and reload. Run `course_rounds` in the server console before and after a normal round starts; the result increases by one. A global Pawn variable lasts while this plugin instance is loaded, not across a map change. Reload the map and check before the next round starts: it starts at zero again. Remove this observer before loading the next version, which registers the same command.

Next in the [scripting course](../amxx-scripting-course/): [save a round counter to a file](../amxx-course-rounds-file/).
