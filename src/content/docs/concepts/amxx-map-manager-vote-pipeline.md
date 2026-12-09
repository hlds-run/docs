---
title: How Map Manager Modular runs a vote
description: See which plugins Map Manager Modular requires, how add-ons extend the ballot, and where the shared contracts still couple them.
---

A map vote looks like one feature to players. But **when to ask**, **what to put on the ballot**, and **when to act on the result** change for different reasons. [Mistrick's Map Manager Modular][upstream] separates these decisions across Pawn plugins. The [distributed plugin list][plugins] identifies the core and scheduler as the main plugins and nominations as an add-on. The design below describes the pinned source, not a requirement for every map manager.

## Who owns each decision?

| Plugin | Responsibility |
| --- | --- |
| [Scheduler][scheduler-start] | Decides when a vote is needed. A time-left check can request it, and scheduling policy can defer it to the next round. The scheduler also decides whether the result extends the current map or sets the next one. |
| [Core][core-prepare] | Owns the ballot and its counters. It prepares the list, runs the countdown, counts choices, and reports a result. The ordinary menu handler records one ballot choice per client slot during the vote. |
| [Nominations][nomination] | Keeps nomination state and proposes maps when the core asks for candidates. It does not own the ballot or the map transition. |

These are separate scripts, not processes or a network service. The [core publishes its library and natives][core-api] via [`plugin_natives`](../../reference/amxx/amxmodx/plugin_natives/), [`register_library`](../../reference/amxx/amxmodx/register_library/), and [`register_native`](../../reference/amxx/amxmodx/register_native/). Natives let another plugin request an action; forwards let the core call interested plugins at a particular phase. For example, the core [defines its hooks][core-forwards] with [`CreateMultiForward`](../../reference/amxx/amxmodx/CreateMultiForward/) and runs them with [`ExecuteForward`](../../reference/amxx/amxmodx/ExecuteForward/). The [public include][prepare] describes the extension contract.

## What can be switched off?

The arrows below point from a **consumer** to the plugin whose API it uses. A forward may run in the opposite direction: the core calls a listener, but it does not import the listener's library. The [core public include][core-dependency] and [scheduler public include][scheduler-dependency] declare the libraries that supply their APIs. This is a slice of the Map Manager dependency graph, not a list of AMX Mod X modules or required assets.

~~~mermaid
flowchart TD
    accTitle: Map Manager Modular dependencies point from the consumer to its provider
    RTV["RTV and online checker"] --> Scheduler["Scheduler: when to vote and act"]
    RTV --> Core["Core: map list, ballot and tally"]
    Scheduler --> Core
    Nominations["Nominations"] --> Core
    Nominations --> Scheduler
    Scheduler -.->|Optional runoff coordination| Nominations
    Nominations -.-> Blocklist["Recent-map blocklist"]
    Nominations -.-> Lists["Time-window lists"]
    Lists --> Core
    Blocklist --> Core
    GUI["Experimental graphical vote"] --> Core
~~~

Solid arrows are requirements for the plugin at the tail. Dotted arrows are integrations the consumer explicitly allows to be absent in this revision. The [distributed plugin list][plugin-options] places the core and scheduler under **Main plugins**; it lists the rest as add-ons, some enabled by default. In particular, [nominations import both main APIs][nomination-imports] and consult the scheduler's one-map mode. The [scheduler filters just the missing nomination library and native][scheduler-filters] so the reverse, optional link can be absent. [Nominations likewise filter the blocklist and time-window list integrations][nomination-filters], not the scheduler. On [the pinned AMX Mod X 1.10 runtime][native-filter-return], a handled missing-native call returns zero; it does not execute the absent feature. In this example that means no recent-map block count or extra time-window lists when their providers are missing.

## What this separation buys

- **One route into scheduling policy.** [Rock the Vote][rtv-request] and the [online checker](../amxx-map-manager-online-checker/) use the same scheduler entry point with different reasons. The add-ons decide when to ask; neither needs its own round deferral or map transition logic. The [time-window list add-on](../amxx-map-manager-time-window-lists/) changes the active map pool through the core's list API, without replacing the vote scheduler.
- **One tally, two ways to present it.** The [experimental GUI](../amxx-map-manager-graphical-vote/) suppresses the built-in text ballot in [its vote-start handler][gui-start], reads the core's items, and [passes each accepted click back to the core][gui-vote]. Changing the presentation does not require a separate tally or map-change implementation. The limit is that the [text menu is suppressed for that vote][core-countdown], not negotiated per player. Enabling the GUI is not a fallback strategy for clients that cannot use it.

The cost is a contract across plugins rather than a single file: configuration, callback phases, and missing-provider defaults all become part of the behavior. When adopting this pattern, test the main plugins alone and again with each add-on you plan to ship; a successful compile cannot prove either combination works.

## Follow one ballot

1. **Request.** The [scheduler's time check][scheduler-check] can plan a vote when the remaining time reaches a configured threshold and players are present. Its [planning logic][scheduler-start] calls [`mapm_start_vote`][start-native] or records a pending request for the [next round][scheduler-round]. Asking for a vote and opening its menu are separate events.
2. **Prepare.** The [core resets the ballot][core-prepare] and runs [`mapm_prepare_votelist`][prepare]. The [nomination add-on][nomination] tries candidates through [`mapm_push_map_to_votelist`][push-native], accounting for whether each proposal was accepted. The [core checks capacity, duplicate names, and eligibility][core-admission]; it can then fill unused spaces itself if configured to do so. A nomination is a proposal, not a reserved seat. Candidate providers share a finite list, so their policies are not independent.
3. **Count and decide.** The core's [countdown][core-countdown] opens and closes voting, and its [menu handler][core-menu] updates the tally. Before publishing a winner, [result analysis][core-finish] can interrupt normal completion. For example, the [scheduler can request a second vote][scheduler-runoff] when the configured threshold is not met and other conditions allow it; it temporarily suppresses nominations and [supplies the two candidates][scheduler-two]. If the result is published, the [scheduler applies it][scheduler-result], which need not mean an immediate map change.

The useful boundary is between **collecting a decision** and **enforcing a policy**. Keeping the tally in one place prevents a nomination add-on from needing its own voting implementation. But synchronous callbacks still share a lifecycle: it matters whether a callback is proposing a candidate, inspecting an existing tally, or acting on a completed result. See [AMX Mod X forwards and lifecycle](../amxx-forward-lifecycle/) for the general mechanism.

The [core][core-timers] and [scheduler][scheduler-timers] even reuse some numeric timer IDs without sharing timers. That is a separate, plugin-local concern; see [Keep per-player AMX Mod X timers separate](../../guides/amxx-player-task-ids/).

[upstream]: https://github.com/Mistrick/MapManagerModular/tree/6d91acedc0605f5758a6ef3958d3e8109c3c16e5
[plugins]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/configs/plugins-map_manager.ini#L1-L31
[core-api]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L154-L183
[core-forwards]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L137-L149
[core-admission]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L293-L334
[core-prepare]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L530-L602
[core-countdown]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L699-L745
[core-menu]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L818-L859
[core-finish]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L873-L912
[core-timers]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_core.sma#L26-L29
[scheduler-timers]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L29-L33
[scheduler-check]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L343-L367
[scheduler-start]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L456-L472
[scheduler-round]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L425-L428
[scheduler-two]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L502-L512
[scheduler-runoff]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L513-L566
[scheduler-result]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L567-L652
[nomination]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_nomination.sma#L596-L629
[prepare]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager.inc#L254-L274
[start-native]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager.inc#L89-L96
[push-native]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager.inc#L128-L139
[core-dependency]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager.inc#L1-L16
[scheduler-dependency]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/include/map_manager_scheduler.inc#L1-L13
[plugin-options]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/configs/plugins-map_manager.ini#L1-L74
[nomination-imports]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_nomination.sma#L1-L5
[scheduler-filters]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_scheduler.sma#L145-L174
[nomination-filters]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_nomination.sma#L160-L196
[native-filter-return]: https://github.com/alliedmodders/amxmodx/blob/edfa842d75d261bce362d40642a8c9731f75529e/amxmodx/CPlugin.cpp#L381-L397
[rtv-request]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_rtv.sma#L134-L143
[gui-start]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L324-L339
[gui-vote]: https://github.com/Mistrick/MapManagerModular/blob/6d91acedc0605f5758a6ef3958d3e8109c3c16e5/cstrike/addons/amxmodx/scripting/map_manager_gui.sma#L504-L515
