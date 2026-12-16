---
title: "Block Wallhack: use logs to locate the failing stage"
description: "Distinguish load-time, initialization-time, and callback-time problems with a small Pawn test."
---

`running` in the plugin list does not prove that every callback succeeds. The lesson is to collect enough evidence to locate the stage of a fault without loading historical binaries.

## Add a state check

This small plugin can load successfully while its simulated policy remains unavailable.

```pawn
#include <amxmodx>

new bool:g_Ready;

public plugin_init()
{
    register_srvcmd("bwh_lab_check", "CommandCheck");
    server_print("[bwh-lab] init complete; policy not loaded");
}

public CommandCheck()
{
    if (!g_Ready)
    {
        log_amx("[bwh-lab] phase=request code=policy_not_ready");
        return PLUGIN_HANDLED;
    }

    server_print("[bwh-lab] phase=request code=ok");
    return PLUGIN_HANDLED;
}
```

Compile with a current SDK and load the plugin on an isolated server. Run the command in the **server** console. A `phase=request code=policy_not_ready` entry confirms that the command dispatcher and callback already run, so a missing native at link time is not the first explanation. Set `g_Ready = true;` in `plugin_init` and rebuild. The expected result is now `phase=request code=ok`.

| Observation | First diagnostic question |
| --- | --- |
| Missing native; plugin never starts | Which module owns it, and does it match the include used for compilation? |
| Initialization reports a missing resource | Is that resource present for the actual server version and OS? |
| Plugin is running, but a gameplay callback fails | Which call chain reached the failure, and where should the state have been initialized? |

For a genuine AMXX runtime error, temporarily add `debug` after the exact plugin filename in `plugins.ini`, repeat one scenario on a staging server, and retain the first complete error with its stack. Restore the setting afterward. This example does not throw a native error; it teaches how to report invalid state without causing one.

[imtiaz-123, post #2399923](https://forums.alliedmods.net/showthread.php?p=2399923#post2399923), reported runtime errors from a plugin listed as running. [addons_zz, post #2399933](https://forums.alliedmods.net/showthread.php?p=2399933#post2399933), suggested enabling debug. A stack narrows the failing location; it does not establish why a resource became unavailable.

Back to the [Block Wallhack series](../../concepts/block-wallhack/).
