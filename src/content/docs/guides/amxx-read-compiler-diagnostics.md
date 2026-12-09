---
title: Read AMX Mod X compiler errors and warnings
description: Fix the first Pawn build error, distinguish warnings from failed builds, and scope intentional warning exceptions in Hunter's Nova compiler.
---

If a Pawn build prints five diagnostics, don't start by fixing the fifth. Read the **file, line, severity and number** on the first error. Fix that cause, then rebuild. Later messages can be consequences of the first, and a final line about a missing output file may only mean the compiler could not create it.

If you need to pick the build settings first, see [Use AMX Mod X compiler options](../amxx-use-compiler-options/).

## Read the diagnostic, not just the build summary

Save this intentionally broken example as `diagnostics_demo.sma`:

```pawn title="diagnostics_demo.sma"
#include <amxmodx>

public stock const PluginName[] = "Diagnostics demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-read-compiler-diagnostics/";
public stock const PluginDescription[] = "Reproduce an undefined native name and an unused variable.";

public plugin_init() {
    sever_print("Ready");
    new const WelcomeMessage[] = "Ready";
}
```

With AMX Mod X 1.10.0.5490, the relevant lines are:

```text
diagnostics_demo.sma(10) : error 017: undefined symbol "sever_print"
diagnostics_demo.sma(11) : warning 204: symbol is assigned a value that is never used: "WelcomeMessage"
```

1. **Fix error 017 first.** The compiler can't resolve `sever_print`; the native is [`server_print`](../../reference/amxx/amxmodx/server_print/). If the name is already correct, [check which include declares it](../amxx-fix-missing-include/). A missing include file itself can produce fatal error 100; check the file and your include path.
2. **Rebuild and then fix warning 204.** The string is assigned but never read. Either use it, for example `server_print("%s", WelcomeMessage);`, or delete it. Warning 203 is the related case of an unused symbol, such as a local declared without an initializer and never read or assigned.
3. **Check for fresh output.** A warning alone normally permits a build. With `-E`, an enabled warning can fail the build: the stock compiler prints `error 203` rather than `warning 203`. An ordinary error such as 017 fails even without `-E`; fatal errors (for example 100 for an unreadable input file) stop compilation. Use a clean output path so a stale `.amxx` doesn't look like success. [Verify the build artifact](../amxx-verify-plugin-artifact/) before installing it.

**Don't trust `Done.` alone.** In a clean directory, the tested Linux AMXX 1.10.0.5490 launcher printed fatal error 100 and `Compilation aborted.`, then printed `Done.`, exited with status 0 and left a new `.amxx`. The [launcher doesn't check the compiler core's return value][stock-launcher] before opening the intermediate file. Treat any error or fatal error in the build log as a failure even if an artifact exists.

~~~mermaid
flowchart LR
  accTitle: How to decide what to do with a Pawn compiler diagnostic
  A["Read the first diagnostic"] --> B{"Error or warning?"}
  B -->|"Error"| C["Fix the cause and rebuild"]
  B -->|"Warning"| D{"Intentional and understood?"}
  D -->|"No"| C
  D -->|"Yes"| E["Use a narrow exception, if needed"]
~~~

## Suppress a known warning without hiding the next one

Hunter ([`hun1er`](https://github.com/hun1er)) added [four warning pragmas][nova-pr] to [Nova](../../concepts/amxx-nova-pawn-compiler/). `disable N` and `enable N` change a numbered warning. `push` saves the current warning settings and `pop` restores them, including any warning that was **already** disabled before the push. They do not suppress a genuine error: `#pragma warning disable 17` leaves the undefined-symbol error in place.

Suppose a legacy include you cannot edit emits a known warning 203. Place these two files in the same directory and build `nova_warning_scope.sma` with Nova and your AMXX includes:

```pawn title="legacy_warning.inc"
stock legacy_ping() {
    new spare;
    server_print("[diagnostics] legacy code still runs");
}
```

```pawn title="nova_warning_scope.sma"
#include <amxmodx>

#pragma warning push
#pragma warning disable 203
#include "legacy_warning.inc"
#pragma warning pop

new const ControlValue = 7;

public stock const PluginName[] = "Nova warning scope";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-read-compiler-diagnostics/";
public stock const PluginDescription[] = "Scope a deliberate unused-symbol warning to one included file.";

public plugin_init() {
    legacy_ping();
}
```

With warning 203 initially enabled, Nova's core reports `ControlValue` but not `spare`. Remove the three pragmas and both are reported. The intentionally unused `ControlValue` is a control for this demonstration, not a pattern to copy. **Scope applies when the compiler emits the diagnostic**, not just where the symbol is declared. For example, [Nova checks remaining globals after parsing the file][nova-global]; an unused global declared between `disable` and `pop` can still warn after `pop`.

**Don't** turn off warning 203 for the whole build to silence one include. **Do** fix your own unused declaration or, for an intentionally unused parameter required by a callback signature, put `#pragma unused parameterName` in the function and use its actual parameter name. That pragma works in stock AMXX too. For a known Nova-only exception, name the warning and reason next to the smallest working scope, restore the prior settings, and verify a deliberate warning outside that scope still appears.

**Compatibility:** stock AMXX 1.10.0.5490 does not understand Nova's `#pragma warning` syntax. The sample produces warning 207 (unknown pragma) and error 038 (extra characters on line) there. Stock can disable an individual warning for a single invocation with [`-w203-`][stock-switch], but that is not scoped to an include. Use the normal stock compiler unless you've deliberately selected Nova. This example was checked against official AMXX 1.10.0.5490 and an isolated diagnostic harness for Nova's Pawn core at [`26a615b`][nova-rev], not a packaged Nova release. The project's [release list][nova-release] was empty when checked.

[nova-pr]: https://github.com/hlds-run/amxx-nova-pc/pull/2
[nova-rev]: https://github.com/hlds-run/amxx-nova-pc/commit/26a615bc52f668e37d82bc783652b9252dd3452f
[nova-release]: https://github.com/hlds-run/amxx-nova-pc/releases
[nova-global]: https://github.com/hlds-run/amxx-nova-pc/blob/26a615bc52f668e37d82bc783652b9252dd3452f/libs/pawn/compiler/legacy/core/src/sc1.c#L772-L778
[stock-switch]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/libpc300/sc1.c#L1222-L1230
[stock-launcher]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/compiler/amxxpc/amxxpc.cpp#L105-L125
