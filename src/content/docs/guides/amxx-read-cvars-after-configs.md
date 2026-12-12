---
title: Generate a plugin config and read it after startup
description: Let AMX Mod X create a missing config from registered ConVars, preserve the operator's edits, and read the value after map startup.
---

Register your plugin's [ConVars](../../concepts/amxx-glossary/#cvar), then use [`AutoExecConfig`](../../reference/amxx/amxmodx/AutoExecConfig/) to load their config on every map. AMX Mod X can create the first copy, but it does not maintain or rewrite a file that already exists. This guide targets [AMX Mod X 1.10.0.5490](../../reference/amxx/) on a private Counter-Strike 1.6 test server.

## Register defaults and request a config

Save as `docs_config_value.sma`. In [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) use [`create_cvar`](../../reference/amxx/cvars/create_cvar/) to register the default and its description. Pass a **basename**, without a dot or a `.cfg` extension, to `AutoExecConfig`. Use the later [`OnConfigsExecuted`](../../reference/amxx/amxmodx/OnConfigsExecuted/) forward to read the startup value.

~~~pawn playground title="docs_config_value.sma"
#include <amxmodx>

new g_startDelayCvar;

public stock const PluginName[] = "Config value example";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-read-cvars-after-configs/";
public stock const PluginDescription[] = "Create a ConVar config and report its final startup value.";

public plugin_init()
{

    g_startDelayCvar = create_cvar("docs_start_delay", "10",
        .description = "Example delay in seconds",
        .has_min = true, .min_val = 0.0,
        .has_max = true, .max_val = 120.0);

    AutoExecConfig(true, "docs_config_value");
}

public OnConfigsExecuted()
{
    new startDelay = get_pcvar_num(g_startDelayCvar);
    server_print("[config example] configured delay: %d seconds", startDelay);
}
~~~

### Find the file the plugin requests

Paths below are relative to the mod directory, such as `cstrike/`. With a custom `amxx_configsdir`, replace `addons/amxmodx/configs` with that directory.

| Call | Path for `docs_config_value.amxx` | If the file is absent |
| --- | --- | --- |
| `AutoExecConfig()` | `addons/amxmodx/configs/plugins/plugin-docs_config_value.cfg` | Can create and queue it. |
| `AutoExecConfig(true, "docs_config_value")` | `addons/amxmodx/configs/plugins/docs_config_value.cfg` | Can create and queue it. |
| `AutoExecConfig(true, "settings", "myplugin")` | `addons/amxmodx/configs/plugins/myplugin/settings.cfg` | Can create and queue it under the subfolder. |
| `AutoExecConfig(false, "docs_config_value")` | `addons/amxmodx/configs/plugins/docs_config_value.cfg` | Skips it without generating a file. An existing file is still queued. |

The default name comes from the **compiled plugin filename**, not from the title published as `PluginName`. The [pinned native](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L4642-L4669) registers the request and applies the `plugin-` prefix when no name is supplied. [The core adds the subfolder and extension](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CoreConfig.cpp#L79-L152). Use a short fixed name, and choose a different config path for each plugin.

### Know what is generated

When the file is missing and creation is enabled, AMX Mod X writes a config header and one assignment per ConVar registered to that plugin. It uses registration metadata: descriptions, declared defaults, and any bounds. It is not a dump of current values from server memory. Give your ConVars a plugin-specific prefix so they don't collide with another plugin's settings.

If the file already exists, AMX Mod X queues it without regenerating it, **even if it is empty**. Adding a ConVar in a plugin update does not append a line to the old config. Publish the new assignment in your update notes so operators can opt into a different value. A newly registered ConVar can use its code default without a line in the file; removing a line for an already registered ConVar does not reliably reset its current value.

The pinned implementation permits only one successful auto-generation per plugin during the startup pass. Additional registered files can still be queued if they already exist. Prefer one generated settings file rather than expecting multiple calls to split ConVars into sections. [Generation and command queue source](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CoreConfig.cpp#L150-L252).

## Read the value at the right boundary

~~~mermaid
timeline TD
    accTitle: AMXX map startup configuration order
    accDescr: Default registration happens before auto configs are buffered. Map overrides can run before OnConfigsExecuted. Buffering commands does not establish success.
    plugin_init : Register ConVars and request the auto config
    plugin_cfg : Plugin initialization has completed
    Auto config pass : Queue an existing file or one generated successfully
    OnAutoConfigsBuffered : Queueing is done, not necessarily execution
    Startup commands : Later map settings can override earlier ones
    OnConfigsExecuted : Read the resulting ConVar
~~~

[`OnAutoConfigsBuffered`](../../reference/amxx/amxmodx/OnAutoConfigsBuffered/) means AMX Mod X has added the applicable `exec` commands to the buffer. It is **not** a safe point to assume your file already took effect. `OnConfigsExecuted` is the once-per-map startup boundary for configuration-dependent work. In the [pinned activation path](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L670-L687), auto configs are queued after plugin initialization; in the [normal map-config path](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CoreConfig.cpp#L255-L335), later prefix and map files can override the same setting before the forward. Other commands can still change it afterward.

Neither forward confirms the success of an individual file. `OnConfigsExecuted` can still fire if the file was missing, could not be generated, or contained a failed command. Check the console and AMX Mod X logs. The pinned generator emits `Failed to auto generate config for …` when it cannot open the target for writing. Verify the configured path exists and the server process can write to it; keep the settings specific to your plugin. Don't use a guessed delay as a substitute for the forward.

## Check the behavior on a private server

[Compile and load the example](../../tutorials/amxx-first-plugin/#load-and-check-the-plugin), then run these checks with no map override for the demo ConVar:

1. **First start with no demo config.** Expect `docs_config_value.cfg` with a `docs_start_delay "10"` assignment, description and bounds. The console should show **10 seconds** once.
2. **Existing, edited file.** Set `docs_start_delay "35"` and add a distinctive comment to the config. Change the map. Expect **35 seconds**, with the comment and edit preserved.
3. **Plugin update.** Add `create_cvar("docs_extra_delay", "5", .description = "Second demo setting");` after the first registration in `plugin_init`. Rebuild without touching the old config and change map. Query `docs_extra_delay` in the server console: expect **5** on its first registration and no new line in the old file. Add `docs_extra_delay "9"` to the file, change the map, and query it again: expect **9**.
4. **Use an operator-provided config only.** In a separate fresh test setup, rebuild with `AutoExecConfig(false, "docs_config_value");`. With no file, expect no generated config. Provide the file manually, set the value to `35`, and change the map. Expect **35 seconds**.
5. **Live change after startup.** Run `docs_start_delay 50` in the server console. The live value changes without another startup message. Call [`get_pcvar_num`](../../reference/amxx/cvars/get_pcvar_num/) when acting on a live value; a value copied at startup does not update itself.

For the reason these boundaries differ, see [Map startup and configuration timing](../../concepts/amxx-map-config-lifecycle/). For settings that should react immediately to operator changes, see [Watch a ConVar](../../tutorials/amxx-watch-a-setting/).
