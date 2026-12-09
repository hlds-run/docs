---
title: Localize an AMX Mod X plugin and test missing translations
description: Register a dictionary, choose between %L and %l, and test player languages, fallback, and missing keys.
---

Start with one plugin message and two languages. In this example you will test three cases independently: an existing Spanish entry, a key that only exists in English, and a key that doesn't exist at all. The example uses AMX Mod X 1.10.0.5490 and shows both uppercase `%L` and lowercase `%l`.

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

## 2. Choose who supplies the language

Use **%L for an explicit choice** and **%l when you deliberately control the global formatting target**. In both forms, the translated line may have its own placeholders; their values come after the key.

| What you want | Use this on 1.10.0.5490 |
| --- | --- |
| One player, a fixed language, or the server language | `%L`, then a valid client index, a two-letter code such as `"es"`, or `LANG_SERVER`, then the key. An explicit language code bypasses the player-language setting. |
| A chat broadcast in each recipient's language | `client_print(0, print_chat, "%L", LANG_PLAYER, key, value)`. `0` is the broadcast destination; `LANG_PLAYER` tells the formatter to look up each recipient's language. Passing `0` as the language selector would mean `LANG_SERVER` instead. |
| Build a string without putting the target in its argument list | Call [`SetGlobalTransTarget`](../../reference/amxx/lang/SetGlobalTransTarget/) with `id` immediately before `formatex(..., "%l", key, value)`. Pass only the key and its values to `%l`. |

~~~mermaid
flowchart TD
    accTitle: The two AMX Mod X translation paths
    L["%L: target, key, values"] --> Source["Explicit language or current recipient"]
    Lower["%l: key, values"] --> Global["Target set by SetGlobalTransTarget"]
    Source --> Lookup["Look up the key in that language"]
    Global --> Lookup
    Lookup --> Fill["Insert values into the translated phrase"]
~~~

There are **two separate targets** in this build. [`client_print`][print-broadcast] sets the current recipient for `%L` with `LANG_PLAYER` each time it formats the message. It does **not** set the target that lowercase `%l` reads. [`server_print`][console-target] sets its default recipient to the server, but it does not clear a target selected with [`SetGlobalTransTarget`][global-target] either. This difference is visible in the [formatter][specifier-runtime] and the [two language setters][target-fields]. For a broadcast, use the direct `%L` form above or format separately for each player. Sending one already translated buffer with `%s` broadcasts that same text, not separate translations.

The `%l` target is shared state, not tied to one plugin or one formatted string. Set it next to the call that needs it, not in `plugin_init`, a timer, or a distant helper. The probe leaves the target as `LANG_SERVER` after building its string; that sets a known value, not a saved previous value. Prefer `%L` in reusable helpers that should not change shared state. With `amx_client_languages 0`, client-index lookups in either form use the server language.

:::note[What changed from older versions]
[AMX Mod X 1.8.2][old-formatter] has `%L` but no lowercase `%l`. The [2015 upstream change][introduce-l], also listed in the [1.9 release notes][one-nine-notes], added `%l` and `SetGlobalTransTarget`. The [1.9.0.5303 formatter][one-nine-formatter] uses the output call's default target for `%l`; the pinned 1.10.0.5490 formatter reads the separate global formatting target. That explains why older examples can show `%l` selecting the recipient automatically. Follow the behavior of the build you deploy.
:::

## 3. Run a probe for both forms

Register the dictionary once in `plugin_init`, before a command or callback can translate any of its keys. Pass only its filename to [`register_dictionary`](../../reference/amxx/lang/register_dictionary/). The [pinned native](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L3971-L3981) resolves that filename under the configured AMXX data directory's `lang` folder. A return value of `0` means registration failed; `-1` means the file was already registered, not that it is missing. Failing early is helpful in this test plugin: otherwise every message could look like an individual translation bug.

~~~pawn title="localization_probe.sma"
#include <amxmodx>

public stock const PluginName[] = "Localization probe";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-localized-dictionary/";
public stock const PluginDescription[] = "Compare translation targets, player output, and missing keys.";

public plugin_init()
{

    if (!register_dictionary("hldsrun_doc_loc_probe.txt"))
    {
        set_fail_state("Could not load hldsrun_doc_loc_probe.txt");
        return;
    }

    register_srvcmd("amxx_locale_probe", "command_locale_probe");
    register_srvcmd("amxx_locale_broadcast", "command_locale_broadcast");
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
    client_print(id, print_chat, "[L direct] %L", id, "HLDSRUN_DOC_LOC_READY", 3);

    new message[128];
    SetGlobalTransTarget(id);
    formatex(message, charsmax(message), "%l", "HLDSRUN_DOC_LOC_READY", 3);
    SetGlobalTransTarget(LANG_SERVER);
    client_print(id, print_chat, "[l buffer] %s", message);
    return PLUGIN_HANDLED;
}

public command_locale_broadcast()
{
    client_print(0, print_chat, "%L", LANG_PLAYER, "HLDSRUN_DOC_LOC_READY", 3);
    return PLUGIN_HANDLED;
}
~~~

The destination `id` and the `%L` language argument `id` are intentionally separate. The second player message instead prepares a translated buffer with [`formatex`](../../reference/amxx/string/formatex/). It sends the buffer using a fixed `%s` instead of treating its contents as a new format string.

## 4. Verify the locale, fallback, and missing key

1. Compile `localization_probe.sma`, copy `localization_probe.amxx` to `addons/amxmodx/plugins/` and list it in `addons/amxmodx/configs/plugins.ini`. Load the test map; if you change the dictionary later, reload the map before running the probe again.
2. On the test server, use `amx_language "en"` for this first pass. Run `amxx_locale_probe` in the server console. Compare your results with this expected output:

   ~~~text
   [es] Listo en 3 segundos.
   [es fallback] Only this English entry exists.
   [missing] ML_NOTFOUND: HLDSRUN_DOC_LOC_ABSENT
   ~~~
3. Use `amx_mldebug "es"`, run the probe again, and check the AMXX logs. Look for a missing Spanish key even when the English fallback was printed correctly. `amx_mldebug` checks completeness; it doesn't switch the language of output. Turn it off with `amx_mldebug ""` when finished.
4. Enable `amx_client_languages 1`. Switch the test client between English and Spanish (for example with `amx_langmenu` if installed), and type `/locprobe` each time. The `[L direct]` and `[l buffer]` lines should agree in both languages.
5. Connect two clients with different languages and run `amxx_locale_broadcast` in the server console. Each client should see its own language. Repeat with `amx_client_languages 0`; both should now see the server's English. Restore your original language settings after the test.

The [pinned translation lookup](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L94-L159) tries the requested language, then the server language if different, then English if it was not already tried. Only after all lookups fail does [the formatter emit `ML_NOTFOUND:`](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L682-L708). If one language silently renders another, check that locale's entry; if every language fails, check the exact key, the dictionary's path and its registration result. Remove the deliberately missing key probe from production code.

[print-broadcast]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L262-L278
[console-target]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L111-L115
[global-target]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/amxmodx.cpp#L4625-L4631
[specifier-runtime]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L680-L706
[target-fields]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CLang.cpp#L625-L633
[old-formatter]: https://github.com/alliedmodders/amxmodx/blob/3db718799fe42796475e90a7a95df6a3100c53d5/amxmodx/format.cpp#L595-L631
[introduce-l]: https://github.com/alliedmodders/amxmodx/commit/8831166705380e09448585be7a09c827168422ce
[one-nine-notes]: https://wiki.alliedmods.net/AMX_Mod_X_1.9_Release_Notes
[one-nine-formatter]: https://github.com/alliedmodders/amxmodx/blob/b88b763a63bc7165f48e326c226eb05f9db0e54a/amxmodx/format.cpp#L680-L706
