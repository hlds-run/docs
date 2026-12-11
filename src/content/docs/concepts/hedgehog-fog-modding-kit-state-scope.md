---
title: How Modding Kit separates a state context from its instances
description: Read Hedgehog Fog's States API as shared policy plus per-instance state, with explicit boundaries for timed and nested transitions.
---

A warm-up timer for the entire server needs one current state. Five independent doors each need their own state, even if they all share the same rules for opening. In Hedgehog Fog's AMXX Modding Kit, a context groups the rules and a manager holds one instance's state. That split avoids adding another Pawn compiler automaton for every object on the map.

~~~mermaid
flowchart LR
    Context["Door context: initial state, guards, hooks"] --> A["Door A: Closed → Opening"]
    Context --> B["Door B: Open"]
~~~

[The include][include] exposes context registration and hooks separately from manager creation, reset, and state changes. [Creating the manager][create] records the context ID and a caller-supplied user token; reset initializes current, previous, and next state from the context. The token can help domain code recognize a door, but the API does not give it the lifetime of an engine entity. Keep the token and manager lifetime aligned with the object's owner.

## A destination is not the committed state

The [transition code][transition] checks whether the destination already equals the current state, runs guards, and refuses to replace an active transition unless forced. Force can cancel the active timer; it does not bypass guards. A positive duration stores the next state and schedules a task for the manager ID. The [update commits the new state][update] only when the deadline has passed, then runs the matching context hooks; a hook observes the committed state at that point. Calling cancel instead removes the task and resets the destination without committing it.

| Question | Appropriate state |
| --- | --- |
| Can a player pass through right now? | Committed state, if collision switches at commit |
| Which animation should the preview show? | Pending destination, if your adapter previews transitions |
| How far has the transition progressed? | Clock-derived progress, not the number of callbacks received |

## Instance isolation does not imply nested transition isolation

The pinned implementation has a global reentry flag and **one** scheduled-change slot, not one queue per manager. Immediate transition processing drains that slot for the current manager; the slot stores the new value and timing, not a target manager ID. The [scheduled replay][replay] is therefore not a general guarantee that arbitrary cross-manager changes inside hooks will keep their original destination. Keep dependent changes in an explicit queue owned by the application, and process them outside the hook when correctness depends on order. This distinction is separate from the [per-player timer ID pattern](../../guides/amxx-player-task-ids/): different timer identities prevent cancellation collisions, but do not by themselves serialize an application transition.

[include]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/states/include/api_states.inc#L7-L119
[create]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/states/api_states.sma#L409-L455
[transition]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/states/api_states.sma#L475-L543
[update]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/states/api_states.sma#L561-L614
[replay]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/states/api_states.sma#L617-L636
