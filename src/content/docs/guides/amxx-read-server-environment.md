---
title: Read a launch setting in AMX Mod X
description: Use the third-party EnvironmentVariables module to read an HLDS process setting, validate it once, and keep a safe default.
---

Use an environment variable when the launcher should pick a setting before HLDS starts. For example, two test servers can run the same plugin but start with different demo rulesets. Use a [ConVar](../../concepts/amxx-cvar-reading-and-binding/) instead if an admin should be able to change the value from the server console while the server is running.

[EnvironmentVariables][project] is a third-party AMX Mod X module, not part of stock AMX Mod X. The example uses its [0.0.2 release][release] and [public include][include]. Install the module binary for your server platform and put `EnvironmentVariables.inc` in the compiler's include directory. Having the include is enough to compile but not enough to load the plugin: the native module must also be available on the server. Check `amxx modules` in the server console if the plugin cannot load.

~~~mermaid
flowchart LR
  accTitle: The launcher provides a setting inherited by the server process
  L["Launcher: HLDS_RULESET=practice"] --> H["HLDS process environment"]
  H --> P["Plugin loads: read and validate once"]
~~~

## Read and validate a non-sensitive value

In the shell that will launch a **private test server**, run `export HLDS_RULESET=practice`, then launch HLDS as usual **from that shell**. If a service or container launches HLDS, put the value in that launch configuration instead. An export in an unrelated terminal cannot change an HLDS process that's already running.

~~~pawn title="env_ruleset_demo.sma"
#include <amxmodx>
#include <EnvironmentVariables>

new bool:g_practiceRuleset;

public stock const PluginName[] = "Environment ruleset demo";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-read-server-environment/";
public stock const PluginDescription[] = "Read an environment ruleset name with a safe default.";

public plugin_init() {

    new ruleset[32];
    new copied = GetEnvironmentVariable("HLDS_RULESET", ruleset, charsmax(ruleset));
    g_practiceRuleset = copied > 0 && equal(ruleset, "practice");

    if (g_practiceRuleset) {
        log_amx("Demo ruleset: practice");
    } else {
        log_amx("Demo ruleset: standard");
    }
}
~~~

The first argument is an environment **name**, not a player ID. Pass a writable output array even though the include declares it as `const`: [the native writes into it][read]. Use `charsmax(ruleset)` for the write limit. On this release, an empty or unavailable value produces an empty string and a zero return; it does not distinguish an unset variable from a variable set to an empty string. A value that does not match the allowed token also uses the standard ruleset. The output shows which mode was selected, not the raw value it read.

To check the behavior, start a fresh test server with `practice` and look for `Demo ruleset: practice`. Start another fresh process without the variable, or set it to a value such as `unknown`, and expect `Demo ruleset: standard`. These are expected results, not captured server logs.

## Don't use the process environment as plugin storage

**Do** read startup settings once and keep the validated result in plugin-owned state. **Don't** overwrite environment names from a player command, use them to coordinate temporary state between plugins, or expose an environment dump in chat or logs. Other code in the server process can read or change the same environment; a variable name is not an access boundary.

The module also provides [set and unset operations][write]. These act on the environment used by the running server, not on its parent shell or deployment configuration. Treat module reads as the default for configuration: writes aren't a reliable way to keep a setting across a process restart. On Windows, this release implements the operations through CRT helpers and a compatibility path; don't assume all libraries loaded in the process observe Windows changes identically.

See the [EnvironmentVariables API reference](../../reference/environmentvariables/) for the declarations and [ConVars vs. config files](../../concepts/amxx-cvars-or-config-files/) for other configuration options.

[project]: https://github.com/afwn90cj93201nixr2e1re/EnvironmentVariables
[release]: https://github.com/afwn90cj93201nixr2e1re/EnvironmentVariables/releases/tag/0.0.2
[include]: https://github.com/afwn90cj93201nixr2e1re/EnvironmentVariables/blob/6acc8a82782acdb901ee1a09fa6b39de0688dafa/Release/addons/amxmodx/scripting/include/EnvironmentVariables.inc
[read]: https://github.com/afwn90cj93201nixr2e1re/EnvironmentVariables/blob/6acc8a82782acdb901ee1a09fa6b39de0688dafa/main.cpp#L10-L23
[write]: https://github.com/afwn90cj93201nixr2e1re/EnvironmentVariables/blob/6acc8a82782acdb901ee1a09fa6b39de0688dafa/main.cpp#L25-L45
