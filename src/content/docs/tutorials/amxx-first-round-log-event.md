---
title: Observe a CS 1.6 round-start log event
description: Filter an AMX Mod X log event, read its token, and verify one round start without changing the game.
---

On a private **Counter-Strike 1.6** server running AMX Mod X **1.10.0.5490**, observe an ordinary round start without changing player state. This uses the Game DLL's log event, not a network message or a universal spawn hook.

~~~pawn playground title="round_log.sma"
#include <amxmodx>

public plugin_init()
{
    register_plugin("Round log observer", "1.0", "HLDS.run");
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
4. Restore the original server logging setting and remove this observer when you finish.

If nothing appears, first check whether your Game DLL logs the expected world event. Don't replace the filter with a player spawn guess. To track individual spawns instead, use the [HamSandwich spawn lesson](../amxx-first-ham-spawn-hook/); to observe messages sent to clients, use [events and message hooks](../../concepts/amxx-events-and-message-hooks/).
