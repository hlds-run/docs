---
title: Check a Half-Life map file before adding it to a server
description: Find the map in the correct GoldSrc game folder and read its first bytes to distinguish a standard Half-Life BSP from a mismatched download.
---

A map name is only useful if your server can find and read the map. A file named `arena.bsp` might be saved under the wrong game folder, or it might not be a standard Half-Life map at all. You can check both before restarting a private server.

## Find the game folder, then the map

Start in the directory containing the dedicated server launcher. For **Half-Life**, the game directory is normally `valve`, so a loose map named `arena.bsp` goes under `valve/maps/`. Use the layout in the map author's download. Archives can contain textures, sounds or other assets in addition to the map.

~~~sh
ls -l valve/maps/arena.bsp
~~~

If `ls` can't find it, check case on Linux and make sure you didn't accidentally extract a second `maps` directory under the first. This checks only a **loose file** on disk. A map shipped inside a game archive won't necessarily show up there.

## Read the file signature without opening the game

Use `od` in a Linux or macOS shell to print the first four bytes. Substitute your own filename:

~~~sh
od -An -N4 -tx1 valve/maps/arena.bsp
~~~

`-N4` reads only four bytes and `-tx1` prints each byte in hexadecimal. The standard Half-Life BSP version is stored as the number 30 with the least significant byte first, so you see `1e 00 00 00`. The [ReHLDS BSP header and version declarations](https://github.com/rehlds/ReHLDS/blob/196300131858d1e087267fb2fb60cb935f8f8873/rehlds/public/rehlds/bspfile.h) show where that version belongs.

![The od command reads the first four bytes of c1a2d.bsp and prints 1e 00 00 00.](../../../assets/goldsrc-half-life-bsp-header.webp)

*Actual shell output from inspecting the Half-Life campaign map `c1a2d.bsp`. This is a format example, not a recommended multiplayer map.*

If the output is missing bytes, check that the download finished. If it starts with `50 4b 03 04`, you probably still have a ZIP archive. If it's anything else, verify the intended game and format with the map author; don't change the bytes to force it to look like version 30.

## Check the map in its intended game

A correct header doesn't confirm that the rest of the map is intact, that its assets are present, or that it's designed for multiplayer. On a [private Half-Life test server](../../tutorials/goldsrc-start-a-private-half-life-server/), open the server console and enter `maps arena`, then `changelevel arena` if it is the map you meant to load. Use the name **without** the `.bsp` ending. Valve's [Half-Life dedicated server console reference](https://help.steampowered.com/en/faqs/view/081A-106F-B906-1A7A) describes both commands.

If the map loads but something is missing when you join, look at the console for the first named missing file and compare the server and client installations with the map author's instructions.
