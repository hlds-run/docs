---
title: Format strings in AMX Mod X Pawn
description: See every Pawn format specifier AMX Mod X 1.10.0.5490 supports, with exact output and examples of width, precision, and padding.
---

A format string is a template. A placeholder such as `%d` reads the next argument. `%%` writes a literal percent sign and reads no argument. In `"Round %d: %s (%d%%)"` the arguments `3, "Ready", 75` give `Round 3: Ready (75%)`.

This article covers the [AMX Mod X 1.10.0.5490 API](../../reference/amxx/) and its [formatter implementation](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L548-L811). It looks like C's `printf`, but several flags behave differently. Use it with [`server_print`](../../reference/amxx/amxmodx/server_print/), [`client_print`](../../reference/amxx/amxmodx/client_print/), or the string-building functions below.

## All supported specifiers

| Specifier | Pass | What you get |
| --- | --- | --- |
| `%c` | A character code, such as `'A'` | One character byte: `A`. Use `%s` for a UTF-8 character or text. |
| `%b` | An integer bit pattern | Binary digits, without `0b`: `13` → `1101`. |
| `%d`, `%i` | A signed integer | Decimal with its sign if negative: `-12` → `-12`. |
| `%u` | An integer bit pattern interpreted as unsigned | Unsigned decimal: a cell containing `-1` displays as `4294967295`. |
| `%x`, `%X` | An integer bit pattern | Hex digits without `0x`: `255` → `ff` or `FF`. |
| `%f` | A `Float:` value | Decimal, six fractional places by default: `1.5` → `1.500000`. |
| `%s` | A string | Its text, without interpreting percent signs inside it. |
| `%a` | A string handle from [`ArrayGetStringHandle`](../../reference/amxx/cellarray/ArrayGetStringHandle/) | The text of that array item. This is **not** the C hexadecimal-float conversion and is not for normal Pawn strings. |
| `%L` | A language target, then a dictionary key, then values used by the translation | The translated line using the explicit language target (for example `"en"` or a client index). |
| `%l` | A dictionary key, then values used by the translation | The translated line using the global formatting target on AMX Mod X 1.10.0.5490. |
| `%n` | A connected player's slot index, or `0` | The player's name, or `Console` for `0`. |
| `%N` | A connected player's slot index, or `0` | `name<userid><authid><team>`, or `Console<0><Console><Console>` for `0`. |
| `%%` | No argument | A literal `%`. |

`%L` and `%l` format the **translated** line, so its placeholders consume the corresponding following arguments. Keep those types and their order consistent across languages. Use [`register_dictionary`](../../reference/amxx/lang/register_dictionary/) to load your dictionary. [`LANG_SERVER`](../../reference/amxx/amxconst/macros-language-constants-L267/#lang_server) is an explicit server-language target for `%L`. When building a string separately with [`formatex`](../../reference/amxx/string/formatex/), you can set the implicit target for `%l` with [`SetGlobalTransTarget`](../../reference/amxx/lang/SetGlobalTransTarget/); don't assume it is the client who will eventually see the string.

## Width, flags, and precision

The form is `%[flags][width][.precision]specifier`. For instance, `%08.2f` requests a field of at least eight positions with two fractional places and leading zeros. Width is a **minimum**. `%02d` doesn't chop `123` down to two digits. A formatting call still has its own output-buffer limit.

| Modifier | Integer conversions (`%b`, `%d`, `%i`, `%u`, `%x`, `%X`) | `%f` | String-like conversions (`%s`, `%a`, `%n`, `%N`) |
| --- | --- | --- | --- |
| Width, e.g. `5` | Add leading spaces if shorter | Add leading spaces if shorter | Add **trailing** spaces if shorter |
| `-` | Left-align by padding on the right | Left-align by padding on the right | No change: padding already goes on the right |
| `0` | Zero pad, on the right if combined with `-` | Leading zeros go after the sign; with `-`, right padding uses spaces | Ignored |
| `.precision` | Ignored; use width plus `0` for leading zeros | Show that many fractional places without rounding; `.0` omits the decimal point | Limit the text before adding any width padding; don't treat this as a visual column width for Unicode |

[The numeric output routines](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L214-L545) write digits directly. For example, `%.0f` applied to `1.75` gives `1`, not `2`. If you need a rounded whole number, round first with [`floatround`](../../reference/amxx/float/floatround/) and print the resulting integer with `%d`. For signed integer zero-padding, AMX Mod X can put zeros **before** the minus sign, unlike C. Avoid `0` for signed fields unless you've accounted for this.

[String padding](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L162-L211) does not right-align text. If characters must line up in a screen overlay, measure their visual width there; a formatter field cannot account for proportional fonts.

Modifiers don't change `%c`, `%%`, or the translation field for `%L`/`%l`. If you want padding inside a translated line, put the specifier in that line. C features such as `%o`, `%e`, `%g`, `+`, `#`, length modifiers, and `*` for width or precision aren't supported. In particular, Pawn `%n` and `%l` have AMX Mod X meanings, not C meanings.

## Worked example: inputs and exact output

On a test server with English selected (`amx_language en`), save this dictionary as `addons/amxmodx/data/lang/format_demo.txt`. Put the key in just one place so it doesn't collide with another dictionary.

~~~ini title="format_demo.txt"
[en]
FMT_DEMO_STATUS = Ready: %d%%
~~~

Compile and install `format_demo.sma` using the [first plugin tutorial](../../tutorials/amxx-first-plugin/). This runs once in [`plugin_init`](../../reference/amxx/amxmodx/plugin_init/) when the map starts. The `|` characters make padding visible in the output.

~~~pawn title="format_demo.sma"
#include <amxmodx>

public stock const PluginName[] = "Format specifier demo";
public stock const PluginVersion[] = "1.0.0";
public stock const PluginAuthor[] = "HLDS.run Docs";
public stock const PluginURL[] = "https://hlds-run.github.io/docs/concepts/amxx-pawn-format-strings/";
public stock const PluginDescription[] = "Print representative numeric, string, and translation formats.";

public plugin_init()
{
    register_dictionary("format_demo.txt");

    server_print("signed %d / %i; unsigned %u", -12, 12, -1);
    server_print("bases: %b / %x / %X; character: %c; progress: %d%%",
        13, 255, 255, 'A', 75);
    server_print("float: %f / %.2f / %.0f", 1.5, 1.5, 1.75);
    server_print("number: |%5d|%-5d|%05d|%.5d|%02d|", 12, 12, 12, 12, 123);
    server_print("string: |%6s|%-6s|%06s|%.3s|%6.3s|",
        "CT", "CT", "CT", "Counter", "Counter");
    server_print("edge cases: |%05d|%06.1f|%-05d|%-06.1f|", -12, -1.5, 12, 1.5);
    server_print("player: %n / %N", 0, 0);
    SetGlobalTransTarget(LANG_SERVER);
    server_print("reports: %L / %l", "en", "FMT_DEMO_STATUS", 75, "FMT_DEMO_STATUS", 25);

    new Array:labels = ArrayCreate(8);
    ArrayPushString(labels, "CT");
    server_print("array string: %a", ArrayGetStringHandle(labels, 0));
    ArrayDestroy(labels);
}
~~~

Expected server console output:

~~~text
signed -12 / 12; unsigned 4294967295
bases: 1101 / ff / FF; character: A; progress: 75%
float: 1.500000 / 1.50 / 1
number: |   12|12   |00012|12|123|
string: |CT    |CT    |CT    |Cou|Cou   |
edge cases: |00-12|-001.5|12000|1.5   |
player: Console / Console<0><Console><Console>
reports: Ready: 75% / Ready: 25%
array string: CT
~~~

The two reports differ by language selection: `%L` requests English explicitly, while `%l` reads the [global formatting target](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/format.cpp#L680-L699) set to `LANG_SERVER` just before printing. See [Localize a plugin](../../guides/amxx-localized-dictionary/#2-choose-who-supplies-the-language) for the difference between this target and the current recipient. For `%a`, [`ArrayCreate`](../../reference/amxx/cellarray/ArrayCreate/) gives each item room for eight cells, and [`ArrayPushString`](../../reference/amxx/cellarray/ArrayPushString/) stores a terminated string. Pass the borrowed handle straight to the formatter; it is not a copy and must not be saved or used after [`ArrayDestroy`](../../reference/amxx/cellarray/ArrayDestroy/). Use `%s` for ordinary strings.

## Real-world example: a ticket counter with variable width

[ReDeathmatch's ticket counter](https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/Tickets.inc#L180-L193) uses the configured ticket count to pick a field width, so the counter doesn't get shorter as a team spends tickets. With a width of `3`, its first [`formatex`](../../reference/amxx/string/formatex/) call writes the template `%03d`: `%%` produces `%`, and `%i` supplies `3` between the literal `0` and `d`. A [later call](https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/Tickets.inc#L252-L264) passes that generated template to [`show_dhudmessage`](../../reference/amxx/amxmodx/show_dhudmessage/), which turns a remaining count of `7` into `007`.

That takes two passes: **build a template from a numeric width, then format the number**. Pawn doesn't support C's `%0*d` syntax. Keep the template construction under your control; don't substitute arbitrary player input for the width. For how the result is positioned on screen, see [the ReDeathmatch ticket HUD case study](../redeathmatch-tickets-hud-layout/).

## Player names and safe HUD output

After setting display parameters with [`set_hudmessage`](../../reference/amxx/amxmodx/set_hudmessage/), suppose `id` is the slot of a connected player named Ada:

~~~pawn
show_hudmessage(id, "Hello, %n!", id);
~~~

That displays `Hello, Ada!`. In [`show_hudmessage`](../../reference/amxx/amxmodx/show_hudmessage/) and [`show_dhudmessage`](../../reference/amxx/amxmodx/show_dhudmessage/), the first argument is **who receives** the message. The argument for `%n` says **whose name appears**. Broadcasting to recipient `0` doesn't substitute each recipient's name. Passing `0` in the `%n` position instead displays `Console`. To greet each player by name, send to each player individually. Use a valid slot, not a [userid](../amxx-client-identity/); a stale or invalid slot is unsafe for delayed work.

Keep player input and configuration out of the **template** position. Pass text as data to a fixed template:

~~~pawn
show_hudmessage(id, "%s", messageText);
~~~

If `messageText` is `100% ready`, it displays as typed. The [HUD Generator](../../tools/cs16-hud-generator/) uses this pattern, so you type a single `%` in the editor. Write `%%` only inside a Pawn format template.

If the same result is needed in several places, build it once with [`formatex`](../../reference/amxx/string/formatex/) and keep the output buffer separate from all inputs. Reuse that result as a `%s` argument instead of formatting it again as a template.
