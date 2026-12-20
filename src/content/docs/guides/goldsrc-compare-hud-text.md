---
title: Compare HUD text in CS 1.6 and the browser preview
description: Capture matching HUD and DHUD frames at 640×480, 4:3 and widescreen, then measure text bounds, spacing, centering and glyph differences.
---

Use this guide if the [HUD Generator][generator] looks right in the browser but the text in Counter-Strike 1.6 is wider, misaligned, or missing characters. The browser is useful for arranging messages. The game client you support is the source of truth for the final layout.

## 1. Show the same text in both places

Download the [HUD font probe (.sma)][probe]. Keep the source as UTF-8 and follow the [first plugin tutorial][first] to compile it with AMX Mod X 1.10.0.5490 and install it on a private test server. Join with the client you actually want to support. Keep the map, viewpoint, rendering settings and game language fixed while you change resolutions. Turn off other plugins' HUD messages if they might cover the probe.

Send **`/hudfont` in game chat**, not in the server console. Capture both blocks, wait at least 20 seconds for them to disappear, then send **`/dhudfont`** and capture again. The probe sends white text with no fade and a 20-second hold, so there's no need to time a transition. HUD and DHUD use separate APIs; test them separately even when the settings look identical. See AMX Mod X 1.10.0.5490's [classic HUD setup][set-hud] and [draw][show-hud] functions, and the equivalent [DHUD setup][set-dhud] and [draw][show-dhud] functions.

In the generator, make one scene with two messages. Match both positions, use white text and **no position motion**, and paste the following as actual multiline text, not Pawn escape sequences:

| Message | Position | Classic HUD channel |
| --- | --- | --- |
| First block | X = 0.10, Y = 0.12, both center toggles off | 1 |
| Second block | Center X on, Y = 0.55, Center Y off | 2 |

First block:

<pre><code>||
|iiiiiiiiii|
|WWWWWWWWWW|
|&#1052;&#1052;&#1052;&#1052;&#1052;&#1052;&#1052;&#1052;&#1052;&#1052;|</code></pre>

Second block:

<pre><code>WWW
ii
Aa&#1055;&#1087; &#1025;&#1105; &#1065;&#1097; &#1067;&#1099; 0123456789 | é é € ✓ 🧪</code></pre>

Make a second copy of the scene with both messages set to DHUD. Leave the types separate; the channel numbers in the table apply only to classic HUD. If a browser screenshot includes an orange selection frame or a grid, use the [generator's fullscreen preview][generator] without position editing, and turn off the grid for a clean comparison.

## 2. Capture original frames, then compare display scaling

Save original screenshots rather than an image sent through a chat app. PNG is preferable for pixel inspection. In an editor at 100% zoom, record both the game render resolution shown in video settings and the saved image dimensions. If the image includes black bars or borders, record the rectangle the game actually drew into.

| Case | Game capture | Generator |
| --- | --- | --- |
| Low resolution | Native 640×480, preserving 4:3 proportions | 640×480, **Stretch 4:3 to 16:9** off |
| Larger 4:3 | Native 1024×768, or 800×600 if that is what the client offers | Same resolution, stretch off |
| Stretched 4:3 | Same game render resolution as the previous row, displayed stretched on a 16:9 output | Keep that 4:3 resolution and enable **Stretch 4:3 to 16:9** |
| Native widescreen | A native 16:9 render mode, such as 1280×720 or 1920×1080 | Same native resolution; do not simulate stretched 4:3 |

Capture **HUD and DHUD for each case**. If the game screenshot captures the render buffer before the graphics card or display stretches it, the file may still be 4:3. Label it *native render*, not *stretched capture*. Only compare a stretched screenshot to the stretched preview if your capture includes the actual scaling. If you use fullscreen browser preview, note **Keep proportions** vs **Stretch to screen** and record the actual viewport ratio; the second option fills that viewport, which is not necessarily 16:9. Do not compare a native widescreen render to a stretched 4:3 image as if they were the same mode.

## 3. Measure what moves

Inspect crops without resampling. Use the same convention in every file, such as the left edge of the brightest continuous part of each vertical bar. Keep absolute pixel measures only when the image sizes match; otherwise compare normalized positions relative to the content rectangle and label them as such.

1. **Measure advance across a run.** In each line of the first block, subtract the X position of the left bar from the X position of the right bar. Subtract the same distance from the `||` line to remove the bars' baseline spacing. Report the resulting distance for all ten letters. Dividing by ten is an average for that run, not a font-wide glyph width. If a bar is clipped or missing, record *not measurable*, not zero.
2. **Measure visible bounds and line spacing separately.** Write down the outermost text pixels for the block. Then measure the distance between matching points on the bars in consecutive rows. The block's visible bounding box, the glyph advances, and the line spacing are different measurements. A selection rectangle can enclose a line box even when some ink stops before its edge.
3. **Check centering line by line.** Compare where the short `ii` line and the wider `WWW` line start relative to the screen midpoint. The visible ink may not be centered exactly even when the renderer centers the line's advances. Check whether a line is clipped or missing before treating a shifted midpoint as a positioning error.
4. **Record glyph differences before measuring the mixed line.** The line includes Latin and Cyrillic, precomposed `é`, an `e` with a separate combining accent, a euro sign, a check mark and an emoji. Note which ones appear as expected, as boxes or replacement signs, as separate marks, or not at all. A missing mark is a result; it does not identify which font or encoding step caused it.

Record the client build or branch, operating system, renderer, language, HUD type, render size, display fit and image size alongside the measurements. Record the browser and OS too if you are reporting a preview mismatch. Attach the unchanged screenshots or original-size crops and generator setup link. A useful report states **where** the difference starts: for example, an X offset on every line, a width difference isolated to Cyrillic, or a mismatch that appears only after stretching.

## What this comparison establishes

The pinned [Valve Half-Life SDK renderer][renderer] is a useful reference for classic text: it sums widths from its character-width table, and the centered X calculation uses the current line's width. This explains why measuring advances and checking separate lines helps. It is not the shipped CS 1.6 executable, a DHUD renderer specification, or evidence that two client builds select the same fonts.

Your result applies to the tested client, renderer, game language, screenshot method and resolution. A browser mismatch is not by itself a client bug. If the difference matters for your layout, repeat the same run on the other client builds you support and keep the original crops as regression samples.

[generator]: ../../tools/cs16-hud-generator/
[probe]: ../../tools/hud-font-probe.sma
[first]: ../../tutorials/amxx-first-plugin/
[set-hud]: ../../reference/amxx/amxmodx/set_hudmessage/
[show-hud]: ../../reference/amxx/amxmodx/show_hudmessage/
[set-dhud]: ../../reference/amxx/amxmodx/set_dhudmessage/
[show-dhud]: ../../reference/amxx/amxmodx/show_dhudmessage/
[renderer]: https://github.com/ValveSoftware/halflife/blob/b1b5cf5892918535619b2937bb927e46cb097ba1/cl_dll/message.cpp
