---
title: Fix your first Pawn compiler warning
description: Reproduce AMX Mod X warning 203 and remove it without hiding the compiler diagnostic.
---

A successful AMX Mod X compile can still leave you with a warning. In this exercise you'll reproduce `warning 203: symbol is never used`, make the unused declaration useful, and confirm the warning is gone. Start in the scripting directory from [Your first AMX Mod X plugin](../amxx-first-plugin/).

## Create a real warning

Save this file and compile with `./amxxpc warning_probe.sma` on Linux, or `amxxpc.exe warning_probe.sma` on Windows.

```pawn playground title="warning_probe.sma"
#include <amxmodx>

new const ReadyLine[] = "[warning_probe] ready";

public stock const PluginName[] = "Warning probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-fix-first-compiler-warning/";
public stock const PluginDescription[] = "Demonstrates how to fix an unused-symbol warning.";

public plugin_init()
{
}
```

Look for `warning 203: symbol is never used: "ReadyLine"`. AMX Mod X 1.10.0.5490 produces an `.amxx` here anyway. In this run the compiler points to line 3, where `ReadyLine` is declared. The warning is about the declaration being unused, not about its type or spelling.

## Make the declaration earn its place

The plugin was meant to write a startup marker. Add this statement inside the empty `plugin_init` callback:

```pawn
server_print("%s", ReadyLine);
```

[`server_print`](../../reference/amxx/amxmodx/server_print/) puts the line in the server console. The literal `"%s"` is the format string and `ReadyLine` is the data printed in its place. If you did not want the marker in the first place, deleting the unused declaration would also be a valid fix. Suppressing warning 203 would leave the original choice unresolved.

Compile the same file again. The warning should disappear and the build should end with `Done.`.

![AMX Mod X compiler comparison: warning 203 reports unused ReadyLine before the edit; the second build reports no warning.](../../../assets/amxx-warning-203-compiler.webp)

*Actual before-and-after AMX Mod X 1.10.0.5490 output. Both builds produced an artifact; only the second used `ReadyLine`.*

If the first diagnostic says **error**, the build did not finish normally. For that case, start with the first error rather than treating it as a warning; [a missing include](../../guides/amxx-fix-missing-include/) is a common example.
