---
title: Parse a quoted setting line in AMX Mod X
description: Read a two-field setting with argparse, distinguish an empty argument from a missing one, and validate before replacing the current setting.
---

Use this pattern when an existing text format needs fields that can contain spaces. For a single server setting, prefer a [ConVar](../../concepts/amxx-cvars-or-config-files/). This guide reads a tiny record with two fields: a nonempty display label and a switch that must be exactly `0` or `1`.

## Follow the cursor, not the contents of the buffer

[`argparse`](../../reference/amxx/string/argparse/) reads one field at a time. Start at offset `0`, then pass the returned offset back on the next call. The native skips leading whitespace and keeps whitespace inside double quotes. It strips the quote marks themselves.

~~~mermaid
flowchart TD
    Start["Start at offset 0"] --> Label["Read the label and keep the returned offset"]
    Label --> Switch["Read 0 or 1 starting at that offset"]
    Switch --> Extra{"Does one more call find a field?"}
    Extra -->|Yes| Reject["Reject the line; keep the old setting"]
    Extra -->|No| Accept["Publish the two validated fields together"]
~~~

For `"Warm-up lobby" 1`, the calls return the label `Warm-up lobby`, then the switch `1`, then `-1` when no argument remains. A successful call can return an offset at the end of the string; it still produced a field. Likewise, `"" 1` has an actual empty first field. The cursor distinguishes that field from end of input. The guide rejects it because labels may not be empty, not because the parser failed.

## Validate before applying the setting

This example deliberately has a small grammar: at most 127 bytes per line; a label of 1–40 bytes; a switch of exactly `0` or `1`; no third field. It does not interpret escape sequences or strip inline comments. A quote toggles quoted mode anywhere in a field. Requiring paired quotes catches a common typo but does not impose any additional quote placement rules.

The native [stops writing when the output buffer is full but still advances past the field](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/string.cpp#L1060-L1107). Set the raw-line limit first, then use a temporary token buffer as large as the maximum accepted line. That way `"1 and more"` cannot become a valid `1` through truncation. If a separate file reader already truncated the line, reject or drain the partial record there; this function cannot detect text it never received.

~~~pawn playground title="quoted_setting.sma"
#include <amxmodx>

public stock const PluginName[] = "Quoted setting example";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";

const SettingLineLimit = 127;
const SettingLabelLimit = 40;

public plugin_init()
{
    CheckSettingLine("^"Warm-up lobby^" 1");
    CheckSettingLine("Lobby 0");
    CheckSettingLine("^"^" 1");
    CheckSettingLine("^"Warm-up lobby 1");
    CheckSettingLine("Lobby 1 extra");
    CheckSettingLine("Lobby 10");
}

CheckSettingLine(const line[])
{
    new label[SettingLabelLimit + 1];
    new bool: enabled;

    if (TryReadSettingLine(line, label, enabled))
        server_print("Accepted: %s (%d)", label, enabled);
    else
        server_print("Rejected: %s", line);
}

bool: TryReadSettingLine(const line[], label[SettingLabelLimit + 1],
    &bool: enabled)
{
    if (strlen(line) > SettingLineLimit)
        return false;

    new bool: inQuote;
    for (new i = 0; line[i] != EOS; i++)
    {
        if (line[i] == '^"')
            inQuote = !inQuote;
    }

    if (inQuote)
        return false;

    new candidate[SettingLineLimit + 1];
    new pos = argparse(line, 0, candidate, charsmax(candidate));
    new labelLength = strlen(candidate);
    if (pos == -1 || labelLength == 0 || labelLength > SettingLabelLimit)
        return false;

    new token[SettingLineLimit + 1];
    pos = argparse(line, pos, token, charsmax(token));
    if (pos == -1 || (!equal(token, "0") && !equal(token, "1")))
        return false;

    new bool: nextEnabled = (token[0] == '1');
    if (argparse(line, pos, token, charsmax(token)) != -1)
        return false;

    copy(label, SettingLabelLimit, candidate);
    enabled = nextEnabled;
    return true;
}
~~~

[`strlen`](../../reference/amxx/string/strlen/) applies the byte limits; [`charsmax`](../../reference/amxx/string_const/charsmax/) leaves room for the string terminator. [`equal`](../../reference/amxx/string/equal/) checks the complete flag rather than converting any numeric prefix. [`copy`](../../reference/amxx/string/copy/) runs only after every check succeeds, so a failed parse leaves both outputs untouched. The test plugin reports success or failure with [`server_print`](../../reference/amxx/amxmodx/server_print/) from [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/). In the source literal, Pawn's `^"` is how a double quote is written inside a double-quoted string. The config text itself contains ordinary double quotes.

On a private server, expect `Accepted: Warm-up lobby (1)` and `Accepted: Lobby (0)`; the other four inputs should be rejected. Check an empty line and a label that is one byte over your limit before connecting the reader to a real file. If you need inline comments, escaped quotes, or nested records, use a parser for a format that defines those rules instead of stretching this tokenizer.
