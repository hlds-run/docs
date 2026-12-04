---
title: How Map Manager Modular reacts to sustained population changes
description: Understand why a bounded counter can react to an unsuitable map without calling a vote on every join or disconnect.
---

If a map suits 8–16 players, what should happen when the server briefly drops to seven? An immediate vote would be noisy; waiting for the end of the map may leave too few people playing. The [Online checker add-on][addon], credited to Sergey Shorokhov in Mistrick's Map Manager Modular, takes a middle path: it samples server population and accumulates evidence that the current map no longer fits. It doesn't make a map decision on every connection event.

## A poor fit adds one; a good fit removes one

The core reads each map's [population bounds][map-bounds] from the map list. When the list loads, the add-on [looks up the map already running][refresh]. If it's present, the add-on copies that map's metadata, resets its counter, and starts periodic sampling. If it isn't present, the old sampling task has already been removed, so there is no checker operating on stale bounds.

The checker's [population helper][population] counts connected human clients, excluding bots and HLTV. In this call it uses the default mode, which includes spectators; it isn't a count of the players alive or currently on a team. The sampled count is out of range only when it is below the minimum or above the maximum. At either bound, the sample is in range.

Each out-of-range sample adds one to the warning count. Each in-range sample removes one; Pawn's [`clamp`](../../reference/amxx/core/clamp/) keeps the value between zero and the configured threshold. With a threshold of three and a map suited to 8–16 players:

| Samples in order | Warning count after each sample | Outcome |
| --- | --- | --- |
| 7 → 8 → 7 → 8 | 1 → 0 → 1 → 0 | No request |
| 7 → 7 → 8 → 7 → 7 | 1 → 2 → 1 → 2 → 3 | Request on the last sample |
| 7 → 17 → 7 | 1 → 2 → 3 | Both sides of the range count toward the same request |

Those examples follow the [actual update and threshold check][update]. Three is the warning score needed, **not** the number of consecutive bad samples. A single recovery doesn't erase all prior evidence. That makes the policy useful for intermittent mismatch, but unsuitable when you require one uninterrupted streak or want to react differently to overcrowding and low population.

~~~mermaid
flowchart LR
  accTitle: Five population samples accumulate a warning score
  A["7 players: score 1"] --> B["7 players: score 2"]
  B --> C["8 players: score falls to 1"]
  C --> D["7 players: score 2"]
  D --> E["7 players: score 3, request vote"]
~~~

## A vote request still has to fit server policy

[The check skips sampling][gates] when a vote is scheduled, running, or finished; it also skips during one-map mode or when the threshold is disabled. There's a startup grace period based on [`get_gametime`](../../reference/amxx/amxmodx/get_gametime/), but the zero-population case bypasses that delay. An empty server doesn't bypass the threshold, and zero can still be in range if the map's minimum is zero. With the [distributed defaults][defaults], checks are 30 seconds apart once scheduled; a threshold of three is neither a fixed 90-second deadline nor a guarantee that a vote opens immediately.

At the threshold the add-on [requests a vote from the scheduler][request]; the scheduler keeps control of when it opens. The request is marked [`VOTE_BY_INCORRECT_ONLINE`][vote-reason], which the add-on uses in [`mapm_can_be_extended`][extend-contract] to [disallow extending the unsuitable map][no-extend]. The reason is part of the policy: an ordinary vote can still offer to extend the same map. See [How Map Manager Modular runs a vote](../amxx-map-manager-vote-pipeline/) for the scheduler and ballot lifecycle.

[addon]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_online_checker.sma#L1-L7
[map-bounds]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L481-L498
[refresh]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_online_checker.sma#L75-L87
[population]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager_stocks.inc#L53-L76
[update]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_online_checker.sma#L58-L73
[gates]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_online_checker.sma#L46-L61
[defaults]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/configs/map_manager.cfg#L333-L352
[request]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L456-L472
[vote-reason]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager_consts.inc#L45-L56
[extend-contract]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager.inc#L275-L283
[no-extend]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_online_checker.sma#L89-L96
