---
title: Fix a missing AMX Mod X include
description: Use the compiler's first error and the API reference to find the Pawn include you need.
---

If AMX Mod X reports `error 017: undefined symbol`, start with the first error. This guide uses `get_players_ex` as an example: it isn't a typo, but its declaration comes from a different include than `amxmodx.inc`.

## Find the include that owns the name

1. Read the file, line and name from the first error. Check that the name is spelled exactly as in the API.
2. Open [`get_players_ex`](../../reference/amxx/amxmisc/get_players_ex/). Its include is **amxmisc**. Add `#include <amxmisc>` above the code that uses it; don't paste the API declaration into your plugin.
3. Save and compile again. If the compiler now says it cannot read from `amxmisc`, check whether `include/amxmisc.inc` actually exists beside your compiler's scripting files. Use the compiler and includes from the same package, and compile from its scripting directory.

Here's the complete example with the fix. To reproduce the error locally, remove only the second include, compile, then put it back and compile again.

```pawn title="count_players.sma"
#include <amxmodx>
#include <amxmisc>

public stock const PluginName[] = "Count players";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-fix-missing-include/";
public stock const PluginDescription[] = "Read the connected player list and report its count.";

public plugin_init()
{
    register_srvcmd("amxx_count_players", "count_players");
}

public count_players()
{
    new players[MAX_PLAYERS], count;
    get_players_ex(players, count);
    server_print("[count_players] %d", count);
}
```

`get_players_ex` fills the array and writes the count through its output parameter. With no flags, the result is not limited to human players. That detail doesn't affect the build, but it matters if you reuse the example as a human-player counter.

```sh
./amxxpc count_players.sma
```

Use `amxxpc.exe count_players.sma` on Windows. The second build should end with `Done.` and produce `count_players.amxx`. If an older copy already exists, use the compiler result to verify the build; the file's presence alone doesn't prove the latest compile worked.

![Two AMX Mod X compiler runs: the first reports error 017 for get_players_ex; the second ends with Done after adding amxmisc.](../../../assets/amxx-missing-include-compiler.webp)

*The failing and fixed builds of this example, captured from AMX Mod X 1.10.0.5490 compiler output and shown in a log viewer.*

## Separate compile errors from server load errors

An include provides code and declarations at build time; it does not install a server module. If the file compiles but the server reports a missing native or module, check [why a plugin won't load](../amxx-plugin-wont-load/) rather than adding the include again. See the [official compilation instructions](https://wiki.alliedmods.net/Compiling_Plugins_%28AMX_Mod_X%29) and the [pinned `amxmisc.inc` source](https://github.com/alliedmodders/amxmodx/blob/1.10.0.5490/plugins/include/amxmisc.inc) for the full setup and declarations.
