---
title: Restrict an AMX Mod X console command to admins
description: Enforce a configurable command flag and check access from both consoles.
---

Use this recipe when some administrators should be able to run a custom command and regular players should not. It targets [AMX Mod X 1.10.0.5490](../../reference/amxx/1.10.0.5490/). Use a test server and two accounts: one with flag `h` and one without. [Set up the compiler and test server](../../tutorials/amxx-first-plugin/) if needed.

## Check access before running the command

Save as `admin_config_check.sma`. This example prints a label without changing server settings.

~~~pawn
#include <amxmodx>
#include <amxmisc>

public plugin_init()
{
    register_plugin("Admin config check", "1.0", "HLDS.run");
    register_dictionary("common.txt");
    register_concmd("amx_config_check", "config_check", ADMIN_CFG, "<label>", 1);
}

public config_check(id, level, cid)
{
    if (!cmd_access(id, level, cid, 2))
    {
        return PLUGIN_HANDLED;
    }

    new label[64];
    read_argv(1, label, charsmax(label));
    console_print(id, "Config check passed: %s", label);
    return PLUGIN_HANDLED;
}
~~~

In [`plugin_init`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/plugin_init/), [`register_plugin`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_plugin/) supplies the metadata and [`register_dictionary`](../../reference/amxx/1.10.0.5490/plugins/include/lang.inc/register_dictionary/) loads the standard access and usage strings. [`register_concmd`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/register_concmd/) registers the command for both consoles with default [`ADMIN_CFG`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/macros-admin-level-constants-L119/#admin_cfg) (flag `h`). The fifth argument opts in to the command flag manager. Registration alone does **not** prevent the callback from running for an unauthorized player.

Pass the callback's `level` and `cid` to [`cmd_access`](../../reference/amxx/1.10.0.5490/plugins/include/amxmisc.inc/cmd_access/). The count is two because [`read_argc`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/read_argc/) includes the command itself. Return [`PLUGIN_HANDLED`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/macros-return-codes-L162/#plugin_handled) if the check fails. On success, use [`read_argv`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/read_argv/) and [`charsmax`](../../reference/amxx/1.10.0.5490/plugins/include/string_const.inc/charsmax/) to read the label, and [`console_print`](../../reference/amxx/1.10.0.5490/plugins/include/amxmodx.inc/console_print/) to display it.

## Verify the effective flag

With the flag manager enabled, `addons/amxmodx/configs/cmdaccess.ini` can override the default. Change the entry for `amx_config_check` from `h` to `g` ([`ADMIN_CVAR`](../../reference/amxx/1.10.0.5490/plugins/include/amxconst.inc/macros-admin-level-constants-L119/#admin_cvar)), restart the test server, and restore the original entry after testing. Do not hard-code the default flag in the callback. A multi-flag mask is an any-of check for ordinary clients. The dedicated server's local console has caller index zero and bypasses the flag restriction, but still needs the required argument.

## Check on a test server

[Compile and load the example](../../tutorials/amxx-first-plugin/#load-and-check-the-plugin). These are expected results:

| Input | Expected result |
| --- | --- |
| Client with `h`: `amx_config_check warmup` | Prints the label in the caller's console. |
| Client without `h`: same command | Denies access; no success message. |
| Authorized client: `amx_config_check` with no argument | Prints usage; no success message. |
| Dedicated server console: try both forms | With a label it succeeds; without a label it prints usage. |
| After overriding to `g`: try accounts with only `h` or only `g` | The `h` account is denied and the `g` account succeeds. |

See the [AlliedModders question about forcing command flags](https://forums.alliedmods.net/showthread.php?t=279798) and the [pinned access-check implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/amxmisc.inc#L48-L88).
