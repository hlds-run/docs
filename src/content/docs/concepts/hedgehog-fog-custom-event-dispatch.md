---
title: How Hedgehog Fog dispatches typed Pawn events
description: Follow a Modding Kit event through synchronous dispatch, subscriber ordering, and nested parameter frames.
---

Hedgehog Fog's AMXX Modding Kit gives independent plugins a named interface for announcing a game action. One plugin emits a named event with typed arguments; another can subscribe without importing that publisher's implementation. This is a synchronous function call across plugins, not an asynchronous message queue. Keep observers cheap and give the publisher a clear contract for what a subscriber can stop.

## Registration gives payloads a contract

At the pinned revision, the [Custom Events include][include] separates registration, subscription, and emission. [Registration and type preparation][registration] associate explicit argument types with the name. For an array it also reads a declared size. A later emit scheme can default to cells for an unregistered event, but that is not automatic type inference for a float or string. If several plugins own part of one feature, give the named event one owner and document the order, type, and units of its fields. A numeric player slot remains transient even when it travels through an event.

## Who runs before the publisher gets control back?

~~~mermaid
flowchart TD
    Emit["Publisher emits named event"] --> Frame["Save current context and pack arguments"]
    Frame --> Gate{"Global OnEmit forward allows dispatch?"}
    Gate -->|No| Restore["Restore previous frame and return"]
    Gate -->|Yes| Subs["Invoke subscribers in registration order"]
    Subs --> Restore
~~~

The [global forward is created with `ET_STOP`][global] via [`CreateMultiForward`](../../reference/amxx/amxmodx/CreateMultiForward/). The emitter calls it with [`ExecuteForward`](../../reference/amxx/amxmodx/ExecuteForward/) before calling subscribers. In the [emitter][emitter], a non-continue return from the global forward prevents subscriber dispatch. Otherwise it walks the [appended subscriber list][subscriber], accumulates the highest return value, and stops the list early on `CER_Break`. The two levels of return handling are distinct: a global veto can prevent the first subscriber from running; a subscriber cannot undo one that already ran.

## A nested emit is still on the same thread

Before dispatch, the emitter saves the current event ID, the current activator, and the previous buffer boundary. It copies parameter data to the new region, then resets its preparation state so a callback can emit another event. Each subscriber reads the current region's header and data, then the emitter restores the outer frame. See [the packing and callback code][packing]. This preserves the outer callback's current parameters when control returns; it does not prevent logical cycles or guarantee delivery. Keep nested work bounded, copy any values needed later, and use [an explicit reentrancy policy](../../guides/amxx-bound-reentrant-forward/) when consumers can feed back into publishers. If work actually needs to happen later, use [deferred work](../goldsrc-callbacks-and-deferred-work/) deliberately.

[include]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/custom-events/include/api_custom_events.inc#L11-L38
[registration]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/custom-events/api_custom_events.sma#L88-L143
[global]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/custom-events/api_custom_events.sma#L59-L63
[emitter]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/custom-events/api_custom_events.sma#L145-L180
[subscriber]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/custom-events/api_custom_events.sma#L292-L298
[packing]: https://github.com/Hedgefog/amxx-modding-kit/blob/1a29ced127e3e93c5f0cdcae22651a782c5c55c0/api/custom-events/api_custom_events.sma#L335-L407
