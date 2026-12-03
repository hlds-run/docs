---
title: Run your first plugin on just one map
sidebar:
  order: 2
description: Use a map-specific AMX Mod X plugin list and verify the result on two maps.
---

In [Your first AMX Mod X plugin](../amxx-first-plugin/), `announce_ready.amxx` loads on every map. In this lesson, you'll make `/ready` respond on `de_dust2` but not on `cs_office`, without changing any Pawn code.

Use AMX Mod X 1.10.0.5490 on a **test Counter-Strike 1.6 server** with both maps installed. Keep the compiled plugin from the first lesson in `cstrike/addons/amxmodx/plugins/`.

## Move the entry to a map list

1. Open `cstrike/addons/amxmodx/configs/plugins.ini`. Remove or comment out the line for `announce_ready.amxx`. If you also added it to a global `plugins-*.ini` list, remove that entry too. Leave the other plugins alone.
2. In `cstrike/addons/amxmodx/configs/`, create a directory called `maps` if it doesn't exist.
3. Save a plain-text file named `plugins-de_dust2.ini` in that directory. Check that the name doesn't end in `.ini.txt`. Add one line:

~~~ini title="plugins-de_dust2.ini"
announce_ready.amxx
~~~

Your two files now go in different places:

~~~text
cstrike/addons/amxmodx/
├── configs/maps/plugins-de_dust2.ini
└── plugins/announce_ready.amxx
~~~

:::note
`plugins-de_dust2.ini` tells AMX Mod X **which plugins to load**. A file named `de_dust2.cfg` tells it **which console commands to execute**, such as setting a [ConVar](../../concepts/amxx-glossary/#cvar). They aren't interchangeable. Read [when map configs run](../../concepts/amxx-map-config-lifecycle/) for the timing difference.
:::

## Test both maps

Run `changelevel de_dust2` in the server console. After it loads, run `amxx plugins`. Look for `announce_ready.amxx` with status `running`. Join the server, type `/ready` in chat, and check that you see **You are ready.**

Now run `changelevel cs_office` and check again. The plugin should be **absent** from the list, not marked `bad load`. Typing `/ready` should no longer produce its reply. If it still appears, look for a second entry in a global, prefix, or map-specific list. If it reports `bad load`, [follow the load error](../../guides/amxx-plugin-wont-load/).

## Try a map family

Rename `plugins-de_dust2.ini` to `plugins-de.ini`, with no underscore after `de`. Test with another installed `de_` map, such as `de_inferno`. Both `de_` maps should load the plugin, while `cs_office` should still skip it.

To exclude one map from the family, leave `plugins-de.ini` in place and add a separate `plugins-de_dust2.ini` containing only:

~~~ini title="plugins-de_dust2.ini"
announce_ready.amxx disabled
~~~

Change maps and verify that `de_dust2` now skips the plugin but `de_inferno` still loads it. On the pinned build an active `disabled` entry vetoes loading that plugin, even if another active list names it. This means a positive entry in an exact-map list can't override a prefix-wide veto. For an exception like that, use positive entries for the maps you actually want.

The [AMXX.pl walkthrough](https://amxx.pl/topic/347-w%C5%82%C4%85czeniewy%C5%82%C4%85czenie-plugin%C3%B3w-na-danej-mapie/) covers how lists are combined. The [AlliedModders CSDM thread](https://forums.alliedmods.net/showthread.php?t=51669) shows why admins sometimes turn off several related plugins together. The [pinned map loader](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/meta_api.cpp#L447-L521) derives the prefix from the text before the first underscore; its [block-list check](https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L119-L141) is what makes `disabled` different from removing one line.
