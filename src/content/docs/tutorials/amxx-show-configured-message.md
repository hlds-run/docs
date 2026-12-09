---
title: Let a server operator change a plugin's chat notice
description: Read a string ConVar in an AMX Mod X command so the server operator can change the next message without recompiling.
---

This lesson adds a short chat notice to a GoldSrc server. A player can ask to see it, but only the server operator changes the text. Unlike a [numeric setting][numeric], this setting must be read into a string buffer. You will try a new message, a percent sign, and an empty value.

## Build the plugin

Save the example as `configured_message.sma`. Follow [Your first AMX Mod X plugin][first] to compile and load it on a private server.

~~~pawn playground title="configured_message.sma"
#include <amxmodx>

public stock const PluginName[] = "Configured Message";
public stock const PluginVersion[] = "1.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/tutorials/amxx-show-configured-message/";
public stock const PluginDescription[] = "Reads the configured text of an announcement ConVar.";

new g_MessageCvar;

public plugin_init()
{
    g_MessageCvar = create_cvar(
        "docs_notice_text",
        "Practice is open.",
        .description = "Text shown by the docs_notice player command"
    );

    register_clcmd("docs_notice", "ShowNotice");
}

public ShowNotice(id)
{
    new message[81];
    get_pcvar_string(g_MessageCvar, message, charsmax(message));

    if (!message[0])
    {
        client_print(id, print_chat, "[Docs] No notice is set.");
        return PLUGIN_HANDLED;
    }

    client_print(id, print_chat, "[Docs] %s", message);
    return PLUGIN_HANDLED;
}
~~~

*Real compilation with AMX Mod X 1.10.0.5490. The server and client steps below are a separate exercise.*

## Change the text without rebuilding

A ConVar is a **console variable**. Here it stores text, not a number. Run the commands in the console named in the table. The player command is read-only and the notice is only sent back to that player.

| Console | Enter | What to check |
| --- | --- | --- |
| Player | `docs_notice` | Chat shows `[Docs] Practice is open.` on a fresh setup. |
| Server | `docs_notice_text "Practice starts at 20:00"` | No rebuild or plugin reload is needed. Quotes keep the spaces together. |
| Player | `docs_notice` | Chat now shows `[Docs] Practice starts at 20:00`. |
| Server, then player | `docs_notice_text "Progress: 50%"`, then `docs_notice` | Chat shows the percent sign literally. |
| Server, then player | `docs_notice_text ""`, then `docs_notice` | Chat shows `[Docs] No notice is set.` if the server accepts the empty quoted value. |
| Server | `docs_notice_text "Practice is open."` | Restores the lesson's original value. |

## Keep the operator's text separate from the format

[`create_cvar`][create] gives the plugin a handle for finding the setting again. It isn't the text itself. [`get_pcvar_string`][read] reads the current value each time a player runs the command, which is why the next message reflects the change. The local buffer has 81 cells, leaving space for up to 80 bytes of text and a terminator. Keep the notice short, especially if it includes multibyte characters.

The format string stays fixed as `"[Docs] %s"` and the ConVar value is passed separately. If you used the value as the format string instead, a percent sign could be interpreted as part of a formatting directive. See [Pawn format strings][format] for more examples.

The signatures and buffer arguments are documented in the [AMX Mod X ConVar include at the tested revision][source].

The console exercise changes the running setting; it does not write a persistent config. If you want the text set at every server startup, see [when plugin configs are loaded][configs] before adding the setting to a config.

[first]: ../amxx-first-plugin/
[numeric]: ../amxx-watch-a-setting/
[configs]: ../../concepts/amxx-map-config-lifecycle/
[format]: ../../concepts/amxx-pawn-format-strings/
[create]: ../../reference/amxx/cvars/create_cvar/
[read]: ../../reference/amxx/cvars/get_pcvar_string/
[source]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/plugins/include/cvars.inc
