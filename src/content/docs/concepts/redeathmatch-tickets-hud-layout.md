---
title: How ReDeathmatch positions its ticket counters
description: See how ReDeathmatch builds zero-padded Pawn format strings and estimates the positions of two DHUD counters around the screen center.
---

The ReDeathmatch Tickets HUD shows how many respawns each team has left. It needs to display both numbers without shifting their positions when a team goes from `100` to `99`, and its color mode needs to position and fade the two numbers separately. The plugin solves the formatting problem exactly and the positioning problem approximately.

This case study follows [`Features/Tickets.inc` at revision `ab7e43a`][tickets]. It assumes you already know [Pawn format strings](../amxx-pawn-format-strings/). The API links below describe the AMX Mod X 1.10.0.5490 snapshot used by this site.

## Make both counters use the same number of digits

[The HUD code][digits] calculates the decimal digit count of the **configured ticket limit**, not of either team's current count. It then uses [`formatex`][formatex] to build the format string that the counters will share:

~~~pawn
new digitsTemplate[32];
formatex(digitsTemplate, charsmax(digitsTemplate), "%%" + "0%i" + "d", 3);
~~~

[`charsmax`][charsmax] reserves room for the string terminator. Read this as two separate formatting passes:

| Piece of the first format | What it produces |
| --- | --- |
| `%%` | A literal percent sign for the *next* formatter |
| `0%i` | The literal zero-padding flag followed by the decimal field width, here `03` |
| `d` | The literal conversion letter for an integer |

The resulting format is `%03d`. In the second pass, [`show_dhudmessage`][show] uses it to print `7` as `007` and `42` as `042`. Because the format stays the same as tickets are consumed, the counters keep the same digit count. That width is a **minimum**, not a limit. Passing `1000` to `%03d` would still produce `1000`; padding does not truncate values. Equal digit counts also do not, on their own, prove that the rendered strings have identical pixel widths.

## Plain mode: estimate one localized line

[Mode `0`][single] builds one localized format using `%l` and the dictionary key `TicketsTemplateType1`. It supplies the same generated integer format twice, then fills in both ticket values. The plugin estimates the width of the **whole formatted line**, including the words and separators supplied by the translation:

~~~text
estimatedWidth = strlen(renderedLine) × charSize × charsFactor
startX         = configuredX − estimatedWidth / 2
~~~

[`strlen`][strlen] counts bytes in the Pawn string, not glyphs or pixels. The factor is a rough calibration for this line. Changing the translation can change the spacing and the number of bytes, especially for multibyte text such as Cyrillic, even when the words look similarly wide. The branch sends the completed string using `"%s"`, so its contents are not interpreted as another format.

:::caution[Keep formatting buffers separate]
The pinned example reuses `buffer` as both the format input and the output of the second `formatex` call. [`formatex`][formatex] does not promise to handle overlapping inputs and outputs. In new code, write the localized format to one buffer and the resolved text to another.
:::

## Color mode: position two separate messages

[Mode `1`][split] sends one orange number for T and one blue number for CT, both at the same Y coordinate. Each call to [`set_dhudmessage`][set] sets an explicit X origin, and [`show_dhudmessage`][show] sends the corresponding value. The positions are computed in fractions of the screen width:

~~~text
W       = digitsCount × charSize
padding = digitsCount / paddingFactor + gapSetting × charSize / 2

xT  = configuredX − W / 2 − padding
xCT = configuredX − W / 2 + padding
~~~

Subtracting half the assumed width moves the origin from the center of the digit box to its left edge. Subtracting and adding the same `padding` then puts the *estimated centers* equally far from `configuredX`. The two origins are `2 × padding` apart. The estimated **gap between the nearer edges** of the two boxes is therefore `2 × padding − W`. The raw ConVar value is neither that gap nor a count of pixels.

For a ticket limit of `250`, the shared format is `%03d`. With the pinned defaults `configuredX = 0.5` and `gapSetting = 10`, the active constants give `W = 0.05010` and `padding = 0.10850`.

~~~text
T box          center         CT box
[007]            │              [042]
.36645–.41655   .5       .58345–.63355
~~~

In this schematic, the estimated gap is `0.16690` of the screen width. The diagram is not to scale. The positions are what the formula predicts for the configured values, not measurements from a game client.

## Which aspect ratio does the code use?

The [source comments][digits] record values for 4:3 and 16:9, but the code only uses the 4:3 set. It does not choose constants based on a client's aspect ratio, and the same color-mode X coordinates are sent to everyone in a broadcast.

| Constant | Active 4:3 value | Commented 16:9 alternative |
| --- | ---: | ---: |
| `charSize` (both modes) | 0.0167 | 0.0093 |
| `charsFactor` (plain mode) | 0.72 | 0.442 |
| `paddingFactor` (color mode) | 120.0 | 200.0 |

The coordinates are normalized, but this code does not measure rendered text or detect the viewing mode. A different client setup or a stretched viewport can therefore change the apparent spacing even when the server sends exactly the same numbers. If you reuse the layout, compare screenshots at 4:3 and 16:9 on the client configurations you want to support. Try `100 → 099` and `010 → 009`, check the middle gap, and test at least two locale strings in plain mode. The [HUD Generator](../../tools/cs16-hud-generator/) is useful for trying positions before that in-game check; its preview is not a measurement of ReDeathmatch on a client.

## Refreshing and fading do not change the layout

The [update callback][refresh] redraws the HUD for everyone, removes the previous task with [`remove_task`][remove-task], and schedules another one with [`set_task_ex`][set-task]. By default, updates are one second apart. The normal hold time is the update interval plus 0.1 seconds to bridge refreshes. In color mode, when one team is strictly behind and at or below the blink threshold, that team's message holds for half the interval and fades for the other half. It is the same message origin on every refresh; only the timing changes. A tie does not select either team for this effect.

[tickets]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/Tickets.inc
[digits]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/Tickets.inc#L180-L193
[single]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/Tickets.inc#L195-L228
[split]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/Tickets.inc#L230-L279
[refresh]: https://github.com/ReDeathmatch/ReDeathmatch_AMXX/blob/ab7e43a4a54c876eac789ed2800802203c9fbc34/cstrike/addons/amxmodx/scripting/ReDeathmatch/Features/Tickets.inc#L161-L173
[formatex]: ../../reference/amxx/string/formatex/
[charsmax]: ../../reference/amxx/string_const/charsmax/
[strlen]: ../../reference/amxx/string/strlen/
[set]: ../../reference/amxx/amxmodx/set_dhudmessage/
[show]: ../../reference/amxx/amxmodx/show_dhudmessage/
[remove-task]: ../../reference/amxx/amxmodx/remove_task/
[set-task]: ../../reference/amxx/amxmisc/set_task_ex/
