---
title: How Zombie Panic shares infection state between plugins
description: Trace an infection request through Hedgehog Fog’s Modding Kit to the Zombie Vision subscriber, and distinguish an event from a confirmed state transition.
---

A Counter-Strike Zombie Panic feature needs to know whether a player is infected, but it does not need to own the infection rules. The infection plugin handles the state machine; the vision plugin keeps a boolean it can read while preparing entity data for a particular viewer. A named Custom Event is how one piece tells the other about a change.

This is a source trace of [Hedgehog Fog’s CS Zombie Panic 1.5.3][zombie]. [Its build configuration][build] pulls AMXX Modding Kit 1.0.4, the same version covered in the [entity lifecycle article](../hedgehog-fog-modding-kit-entity-lifecycle/). The observations below describe those revisions, not a live-server run.

## Follow one request through two plugins

| Stage | What happens | Where to read |
| --- | --- | --- |
| Register | Infection registers Set with three cells: the player index, the requested boolean and the infector index. Reset carries just the player index. Both plugins use the same event-name macros. | [Event registration][register] and [shared names][names] |
| Request | Another Pawn plugin can call `ZP_Infection_SetPlayerInfected`; the native passes its three arguments to the infection helper. The helper does nothing if the requested boolean already matches its state query. | [Native adapter][native] and [infection helper][helper] |
| Try a state change | The helper asks the States API to enter Infected or clear to None. It publishes the Set event with the arguments it received after asking for that change. | [Infection helper][helper] |
| Dispatch | The Custom Events provider runs the global forward, then calls the named subscribers if the forward permits it. The call runs immediately on the same server execution path, not on a background worker. | [Dispatcher][dispatch] and [callback argument packing][args] |
| Consume | Vision subscribes at initialization; its Set callback stores only the first two arguments. It has no use for the infector. Its Reset callback clears the flag. | [Subscriptions][subscribe] and [handlers][subscribers] |

At the last stage, a second boundary appears: the [vision hook][vision] reads that cached flag while preparing a host’s entity state. If the host has vision enabled, the flag helps choose the glow color of a **non-zombie target**. The Set subscriber does not itself send this visual effect, and it does not enable vision on the target. On the next eligible snapshot, the hook can read the stored state without asking the state machine for the infection phase. See [events and message hooks](../amxx-events-and-message-hooks/) and [hot-hook caching](../../guides/amxx-cache-hot-hook-inputs/) for related distinctions.

~~~mermaid
flowchart TD
  accTitle: How one infection request affects a later client snapshot
  A["Pawn caller requests infection"] --> B["Infection asks States API to change state"]
  B --> C["Infection emits Set with requested values"]
  C --> D["Custom Events calls subscribers synchronously"]
  D --> E["Zombie Vision updates its per-player flag"]
  E --> F["Later full-pack hook reads flag for this viewer"]
~~~

## Why Set is not proof of success

The name suggests a completed transition, but read the order of the calls. The [infection guard][guard] can reject entry from None, for example if competitive mode is active, the player is not alive, or already has the zombie role. The kit’s [state manager][state] can refuse a guarded transition; its [Pawn native adapter][state-native] does not return the manager’s success value to the caller. The infection helper then still emits Set with the **requested** boolean. There is no state readback between the request and emission.

That is a real contract difference, not a claim that the mod always gets it wrong. If you reuse the pattern for a mechanic where subscribers must never see an unconfirmed state, publish after a committed transition, for example from its enter hook, or verify the authoritative state before emitting. Use different names when you intentionally expose both phases: *requested* and *changed*. In the pinned mod, [the None enter hook][reset] is also a separate cleanup path and can emit Reset. Listen for both when you need to understand how the projection is cleared.

## What to check when extending it

- **Payload and identity:** the first and third event cells are indexes, not persistent player identities. A listener that merely caches during the call can use the player slot as this mod does. If you schedule work for later, [carry the connection identity and resolve it again](../../guides/amxx-player-session-state/) instead of relying on the slot.
- **Order and blocking:** the global [`CustomEvent_OnEmit` forward][event-api] can prevent named subscribers from running. Within the subscriber loop, `CER_Break` stops later subscribers. In this caller the return from Emit is ignored; suppressing a listener does not undo the preceding state request.
- **Practical verification:** log the request, authoritative state before and after the call, and whether Set or Reset reaches a diagnostic subscriber. Try an eligible live player, a guard-rejected request and a reset. Then repeat with vision on and off. This separates state, the notification and a later client-facing effect.

[zombie]: https://github.com/hedgefog/cs-zombie-panic/tree/342094e168dde530dff455cf6c46bd5322141fc8
[build]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/.amxxpack.json#L1-L23
[register]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/features/infection.sma#L58-L72
[names]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/include/zombiepanic_internal.inc#L59-L75
[native]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/features/infection.sma#L96-L124
[helper]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/features/infection.sma#L367-L384
[guard]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/features/infection.sma#L260-L270
[reset]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/features/infection.sma#L286-L292
[subscribe]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/features/zombie_vision.sma#L49-L65
[subscribers]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/features/zombie_vision.sma#L199-L207
[vision]: https://github.com/hedgefog/cs-zombie-panic/blob/342094e168dde530dff455cf6c46bd5322141fc8/src/scripts/features/zombie_vision.sma#L101-L149
[dispatch]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-events/api_custom_events.sma#L145-L180
[args]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-events/api_custom_events.sma#L384-L406
[event-api]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/custom-events/include/api_custom_events.inc
[state]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/states/api_states.sma#L439-L487
[state-native]: https://github.com/hedgefog/amxx-modding-kit/blob/60562248ba5e1c769b99a676fe593e323ef5938f/api/states/api_states.sma#L249-L256
