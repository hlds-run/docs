---
title: Localize an AMX Mod X plugin and test missing translations
description: Register a dictionary, format each message for the intended recipient, and distinguish a missing translation from a missing key.
---

Start with one plugin message and two languages. In this example you will test three cases independently: an existing Spanish entry, a key that only exists in English, and a key that doesn't exist at all. The example uses AMX Mod X 1.10.0.5490.

## 1. Create a dictionary with predictable test cases

Save this UTF-8 file to `addons/amxmodx/data/lang/` under your active mod directory. Keep a prefix unique to your plugin. Dictionaries are merged into the shared language manager, so naming every plugin's key `READY` makes accidental collisions possible.

~~~ini title="hldsrun_doc_loc_probe.txt"
[en]
HLDSRUN_DOC_LOC_READY = Ready in %d seconds.
HLDSRUN_DOC_LOC_EN_ONLY = Only this English entry exists.

[es]
HLDSRUN_DOC_LOC_READY = Listo en %d segundos.
~~~

Use the same argument types and order in every translation of a key. Here, both strings accept one integer. Changing only the Spanish `%d` to `%s` would ask Pawn's formatter to read the same argument as a string, not print the number in a different style. See [Pawn format strings](../../concepts/amxx-pawn-format-strings/) for the types of arguments each specifier expects.

## 2. Separate translation lookup from the recipient

Register the dictionary once in `plugin_init` and pass only its filename. The [pinned native](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L3971-L3981) resolves that filename under the configured AMXX data directory's `lang` folder. A return value of `0` means registration failed; `-1` means the file was already registered, not that it is missing. Failing early is helpful in this test plugin: otherwise every message could look like an individual translation bug.

~~~pawn title="localization_probe.sma"
#include <amxmodx>

public plugin_init()
{
    register_plugin("Localization probe", "1.0", "HLDS.run");

    if (!register_dictionary("hldsrun_doc_loc_probe.txt"))
    {
        set_fail_state("Could not load hldsrun_doc_loc_probe.txt");
        return;
    }

    register_srvcmd("amxx_locale_probe", "command_locale_probe");
    register_clcmd("say /locprobe", "command_player_locale");
}

public command_locale_probe()
{
    server_print("[es] %L", "es", "HLDSRUN_DOC_LOC_READY", 3);
    server_print("[es fallback] %L", "es", "HLDSRUN_DOC_LOC_EN_ONLY");
    server_print("[missing] %L", "es", "HLDSRUN_DOC_LOC_ABSENT");
    return PLUGIN_HANDLED;
}

public command_player_locale(id)
{
    client_print(id, print_chat, "%L", id, "HLDSRUN_DOC_LOC_READY", 3);
    return PLUGIN_HANDLED;
}
~~~

In `%L`, the first argument picks the language and the second is the key. Any placeholders *inside* the translated text consume the following arguments. In the console probe, `"es"` asks for Spanish explicitly, so you can test without connecting as a player. In the player command, the first `id` is the [`client_print`](../../reference/amxx/amxmodx/client_print/) destination and the second `id` is the language selection for `%L`. On this AMXX build, `amx_client_languages 0` makes a player-index lookup use the server language. Use `LANG_SERVER` when you intentionally want the server language, for example in an operator-facing log.

![The localization probe compiles on AMX Mod X 1.10.0.5490; offline inspection confirms the Ready entry in both languages, the fallback key in English only, and the missing key in neither language.](../../../assets/amxx-localization-probe.webp)

*Actual compiler output and a local dictionary check, shown in a log viewer. The offline check verifies the test inputs and placeholder, not the live AMXX fallback.*

## 3. Verify present, fallback and nonexistent keys

1. Compile `localization_probe.sma`, copy `localization_probe.amxx` to `addons/amxmodx/plugins/` and list it in `addons/amxmodx/configs/plugins.ini`. Load the test map; if you change the dictionary later, reload the map before running the probe again.
2. On the test server, use `amx_language "en"` for this first pass. Run `amxx_locale_probe` in the server console. Compare your results with this expected output:

   ~~~text
   [es] Listo en 3 segundos.
   [es fallback] Only this English entry exists.
   [missing] ML_NOTFOUND: HLDSRUN_DOC_LOC_ABSENT
   ~~~
3. Use `amx_mldebug "es"`, run the probe again, and check the AMXX logs. Look for a missing Spanish key even when the English fallback was printed correctly. `amx_mldebug` checks completeness; it doesn't switch the language of output. Turn it off with `amx_mldebug ""` when finished.
4. To test the actual player path, enable `amx_client_languages 1`, switch the test client's language (for example with `amx_langmenu` if installed), and type `/locprobe` in game chat in English and Spanish. Restore your original language settings after the test.

The [pinned translation lookup](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L94-L159) tries the requested language, then the server language if different, then English if it was not already tried. Only after all lookups fail does [the formatter emit `ML_NOTFOUND:`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L682-L708). If one language silently renders another, check that locale's entry; if every language fails, check the exact key, the dictionary's path and its registration result. Remove the deliberately missing key probe from production code.
