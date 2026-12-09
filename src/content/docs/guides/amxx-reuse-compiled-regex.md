---
title: Reuse a compiled regular expression in AMX Mod X
description: Validate one bounded command argument with a known expression and free the Regex handle when the plugin stops.
---

Use a regular expression when a value has a recognizable shape, not to check a single fixed word. This recipe validates demo identifiers such as `map-007`. Use AMX Mod X **1.10.0.5490** with the Regex module on a private server.

~~~pawn playground title="regex_check.sma"
#include <amxmodx>
#include <regex>

new Regex:g_MapLabel;

public stock const PluginName[] = "Map label check";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/guides/amxx-reuse-compiled-regex/";
public stock const PluginDescription[] = "Validate a command argument with a reusable regular expression.";

public plugin_init()
{

    new errorCode, errorText[128];
    g_MapLabel = regex_compile("^^map-[0-9]{3}$", errorCode, errorText, charsmax(errorText));

    if (g_MapLabel <= Regex:0)
    {
        set_fail_state("Regex compile error %d: %s", errorCode, errorText);
        return;
    }

    register_srvcmd("hlds_check_label", "CheckLabel");
}

public CheckLabel()
{
    if (read_argc() != 2)
    {
        server_print("Usage: hlds_check_label map-123");
        return PLUGIN_HANDLED;
    }

    new label[9], matchError;
    read_argv(1, label, charsmax(label));
    if (strlen(label) != 7)
    {
        server_print("Usage: hlds_check_label map-123");
        return PLUGIN_HANDLED;
    }

    new result = regex_match_c(label, g_MapLabel, matchError);
    if (result > 0)
    {
        server_print("Valid label: %s", label);
    }
    else if (result == 0)
    {
        server_print("Not a map label: %s", label);
    }
    else
    {
        server_print("Regex match failed: %d", matchError);
    }

    return PLUGIN_HANDLED;
}

public plugin_end()
{
    if (g_MapLabel > Regex:0)
    {
        regex_free(g_MapLabel);
    }
}
~~~

[`regex_compile`](../../reference/amxx/regex/regex_compile/) turns the fixed pattern into an owned `Regex:` handle. [`regex_match_c`](../../reference/amxx/regex/regex_match_c/) reuses it and distinguishes a match, no match, and an error. [`regex_free`](../../reference/amxx/regex/regex_free/) releases it by reference when the plugin is done. In the Pawn string, `^^` passes one literal caret to the regex engine as the start anchor. Fixed ASCII digits are intentional; this is not a player nickname validator.

The buffer can hold **one character more** than the accepted length. Check the copied length before matching: even if a long input is truncated to eight characters, it cannot become a valid seven-character prefix. A seven-character buffer would hide that difference. Use a fixed pattern you control, rather than evaluating patterns supplied by players.

On the test server, run `hlds_check_label map-007` (valid), `hlds_check_label map-abc` (no match), and `hlds_check_label map-007extra` (usage). For a separate local test, compile the plugin with a deliberately invalid pattern such as `[` and reload the map. The plugin should report a pattern error and should not register the validation command. Restore the original pattern before sharing the file.
