---
title: How Map Manager Modular composes time-window map lists
description: See why rule order, a fallback list, and change detection matter when a server changes its map pool by time of day.
---

A night rotation doesn't have to be a second copy of the entire server configuration. The [Advanced lists add-on][addon] in Mistrick's Map Manager Modular turns it into a small policy: select some map files by the server's clock, then combine them in file order. The core still parses maps and keeps the effective rotation. The add-on decides *which files* the core should load and *when* to reload them.

## Treat the schedule as an ordered set of rules

The [configuration format][format] gives each row a name, a map filename, and a flag to clear the list before loading that file. A row is either always active or has a start and stop time. The add-on converts the clock, supplied by Pawn's [`time`](../../reference/amxx/core/time/), and the configured times into minutes since midnight. Its [matching code][match] uses inclusive endpoints. A window whose start is later than its stop crosses midnight: 22:00–05:59 matches on either side of midnight, not during the middle of the day.

The clear flag makes row order part of the policy. When a matching row has that flag, it drops all previously selected rows; matching rows after it may still append. Consider three valid map files in this order:

| Rule | When it matches | Effect |
| --- | --- | --- |
| Standard rotation | Anytime | Clear and load the default file |
| Small maps | 22:00–05:59 | Replace the default rotation |
| Extra variety | Anytime | Append an extra file |

At 21:59 and 06:00, the default and extra files are selected. At 22:00 and 05:59, the small-map file and the extra file are selected. Moving the variety rule above the night rule would make it disappear at night. An always-active rule is only a fallback if you arrange the clear flags and order to make it one.

~~~mermaid
flowchart LR
  accTitle: The same ordered map rules select different files by time
  T{"Server clock"} -->|"21:59"| A["Default clears and loads"]
  A --> B["Variety appends to default"]
  T -->|"22:00"| C["Default is initially selected"]
  C --> D["Small-map rule clears that selection"]
  D --> E["Variety appends to small maps"]
~~~

## Separate checking the schedule from applying it

The add-on [checks at startup and once per minute][poll]. It [compares the new list of active row indices with the previous one][diff], including the order. The core doesn't reread the map files on each tick. When the selection changes, the add-on calls [`mapm_load_maplist`][load-native] for the selected files, suppressing the maplist-loaded notification on every call except the last. Downstream listeners can see the composed list rather than intermediate appends. This is notification batching, not an atomic transaction: the core can [clear its current list and issue an unload notification before reading a file][core-reload]. The [core loader][core-read] also skips map names already present, so appending a duplicate doesn't overwrite the settings from the first accepted entry.

The trade-off is that **time changes are observed; arbitrary file edits aren't**. Selecting the same row indices doesn't trigger a reread, and schedule rows are loaded during the add-on's [configuration phase][startup]. The pin also has two implementation limits worth separating from the design: a switch to zero active rows makes no load call, so the core can keep its previous rotation; and on an unchanged tick, the temporary [array][array-create] never reaches [destruction][array-destroy] in this function. That is a source-level resource-lifetime issue, not a measured server failure. A new implementation should define the empty-selection policy explicitly and release or reuse the comparison buffer.

This case study explains how the map pool changes before players vote. See [How Map Manager Modular runs a vote](../amxx-map-manager-vote-pipeline/) for what happens once the pool is in place.

[addon]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_adv_lists.sma#L4-L14
[format]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/configs/maplists.ini#L1-L11
[match]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_adv_lists.sma#L190-L221
[poll]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_adv_lists.sma#L161-L170
[diff]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_adv_lists.sma#L223-L248
[startup]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_adv_lists.sma#L87-L161
[load-native]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager.inc#L18-L28
[core-reload]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L185-L206
[core-read]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L481-L525
[array-create]: ../../reference/amxx/cellarray/ArrayCreate/
[array-destroy]: ../../reference/amxx/cellarray/ArrayDestroy/
