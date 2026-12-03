---
title: Format strings in AMX Mod X Pawn
description: Understand percent specifiers in Pawn, including player names, literal percent signs, and safe HUD output.
---

A format string is a template. Each placeholder such as `%s` takes the next argument and displays it as text. For example, [`server_print`](../../reference/amxx/amxmodx/server_print/) prints a formatted message to the server console:

~~~pawn
server_print("Round %d: %s (%d%%)", 3, "Ready", 75);
~~~

That prints `Round 3: Ready (75%)`. There are three arguments after the template, not four: `%%` prints a percent sign without consuming an argument.

| Specifier | Pass | Example |
| --- | --- | --- |
| `%s` | A string | `"Ready"` → Ready |
| `%d` or `%i` | A whole number | `12` → 12 |
| `%.2f` | A Float; the template asks for two decimal places | `1.5` → 1.50 |
| `%n` | A connected player's slot index, not their userid | An index → that player's name |
| `%%` | Nothing | `100%%` → 100% |

## Player names in HUD messages

Assume `id` is the index of a connected player and the display settings have already been set with [`set_hudmessage`](../../reference/amxx/amxmodx/set_hudmessage/):

~~~pawn
show_hudmessage(id, "Hello, %n!", id);
~~~

In [`show_hudmessage`](../../reference/amxx/amxmodx/show_hudmessage/), the first `id` is **who receives** the message. The last `id` is **whose name appears**. Using recipient `0` sends the same text to everyone; it does not fill `%n` with a different name per recipient. A **`%n` argument** of `0` instead prints `Console`. To greet each player by name, send to each player individually. [`show_dhudmessage`](../../reference/amxx/amxmodx/show_dhudmessage/) uses the same format syntax.

## Keep message text separate from the template

A player's input or an administrator's configuration is text, not a template. Pass it as data to a fixed `"%s"`:

~~~pawn
show_hudmessage(id, "%s", messageText);
~~~

Then `100% ready` displays as typed. The [HUD Generator](../../tools/cs16-hud-generator/) uses this pattern, so you type a single `%` into the editor; write `%%` only inside a Pawn **format template**.

Use [`formatex`](../../reference/amxx/string/formatex/) to build the formatted string first if you need to reuse or store it; its output buffer must not overlap any input. See the [AMX Mod X 1.9 formatter changes](https://wiki.alliedmods.net/AMX_Mod_X_1.9_API_Changes) and the [pinned formatter source](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L675-L783) for implementation details.
