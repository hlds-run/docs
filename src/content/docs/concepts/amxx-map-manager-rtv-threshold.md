---
title: How Mistrick's Rock the Vote decides when to start a ballot
description: Follow the player count, rounding, spectator rules, and recomputation points in Map Manager Modular's RTV add-on.
---

Rock the Vote is a vote **to open a ballot**, not a vote for a map. In Mistrick's Map Manager Modular, typing `rtv` records a request. The RTV add-on evaluates a threshold and asks the scheduler to open the existing map ballot. The tally and eventual map change belong to the [rest of the vote pipeline](../amxx-map-manager-vote-pipeline/).

~~~mermaid
flowchart LR
    Request["Player requests RTV"] --> Evaluate["Compare eligible requests to target"]
    Population["Configured player population"] --> Evaluate
    Evaluate -->|"Below target"| Wait["Wait for another request"]
    Evaluate -->|"Target reached"| Ballot["Ask scheduler to open map ballot"]
~~~

## Count the denominator and numerator separately

The pinned RTV source has [two threshold modes][threshold]. Percentage mode rounds **up**: with seven eligible players and a 60% setting, `ceil(7 × 0.60) = 5`, so four requests are insufficient. Fixed-count mode caps the configured requirement at the number of eligible players. A configured requirement of five becomes three when only three players are eligible. The [player-count helper][count] ignores bots and HLTV and optionally excludes unassigned users and spectators.

| Spectator setting | Population used to calculate the target | Requests used to compare against the target |
| --- | --- | --- |
| 0 | Connected humans, including spectators | Running request count |
| 1 | Connected humans on playing teams | Running request count, including spectators' requests |
| 2 | Connected humans on playing teams | Recounted connected voters on playing teams |

The third row is visible in the [numerator calculation][numerator], not fully described by the short ConVar comment. It also accounts for the current caller if not already counted. Test spectator policy with a real team switch: changing teams can alter who counts without changing the saved record that a client requested RTV.

## Know when the threshold is checked

The [chat handler][handler] refuses requests while a vote is already in progress, finished, or scheduled for the next round. It also respects one-map mode and the initial delay. [Disconnect handling][cleanup] clears that slot's vote and reduces the running count, but it does not start a vote itself. The command handler recomputes the threshold on the next request, even when a caller has already voted. When a map vote starts, the add-on clears the saved RTV state.

For a new server plugin, make two policy choices explicit: whether the threshold should be evaluated on disconnect, and whether a spectator's request should ever contribute to it. Do not copy slot flags without a matching [`client_disconnected`](../../reference/amxx/amxmodx/client_disconnected/) cleanup path; otherwise a new player can inherit a prior occupant's flag. For the arithmetic, use [`floatround`](../../reference/amxx/float/floatround/) with a deliberate rounding rule rather than relying on truncation.

[threshold]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_rtv.sma#L134-L144
[count]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager_stocks.inc#L53-L78
[numerator]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_rtv.sma#L108-L132
[handler]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_rtv.sma#L83-L106
[cleanup]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_rtv.sma#L76-L82
