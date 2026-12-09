---
title: Check Pawn format arguments in Playground
description: Find missing values in an AMX Mod X log message before running the plugin, even when compilation succeeds.
---

A successful Pawn build does not prove that a variadic call has the values its format string asks for. Start with a literal log message you can reproduce in [Pawn Playground](../../tools/pawn-playground/).

## Reproduce the finding without running a server

Open this file with **Open in Playground**. Keep the default **AMX Mod X 1.10.0.5490** compiler. This example intentionally omits the value for `%d`. It is for the editor and compiler only; don't install the resulting plugin.

```pawn playground title="missing_format_argument.sma"
#include <amxmodx>

public stock const PluginName[] = "Missing format argument demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-check-format-arguments-in-playground/";
public stock const PluginDescription[] = "Show an intentionally missing log argument in the Pawn linter.";

public plugin_init() {
    server_print("Warmup lasts %d seconds.");
}
```

1. Under the editor, open **Pawn lint**. With **Lint while typing** enabled, the finding appears after a short pause. Click **Lint** if you want to run the check on demand.
2. Select the `amxx.literal-format` finding to jump to the format string. It describes one value to insert, but the call supplies none after the string.
3. You can click **Compile** to compare the results: the compiler accepts this call, while the linter still reports the missing argument. **Error** in the lint tab is a diagnostic severity, not a build veto.

## Supply the value, or print a literal percent sign

Here, pass the number of seconds after the format string. The second call uses `%%` to print a literal percent sign; it does not consume an argument.

```pawn playground title="fixed_format_argument.sma"
#include <amxmodx>

public stock const PluginName[] = "Fixed format argument demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-check-format-arguments-in-playground/";
public stock const PluginDescription[] = "Supply the variadic argument and print a literal percent sign.";

public plugin_init() {
    new const warmupSeconds = 15;
    server_print("Warmup lasts %d seconds.", warmupSeconds);
    server_print("Warmup is 100%% ready.");
}
```

With the same settings, neither call should have a missing-argument finding. If your message has two placeholders, supply two values in the same order. See [Pawn format strings](../../concepts/amxx-pawn-format-strings/) for specifiers and [the rule reference](../../reference/pawn-lint/#amxx.literal-format) for supported calls.

## If you don't see the finding

- Open **Lint settings** beside **Lint**. Make sure **Lint while typing** is on and **Missing format arguments** isn't **Off**. **Reset lint settings** restores the defaults for all lint rules; it also resets other lint preferences you may have changed.
- Try the small example unchanged in the build entry file. AMX Mod X checks depend on the verified SDK and include context. The same rule can abstain if an include is unresolved, a macro changes the call, the format string is built dynamically, or the linter cannot tell whether a custom native treats the string as a format.
- Don't turn a successful build or an empty lint panel into a claim that the plugin works at runtime. Run important paths on a test server with the same compiler, modules and includes you use in production.
