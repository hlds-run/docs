---
title: How Mistrick balances recent maps against a usable ballot
description: Understand Map Manager Modular's map-count history, prefix grouping, and fallback when too few choices remain.
---

Recently played maps should not immediately appear again, but a strict blocklist can make a short rotation unplayable. Mistrick's Map Manager Modular treats history as a policy applied to the configured map list, rather than deleting maps from that list. When there aren't enough eligible choices, the add-on reduces the proposed ballot size; if there are no eligible choices, it clears the in-memory blocks for that pass.

## The history ages on map loads, not on time elapsed

The [blocklist loader][history] stores the current map with the configured count in `blockedmaps.ini` under the AMX Mod X data directory. When it loads existing rows, it normalizes case, ignores invalid or duplicate map names, and subtracts one from a retained row's count. It caps the remainder at the current configured limit and discards a remainder of zero or less.

With a limit of three, a saved earlier row containing `3` becomes `2` at the next load, then `1`, then falls out. A real-time five-minute cooldown is a different policy: it would need an explicit clock or timestamp, not this counter. The history is loaded when the module first initializes its lookup tables from the map-list callback, not every time a candidate is considered.

~~~mermaid
flowchart LR
    Rotation["Configured rotation"] --> Filter["Apply recent-map policy"]
    History["Saved history"] --> Filter
    Filter --> Remaining{"Candidates left?"}
    Remaining -->|"At least one"| Cap["Cap ballot to what fits"]
    Remaining -->|"None"| Clear["Clear in-memory blocks"]
~~~

## Filtering by name and filtering by prefix differ

In exact mode, a row for `de_dust2` matches only that map. Prefix mode checks a separate table keyed by [the first underscore-delimited prefix][prefix], such as `de_`. That can exclude much more of a rotation. At the pinned revision, the loader builds prefix entries from retained historical rows, while it adds the current map to the exact-name table first. Multiple history rows with the same prefix can overwrite that prefix's count. Don't assume the exact current-map list has already been projected one-for-one into the prefix table.

| Active list | Allowed after filtering | Intended ballot size | Outcome |
| ---: | ---: | ---: | --- |
| 8 | 6 | 5 | Keep the normal cap |
| 8 | 2 | 5 | Ask the core for at most 2 choices |
| 8 | 0 | 5 | Clear both in-memory block tables for this list |

The [map-list callback][fallback] computes that fallback before the separate [ballot preparation and admission callbacks][admission]. A smaller ballot and a cleared blocklist are different outcomes. Test both on a private rotation before enabling prefix-based blocking on a list dominated by one map mode.

## What to preserve when adapting the design

Keep the recent-history store separate from the source rotation, so a failed rotation decision cannot delete administrator configuration. The pinned writer rewrites history through a temporary file; it is not presented here as a crash-safe persistence recipe. Follow [file handle ownership](../../guides/amxx-close-file-handles/) when adapting a file-backed history and check open/write failures before replacing the old data. Start with a conservative prefix policy, then decide what fallback your players should see when the list is small.

[history]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_blocklist.sma#L117-L168
[prefix]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager_stocks.inc#L21-L31
[fallback]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_blocklist.sma#L74-L116
[admission]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_blocklist.sma#L170-L197
